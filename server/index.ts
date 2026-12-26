import fs from "node:fs";
import path from "node:path";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { streamSSE } from "hono/streaming";
import { config, sttProvider } from "./config";
import { all, db, json, run } from "./db";
import { CoachError, llmReady } from "./llm";
import { synthesize, transcribe, voiceModel } from "./speech";
import { deleteAllAudio, recordingStats, saveTurnAudio, turnAudio } from "./audio";
import { getProfile, saveProfile } from "./engine/profile";
import { allLevels, getRatings, getStreak, getWeaknesses, getWorkout, parseDbDate, localDate, practiceMinutesThisWeek } from "./engine/progression";
import {
  abandonSession,
  addUserTurn,
  completeSession,
  createRematch,
  createRetry,
  createSession,
  ensureGameTape,
  listSessions,
  loadSession,
  markListened,
  nextListenBack,
  prewarmCounterpart,
  streamCounterpart,
} from "./coach/sessions";
import type { ClientVoiceActivity, SpeechMetrics, TimedWord } from "../shared/metrics";
import { parseFrames } from "../shared/voice";
import { computeMetrics } from "../shared/metrics";
import type { BuildPrompt, LineItem } from "../shared/plan";
import { attemptsOf } from "./coach/gametape";
import { coachTurn, retakeTurn, setLiveCoach } from "./coach/live";
import { createWorkshop, getWorkshop, gradeWorkshop, listWorkshops } from "./coach/workshop";
import { buildPlan, buildPrompts, evaluateRep, linesForSession, linesForTarget, masterTarget, planView, selectTarget, startPlanSession } from "./coach/plan";
import type { AppConfig, CreateSessionRequest, Dashboard, Phrase, Profile, ProgressData, RetryEvaluation } from "../shared/types";

const app = new Hono();

app.onError((err, c) => {
  const status = err instanceof CoachError ? err.status : 500;
  if (status >= 500) console.error("[api]", err);
  return c.json({ error: err.message || "Something went wrong" }, status as 500);
});

const api = new Hono();

api.get("/config", (c) =>
  c.json<AppConfig>({ llmReady: llmReady(), llm: config.llmProvider, stt: sttProvider(), tts: config.deepgramKey ? "deepgram" : "browser", model: config.model }),
);

/** The user started speaking: get the counterpart ready in the background. */
api.post("/sessions/:id/prewarm", (c) => {
  try {
    prewarmCounterpart(c.req.param("id"));
  } catch {
    /* best effort */
  }
  return c.json({ ok: true });
});

// ── Profile & dashboard ─────────────────────────────────────────────────
api.get("/profile", (c) => c.json(getProfile()));
api.put("/profile", async (c) => {
  const body = (await c.req.json()) as Partial<Profile>;
  const allowed: (keyof Profile)[] = ["name", "persona", "level", "role", "industry", "nativeLanguage", "goals", "priorities", "locale", "onboarded", "coachNotes"];
  const patch = Object.fromEntries(Object.entries(body).filter(([k]) => allowed.includes(k as keyof Profile)));
  return c.json(saveProfile(patch));
});

api.get("/dashboard", (c) => {
  const totalSessions = all<{ n: number }>("SELECT COUNT(*) AS n FROM sessions WHERE status = 'complete'")[0]?.n ?? 0;
  return c.json<Dashboard>({
    profile: getProfile(),
    streak: getStreak(),
    totalSessions,
    practiceMinutesThisWeek: practiceMinutesThisWeek(),
    ratings: getRatings(),
    weaknesses: getWeaknesses().slice(0, 6),
    workout: getWorkout(localDate()),
    recent: listSessions(6),
    levels: allLevels(),
  });
});

api.get("/progress", (c) => {
  const rows = all<{ id: string; created_at: string; title: string; mode: string; overall_score: number | null; difficulty: number; metrics: string | null }>(
    "SELECT id, created_at, title, mode, overall_score, difficulty, metrics FROM sessions WHERE status = 'complete' ORDER BY created_at ASC",
  );
  const sessions = rows.map((r) => {
    const m = json<SpeechMetrics>(r.metrics);
    return {
      id: r.id,
      date: parseDbDate(r.created_at).toISOString(),
      title: r.title,
      mode: r.mode as ProgressData["sessions"][number]["mode"],
      score: r.overall_score,
      difficulty: r.difficulty as 1,
      wpm: m?.wpm ?? null,
      fillersPerMin: m?.fillersPerMin ?? null,
      latency: m?.latencySeconds ?? null,
      hedges: m ? m.hedgeCount : null,
      prep: m?.prepSeconds ?? null,
    };
  });
  const skillHistory: ProgressData["skillHistory"] = {};
  for (const r of all<{ skill: string; score: number; created_at: string }>("SELECT skill, score, created_at FROM skill_scores ORDER BY id ASC")) {
    (skillHistory[r.skill] ??= []).push({ date: parseDbDate(r.created_at).toISOString(), score: r.score });
  }
  const retries = all<{ retry_eval: string }>("SELECT retry_eval FROM sessions WHERE mode = 'retry' AND status = 'complete'").map((r) => json<RetryEvaluation>(r.retry_eval));
  return c.json<ProgressData>({
    sessions,
    skillHistory,
    ratings: getRatings(),
    weaknesses: getWeaknesses(),
    levels: allLevels(),
    retryStats: { attempts: retries.length, fixed: retries.filter((r) => r?.fixed === "yes").length, partly: retries.filter((r) => r?.fixed === "partly").length },
  });
});

