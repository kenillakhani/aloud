// The learning plan engine: builds a personal plan from the learner's history,
// serves practice for ONE target at a time, grades each rep on that target
// alone, and decides (deterministically) when a target is mastered.

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { all, get, json, run } from "../db";
import { CoachError, structured } from "../llm";
import { WEAKNESS_TAG_IDS, tagById } from "../../shared/skills";
import { aggregateVoice, describeVoice } from "../../shared/voice";
import { checkLine, masteryOf, words, AREA_LABEL, type BuildPrompt, type LineItem, type Plan, type PlanTarget, type RepKind, type RepResult, type RepRow } from "../../shared/plan";
import type { SpeechMetrics } from "../../shared/metrics";
import type { Analysis, PlanSessionInfo, PlanView, Session } from "../../shared/types";
import type { GameTape } from "../../shared/conversation";
import type { DrillType } from "../../shared/scenarios";
import { getProfile, saveProfile } from "../engine/profile";
import { effectiveLevel, getRatings, localDate, pickScenario } from "../engine/progression";
import { personaById } from "../../shared/personas";
import { createSession } from "./sessions";
import { learnerContext, PLAIN_LANGUAGE } from "./prompts";
import { getWeaknesses } from "../engine/progression";

// ── Storage ───────────────────────────────────────────────────────────────

export function getPlan(): Plan | null {
  return json<Plan>(get<{ data: string }>("SELECT data FROM plans WHERE current = 1 ORDER BY created_at DESC LIMIT 1")?.data);
}

function savePlan(plan: Plan) {
  run(
    `INSERT INTO plans (id, data) VALUES (?, ?)
     ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = datetime('now')`,
    plan.id,
    JSON.stringify(plan),
  );
}

function requirePlan(): Plan {
  const plan = getPlan();
  if (!plan) throw new CoachError("Build your learning plan first.", 409);
  return plan;
}

function requireTarget(plan: Plan, targetId: string): PlanTarget {
  const t = plan.targets.find((x) => x.id === targetId);
  if (!t) throw new CoachError("Unknown target", 404);
  return t;
}

function repsFor(planId: string, targetId: string): RepRow[] {
  return all<{ kind: RepKind; passed: number; day: string }>("SELECT kind, passed, day FROM reps WHERE plan_id = ? AND target_id = ? ORDER BY id", planId, targetId).map((r) => ({
    kind: r.kind,
    passed: !!r.passed,
    day: r.day,
  }));
}

function recordRep(plan: Plan, targetId: string, kind: RepKind, prompt: string, result: RepResult, sessionId?: string) {
  run(
    "INSERT INTO reps (plan_id, target_id, kind, prompt, said, passed, result, session_id, day) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    plan.id,
    targetId,
    kind,
    prompt,
    result.said,
    result.passed ? 1 : 0,
    JSON.stringify(result),
    sessionId ?? null,
    localDate(),
  );
}

export function planView(): PlanView {
  const plan = getPlan();
  const mastery: PlanView["mastery"] = {};
  const today: PlanView["today"] = {};
  if (plan) {
    for (const t of plan.targets) mastery[t.id] = masteryOf(repsFor(plan.id, t.id));
    const active = plan.targets.find((t) => t.status === "active");
    if (active) {
      for (const r of all<{ kind: RepKind; n: number }>(
        "SELECT kind, COUNT(*) AS n FROM reps WHERE plan_id = ? AND target_id = ? AND day = ? GROUP BY kind",
        plan.id,
        active.id,
        localDate(),
      ))
        today[r.kind] = r.n;
    }
  }
  return { plan, mastery, today, level: effectiveLevel() };
}

// ── Building the plan ─────────────────────────────────────────────────────

