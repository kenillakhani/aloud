import { randomUUID } from "node:crypto";
import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import { all, get, json, run } from "../db";
import { CoachError, llmReady, prewarmReply, releaseReply, streamReply, structured, text } from "../llm";
import { computeMetrics, aggregateMetrics, rateMetric, type ClientVoiceActivity, type SpeechMetrics, type TimedWord } from "../../shared/metrics";
import { describeVoice, type VoiceFrames } from "../../shared/voice";
import {
  CATEGORIES,
  DIFFICULTY,
  DRILL_BANK,
  DRILL_TIMING,
  drillById,
  scenarioById,
  type CategoryId,
  type DrillType,
  type Level,
  type Scenario,
} from "../../shared/scenarios";
import { FRAMEWORKS, SKILL_IDS, skillById, tagById, type SkillId } from "../../shared/skills";
import {
  AnalysisSchema,
  FocusResultSchema,
  RetryEvaluationSchema,
  type Analysis,
  type CreateSessionRequest,
  type ListenBack,
  type RetryEvaluation,
  type Session,
  type SessionBrief,
  type SessionSummary,
  type Turn,
} from "../../shared/types";
import { deleteSessionAudio, turnAudio } from "../audio";
import { activeTargetInfo, focusInstructions, getPlan, onPlanSessionComplete, recordObservedTarget, saveAnalysisLines } from "./plan";
import { AREA_LABEL } from "../../shared/plan";
import { RematchResultSchema, type GameTape, type LiveCoaching } from "../../shared/conversation";
import { generateGameTape, rematchBrief, rematchInstructions, saveGameTape } from "./gametape";
import { getProfile, saveProfile } from "../engine/profile";
import { applyAnalysis, effectiveLevel, getLevel, getWeaknesses, getWorkout, getRatings, localDate } from "../engine/progression";
import {
  ANALYST_SYSTEM,
  END_MARKER,
  GENERATOR_SYSTEM,
  MEMORY_SYSTEM,
  RETRY_SYSTEM,
  counterpartSystem,
  drillFollowUpSystem,
  frameworkLine,
  learnerContext,
} from "./prompts";

const MAX_USER_TURNS = 14;

// ── Loading ───────────────────────────────────────────────────────────────

interface SessionRow {
  id: string;
  mode: Session["mode"];
  category: string | null;
  scenario_id: string | null;
  drill_type: string | null;
  difficulty: number;
  title: string;
  brief: string;
  status: Session["status"];
  parent_id: string | null;
  workout_item: string | null;
  overall_score: number | null;
  analysis: string | null;
  retry_eval: string | null;
  metrics: string | null;
  level_change: string | null;
  game_tape: string | null;
  created_at: string;
  completed_at: string | null;
}

function getRow(id: string): SessionRow {
  const row = get<SessionRow>("SELECT * FROM sessions WHERE id = ?", id);
  if (!row) throw new CoachError("Session not found", 404);
  return row;
}

function getTurns(id: string): Turn[] {
  return all<{ idx: number; role: Turn["role"]; text: string; metrics: string | null; stt_source: string | null; audio: string | null; coaching: string | null; created_at: string }>(
    "SELECT idx, role, text, metrics, stt_source, audio, coaching, created_at FROM turns WHERE session_id = ? ORDER BY idx",
    id,
  ).map((t) => ({
    idx: t.idx,
    role: t.role,
    text: t.text,
    metrics: json<SpeechMetrics>(t.metrics),
    sttSource: t.stt_source,
    audio: !!t.audio,
    coaching: json<LiveCoaching>(t.coaching),
    createdAt: t.created_at,
  }));
}

export function loadSession(id: string): Session {
  const r = getRow(id);
  return {
    id: r.id,
    mode: r.mode,
    category: r.category as CategoryId | null,
    scenarioId: r.scenario_id,
    drillType: r.drill_type as DrillType | null,
    difficulty: r.difficulty as Level,
    title: r.title,
    brief: JSON.parse(r.brief) as SessionBrief,
    status: r.status,
    parentId: r.parent_id,
    workoutItem: r.workout_item,
    overallScore: r.overall_score,
    analysis: json<Analysis>(r.analysis),
    retryEvaluation: json<RetryEvaluation>(r.retry_eval),
    metrics: json<SpeechMetrics>(r.metrics),
    levelChange: json(r.level_change),
    gameTape: json<GameTape>(r.game_tape),
    createdAt: r.created_at,
    completedAt: r.completed_at,
    turns: getTurns(id),
  };
}

export function listSessions(limit = 50): SessionSummary[] {
  // Hide sessions that were opened but never spoken in.
  return all<SessionRow>(
    `SELECT * FROM sessions s WHERE status != 'abandoned'
       AND (status != 'active' OR EXISTS (SELECT 1 FROM turns t WHERE t.session_id = s.id AND t.role = 'user'))
     ORDER BY created_at DESC LIMIT ?`,
    limit,
  ).map((r) => ({
    id: r.id,
    mode: r.mode,
    title: r.title,
    attempt: json<SessionBrief>(r.brief)?.rematch?.attempt ?? 1,
    category: r.category as CategoryId | null,
    drillType: r.drill_type as DrillType | null,
    difficulty: r.difficulty as Level,
    overallScore: r.overall_score,
    status: r.status,
    createdAt: r.created_at,
    headline: json<Analysis>(r.analysis)?.headline ?? json<RetryEvaluation>(r.retry_eval)?.what_changed ?? null,
  }));
}