// ── Sessions ────────────────────────────────────────────────────────────
api.get("/sessions", (c) => c.json(listSessions(Number(c.req.query("limit") ?? 100))));
api.post("/sessions", async (c) => c.json(await createSession((await c.req.json()) as CreateSessionRequest)));
api.get("/sessions/:id", (c) => c.json(loadSession(c.req.param("id"))));
api.delete("/sessions/:id", (c) => {
  abandonSession(c.req.param("id"));
  return c.json({ ok: true });
});

/** Transcribes posted audio with Deepgram when configured, else uses the browser's transcript. */
async function hear(form: Record<string, unknown>) {
  const clientText = typeof form.text === "string" ? form.text : "";
  let text = clientText;
  let words: TimedWord[] | null = null;
  let sttSource = "browser";
  const audio = form.audio instanceof File && form.audio.size > 0 ? form.audio : null;
  const audioBytes = audio ? new Uint8Array(await audio.arrayBuffer()) : null;
  if (sttProvider() === "deepgram" && audio && audioBytes) {
    try {
      const t = await transcribe(audioBytes.buffer as ArrayBuffer, audio.type, getProfile().locale);
      if (t.text.trim()) {
        text = t.text;
        words = t.words;
        sttSource = "deepgram";
      }
    } catch (err) {
      if (!clientText.trim()) throw err;
      console.warn("[stt] Deepgram failed, using browser transcript:", (err as Error).message);
    }
  }
  return { text, words, sttSource, audio, audioBytes };
}

/** A spoken user turn: audio (transcribed server-side when Deepgram is set) or a browser transcript. */
api.post("/sessions/:id/turns", async (c) => {
  const id = c.req.param("id");
  const form = await c.req.parseBody();
  const vad = typeof form.vad === "string" ? (JSON.parse(form.vad) as ClientVoiceActivity) : null;
  const frames = parseFrames(form.frames);
  const { text, words, audio, audioBytes, ...heard } = await hear(form);
  let { sttSource } = heard;
  if (typeof form.typed === "string" && form.typed === "1") sttSource = "typed";
  const prep = typeof form.prepSeconds === "string" ? Number(form.prepSeconds) : NaN;
  const turn = addUserTurn(id, { text, words, vad, frames, sttSource, prepSeconds: Number.isFinite(prep) && prep >= 0 ? Math.round(prep) : null });
  // Keep the recording so they can listen back later, unless they turned that off.
  if (audio && audioBytes && form.keep !== "0") {
    try {
      saveTurnAudio(id, turn.idx, audioBytes, audio.type);
      turn.audio = true;
    } catch (err) {
      console.warn("[audio] couldn't save recording:", (err as Error).message);
    }
  }
  return c.json(turn);
});

