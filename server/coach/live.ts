// Live coaching: practice mode that stops the conversation at the moment of a
// mistake. Right after each answer the coach returns the correct English of
// what was said and the line that would win at that moment. The learner says
// it again (a retake), and the conversation continues from the better line.

import { get, run } from "../db";
import { CoachError, structured } from "../llm";
import { saveTurnAudio } from "../audio";
import { checkLine } from "../../shared/plan";
import { computeMetrics, type ClientVoiceActivity, type TimedWord } from "../../shared/metrics";
import { CONVERSATION_MOVES, LiveCoachingSchema, type LiveCoaching } from "../../shared/conversation";
import type { VoiceFrames } from "../../shared/voice";
import type { Session, Turn } from "../../shared/types";
import { DIFFICULTY } from "../../shared/scenarios";
import { getProfile } from "../engine/profile";
import { learnerContext, PLAIN_LANGUAGE } from "./prompts";
import { activeTargetInfo } from "./plan";
import { loadSession } from "./sessions";

const MOVES = CONVERSATION_MOVES.map((m) => `${m.id}: ${m.name}. ${m.rule}`).join("\n");

const LIVE_SYSTEM = `You are a conversation coach standing next to the learner during a live role-play. They just gave one answer. In a few seconds you decide whether to pause the conversation and coach this moment, the way a sports coach stops a drill to fix a movement while it's fresh.

You give two versions of their answer:
1. "correct": exactly what they said, with only the English fixed. This teaches language: missing "a"/"the", wrong verb forms, wrong word, translated phrases. Remove fillers like "uh", "I mean". Keep their ideas, order and length.
2. "win": what they should say at this moment to win the conversation. This teaches strategy and psychology: what the other person needs to hear now, the right move, the right order, confident framing. Short, spoken, in their voice.

Pause (stop = true) when either version would teach something real: a language mistake a listener would notice, or a move that loses ground or misses a clear chance. Don't pause for tiny things in a good answer: the learner should keep their flow when they're doing well.

You know the other person's hidden agenda: use it to decide what wins.

Moves (use these ids):
${MOVES}

${PLAIN_LANGUAGE}`;

function context(session: Session, upTo: number): string {
  const c = session.brief.counterpart;
  return session.turns
    .filter((t) => t.idx <= upTo)
    .map((t) => (t.role === "counterpart" ? `${c.name}: "${t.text}"` : `LEARNER: "${t.text}"`))
    .join("\n");
}

/** Coaches one answer: correct English + the winning line. Saved on the turn. */
export async function coachTurn(sessionId: string, idx: number): Promise<LiveCoaching> {
  const session = loadSession(sessionId);
  const turn = session.turns.find((t) => t.idx === idx && t.role === "user");
  if (!turn) throw new CoachError("That answer wasn't found.", 404);
  if (turn.coaching) return turn.coaching;
  const b = session.brief;
  const c = b.counterpart;
  const target = activeTargetInfo()?.target;
  const coaching = await structured({
    system: LIVE_SYSTEM,
    effort: "low",
    schema: LiveCoachingSchema,
    prompt: `LEARNER
${learnerContext(getProfile(), [])}
${target ? `Their current target (always fix this one in "correct"): ${target.title}. ${target.goal}` : ""}

CONVERSATION: ${b.title} (difficulty ${session.difficulty}/5, ${DIFFICULTY[session.difficulty].name})
Situation: ${b.setting}
Their role: ${b.userRole}. Their goal: ${b.objective}
Other person: ${c.name}, ${c.role}. ${c.personality}
Hidden agenda: ${c.agenda}
${b.rematch?.gamePlan.length ? `Their game plan for this attempt: ${b.rematch.gamePlan.map((g, i) => `${i + 1}. ${g.beat}`).join("; ")}` : ""}

SO FAR
${context(session, idx)}

Coach the learner's last answer.`,
  });
  run("UPDATE turns SET coaching = ? WHERE session_id = ? AND idx = ?", JSON.stringify(coaching), sessionId, idx);
  return coaching;
}

/**
 * The learner redoes the answer after coaching. The new words replace the turn,
 * so the other person replies to the better line; the first attempt is kept.
 */
export function retakeTurn(
  sessionId: string,
  idx: number,
  input: { text: string; words?: TimedWord[] | null; vad?: ClientVoiceActivity | null; frames?: VoiceFrames | null; sttSource: string; audio?: { bytes: Uint8Array; mime: string } | null },
): Turn {
  const session = loadSession(sessionId);
  if (session.status !== "active") throw new CoachError("This session is already finished.", 409);
  const turn = session.turns.find((t) => t.idx === idx && t.role === "user");
  if (!turn || !turn.coaching) throw new CoachError("Only a coached answer can be redone.", 409);
  if (session.turns.at(-1)?.idx !== idx) throw new CoachError("The conversation has already moved on.", 409);
  const said = input.text.trim();
  if (!said) throw new CoachError("I didn't catch anything. Check your microphone and try again.", 422);

  const best = Math.max(
    checkLine(said, { right: turn.coaching.win, key: "" }, "fix").similarity,
    checkLine(said, { right: turn.coaching.correct, key: "" }, "fix").similarity,
  );
  const coaching: LiveCoaching = { ...turn.coaching, original: turn.coaching.original ?? turn.text, retake: { said, passed: best >= 0.55 } };
  const metrics = computeMetrics({ text: said, words: input.words, vad: input.vad, frames: input.frames });
  run(
    "UPDATE turns SET text = ?, metrics = ?, stt_source = ?, coaching = ? WHERE session_id = ? AND idx = ?",
    said,
    JSON.stringify(metrics),
    input.sttSource,
    JSON.stringify(coaching),
    sessionId,
    idx,
  );
  if (input.audio) saveTurnAudio(sessionId, idx, input.audio.bytes, input.audio.mime);
  return loadSession(sessionId).turns.find((t) => t.idx === idx)!;
}

export function setLiveCoach(sessionId: string, on: boolean): Session {
  const row = get<{ brief: string; status: string }>("SELECT brief, status FROM sessions WHERE id = ?", sessionId);
  if (!row) throw new CoachError("Session not found", 404);
  const brief = JSON.parse(row.brief) as Session["brief"];
  brief.liveCoach = on;
  run("UPDATE sessions SET brief = ? WHERE id = ?", JSON.stringify(brief), sessionId);
  return loadSession(sessionId);
}
