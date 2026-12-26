// Conversation coaching: the game tape (how the conversation was won or lost,
// turn by turn), and rematches (the same conversation, played again with a
// game plan, judged on whether the plan was carried out).

import { all, get, json, run } from "../db";
import { CoachError, structured } from "../llm";
import { CONVERSATION_MOVES, GameTapeSchema, type AttemptSummary, type GameTape, type RematchInfo } from "../../shared/conversation";
import { DIFFICULTY } from "../../shared/scenarios";
import type { Session } from "../../shared/types";
import { getProfile } from "../engine/profile";
import { getWeaknesses } from "../engine/progression";
import { learnerContext, PLAIN_LANGUAGE } from "./prompts";

const MOVES = CONVERSATION_MOVES.map((m) => `${m.id}: ${m.name}. ${m.rule}`).join("\n");

const TAPE_SYSTEM = `You are an elite conversation coach: part negotiation coach, part executive presence coach, part debate coach. You review a role-play conversation the way a sports coach reviews game tape. Language and grammar are someone else's job. Your job is STRATEGY and PRESENCE: did the learner win the conversation, and how could they have?

You know the other person's hidden agenda. Use it: the best moves answer what they really needed, at the moment they needed it.

What to look for:
- What the other person needed at each moment, and whether the learner gave it.
- Sequencing: the right point at the wrong moment. The most common pattern is the key answer, fact or ask arriving several turns late. Also: answering a question that wasn't asked yet, or repeating a point.
- The turning point: where the conversation was won or lost.
- Presence and showmanship: where a short story, a confident frame, a pause, or a crisp ask would have made the room lean in.

The game plan is the winning path for a rematch of THIS conversation with THIS person: 3–5 beats, in order, each with one move and a line in the learner's own voice (short spoken English, one level above their current level, never a speech).

Moves (use these ids):
${MOVES}

Be specific and honest. Quote the learner where it helps. Learner turn indices refer to [T#] labels; use them only in index fields, never in text.

${PLAIN_LANGUAGE}`;

function transcript(session: Session): string {
  const c = session.brief.counterpart;
  return session.turns.map((t) => (t.role === "counterpart" ? `[T${t.idx}] ${c.name}: "${t.text}"` : `[T${t.idx}] LEARNER: "${t.text}"`)).join("\n");
}

export async function generateGameTape(session: Session): Promise<GameTape> {
  const b = session.brief;
  const c = b.counterpart;
  const tape = await structured({
    system: TAPE_SYSTEM,
    effort: "high",
    schema: GameTapeSchema,
    prompt: `LEARNER
${learnerContext(getProfile(), getWeaknesses())}

CONVERSATION: ${b.title} (difficulty ${session.difficulty}/5, ${DIFFICULTY[session.difficulty].name})
Situation: ${b.setting}
Learner's role: ${b.userRole}
Learner's objective: ${b.objective}
Other person: ${c.name}, ${c.role}. ${c.personality}
Their hidden agenda: ${c.agenda}

TRANSCRIPT
${transcript(session)}

Review the game tape.`,
  });
  const userIdx = new Set(session.turns.filter((t) => t.role === "user").map((t) => t.idx));
  tape.turns = tape.turns.filter((t) => userIdx.has(t.turn_index));
  tape.sequencing = tape.sequencing.filter((s) => userIdx.has(s.said_at) && userIdx.has(s.belonged_at) && s.said_at !== s.belonged_at);
  tape.showmanship = tape.showmanship.slice(0, 2);
  tape.game_plan = tape.game_plan.slice(0, 5);
  return tape;
}

export function saveGameTape(sessionId: string, tape: GameTape) {
  run("UPDATE sessions SET game_tape = ? WHERE id = ?", JSON.stringify(tape), sessionId);
}

/** The analyst's extra brief for a rematch: judge whether the game plan was carried out. */
export function rematchInstructions(r: RematchInfo): string {
  return `THIS IS A REMATCH (attempt ${r.attempt}) OF A CONVERSATION THE LEARNER ALREADY PLAYED${r.previousScore !== null ? `; last time they scored ${r.previousScore}/10` : ""}.
They went in with this game plan, in this order:
${r.gamePlan.map((g, i) => `${i + 1}. ${g.beat} (${g.move}): ${g.line}`).join("\n")}
Fill rematch_result: for each beat, whether they hit it, where, and a short note. Score overall_score on the same absolute rubric, so the two attempts can be compared fairly.`;
}

// ── Rematch ───────────────────────────────────────────────────────────────

/**
 * Builds the brief for playing a finished conversation (or drill) again: same
 * situation, same person, same opening line, plus the game plan from its tape.
 */
export function rematchBrief(source: Session): { brief: Session["brief"]; info: RematchInfo } {
  if (source.status !== "complete") throw new CoachError("Finish the conversation before playing it again.", 409);
  if (source.mode === "retry") throw new CoachError("Rematch the original conversation instead.", 400);
  const prev = source.brief.rematch;
  const info: RematchInfo = {
    sourceSessionId: source.id,
    rootSessionId: prev?.rootSessionId ?? source.id,
    attempt: (prev?.attempt ?? 1) + 1,
    previousScore: source.overallScore,
    gamePlan: source.gameTape?.game_plan ?? [],
  };
  const { rematch: _old, retry: _retry, liveCoach: _live, ...rest } = source.brief;
  void _old;
  void _retry;
  void _live;
  // The opener is always the counterpart's first line from the original.
  const opener = source.turns[0]?.role === "counterpart" ? source.turns[0].text : rest.opener;
  // A replayed benchmark is practice, not a new baseline: keep only practice links to the plan.
  const plan = rest.plan?.role === "practice" ? rest.plan : undefined;
  return { brief: { ...rest, plan, opener, rematch: info }, info };
}

/** Every attempt at the same conversation, oldest first. */
export function attemptsOf(sessionId: string): AttemptSummary[] {
  const row = get<{ brief: string }>("SELECT brief FROM sessions WHERE id = ?", sessionId);
  if (!row) throw new CoachError("Session not found", 404);
  const root = json<Session["brief"]>(row.brief)?.rematch?.rootSessionId ?? sessionId;
  return all<{ id: string; brief: string; overall_score: number | null; status: string; created_at: string }>(
    `SELECT id, brief, overall_score, status, created_at FROM sessions
      WHERE (id = ? OR json_extract(brief, '$.rematch.rootSessionId') = ?) AND status != 'abandoned'
      ORDER BY created_at ASC`,
    root,
    root,
  ).map((r) => {
    const brief = json<Session["brief"]>(r.brief);
    return { id: r.id, attempt: brief?.rematch?.attempt ?? 1, coached: !!brief?.liveCoach, score: r.overall_score, status: r.status, createdAt: r.created_at };
  });
}