function insertSession(s: {
  mode: Session["mode"];
  category: string | null;
  scenarioId?: string | null;
  drillType?: string | null;
  difficulty: Level;
  title: string;
  brief: SessionBrief;
  parentId?: string | null;
  workoutItem?: string | null;
}): string {
  const id = randomUUID();
  run(
    `INSERT INTO sessions (id, mode, category, scenario_id, drill_type, difficulty, title, brief, parent_id, workout_item)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    s.mode,
    s.category,
    s.scenarioId ?? null,
    s.drillType ?? null,
    s.difficulty,
    s.title,
    JSON.stringify(s.brief),
    s.parentId ?? null,
    s.workoutItem ?? null,
  );
  if (s.brief.opener) addTurn(id, "counterpart", s.brief.opener, null, null);
  return id;
}

function addTurn(sessionId: string, role: Turn["role"], text: string, metrics: SpeechMetrics | null, sttSource: string | null): number {
  const idx = (get<{ n: number | null }>("SELECT MAX(idx) AS n FROM turns WHERE session_id = ?", sessionId)?.n ?? -1) + 1;
  run(
    "INSERT INTO turns (session_id, idx, role, text, metrics, stt_source) VALUES (?, ?, ?, ?, ?, ?)",
    sessionId,
    idx,
    role,
    text,
    metrics ? JSON.stringify(metrics) : null,
    sttSource,
  );
  return idx;
}

// ── Creation ──────────────────────────────────────────────────────────────

const clampLevel = (n: number | undefined, fallback: Level): Level => (n && n >= 1 && n <= 5 ? (Math.round(n) as Level) : fallback);
const voiceFor = (seed: string): "f" | "m" => ([...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % 2 ? "f" : "m");

function briefFromScenario(s: Scenario, focusSkill: SkillId | null): SessionBrief {
  return {
    title: s.title,
    setting: s.setting,
    userRole: s.userRole,
    objective: s.objective,
    counterpart: s.counterpart,
    opener: s.opener,
    targetSkills: s.targetSkills,
    successCriteria: s.successCriteria,
    focusSkill,
  };
}

/** A plan session is judged on one target: say so in the brief the learner sees. */
function withPlan(brief: SessionBrief, plan: CreateSessionRequest["plan"]): SessionBrief {
  if (!plan) return brief;
  const t = plan.target;
  return t ? { ...brief, plan, objective: `${brief.objective} Your focus: ${t.goal}`, successCriteria: [`${AREA_LABEL[t.area]} focus: ${t.goal}`, ...brief.successCriteria] } : { ...brief, plan };
}

function findWorkoutItem(ref: string | undefined) {
  if (!ref) return undefined;
  const [date, ...rest] = ref.split(":");
  return getWorkout(date, false).items.find((i) => i.id === rest.join(":"));
}

export async function createSession(req: CreateSessionRequest): Promise<Session> {
  const profile = getProfile();
  const focus = profile.focusSkill;
  const workoutItem = findWorkoutItem(req.workoutItem);

  if (req.kind === "scenario") {
    const scenario = req.scenarioId ? scenarioById[req.scenarioId] : undefined;
    if (!scenario) throw new CoachError("Unknown scenario", 400);
    const difficulty = clampLevel(req.difficulty, getLevel(scenario.category));
    return loadSession(
      insertSession({
        mode: "conversation",
        category: scenario.category,
        scenarioId: scenario.id,
        difficulty,
        title: scenario.title,
        brief: withPlan(briefFromScenario(scenario, focus && scenario.targetSkills.includes(focus) ? focus : (scenario.targetSkills[0] ?? focus)), req.plan),
        workoutItem: req.workoutItem,
      }),
    );
  }

  if (req.kind === "drill") {
    const type = req.drillType;
    if (!type || !drillById[type]) throw new CoachError("Unknown drill type", 400);
    const difficulty = clampLevel(req.difficulty, getLevel(`drill:${type}`));
    const drill = drillById[type];
    const benchmark = req.plan?.role === "benchmark" || req.plan?.role === "retest";
    const timing = benchmark ? { prepSeconds: 20, speakSeconds: 90, followUps: 0 } : DRILL_TIMING[difficulty];
    let extraInstruction: string | undefined;
    if (type === "phrases") {
      const phrases = all<{ phrase: string }>("SELECT phrase FROM phrases ORDER BY practiced ASC, created_at DESC LIMIT 3").map((p) => p.phrase);
      if (!phrases.length) throw new CoachError("Save a few phrases from your feedback first — then this drill will make you use them.", 400);
      extraInstruction = `Use these expressions naturally in your answer: ${phrases.map((p) => `“${p}”`).join(", ")}`;
      run(`UPDATE phrases SET practiced = practiced + 1 WHERE phrase IN (${phrases.map(() => "?").join(",")})`, ...phrases);
    }
    const planTarget = req.plan?.target;
    if (planTarget) extraInstruction = `Focus on one thing only: ${planTarget.goal}`;
    const generated = req.fixedPrompt
      ? { title: req.fixedPrompt.title, prompt: req.fixedPrompt.prompt, audience: req.fixedPrompt.audience, context: "" }
      : workoutItem?.fixedPrompt
        ? { title: workoutItem.label, prompt: workoutItem.fixedPrompt.prompt, audience: workoutItem.fixedPrompt.audience, context: "" }
        : await generateDrill(type, difficulty, extraInstruction, planTarget ? `${planTarget.title}: ${planTarget.goal}` : undefined);
    const drillFocus = focus && (drill.skills as readonly SkillId[]).includes(focus) ? focus : drill.skills[0];
    const brief: SessionBrief = {
      title: generated.title,
      setting: generated.context || `Audience: ${generated.audience}.`,
      userRole: "You",
      objective: `Answer out loud in about ${timing.speakSeconds} seconds, using the ${FRAMEWORKS[drill.framework].name} structure.`,
      counterpart: { name: generated.audience, role: generated.audience, personality: "Attentive listener", agenda: "Wants a clear, direct answer.", voice: voiceFor(generated.audience) },
      opener: generated.prompt,
      targetSkills: [...drill.skills],
      successCriteria: planTarget
        ? [planTarget.goal, `Within ~${timing.speakSeconds}s`]
        : ["Main point in the first sentence", "Clear structure", `Within ~${timing.speakSeconds}s`, ...(extraInstruction ? ["Uses the target phrases naturally"] : [])],
      focusSkill: drillFocus,
      drill: {
        type,
        prompt: generated.prompt,
        context: generated.context,
        audience: generated.audience,
        framework: drill.framework,
        prepSeconds: timing.prepSeconds,
        speakSeconds: timing.speakSeconds,
        followUps: timing.followUps,
        extraInstruction,
      },
      plan: req.plan,
    };
    return loadSession(insertSession({ mode: "drill", category: null, drillType: type, difficulty, title: generated.title, brief, workoutItem: req.workoutItem }));
  }

  if (req.kind === "rehearsal" || req.kind === "targeted") {
    if (req.kind === "rehearsal" && !req.description?.trim()) throw new CoachError("Describe the conversation you want to rehearse.", 400);
    const scenario = await generateScenario(req.kind, req.description ?? "");
    const difficulty = clampLevel(req.difficulty, req.kind === "rehearsal" ? 3 : getLevel(scenario.category));
    const brief = briefFromScenario(scenario, req.kind === "targeted" ? focus : (scenario.targetSkills[0] ?? focus));
    return loadSession(insertSession({ mode: "conversation", category: scenario.category, difficulty, title: scenario.title, brief, workoutItem: req.workoutItem }));
  }

  throw new CoachError("Unknown session kind", 400);
}

const DrillGenSchema = z.object({
  title: z.string().describe("Short title, e.g. 'Explain caching to your CEO'."),
  prompt: z.string().describe("Exactly what the listener says out loud to the learner. Natural spoken English."),
  audience: z.string().describe("Who is asking, e.g. 'Your non-technical CEO'."),
  context: z.string().describe("0-2 sentences of situation shown before speaking; empty if the prompt is self-explanatory."),
});

async function generateDrill(type: DrillType, level: Level, extraInstruction?: string, focusTarget?: string) {
  const profile = getProfile();
  const drill = drillById[type];
  const recent = all<{ title: string }>("SELECT title FROM sessions WHERE drill_type = ? ORDER BY created_at DESC LIMIT 12", type).map((r) => r.title);
  const fallback = () => {
    const bank = DRILL_BANK[type];
    const pick = bank[Math.floor(Math.random() * bank.length)];
    return { title: `${drill.label}`, prompt: pick.prompt, audience: pick.audience, context: "" };
  };
  if (!llmReady()) return fallback();
  try {
    return await structured({
      system: GENERATOR_SYSTEM,
      effort: "low",
      maxTokens: 4000,
      schema: DrillGenSchema,
      prompt: `Design one "${drill.label}" drill (${drill.blurb}).
Difficulty ${level}/5 (${DIFFICULTY[level].name}): higher levels mean more complex, abstract or high-stakes prompts and tougher audiences. The learner will get ${DRILL_TIMING[level].prepSeconds}s to prepare and should speak for about ${DRILL_TIMING[level].speakSeconds}s.
Skills it should exercise: ${drill.skills.map((s) => skillById[s].label).join(", ")}.
${focusTarget ? `The learner is practising ONE target: ${focusTarget}. Make it a prompt that naturally needs this (e.g. a past story for verb forms, a "should we…?" question for point-first). Keep the topic easy so all their attention can go to the target.\n` : extraInstruction ? `The learner will be asked to use specific phrases; make the prompt one where these fit naturally. ${extraInstruction}\n` : ""}
LEARNER
${learnerContext(profile, getWeaknesses())}

Recently used (don't repeat): ${recent.length ? recent.join(" | ") : "none"}`,
    });
  } catch (err) {
    console.warn("[drill] generation failed, using bank:", (err as Error).message);
    return fallback();
  }
}

