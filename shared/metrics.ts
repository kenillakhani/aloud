// Deterministic delivery metrics. These are computed, not judged by the LLM:
// counting fillers or measuring pauses is something code does reliably, and the
// numbers are handed to the analyst so its feedback is grounded in facts.

import { aggregateVoice, computeVoice, type VoiceFrames, type VoiceMetrics } from "./voice";

export interface TimedWord {
  word: string;
  start: number; // seconds from the start of the recording
  end: number;
  confidence?: number;
  /** The word with its punctuation, when the recogniser provides it. Used to place pauses. */
  punctuated?: string;
}

export interface ClientVoiceActivity {
  /** Total recording length. */
  durationMs: number;
  /** When speech was first detected, relative to recording start. Null if never. */
  speechStartMs: number | null;
  /** When speech was last detected. */
  speechEndMs: number | null;
  /** Silent gaps between speech segments (already filtered to >= ~700ms). */
  pauses: { startMs: number; endMs: number }[];
}

export interface SpeechMetrics {
  wordCount: number;
  speakingSeconds: number;
  wpm: number | null;
  fillerCount: number;
  fillersPerMin: number | null;
  fillers: Record<string, number>;
  hedgeCount: number;
  hedges: Record<string, number>;
  repetitionCount: number;
  pauseCount: number; // pauses >= 1s inside the answer
  longPauseCount: number; // pauses >= 2s
  maxPauseSeconds: number;
  latencySeconds: number | null; // time to first word
  sentenceCount: number;
  avgSentenceWords: number;
  longestSentenceWords: number;
  lowConfidenceWords: string[];
  timingSource: "words" | "vad" | "none";
  /** Self-paced drills only: seconds spent preparing before pressing start. */
  prepSeconds?: number | null;
  /** Vocal delivery measured from the audio: volume, melody, pause placement, clarity. */
  voice?: VoiceMetrics | null;
}

const HESITATION_SOUNDS = new Set(["um", "umm", "uh", "uhh", "uhm", "erm", "er", "ah", "ahh", "hmm", "mm", "mhm"]);

// Multi-word verbal tics. "like" is handled separately because it is usually legitimate.
const FILLER_PHRASES = ["you know", "i mean", "basically", "literally", "you see", "kind of like", "or something", "and stuff", "and all"];

const HEDGE_PHRASES = [
  "i think",
  "i guess",
  "i feel like",
  "i'm not sure",
  "i am not sure",
  "maybe",
  "probably",
  "kind of",
  "sort of",
  "a little bit",
  "a bit",
  "hopefully",
  "i suppose",
  "if that makes sense",
  "does that make sense",
  "sorry",
  "just",
];

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9'\s,.!?-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text: string): string[] {
  return normalizeText(text)
    .replace(/[,.!?]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function countPhrase(haystack: string, phrase: string): number {
  const re = new RegExp(`(?:^|[\\s,.!?])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[\\s,.!?])`, "g");
  return haystack.match(re)?.length ?? 0;
}

export function countFillers(text: string): Record<string, number> {
  const norm = normalizeText(text);
  const out: Record<string, number> = {};
  for (const tok of tokenize(text)) {
    if (HESITATION_SOUNDS.has(tok)) {
      const key = tok.startsWith("u") ? (tok.includes("h") ? "uh" : "um") : tok;
      out[key] = (out[key] ?? 0) + 1;
    }
  }
  let rest = norm;
  for (const phrase of FILLER_PHRASES) {
    const n = countPhrase(rest, phrase);
    if (n) {
      out[phrase] = n;
      rest = rest.split(phrase).join(" ");
    }
  }
  // "like" as a filler: set off by commas, or directly after another filler.
  const likeFiller = (norm.match(/(?:,\s*like\s*,|,\s*like\s|^like,|\b(?:um|uh|so|and)\s+like\b|\blike,\s)/g) ?? []).length;
  if (likeFiller) out["like"] = likeFiller;
  return out;
}

export function countHedges(text: string): Record<string, number> {
  let norm = normalizeText(text);
  const out: Record<string, number> = {};
  // Longest phrases first so "i'm not sure" isn't double counted.
  for (const phrase of [...HEDGE_PHRASES].sort((a, b) => b.length - a.length)) {
    const n = countPhrase(norm, phrase);
    if (n) {
      out[phrase] = n;
      norm = norm.split(phrase).join(" ");
    }
  }
  // "just" is only a hedge in some uses ("I just wanted to…"); count those.
  if (out["just"]) {
    const softJust = (normalizeText(text).match(/\b(?:i|we)\s+just\s+(?:wanted|want|think|thought|feel|wanted to|need)\b|\bjust\s+(?:wanted|a quick|a small)\b/g) ?? []).length;
    if (softJust) out["just"] = softJust;
    else delete out["just"];
  }
  return out;
}

/** Immediate word repetitions ("the the", "I I") and repeated two-word stumbles ("we need we need"). */
export function countRepetitions(text: string): number {
  const toks = tokenize(text).filter((t) => !HESITATION_SOUNDS.has(t));
  let n = 0;
  for (let i = 1; i < toks.length; i++) {
    if (toks[i] === toks[i - 1] && !["that", "had", "very", "no", "yes", "bye"].includes(toks[i])) n++;
    else if (i >= 3 && toks[i] === toks[i - 2] && toks[i - 1] === toks[i - 3] && toks[i] !== toks[i - 1]) n++;
  }
  return n;
}

export function sentenceStats(text: string): { count: number; avg: number; longest: number } {
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => tokenize(s).filter((t) => !HESITATION_SOUNDS.has(t)).length)
    .filter((n) => n > 0);
  if (!sentences.length) return { count: 0, avg: 0, longest: 0 };
  const total = sentences.reduce((a, b) => a + b, 0);
  return { count: sentences.length, avg: Math.round((total / sentences.length) * 10) / 10, longest: Math.max(...sentences) };
}

