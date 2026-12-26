// Conversation coaching: learning to WIN the conversation, not just to speak
// correctly. After a conversation the coach produces a "game tape": what the
// other person really needed, the winning path, a turn-by-turn breakdown
// (including points made at the wrong moment: "you said this in turn 3, it
// belonged in turn 1"), and showmanship notes. Then you play the same
// conversation again (a rematch) with the game plan, and compare scores.

import { z } from "zod";

// The strategic moves a strong communicator makes. A small fixed set, like the
// sentence moves, so the same playbook keeps coming back until it's automatic.
export const CONVERSATION_MOVES = [
  { id: "lead_with_answer", name: "Lead with the answer", rule: "Their question gets a direct answer first. Details follow." },
  { id: "acknowledge", name: "Acknowledge first", rule: "Name their concern before you respond to it." },
  { id: "ask_question", name: "Ask, don't tell", rule: "A sharp question uncovers what they really need, and puts you in control." },
  { id: "take_control", name: "Set the agenda", rule: "Say where the conversation is going: 'Two things, then a decision.'" },
  { id: "evidence", name: "Prove it", rule: "Back the claim with a number, an example or a precedent." },
  { id: "story", name: "Tell a short story", rule: "A 20-second real example beats three abstract claims." },
  { id: "reframe", name: "Reframe", rule: "Move from their frame to yours: 'The real question isn't cost, it's risk.'" },
  { id: "their_terms", name: "Speak in their terms", rule: "Translate everything into what they care about: money, risk, time, their boss." },
  { id: "hold_ground", name: "Hold your ground", rule: "When pushed, restate your reason calmly before conceding anything." },
  { id: "make_the_ask", name: "Make the ask", rule: "Say exactly what you want them to decide or do." },
  { id: "close", name: "Close with a next step", rule: "End with who does what, by when." },
  { id: "pause_for_effect", name: "Pause for effect", rule: "Stop after the key point. Let it land before you go on." },
  { id: "confident_frame", name: "Own the room", rule: "State it, don't hedge it. Short, calm, certain sentences." },
] as const;

export type ConversationMoveId = (typeof CONVERSATION_MOVES)[number]["id"];
export const CONVERSATION_MOVE_IDS = CONVERSATION_MOVES.map((m) => m.id) as [ConversationMoveId, ...ConversationMoveId[]];
export const conversationMoveById = Object.fromEntries(CONVERSATION_MOVES.map((m) => [m.id, m])) as Record<ConversationMoveId, (typeof CONVERSATION_MOVES)[number]>;

export const GameTapeSchema = z.object({
  result: z.enum(["won", "partly", "lost"]).describe("Did they get what they came for?"),
  verdict: z.string().describe("One sentence: who won the conversation and what decided it."),
  their_need: z.string().describe("What the other person really needed or worried about (the hidden agenda, in plain words), one or two sentences."),
  game_plan: z
    .array(
      z.object({
        beat: z.string().describe("Short label, 2–5 words, e.g. 'Answer: it works now'."),
        move: z.enum(CONVERSATION_MOVE_IDS),
        why: z.string().describe("Why this beat, at this point, wins. One sentence."),
        line: z.string().describe("How it could sound, in the learner's voice: short spoken English."),
      }),
    )
    .describe("The winning path for a rematch: 3–5 beats in the order to hit them."),
  turns: z
    .array(
      z.object({
        turn_index: z.number().describe("A LEARNER turn index from the transcript."),
        they_needed: z.string().describe("What the other person needed to hear at this moment. Under 20 words."),
        you_did: z.string().describe("What the learner actually did, plainly. Under 20 words."),
        outcome: z.enum(["gained", "held", "lost"]).describe("Did this turn move them toward their goal?"),
        move: z.enum(CONVERSATION_MOVE_IDS).describe("The move that was needed here."),
        better_line: z.string().describe("What a strong communicator would say at this moment, in the learner's voice. Empty if this turn was already strong."),
      }),
    )
    .describe("One entry per learner turn, in order."),
  sequencing: z
    .array(
      z.object({
        said_at: z.number().describe("Learner turn index where they said it."),
        belonged_at: z.number().describe("Learner turn index where it should have been said."),
        what: z.string().describe("The point or fact, quoted or summarised."),
        why: z.string().describe("Why the timing mattered, one sentence."),
      }),
    )
    .describe("Points made at the wrong moment: too late (usually), too early, or repeated. Empty if the order was right."),
  turning_point: z.object({ turn_index: z.number(), note: z.string().describe("The moment that decided the outcome, and why. One or two sentences.") }),
  showmanship: z
    .array(z.object({ turn_index: z.number(), move: z.enum(CONVERSATION_MOVE_IDS), note: z.string().describe("How to make this moment land with presence, one sentence."), line: z.string() }))
    .describe("Up to 2 moments where presence, a story, a pause or a confident frame would have won the room."),
});
export type GameTape = z.infer<typeof GameTapeSchema>;

export type GameBeat = GameTape["game_plan"][number];

/** Set on a rematch: the same conversation, played again with a game plan. */
export interface RematchInfo {
  sourceSessionId: string;
  rootSessionId: string;
  attempt: number;
  previousScore: number | null;
  gamePlan: GameBeat[];
}

export const RematchResultSchema = z.object({
  beats: z
    .array(z.object({ beat: z.string(), hit: z.enum(["yes", "partly", "no"]), turn_index: z.number().describe("Learner turn where they hit it, or -1 if they didn't."), note: z.string().describe("Under 15 words.") }))
    .describe("Each beat of the game plan, in order."),
  note: z.string().describe("Two sentences comparing this attempt with the previous one: what changed, and what still decides the outcome."),
});
export type RematchResult = z.infer<typeof RematchResultSchema>;

export interface AttemptSummary {
  id: string;
  attempt: number;
  /** Played in practice mode with the live coach: not a clean test. */
  coached: boolean;
  score: number | null;
  status: string;
  createdAt: string;
}

// ── Live coaching ──────────────────────────────────────────────────────────
// In practice mode the coach checks each answer the moment it's given. When
// something is worth fixing, the conversation pauses: the learner sees the
// correct English of what they said AND the line that wins at that moment,
// says it, and the conversation continues from the better line.

export const LiveCoachingSchema = z.object({
  stop: z.boolean().describe("true when this answer has a mistake worth pausing for (wrong English that a listener notices, or a move that loses ground). false when it's good enough to keep going."),
  correct: z.string().describe("Their exact answer with only the English fixed (grammar, word choice, fillers removed). Same ideas, same order. Spoken English."),
  win: z.string().describe("What a strong communicator would say at this exact moment to win, in the learner's voice: short, spoken, one level above them. Can change order and content."),
  why: z.string().describe("Why that wins here: what the other person needs or feels right now. Under 25 words, plain English."),
  move: z.enum(CONVERSATION_MOVE_IDS),
  fixes: z.array(z.object({ wrong: z.string(), right: z.string() })).describe("Up to 3 specific language fixes from their answer, most important first. Empty if none."),
  good: z.string().describe("If stop is false: what they did well, under 12 words. Otherwise empty."),
});
export type LiveCoaching = z.infer<typeof LiveCoachingSchema> & {
  /** What they first said, when they redid the answer after coaching. */
  original?: string;
  retake?: { said: string; passed: boolean };
};