const ScenarioGenSchema = z.object({
  title: z.string(),
  category: z.enum(CATEGORIES.map((c) => c.id) as [CategoryId, ...CategoryId[]]),
  summary: z.string(),
  setting: z.string().describe("2-3 sentences of concrete situation with realistic details (numbers, names, stakes)."),
  userRole: z.string(),
  objective: z.string().describe("What success looks like for the learner, one sentence."),
  counterpart: z.object({
    name: z.string(),
    role: z.string(),
    personality: z.string(),
    agenda: z.string().describe("Hidden motivation or worry that drives their reactions."),
    voice: z.enum(["f", "m"]),
  }),
  opener: z.string().describe("The counterpart's first spoken line."),
  targetSkills: z.array(z.enum(SKILL_IDS)).describe("2-4 skills this scenario exercises most."),
  successCriteria: z.array(z.string()).describe("3-4 observable success criteria."),
});

async function generateScenario(kind: "rehearsal" | "targeted", description: string): Promise<Scenario> {
  const profile = getProfile();
  const weaknesses = getWeaknesses();
  const focus = profile.focusSkill;
  const ask =
    kind === "rehearsal"
      ? `The learner has a REAL upcoming conversation and wants to rehearse it. Build the most realistic possible simulation of it, filling gaps with plausible details. Make the counterpart behave like the real person likely will, including likely objections.

Their description: """${description}"""`
      : `Design a fresh role-play that deliberately targets the learner's weak areas${focus ? `, especially ${skillById[focus].label}` : ""}. Top recurring issues: ${weaknesses
          .slice(0, 3)
          .map((w) => w.label)
          .join(", ") || "none recorded yet"}. The situation should naturally force them to confront those weaknesses. ${description ? `Extra request: ${description}` : ""}`;
  const out = await structured({
    system: GENERATOR_SYSTEM,
    effort: "medium",
    maxTokens: 8000,
    schema: ScenarioGenSchema,
    prompt: `${ask}

LEARNER
${learnerContext(profile, weaknesses)}`,
  });
  return { ...out, id: `custom-${randomUUID().slice(0, 8)}`, custom: true };
}

