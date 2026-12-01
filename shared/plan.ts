// The learning plan: one target at a time.
//
// The coach reads every past session and builds a short, personal list of
// targets (e.g. "the verb after didn't", "say your point first", "pause
// between ideas"). You work on ONE until a clear mastery checklist is met,
// then pick the next. A benchmark recorded at the start is re-recorded at the
// end, so you can see and hear whether the targets added up to real change.
//
// Each focus session climbs the same ladder, all on the one target:
//   learn → say it right (shadow) → fix it yourself → short answers → drill → conversation

import type { WeaknessTag } from "./skills";

export type TargetArea = "grammar" | "thinking" | "vocabulary" | "voice";
export type VoiceCheck = "none" | "pauses" | "melody" | "volume" | "pace";
export type Level = "beginner" | "intermediate" | "advanced";

export const AREA_LABEL: Record<TargetArea, string> = { grammar: "Grammar", thinking: "Clear thinking", vocabulary: "Vocabulary", voice: "Voice" };

export const LEVELS: { id: Level; label: string; blurb: string }[] = [
  { id: "beginner", label: "Beginner", blurb: "Grammar slips and searching for words still get in the way. Build the foundations first." },
  { id: "intermediate", label: "Intermediate", blurb: "Mostly correct and understood. Working on structure, precision and confidence." },
  { id: "advanced", label: "Advanced", blurb: "Clear and accurate. Sharpening persuasion, presence and high-pressure moments." },
];

/** One sentence to practise: their own wrong version, the right one, and the words that make it right. */
export interface LineItem {
  id: string;
  wrong: string;
  right: string;
  /** The corrected words inside `right` (1–4 words) that must be said. Empty = judge the whole line. */
  key: string;
  why: string;
}

export interface BuildPrompt {
  id: string;
  prompt: string;
  hint: string;
  seconds: number;
}

export interface TargetScore {
  score: number;
  count: number;
  evidence: string;
  note: string;
}

export interface PlanTarget {
  id: string;
  area: TargetArea;
  title: string;
  /** The one habit, imperative, short. */
  goal: string;
  why: string;
  rule: string[];
  examples: LineItem[];
  tags: WeaknessTag[];
  /** What the grader checks, and only that. */
  checkFor: string;
  voiceCheck: VoiceCheck;
  status: "todo" | "active" | "mastered";
  startedAt?: string;
  masteredAt?: string;
  baseline?: TargetScore;
  retest?: TargetScore;
}

export interface Plan {
  id: string;
  createdAt: string;
  status: "benchmark" | "active" | "retest" | "complete";
  summary: string;
  benchmark: { prompt: string; audience: string; seconds: number };
  benchmarkSessionId: string | null;
  retestSessionId: string | null;
  baselineNote?: string;
  retestNote?: string;
  targets: PlanTarget[];
}

export type RepKind = "shadow" | "fix" | "build" | "drill" | "conversation";

export interface RepResult {
  kind: RepKind;
  passed: boolean;
  said: string;
  /** Short, about the target only. */
  note: string;
  /** For line reps: which key words were missing. */
  missing?: string[];
  mistakes?: { said: string; better: string }[];
  betterVersion?: string;
  progress?: Mastery;
}

export interface RepRow {
  kind: RepKind;
  passed: boolean;
  day: string;
}

// ── Mastery ────────────────────────────────────────────────────────────────

export const MASTERY_RULES = {
  lines: 10, // correct "say it right" + "fix it" reps
  buildWindow: 8, // of the last 8 short answers…
  buildPassed: 6, // …6 must pass
  drills: 2,
  conversations: 1,
  days: 2, // practised on at least 2 different days: a habit, not a fluke
};

export interface Mastery {
  checks: { key: string; label: string; have: number; need: number; done: boolean }[];
  percent: number;
  mastered: boolean;
}

