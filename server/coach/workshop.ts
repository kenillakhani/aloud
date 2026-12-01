// Sentence workshop: turns one of the learner's answers into a step-by-step
// lesson in building strong sentences, and grades each attempt.

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { all, get, json, run } from "../db";
import { CoachError, structured } from "../llm";
import { checkLine } from "../../shared/plan";
import { MOVE_IDS, SENTENCE_MOVES, moveById, type Workshop, type WorkshopMode, type WorkshopResult } from "../../shared/sentences";
import type { Analysis } from "../../shared/types";
import { getProfile } from "../engine/profile";
import { learnerContext, PLAIN_LANGUAGE } from "./prompts";
import { creditActiveTarget } from "./plan";

const MOVES_GLOSSARY = SENTENCE_MOVES.map((m) => `${m.id}: ${m.name}. ${m.rule}`).join("\n");

const BreakdownSchema = z.object({
  steps: z
    .array(
      z.object({
        original: z.string().describe("Their words for this piece, verbatim from the answer. Empty only if the move adds something they never said (e.g. a missing next step)."),
        move: z.enum(MOVE_IDS),
        why: z.string().describe("Why their piece is weaker, plain words, under 20 words."),
        model: z.string().describe("The stronger sentence(s) for this piece: short, correct, spoken English, at most ~20 words."),
        cue: z.string().describe("1–3 word outline label, e.g. 'Short answer', 'What happened', 'First', 'Second', 'So what', 'Next step'."),
      }),
    )
    .describe("3–7 pieces, in the order of the stronger answer. Read in order, the models make the whole stronger answer."),
  takeaway: z.string().describe("One sentence: the pattern to remember from this answer."),
});

const BREAKDOWN_SYSTEM = `You teach a learner to build short, powerful, correct spoken sentences. Take one answer they gave and show, piece by piece, how to turn it into a strong answer.

Rules:
- Keep THEIR ideas and facts. Change how they're said, not what.
- Each piece uses exactly one move from this list (the main one that makes it better):
${MOVES_GLOSSARY}
- Models are spoken English a confident professional would really say: short sentences, contractions, simple words, one level above the learner. Not an essay.
- Use a variety of moves where the answer needs them. Usually the first piece is answer_first and the last is now_what or so_what.
- If a stronger version is provided, follow it closely so the learner sees one consistent model.

${PLAIN_LANGUAGE}`;

const AttemptSchema = z.object({
  passed: z.boolean(),
  note: z.string().describe("One sentence, at most 20 words, warm and direct, about the move and the sentence."),
  polished: z.string().describe("Their own attempt with only what's needed fixed (grammar, padding). Keep their words. Empty if it's already good."),
});

const FullSchema = z.object({
  passed: z.boolean(),
  note: z.string().describe("Two short sentences: what worked, and the one thing to fix next time."),
  missing: z.array(z.string()).describe("Outline cues they skipped or got out of order. Empty if none."),
});

// ── Storage ───────────────────────────────────────────────────────────────

function save(w: Workshop) {
  run(
    `INSERT INTO workshops (id, session_id, turn_idx, data) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET data = excluded.data`,
    w.id,
    w.sessionId,
    w.turnIdx,
    JSON.stringify(w),
  );
}

export function getWorkshop(id: string): Workshop {
  const w = json<Workshop>(get<{ data: string }>("SELECT data FROM workshops WHERE id = ?", id)?.data);
  if (!w) throw new CoachError("Workshop not found", 404);
  return w;
}

// ── Creating ──────────────────────────────────────────────────────────────

/**
 * Builds (or reuses) a workshop for one answer. With no session, picks one of
 * their own longer recent answers that hasn't been workshopped yet: their old
 * answers are the best raw material there is.
 */