/** The recording of one of the learner's turns. Supports Range so the player can seek. */
api.get("/sessions/:id/turns/:idx/audio", (c) => {
  const found = turnAudio(c.req.param("id"), Number(c.req.param("idx")));
  if (!found) throw new CoachError("No recording for this turn", 404);
  const data = fs.readFileSync(found.file);
  const headers: Record<string, string> = { "Content-Type": found.mime, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };
  const range = /^bytes=(\d*)-(\d*)$/.exec(c.req.header("range") ?? "");
  if (range && (range[1] || range[2])) {
    const size = data.byteLength;
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new Response(data.subarray(start, end + 1), {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new Response(data, { headers: { ...headers, "Content-Length": String(data.byteLength) } });
});

/** Streams the counterpart's reply as server-sent events. */
api.post("/sessions/:id/reply", (c) => {
  const id = c.req.param("id");
  return streamSSE(c, async (stream) => {
    try {
      const gen = streamCounterpart(id);
      let r = await gen.next();
      while (!r.done) {
        await stream.writeSSE({ event: "delta", data: JSON.stringify({ text: r.value }) });
        r = await gen.next();
      }
      await stream.writeSSE({ event: "done", data: JSON.stringify(r.value) });
    } catch (err) {
      await stream.writeSSE({ event: "error", data: JSON.stringify({ error: (err as Error).message }) });
    }
  });
});

// ── Learning plan ───────────────────────────────────────────────────────
api.get("/plan", (c) => c.json(planView()));
api.post("/plan", async (c) => {
  await buildPlan();
  return c.json(planView());
});
api.post("/plan/targets/:id/select", (c) => {
  selectTarget(c.req.param("id"));
  return c.json(planView());
});
api.post("/plan/targets/:id/master", (c) => {
  masterTarget(c.req.param("id"));
  return c.json(planView());
});
api.post("/plan/session", async (c) => {
  const { kind, targetId } = (await c.req.json()) as { kind: "benchmark" | "retest" | "drill" | "conversation"; targetId?: string };
  if (!["benchmark", "retest", "drill", "conversation"].includes(kind)) throw new CoachError("Unknown kind", 400);
  return c.json(await startPlanSession(kind, targetId));
});
const count = (q: string | undefined, d: number) => Math.min(12, Math.max(1, Number(q) || d));
api.get("/plan/targets/:id/lines", async (c) => c.json(await linesForTarget(c.req.param("id"), count(c.req.query("n"), 8))));
api.get("/plan/targets/:id/prompts", async (c) => c.json(await buildPrompts(c.req.param("id"), count(c.req.query("n"), 4))));
api.get("/sessions/:id/lines", (c) => c.json(linesForSession(c.req.param("id"))));

/** One practice rep: say a line, fix a line, or a short answer. Graded on the target only. */
api.post("/reps", async (c) => {
  const form = await c.req.parseBody();
  const kind = form.kind;
  if (kind !== "shadow" && kind !== "fix" && kind !== "build") throw new CoachError("Unknown rep kind", 400);
  const item = typeof form.item === "string" ? (JSON.parse(form.item) as LineItem | BuildPrompt) : null;
  if (!item) throw new CoachError("Missing item", 400);
  const { text, words } = await hear(form);
  if (!text.trim()) throw new CoachError("I didn't catch anything. Check your microphone and try again.", 422);
  const vad = typeof form.vad === "string" ? (JSON.parse(form.vad) as ClientVoiceActivity) : null;
  const metrics = computeMetrics({ text, words, vad, frames: parseFrames(form.frames) });
  const targetId = typeof form.targetId === "string" && form.targetId ? form.targetId : null;
  return c.json(await evaluateRep({ targetId, kind, item, said: text.trim(), metrics }));
});

// ── Sentence workshop ───────────────────────────────────────────────────
api.get("/workshops", (c) => c.json(listWorkshops()));
api.post("/workshops", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { sessionId?: string; turnIdx?: number };
  return c.json(await createWorkshop(body));
});
api.get("/workshops/:id", (c) => c.json(getWorkshop(c.req.param("id"))));
api.post("/workshops/:id/attempt", async (c) => {
  const form = await c.req.parseBody();
  const mode = form.mode;
  if (mode !== "try" && mode !== "model" && mode !== "full") throw new CoachError("Unknown mode", 400);
  const { text } = await hear(form);
  if (!text.trim()) throw new CoachError("I didn't catch anything. Check your microphone and try again.", 422);
  return c.json(await gradeWorkshop(c.req.param("id"), { mode, step: Number(form.step) || 0, said: text }));
});

// ── Listen back ─────────────────────────────────────────────────────────
api.get("/listen-back", (c) => c.json(nextListenBack()));
api.post("/sessions/:id/listened", (c) => {
  markListened(c.req.param("id"));
  return c.json({ ok: true });
});
api.get("/recordings", (c) => c.json(recordingStats()));
api.delete("/recordings", (c) => {
  deleteAllAudio();
  return c.json({ ok: true });
});

api.post("/sessions/:id/complete", async (c) => c.json(await completeSession(c.req.param("id"))));
api.post("/sessions/:id/rematch", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { liveCoach?: boolean };
  return c.json(await createRematch(c.req.param("id"), { liveCoach: body.liveCoach }));
});
api.post("/sessions/:id/live-coach", async (c) => {
  const { on } = (await c.req.json()) as { on: boolean };
  return c.json(setLiveCoach(c.req.param("id"), !!on));
});
/** Practice mode: coach the answer that was just given. */
api.post("/sessions/:id/turns/:idx/coach", async (c) => c.json(await coachTurn(c.req.param("id"), Number(c.req.param("idx")))));
/** Practice mode: redo a coached answer before the other person replies. */
api.post("/sessions/:id/turns/:idx/retake", async (c) => {
  const form = await c.req.parseBody();
  const { text, words, sttSource, audio, audioBytes } = await hear(form);
  const vad = typeof form.vad === "string" ? (JSON.parse(form.vad) as ClientVoiceActivity) : null;
  return c.json(
    retakeTurn(c.req.param("id"), Number(c.req.param("idx")), {
      text,
      words,
      vad,
      frames: parseFrames(form.frames),
      sttSource,
      audio: audio && audioBytes && form.keep !== "0" ? { bytes: audioBytes, mime: audio.type } : null,
    }),
  );
});
api.post("/sessions/:id/game-tape", async (c) => c.json(await ensureGameTape(c.req.param("id"))));
api.get("/sessions/:id/attempts", (c) => c.json(attemptsOf(c.req.param("id"))));
api.post("/sessions/:id/retry", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { turnIndex?: number };
  return c.json(createRetry(c.req.param("id"), body.turnIndex));
});

