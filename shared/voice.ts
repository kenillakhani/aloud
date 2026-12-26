// Vocal delivery, measured from the audio itself: how loud, how melodic, how
// well the pauses are placed, how clearly the words come through. Like the
// rest of the metrics this is deterministic code, handed to the coach as facts.
//
// The browser samples the microphone every ~40ms while you speak and sends two
// numbers per frame: loudness (dBFS) and pitch (Hz, 0 when not voiced). Word
// timings from the recogniser tell us where each pause fell in the sentence.

import type { TimedWord } from "./metrics";

export interface VoiceFrames {
  hopMs: number;
  /** Loudness per frame, dBFS (negative; louder is closer to 0). */
  db: number[];
  /** Fundamental frequency per frame in Hz, 0 when unvoiced. */
  f0: number[];
}

export interface VoiceMetrics {
  /** Median loudness while speaking, dBFS. Depends on the mic, so compare against yourself. */
  levelDb: number | null;
  /** How much quieter the last part of each phrase is than the rest (dB). Big drops = trailing off. */
  endDropDb: number | null;
  /** Median speaking pitch. */
  pitchHz: number | null;
  /** Standard deviation of pitch in semitones: the melody. Low = monotone. */
  pitchVariationSt: number | null;
  /** Pauses of 0.3s or more inside the answer. */
  pauseTotal: number;
  /** Pauses at the end of a sentence or idea: the good kind. */
  pausesBetweenIdeas: number;
  /** Pauses in the middle of a thought (after "the", "to", before a filler…): hesitation. */
  pausesMidThought: number;
  /** Share of pauses that are NOT mid-thought, 0–100. Null without word timings. */
  pausePlacement: number | null;
  /** Longest stretch of talking without a 0.25s breath, seconds. */
  longestRunSeconds: number | null;
  /** Mean recogniser confidence, 0–100: a proxy for how clearly words come out. */
  clarity: number | null;
}

const HESITATIONS = new Set(["um", "umm", "uh", "uhh", "uhm", "erm", "er", "ah", "ahh", "hmm", "mm"]);
// After these words the sentence isn't finished: a pause here sounds like searching.
const MID_AFTER = new Set([
  "the", "a", "an", "to", "of", "in", "on", "at", "for", "with", "from", "by", "into", "about",
  "is", "are", "was", "were", "be", "been", "will", "would", "can", "could", "should", "have", "has", "had", "do", "does", "did",
  "my", "our", "your", "their", "his", "her", "its", "this", "these", "those", "very", "more", "most", "i", "we", "they",
]);
// Words that open a new idea: pausing before them sounds deliberate.
const IDEA_STARTERS = new Set(["so", "but", "because", "first", "firstly", "second", "secondly", "third", "then", "finally", "also", "now", "next", "however", "for", "and", "which", "that's", "here's"]);