const PLAN_SYSTEM = `You are a speaking coach designing a personal learning plan for one learner. The plan replaces "practise everything and read a long report" with deliberate practice: ONE narrow target at a time, practised until it becomes automatic, then the next.

RULES FOR TARGETS
- 4 to 6 targets. Each must be NARROW enough to master in about a week of short daily practice: one grammar pattern (e.g. "The verb after did / didn't / will / can"), one thinking habit (e.g. "Say your point in the first sentence"), one vocabulary habit (e.g. "Use the exact word, not a translated phrase"), or one vocal habit (e.g. "Pause between ideas, not inside them"). Never a broad area like "grammar" or "structure".
- Pick by real impact on the listener and by frequency in THEIR history. Quote counts.
- Order: foundations first. Usually the grammar pattern that most often breaks their sentences, then the thinking habit that most hurts clarity, then vocabulary, then voice. Change the order only with a clear reason.
- Examples come from their own transcripts and coach corrections, verbatim where possible (fix only the target in "right"; keep their words otherwise). "key" is the 1–4 corrected words that carry the fix (e.g. "didn't go"). For thinking targets, "wrong" is their real rambling or buried opening and "right" a clear version in their voice, key empty. For a voice target, "wrong" is empty and "right" is a 2–3 sentence passage from their world with " | " marking where to pause; key empty.
- Rules: 2–3 short bullets in plain words a beginner understands. No grammar jargon ("the base verb", not "bare infinitive").
- check_for tells a grader exactly what counts as a mistake for THIS target and nothing else.
- voice_check: for a voice target pick what is measured from the audio (pauses, melody, volume or pace); "none" for all other targets.
- Include a voice target only when the evidence supports it (pause, filler, pace or voice-tag patterns, or voice measurements).

${PLAIN_LANGUAGE}`;

const PlanGenSchema = z.object({
  summary: z.string().describe("Two plain sentences to the learner: where they are now and what this plan fixes first."),
  level: z.enum(["beginner", "intermediate", "advanced"]).describe("Honest assessment from the evidence."),
  targets: z
    .array(
      z.object({
        area: z.enum(["grammar", "thinking", "vocabulary", "voice"]),
        title: z.string().describe("Short name, e.g. 'The verb after didn't / will / can'."),
        goal: z.string().describe("The one habit to build, imperative, under 14 words."),
        why: z.string().describe("1–2 sentences with how often it happened, quoting them once."),
        rule: z.array(z.string()).describe("2–3 short bullets."),
        examples: z.array(z.object({ wrong: z.string(), right: z.string(), key: z.string(), why: z.string().describe("Under 15 words.") })).describe("4–6 examples."),
        tags: z.array(z.enum(WEAKNESS_TAG_IDS)).describe("The weakness tags this target fixes."),
        check_for: z.string(),
        voice_check: z.enum(["none", "pauses", "melody", "volume", "pace"]),
      }),
    )
    .describe("In the order to work on them."),
});

function historyBlock(): string {
  const tagCounts = all<{ tag: string; n: number }>("SELECT tag, COUNT(DISTINCT session_id) AS n FROM weakness_events GROUP BY tag ORDER BY n DESC LIMIT 20");
  const fixes = all<{ analysis: string }>("SELECT analysis FROM sessions WHERE analysis IS NOT NULL ORDER BY created_at DESC LIMIT 20")
    .flatMap((r) => json<Analysis>(r.analysis)?.language_fixes ?? [])
    .slice(0, 40);
  const transcripts = all<{ text: string }>(
    `SELECT t.text FROM turns t JOIN sessions s ON s.id = t.session_id
      WHERE t.role = 'user' AND s.status = 'complete' ORDER BY t.created_at DESC LIMIT 8`,
  ).map((t) => t.text.slice(0, 700));
  const voices = all<{ metrics: string }>("SELECT metrics FROM sessions WHERE status = 'complete' AND metrics IS NOT NULL ORDER BY created_at DESC LIMIT 12")
    .map((r) => json<SpeechMetrics>(r.metrics))
    .filter((m): m is SpeechMetrics => !!m?.voice)
    .map((m) => ({ voice: m.voice!, seconds: m.speakingSeconds }));
  const voice = aggregateVoice(voices);
  const sessions = get<{ n: number }>("SELECT COUNT(*) AS n FROM sessions WHERE status = 'complete'")?.n ?? 0;
  return `SESSIONS COMPLETED: ${sessions}

WEAKNESS TAGS (number of sessions each appeared in):
${tagCounts.map((t) => `- ${t.tag} (${tagById[t.tag as keyof typeof tagById]?.label ?? t.tag}): ${t.n}`).join("\n") || "none yet"}

COACH'S LANGUAGE CORRECTIONS (their words → better):
${fixes.map((f) => `- "${f.original}" → "${f.better}" (${f.why})`).join("\n") || "none yet"}

THEIR RECENT ANSWERS (speech-to-text, verbatim):
${transcripts.map((t, i) => `${i + 1}. "${t}"`).join("\n") || "none yet"}

VOICE MEASURED FROM AUDIO: ${voice ? describeVoice(voice) : "not measured yet (older sessions predate voice analysis)"}

SKILL RATINGS (0–100): ${getRatings()
    .filter((r) => r.rating !== null)
    .map((r) => `${r.skill} ${Math.round(r.rating!)}`)
    .join(", ") || "none"}`;
}

