// The adaptive layer: turns individual session analyses into a long-term model of
// the learner (skill ratings, recurring weaknesses, difficulty levels) and uses it
// to decide what they should practise next. Deliberately deterministic so the
// behaviour is predictable and testable; the LLM judges, this code decides.

import { all, get, json, run, tx } from "../db";
import { SCENARIOS, type CategoryId, type DrillType, type Level } from "../../shared/scenarios";
import { SKILL_IDS, skillById, tagById, type SkillId, type WeaknessTag } from "../../shared/skills";
import { personaById, type PersonaId } from "../../shared/personas";
import type { Level as LearnerLevel } from "../../shared/plan";
import type { Analysis, LevelChange, SkillRating, WeaknessStat, WorkoutItem } from "../../shared/types";
import { getFocusSetCount, getProfile, saveProfile, setFocusSetCount } from "./profile";

export const DEFAULT_LEVEL: Level = 2;
const SEVERITY_WEIGHT = { minor: 1, moderate: 2, major: 3 } as const;
const RATING_ALPHA = 0.3;
const WINDOW = 12; // sessions considered for weakness tracking
const DECAY = 0.85;

export const levelKeyFor = (s: { mode: string; category: string | null; drill_type: string | null }): string | null =>
  s.mode === "conversation" && s.category ? s.category : s.mode === "drill" && s.drill_type ? `drill:${s.drill_type}` : null;

export function localDate(d = new Date()): string {
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
}
export const parseDbDate = (s: string) => new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z");

// ── Levels ────────────────────────────────────────────────────────────────

export function getLevel(key: string): Level {
  return (get<{ level: number }>("SELECT level FROM levels WHERE key = ?", key)?.level ?? DEFAULT_LEVEL) as Level;
}

export function allLevels(): Record<string, Level> {
  return Object.fromEntries(all<{ key: string; level: number }>("SELECT key, level FROM levels").map((r) => [r.key, r.level as Level]));
}

function setLevel(key: string, level: Level) {
  run(
    `INSERT INTO levels (key, level, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET level = excluded.level, updated_at = excluded.updated_at`,
    key,
    level,
  );
}

/**
 * Level up after 3 strong sessions at the current level; level down after 2
 * rough ones. Hysteresis keeps a single lucky or bad day from moving you.
 */
export function decideLevel(level: Level, recentScoresAtLevel: number[]): Level {
  const last3 = recentScoresAtLevel.slice(0, 3);
  const last2 = recentScoresAtLevel.slice(0, 2);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  if (last3.length === 3 && avg(last3) >= 7.3 && level < 5) return (level + 1) as Level;
  if (last2.length === 2 && avg(last2) < 4.5 && level > 1) return (level - 1) as Level;
  return level;
}

function updateLevel(key: string): LevelChange | null {
  const current = getLevel(key);
  const scores = all<{ overall_score: number; mode: string; category: string | null; drill_type: string | null }>(
    `SELECT overall_score, mode, category, drill_type FROM sessions
     WHERE status = 'complete' AND overall_score IS NOT NULL AND difficulty = ? AND mode != 'retry'
     ORDER BY completed_at DESC LIMIT 20`,
    current,
  )
    .filter((s) => levelKeyFor(s) === key)
    .map((s) => s.overall_score);
  const next = decideLevel(current, scores);
  if (next === current) return null;
  setLevel(key, next);
  return { key, from: current, to: next };
}

// ── Skill ratings ─────────────────────────────────────────────────────────

/** Rating target for a 1-10 score: harder situations earn a little more credit. */
export const ratingTarget = (score: number, difficulty: Level) => Math.max(0, Math.min(100, score * 10 + (difficulty - 3) * 3));

export function nextRating(prev: number | null, score: number, difficulty: Level): number {
  const target = ratingTarget(score, difficulty);
  return prev === null ? target : Math.round((prev + RATING_ALPHA * (target - prev)) * 10) / 10;
}

export function getRatings(): SkillRating[] {
  const rows = Object.fromEntries(all<{ skill: string; rating: number; reps: number }>("SELECT skill, rating, reps FROM skill_ratings").map((r) => [r.skill, r]));
  return SKILL_IDS.map((skill) => {
    const recent = all<{ score: number }>("SELECT score FROM skill_scores WHERE skill = ? ORDER BY id DESC LIMIT 6", skill).map((r) => r.score);
    const a = recent.slice(0, 3);
    const b = recent.slice(3, 6);
    const mean = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / xs.length;
    return {
      skill,
      rating: rows[skill]?.rating ?? null,
      reps: rows[skill]?.reps ?? 0,
      delta: a.length && b.length ? Math.round((mean(a) - mean(b)) * 10) : null,
    };
  });
}

