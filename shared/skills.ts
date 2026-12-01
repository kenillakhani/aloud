// The competency model the whole coach is built around. Every score, weakness
// and recommendation maps back to one of these skills, so analysis output can be
// aggregated over time instead of being a pile of one-off comments.

export const SKILLS = [
  { id: "fluency", label: "Fluency & delivery", group: "Delivery", blurb: "Speaking smoothly: few fillers, controlled pauses, steady pace, quick starts." },
  { id: "grammar", label: "Grammar", group: "Language", blurb: "Correct spoken grammar: tenses, agreement, articles, prepositions." },
  { id: "vocabulary", label: "Vocabulary & word choice", group: "Language", blurb: "Precise, varied, context-appropriate words instead of vague ones." },
  { id: "sentences", label: "Sentence construction", group: "Language", blurb: "Clean sentences that land: not run-on, not fragmented, not tangled." },
  { id: "structure", label: "Structured thinking", group: "Thinking", blurb: "Organising thoughts on the fly: point first, clear logic, signposting." },
  { id: "clarity", label: "Clarity", group: "Thinking", blurb: "The listener understands exactly what you mean the first time." },
  { id: "conciseness", label: "Conciseness", group: "Thinking", blurb: "Saying it in fewer words without losing substance." },
  { id: "confidence", label: "Confidence & presence", group: "Presence", blurb: "Owning your statements: no hedging, apologising or backing down without reason." },
  { id: "persuasion", label: "Persuasion", group: "Influence", blurb: "Moving people: benefits, evidence, audience-tailored arguments, a clear ask." },
  { id: "explaining", label: "Explaining & defending ideas", group: "Influence", blurb: "Making complex ideas simple and holding your ground under scrutiny." },
  { id: "objections", label: "Handling questions & objections", group: "Influence", blurb: "Staying composed, acknowledging, answering directly and reframing." },
  { id: "selling", label: "Selling & negotiation", group: "Influence", blurb: "Discovery, value framing, trading concessions, closing." },
  { id: "voice", label: "Voice", group: "Delivery", blurb: "How you sound: volume, melody, pauses in the right places, clear words." },
] as const;

export type SkillId = (typeof SKILLS)[number]["id"];
export const SKILL_IDS = SKILLS.map((s) => s.id) as [SkillId, ...SkillId[]];
export const skillById = Object.fromEntries(SKILLS.map((s) => [s.id, s])) as Record<SkillId, (typeof SKILLS)[number]>;

