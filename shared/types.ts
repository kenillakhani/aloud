import { z } from "zod";
import { SKILL_IDS, WEAKNESS_TAG_IDS, type FrameworkId, type SkillId, type WeaknessTag } from "./skills";
import type { CategoryId, Counterpart, DrillType, Level } from "./scenarios";
import type { SpeechMetrics } from "./metrics";
import type { PersonaId } from "./personas";
import type { Level as LearnerLevel, Plan, PlanTarget } from "./plan";
import type { GameTape, LiveCoaching, RematchInfo, RematchResult } from "./conversation";

// ── Structured output schemas (used by the server for Claude, by the client for types) ──

export const AnalysisSchema = z.object({
  overall_score: z.number().describe("Overall performance, 1-10 using the rubric anchors. One decimal allowed."),
  headline: z.string().describe("One sentence, coach's voice: the honest verdict on this session."),
  objective_met: z.enum(["yes", "partly", "no"]),
  what_worked: z.array(z.string()).describe("1-2 specific strengths, each pointing to something they actually said."),
  priorities: z
    .array(
      z.object({
        tag: z.enum(WEAKNESS_TAG_IDS),
        skill: z.enum(SKILL_IDS),
        title: z.string().describe("Short, plain label for the problem, e.g. 'You answered last, not first'."),
        diagnosis: z.string().describe("2-3 sentences: what happened, why it hurt in THIS situation."),
        evidence: z.string().describe("A short verbatim quote from the user's transcript that shows the problem."),
        turn_index: z.number().describe("Index of the user turn the evidence comes from."),
        fix: z.string().describe("One concrete technique to fix it next time."),
        example: z.string().describe("How that moment could have sounded, in natural spoken English."),
      }),
    )
    .describe("The 1-3 most important things to improve, most important first. Never more than 3."),
  scores: z
    .array(z.object({ skill: z.enum(SKILL_IDS), score: z.number().describe("1-10"), note: z.string().describe("One short sentence.") }))
    .describe("Scores only for skills this session genuinely exercised (usually 4-7 skills)."),
  observed_tags: z
    .array(z.object({ tag: z.enum(WEAKNESS_TAG_IDS), severity: z.enum(["minor", "moderate", "major"]), turn_index: z.number() }))
    .describe("Every notable weakness observed (for long-term tracking), including those in priorities."),
  language_fixes: z
    .array(z.object({ original: z.string(), better: z.string(), why: z.string() }))
    .describe("Up to 3 of the most impactful grammar/wording corrections. Skip trivial slips."),
  stronger_version: z.object({
    turn_index: z.number(),
    text: z.string().describe("Rewrite of their weakest important answer: same ideas, their voice, one level better, spoken style."),
  }),
  phrases: z
    .array(z.object({ phrase: z.string(), use_when: z.string() }))
    .describe("2-3 useful spoken expressions that would have helped here."),
  retry: z.object({
    turn_index: z.number().describe("The user turn to redo."),
    focus_tag: z.enum(WEAKNESS_TAG_IDS),
    instruction: z.string().describe("ONE clear instruction for the retry, imperative, under 25 words."),
    success_looks_like: z.string().describe("What a successful retry will sound like, one sentence."),
  }),
  progress_note: z.string().describe("How this compares with their known patterns; empty string if there is no history."),
});

/** Added to the analysis when the session practises one plan target: judged on that target alone. */
export const FocusResultSchema = z.object({
  passed: z.boolean().describe("Did they apply the target well enough in this session? See the pass rule in the prompt."),
  count: z.number().describe("How many times the target problem showed up."),
  mistakes: z
    .array(z.object({ said: z.string().describe("Verbatim from the transcript."), better: z.string().describe("The same words with only the target fixed.") }))
    .describe("Up to 4 instances of the target problem, most instructive first. Empty if none."),
  note: z.string().describe("One sentence, at most 25 words, about the target only."),
});
export type FocusResult = z.infer<typeof FocusResultSchema>;

