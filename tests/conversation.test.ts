import { beforeAll, describe, expect, it } from "vitest";
import type { Session } from "../shared/types";

process.env.COACH_DB = ":memory:";

let tape: typeof import("../server/coach/gametape");
beforeAll(async () => {
  tape = await import("../server/coach/gametape");
});

const base = (over: Partial<Session> = {}): Session =>
  ({
    id: "s1",
    mode: "conversation",
    category: "sales",
    scenarioId: "discovery-call",
    drillType: null,
    difficulty: 2,
    title: "Run a discovery call",
    status: "complete",
    parentId: null,
    workoutItem: null,
    overallScore: 4.6,
    analysis: null,
    retryEvaluation: null,
    metrics: null,
    levelChange: null,
    createdAt: "",
    completedAt: "",
    gameTape: { game_plan: [{ beat: "Ask why they came", move: "ask_question", why: "", line: "What made you sign up?" }] },
    turns: [
      { idx: 0, role: "counterpart", text: "Hi, I signed up to look around.", metrics: null, sttSource: null, audio: false, createdAt: "" },
      { idx: 1, role: "user", text: "Let me show you everything.", metrics: null, sttSource: null, audio: false, createdAt: "" },
    ],
    brief: {
      title: "Run a discovery call",
      setting: "",
      userRole: "",
      objective: "",
      counterpart: { name: "Chris", role: "CTO", personality: "", agenda: "", voice: "m" },
      opener: "Generic opener",
      targetSkills: [],
      successCriteria: [],
      focusSkill: null,
    },
    ...over,
  }) as unknown as Session;

describe("rematch", () => {
  it("replays the same opening line with the game plan, as attempt 2", () => {
    const { brief, info } = tape.rematchBrief(base());
    expect(brief.opener).toBe("Hi, I signed up to look around.");
    expect(info).toMatchObject({ attempt: 2, rootSessionId: "s1", sourceSessionId: "s1", previousScore: 4.6 });
    expect(info.gamePlan).toHaveLength(1);
  });

  it("counts attempts from the original conversation", () => {
    const second = base({ id: "s2" });
    second.brief.rematch = { sourceSessionId: "s1", rootSessionId: "s1", attempt: 2, previousScore: 4.6, gamePlan: [] };
    expect(tape.rematchBrief(second).info).toMatchObject({ attempt: 3, rootSessionId: "s1", sourceSessionId: "s2" });
  });

  it("never turns a replayed benchmark into a new plan baseline", () => {
    const bench = base({ mode: "drill" });
    bench.brief.plan = { planId: "p", role: "benchmark" };
    expect(tape.rematchBrief(bench).brief.plan).toBeUndefined();
    const practice = base();
    practice.brief.plan = { planId: "p", role: "practice" };
    expect(tape.rematchBrief(practice).brief.plan?.role).toBe("practice");
  });

  it("refuses unfinished sessions and retries", () => {
    expect(() => tape.rematchBrief(base({ status: "active" }))).toThrow();
    expect(() => tape.rematchBrief(base({ mode: "retry" }))).toThrow();
  });
});