const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
const round1 = (n: number) => Math.round(n * 10) / 10;

export function computeMetrics(input: { text: string; words?: TimedWord[] | null; vad?: ClientVoiceActivity | null; frames?: VoiceFrames | null }): SpeechMetrics {
  const { text, words, vad, frames } = input;
  const fillers = countFillers(text);
  const hedges = countHedges(text);
  const wordCount = tokenize(text).filter((t) => !HESITATION_SOUNDS.has(t)).length;
  const stats = sentenceStats(text);

  let speakingSeconds = 0;
  let latencySeconds: number | null = null;
  let gaps: number[] = [];
  let timingSource: SpeechMetrics["timingSource"] = "none";
  let lowConfidenceWords: string[] = [];

  if (words && words.length > 0) {
    timingSource = "words";
    speakingSeconds = Math.max(0, words[words.length - 1].end - words[0].start);
    latencySeconds = words[0].start;
    for (let i = 1; i < words.length; i++) gaps.push(words[i].start - words[i - 1].end);
    lowConfidenceWords = [
      ...new Set(
        words
          .filter((w) => w.confidence !== undefined && w.confidence < 0.55 && w.word.length > 2 && !HESITATION_SOUNDS.has(w.word.toLowerCase()))
          .map((w) => w.word.toLowerCase()),
      ),
    ].slice(0, 8);
  } else if (vad && vad.speechStartMs !== null && vad.speechEndMs !== null) {
    timingSource = "vad";
    speakingSeconds = Math.max(0, (vad.speechEndMs - vad.speechStartMs) / 1000);
    latencySeconds = vad.speechStartMs / 1000;
    gaps = vad.pauses.map((p) => (p.endMs - p.startMs) / 1000);
  }

  // Use VAD latency when available even with word timings: STT word timestamps
  // start at the first *recognised* word, which misses an initial "umm".
  if (vad && vad.speechStartMs !== null && latencySeconds !== null) {
    latencySeconds = Math.min(latencySeconds, vad.speechStartMs / 1000);
  }

  const minutes = speakingSeconds / 60;
  const fillerCount = sum(fillers);
  return {
    wordCount,
    speakingSeconds: round1(speakingSeconds),
    wpm: minutes > 0.08 ? Math.round(wordCount / minutes) : null,
    fillerCount,
    fillersPerMin: minutes > 0.08 ? round1(fillerCount / minutes) : null,
    fillers,
    hedgeCount: sum(hedges),
    hedges,
    repetitionCount: countRepetitions(text),
    pauseCount: gaps.filter((g) => g >= 1).length,
    longPauseCount: gaps.filter((g) => g >= 2).length,
    maxPauseSeconds: round1(gaps.length ? Math.max(0, ...gaps) : 0),
    latencySeconds: latencySeconds === null ? null : round1(latencySeconds),
    sentenceCount: stats.count,
    avgSentenceWords: stats.avg,
    longestSentenceWords: stats.longest,
    lowConfidenceWords,
    timingSource,
    voice: computeVoice({ frames, words }),
  };
}

