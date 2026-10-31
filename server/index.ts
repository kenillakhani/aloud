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
import { getProfile, saveProfile } from "./engine/profile";
import { allLevels, getRatings, getStreak, getWeaknesses, getWorkout, parseDbDate, localDate, practiceMinutesThisWeek } from "./engine/progression";
import { abandonSession, addUserTurn, completeSession, createRetry, createSession, listSessions, loadSession, prewarmCounterpart, streamCounterpart } from "./coach/sessions";
import type { ClientVoiceActivity, SpeechMetrics, TimedWord } from "../shared/metrics";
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
  const allowed: (keyof Profile)[] = ["name", "role", "industry", "nativeLanguage", "goals", "priorities", "locale", "onboarded", "coachNotes"];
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

/** A spoken user turn: audio (transcribed server-side when Deepgram is set) or a browser transcript. */
api.post("/sessions/:id/turns", async (c) => {
  const id = c.req.param("id");
  const form = await c.req.parseBody();
  const vad = typeof form.vad === "string" ? (JSON.parse(form.vad) as ClientVoiceActivity) : null;
  const clientText = typeof form.text === "string" ? form.text : "";
  let text = clientText;
  let words: TimedWord[] | null = null;
  let sttSource = "browser";
  const audio = form.audio;
  if (sttProvider() === "deepgram" && audio instanceof File && audio.size > 0) {
    try {
      const t = await transcribe(await audio.arrayBuffer(), audio.type, getProfile().locale);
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
  if (typeof form.typed === "string" && form.typed === "1") sttSource = "typed";
  const prep = typeof form.prepSeconds === "string" ? Number(form.prepSeconds) : NaN;
  return c.json(addUserTurn(id, { text, words, vad, sttSource, prepSeconds: Number.isFinite(prep) && prep >= 0 ? Math.round(prep) : null }));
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

api.post("/sessions/:id/complete", async (c) => c.json(await completeSession(c.req.param("id"))));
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
  const tables = ["profile", "sessions", "turns", "skill_ratings", "skill_scores", "weakness_events", "levels", "phrases"];
  const dump = Object.fromEntries(tables.map((t) => [t, all(`SELECT * FROM ${t}`)]));
  c.header("Content-Disposition", `attachment; filename="articulate-export-${localDate()}.json"`);
  return c.json(dump);
});
api.post("/reset", async (c) => {
  const { confirm } = (await c.req.json()) as { confirm?: string };
  if (confirm !== "RESET") throw new CoachError("Type RESET to confirm", 400);
  db.exec("DELETE FROM turns; DELETE FROM skill_scores; DELETE FROM weakness_events; DELETE FROM sessions; DELETE FROM skill_ratings; DELETE FROM levels; DELETE FROM workouts; DELETE FROM phrases; DELETE FROM profile;");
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
  console.log(`\n  Articulate coach API on http://localhost:${info.port}`);
  const claude = config.llmProvider === "claude-code" ? `your Claude subscription via Claude Code (${config.model})` : llmReady() ? `API key (${config.model})` : "MISSING ANTHROPIC_API_KEY";
  console.log(`  Claude: ${claude} · speech: ${sttProvider()}\n`);
});