const clean = (w: string) => w.toLowerCase().replace(/[^a-z']/g, "");
const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const r1 = (n: number) => Math.round(n * 10) / 10;

export type PauseKind = "between" | "mid" | "neutral";

/** Classifies the pause between two words by where it falls in the sentence. */
export function classifyPause(prev: TimedWord, next: TimedWord): PauseKind {
  const p = clean(prev.word);
  const n = clean(next.word);
  const punct = (prev.punctuated ?? prev.word).trim();
  if (HESITATIONS.has(n) || HESITATIONS.has(p) || n === p) return "mid";
  if (/[.?!;:]$/.test(punct)) return "between";
  if (MID_AFTER.has(p)) return "mid";
  if (/,$/.test(punct) || IDEA_STARTERS.has(n)) return "between";
  return "neutral";
}

export function computeVoice(input: { frames?: VoiceFrames | null; words?: TimedWord[] | null }): VoiceMetrics | null {
  const { frames, words } = input;
  const out: VoiceMetrics = {
    levelDb: null,
    endDropDb: null,
    pitchHz: null,
    pitchVariationSt: null,
    pauseTotal: 0,
    pausesBetweenIdeas: 0,
    pausesMidThought: 0,
    pausePlacement: null,
    longestRunSeconds: null,
    clarity: null,
  };
  let hasAny = false;

  if (frames && frames.db.length === frames.f0.length && frames.db.length > 10) {
    const voiced = frames.f0.map((f, i) => (f > 0 ? i : -1)).filter((i) => i >= 0);
    if (voiced.length >= 25) {
      hasAny = true;
      const level = median(voiced.map((i) => frames.db[i]));
      out.levelDb = r1(level);
      const f0s = voiced.map((i) => frames.f0[i]);
      const center = median(f0s);
      out.pitchHz = Math.round(center);
      // Semitones around the median; drop octave jumps (pitch-tracker errors).
      const st = f0s.map((f) => 12 * Math.log2(f / center)).filter((s) => Math.abs(s) <= 10);
      if (st.length >= 25) {
        const m = mean(st);
        out.pitchVariationSt = r1(Math.sqrt(mean(st.map((s) => (s - m) ** 2))));
      }
      // Phrases: runs of speech separated by ≥320ms of quiet. Compare each phrase's ending with its body.
      const speaking = frames.db.map((d) => d > level - 18);
      const gapFrames = Math.ceil(320 / frames.hopMs);
      const phrases: [number, number][] = [];
      let start = -1;
      let quiet = 0;
      for (let i = 0; i < speaking.length; i++) {
        if (speaking[i]) {
          if (start < 0) start = i;
          quiet = 0;
        } else if (start >= 0 && ++quiet >= gapFrames) {
          phrases.push([start, i - quiet]);
          start = -1;
          quiet = 0;
        }
      }
      if (start >= 0) phrases.push([start, speaking.length - 1 - quiet]);
      const minLen = Math.ceil(700 / frames.hopMs);
      const drops = phrases
        .filter(([a, b]) => b - a + 1 >= minLen)
        .map(([a, b]) => {
          const cut = a + Math.floor((b - a + 1) * 0.75);
          return mean(frames.db.slice(a, cut)) - mean(frames.db.slice(cut, b + 1));
        });
      if (drops.length) out.endDropDb = r1(median(drops));
    }
  }

  if (words && words.length > 1) {
    hasAny = true;
    let runStart = words[0].start;
    let longest = 0;
    for (let i = 1; i < words.length; i++) {
      const gap = words[i].start - words[i - 1].end;
      if (gap >= 0.25) {
        longest = Math.max(longest, words[i - 1].end - runStart);
        runStart = words[i].start;
      }
      if (gap >= 0.3) {
        out.pauseTotal++;
        const kind = classifyPause(words[i - 1], words[i]);
        if (kind === "between") out.pausesBetweenIdeas++;
        else if (kind === "mid") out.pausesMidThought++;
      }
    }
    longest = Math.max(longest, words[words.length - 1].end - runStart);
    out.longestRunSeconds = r1(longest);
    if (out.pauseTotal >= 2) out.pausePlacement = Math.round(((out.pauseTotal - out.pausesMidThought) / out.pauseTotal) * 100);
    const conf = words.filter((w) => w.confidence !== undefined && !HESITATIONS.has(clean(w.word))).map((w) => w.confidence!);
    if (conf.length >= 5) out.clarity = Math.round(mean(conf) * 100);
  }

  return hasAny ? out : null;
}

/** Session-level voice: speaking-time-weighted averages, summed pause counts. */
export function aggregateVoice(list: { voice: VoiceMetrics; seconds: number }[]): VoiceMetrics | null {
  if (!list.length) return null;
  const avg = (key: keyof VoiceMetrics) => {
    const xs = list.filter((x) => x.voice[key] !== null);
    const w = xs.reduce((a, x) => a + Math.max(1, x.seconds), 0);
    return xs.length ? r1(xs.reduce((a, x) => a + (x.voice[key] as number) * Math.max(1, x.seconds), 0) / w) : null;
  };
  const total = list.reduce((a, x) => a + x.voice.pauseTotal, 0);
  const mid = list.reduce((a, x) => a + x.voice.pausesMidThought, 0);
  const longest = list.map((x) => x.voice.longestRunSeconds).filter((x): x is number => x !== null);
  return {
    levelDb: avg("levelDb"),
    endDropDb: avg("endDropDb"),
    pitchHz: avg("pitchHz"),
    pitchVariationSt: avg("pitchVariationSt"),
    pauseTotal: total,
    pausesBetweenIdeas: list.reduce((a, x) => a + x.voice.pausesBetweenIdeas, 0),
    pausesMidThought: mid,
    pausePlacement: list.some((x) => x.voice.pausePlacement !== null) && total >= 2 ? Math.round(((total - mid) / total) * 100) : null,
    longestRunSeconds: longest.length ? Math.max(...longest) : null,
    clarity: avg("clarity"),
  };
}

export type Band = "good" | "ok" | "work";

export interface VoiceReading {
  key: "volume" | "endings" | "melody" | "pauses" | "breath" | "clarity";
  label: string;
  value: string;
  band: Band;
  verdict: string;
  tip: string;
}

/** Plain-language readings, each with a band and one tip. Only what was measured. */
export function readVoice(v: VoiceMetrics | null | undefined): VoiceReading[] {
  if (!v) return [];
  const out: VoiceReading[] = [];
  if (v.levelDb !== null) {
    const band: Band = v.levelDb >= -32 ? "good" : v.levelDb >= -38 ? "ok" : "work";
    out.push({
      key: "volume",
      label: "Volume",
      value: `${v.levelDb} dB`,
      band,
      verdict: band === "good" ? "Strong, easy to hear" : band === "ok" ? "A little soft" : "Quiet",
      tip: "Speak to the back wall of the room, not to the screen. Breathe in before the sentence, not in the middle of it.",
    });
  }
  if (v.endDropDb !== null) {
    const band: Band = v.endDropDb <= 5 ? "good" : v.endDropDb <= 8 ? "ok" : "work";
    out.push({
      key: "endings",
      label: "Sentence endings",
      value: `−${Math.max(0, v.endDropDb)} dB`,
      band,
      verdict: band === "good" ? "You land your sentences" : band === "ok" ? "Endings get a bit softer" : "Your voice fades at the end",
      tip: "Keep energy on the last word. The end of the sentence is usually the important part.",
    });
  }
  if (v.pitchVariationSt !== null) {
    const band: Band = v.pitchVariationSt >= 2.6 ? "good" : v.pitchVariationSt >= 1.8 ? "ok" : "work";
    out.push({
      key: "melody",
      label: "Melody",
      value: `${v.pitchVariationSt} semitones`,
      band,
      verdict: band === "good" ? "Expressive, easy to follow" : band === "ok" ? "Some variety" : "Flat, close to monotone",
      tip: "Pick one key word per sentence and lift your voice on it. Go down at the end of statements.",
    });
  }
  if (v.pausePlacement !== null) {
    const band: Band = v.pausePlacement >= 75 ? "good" : v.pausePlacement >= 55 ? "ok" : "work";
    out.push({
      key: "pauses",
      label: "Pause placement",
      value: `${v.pausesMidThought} of ${v.pauseTotal} mid-thought`,
      band,
      verdict: band === "good" ? "You pause between ideas" : band === "ok" ? "Some pauses land mid-thought" : "Most pauses land mid-thought",
      tip: "Pause after a full idea, never after 'the', 'to' or 'is'. Decide the end of the sentence before you start it.",
    });
  }
  if (v.longestRunSeconds !== null && v.longestRunSeconds >= 8) {
    const band: Band = v.longestRunSeconds <= 12 ? "ok" : "work";
    out.push({
      key: "breath",
      label: "Breathing room",
      value: `${v.longestRunSeconds}s without a pause`,
      band,
      verdict: band === "ok" ? "Long stretches without a breath" : "You rush without pausing",
      tip: "After each key point, stop for a full second. It gives you time to think and them time to understand.",
    });
  }
  if (v.clarity !== null) {
    const band: Band = v.clarity >= 88 ? "good" : v.clarity >= 80 ? "ok" : "work";
    out.push({
      key: "clarity",
      label: "Clarity",
      value: `${v.clarity}%`,
      band,
      verdict: band === "good" ? "Words come through clearly" : band === "ok" ? "Some words get swallowed" : "Many words are hard to make out",
      tip: "Open your mouth more on vowels and finish the last consonant of each word.",
    });
  }
  return out;
}

/** One line for the coach's prompt. */
export function describeVoice(v: VoiceMetrics | null | undefined): string {
  const r = readVoice(v);
  return r.map((x) => `${x.label.toLowerCase()}: ${x.value} (${x.verdict.toLowerCase()})`).join(" · ");
}

/** Validates frames posted by the browser (a JSON string). Anything malformed is dropped. */
export function parseFrames(raw: unknown): VoiceFrames | null {
  if (typeof raw !== "string" || raw.length > 2_000_000) return null;
  try {
    const f = JSON.parse(raw) as Partial<VoiceFrames>;
    const ok = (a: unknown): a is number[] => Array.isArray(a) && a.length <= 30000 && a.every((n) => typeof n === "number" && Number.isFinite(n));
    if (typeof f.hopMs !== "number" || f.hopMs < 5 || f.hopMs > 200 || !ok(f.db) || !ok(f.f0) || f.db.length !== f.f0.length) return null;
    return { hopMs: f.hopMs, db: f.db, f0: f.f0 };
  } catch {
    return null;
  }
}

// ── Prosody: the shape of a phrase ─────────────────────────────────────────
// Used by the voice gym for instant feedback (no server round trip). Measured
// from the learner's own recordings, the three things that make a voice sound
// flat or choppy are: a narrow pitch range inside each phrase, statements that
// don't fall at the end, and short stop-start phrases.

export interface PhraseShape {
  startMs: number;
  endMs: number;
  /** Pitch range inside the phrase (10th–90th percentile), semitones. */
  rangeSt: number | null;
  /** Pitch of the last quarter vs the rest, semitones. Negative = falls (a statement that lands). */
  endingSt: number | null;
  /** Points to draw: time (ms) and semitones relative to the speaker's median. */
  points: { t: number; st: number }[];
}

export interface Prosody {
  phrases: PhraseShape[];
  /** Median phrase length, seconds. Natural speech: ~2.5–3 s. */
  phraseSeconds: number | null;
  /** Median pitch range across phrases. Natural, engaged speech: ~6–9 semitones. */
  rangeSt: number | null;
  /** How the last phrase ends. */
  finalEndingSt: number | null;
  medianHz: number | null;
}

const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))];
};

