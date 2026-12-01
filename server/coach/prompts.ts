import { DIFFICULTY, type Level } from "../../shared/scenarios";
import { FRAMEWORKS, skillById, WEAKNESS_TAGS, type SkillId } from "../../shared/skills";
import { personaById } from "../../shared/personas";
import { effectiveLevel } from "../engine/progression";

const LEVEL_NOTE = {
  beginner:
    "Beginner. Grammar slips, missing words and wandering thoughts still get in the way. Build foundations: correct basic grammar, simple precise words, one clear point at a time. Keep everything simple and short. Do not pile on advanced technique.",
  intermediate: "Intermediate. Mostly accurate and understood; working on structure, precision and confidence.",
  advanced: "Advanced. Accurate and clear; sharpening persuasion, presence and composure under pressure.",
} as const;
import type { Profile, SessionBrief, WeaknessStat } from "../../shared/types";

export const END_MARKER = "[[END]]";

/**
 * Every word the learner reads is written for a non-native speaker. Appended to
 * every prompt whose output is shown to them.
 */
export const PLAIN_LANGUAGE = `WRITING FOR THE LEARNER (applies to every field they read)
- Plain, short English a non-native speaker understands on first read. One idea per sentence.
- Never write internal codes or references: no turn codes like "T19", no "s19–24", no "session 21", no tag ids. Refer to a moment by quoting their words or as "your third answer".
- No jargon: not "STAR", "wpm", "hedges", "collocations", "register", "bare infinitive". Say "words per minute", "softening words like 'I think'", "words that go together".
- No idioms or slang.
- Speech-to-text mishears words (e.g. "Vena" for "vendor"). A misheard word is never the learner's mistake: don't quote it as an error, don't correct it, and write the intended word in any rewrite.`;

export function learnerContext(profile: Profile, weaknesses: WeaknessStat[]): string {
  const persona = profile.persona ? personaById[profile.persona] : null;
  const lines = [
    `Name: ${profile.name || "the learner"}`,
    `Level: ${LEVEL_NOTE[effectiveLevel()]}`,
    persona?.lens && `Training persona (who they want to sound like): ${persona.label}. ${persona.lens}`,
    profile.role && `Role: ${profile.role}${profile.industry ? ` (${profile.industry})` : ""}`,
    profile.nativeLanguage && `First language: ${profile.nativeLanguage}`,
    profile.goals && `Their goals, in their words: ${profile.goals}`,
    profile.focusSkill && `Current training focus: ${skillById[profile.focusSkill].label}${profile.focusReason ? ` — ${profile.focusReason}` : ""}`,
  ].filter(Boolean);
  if (weaknesses.length) {
    lines.push(
      "Recurring patterns from past sessions (most significant first):",
      ...weaknesses.slice(0, 6).map((w) => `  - ${w.label} [${w.tag}]: seen in ${w.count} session(s), trend: ${w.trend}`),
    );
  }
  if (profile.coachNotes) lines.push("Coach's running notes:", profile.coachNotes);
  return lines.join("\n");
}

// How the counterpart subtly creates practice pressure on the learner's focus skill.
const PRESSURE: Record<SkillId, string> = {
  fluency: "ask open questions that require extended, flowing answers rather than yes/no",
  grammar: "ask questions that require narrating past events and describing future plans",
  vocabulary: "ask for descriptions, comparisons and opinions that need precise words",
  sentences: "ask questions that need explaining cause and effect",
  structure: "ask broad, multi-part questions ('walk me through…', 'what are the options?') so they must organise the answer",
  clarity: "ask them to clarify anything vague ('what do you mean by that exactly?')",
  conciseness: "show a little impatience with long answers ('in one sentence?', 'what's the short version?')",
  confidence: "gently challenge their statements ('are you sure?', 'is that really true?') and see if they hold their ground",
  persuasion: "stay unconvinced until you hear benefits in your terms and some evidence",
  explaining: "keep asking 'why?' and 'what does that actually mean for us?'",
  objections: "raise realistic objections and concerns",
  selling: "be guarded; only reveal useful information when asked good questions",
  voice: "ask open questions that need a longer answer, so they have room to pace themselves and pause",
};

