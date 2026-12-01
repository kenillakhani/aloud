import { beforeAll, describe, expect, it } from "vitest";
import { PERSONAS, personaById } from "../shared/personas";
import { SCENARIOS, scenarioById } from "../shared/scenarios";

// Use an in-memory database for engine tests.
process.env.COACH_DB = ":memory:";

let engine: typeof import("../server/engine/progression");
beforeAll(async () => {
  engine = await import("../server/engine/progression");
});

describe("levels", () => {
  it("levels up after three strong sessions", () => {
    expect(engine.decideLevel(2, [7.5, 8, 7.4])).toBe(3);
    expect(engine.decideLevel(2, [7.5, 8])).toBe(2);
  });
  it("levels down after two rough sessions", () => {
    expect(engine.decideLevel(3, [4, 4.5, 9])).toBe(2);
    expect(engine.decideLevel(1, [2, 2])).toBe(1);
  });
  it("caps at the boss-fight level", () => {
    expect(engine.decideLevel(5, [9, 9, 9])).toBe(5);
  });
});

describe("ratings", () => {
  it("seeds from the first score and moves gradually", () => {
    expect(engine.nextRating(null, 6, 3)).toBe(60);
    expect(engine.nextRating(60, 8, 3)).toBe(66);
  });
  it("gives more credit at higher difficulty", () => {
    expect(engine.ratingTarget(7, 5)).toBeGreaterThan(engine.ratingTarget(7, 1));
  });
});

describe("weakness tracking", () => {
  it("weights recent and severe issues higher and detects improvement", () => {
    const events = [
      // buried_lead: frequent in older sessions, gone recently → improving
      ...[5, 6, 7, 8].map((r) => ({ sessionRank: r, tag: "buried_lead" as const, severity: "major" as const })),
      // hedging: in every recent session → worsening
      ...[0, 1, 2, 3].map((r) => ({ sessionRank: r, tag: "hedging" as const, severity: "moderate" as const })),
    ];
    const stats = engine.summarizeWeaknesses(events, 10);
    const byTag = Object.fromEntries(stats.map((s) => [s.tag, s]));
    expect(byTag.buried_lead.trend).toBe("improving");
    expect(byTag.hedging.trend).toBe("new");
    expect(stats[0].tag).toBe("hedging");
  });
  it("chooses the focus skill from weaknesses", () => {
    const stats = engine.summarizeWeaknesses(
      [0, 1, 2].map((r) => ({ sessionRank: r, tag: "over_explaining" as const, severity: "major" as const })),
      3,
    );
    expect(engine.rankFocus(stats, [])[0].skill).toBe("conciseness");
  });
});

describe("workout", () => {
  it("starts new learners with a calibration workout", () => {
    const w = engine.getWorkout("2026-01-01");
    expect(w.calibration).toBe(true);
    expect(w.items).toHaveLength(3);
  });
  it("picks a scenario that targets the focus skill", () => {
    const s = engine.pickScenario("objections", [], [], "2026-01-02");
    expect(s.targetSkills).toContain("objections");
  });
  it("prefers the persona's own conversations", () => {
    const closer = personaById.closer.scenarioIds;
    for (const seed of ["a", "b", "c", "d"]) {
      expect(closer).toContain(engine.pickScenario("confidence", ["technical"], [], seed, closer).id);
    }
  });
  it("phrases the calibration for the chosen persona", () => {
    const trader = engine.calibrationFor("trader");
    expect(trader.map((i) => i.id)).toEqual(["cal-1", "cal-2", "cal-3"]);
    expect(trader[1].fixedPrompt?.prompt).toMatch(/trade/i);
    expect(engine.calibrationFor(null)).toHaveLength(3);
  });
});

describe("personas", () => {
  it("only recommend scenarios that exist", () => {
    for (const p of PERSONAS) for (const id of p.scenarioIds) expect(scenarioById[id], `${p.id} → ${id}`).toBeDefined();
  });
  it("have unique scenario ids across the library", () => {
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
  });
});
