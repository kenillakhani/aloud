# Aloud — a personal speaking gym

A personal AI communication coach for closing the gap between **how well you think** and **how well you speak**: structured thinking out loud, fluency, confidence, persuasion, handling objections, selling, in professional and high-pressure situations.

It is built around one loop:

```
Practice → Speak → Analyse → One targeted fix → Retry that exact moment → Level up
```

## Quick start

```bash
npm install
cp .env.example .env        # add DEEPGRAM_API_KEY (recommended); Claude uses your logged-in Claude Code by default
npm run dev                 # web on http://localhost:5173, API on :8787
```

Use **Chrome or Edge** and allow microphone access. On the first run you pick a persona and add your name, then do a three-rep calibration workout that establishes your baseline.

Production-style run: `npm run build && npm start`, then open http://localhost:8787.

| Script | What it does |
|---|---|
| `npm run dev` | API (tsx watch) + Vite dev server |
| `npm run build` / `npm start` | Build the frontend; serve API + static UI on one port |
| `npm test` | Unit tests for the metrics and progression engine |
| `npm run typecheck` | TypeScript across server, shared and web |

### Claude: your subscription or an API key

- **Your Claude Pro/Max subscription (default).** With no `ANTHROPIC_API_KEY` set, the app uses the official [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview), which runs your locally installed, logged-in Claude Code. Anthropic supports Agent SDK and `claude -p` use with a Claude plan, and it counts against your plan's usage limits ([support article](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)). Requirements: `claude` is installed and you've signed in once. The app runs Claude Code as a plain model: its own system prompt, no tools, no project settings, no saved sessions. While you're speaking, it pre-starts the next Claude Code process so the counterpart replies faster.
- **An Anthropic API key (pay-as-you-go).** Set `ANTHROPIC_API_KEY` and the app calls the Messages API directly. That path adds server-side refusal fallbacks and prompt caching.

Force one or the other with `COACH_LLM=claude-code` or `COACH_LLM=api`. The default model is `claude-opus-5-5`; change it with `COACH_MODEL`.

The server ignores `ANTHROPIC_BASE_URL` and strips `ANTHROPIC_*` variables from the Claude Code subprocess. That way it uses your own login rather than a proxy that another tool set in your shell.

### Speech: Deepgram (recommended)

**`DEEPGRAM_API_KEY`**: Deepgram Nova-2 transcribes **verbatim**, keeping "um"/"uh" (most recognisers silently delete them), and returns word-level timings, so filler, pause, pace and latency measurements are accurate. The same key also gives the counterparts natural Aura-2 voices. New accounts get $200 of free credit. The app uses Nova-2 on purpose: in testing, Nova-3 ignored the `filler_words` option and removed the fillers. Without the key the app falls back to the browser's speech recognition and voices. That still works, but filler counts undercount.

## What's in it

**Your plan: one thing at a time.** Practising everything at once and reading a long report doesn't change habits. The Plan page asks the coach to read every session you've done and build 4–6 *narrow* targets from your own mistakes (e.g. "a / an / the before a single thing", "past stories stay in the past", "point first, point last", "pause at the full stop"), each with a short rule and your own sentences as examples. You record a 90-second **benchmark**, then work on **one target at a time**. Each daily focus session climbs one ladder, all on that target: a quick refresher → **say it right** (read the corrected version of your own sentence out loud) → **fix it yourself** (only the wrong version is shown) → **short answers** (graded on the target alone) → a **drill** and a **5-minute conversation** judged on the target first. A target is mastered when a concrete checklist is met (10 lines said correctly, 6 of the last 8 short answers, 2 drills, 1 conversation, on 2+ different days). When all targets are done you **retest** the same benchmark question and compare scores per target, and listen to both recordings (`shared/plan.ts`, `server/coach/plan.ts`, `/plan`, `/train`).

