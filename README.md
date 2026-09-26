# Articulate — a personal speaking gym

A personal AI communication coach for closing the gap between **how well you think** and **how well you speak**: structured thinking out loud, fluency, confidence, persuasion, handling objections, selling, in professional and high-pressure situations.

It is built around one loop:

```
Practice → Speak → Analyse → One targeted fix → Retry that exact moment → Level up
```

## Quick start

```bash
npm install
cp .env.example .env        # add ANTHROPIC_API_KEY (required) and DEEPGRAM_API_KEY (recommended)
npm run dev                 # web on http://localhost:5173, API on :8787
```

Use **Chrome or Edge** and allow microphone access. The first run walks you through a short profile, then a three-rep calibration workout that establishes your baseline.

Production-style run: `npm run build && npm start`, then open http://localhost:8787.

| Script | What it does |
|---|---|
| `npm run dev` | API (tsx watch) + Vite dev server |
| `npm run build` / `npm start` | Build the frontend; serve API + static UI on one port |
| `npm test` | Unit tests for the metrics and progression engine |
| `npm run typecheck` | TypeScript across server, shared and web |

### Keys

- **`ANTHROPIC_API_KEY`** (required): Claude runs the role-play counterparts, generates drills and scenarios, and does the coaching analysis. The default model is `claude-opus-5`; override it with `COACH_MODEL`.
- **`DEEPGRAM_API_KEY`** (strongly recommended): Deepgram Nova-3 transcribes **verbatim**, keeping "um"/"uh" (most recognisers silently delete them), and returns word-level timings, so filler, pause, pace and latency measurements are accurate. The same key also gives the counterparts natural Aura-2 voices. Without it the app falls back to the browser's speech recognition and voices. That still works, but filler counts undercount.

The server reads `COACH_ANTHROPIC_BASE_URL`, not `ANTHROPIC_BASE_URL`. That way it doesn't inherit a proxy URL that tools like Claude Code set in your shell.

## What's in it

**Today**: a daily workout built from your weaknesses: a warm-up rep, a focus drill aimed at your current weak skill, and a live conversation that demands it. The page also shows your current focus and the coach's notes on you, recurring patterns with trends, skill ratings, and your streak.

**Conversations**: 28 realistic scenarios across 10 categories: meetings, explaining technical ideas, managers & CTOs, disagreements, negotiation, interviews, sales, pitching, casual/networking and high-pressure moments. Each counterpart has a personality and a **hidden agenda** that drives how they react, and they speak out loud. At higher difficulty they probe, push back, cut in when you ramble, and concede nothing without good reasons.

**Drills**: one-minute reps that attack the thought→speech gap directly: impromptu speaking, explain-it-simply, take a stance, the tough question, handle the objection, the 30-second pitch, the crisp update, and a phrasebook drill. Each drill gives prep time and a structure (PREP, STAR, SCR, ACRC…). Harder levels shrink the prep time, tighten the time limit, add follow-up questions and remove the structure cheat-sheet.

**Rehearse a real conversation**: describe a meeting you actually have coming up; the coach builds a simulation of it, including the objections you're likely to face.

**Feedback**: deliberately *not* a wall of corrections:
- a score (1–10 against a calibrated rubric), a one-line verdict, and whether you met the objective;
- **"Fix this first"**: the single highest-leverage change, with a verbatim quote, the technique, and how it could have sounded;
- up to two secondary issues (collapsed), what worked, delivery metrics, a *stronger version* of your weakest answer in your own voice, up to three language fixes, useful phrases to save, and an annotated transcript.

**Retry loop**: "Retry this moment" replays the counterpart's exact line and gives you ONE instruction. The retry is judged on whether you applied it, with before/after scores and metrics. You can keep retrying until it's fixed.

**Progress**: trends for score, fillers per minute, time to first word and pace; skill ratings; recurring weaknesses (improving or worsening); difficulty levels; and your retry success rate.

## How it works