/** Combine per-turn metrics into a session-level view. */
export function aggregateMetrics(list: SpeechMetrics[]): SpeechMetrics | null {
  if (!list.length) return null;
  const merge = (key: "fillers" | "hedges") =>
    list.reduce<Record<string, number>>((acc, m) => {
      for (const [k, v] of Object.entries(m[key])) acc[k] = (acc[k] ?? 0) + v;
      return acc;
    }, {});
  const speakingSeconds = list.reduce((a, m) => a + m.speakingSeconds, 0);
  const wordCount = list.reduce((a, m) => a + m.wordCount, 0);
  const fillerCount = list.reduce((a, m) => a + m.fillerCount, 0);
  const latencies = list.map((m) => m.latencySeconds).filter((x): x is number => x !== null);
  const sentenceCount = list.reduce((a, m) => a + m.sentenceCount, 0);
  const minutes = speakingSeconds / 60;
  return {
    wordCount,
    speakingSeconds: round1(speakingSeconds),
    wpm: minutes > 0.08 ? Math.round(wordCount / minutes) : null,
    fillerCount,
    fillersPerMin: minutes > 0.08 ? round1(fillerCount / minutes) : null,
    fillers: merge("fillers"),
    hedgeCount: list.reduce((a, m) => a + m.hedgeCount, 0),
    hedges: merge("hedges"),
    repetitionCount: list.reduce((a, m) => a + m.repetitionCount, 0),
    pauseCount: list.reduce((a, m) => a + m.pauseCount, 0),
    longPauseCount: list.reduce((a, m) => a + m.longPauseCount, 0),
    maxPauseSeconds: Math.max(...list.map((m) => m.maxPauseSeconds)),
    latencySeconds: latencies.length ? round1(latencies.reduce((a, b) => a + b, 0) / latencies.length) : null,
    sentenceCount,
    avgSentenceWords: sentenceCount ? round1(wordCount / sentenceCount) : 0,
    longestSentenceWords: Math.max(...list.map((m) => m.longestSentenceWords)),
    lowConfidenceWords: [...new Set(list.flatMap((m) => m.lowConfidenceWords))].slice(0, 10),
    prepSeconds: list.find((m) => m.prepSeconds != null)?.prepSeconds ?? null,
    voice: aggregateVoice(list.filter((m) => m.voice).map((m) => ({ voice: m.voice!, seconds: m.speakingSeconds }))),
    timingSource: list.some((m) => m.timingSource === "words") ? "words" : list.some((m) => m.timingSource === "vad") ? "vad" : "none",
  };
}

/** Plain-language rating for the UI so a number always comes with meaning. */
export function rateMetric(key: "wpm" | "fillersPerMin" | "latencySeconds" | "longPauseCount" | "hedgeCount", value: number | null): "good" | "ok" | "work" | null {
  if (value === null) return null;
  switch (key) {
    case "wpm":
      return value >= 115 && value <= 170 ? "good" : value >= 95 && value <= 190 ? "ok" : "work";
    case "fillersPerMin":
      return value <= 2 ? "good" : value <= 5 ? "ok" : "work";
    case "latencySeconds":
      return value <= 2 ? "good" : value <= 4 ? "ok" : "work";
    case "longPauseCount":
      return value <= 1 ? "good" : value <= 3 ? "ok" : "work";
    case "hedgeCount":
      return value <= 2 ? "good" : value <= 5 ? "ok" : "work";
  }
}
