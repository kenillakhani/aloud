import { describe, expect, it } from "vitest";
import { checkLine, masteryOf, words, type RepRow } from "../shared/plan";
import { classifyPause, computeVoice, prosody, readVoice } from "../shared/voice";

describe("checkLine", () => {
  const item = { right: "My demo didn't go as planned.", key: "didn't go" };

  it("passes when the corrected words are said, contractions or not", () => {
    expect(checkLine("My demo didn't go as planned", item, "shadow").passed).toBe(true);
    expect(checkLine("Um, my demo did not go as planned.", item, "shadow").passed).toBe(true);
  });
  it("fails when the old mistake comes back, and says what's missing", () => {
    const r = checkLine("My demo didn't gone as planned", item, "shadow");
    expect(r.passed).toBe(false);
    expect(r.missing).toContain("go");
  });
  it("is more lenient when fixing from memory than when reading", () => {
    const loose = "The demo didn't go the way I planned";
    expect(checkLine(loose, item, "fix").passed).toBe(true);
    expect(checkLine(loose, item, "shadow").passed).toBe(false);
  });
  it("judges the whole line when there is no key", () => {
    expect(checkLine("We put all the instructions into one system prompt", { right: "We put all of the agent's instructions into one system prompt.", key: "" }, "fix").passed).toBe(true);
    expect(checkLine("Something else entirely", { right: "We put all of the agent's instructions into one system prompt.", key: "" }, "fix").passed).toBe(false);
  });
  it("checks each piece of a multi-part key", () => {
    const multi = { right: "This is the main difference between an agent and a chatbot.", key: "an agent, a chatbot" };
    expect(checkLine("This is the main difference between an agent and a chatbot", multi, "shadow").passed).toBe(true);
    expect(checkLine("This is the main difference between an agent and chatbot", multi, "shadow").passed).toBe(false);
  });
  it("normalises contractions", () => {
    expect(words("I'd say it's fine, we can't")).toEqual(["i", "would", "say", "it", "is", "fine", "we", "cannot"]);
  });
});

describe("mastery", () => {
  const rep = (kind: RepRow["kind"], passed: boolean, day = "2026-11-01"): RepRow => ({ kind, passed, day });

  it("starts at zero", () => {
    const m = masteryOf([]);
    expect(m.mastered).toBe(false);
    expect(m.percent).toBe(0);
  });
  it("needs every check, including practice on two different days", () => {
    const sameDay = [
      ...Array.from({ length: 10 }, () => rep("shadow", true)),
      ...Array.from({ length: 8 }, () => rep("build", true)),
      rep("drill", true),
      rep("drill", true),
      rep("conversation", true),
    ];
    expect(masteryOf(sameDay).mastered).toBe(false);
    expect(masteryOf([...sameDay, rep("fix", true, "2026-11-02")]).mastered).toBe(true);
  });
  it("only counts the most recent short answers", () => {
    const old = Array.from({ length: 6 }, () => rep("build", true));
    const recent = Array.from({ length: 8 }, () => rep("build", false));
    const check = masteryOf([...old, ...recent]).checks.find((c) => c.key === "build")!;
    expect(check.have).toBe(0);
  });
});

describe("voice", () => {
  const w = (word: string, start: number, end: number, punctuated?: string) => ({ word, start, end, confidence: 0.95, punctuated });

  it("tells a pause between ideas from one inside a thought", () => {
    expect(classifyPause(w("plan", 0, 0.5, "plan."), w("so", 1.2, 1.4))).toBe("between");
    expect(classifyPause(w("the", 0, 0.2), w("agent", 1, 1.3))).toBe("mid");
    expect(classifyPause(w("we", 0, 0.2), w("uh", 1, 1.3))).toBe("mid");
  });

  it("measures pause placement and the longest run from word timings", () => {
    const words = [w("I", 0, 0.2), w("fixed", 0.25, 0.6), w("it.", 0.65, 0.9, "it."), w("Then", 1.6, 1.8), w("the", 1.85, 2), w("team", 2.8, 3.1), w("agreed.", 3.15, 3.6, "agreed.")];
    const v = computeVoice({ words })!;
    expect(v.pauseTotal).toBe(2);
    expect(v.pausesBetweenIdeas).toBe(1);
    expect(v.pausesMidThought).toBe(1);
    expect(v.pausePlacement).toBe(50);
    expect(v.clarity).toBe(95);
  });

  it("measures melody and level from frames, and flags a monotone voice", () => {
    const n = 200;
    const flat = { hopMs: 40, db: Array(n).fill(-30), f0: Array(n).fill(120) };
    const lively = { hopMs: 40, db: Array(n).fill(-30), f0: Array.from({ length: n }, (_, i) => Math.round(120 * 2 ** ((4 * Math.sin(i / 6)) / 12))) };
    const vf = computeVoice({ frames: flat })!;
    const vl = computeVoice({ frames: lively })!;
    expect(vf.levelDb).toBe(-30);
    expect(vf.pitchVariationSt).toBe(0);
    expect(vl.pitchVariationSt!).toBeGreaterThan(2.5);
    expect(readVoice(vf).find((r) => r.key === "melody")?.band).toBe("work");
    expect(readVoice(vl).find((r) => r.key === "melody")?.band).toBe("good");
  });

  it("detects a voice that fades at the end of phrases", () => {
    const phrase = [...Array(30).fill(-28), ...Array(10).fill(-40)];
    const silence = Array(12).fill(-70);
    const db = [...phrase, ...silence, ...phrase, ...silence, ...phrase];
    const f0 = db.map((d) => (d > -50 ? 150 : 0));
    const v = computeVoice({ frames: { hopMs: 40, db, f0 } })!;
    expect(v.endDropDb!).toBeGreaterThan(8);
    expect(readVoice(v).find((r) => r.key === "endings")?.band).toBe("work");
  });
});

describe("prosody", () => {
  // 40 ms frames: a voiced phrase with a given pitch shape, then silence.
  const phrase = (hz: (k: number, len: number) => number, len: number) => ({
    db: Array.from({ length: len }, () => -30),
    f0: Array.from({ length: len }, (_, k) => Math.round(hz(k, len))),
  });
  const silence = (len: number) => ({ db: Array(len).fill(-75), f0: Array(len).fill(0) });
  const join = (...parts: { db: number[]; f0: number[] }[]) => ({ hopMs: 40, db: parts.flatMap((p) => p.db), f0: parts.flatMap((p) => p.f0) });

  it("sees a statement that falls at the end, and one that stays flat", () => {
    const falling = prosody(join(phrase((k, n) => (k < n * 0.7 ? 130 : 130 * 2 ** (-4 / 12)), 50)));
    const flat = prosody(join(phrase(() => 125, 50)));
    expect(falling.finalEndingSt!).toBeLessThan(-2.5);
    expect(flat.finalEndingSt).toBe(0);
  });

  it("measures pitch range inside a phrase", () => {
    const lively = prosody(join(phrase((k) => 120 * 2 ** ((5 * Math.sin(k / 4)) / 12), 60)));
    expect(lively.rangeSt!).toBeGreaterThan(7);
  });

  it("splits choppy speech into short phrases", () => {
    const choppy = prosody(join(phrase(() => 120, 30), silence(10), phrase(() => 120, 30), silence(10), phrase(() => 120, 30)));
    const flowing = prosody(join(phrase(() => 120, 80)));
    expect(choppy.phrases).toHaveLength(3);
    expect(choppy.phraseSeconds).toBe(1.2);
    expect(flowing.phraseSeconds).toBe(3.2);
  });
});