export function masteryOf(reps: RepRow[]): Mastery {
  const R = MASTERY_RULES;
  const lines = reps.filter((r) => (r.kind === "shadow" || r.kind === "fix") && r.passed).length;
  const builds = reps.filter((r) => r.kind === "build").slice(-R.buildWindow);
  const buildsPassed = builds.filter((r) => r.passed).length;
  const drills = reps.filter((r) => r.kind === "drill" && r.passed).length;
  const convos = reps.filter((r) => r.kind === "conversation" && r.passed).length;
  const days = new Set(reps.filter((r) => r.passed).map((r) => r.day)).size;
  const checks = [
    { key: "lines", label: "Lines said correctly", have: lines, need: R.lines },
    { key: "build", label: `Short answers passed (of last ${R.buildWindow})`, have: buildsPassed, need: R.buildPassed },
    { key: "drill", label: "Drills passed", have: drills, need: R.drills },
    { key: "conversation", label: "Conversations passed", have: convos, need: R.conversations },
    { key: "days", label: "Different days practised", have: days, need: R.days },
  ].map((c) => ({ ...c, have: Math.min(c.have, c.need), done: c.have >= c.need }));
  const percent = Math.round((checks.reduce((a, c) => a + c.have / c.need, 0) / checks.length) * 100);
  return { checks, percent, mastered: checks.every((c) => c.done) };
}

// ── Checking a spoken line ──────────────────────────────────────────────────

const FILLERS = new Set(["um", "umm", "uh", "uhh", "uhm", "erm", "er", "ah", "hmm", "like"]);
const CONTRACTIONS: [RegExp, string][] = [
  [/\bcan't\b/g, "cannot"],
  [/\bwon't\b/g, "will not"],
  [/\bn't\b/g, " not"],
  [/\b(\w+)'re\b/g, "$1 are"],
  [/\b(\w+)'ve\b/g, "$1 have"],
  [/\b(\w+)'ll\b/g, "$1 will"],
  [/\b(\w+)'d\b/g, "$1 would"],
  [/\bi'm\b/g, "i am"],
  [/\b(it|that|there|what|here|he|she)'s\b/g, "$1 is"],
];

export function words(text: string): string[] {
  let t = text.toLowerCase().replace(/[’‘]/g, "'");
  for (const [re, rep] of CONTRACTIONS) t = t.replace(re, rep);
  return t
    .replace(/n't\b/g, " not")
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !FILLERS.has(w));
}

/** Longest common subsequence length of two word lists. */
function lcs(a: string[], b: string[]): number {
  const dp = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[b.length];
}

/** Does `said` contain the key words in order, with at most `slack` extra words between them? */
function containsInOrder(said: string[], key: string[], slack = 1): boolean {
  if (!key.length) return true;
  for (let start = 0; start < said.length; start++) {
    if (said[start] !== key[0]) continue;
    let k = 1;
    let gap = 0;
    for (let i = start + 1; i < said.length && k < key.length; i++) {
      if (said[i] === key[k]) {
        k++;
        gap = 0;
      } else if (++gap > slack) break;
    }
    if (k === key.length) return true;
  }
  return false;
}

/**
 * Checks a spoken attempt at a line. Speech recognition isn't perfect, so the
 * whole sentence only has to be close; the key words that carry the fix have
 * to be there, in order. Shadowing (reading the right version) is held to a
 * stricter overall match than fixing it from memory.
 */
export function checkLine(said: string, item: Pick<LineItem, "right" | "key">, mode: "shadow" | "fix"): { passed: boolean; similarity: number; missing: string[] } {
  const s = words(said);
  const r = words(item.right);
  const k = words(item.key);
  const similarity = r.length ? lcs(s, r) / Math.max(r.length, Math.min(s.length, r.length * 1.5)) : 0;
  // A key can be several separate pieces ("an agent, a chatbot"): each must be said.
  const keyOk = item.key
    .split(/[,;]|\.\.\.|…/)
    .map(words)
    .filter((c) => c.length)
    .every((chunk) => containsInOrder(s, chunk));
  const missing = k.filter((w) => !s.includes(w));
  const need = mode === "shadow" ? 0.72 : 0.55;
  return { passed: keyOk && similarity >= need, similarity: Math.round(similarity * 100) / 100, missing: keyOk ? [] : missing.length ? missing : k };
}

/** The daily focus session: how many reps of each step. */
export const SESSION_SHAPE = { shadow: 4, fix: 4, build: 4 } as const;