// ── Weakness tracking ─────────────────────────────────────────────────────

interface TagEvent {
  sessionRank: number; // 0 = most recent session
  tag: WeaknessTag;
  severity: keyof typeof SEVERITY_WEIGHT;
}

export function summarizeWeaknesses(events: TagEvent[], sessionsInWindow: number): WeaknessStat[] {
  const byTag = new Map<WeaknessTag, TagEvent[]>();
  for (const e of events) {
    if (!tagById[e.tag]) continue;
    byTag.set(e.tag, [...(byTag.get(e.tag) ?? []), e]);
  }
  const stats: WeaknessStat[] = [];
  for (const [tag, list] of byTag) {
    const sessions = new Set(list.map((e) => e.sessionRank));
    const weight = list.reduce((acc, e) => acc + SEVERITY_WEIGHT[e.severity] * DECAY ** e.sessionRank, 0);
    const recentCount = [...sessions].filter((r) => r < 5).length;
    const previousCount = [...sessions].filter((r) => r >= 5 && r < 10).length;
    const recentWindow = Math.min(5, sessionsInWindow);
    const previousWindow = Math.max(0, Math.min(5, sessionsInWindow - 5));
    let trend: WeaknessStat["trend"] = "stable";
    if (previousWindow === 0) trend = "new";
    else {
      const recentRate = recentCount / recentWindow;
      const previousRate = previousCount / previousWindow;
      if (previousCount === 0 && recentCount > 0) trend = "new";
      else if (recentRate < previousRate - 0.15) trend = "improving";
      else if (recentRate > previousRate + 0.15) trend = "worsening";
    }
    const def = tagById[tag];
    stats.push({ tag, skill: def.skill, label: def.label, tip: def.tip, weight: Math.round(weight * 10) / 10, count: sessions.size, recentCount, previousCount, trend });
  }
  return stats.sort((a, b) => b.weight - a.weight);
}

export function getWeaknesses(): WeaknessStat[] {
  const sessions = all<{ id: string }>(
    "SELECT id FROM sessions WHERE status = 'complete' AND mode != 'retry' ORDER BY completed_at DESC LIMIT ?",
    WINDOW,
  );
  if (!sessions.length) return [];
  const rank = new Map(sessions.map((s, i) => [s.id, i]));
  const placeholders = sessions.map(() => "?").join(",");
  const events = all<{ session_id: string; tag: string; severity: string }>(
    `SELECT session_id, tag, severity FROM weakness_events WHERE session_id IN (${placeholders})`,
    ...sessions.map((s) => s.id),
  ).map((e) => ({ sessionRank: rank.get(e.session_id)!, tag: e.tag as WeaknessTag, severity: e.severity as TagEvent["severity"] }));
  return summarizeWeaknesses(events, sessions.length);
}

// ── Focus selection ───────────────────────────────────────────────────────

const FOCUS_ORDER: SkillId[] = ["structure", "fluency", "conciseness", "confidence", "clarity", "objections", "persuasion", "explaining", "sentences", "vocabulary", "grammar", "selling"];

export function rankFocus(weaknesses: WeaknessStat[], ratings: SkillRating[]): { skill: SkillId; priority: number }[] {
  const ratingOf = Object.fromEntries(ratings.map((r) => [r.skill, r.rating]));
  return FOCUS_ORDER.map((skill) => {
    const w = weaknesses.filter((x) => x.skill === skill).reduce((a, x) => a + x.weight, 0);
    const r = ratingOf[skill];
    const gap = r === null || r === undefined ? 0 : Math.max(0, 70 - r) / 5;
    return { skill, priority: Math.round((w + gap) * 10) / 10 };
  }).sort((a, b) => b.priority - a.priority || FOCUS_ORDER.indexOf(a.skill) - FOCUS_ORDER.indexOf(b.skill));
}

function refreshFocus(completedCount: number) {
  const profile = getProfile();
  const weaknesses = getWeaknesses();
  const ranked = rankFocus(weaknesses, getRatings());
  const top = ranked[0];
  const current = ranked.find((r) => r.skill === profile.focusSkill);
  const sinceSet = completedCount - getFocusSetCount();
  const shouldSwitch =
    !profile.focusSkill || sinceSet >= 5 || (current !== undefined && top.skill !== current.skill && top.priority > current.priority * 1.4 + 1);
  if (!shouldSwitch || top.priority === 0) {
    if (!profile.focusSkill) saveProfile({ focusSkill: "structure", focusReason: "Organising thoughts quickly is the foundation for everything else." });
    return;
  }
  const topTag = weaknesses.find((w) => w.skill === top.skill);
  const reason = topTag
    ? `${topTag.label} showed up in ${topTag.recentCount || topTag.count} of your recent sessions.`
    : `${skillById[top.skill].label} is currently your lowest-rated skill.`;
  if (top.skill !== profile.focusSkill) setFocusSetCount(completedCount);
  else if (sinceSet >= 5) setFocusSetCount(completedCount);
  saveProfile({ focusSkill: top.skill, focusReason: reason });
}