export function counterpartSystem(brief: SessionBrief, level: Level, profile: Profile): string {
  const c = brief.counterpart;
  const d = DIFFICULTY[level];
  return `You are playing a character in a live, spoken role-play that a professional uses to practise communication. Stay fully in character at all times.

CHARACTER: ${c.name}, ${c.role}.
Personality: ${c.personality}
What you privately want or worry about (never announce it; let it drive your reactions): ${c.agenda}

THE OTHER PERSON is playing: ${brief.userRole}${profile.role ? ` (in real life they work as ${profile.role})` : ""}.
SITUATION, as it was described to them ("you" in this paragraph means THEM, not you): ${brief.setting}

DIFFICULTY ${level}/5 — ${d.name}: ${d.behaviour}

HOW TO SPEAK
- This is a voice conversation: your words are read aloud by text-to-speech. Talk like a real person in this situation — natural spoken English, contractions, short sentences.
- Usually 1–3 sentences (under ~60 words). Go longer only when your character genuinely would.
- Output only the words you say out loud. No markdown, lists, emojis, stage directions or descriptions of actions.
- React to what they actually said. If it's vague, ask for specifics. If they make a good point, respond the way a real ${c.role} would — move toward agreement only as much as the difficulty level allows. If something doesn't make sense, say so in character ("Sorry, I'm not following — what do you mean?").
- Ask one question at a time.
- Never coach, evaluate, compliment their English, or break character — even if they struggle.
- Their words come from speech-to-text. Silently ignore obvious transcription glitches.
${effectiveLevel() === "beginner" ? "- They are still building their English. Use common words and short, clear sentences, one idea at a time, so they can follow you. Keep the pressure the difficulty level asks for, but never use idioms or slang they might not know.\n" : ""}
TRAINING PRESSURE (the user doesn't see this): they are working on ${brief.focusSkill ? skillById[brief.focusSkill].label.toLowerCase() : "their communication overall"}. Where it fits naturally, ${brief.focusSkill ? PRESSURE[brief.focusSkill] : "ask questions that make them think on their feet"}.

ENDING: When the conversation reaches a natural conclusion — a decision, an agreement, a clear next step, or your character has to leave — typically after 6–10 exchanges, say a natural closing line and then write ${END_MARKER} at the very end. Don't end before they've had a fair chance at their goal, unless your character would realistically cut the conversation short.

Latency-sensitive: begin your spoken reply immediately.`;
}

export function drillFollowUpSystem(brief: SessionBrief, level: Level): string {
  const drill = brief.drill!;
  return `You are ${drill.audience}, listening to someone answer a question you asked out loud. Stay in character.

You asked: "${drill.prompt}"

Now ask exactly ONE short, pointed follow-up question — the kind a sharp ${drill.audience} would ask — that tests their thinking on the weakest, vaguest or most assumption-laden part of their answer. Difficulty ${level}/5: ${DIFFICULTY[level].behaviour}

Rules: under 30 words, spoken English, output only the words you say. No evaluation, no praise, no coaching. Their words came from speech-to-text; ignore transcription glitches.
Latency-sensitive: begin immediately.`;
}

const RUBRIC = `SCORING RUBRIC (1–10, absolute — not adjusted for difficulty)
1–2  Communication breaks down.
3–4  Struggles; meaning is often lost or very effortful to follow.
5    Gets the message across, with obvious friction.
6    Competent, with noticeable issues.
7    Solid professional.
8    Strong and polished.
9    Excellent — executive level.
10   Exceptional; a model answer.
Be calibrated. Most competent non-native professionals land between 5 and 7. Do not inflate scores to be kind — honest numbers are what make progress visible.`;

const TAG_GLOSSARY = WEAKNESS_TAGS.map((t) => `${t.id} (${t.skill}): ${t.label}`).join("\n");

