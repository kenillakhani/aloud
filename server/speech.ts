// Speech services. Deepgram is preferred because it transcribes verbatim
// (keeps "um"/"uh", which most recognisers silently delete) and returns word
// timings, which is what makes pause/pace/latency measurement precise. It also
// provides natural-sounding voices for the role-play counterpart.

import { config } from "./config";
import { CoachError } from "./llm";
import type { TimedWord } from "../shared/metrics";

export interface Transcription {
  text: string;
  words: TimedWord[];
}

export async function transcribe(audio: ArrayBuffer, mimeType: string, locale: string): Promise<Transcription> {
  if (!config.deepgramKey) throw new CoachError("Deepgram is not configured", 503);
  const params = new URLSearchParams({
    // Nova-2, not Nova-3: tested 2026-09 — Nova-3 ignores filler_words and
    // strips "um"/"uh", which are exactly what this coach needs to count.
    model: "nova-2",
    language: locale.startsWith("en") ? "en" : locale,
    punctuate: "true",
    filler_words: "true",
    smart_format: "false",
  });
  const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: "POST",
    headers: { Authorization: `Token ${config.deepgramKey}`, "Content-Type": mimeType || "audio/webm" },
    body: audio,
  });
  if (!res.ok) throw new CoachError(`Transcription failed (${res.status}): ${(await res.text()).slice(0, 200)}`, 502);
  const data = (await res.json()) as {
    results?: { channels?: { alternatives?: { transcript: string; words?: { word: string; punctuated_word?: string; start: number; end: number; confidence: number }[] }[] }[] };
  };
  const alt = data.results?.channels?.[0]?.alternatives?.[0];
  const words = (alt?.words ?? []).map((w) => ({ word: w.word, start: w.start, end: w.end, confidence: w.confidence, punctuated: w.punctuated_word }));
  // Rebuild from punctuated words so fillers stay in place with punctuation.
  const text = alt?.words?.length ? alt.words.map((w) => w.punctuated_word ?? w.word).join(" ") : (alt?.transcript ?? "");
  return { text, words };
}

const VOICES = { f: ["aura-2-thalia-en", "aura-2-andromeda-en", "aura-2-helena-en"], m: ["aura-2-apollo-en", "aura-2-arcas-en", "aura-2-orion-en"] };

export function voiceModel(gender: "f" | "m", seed: string): string {
  const list = VOICES[gender] ?? VOICES.f;
  const h = [...seed].reduce((a, c) => a + c.charCodeAt(0), 0);
  return list[h % list.length];
}

export async function synthesize(text: string, voice: string): Promise<Response> {
  if (!config.deepgramKey) throw new CoachError("Deepgram is not configured", 503);
  const res = await fetch(`https://api.deepgram.com/v1/speak?model=${encodeURIComponent(voice)}&encoding=mp3`, {
    method: "POST",
    headers: { Authorization: `Token ${config.deepgramKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok || !res.body) throw new CoachError(`Voice synthesis failed (${res.status})`, 502);
  return res;
}