**Less feedback, more practice.** Reviews lead with one thing: the focus result in a plan session, or "Fix this first" otherwise. Everything else is folded under "Everything else your coach noticed". Every review has **Practise the corrected lines**: you say the coach's corrections out loud, then from memory, instead of only reading them.

**Voice analysis.** While you speak, the browser measures loudness and pitch every 40 ms (auto-gain is off so volume is real); Deepgram's word timings place every pause. Code turns that into: volume, whether your voice fades at the end of sentences, melody (pitch variation in semitones, flat vs. expressive), pause placement (between ideas vs. mid-thought, after "the"/"to" or before a filler), longest stretch without a breath, and clarity. The coach sees these numbers too, and a plan can include a voice target graded straight from the audio (`shared/voice.ts`).

**Win the conversation: game tape and rematches.** Correct sentences don't win meetings; the right point at the right moment does. After every conversation the coach also reviews the *game tape* (in parallel with the normal analysis, so no extra wait). It knows the counterpart's hidden agenda, so it can show what they really needed, whether you won, the turning point, and every one of your turns: what they needed at that moment, what you did, whether you gained or lost ground, the move that was needed (from a fixed playbook of 13: lead with the answer, acknowledge first, ask don't tell, set the agenda, prove it, tell a short story, reframe, speak in their terms, hold your ground, make the ask, close with a next step, pause for effect, own the room) and a better line. It flags **sequencing**: "you said this in turn 3; it belonged in turn 1". It ends with a 3–5 beat *winning path*, plus presence notes. **Play it again with this plan** starts a rematch: same person, same opening line, your game plan on screen. The rematch is judged beat by beat, and every attempt's score is shown side by side (4.6 → 5.6 → …). "Say the better lines first" practises the tape's lines out loud before you replay (`shared/conversation.ts`, `server/coach/gametape.ts`).

**Live coach (practice mode).** Feedback sticks best at the moment of the mistake. Switch on *Coach me live* on a conversation's brief (rematches start with it on): right after each answer, the coach checks it in a few seconds. If it's good, you see a one-line "good move" and the conversation carries on. If something is worth fixing, the conversation pauses and shows two versions side by side: **Correct English** (your exact answer with only the language fixed, plus the specific fixes) and **What wins here** (the line that wins at this moment, and why, from the other person's hidden agenda). You say it out loud, and the other person replies to your better line. Your first try is kept and shown in the review. Coached attempts are marked "coached" in the attempts strip; turn it off for a clean test (`server/coach/live.ts`, `web/src/components/LiveCoach.tsx`).

**Voice gym.** Three drills for the three things that make a voice sound flat or choppy (measured on real recordings): *Land the ending* (a statement's pitch should fall at the end, at least 2 semitones), *Lift the key word* (at least 5 semitones of pitch movement in a phrase), and *One breath per idea* (no stops inside an idea; pause only at the ‖ marks). Your pitch line is drawn live while you speak; "Hear it first" plays a confident model voice and draws its pitch line in grey for comparison. Graded instantly in the browser, no server call (`shared/voice.ts` `prosody()`, `web/src/pages/VoiceGym.tsx`).

**Sentence workshop.** Reading a stronger version doesn't teach you to produce one. The workshop takes one of your answers (from any review, or an old answer it picks for you) and lines it up with a stronger version piece by piece, naming the *move* that makes each piece better, from a fixed set of ten: answer first, one idea per sentence, cut the padding, name it exactly, who did what, signpost, plain words, say why it matters, end with the next step, say it with confidence. For each piece you say it **your way** first (graded on the move, with your own sentence tightened), then say the strong version. Finally you rebuild the whole answer from the outline alone. While a clear-thinking target is active in your plan, workshop reps count toward it (`shared/sentences.ts`, `server/coach/workshop.ts`, `/workshop`).

**Level.** Beginner / intermediate / advanced, chosen in your profile or inferred from your ratings. Beginners get counterparts who speak simply, at most two priorities per review, and foundation targets first.

**Personas**: instead of a long profile form, you pick who you're training to become: *Software engineer / lead*, *Salesperson*, *Negotiator*, *The Closer* (Harvey Specter energy: high-stakes negotiation, never blink), *The Rainmaker* (Wall Street trader energy: cold-calling whales, pitching trades, charm at the bar or on a first date), or *Something else*. The persona sets your role and priority situations, phrases the calibration reps, puts its own conversations first (Practice → "For you", and in the daily workout), and tells the coach what "great" sounds like for that persona when it scores you and writes rewrites (`shared/personas.ts`). Role, industry, goals and accent are optional, under "Fine-tune" in the form.

**Recordings and listen-back**: every spoken answer is saved locally (`data/audio/`, git-ignored) and can be played back in the review transcript, next to "Fix this first", and before/after on retries. The next day, the Today page shows **Listen back**: yesterday's recordings, the moment the coach flagged, and what to listen for. A day later you hear yourself the way other people do. Turn recording off, or delete all recordings, in Settings.

**Today**: a daily workout built from your weaknesses: a warm-up rep, a focus drill aimed at your current weak skill, and a live conversation that demands it. The page also shows your current focus and the coach's notes on you, recurring patterns with trends, skill ratings, and your streak.

**Conversations**: 40 realistic scenarios across 10 categories: meetings, explaining technical ideas, managers & CTOs, disagreements, negotiation, interviews, sales, pitching, casual/networking and high-pressure moments. Each counterpart has a personality and a **hidden agenda** that drives how they react, and they speak out loud. At higher difficulty they probe, push back, cut in when you ramble, and concede nothing without good reasons.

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
          metrics.ts (speech metrics) · voice.ts (vocal analysis) · plan.ts (targets, line checking, mastery)
          sentences.ts (sentence moves) · conversation.ts (game tape, rematch) · personas.ts · types.ts (API types + analysis schemas)
server/   index.ts (routes) · llm.ts (Claude: API or subscription) · claude-code.ts (Agent SDK provider)
          speech.ts (Deepgram STT/TTS) · db.ts (node:sqlite)
          coach/prompts.ts (all prompts) · coach/sessions.ts (session lifecycle, analysis, retries)
          coach/plan.ts (learning plan: build, practise, grade, master) · coach/workshop.ts (sentence workshop) · coach/gametape.ts · coach/live.ts (live coach)
          audio.ts (recordings)
          engine/progression.ts (ratings, weaknesses, levels, focus, workouts) · engine/profile.ts
web/src/  lib/audio.ts (mic + VAD + browser STT) · lib/voice.ts (streamed TTS) · lib/api.ts
          lib/recorder.ts (push-to-talk for practice reps)
          pages/ (Today, Plan, Train, Workshop, Practice, Session, Review, Progress, Phrasebook, History, Settings, Onboarding)
tests/    metrics, progression, plan (line checking, mastery) and voice unit tests
```

Data lives in `data/coach.db` (SQLite), with your recordings in `data/audio/`. Export the database from Settings as JSON (recordings aren't included in the export).

## Costs and speed

A typical day (a three-item workout plus a retry or two) makes about 15–25 Claude calls. On a subscription those count against your plan's usage limits. With an API key you pay per token, and most of the spend is the `high`-effort analysis calls. A full review takes about 30–90 seconds. With Claude Code, counterpart replies start in about 2–3 seconds. To trade quality for speed or usage, set `COACH_MODEL=claude-sonnet-5`.

## Limitations

- **Pronunciation isn't assessed acoustically.** The analyst sees words the recogniser was unsure of, as a weak signal, but there is no phoneme-level scoring.
- **Browser speech recognition strips most fillers**, which is why Deepgram is recommended. With the browser fallback the coach leans on pauses and latency instead.
- Turn-taking is push-to-talk (Space), not full-duplex. Counterparts "interrupt" by reacting to rambling in their next line, not by cutting you off mid-sentence.
