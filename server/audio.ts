// Recordings of the learner's own answers, kept so they can listen back later.
// Hearing yourself a day later, with fresh ears, shows how you actually sound
// in a way a transcript can't: pace, energy, hesitation, tone.
//
// Files live in data/audio/<sessionId>/<turnIdx>.<ext>; the turns table keeps
// the relative path.

import fs from "node:fs";
import path from "node:path";
import { config } from "./config";
import { get, run } from "./db";

export const audioDir = path.join(config.dataDir, "audio");

const EXT_BY_MIME: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav" };
const MIME_BY_EXT: Record<string, string> = Object.fromEntries(Object.entries(EXT_BY_MIME).map(([m, e]) => [e, m]));

const MAX_BYTES = 25 * 1024 * 1024; // a few minutes of Opus is well under 1 MB

/** Resolves a stored relative path, refusing anything that escapes the audio folder. */
function resolve(rel: string): string | null {
  const full = path.resolve(audioDir, rel);
  return full.startsWith(path.resolve(audioDir) + path.sep) ? full : null;
}

export function saveTurnAudio(sessionId: string, idx: number, data: Uint8Array, mimeType: string): void {
  if (!data.byteLength || data.byteLength > MAX_BYTES) return;
  const ext = EXT_BY_MIME[mimeType.split(";")[0].trim().toLowerCase()] ?? "webm";
  const rel = `${sessionId}/${idx}.${ext}`;
  const full = resolve(rel);
  if (!full) return;
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, data);
  run("UPDATE turns SET audio = ? WHERE session_id = ? AND idx = ?", rel, sessionId, idx);
}

export function turnAudio(sessionId: string, idx: number): { file: string; mime: string } | null {
  const rel = get<{ audio: string | null }>("SELECT audio FROM turns WHERE session_id = ? AND idx = ?", sessionId, idx)?.audio;
  const file = rel ? resolve(rel) : null;
  if (!file || !fs.existsSync(file)) return null;
  return { file, mime: MIME_BY_EXT[path.extname(file).slice(1)] ?? "application/octet-stream" };
}

export function recordingStats(): { clips: number; bytes: number } {
  const clips = get<{ n: number }>("SELECT COUNT(*) AS n FROM turns WHERE audio IS NOT NULL")?.n ?? 0;
  let bytes = 0;
  if (fs.existsSync(audioDir)) {
    for (const dir of fs.readdirSync(audioDir, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      for (const f of fs.readdirSync(path.join(audioDir, dir.name))) bytes += fs.statSync(path.join(audioDir, dir.name, f)).size;
    }
  }
  return { clips, bytes };
}

export function deleteSessionAudio(sessionId: string) {
  const dir = resolve(sessionId);
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
}

export function deleteAllAudio() {
  fs.rmSync(audioDir, { recursive: true, force: true });
  run("UPDATE turns SET audio = NULL WHERE audio IS NOT NULL");
}