export function prosody(frames: VoiceFrames): Prosody {
  const empty: Prosody = { phrases: [], phraseSeconds: null, rangeSt: null, finalEndingSt: null, medianHz: null };
  const n = Math.min(frames.db.length, frames.f0.length);
  const voicedIdx = Array.from({ length: n }, (_, i) => i).filter((i) => frames.f0[i] > 0);
  if (voicedIdx.length < 8) return empty;
  const level = median(voicedIdx.map((i) => frames.db[i]));
  const center = median(voicedIdx.map((i) => frames.f0[i]));
  const speaking = Array.from({ length: n }, (_, i) => frames.db[i] > level - 18);
  const gap = Math.ceil(280 / frames.hopMs);
  const runs: [number, number][] = [];
  let start = -1;
  let quiet = 0;
  for (let i = 0; i < n; i++) {
    if (speaking[i]) {
      if (start < 0) start = i;
      quiet = 0;
    } else if (start >= 0 && ++quiet >= gap) {
      runs.push([start, i - quiet]);
      start = -1;
      quiet = 0;
    }
  }
  if (start >= 0) runs.push([start, n - 1 - quiet]);

  const phrases: PhraseShape[] = runs
    .filter(([a, b]) => (b - a + 1) * frames.hopMs >= 240)
    .map(([a, b]) => {
      const pts: { t: number; st: number }[] = [];
      for (let i = a; i <= b; i++) {
        if (frames.f0[i] <= 0) continue;
        const st = 12 * Math.log2(frames.f0[i] / center);
        if (Math.abs(st) <= 10) pts.push({ t: i * frames.hopMs, st });
      }
      let rangeSt: number | null = null;
      let endingSt: number | null = null;
      if (pts.length >= 5) {
        const local = median(pts.map((p) => p.st));
        const rel = pts.map((p) => p.st - local);
        rangeSt = r1(pct(rel, 90) - pct(rel, 10));
        const tail = Math.max(2, Math.floor(rel.length / 4));
        endingSt = r1(median(rel.slice(-tail)) - median(rel.slice(0, rel.length - tail)));
      }
      return { startMs: a * frames.hopMs, endMs: (b + 1) * frames.hopMs, rangeSt, endingSt, points: pts };
    });
  if (!phrases.length) return { ...empty, medianHz: Math.round(center) };
  const ranges = phrases.map((p) => p.rangeSt).filter((x): x is number => x !== null);
  const last = [...phrases].reverse().find((p) => p.endingSt !== null);
  return {
    phrases,
    phraseSeconds: r1(median(phrases.map((p) => (p.endMs - p.startMs) / 1000))),
    rangeSt: ranges.length ? r1(median(ranges)) : null,
    finalEndingSt: last?.endingSt ?? null,
    medianHz: Math.round(center),
  };
}