export type Analysis = z.infer<typeof AnalysisSchema> & {
  focus_result?: FocusResult;
  /** The plan target focus_result was judged against (practice or just the active one). */
  focus_target?: NonNullable<PlanSessionInfo["target"]>;
  rematch_result?: RematchResult;
};

export const RetryEvaluationSchema = z.object({
  fixed: z.enum(["yes", "partly", "no"]),
  score_before: z.number().describe("1-10 for the original answer."),
  score_after: z.number().describe("1-10 for the new attempt."),
  what_changed: z.string().describe("1-2 sentences: concretely what got better (or didn't), quoting the new attempt."),
  still_to_fix: z.string().describe("The single most important remaining issue, or empty if it's genuinely good."),
  next_instruction: z.string().describe("Instruction for another attempt, or empty string if they nailed it."),
  observed_tags: z.array(z.object({ tag: z.enum(WEAKNESS_TAG_IDS), severity: z.enum(["minor", "moderate", "major"]) })),
});
export type RetryEvaluation = z.infer<typeof RetryEvaluationSchema>;

// ── Domain types ──

export interface Profile {
  name: string;
  /** The kind of speaker they're training to become. null until chosen. */
  persona: PersonaId | null;
  /** Self-chosen level. null = let the app infer it from ratings. */
  level: LearnerLevel | null;
  role: string;
  industry: string;
  nativeLanguage: string;
  goals: string;
  priorities: CategoryId[];
  locale: string;
  coachNotes: string;
  focusSkill: SkillId | null;
  focusReason: string;
  onboarded: boolean;
}

export interface DrillBrief {
  type: DrillType;
  prompt: string;
  context: string;
  audience: string;
  framework: FrameworkId;
  prepSeconds: number;
  speakSeconds: number;
  followUps: number;
  extraInstruction?: string;
}

export interface RetryBrief {
  sourceSessionId: string;
  rootSessionId: string;
  attempt: number;
  turnIndex: number;
  counterpartLine: string;
  previousResponse: string;
  previousMetrics: SpeechMetrics | null;
  /** Where the previous attempt's recording lives, if it was kept. */
  previousAudio?: { sessionId: string; idx: number } | null;
  instruction: string;
  successLooksLike: string;
  focusTag: WeaknessTag;
}

export interface SessionBrief {
  title: string;
  setting: string;
  userRole: string;
  objective: string;
  counterpart: Counterpart;
  opener?: string;
  targetSkills: SkillId[];
  successCriteria: string[];
  focusSkill: SkillId | null;
  drill?: DrillBrief;
  retry?: RetryBrief;
  /** Set when the session belongs to the learning plan. */
  plan?: PlanSessionInfo;
  /** Set when this is a rematch: the same conversation played again with a game plan. */
  rematch?: RematchInfo;
  /** Practice mode: pause after each answer that needs fixing, and redo it before continuing. */
  liveCoach?: boolean;
}

export interface PlanSessionInfo {
  planId: string;
  role: "benchmark" | "retest" | "practice";
  /** For practice: the one target this session is judged on. */
  target?: Pick<PlanTarget, "id" | "area" | "title" | "goal" | "checkFor" | "voiceCheck">;
}

export type SessionMode = "conversation" | "drill" | "retry";
export type SessionStatus = "active" | "analyzing" | "complete" | "abandoned";

export interface Turn {
  idx: number;
  role: "counterpart" | "user";
  text: string;
  metrics: SpeechMetrics | null;
  sttSource: string | null;
  /** A recording of this (user) turn is stored and can be played back. */
  audio: boolean;
  /** Live coaching given right after this answer (practice mode). */
  coaching?: LiveCoaching | null;
  createdAt: string;
}

export interface LevelChange {
  key: string;
  from: Level;
  to: Level;
}

