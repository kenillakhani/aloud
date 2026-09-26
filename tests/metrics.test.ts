import { describe, expect, it } from "vitest";
import { aggregateMetrics, computeMetrics, countFillers, countHedges, countRepetitions, rateMetric, sentenceStats } from "../shared/metrics";

describe("fillers", () => {
  it("counts hesitation sounds and verbal tics", () => {
    const f = countFillers("Um, so basically we, uh, need to, you know, ship it. Umm I mean it's ready.");
    expect(f.um).toBe(2);
    expect(f.uh).toBe(1);
    expect(f.basically).toBe(1);
    expect(f["you know"]).toBe(1);
    expect(f["i mean"]).toBe(1);
  });
  it("only counts 'like' when it is used as a filler", () => {
    expect(countFillers("I like this design and it looks like a good plan.").like).toBeUndefined();
    expect(countFillers("It was, like, really slow, like, all the time.").like).toBe(2);
  });
});

describe("hedges", () => {
  it("counts longest phrases first without double counting", () => {
    const h = countHedges("I'm not sure but I think maybe we could sort of try it.");
    expect(h["i'm not sure"]).toBe(1);
    expect(h["i think"]).toBe(1);
    expect(h.maybe).toBe(1);
    expect(h["sort of"]).toBe(1);
  });
  it("treats 'just' as a hedge only in softening uses", () => {
    expect(countHedges("It just works.").just).toBeUndefined();
    expect(countHedges("I just wanted to say that it works.").just).toBe(1);
  });
});

describe("structure stats", () => {
  it("detects word repetitions", () => {
    expect(countRepetitions("I I think the the plan is we need we need more time")).toBe(3);
  });
  it("measures sentence lengths ignoring fillers", () => {
    const s = sentenceStats("Um we shipped it. Then uh the team celebrated and everyone went home happy.");
    expect(s.count).toBe(2);
    expect(s.longest).toBe(9);
  });
});

describe("computeMetrics", () => {
  const words = [
    { word: "um", start: 1.5, end: 1.8, confidence: 0.9 },
    { word: "we", start: 2.0, end: 2.2, confidence: 0.99 },
    { word: "should", start: 2.2, end: 2.5, confidence: 0.99 },
    { word: "migrate", start: 4.8, end: 5.3, confidence: 0.4 },
    { word: "now", start: 5.4, end: 5.7, confidence: 0.98 },
  ];
  it("uses word timings for latency, pauses and pace", () => {
    const m = computeMetrics({ text: "Um, we should migrate now.", words });
    expect(m.timingSource).toBe("words");
    expect(m.latencySeconds).toBe(1.5);
    expect(m.longPauseCount).toBe(1);
    expect(m.maxPauseSeconds).toBe(2.3);
    expect(m.fillerCount).toBe(1);
    expect(m.wordCount).toBe(4);
    expect(m.lowConfidenceWords).toEqual(["migrate"]);
  });
  it("falls back to client voice activity", () => {
    const m = computeMetrics({
      text: "We should migrate now because the costs are rising every month.",
      vad: { durationMs: 8000, speechStartMs: 2500, speechEndMs: 7500, pauses: [{ startMs: 4000, endMs: 6200 }] },
    });
    expect(m.timingSource).toBe("vad");
    expect(m.latencySeconds).toBe(2.5);
    expect(m.speakingSeconds).toBe(5);
    expect(m.longPauseCount).toBe(1);
    expect(m.wpm).toBe(Math.round(11 / (5 / 60)));
  });
  it("aggregates turns", () => {
    const a = computeMetrics({ text: "Um yes.", vad: { durationMs: 3000, speechStartMs: 1000, speechEndMs: 2000, pauses: [] } });
    const b = computeMetrics({ text: "Uh no.", vad: { durationMs: 3000, speechStartMs: 3000, speechEndMs: 4000, pauses: [] } });
    const agg = aggregateMetrics([a, b])!;
    expect(agg.fillerCount).toBe(2);
    expect(agg.latencySeconds).toBe(2);
    expect(agg.speakingSeconds).toBe(2);
  });
});

describe("rateMetric", () => {
  it("rates pace and fillers", () => {
    expect(rateMetric("wpm", 140)).toBe("good");
    expect(rateMetric("wpm", 80)).toBe("work");
    expect(rateMetric("fillersPerMin", 8)).toBe("work");
    expect(rateMetric("latencySeconds", null)).toBeNull();
  });
});