// ── Turns & counterpart ───────────────────────────────────────────────────

export function addUserTurn(
  sessionId: string,
  input: { text: string; words?: TimedWord[] | null; vad?: ClientVoiceActivity | null; frames?: VoiceFrames | null; sttSource: string; prepSeconds?: number | null },
): Turn {
  const row = getRow(sessionId);
  if (row.status !== "active") throw new CoachError("This session is already finished.", 409);
  const clean = input.text.trim();
  if (!clean) throw new CoachError("I didn't catch anything — check your microphone and try again.", 422);
  const metrics = { ...computeMetrics({ text: clean, words: input.words, vad: input.vad, frames: input.frames }), prepSeconds: input.prepSeconds ?? null };
  const idx = addTurn(sessionId, "user", clean, metrics, input.sttSource);
  return getTurns(sessionId).find((t) => t.idx === idx)!;
}

/** Whether the counterpart should say something after the latest user turn. */
export function nextReplyPlan(session: Session): "reply" | "end" {
  const userTurns = session.turns.filter((t) => t.role === "user").length;
  if (session.mode === "retry") return "end";
  if (session.mode === "drill") {
    const asked = session.turns.filter((t) => t.role === "counterpart").length - 1; // minus the prompt
    return asked < (session.brief.drill?.followUps ?? 0) ? "reply" : "end";
  }
  return userTurns >= MAX_USER_TURNS ? "end" : "reply";
}

function replySystem(session: Session): string {
  return session.mode === "drill" ? drillFollowUpSystem(session.brief, session.difficulty) : counterpartSystem(session.brief, session.difficulty, getProfile());
}

/**
 * Called when the user starts answering: gets the counterpart's reply process
 * ready while they speak (only matters for the Claude Code provider).
 */
export function prewarmCounterpart(sessionId: string) {
  const session = loadSession(sessionId);
  if (session.status !== "active" || session.mode === "retry") return;
  if (session.mode === "drill" && (session.brief.drill?.followUps ?? 0) === 0) return;
  prewarmReply(sessionId, replySystem(session), "low");
}

function toMessages(turns: Turn[]): Anthropic.Beta.BetaMessageParam[] {
  const msgs: Anthropic.Beta.BetaMessageParam[] = [];
  if (turns[0]?.role === "counterpart") msgs.push({ role: "user", content: "(The conversation begins. You speak first.)" });
  for (const t of turns) msgs.push({ role: t.role === "user" ? "user" : "assistant", content: t.text });
  return msgs;
}

/**
 * Streams the counterpart's next line. Yields cleaned text deltas (the end marker
 * is never sent to the client) and returns whether the conversation has ended.
 */