export interface Session {
  id: string;
  mode: SessionMode;
  category: CategoryId | null;
  scenarioId: string | null;
  drillType: DrillType | null;
  difficulty: Level;
  title: string;
  brief: SessionBrief;
  status: SessionStatus;
  parentId: string | null;
  workoutItem: string | null;
  overallScore: number | null;
  analysis: Analysis | null;
  retryEvaluation: RetryEvaluation | null;
  metrics: SpeechMetrics | null;
  levelChange: LevelChange | null;
  /** Conversation-level coaching: the winning path and a turn-by-turn breakdown. */
  gameTape: GameTape | null;
  createdAt: string;
  completedAt: string | null;
  turns: Turn[];
}

export interface SessionSummary {
  id: string;
  mode: SessionMode;
  title: string;
  /** 2+ when this is a replay of an earlier conversation or drill. */
  attempt: number;
  category: CategoryId | null;
  drillType: DrillType | null;
  difficulty: Level;
  overallScore: number | null;
  status: SessionStatus;
  createdAt: string;
  headline: string | null;
}

export interface SkillRating {
  skill: SkillId;
  rating: number | null;
  reps: number;
  delta: number | null; // change over the last ~5 scored sessions
}

export interface WeaknessStat {
  tag: WeaknessTag;
  skill: SkillId;
  label: string;
  tip: string;
  weight: number;
  count: number;
  recentCount: number;
  previousCount: number;
  trend: "improving" | "worsening" | "stable" | "new";
}

export interface WorkoutItem {
  id: string;
  kind: "drill" | "scenario";
  drillType?: DrillType;
  scenarioId?: string;
  difficulty: Level;
  label: string;
  reason: string;
  minutes: number;
  done: boolean;
  sessionId?: string;
  fixedPrompt?: { prompt: string; audience: string };
}

export interface Dashboard {
  profile: Profile;
  streak: number;
  totalSessions: number;
  practiceMinutesThisWeek: number;
  ratings: SkillRating[];
  weaknesses: WeaknessStat[];
  workout: { date: string; calibration: boolean; items: WorkoutItem[] };
  recent: SessionSummary[];
  levels: Record<string, Level>;
}

export interface ProgressData {
  sessions: { id: string; date: string; title: string; mode: SessionMode; score: number | null; difficulty: Level; wpm: number | null; fillersPerMin: number | null; latency: number | null; hedges: number | null; prep: number | null }[];
  skillHistory: Record<string, { date: string; score: number }[]>;
  ratings: SkillRating[];
  weaknesses: WeaknessStat[];
  levels: Record<string, Level>;
  retryStats: { attempts: number; fixed: number; partly: number };
}

export interface Phrase {
  id: number;
  phrase: string;
  useWhen: string;
  sessionId: string | null;
  createdAt: string;
  practiced: number;
}

export interface AppConfig {
  llmReady: boolean;
  llm: "api" | "claude-code";
  stt: "deepgram" | "browser";
  tts: "deepgram" | "browser";
  model: string;
}

export interface CreateSessionRequest {
  kind: "scenario" | "drill" | "rehearsal" | "targeted";
  scenarioId?: string;
  drillType?: DrillType;
  difficulty?: Level;
  description?: string; // rehearsal: the real situation
  workoutItem?: string;
  /** Drill: use this prompt instead of generating one. */
  fixedPrompt?: { title: string; prompt: string; audience: string };
  /** The session belongs to the learning plan. */
  plan?: PlanSessionInfo;
}

export interface PlanView {
  plan: Plan | null;
  /** Mastery for each target id. */
  mastery: Record<string, import("./plan").Mastery>;
  /** Reps done today on the active target, by kind. */
  today: Partial<Record<import("./plan").RepKind, number>>;
  level: LearnerLevel;
}

/** A past session to listen back to with fresh ears (at least a day later). */
export interface ListenBack {
  sessionId: string;
  title: string;
  mode: SessionMode;
  completedAt: string;
  score: number | null;
  /** What the coach flagged, so they know what to listen for. */
  listenFor: { title: string; fix: string } | null;
  clips: { idx: number; text: string; prompt: string; seconds: number | null; flagged: boolean }[];
  /** How many more sessions are waiting after this one. */
  remaining: number;
}
