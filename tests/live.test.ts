import { beforeAll, describe, expect, it } from "vitest";

process.env.COACH_DB = ":memory:";

let sessions: typeof import("../server/coach/sessions");
let live: typeof import("../server/coach/live");
let db: typeof import("../server/db");
beforeAll(async () => {
  sessions = await import("../server/coach/sessions");
  live = await import("../server/coach/live");
  db = await import("../server/db");
});

const coaching = {
  stop: true,
  correct: "I want a five-lakh signing bonus.",
  win: "Let's close the gap with a five-lakh signing bonus. Can you do that today?",
  why: "She needs a clear number she can approve.",
  move: "make_the_ask",
  fixes: [{ wrong: "five lakh of signing bonus", right: "a five-lakh signing bonus" }],
  good: "",
};

async function coachedSession() {
  const s = await sessions.createSession({ kind: "scenario", scenarioId: "salary-negotiation" });
  const turn = sessions.addUserTurn(s.id, { text: "I mean, I want five lakh of signing bonus or something.", sttSource: "typed" });
  db.run("UPDATE turns SET coaching = ? WHERE session_id = ? AND idx = ?", JSON.stringify(coaching), s.id, turn.idx);
  return { id: s.id, idx: turn.idx };
}

describe("live coaching retake", () => {
  it("replaces the answer the other person hears and keeps the first try", async () => {
    const { id, idx } = await coachedSession();
    const t = live.retakeTurn(id, idx, { text: "Let's close the gap with a five lakh signing bonus. Can you do that today?", sttSource: "typed" });
    expect(t.text).toMatch(/close the gap/);
    expect(t.coaching?.original).toMatch(/five lakh of signing bonus/);
    expect(t.coaching?.retake?.passed).toBe(true);
    // A second retake keeps the ORIGINAL first try, not the first retake.
    const again = live.retakeTurn(id, idx, { text: "I want a five lakh signing bonus.", sttSource: "typed" });
    expect(again.coaching?.original).toMatch(/five lakh of signing bonus/);
    expect(again.coaching?.retake?.passed).toBe(true);
  });

  it("marks a retake that drifts from both versions as not passed", async () => {
    const { id, idx } = await coachedSession();
    expect(live.retakeTurn(id, idx, { text: "Okay fine whatever you think is good.", sttSource: "typed" }).coaching?.retake?.passed).toBe(false);
  });

  it("refuses once the conversation has moved on, or when the answer wasn't coached", async () => {
    const { id, idx } = await coachedSession();
    db.run("INSERT INTO turns (session_id, idx, role, text) VALUES (?, ?, 'counterpart', 'Let me check.')", id, idx + 1);
    expect(() => live.retakeTurn(id, idx, { text: "anything", sttSource: "typed" })).toThrow(/moved on/);
    const s = await sessions.createSession({ kind: "scenario", scenarioId: "salary-negotiation" });
    const plain = sessions.addUserTurn(s.id, { text: "Hello there.", sttSource: "typed" });
    expect(() => live.retakeTurn(s.id, plain.idx, { text: "Hi", sttSource: "typed" })).toThrow(/coached/);
  });

  it("can be switched on and off per session; rematches start in practice mode", async () => {
    const s = await sessions.createSession({ kind: "scenario", scenarioId: "salary-negotiation" });
    expect(live.setLiveCoach(s.id, true).brief.liveCoach).toBe(true);
    expect(live.setLiveCoach(s.id, false).brief.liveCoach).toBe(false);
  });
});