// ── Voice ───────────────────────────────────────────────────────────────
api.post("/tts", async (c) => {
  const { text, voice, seed } = (await c.req.json()) as { text: string; voice: "f" | "m"; seed: string };
  if (!text?.trim()) throw new CoachError("Nothing to say", 400);
  const res = await synthesize(text.slice(0, 1500), voiceModel(voice, seed ?? ""));
  return new Response(res.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
});

// ── Phrasebook ──────────────────────────────────────────────────────────
api.get("/phrases", (c) =>
  c.json<Phrase[]>(
    all<{ id: number; phrase: string; use_when: string; session_id: string | null; created_at: string; practiced: number }>(
      "SELECT * FROM phrases ORDER BY created_at DESC",
    ).map((p) => ({ id: p.id, phrase: p.phrase, useWhen: p.use_when, sessionId: p.session_id, createdAt: p.created_at, practiced: p.practiced })),
  ),
);
api.post("/phrases", async (c) => {
  const { phrase, useWhen, sessionId } = (await c.req.json()) as { phrase: string; useWhen: string; sessionId?: string };
  if (!phrase?.trim()) throw new CoachError("Empty phrase", 400);
  run("INSERT OR IGNORE INTO phrases (phrase, use_when, session_id) VALUES (?, ?, ?)", phrase.trim(), useWhen ?? "", sessionId ?? null);
  return c.json({ ok: true });
});
api.delete("/phrases/:id", (c) => {
  run("DELETE FROM phrases WHERE id = ?", Number(c.req.param("id")));
  return c.json({ ok: true });
});

// ── Data export / reset ─────────────────────────────────────────────────
api.get("/export", (c) => {
  const tables = ["profile", "sessions", "turns", "skill_ratings", "skill_scores", "weakness_events", "levels", "phrases", "plans", "reps", "lines", "workshops"];
  const dump = Object.fromEntries(tables.map((t) => [t, all(`SELECT * FROM ${t}`)]));
  c.header("Content-Disposition", `attachment; filename="aloud-export-${localDate()}.json"`);
  return c.json(dump);
});
api.post("/reset", async (c) => {
  const { confirm } = (await c.req.json()) as { confirm?: string };
  if (confirm !== "RESET") throw new CoachError("Type RESET to confirm", 400);
  db.exec("DELETE FROM turns; DELETE FROM skill_scores; DELETE FROM weakness_events; DELETE FROM sessions; DELETE FROM skill_ratings; DELETE FROM levels; DELETE FROM workouts; DELETE FROM phrases; DELETE FROM profile; DELETE FROM plans; DELETE FROM reps; DELETE FROM lines; DELETE FROM workshops;");
  deleteAllAudio();
  return c.json({ ok: true });
});

app.route("/api", api);

// ── Static frontend (production) ────────────────────────────────────────
const dist = path.resolve("dist");
if (config.isProd && fs.existsSync(dist)) {
  app.use("/*", serveStatic({ root: "./dist" }));
  app.get("*", (c) => c.html(fs.readFileSync(path.join(dist, "index.html"), "utf8")));
}

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`\n  Aloud coach API on http://localhost:${info.port}`);
  const claude = config.llmProvider === "claude-code" ? `your Claude subscription via Claude Code (${config.model})` : llmReady() ? `API key (${config.model})` : "MISSING ANTHROPIC_API_KEY";
  console.log(`  Claude: ${claude} · speech: ${sttProvider()}\n`);
});