// Canonical weakness tags. The analyst must pick from this list so recurring
// patterns can be counted ("you buried the lead in 4 of your last 6 sessions").
export const WEAKNESS_TAGS = [
  // fluency
  { id: "filler_heavy", skill: "fluency", label: "Heavy filler words", tip: "Replace the filler with a silent pause. Silence sounds deliberate; 'um' sounds unsure." },
  { id: "long_pauses", skill: "fluency", label: "Long mid-sentence pauses", tip: "Decide the end of the sentence before you start it. Pause between ideas, not inside them." },
  { id: "false_starts", skill: "fluency", label: "False starts & restarts", tip: "Commit to your first sentence. If it isn't perfect, finish it and improve the next one." },
  { id: "slow_start", skill: "fluency", label: "Slow to start answering", tip: "Buy thinking time out loud with a bridge: 'Good question — the short answer is…'." },
  { id: "rushed_pace", skill: "fluency", label: "Rushing", tip: "Slow down on the key sentence. Speed signals nerves; a steady pace signals control." },
  { id: "trailing_off", skill: "fluency", label: "Trailing off", tip: "Finish sentences with energy. Land the last word instead of fading out." },
  // grammar
  { id: "tense_errors", skill: "grammar", label: "Tense mistakes", tip: "Anchor the timeframe early ('Last quarter we…') and keep the verbs in it." },
  { id: "agreement_errors", skill: "grammar", label: "Subject–verb agreement", tip: "Watch the verb after long subjects: 'The list of issues IS long'." },
  { id: "article_errors", skill: "grammar", label: "Articles (a / an / the)", tip: "'The' for something specific both of you know; 'a' for one of many; none for general plurals." },
  { id: "preposition_errors", skill: "grammar", label: "Prepositions", tip: "Learn prepositions as chunks: 'depend on', 'discuss (no 'about')', 'responsible for'." },
  { id: "word_order", skill: "grammar", label: "Word order & question forms", tip: "Indirect questions keep statement order: 'Can you tell me what the issue IS?'." },
  { id: "verb_form_errors", skill: "grammar", label: "Wrong verb form", tip: "After did / didn't / will / can / to, use the base verb: 'didn't go', 'can proceed', not 'didn't gone'." },
  { id: "plural_errors", skill: "grammar", label: "Singular / plural", tip: "One person, two people. 'Everyone is', 'all the things are'. Countable nouns need a or the." },
  { id: "translated_phrasing", skill: "grammar", label: "Translated from your first language", tip: "Some phrases don't carry over ('no any', 'then also'). Learn the English chunk as a whole." },
  // vocabulary
  { id: "vague_words", skill: "vocabulary", label: "Vague words", tip: "Swap 'thing / stuff / good / issue' for the specific noun or number." },
  { id: "repetitive_words", skill: "vocabulary", label: "Repeating the same words", tip: "Have two alternatives ready for your go-to words (e.g. 'important' → 'critical', 'a priority')." },
  { id: "basic_vocabulary", skill: "vocabulary", label: "Overly basic vocabulary", tip: "Use one sharper professional verb per point: 'reduce', 'unblock', 'de-risk', 'validate'." },
  { id: "unnatural_phrasing", skill: "vocabulary", label: "Unnatural phrasing / collocations", tip: "Borrow phrases native speakers use: 'make a decision', not 'do a decision'." },
  { id: "wrong_register", skill: "vocabulary", label: "Wrong register for the audience", tip: "Match the room: fewer casual words with executives, less formality with peers." },
  // sentences
  { id: "run_on_sentences", skill: "sentences", label: "Run-on sentences", tip: "One idea per sentence. When you hear yourself say 'and' a third time, stop and start a new sentence." },
  { id: "fragmented_sentences", skill: "sentences", label: "Fragmented sentences", tip: "Give every sentence a clear subject and verb: who does what." },
  { id: "tangled_sentences", skill: "sentences", label: "Tangled, over-complex sentences", tip: "Front-load the subject and verb; put qualifications after, or drop them." },
  // structure
  { id: "buried_lead", skill: "structure", label: "Burying the main point", tip: "Answer first, then explain. Your first sentence should be the headline." },
  { id: "no_clear_structure", skill: "structure", label: "No clear structure", tip: "Pick a frame before you speak: Point → Reason → Example → Point." },
  { id: "missing_signposting", skill: "structure", label: "No signposting", tip: "Tell them the shape: 'Two reasons. First… Second…'." },
  { id: "no_close", skill: "structure", label: "No clear ending", tip: "End by restating the point or the next step. Don't just stop." },
  { id: "tangents", skill: "structure", label: "Going off on tangents", tip: "Before adding a detail, ask: does this help my point? If not, cut it." },
  // clarity
  { id: "jargon_overload", skill: "clarity", label: "Too much jargon", tip: "Translate every technical term into what it means for the listener." },
  { id: "abstract_no_examples", skill: "clarity", label: "Abstract, no examples", tip: "Follow every claim with 'for example…' or a number." },
  { id: "ambiguous_claims", skill: "clarity", label: "Ambiguous statements", tip: "Replace 'soon / some / better' with a date, a quantity, a comparison." },
  // conciseness
  { id: "over_explaining", skill: "conciseness", label: "Over-explaining", tip: "Give the 30-second version, then offer detail: 'Happy to go deeper on any part'." },
  { id: "repeating_points", skill: "conciseness", label: "Repeating the same point", tip: "Say it once, well. Repetition signals you don't trust your first attempt." },
  { id: "long_preamble", skill: "conciseness", label: "Long wind-up before the point", tip: "Skip the context-setting; start with the answer and add context only if asked." },
  // confidence
  { id: "hedging", skill: "confidence", label: "Hedging", tip: "Cut 'I think maybe / kind of / sort of' from recommendations. State it, then give your reason." },
  { id: "apologizing", skill: "confidence", label: "Unnecessary apologising", tip: "Replace 'sorry' with 'thanks for waiting' or just continue." },
  { id: "asking_permission", skill: "confidence", label: "Asking permission to have a view", tip: "Don't ask 'is it okay if I suggest…' — just suggest." },
  { id: "backing_down", skill: "confidence", label: "Backing down too quickly", tip: "When challenged, restate your reason before conceding anything." },
  // persuasion
  { id: "features_not_benefits", skill: "persuasion", label: "Features instead of benefits", tip: "After every feature, add 'which means you…'." },
  { id: "no_evidence", skill: "persuasion", label: "Claims without evidence", tip: "Back the claim with one number, example, or precedent." },
  { id: "not_audience_tailored", skill: "persuasion", label: "Not tailored to the audience", tip: "Frame it in what they care about: a CTO hears risk and velocity; a CFO hears cost." },
  { id: "no_clear_ask", skill: "persuasion", label: "No clear ask", tip: "End with exactly what you want them to decide or do, and by when." },
  // explaining
  { id: "no_analogies", skill: "explaining", label: "No analogies or simplification", tip: "Map the concept to something they already know: 'An index is like a book's index…'." },
  { id: "skipped_steps", skill: "explaining", label: "Skipped logical steps", tip: "Walk the chain: because A, therefore B, which is why C." },
  { id: "weak_defense", skill: "explaining", label: "Can't defend under pushback", tip: "Prepare your 'why' in one sentence and the trade-off you accepted." },
  // objections
  { id: "defensive_response", skill: "objections", label: "Getting defensive", tip: "Acknowledge first: 'That's a fair concern.' Then answer." },
  { id: "dodging_question", skill: "objections", label: "Not answering the question asked", tip: "Answer the literal question in the first sentence — yes, no, a number — then add nuance." },
  { id: "not_acknowledging", skill: "objections", label: "Ignoring the concern behind the question", tip: "Name the worry behind the objection before responding to it." },
  { id: "no_reframe", skill: "objections", label: "No reframe", tip: "Move from their frame to yours: 'The real question isn't cost, it's cost of delay.'" },
  // selling
  { id: "no_discovery", skill: "selling", label: "Not asking discovery questions", tip: "Ask two questions about their situation before proposing anything." },
  { id: "pitching_too_early", skill: "selling", label: "Pitching too early", tip: "Earn the pitch: confirm the problem and its cost first." },
  { id: "weak_close", skill: "selling", label: "Weak or missing close", tip: "Propose a concrete next step with a date: 'Shall we do a pilot starting Monday?'" },
  { id: "conceding_without_trade", skill: "selling", label: "Conceding without getting something back", tip: "Never give without getting: 'If I can do X, can you do Y?'" },
  { id: "talking_too_much", skill: "selling", label: "Talking more than listening", tip: "Stop after your point and ask a question. Let them fill the silence." },
  // voice
  { id: "monotone", skill: "voice", label: "Flat, monotone voice", tip: "Lift your voice on the one word that matters in each sentence." },
  { id: "quiet_voice", skill: "voice", label: "Speaking too softly", tip: "Speak to the back wall. Breathe before the sentence, not halfway through it." },
  { id: "misplaced_pauses", skill: "voice", label: "Pauses in the wrong places", tip: "Pause after a full idea, never after 'the', 'to' or 'is'." },
  { id: "no_pauses", skill: "voice", label: "No pauses (rushing)", tip: "Stop for a full second after each key point. It gives them time to understand." },
  { id: "unclear_articulation", skill: "voice", label: "Swallowed words", tip: "Open your mouth on vowels and finish the last consonant of each word." },
] as const satisfies ReadonlyArray<{ id: string; skill: SkillId; label: string; tip: string }>;