// ── Applying a finished session ───────────────────────────────────────────

export function applyAnalysis(session: { id: string; mode: string; category: string | null; drill_type: string | null; difficulty: number }, analysis: Analysis): LevelChange | null {
  const difficulty = session.difficulty as Level;
  return tx(() => {
    for (const s of analysis.scores) {
      if (!skillById[s.skill]) continue;
      const score = Math.max(1, Math.min(10, s.score));
      run("INSERT INTO skill_scores (session_id, skill, score, difficulty) VALUES (?, ?, ?, ?)", session.id, s.skill, score, difficulty);
      const prev = get<{ rating: number; reps: number }>("SELECT rating, reps FROM skill_ratings WHERE skill = ?", s.skill);
      run(
        `INSERT INTO skill_ratings (skill, rating, reps, updated_at) VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(skill) DO UPDATE SET rating = excluded.rating, reps = excluded.reps, updated_at = excluded.updated_at`,
        s.skill,
        nextRating(prev?.rating ?? null, score, difficulty),
        (prev?.reps ?? 0) + 1,
      );
    }
    // One event per tag per session (keep the most severe) so counts mean "sessions where it happened".
    const tags = new Map<string, keyof typeof SEVERITY_WEIGHT>();
    for (const t of analysis.observed_tags) {
      if (!tagById[t.tag]) continue;
      const prev = tags.get(t.tag);
      if (!prev || SEVERITY_WEIGHT[t.severity] > SEVERITY_WEIGHT[prev]) tags.set(t.tag, t.severity);
    }
    for (const p of analysis.priorities) if (tagById[p.tag] && !tags.has(p.tag)) tags.set(p.tag, "moderate");
    for (const [tag, severity] of tags) {
      run("INSERT INTO weakness_events (session_id, tag, skill, severity) VALUES (?, ?, ?, ?)", session.id, tag, tagById[tag as WeaknessTag].skill, severity);
    }
    const key = levelKeyFor(session);
    const change = key ? updateLevel(key) : null;
    const completed = get<{ n: number }>("SELECT COUNT(*) AS n FROM sessions WHERE status = 'complete' AND mode != 'retry'")?.n ?? 0;
    refreshFocus(completed);
    return change;
  });
}

// ── Daily workout ─────────────────────────────────────────────────────────

