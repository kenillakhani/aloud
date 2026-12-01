// The sentence workshop: learning to BUILD short, correct, to-the-point
// sentences, not just read a stronger version.
//
// The coach lines up an answer you gave with a stronger version, piece by
// piece, and names the "move" that makes each piece better. You practise each
// move yourself (say it your way first), then the model, then rebuild the
// whole answer from its outline alone. The moves are a small fixed set, so the
// same handful of techniques comes back again and again until they're yours.

export const SENTENCE_MOVES = [
  { id: "answer_first", name: "Answer first", rule: "Your first sentence answers the question. Context comes after.", example: "Yes, we can launch on Friday." },
  { id: "one_idea", name: "One idea per sentence", rule: "Stop at the full stop. A new idea gets a new sentence.", example: "The build failed. Nobody noticed for a day." },
  { id: "cut_padding", name: "Cut the padding", rule: "Drop words that add nothing: 'regarding that', 'I mean', 'so currently', 'basically'.", example: "I fixed the query." },
  { id: "exact_words", name: "Name it exactly", rule: "Use the one exact word, first time. No 'the thing… I mean, the server'.", example: "The server ran out of memory." },
  { id: "who_did_what", name: "Who did what", rule: "Person, strong verb, thing: short and active.", example: "The vendor changed the format." },
  { id: "signpost", name: "Signpost", rule: "Tell them the shape before the details.", example: "Three reasons. First… Second… Third…" },
  { id: "plain_words", name: "Plain words", rule: "Use the listener's words, not your jargon.", example: "'the sign-up page', not 'the onboarding funnel'" },
  { id: "so_what", name: "Say why it matters", rule: "Tell them what it means for them.", example: "For you, that means no more late invoices." },
  { id: "now_what", name: "End with the next step", rule: "Finish with what happens next, so there's a clear ending.", example: "Next, I'll send you the plan by Monday." },
  { id: "say_it_plainly", name: "Say it with confidence", rule: "Drop 'I think', 'maybe', 'kind of' when you know it.", example: "This will cut the wait time in half." },
] as const;

export type MoveId = (typeof SENTENCE_MOVES)[number]["id"];
export const MOVE_IDS = SENTENCE_MOVES.map((m) => m.id) as [MoveId, ...MoveId[]];
export const moveById = Object.fromEntries(SENTENCE_MOVES.map((m) => [m.id, m])) as Record<MoveId, (typeof SENTENCE_MOVES)[number]>;

export interface WorkshopStep {
  /** Their words, verbatim (a phrase or a sentence or two). Empty when the move adds something they left out. */
  original: string;
  move: MoveId;
  /** Why their version is weaker, in plain words. */
  why: string;
  /** The stronger sentence. */
  model: string;
  /** A 1–3 word label for the outline, e.g. "Short answer", "First", "So what". */
  cue: string;
}

export interface Workshop {
  id: string;
  sessionId: string;
  turnIdx: number;
  /** What they were answering. */
  question: string;
  original: string;
  steps: WorkshopStep[];
  /** One sentence to remember. */
  takeaway: string;
  createdAt: string;
  completedAt?: string;
}

export type WorkshopMode = "try" | "model" | "full";

export interface WorkshopResult {
  mode: WorkshopMode;
  passed: boolean;
  said: string;
  note: string;
  /** "try": their own attempt, lightly fixed; it's often easier to remember than the model. */
  polished?: string;
  missing?: string[];
}