export async function createWorkshop(input: { sessionId?: string; turnIdx?: number }): Promise<Workshop> {
  let sessionId = input.sessionId;
  let turnIdx = input.turnIdx;
  if (!sessionId) {
    const pick = get<{ session_id: string; idx: number }>(
      `SELECT t.session_id, t.idx FROM turns t JOIN sessions s ON s.id = t.session_id
        WHERE t.role = 'user' AND s.status = 'complete'
          AND (LENGTH(t.text) - LENGTH(REPLACE(t.text, ' ', ''))) >= 40
          AND NOT EXISTS (SELECT 1 FROM workshops w WHERE w.session_id = t.session_id AND w.turn_idx = t.idx)
        ORDER BY t.created_at DESC LIMIT 1`,
    );
    if (!pick) throw new CoachError("No longer answers to rebuild yet. Do a drill or a conversation first.", 409);
    sessionId = pick.session_id;
    turnIdx = pick.idx;
  }
  const session = get<{ analysis: string | null }>("SELECT analysis FROM sessions WHERE id = ?", sessionId);
  if (!session) throw new CoachError("Session not found", 404);
  const analysis = json<Analysis>(session.analysis);
  const userTurns = all<{ idx: number; role: string; text: string }>("SELECT idx, role, text FROM turns WHERE session_id = ? ORDER BY idx", sessionId);
  // Default to the answer the coach already wrote a stronger version of.
  turnIdx ??= analysis?.stronger_version.turn_index ?? userTurns.filter((t) => t.role === "user").at(-1)?.idx;
  const turn = userTurns.find((t) => t.idx === turnIdx && t.role === "user");
  if (!turn) throw new CoachError("That answer wasn't found.", 404);

  const existing = json<Workshop>(get<{ data: string }>("SELECT data FROM workshops WHERE session_id = ? AND turn_idx = ?", sessionId, turn.idx)?.data);
  if (existing) return existing;

  const question = [...userTurns].reverse().find((t) => t.idx < turn.idx && t.role === "counterpart")?.text ?? "";
  const stronger = analysis?.stronger_version.turn_index === turn.idx ? analysis.stronger_version.text : "";
  const out = await structured({
    system: BREAKDOWN_SYSTEM,
    effort: "medium",
    schema: BreakdownSchema,
    prompt: `LEARNER
${learnerContext(getProfile(), [])}

QUESTION THEY WERE ANSWERING: "${question}"

THEIR ANSWER (speech-to-text, verbatim):
"${turn.text}"
${stronger ? `\nTHE STRONGER VERSION THEY WERE SHOWN:\n"${stronger}"` : ""}

Break it down.`,
  });
  const w: Workshop = {
    id: randomUUID(),
    sessionId: sessionId!,
    turnIdx: turn.idx,
    question,
    original: turn.text,
    steps: out.steps.slice(0, 7).filter((s) => s.model.trim()),
    takeaway: out.takeaway,
    createdAt: new Date().toISOString(),
  };
  if (!w.steps.length) throw new CoachError("The coach couldn't break that answer down. Try another one.", 502);
  save(w);
  return w;
}

// ── Grading ───────────────────────────────────────────────────────────────

export async function gradeWorkshop(id: string, input: { mode: WorkshopMode; step: number; said: string }): Promise<WorkshopResult> {
  const w = getWorkshop(id);
  const said = input.said.trim();

  if (input.mode === "model") {
    const step = w.steps[input.step];
    if (!step) throw new CoachError("Unknown step", 400);
    const check = checkLine(said, { right: step.model, key: "" }, "shadow");
    return {
      mode: "model",
      passed: check.passed,
      said,
      note: check.passed ? "That's the sentence. Notice how short it is." : "Close. Read it once more, slowly, word for word.",
    };
  }

  if (input.mode === "try") {
    const step = w.steps[input.step];
    if (!step) throw new CoachError("Unknown step", 400);
    const move = moveById[step.move];
    const out = await structured({
      system:
        "You grade one spoken attempt at rewriting a piece of an answer using one sentence-building move. Different wording from the model is fine. Ignore speech-to-text glitches.",
      effort: "low",
      schema: AttemptSchema,
      prompt: `MOVE: ${move.name}. ${move.rule}
THEIR ORIGINAL PIECE: "${step.original || "(missing: they never said this)"}"
A MODEL ANSWER (they haven't seen it): "${step.model}"
THEIR ATTEMPT: "${said}"

Pass if the attempt keeps the meaning, clearly applies the move, is short (no more than about 1.5× the model's length), and has no grammar mistake a listener would notice.`,
    });
    creditActiveTarget("build", out.passed, `Workshop: ${move.name}`, said);
    return { mode: "try", passed: out.passed, said, note: out.note, polished: out.polished || undefined };
  }

  const out = await structured({
    system: "You grade one spoken answer rebuilt from an outline. The learner saw only the outline cues, not the model. Different wording is fine. Ignore speech-to-text glitches.",
    effort: "low",
    schema: FullSchema,
    prompt: `QUESTION: "${w.question}"
OUTLINE CUES, IN ORDER: ${w.steps.map((s) => s.cue).join(" → ")}
MODEL ANSWER: "${w.steps.map((s) => s.model).join(" ")}"
THEIR ORIGINAL ANSWER (before the workshop): "${w.original}"
THEIR NEW ANSWER: "${said}"

Pass if it covers the cues in order with short, clear sentences and is clearly tighter than the original.`,
  });
  if (out.passed && !w.completedAt) {
    w.completedAt = new Date().toISOString();
    save(w);
  }
  creditActiveTarget("build", out.passed, "Workshop: whole answer", said);
  return { mode: "full", passed: out.passed, said, note: out.note, missing: out.missing };
}

export function listWorkshops(limit = 20): Pick<Workshop, "id" | "question" | "takeaway" | "createdAt" | "completedAt">[] {
  return all<{ data: string }>("SELECT data FROM workshops ORDER BY created_at DESC LIMIT ?", limit)
    .map((r) => json<Workshop>(r.data)!)
    .map((w) => ({ id: w.id, question: w.question, takeaway: w.takeaway, createdAt: w.createdAt, completedAt: w.completedAt }));
}