const BENCHMARK = { prompt: "Tell me about a recent challenge at work: what happened, what you did about it, and what you learned.", audience: "A senior colleague you respect", seconds: 90 };

export async function buildPlan(): Promise<Plan> {
  const profile = getProfile();
  const out = await structured({
    system: PLAN_SYSTEM,
    effort: "high",
    schema: PlanGenSchema,
    prompt: `LEARNER
${learnerContext(profile, getWeaknesses())}

${historyBlock()}

Design the plan.`,
  });
  if (!out.targets.length) throw new CoachError("The coach couldn't build a plan. Try again.", 502);
  // Retire the old plan; its reps stay for history.
  run("UPDATE plans SET current = 0");
  const plan: Plan = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    status: "benchmark",
    summary: out.summary,
    benchmark: BENCHMARK,
    benchmarkSessionId: null,
    retestSessionId: null,
    targets: out.targets.slice(0, 6).map((t, i) => ({
      id: `t${i + 1}`,
      area: t.area,
      title: t.title,
      goal: t.goal,
      why: t.why,
      rule: t.rule.slice(0, 3),
      examples: t.examples.slice(0, 6).map((e) => ({ id: randomUUID().slice(0, 8), wrong: e.wrong, right: e.right, key: t.area === "grammar" || t.area === "vocabulary" ? e.key : "", why: e.why })),
      tags: t.tags,
      checkFor: t.check_for,
      voiceCheck: t.area === "voice" ? (t.voice_check === "none" ? "pauses" : t.voice_check) : "none",
      status: "todo",
    })),
  };
  if (!profile.level) saveProfile({ level: out.level });
  savePlan(plan);
  return plan;
}

// ── Choosing and finishing targets ────────────────────────────────────────

export function selectTarget(targetId: string): Plan {
  const plan = requirePlan();
  const target = requireTarget(plan, targetId);
  for (const t of plan.targets) if (t.status === "active") t.status = "todo";
  target.status = "active";
  target.startedAt ??= new Date().toISOString();
  savePlan(plan);
  return plan;
}

/** Marks a target mastered (the checklist is advisory: the learner decides) and activates the next one. */
export function masterTarget(targetId: string): Plan {
  const plan = requirePlan();
  const target = requireTarget(plan, targetId);
  target.status = "mastered";
  target.masteredAt = new Date().toISOString();
  const next = plan.targets.find((t) => t.status === "todo");
  if (next) {
    next.status = "active";
    next.startedAt ??= new Date().toISOString();
  } else if (plan.status === "active") plan.status = "retest";
  savePlan(plan);
  return plan;
}

// ── Plan sessions: benchmark, retest, drill, conversation ─────────────────

const DRILL_FOR: Record<PlanTarget["area"], DrillType> = { grammar: "summarize", thinking: "opinion", vocabulary: "explain", voice: "impromptu" };
const SKILL_FOR = { grammar: "grammar", thinking: "structure", vocabulary: "vocabulary", voice: "fluency" } as const;

const targetInfo = (t: PlanTarget): NonNullable<PlanSessionInfo["target"]> => ({ id: t.id, area: t.area, title: t.title, goal: t.goal, checkFor: t.checkFor, voiceCheck: t.voiceCheck });