export async function* streamCounterpart(sessionId: string): AsyncGenerator<string, { ended: boolean; turn: Turn | null }> {
  const session = loadSession(sessionId);
  if (session.status !== "active") throw new CoachError("This session is already finished.", 409);
  if (session.turns.at(-1)?.role !== "user") throw new CoachError("Waiting for your response first.", 409);
  if (nextReplyPlan(session) === "end") return { ended: true, turn: null };

  let full = "";
  let sent = 0;
  const gen = streamReply({ system: replySystem(session), messages: toMessages(session.turns), effort: "low", maxTokens: 3000, warmSlot: sessionId });
  for await (const delta of gen) {
    full += delta;
    // Hold back anything that could be the start of the end marker.
    let safe = full.replace(END_MARKER, "");
    for (let k = Math.min(END_MARKER.length - 1, safe.length); k > 0; k--) {
      if (END_MARKER.startsWith(safe.slice(-k))) {
        safe = safe.slice(0, -k);
        break;
      }
    }
    if (safe.length > sent) {
      yield safe.slice(sent);
      sent = safe.length;
    }
  }
  const ended = full.includes(END_MARKER);
  const clean = full.replace(END_MARKER, "").trim();
  if (clean.length > sent) yield clean.slice(sent);
  const idx = clean ? addTurn(sessionId, "counterpart", clean, null, null) : null;
  const turn = idx === null ? null : (getTurns(sessionId).find((t) => t.idx === idx) ?? null);
  return { ended, turn };
}

// ── Completion: analysis, progression, memory ─────────────────────────────

function describeMetrics(m: SpeechMetrics | null, source?: string | null): string {
  if (!m) return "";
  const fmt = (r: Record<string, number>) =>
    Object.entries(r)
      .map(([k, v]) => `${k}×${v}`)
      .join(", ");
  const parts = [
    `${m.speakingSeconds}s`,
    m.wpm !== null ? `${m.wpm} wpm` : null,
    `fillers ${m.fillerCount}${m.fillerCount ? ` (${fmt(m.fillers)})` : ""}${m.fillersPerMin !== null ? `, ${m.fillersPerMin}/min (rated ${{ good: "fine", ok: "noticeable", work: "high" }[rateMetric("fillersPerMin", m.fillersPerMin)!]})` : ""}`,
    `hedges ${m.hedgeCount}${m.hedgeCount ? ` (${fmt(m.hedges)})` : ""}`,
    m.timingSource !== "none" ? `pauses ≥1s: ${m.pauseCount}, ≥2s: ${m.longPauseCount} (max ${m.maxPauseSeconds}s)` : null,
    m.latencySeconds !== null ? `started speaking after ${m.latencySeconds}s` : null,
    m.prepSeconds != null ? `self-paced prep: prepared for ${m.prepSeconds}s before starting (not part of latency)` : null,
    m.repetitionCount ? `word repeats ${m.repetitionCount}` : null,
    `longest sentence ${m.longestSentenceWords} words`,
    m.lowConfidenceWords.length ? `recogniser unsure of: ${m.lowConfidenceWords.join(", ")} (weak signal of unclear pronunciation)` : null,
    m.voice ? `voice (measured from audio): ${describeVoice(m.voice)}` : null,
    source !== undefined ? `transcription: ${source ?? "unknown"}` : null,
  ].filter(Boolean);
  return `     delivery: ${parts.join(" · ")}`;
}

function transcriptBlock(session: Session, turns = session.turns): string {
  const c = session.brief.counterpart;
  return turns
    .map((t) =>
      t.role === "counterpart"
        ? `[T${t.idx}] ${c.name}${c.role !== c.name ? ` (${c.role})` : ""}: "${t.text}"`
        : `[T${t.idx}] LEARNER: "${t.text}"${t.coaching?.original ? `\n     (redone after live coaching; first try was: "${t.coaching.original}")` : ""}\n${describeMetrics(t.metrics, t.sttSource)}`,
    )
    .join("\n");
}

function sessionBlock(session: Session): string {
  const b = session.brief;
  const lines = [
    `Type: ${session.mode === "drill" ? "single-response drill" : "live conversation role-play"}`,
    `Title: ${b.title} — difficulty ${session.difficulty}/5 (${DIFFICULTY[session.difficulty].name}: ${DIFFICULTY[session.difficulty].behaviour})`,
    `Setting: ${b.setting}`,
    `Learner's role: ${b.userRole}`,
    `Objective: ${b.objective}`,
    `Counterpart: ${b.counterpart.name === b.counterpart.role ? b.counterpart.role : `${b.counterpart.name}, ${b.counterpart.role}`}`,
    `Success criteria:\n${b.successCriteria.map((s) => `  - ${s}`).join("\n")}`,
    b.focusSkill ? `Session focus skill: ${skillById[b.focusSkill].label}` : null,
    b.drill ? `Drill: suggested structure ${frameworkLine(b.drill.framework)}; target length ~${b.drill.speakSeconds}s; prep time ${b.drill.prepSeconds}s.` : null,
    b.drill?.extraInstruction ? `Drill instruction: ${b.drill.extraInstruction}` : null,
  ];
  return lines.filter(Boolean).join("\n");
}