const FOCUS_DRILL: Record<SkillId, DrillType> = {
  fluency: "impromptu",
  grammar: "answer",
  vocabulary: "phrases",
  sentences: "explain",
  structure: "opinion",
  clarity: "explain",
  conciseness: "summarize",
  confidence: "opinion",
  persuasion: "pitch",
  explaining: "explain",
  objections: "objection",
  selling: "pitch",
  voice: "impromptu",
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function pickScenario(focus: SkillId, priorities: CategoryId[], recentIds: string[], seed: string, personaScenarios: string[] = []) {
  let pool = SCENARIOS.filter((s) => s.targetSkills.includes(focus) && !recentIds.includes(s.id));
  if (!pool.length) pool = SCENARIOS.filter((s) => !recentIds.includes(s.id));
  if (!pool.length) pool = SCENARIOS;
  // The persona's own conversations first, then the situations they said matter.
  const persona = pool.filter((s) => personaScenarios.includes(s.id));
  const preferred = pool.filter((s) => priorities.includes(s.category));
  if (persona.length) pool = persona;
  else if (preferred.length) pool = preferred;
  // Scenarios where the focus skill is listed earlier are more on-target.
  pool = [...pool].sort((a, b) => a.targetSkills.indexOf(focus) - b.targetSkills.indexOf(focus));
  const top = pool.slice(0, Math.max(3, Math.ceil(pool.length / 2)));
  return top[hash(seed) % top.length];
}

/** Three short reps to find a baseline, phrased for the persona they picked. */
export function calibrationFor(personaId: PersonaId | null): WorkoutItem[] {
  const persona = personaById[personaId ?? "other"] ?? personaById.other;
  return persona.calibration.map((rep, i) => ({
    id: `cal-${i + 1}`,
    kind: "drill",
    drillType: rep.drillType,
    difficulty: 2,
    label: rep.label,
    reason: rep.reason,
    minutes: 3,
    done: false,
    fixedPrompt: { prompt: rep.prompt, audience: rep.audience },
  }));
}

export function getWorkout(date = localDate(), create = true): { date: string; calibration: boolean; items: WorkoutItem[] } {
  const completed = get<{ n: number }>("SELECT COUNT(*) AS n FROM sessions WHERE status = 'complete' AND mode != 'retry'")?.n ?? 0;
  let items = json<WorkoutItem[]>(get<{ plan: string }>("SELECT plan FROM workouts WHERE date = ?", date)?.plan);
  let calibration = items?.some((i) => i.id.startsWith("cal-")) ?? false;
  if (!items && !create) return { date, calibration: false, items: [] };
  if (!items) {
    calibration = completed === 0;
    items = calibration ? calibrationFor(getProfile().persona) : buildDailyWorkout(date);
    run("INSERT OR REPLACE INTO workouts (date, plan) VALUES (?, ?)", date, JSON.stringify(items));
  }
  const done = all<{ id: string; workout_item: string }>(
    "SELECT id, workout_item FROM sessions WHERE workout_item LIKE ? AND status = 'complete'",
    `${date}:%`,
  );
  const doneMap = new Map(done.map((d) => [d.workout_item.split(":").slice(1).join(":"), d.id]));
  return { date, calibration, items: items.map((i) => ({ ...i, done: doneMap.has(i.id), sessionId: doneMap.get(i.id) })) };
}

export function buildDailyWorkout(date: string): WorkoutItem[] {
  const profile = getProfile();
  const focus = profile.focusSkill ?? "structure";
  const focusDrill = FOCUS_DRILL[focus] === "phrases" && !(get<{ n: number }>("SELECT COUNT(*) AS n FROM phrases")?.n ?? 0) ? "explain" : FOCUS_DRILL[focus];
  const recent = all<{ scenario_id: string }>("SELECT scenario_id FROM sessions WHERE scenario_id IS NOT NULL ORDER BY created_at DESC LIMIT 8").map((r) => r.scenario_id);
  const scenario = pickScenario(focus, profile.priorities, recent, date, profile.persona ? personaById[profile.persona].scenarioIds : []);
  const topTag = getWeaknesses().find((w) => w.skill === focus);
  const warmLevel = Math.max(1, getLevel("drill:impromptu") - 1) as Level;
  const focusLabel = skillById[focus].label.toLowerCase();
  return [
    {
      id: "warmup",
      kind: "drill",
      drillType: focusDrill === "impromptu" ? "explain" : "impromptu",
      difficulty: warmLevel,
      label: "Warm-up rep",
      reason: "Get words flowing before the main work. Low stakes — just keep talking.",
      minutes: 2,
      done: false,
    },
    {
      id: "focus",
      kind: "drill",
      drillType: focusDrill,
      difficulty: getLevel(`drill:${focusDrill}`),
      label: "Focus drill",
      reason: topTag ? `Targets ${focusLabel}. ${topTag.tip}` : `Targets ${focusLabel}.`,
      minutes: 3,
      done: false,
    },
    {
      id: "main",
      kind: "scenario",
      scenarioId: scenario.id,
      difficulty: getLevel(scenario.category),
      label: scenario.title,
      reason: `A live conversation that demands ${focusLabel}.`,
      minutes: 7,
      done: false,
    },
  ];
}

// ── Learner level ─────────────────────────────────────────────────────────

/** The level they chose, or one inferred from the language and thinking ratings. */
export function effectiveLevel(): LearnerLevel {
  const chosen = getProfile().level;
  if (chosen) return chosen;
  const core = getRatings().filter((r) => ["grammar", "vocabulary", "sentences", "structure", "clarity"].includes(r.skill) && r.rating !== null);
  if (!core.length) return "beginner";
  const avg = core.reduce((a, r) => a + r.rating!, 0) / core.length;
  return avg < 52 ? "beginner" : avg < 70 ? "intermediate" : "advanced";
}

// ── Habit stats ───────────────────────────────────────────────────────────

export function getStreak(today = localDate()): number {
  const days = new Set(
    all<{ created_at: string }>("SELECT created_at FROM sessions WHERE status = 'complete'").map((r) => localDate(parseDbDate(r.created_at))),
  );
  let streak = 0;
  const d = new Date(today + "T12:00:00");
  // Today not practised yet doesn't break the streak.
  if (!days.has(localDate(d))) d.setDate(d.getDate() - 1);
  while (days.has(localDate(d))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

export function practiceMinutesThisWeek(): number {
  const since = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 19).replace("T", " ");
  const rows = all<{ metrics: string | null }>("SELECT metrics FROM sessions WHERE status = 'complete' AND created_at >= ?", since);
  const seconds = rows.reduce((acc, r) => acc + (json<{ speakingSeconds: number }>(r.metrics)?.speakingSeconds ?? 0), 0);
  return Math.round(seconds / 60);
}