export async function startPlanSession(kind: "benchmark" | "retest" | "drill" | "conversation", targetId?: string): Promise<Session> {
  const plan = requirePlan();
  if (kind === "benchmark" || kind === "retest") {
    return createSession({
      kind: "drill",
      drillType: "answer",
      difficulty: 2,
      fixedPrompt: { title: kind === "benchmark" ? "Benchmark" : "Retest", prompt: plan.benchmark.prompt, audience: plan.benchmark.audience },
      plan: { planId: plan.id, role: kind },
    });
  }
  const target = targetId ? requireTarget(plan, targetId) : plan.targets.find((t) => t.status === "active");
  if (!target) throw new CoachError("Pick a target to work on first.", 409);
  const info: PlanSessionInfo = { planId: plan.id, role: "practice", target: targetInfo(target) };
  if (kind === "drill") return createSession({ kind: "drill", drillType: DRILL_FOR[target.area], plan: info });
  const recent = all<{ scenario_id: string }>("SELECT scenario_id FROM sessions WHERE scenario_id IS NOT NULL ORDER BY created_at DESC LIMIT 8").map((r) => r.scenario_id);
  const profile = getProfile();
  const scenario = pickScenario(SKILL_FOR[target.area], profile.priorities, recent, `${localDate()}-${target.id}`, profile.persona ? personaById[profile.persona].scenarioIds : []);
  return createSession({ kind: "scenario", scenarioId: scenario.id, difficulty: effectiveLevel() === "beginner" ? 2 : undefined, plan: info });
}

/** The analyst's extra instructions for a session that practises one target. */
export function focusInstructions(info: PlanSessionInfo, lead = true): string {
  const t = info.target!;
  return `${lead ? "THE LEARNER IS PRACTISING ONE TARGET IN THIS SESSION" : "THE LEARNER'S CURRENT PLAN TARGET (they are working on it in every session)"}
Target (${AREA_LABEL[t.area]}): ${t.title}. The habit: ${t.goal}
What counts as a mistake: ${t.checkFor}
Fill focus_result for THIS TARGET ONLY. passed = the target problem showed up at most once per ~45 seconds of speech and never in a way that broke understanding${t.voiceCheck !== "none" ? "; for this voice target, base it mainly on the measured voice numbers" : ""}.${lead ? " Make priority #1 about this target if it showed up at all; keep any other priority to one." : " Choose the priorities as usual; don't force them toward the target."}`;
}

/** The active plan target, for sessions that weren't started from the plan. */
export function activeTargetInfo(): PlanSessionInfo | null {
  const plan = getPlan();
  const t = plan?.status === "active" ? plan.targets.find((x) => x.status === "active") : undefined;
  return plan && t ? { planId: plan.id, role: "practice", target: targetInfo(t) } : null;
}

/**
 * Any drill or conversation is practice for the active target: the plan is the
 * one focus everywhere, so a session started from Practice counts too.
 */
export function recordObservedTarget(session: Session, analysis: Analysis) {
  const info = activeTargetInfo();
  if (!info?.target || !analysis.focus_result || session.brief.plan || session.mode === "retry") return;
  const plan = getPlan()!;
  const fr = analysis.focus_result;
  const kind = session.mode === "drill" ? "drill" : "conversation";
  recordRep(plan, info.target.id, kind, session.title, { kind, passed: fr.passed, said: "", note: fr.note, mistakes: fr.mistakes }, session.id);
  saveTargetLines(info.target.id, fr.mistakes, session.id);
}

/** Called when a plan session's analysis is done. */
export async function onPlanSessionComplete(session: Session, analysis: Analysis) {
  const info = session.brief.plan;
  if (!info) return;
  const plan = getPlan();
  if (!plan || plan.id !== info.planId) return;
  if (info.role === "practice" && info.target && analysis.focus_result) {
    const fr = analysis.focus_result;
    recordRep(
      plan,
      info.target.id,
      session.mode === "drill" ? "drill" : "conversation",
      session.title,
      { kind: session.mode === "drill" ? "drill" : "conversation", passed: fr.passed, said: "", note: fr.note, mistakes: fr.mistakes },
      session.id,
    );
    saveTargetLines(info.target.id, fr.mistakes, session.id);
    return;
  }
  if (info.role === "benchmark" || info.role === "retest") {
    const scores = await scoreTargets(plan, session, analysis);
    for (const s of scores.targets) {
      const t = plan.targets.find((x) => x.id === s.id);
      if (t) t[info.role === "benchmark" ? "baseline" : "retest"] = { score: s.score, count: s.count, evidence: s.evidence, note: s.note };
    }
    if (info.role === "benchmark") {
      plan.benchmarkSessionId = session.id;
      plan.baselineNote = scores.overall_note;
      plan.status = "active";
      if (!plan.targets.some((t) => t.status === "active")) {
        const first = plan.targets.find((t) => t.status === "todo");
        if (first) {
          first.status = "active";
          first.startedAt = new Date().toISOString();
        }
      }
    } else {
      plan.retestSessionId = session.id;
      plan.retestNote = scores.overall_note;
      plan.status = "complete";
    }
    savePlan(plan);
  }
}

