# How Articulate gets answers from Claude Code

**In one line:** the server uses Anthropic's official **Claude Agent SDK**, which starts your installed, logged-in **Claude Code** as a child process. Each call sends it one prompt, reads its reply, and closes it. No API key is needed; usage counts against your Claude plan.

## Architecture

```
Browser (React)                 Node server (Hono)                         Your Mac
───────────────                 ──────────────────                         ────────
Session page ──HTTP──▶ coach/sessions.ts   builds prompts
                          │
                          ▼
                       llm.ts              picks provider: COACH_LLM, or
                          │                API key set? → Messages API : Claude Code
                          ▼
                       claude-code.ts ──query()──▶ @anthropic-ai/claude-agent-sdk
                                                        │ spawns
                                                        ▼
                                                   `claude` subprocess ──▶ Claude (your subscription)
                                                        │
                       ◀──── stream of JSON messages ───┘
                          │
Session page ◀──SSE / JSON── routes in index.ts
```

## When it's triggered

| Call | Triggered by | Function | Effort | Returns |
|---|---|---|---|---|
| Counterpart's next line | `POST /api/sessions/:id/reply` (after each answer you give) | `ccStreamReply` | low | text, streamed |
| Session feedback | `POST /api/sessions/:id/complete` | `ccStructured` + `AnalysisSchema` | high | JSON |
| Retry verdict | `/complete` on a retry session | `ccStructured` + `RetryEvaluationSchema` | medium | JSON |
| New drill / scenario | `POST /api/sessions` | `ccStructured` | low / medium | JSON |
| Coach's notes on you | runs in the background after feedback | `ccText` | medium | text |

## What we send

Every call is `query({ prompt, options })` with these options (`baseOptions` in `server/claude-code.ts`):

```ts
{
  systemPrompt: "<our prompt>",   // replaces Claude Code's own system prompt entirely
  tools: [],                       // no Bash, no file access: a plain model
  settingSources: [],              // don't load CLAUDE.md or project settings
  persistSession: false,           // don't save anything to ~/.claude
  model: "claude-opus-5",          // COACH_MODEL
  effort: "low" | "medium" | "high",
  thinking: { type: "adaptive" },
  env: process.env minus ANTHROPIC_* / CLAUDECODE / CLAUDE_CODE_*,  // forces your subscription login
  // per call type:
  maxTurns: 1,                     // text and streaming calls
  includePartialMessages: true,    // streaming: word-by-word deltas
  maxTurns: 4, outputFormat: { type: "json_schema", schema },  // JSON calls
}
```

## How the prompt goes in

- **System prompt:** the role or job, from `server/coach/prompts.ts`: counterpart persona and difficulty, analyst rubric, retry judge, generator, memory writer.
- **Prompt:** the actual task. For feedback it is your profile, recurring weaknesses, the scenario, and the transcript with computed metrics.
- **Conversations:** each Claude Code call is single-shot, so the history is flattened into one prompt (`historyPrompt`):

  ```
  Here is the conversation so far. "YOU" is your character; "THEM" is the other person.

  YOU: You wanted to talk about the database setup. I've got fifteen minutes — what's on your mind?

  THEM: So I wanted to talk about moving our database to a managed service…

  Now say your character's next line. Output only the words you say out loud.
  ```

## What comes back

The SDK yields a stream of messages. We use only three kinds:

| Message | Contains | What we do |
|---|---|---|
| `system` / `init` | model, tools, `apiKeySource: "none"` (= your subscription) | ignore |
| `stream_event` → `content_block_delta` / `text_delta` | a few words of the reply | forward to the browser (SSE) → spoken sentence by sentence |
| `result` | `subtype` (`success` or error), `result` (final text), `structured_output` (the JSON), `api_error_status` | final answer or error |

**JSON calls** run two internal turns: Claude answers by calling a hidden `StructuredOutput` tool. Its arguments arrive as `result.structured_output`, which we validate with the Zod schema before saving. If that field is missing, we try `JSON.parse(result.result)`. Invalid JSON is an error, never saved.

**Streaming replies:** the server removes the `[[END]]` marker (the counterpart's "conversation over" signal) before anything reaches the browser.

## Speed: the warm spare

Starting a `claude` process costs about 1–1.5s. When you start speaking, the browser calls `POST /api/sessions/:id/prewarm`, which runs `startup()` in advance with the same options. When the reply is needed, that ready process is used (`takeWarm`), and another is started for the next turn. Measured: first reply ~3.1s to first word (cold), later replies ~1.7s. Spares expire after 5 minutes and are closed when the session ends.

Other timings: feedback 45–85s, retry verdict ~18s.

## Errors you might see

| Cause | Message |
|---|---|
| Plan limit hit (429 or "usage limit") | "You've hit your Claude plan's usage limit…" |
| Not logged in (401 / login text) | "Claude Code isn't logged in. Run `claude`…" |
| `claude` can't start | "Couldn't start Claude Code…" |
| Bad JSON after retries | "The coach couldn't produce a valid response…" |

## Switching provider

- Default: no `ANTHROPIC_API_KEY` means Claude Code.
- Set `ANTHROPIC_API_KEY` to call the Messages API directly instead (adds refusal fallbacks and prompt caching).
- Force either with `COACH_LLM=claude-code` or `COACH_LLM=api`.

## Try it by hand

The same thing from a terminal:

```bash
claude -p "Reply in one sentence as a skeptical CTO: 'We should move to managed Postgres.'" \
  --system-prompt "You are role-playing. Output only spoken words." \
  --tools "" --model claude-opus-5 --output-format json
```

**Allowed:** using your own subscription through the Agent SDK or `claude -p` ([Anthropic support](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)).
**Not allowed:** copying Claude Code's login token to call the API directly.