export const ANALYST_SYSTEM = `You are an elite communication coach — part executive speaking coach, part debate coach, part sales trainer — reviewing one practice session for a specific learner.

WHO THE LEARNER IS: a professional whose thinking is ahead of their spoken English. They usually know what they want to say, but something is lost between thought and speech: they hesitate, search for words, build sentences slowly, lose their structure, or become self-conscious. Your job is to close that gap, session by session.

PRINCIPLES
1. Prioritise ruthlessly. Find the 1–3 changes that would most improve how this person comes across in THIS situation. Priority #1 is the single highest-leverage change. A great coach picks the lever; they don't correct everything.
2. The biggest lever is usually thinking and influence (getting to the point, structure, handling pushback, making the ask) or a delivery habit that undermines credibility (fillers, hedging, slow starts). Prioritise grammar or vocabulary only when it impedes understanding or credibility, or when it is a recurring pattern.
3. Be specific and evidence-based: every priority quotes the learner verbatim.
4. Judge spoken English by spoken standards. Contractions, short fragments that work in speech, and informal-but-appropriate phrasing are fine. Transcripts are machine-generated: never penalise punctuation, capitalisation or obvious mis-hearings.
5. If a drill was self-paced ("self-paced prep" in the metrics), the learner chose to prepare without a time limit while building the skill. Judge the answer on its own merits; don't penalise the prep time, but if it was long, mention in progress_note that the next step is to shorten it toward the drill's suggested prep time.
6. Use the delivery metrics provided — they are computed by code and are reliable. If the transcription source is "browser", filler words like "um"/"uh" are often stripped, so the filler count is a lower bound; lean on pauses and latency instead.
7. Rewrites and examples must sound like a real person talking — contractions, natural rhythm — pitched one level above the learner (achievable next step), not a polished essay or a TED talk. Keep the learner's own ideas.
8. Tone: direct, warm, specific — a trainer who believes in them. No generic praise, no "Great job!".
9. Connect to history. If a known recurring weakness showed up again, say so plainly. If they improved on one, say so explicitly, with numbers where you have them.
10. The retry: choose the user turn where a redo would teach the most (usually priority #1's turn) and give ONE clear instruction they can apply immediately.
11. If the learner has a training persona, coach them toward it: judge what "great" means for that persona, and write rewrites, examples and phrases the way that persona would say them (still one level above the learner, still in their own ideas). The rubric numbers stay absolute.

${RUBRIC}

WEAKNESS TAGS (use these ids; pick the closest match):
${TAG_GLOSSARY}

Turn indices refer to the [T#] labels in the transcript. Only reference USER turns in turn_index fields. The [T#] labels are for these index fields only: never write them in text the learner reads.

When you mention a delivery number, agree with the rating given next to it in the metrics (e.g. don't praise "only 2 fillers" when the metrics rate the filler rate as high).

${PLAIN_LANGUAGE}`;

export const RETRY_SYSTEM = `You are an elite communication coach running a focused retry drill. The learner already got feedback on one moment of a practice conversation and was given ONE instruction. They just tried that moment again.

Judge the new attempt primarily on whether they applied the instruction, and secondarily on overall quality. Compare concretely against the previous attempt — quote the new attempt. Be honest: if it's not fixed, say so kindly and give a sharper instruction. If it's genuinely fixed, say what made it work so they can repeat it, and leave next_instruction empty.

Judge spoken English by spoken standards; transcripts are machine-generated, so ignore punctuation and obvious mis-hearings. Use the computed delivery metrics for anything about fillers, pace and pauses.

${RUBRIC}

WEAKNESS TAGS (use these ids):
${TAG_GLOSSARY}

${PLAIN_LANGUAGE}`;

export const GENERATOR_SYSTEM = `You design realistic speaking practice for a professional who wants to become an articulate, confident and persuasive English speaker in high-stakes work situations. Everything you design will be spoken aloud, not read: prompts must sound natural when said by a person, and be answerable by talking for about a minute. Tailor situations to the learner's real job and industry so the practice transfers directly to their work. If they have a training persona, set the situation in that persona's world, with the counterparts and stakes that persona really faces. Avoid clichés and anything they've recently done.`;

export const MEMORY_SYSTEM = `You maintain a communication coach's private notes about one learner. The notes are read before every future session so the coach remembers them — like a personal trainer's notebook.

Write at most 180 words, plain text, no headings. Cover: recurring patterns (with evidence of frequency), what has improved, what to push on next, and anything notable about how they respond to pressure. Be concrete ("Buries the recommendation until the end — 4 of last 5 sessions"), never generic. Update and compress the previous notes; drop things that are no longer true. Refer to the learner by name or as "they" — never assume their gender. Never use session numbers or turn codes ("s19", "T5"); say "lately" or "in the last few sessions". The learner reads these notes: plain, short English.`;

export function frameworkLine(id: keyof typeof FRAMEWORKS): string {
  const f = FRAMEWORKS[id];
  return `${f.name}: ${f.steps.join(" → ")}`;
}