const ScoreSchema = z.object({
  targets: z.array(
    z.object({
      id: z.string(),
      score: z.number().describe("1–10 on this target only. 10 = never a problem; 5 = clear, regular problem; 1 = constant."),
      count: z.number().describe("How many times the target problem occurred."),
      evidence: z.string().describe("One short verbatim quote showing it, or empty if absent."),
      note: z.string().describe("One sentence."),
    }),
  ),
  overall_note: z.string().describe("Two sentences on where they stand across all targets."),
});

async function scoreTargets(plan: Plan, session: Session, analysis: Analysis) {
  const answer = session.turns.filter((t) => t.role === "user");
  const metrics = answer.map((t) => t.metrics).find((m) => m?.voice);
  const before = plan.benchmarkSessionId && session.brief.plan?.role === "retest" ? json<Analysis>(get<{ analysis: string }>("SELECT analysis FROM sessions WHERE id = ?", plan.benchmarkSessionId)?.analysis) : null;
  return structured({
    system: `You score one spoken answer against a learner's personal targets, one target at a time, strictly and consistently. Scores must be comparable between a benchmark and a later retest of the same question.\n\n${PLAIN_LANGUAGE}`,
    effort: "medium",
    schema: ScoreSchema,
    prompt: `QUESTION: "${plan.benchmark.prompt}"

ANSWER (speech-to-text, verbatim):
${answer.map((t) => `"${t.text}"`).join("\n")}
${metrics?.voice ? `\nVOICE MEASURED FROM AUDIO: ${describeVoice(metrics.voice)}` : ""}
${metrics ? `DELIVERY: ${metrics.wpm ?? "?"} wpm, ${metrics.fillerCount} fillers, ${metrics.longPauseCount} pauses over 2s` : ""}

THE FULL REVIEW OF THIS ANSWER ALREADY SAID (stay consistent with it; never call an area strong if it scored below 6 there):
Overall ${analysis.overall_score}/10. ${analysis.scores.map((x) => `${x.skill} ${x.score}/10`).join(", ")}. Verdict: ${analysis.headline}

TARGETS
${plan.targets.map((t) => `- id ${t.id} (${t.area}): ${t.title}. Mistake = ${t.checkFor}${before ? `. Benchmark score was ${t.baseline?.score ?? "?"}.` : ""}`).join("\n")}

Score every target.`,
  });
}

/**
 * Sentence-workshop reps are clear-thinking practice: while a thinking target
 * is active, they count toward its mastery like short answers do.
 */
export function creditActiveTarget(kind: "build", passed: boolean, prompt: string, said: string) {
  const plan = getPlan();
  const target = plan?.status === "active" ? plan.targets.find((t) => t.status === "active") : undefined;
  if (!plan || !target || target.area !== "thinking") return;
  recordRep(plan, target.id, kind, prompt, { kind, passed, said, note: "" });
}

// ── Lines: "say this instead of this" ─────────────────────────────────────

function saveTargetLines(targetId: string, mistakes: { said: string; better: string }[], sessionId: string) {
  for (const m of mistakes) {
    if (!m.said.trim() || !m.better.trim() || m.said.trim() === m.better.trim()) continue;
    run("INSERT OR IGNORE INTO lines (wrong, right, why, session_id, target_id) VALUES (?, ?, '', ?, ?)", m.said.trim(), m.better.trim(), sessionId, targetId);
  }
}

/** Corrections from any analysis go into the general deck, for "Practise these lines". */
export function saveAnalysisLines(sessionId: string, analysis: Analysis) {
  for (const f of analysis.language_fixes) {
    if (!f.original.trim() || !f.better.trim()) continue;
    run("INSERT OR IGNORE INTO lines (wrong, right, why, session_id) VALUES (?, ?, ?, ?)", f.original.trim(), f.better.trim(), f.why, sessionId);
  }
}

const LineGenSchema = z.object({
  items: z.array(z.object({ wrong: z.string(), right: z.string(), key: z.string(), why: z.string().describe("Under 15 words.") })),
});