async function analyze(session: Session): Promise<Analysis> {
  const profile = getProfile();
  const weaknesses = getWeaknesses();
  const agg = aggregateMetrics(session.turns.filter((t) => t.role === "user" && t.metrics).map((t) => t.metrics!));
  const previous = all<{ analysis: string }>(
    "SELECT analysis FROM sessions WHERE status = 'complete' AND analysis IS NOT NULL AND id != ? ORDER BY completed_at DESC LIMIT 1",
    session.id,
  )[0];
  const prevRetry = json<Analysis>(previous?.analysis)?.retry;
  const ratings = getRatings()
    .filter((r) => r.rating !== null)
    .map((r) => `${skillById[r.skill].label} ${Math.round(r.rating!)}`)
    .join(", ");

  // A plan session is judged on its target; any other session still reports on the active target.
  const observed = !session.brief.plan && session.mode !== "retry" ? activeTargetInfo() : null;
  const focus = session.brief.plan?.target ? focusInstructions(session.brief.plan) : observed ? focusInstructions(observed, false) : "";
  const rematch = session.brief.rematch?.gamePlan.length ? rematchInstructions(session.brief.rematch) : "";
  const beginner = effectiveLevel() === "beginner";
  let schema = focus ? AnalysisSchema.extend({ focus_result: FocusResultSchema }) : AnalysisSchema;
  if (rematch) schema = schema.extend({ rematch_result: RematchResultSchema });
  const target = session.brief.plan?.target ?? observed?.target;
  const out = (await structured({
    system: ANALYST_SYSTEM,
    effort: "high",
    schema,
    prompt: `LEARNER
${learnerContext(profile, weaknesses)}
${ratings ? `Current skill ratings (0-100): ${ratings}` : "No ratings yet — this is one of their first sessions."}
${prevRetry ? `Last session's retry instruction was: "${prevRetry.instruction}" — note whether they carried it over.` : ""}

SESSION
${sessionBlock(session)}

TRANSCRIPT
${transcriptBlock(session)}

SESSION DELIVERY TOTALS
${agg ? describeMetrics(agg).trim() : "n/a"}
${focus ? `\n${focus}\n` : ""}${rematch ? `\n${rematch}\n` : ""}${session.turns.some((t) => t.coaching?.original) ? "\nThis was a COACHED PRACTICE session: some answers were redone right after live coaching (their first try is shown). Score the conversation as it finally went, and say in progress_note how many answers needed a redo and what kept coming up.\n" : ""}${beginner ? "\nThis learner is a beginner: give at most 2 priorities, in the simplest words, and keep every example short.\n" : ""}
Analyse this session and coach the learner.`,
  })) as Analysis;
  if (out.focus_result && target) out.focus_target = target;
  return out;
}

async function evaluateRetry(session: Session): Promise<RetryEvaluation> {
  const retry = session.brief.retry!;
  const attempt = session.turns.filter((t) => t.role === "user").at(-1);
  if (!attempt) throw new CoachError("Record your retry first.", 409);
  const root = loadSession(retry.rootSessionId);
  const context = root.turns.filter((t) => t.idx < retry.turnIndex);
  return structured({
    system: RETRY_SYSTEM,
    effort: "medium",
    schema: RetryEvaluationSchema,
    prompt: `SESSION
${sessionBlock(root)}

CONVERSATION UP TO THE MOMENT BEING RETRIED
${transcriptBlock(root, context)}

INSTRUCTION FOR THIS RETRY: ${retry.instruction}
SUCCESS LOOKS LIKE: ${retry.successLooksLike}
Focus weakness: ${tagById[retry.focusTag]?.label ?? retry.focusTag}
This is attempt #${retry.attempt}.

PREVIOUS ATTEMPT
"${retry.previousResponse}"
${describeMetrics(retry.previousMetrics)}

NEW ATTEMPT
"${attempt.text}"
${describeMetrics(attempt.metrics, attempt.sttSource)}

Evaluate the new attempt.`,
  });
}

export async function completeSession(sessionId: string): Promise<Session> {
  const session = loadSession(sessionId);
  if (session.status === "complete") return session;
  if (session.status === "analyzing") throw new CoachError("Already analysing — hang on.", 409);
  const userTurns = session.turns.filter((t) => t.role === "user");
  if (!userTurns.length) throw new CoachError("Say something first — there's nothing to analyse yet.", 409);

  run("UPDATE sessions SET status = 'analyzing' WHERE id = ?", sessionId);
  releaseReply(sessionId);
  const metrics = aggregateMetrics(userTurns.filter((t) => t.metrics).map((t) => t.metrics!));
  try {
    if (session.mode === "retry") {
      const ev = await evaluateRetry(session);
      run(
        `UPDATE sessions SET status = 'complete', retry_eval = ?, overall_score = ?, metrics = ?, completed_at = datetime('now') WHERE id = ?`,
        JSON.stringify(ev),
        ev.score_after,
        metrics ? JSON.stringify(metrics) : null,
        sessionId,
      );
    } else {
      // Conversations also get a game tape (strategy, turn by turn). It runs alongside
      // the analysis so it adds no waiting; if it fails, the review still works.
      const [analysis, tape] = await Promise.all([
        analyze(session),
        session.mode === "conversation"
          ? generateGameTape(session).catch((e) => {
              console.warn("[tape] failed:", (e as Error).message);
              return null;
            })
          : Promise.resolve(null),
      ]);
      if (tape) saveGameTape(sessionId, tape);
      analysis.priorities = analysis.priorities.slice(0, 3);
      analysis.language_fixes = analysis.language_fixes.slice(0, 3);
      analysis.overall_score = Math.max(1, Math.min(10, Math.round(analysis.overall_score * 10) / 10));
      run(
        `UPDATE sessions SET status = 'complete', analysis = ?, overall_score = ?, metrics = ?, completed_at = datetime('now') WHERE id = ?`,
        JSON.stringify(analysis),
        analysis.overall_score,
        metrics ? JSON.stringify(metrics) : null,
        sessionId,
      );
      const change = applyAnalysis({ id: session.id, mode: session.mode, category: session.category, drill_type: session.drillType, difficulty: session.difficulty }, analysis);
      if (change) run("UPDATE sessions SET level_change = ? WHERE id = ?", JSON.stringify(change), sessionId);
      void updateCoachNotes(analysis, session).catch((e) => console.warn("[memory] update failed:", e.message));
      try {
        saveAnalysisLines(session.id, analysis);
      } catch (e) {
        console.warn("[lines] couldn't save:", (e as Error).message);
      }
      if (session.brief.plan) {
        // Benchmark scoring has to finish before the plan can move on, so wait for it.
        await onPlanSessionComplete(loadSession(sessionId), analysis).catch((e) => console.warn("[plan] update failed:", e.message));
      } else {
        try {
          recordObservedTarget(session, analysis);
        } catch (e) {
          console.warn("[plan] couldn't record target result:", (e as Error).message);
        }
      }
    }
  } catch (err) {
    run("UPDATE sessions SET status = 'active' WHERE id = ?", sessionId);
    throw err;
  }
  return loadSession(sessionId);
}

async function updateCoachNotes(analysis: Analysis, session: Session) {
  const profile = getProfile();
  const notes = await text({
    system: MEMORY_SYSTEM,
    effort: "medium",
    maxTokens: 4000,
    prompt: `PREVIOUS NOTES
${profile.coachNotes || "(none yet — this is a new learner)"}

TRACKED STATS
${learnerContext({ ...profile, coachNotes: "" }, getWeaknesses())}

SESSION JUST COMPLETED: ${session.title} (${session.mode}, difficulty ${session.difficulty}/5) — overall ${analysis.overall_score}/10
Verdict: ${analysis.headline}
Priorities: ${analysis.priorities.map((p) => `${p.title} [${p.tag}]`).join("; ")}
Strengths: ${analysis.what_worked.join("; ")}
Scores: ${analysis.scores.map((s) => `${s.skill} ${s.score}`).join(", ")}
Progress note: ${analysis.progress_note || "—"}

Write the updated notes.`,
  });
  if (notes) saveProfile({ coachNotes: notes });
}

// ── Retry loop ────────────────────────────────────────────────────────────

/** Plays a finished conversation (or drill) again, with the game plan from its tape. */
export async function createRematch(sourceId: string, opts: { liveCoach?: boolean } = {}): Promise<Session> {
  let source = loadSession(sourceId);
  if (source.mode === "conversation" && !source.gameTape && source.status === "complete") {
    saveGameTape(source.id, await generateGameTape(source));
    source = loadSession(sourceId);
  }
  const { brief } = rematchBrief(source);
  // Rematches start in practice mode (coach pauses after each answer); switch it off on the brief for a real attempt.
  brief.liveCoach = opts.liveCoach ?? true;
  return loadSession(
    insertSession({
      mode: source.mode,
      category: source.category,
      scenarioId: source.scenarioId,
      drillType: source.drillType,
      difficulty: source.difficulty,
      title: source.title,
      brief,
      parentId: source.id,
    }),
  );
}

/** Generates the game tape for a finished conversation that doesn't have one yet. */
export async function ensureGameTape(sessionId: string): Promise<Session> {
  const s = loadSession(sessionId);
  if (s.mode !== "conversation" || s.status !== "complete") throw new CoachError("Game tapes are for finished conversations.", 409);
  if (!s.gameTape) saveGameTape(sessionId, await generateGameTape(s));
  return loadSession(sessionId);
}

export function createRetry(sourceId: string, turnIndex?: number): Session {
  const source = loadSession(sourceId);
  if (source.status !== "complete") throw new CoachError("Finish the session before retrying.", 409);

  let brief: SessionBrief;
  if (source.mode === "retry") {
    const prev = source.brief.retry!;
    const ev = source.retryEvaluation;
    const attempt = source.turns.filter((t) => t.role === "user").at(-1);
    brief = {
      ...source.brief,
      retry: {
        ...prev,
        sourceSessionId: source.id,
        attempt: prev.attempt + 1,
        previousResponse: attempt?.text ?? prev.previousResponse,
        previousMetrics: attempt?.metrics ?? prev.previousMetrics,
        previousAudio: attempt ? (attempt.audio ? { sessionId: source.id, idx: attempt.idx } : null) : prev.previousAudio,
        instruction: ev?.next_instruction || prev.instruction,
      },
    };
  } else {
    const analysis = source.analysis;
    if (!analysis) throw new CoachError("No analysis to retry from.", 409);
    const userTurns = source.turns.filter((t) => t.role === "user");
    const target = source.turns.find((t) => t.idx === (turnIndex ?? analysis.retry.turn_index) && t.role === "user") ?? userTurns.at(-1)!;
    const counterpartLine = [...source.turns].reverse().find((t) => t.idx < target.idx && t.role === "counterpart")?.text ?? source.brief.opener ?? "";
    const priority = turnIndex !== undefined ? analysis.priorities.find((p) => p.turn_index === turnIndex) : undefined;
    brief = {
      ...source.brief,
      opener: counterpartLine,
      retry: {
        sourceSessionId: source.id,
        rootSessionId: source.id,
        attempt: 1,
        turnIndex: target.idx,
        counterpartLine,
        previousResponse: target.text,
        previousMetrics: target.metrics,
        previousAudio: target.audio ? { sessionId: source.id, idx: target.idx } : null,
        instruction: priority ? priority.fix : analysis.retry.instruction,
        successLooksLike: priority ? priority.example : analysis.retry.success_looks_like,
        focusTag: priority ? priority.tag : analysis.retry.focus_tag,
      },
    };
  }
  brief.opener = brief.retry!.counterpartLine;
  const id = insertSession({
    mode: "retry",
    category: source.category,
    scenarioId: source.scenarioId,
    drillType: source.drillType,
    difficulty: source.difficulty,
    title: source.title,
    brief,
    parentId: source.id,
  });
  return loadSession(id);
}

export function abandonSession(sessionId: string) {
  releaseReply(sessionId);
  const row = getRow(sessionId);
  const hasUser = get<{ n: number }>("SELECT COUNT(*) AS n FROM turns WHERE session_id = ? AND role = 'user'", sessionId)?.n ?? 0;
  if (row.status !== "active") return;
  if (!hasUser) run("DELETE FROM sessions WHERE id = ?", sessionId);
  else run("UPDATE sessions SET status = 'abandoned' WHERE id = ?", sessionId);
  // Abandoned sessions are hidden everywhere, so their recordings would be unreachable.
  deleteSessionAudio(sessionId);
}

// ── Listen back ───────────────────────────────────────────────────────────

/** "YYYY-MM-DD HH:MM:SS" in UTC, the format SQLite's datetime('now') stores. */
const dbTime = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");

/**
 * The most recent finished session from before today that has recordings the
 * learner hasn't listened back to yet. Waiting until the next day is the point:
 * with fresh ears you hear yourself the way other people do.
 */
export function nextListenBack(): ListenBack | null {
  const startOfToday = new Date(`${localDate()}T00:00:00`);
  const since = new Date(startOfToday.getTime() - 30 * 86400000);
  const rows = all<SessionRow>(
    `SELECT * FROM sessions s
      WHERE status = 'complete' AND mode != 'retry' AND listened_at IS NULL
        AND completed_at < ? AND completed_at >= ?
        AND EXISTS (SELECT 1 FROM turns t WHERE t.session_id = s.id AND t.audio IS NOT NULL)
      ORDER BY completed_at DESC`,
    dbTime(startOfToday),
    dbTime(since),
  );
  if (!rows.length) return null;
  const session = loadSession(rows[0].id);
  const analysis = session.analysis;
  const flagged = new Set(analysis?.priorities.map((p) => p.turn_index) ?? []);
  // Only recordings that really exist on disk (a copied database can point at missing files).
  const withAudio = session.turns.filter((t) => t.role === "user" && t.audio && turnAudio(session.id, t.idx));
  if (!withAudio.length) {
    markListened(session.id);
    return nextListenBack();
  }
  // Flagged moments first, then the rest, up to four clips, in conversation order.
  const picked = [...withAudio.filter((t) => flagged.has(t.idx)), ...withAudio.filter((t) => !flagged.has(t.idx))]
    .slice(0, 4)
    .sort((a, b) => a.idx - b.idx);
  // Listen for the one thing you're working on now; otherwise for what the coach flagged.
  const plan = getPlan();
  const target = plan?.status === "active" ? plan.targets.find((t) => t.status === "active") : undefined;
  const top = target ? { title: target.title, fix: target.goal } : analysis?.priorities[0];
  return {
    sessionId: session.id,
    title: session.title,
    mode: session.mode,
    completedAt: session.completedAt ?? session.createdAt,
    score: session.overallScore,
    listenFor: top ? { title: top.title, fix: top.fix } : null,
    clips: picked.map((t) => ({
      idx: t.idx,
      text: t.text,
      prompt: [...session.turns].reverse().find((c) => c.idx < t.idx && c.role === "counterpart")?.text ?? "",
      seconds: t.metrics?.speakingSeconds ?? null,
      flagged: flagged.has(t.idx),
    })),
    remaining: rows.length - 1,
  };
}

export function markListened(sessionId: string) {
  getRow(sessionId);
  run("UPDATE sessions SET listened_at = datetime('now') WHERE id = ?", sessionId);
}