```
Browser (React)                                   Server (Hono, Node)                     External
─────────────────                                 ──────────────────────                  ────────
Mic + voice-activity detection ──audio + VAD──▶  /turns  → Deepgram STT (verbatim) ────▶ Deepgram
  (latency, pauses, level meter)                          → metrics (deterministic code)
Browser SpeechRecognition (fallback) ─text──▶             → store turn (SQLite)
                                                  /reply  → Claude role-play (streamed SSE) ▶ Claude
Sentence-streamed TTS  ◀──────────── deltas ────           [[END]] marker stripped server-side
                                                  /complete → Claude analyst (structured JSON)
                                                            → progression engine (deterministic)
                                                            → coach memory update (async)
```

### Design decisions

- **Code measures, Claude judges, code decides.** Fillers, hedges, pace, pauses and response latency are counted by deterministic code (`shared/metrics.ts`) and handed to the analyst as facts, so the LLM doesn't miscount. Claude does what needs judgement: structure, clarity, persuasion, choosing *the* priority. The adaptation (ratings, levels, focus, workouts) is deterministic code in `server/engine/progression.ts`, so it is predictable and unit-tested.
- **A fixed taxonomy makes memory possible.** The analyst tags issues from a canonical list of about 50 weaknesses (`shared/skills.ts`), mapped to 12 skills. Because the tags are the same every session, the app can say "you buried the lead in 4 of your last 5 sessions" and notice when it stops.
- **Ruthless prioritisation.** The analyst prompt enforces at most three priorities, with #1 as the single lever, and it deprioritises trivial grammar unless it hurts credibility or keeps recurring.
- **Latency is measured honestly.** The mic opens the moment the counterpart stops talking, and client-side voice-activity detection records time to first word. That is the core "thinking on your feet" signal.
- **Pressure is adaptive, not scripted.** One difficulty ladder (Warm-up → Boss fight) controls counterpart behaviour. Each counterpart also gets hidden "training pressure" aimed at your current focus skill: impatience if you're working on conciseness, pushback if confidence, open "walk me through" questions if structure.
- **Levels have hysteresis.** Three strong sessions (≥7.3 average) level you up; two rough ones (<4.5) ease you down. Skill ratings are an exponential moving average that gives a little more credit at higher difficulty.
- **Coach memory.** After each session, Claude rewrites a short set of private notes about you (patterns, improvements, how you react under pressure). The notes feed every later drill, scenario and analysis.
- **Claude usage.** Role-play replies stream at `low` effort for fast turns, with the per-session system prompt cached. Scenario generation runs at `medium`, analysis at `high`. Output is validated against Zod schemas. Server-side refusal fallbacks (`fallbacks: "default"`) are on; set `COACH_FALLBACKS=off` to disable them.

### Code map

```
shared/   skills.ts (skills, weakness tags, frameworks) · scenarios.ts (library, difficulty, drills)
          metrics.ts (speech metrics) · types.ts (API types + analysis schemas)
server/   index.ts (routes) · llm.ts (Claude client) · speech.ts (Deepgram STT/TTS) · db.ts (node:sqlite)
          coach/prompts.ts (all prompts) · coach/sessions.ts (session lifecycle, analysis, retries)
          engine/progression.ts (ratings, weaknesses, levels, focus, workouts) · engine/profile.ts
web/src/  lib/audio.ts (mic + VAD + browser STT) · lib/voice.ts (streamed TTS) · lib/api.ts
          pages/ (Today, Practice, Session, Review, Progress, Phrasebook, History, Settings, Onboarding)
tests/    metrics + progression unit tests
```

Data lives in `data/coach.db` (SQLite). Export it from Settings as JSON.

## Costs

Everything runs on your own keys. A typical day (a three-item workout plus a retry or two) makes about 15–25 Claude calls. Most of the spend is the `high`-effort analysis calls. To trade quality for cost, set `COACH_MODEL=claude-sonnet-5`.

## Limitations

- **Pronunciation isn't assessed acoustically.** The analyst sees words the recogniser was unsure of, as a weak signal, but there is no phoneme-level scoring.
- **Browser speech recognition strips most fillers**, which is why Deepgram is recommended. With the browser fallback the coach leans on pauses and latency instead.
- Turn-taking is push-to-talk (Space), not full-duplex. Counterparts "interrupt" by reacting to rambling in their next line, not by cutting you off mid-sentence.