async function generateLines(target: PlanTarget, n: number, avoid: string[]): Promise<LineItem[]> {
  const out = await structured({
    system: "You write short spoken-English practice lines for one learner and one target. Each line is a single sentence from the learner's own work world, at their level.",
    effort: "low",
    schema: LineGenSchema,
    prompt: `TARGET (${target.area}): ${target.title}. The habit: ${target.goal}
What counts as a mistake: ${target.checkFor}
${target.area === "voice" ? `Write ${n} items where "wrong" is empty and "right" is a 2–3 sentence passage with " | " where the speaker should pause. Key empty.` : `Write ${n} items. "wrong" contains exactly ONE mistake of this target, the way this learner really makes it; "right" fixes only that. "key" = the 1–4 corrected words${target.area === "thinking" ? " (empty for thinking targets: wrong is a rambling or buried version, right is a clear one)" : ""}.`}
Keep sentences short and natural to say out loud.

LEARNER
${learnerContext(getProfile(), [])}

Already used (don't repeat): ${avoid.slice(0, 20).join(" | ") || "none"}`,
  });
  return out.items.map((i) => ({ id: randomUUID().slice(0, 8), wrong: i.wrong, right: i.right, key: target.area === "grammar" || target.area === "vocabulary" ? i.key : "", why: i.why }));
}

/** Lines for one target: their own examples first, then saved mistakes, topped up with generated ones. */
export async function linesForTarget(targetId: string, n: number): Promise<LineItem[]> {
  const plan = requirePlan();
  const target = requireTarget(plan, targetId);
  const said = new Map(
    all<{ prompt: string; n: number }>("SELECT prompt, SUM(passed) AS n FROM reps WHERE plan_id = ? AND target_id = ? AND kind IN ('shadow','fix') GROUP BY prompt", plan.id, target.id).map((r) => [r.prompt, r.n]),
  );
  const saved = all<{ id: number; wrong: string; right: string; why: string }>("SELECT id, wrong, right, why FROM lines WHERE target_id = ? ORDER BY said_right ASC, id DESC LIMIT 30", target.id).map(
    (l) => ({ id: `l${l.id}`, wrong: l.wrong, right: l.right, key: "", why: l.why }),
  );
  // Least-practised first, so every line gets its turn.
  let pool = [...target.examples, ...saved].sort((a, b) => (said.get(a.right) ?? 0) - (said.get(b.right) ?? 0));
  if (pool.length < n) {
    const extra = await generateLines(target, Math.max(4, n - pool.length + 2), pool.map((p) => p.right)).catch(() => []);
    for (const e of extra) run("INSERT OR IGNORE INTO lines (wrong, right, why, target_id) VALUES (?, ?, ?, ?)", e.wrong, e.right, e.why, target.id);
    pool = [...pool, ...extra];
  }
  return pool.slice(0, n);
}

/** The better lines from a conversation's game tape: what to say at each moment. */
function tapeLines(sessionId: string): LineItem[] {
  const tape = json<GameTape>(get<{ game_tape: string | null }>("SELECT game_tape FROM sessions WHERE id = ?", sessionId)?.game_tape);
  if (!tape) return [];
  const said = new Map(all<{ idx: number; text: string }>("SELECT idx, text FROM turns WHERE session_id = ?", sessionId).map((t) => [t.idx, t.text]));
  return tape.turns
    .filter((t) => t.better_line.trim() && t.outcome !== "gained")
    .map((t) => ({ id: randomUUID().slice(0, 8), wrong: (said.get(t.turn_index) ?? t.you_did).slice(0, 240), right: t.better_line, key: "", why: t.they_needed }));
}