export type WeaknessTag = (typeof WEAKNESS_TAGS)[number]["id"];
export const WEAKNESS_TAG_IDS = WEAKNESS_TAGS.map((t) => t.id) as [WeaknessTag, ...WeaknessTag[]];
export const tagById = Object.fromEntries(WEAKNESS_TAGS.map((t) => [t.id, t])) as Record<
  WeaknessTag,
  (typeof WEAKNESS_TAGS)[number]
>;

// Speaking frameworks the coach hands you before a drill. They give structured
// thinking a scaffold until it becomes automatic.
export const FRAMEWORKS = {
  PREP: { name: "PREP", steps: ["Point — your answer in one sentence", "Reason — why", "Example — one concrete case", "Point — restate"] },
  STAR: { name: "STAR", steps: ["Situation", "Task", "Action — what YOU did", "Result — with a number"] },
  SCR: { name: "Situation → Complication → Resolution", steps: ["Situation — where we are", "Complication — what changed / the problem", "Resolution — what we should do"] },
  WSN: { name: "What → So what → Now what", steps: ["What — the fact", "So what — why it matters to them", "Now what — the next step"] },
  PSB: { name: "Problem → Solution → Benefit", steps: ["Problem they feel", "Your solution", "Benefit in their terms", "Ask"] },
  ACRC: { name: "Acknowledge → Clarify → Respond → Confirm", steps: ["Acknowledge the concern", "Clarify what's behind it", "Respond directly", "Confirm it's resolved"] },
  ELI: { name: "Big picture → Analogy → How it works → Why it matters", steps: ["One-line big picture", "Analogy they know", "How it works (2–3 steps)", "Why it matters to them"] },
} as const;
export type FrameworkId = keyof typeof FRAMEWORKS;