/** Lines from one session's feedback: practise exactly the sentences the coach corrected. */
export function linesForSession(sessionId: string): LineItem[] {
  const row = get<{ analysis: string | null; retry_eval: string | null }>("SELECT analysis, retry_eval FROM sessions WHERE id = ?", sessionId);
  if (!row) throw new CoachError("Session not found", 404);
  const a = json<Analysis>(row.analysis);
  if (!a) return [];
  const items: LineItem[] = [
    ...a.language_fixes.map((f) => ({ id: randomUUID().slice(0, 8), wrong: f.original, right: f.better, key: "", why: f.why })),
    ...(a.focus_result?.mistakes ?? []).map((m) => ({ id: randomUUID().slice(0, 8), wrong: m.said, right: m.better, key: "", why: "" })),
    ...a.priorities.map((p) => ({ id: randomUUID().slice(0, 8), wrong: p.evidence, right: p.example, key: "", why: p.title })),
    ...tapeLines(sessionId),
  ];
  // The same sentence often shows up as a focus mistake, a language fix and a priority: keep one.
  const norm = (t: string) => words(t).join(" ");
  const kept: LineItem[] = [];
  for (const i of items) {
    const w = norm(i.wrong);
    if (!i.right.trim() || !w) continue;
    if (kept.some((k) => { const kw = norm(k.wrong); return kw.includes(w) || w.includes(kw); })) continue;
    kept.push(i);
  }
  return kept;
}

// ── Short answers ("build it") ────────────────────────────────────────────

const BuildGenSchema = z.object({
  prompts: z.array(z.object({ prompt: z.string().describe("A question, as said out loud."), hint: z.string().describe("How to apply the target here, under 12 words."), seconds: z.number() })),
});

export async function buildPrompts(targetId: string, n: number): Promise<BuildPrompt[]> {
  const plan = requirePlan();
  const target = requireTarget(plan, targetId);
  const recent = all<{ prompt: string }>("SELECT prompt FROM reps WHERE plan_id = ? AND target_id = ? AND kind = 'build' ORDER BY id DESC LIMIT 20", plan.id, target.id).map((r) => r.prompt);
  const out = await structured({
    system:
      "You write short spoken-practice questions that force one specific habit. Each is answered out loud in 20–40 seconds. Questions come from the learner's real work and life, and are simple enough that thinking about content never crowds out the target.",
    effort: "low",
    schema: BuildGenSchema,
    prompt: `Write ${n} questions for this target.
TARGET (${target.area}): ${target.title}. The habit: ${target.goal}
Design questions that naturally need the target (e.g. a past-tense story for verb forms, "should we…?" for point-first, describing a thing for articles, a 3-step explanation for pauses).

LEARNER
${learnerContext(getProfile(), [])}

Don't repeat: ${recent.join(" | ") || "none"}`,
  });
  return out.prompts.slice(0, n).map((p) => ({ id: randomUUID().slice(0, 8), prompt: p.prompt, hint: p.hint, seconds: Math.min(60, Math.max(15, Math.round(p.seconds))) }));
}

const BuildEvalSchema = z.object({
  passed: z.boolean(),
  mistakes: z.array(z.object({ said: z.string().describe("Verbatim."), better: z.string().describe("Same words, only the target fixed.") })).describe("Only mistakes of THIS target, at most 3."),
  note: z.string().describe("One sentence, at most 20 words, about the target only. Warm and direct."),
  better_version: z.string().describe("Their answer with only the target fixed and nothing else changed. Empty if there was nothing to fix."),
});

// ── Grading a rep ─────────────────────────────────────────────────────────

/** Deterministic grading for voice targets, from the measured audio. */
function gradeVoice(target: PlanTarget, m: SpeechMetrics, marks: number): { passed: boolean; note: string } {
  const v = m.voice;
  if (!v) return { passed: false, note: "Couldn't measure your voice on that one. Check the mic and try again." };
  switch (target.voiceCheck) {
    case "melody": {
      const st = v.pitchVariationSt ?? 0;
      return { passed: st >= 2.4, note: st >= 2.4 ? `Good melody: ${st} semitones of movement.` : `Still flat (${st} semitones). Lift your voice on one key word per sentence.` };
    }
    case "volume": {
      const ok = (v.levelDb ?? -60) >= -34 && (v.endDropDb ?? 0) <= 6;
      return { passed: ok, note: ok ? "Strong all the way to the last word." : (v.endDropDb ?? 0) > 6 ? `Your voice dropped ${v.endDropDb} dB at the ends. Land the last word.` : "Too soft. Speak to the back wall." };
    }
    case "pace": {
      const wpm = m.wpm ?? 0;
      const ok = wpm >= 110 && wpm <= 165 && (v.longestRunSeconds ?? 0) <= 10;
      return { passed: ok, note: ok ? `Steady pace: ${wpm} words a minute, with breathing room.` : wpm > 165 ? `Too fast (${wpm} wpm). Slow down and stop after each point.` : `${wpm} wpm with ${v.longestRunSeconds}s without a pause. Breathe between points.` };
    }
    default: {
      // Pauses: enough of them, and in the right places.
      const enough = v.pauseTotal >= Math.max(2, Math.ceil(marks * 0.6));
      const placed = v.pausePlacement === null ? m.pauseCount >= Math.max(1, Math.ceil(marks * 0.5)) : v.pausePlacement >= 70;
      return {
        passed: enough && placed,
        note: !enough
          ? `Only ${v.pauseTotal} pause${v.pauseTotal === 1 ? "" : "s"}. Stop fully at each mark.`
          : !placed
            ? `${v.pausesMidThought} pause${v.pausesMidThought === 1 ? "" : "s"} landed mid-thought. Pause after the idea, not inside it.`
            : `${v.pausesBetweenIdeas} pauses, in the right places. That sounds deliberate.`,
      };
    }
  }
}

export async function evaluateRep(input: { targetId: string | null; kind: "shadow" | "fix" | "build"; item: LineItem | BuildPrompt; said: string; metrics: SpeechMetrics }): Promise<RepResult> {
  const plan = input.targetId ? requirePlan() : null;
  const target = plan && input.targetId ? requireTarget(plan, input.targetId) : null;
  let result: RepResult;

  if (input.kind === "shadow" || input.kind === "fix") {
    const item = input.item as LineItem;
    if (target?.area === "voice") {
      const marks = item.right.split("|").length - 1;
      const read = checkLine(input.said, { right: item.right.replace(/\|/g, " "), key: "" }, "fix");
      const voice = gradeVoice(target, input.metrics, marks);
      result = { kind: input.kind, passed: read.similarity >= 0.5 && voice.passed, said: input.said, note: read.similarity < 0.5 ? "Read the passage as written, then focus on the pauses." : voice.note };
    } else {
      const check = checkLine(input.said, item, input.kind);
      result = {
        kind: input.kind,
        passed: check.passed,
        said: input.said,
        missing: check.missing,
        note: check.passed
          ? input.kind === "shadow"
            ? "Right. Say it once more without looking, so it sticks."
            : "Fixed it from memory. That's the habit forming."
          : check.missing.length
            ? `Listen for: “${item.key || item.right}”. You didn't say ${check.missing.map((w) => `“${w}”`).join(", ")}.`
            : "Close, but not the same sentence. Read it once more, slowly.",
      };
    }
    if (result.passed && !target) run("UPDATE lines SET said_right = said_right + 1 WHERE right = ?", item.right);
  } else {
    if (!target) throw new CoachError("Short answers belong to a plan target.", 400);
    const prompt = input.item as BuildPrompt;
    if (target.area === "voice") {
      const v = gradeVoice(target, input.metrics, 3);
      result = { kind: "build", passed: v.passed, said: input.said, note: v.note };
    } else {
      const out = await structured({
        system:
          "You grade ONE spoken answer on ONE target and nothing else. Ignore every other kind of mistake: the learner is deliberately practising one thing at a time. Be fair: speech-to-text adds small glitches; don't count those.",
        effort: "low",
        schema: BuildEvalSchema,
        prompt: `TARGET (${target.area}): ${target.title}. The habit: ${target.goal}
What counts as a mistake: ${target.checkFor}
Pass rule: no target mistakes, or one small one in an answer longer than ~30 seconds.

QUESTION: "${prompt.prompt}"
ANSWER (${input.metrics.speakingSeconds}s): "${input.said}"`,
      });
      result = { kind: "build", passed: out.passed, said: input.said, note: out.note, mistakes: out.mistakes.slice(0, 3), betterVersion: out.better_version || undefined };
      saveTargetLines(target.id, out.mistakes, "");
    }
  }

  if (plan && target) {
    recordRep(plan, target.id, input.kind, "right" in input.item ? input.item.right : input.item.prompt, result);
    if (result.passed && (input.kind === "shadow" || input.kind === "fix")) run("UPDATE lines SET said_right = said_right + 1 WHERE target_id = ? AND right = ?", target.id, (input.item as LineItem).right);
    result.progress = masteryOf(repsFor(plan.id, target.id));
  }
  return result;
}
