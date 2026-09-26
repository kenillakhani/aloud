// Claude via your Claude subscription, using the official Agent SDK. The SDK
// runs your locally installed, logged-in Claude Code as a subprocess; usage
// counts against your plan's limits. We turn it into a plain model endpoint:
// our own system prompt, no tools, no project settings, no saved sessions.

import { query, startup, type Options, type SDKMessage, type WarmQuery } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { config } from "./config";
import { CoachError } from "./errors";

type Effort = "low" | "medium" | "high" | "xhigh" | "max";

/**
 * Environment for the Claude Code subprocess. Strip anything that would make it
 * use an API key or another tool's proxy instead of your subscription login, or
 * make it think it's nested inside another Claude Code session.
 */
function subprocessEnv(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(ANTHROPIC_|CLAUDECODE$|CLAUDE_CODE_)/.test(k)) continue;
    env[k] = v;
  }
  env.CLAUDE_AGENT_SDK_CLIENT_APP = "articulate/0.1";
  return env;
}

function baseOptions(system: string, effort: Effort, extra: Partial<Options> = {}): Options {
  return {
    systemPrompt: system,
    tools: [],
    settingSources: [],
    persistSession: false,
    model: config.model,
    effort,
    thinking: { type: "adaptive" },
    env: subprocessEnv(),
    ...extra,
  };
}

function failure(m: Extract<SDKMessage, { type: "result" }>): CoachError {
  const text = "result" in m && typeof m.result === "string" ? m.result : "";
  const status = ("api_error_status" in m ? m.api_error_status : null) ?? null;
  if (status === 429 || /rate.?limit|usage limit/i.test(text)) return new CoachError("You've hit your Claude plan's usage limit. Wait for it to reset, then try again.", 429);
  if (status === 401 || /log ?in|authenticat|invalid api key|oauth/i.test(text))
    return new CoachError("Claude Code isn't logged in. Run `claude` in a terminal, sign in with your Claude account, then try again.", 401);
  if (m.subtype === "error_max_structured_output_retries") return new CoachError("The coach couldn't produce a valid response. Please try again.", 502);
  return new CoachError(`Claude Code error${status ? ` (${status})` : ""}: ${text.slice(0, 300) || m.subtype}`, 502);
}

async function run(prompt: string, options: Options, onText?: (t: string) => void, warm?: WarmQuery) {
  const q = warm ? warm.query(prompt) : query({ prompt, options });
  let result: Extract<SDKMessage, { type: "result" }> | null = null;
  try {
    for await (const m of q) {
      if (onText && m.type === "stream_event" && m.event.type === "content_block_delta" && m.event.delta.type === "text_delta") onText(m.event.delta.text);
      if (m.type === "result") result = m;
    }
  } catch (err) {
    if (err instanceof CoachError) throw err;
    const msg = (err as Error).message ?? String(err);
    if (/ENOENT|spawn/i.test(msg)) throw new CoachError("Couldn't start Claude Code. Make sure it is installed (`claude --version`).", 503);
    throw new CoachError(`Claude Code failed: ${msg.slice(0, 300)}`, 502);
  }
  if (!result) throw new CoachError("Claude Code ended without a response.", 502);
  if (result.subtype !== "success" || result.is_error) throw failure(result);
  return result;
}

export async function ccStructured<T extends z.ZodType>(opts: { system: string; prompt: string; schema: T; effort: Effort }): Promise<z.infer<T>> {
  const schema = z.toJSONSchema(opts.schema, { target: "draft-07" }) as Record<string, unknown>;
  // Structured output takes an extra internal turn, so allow a few.
  const result = await run(opts.prompt, baseOptions(opts.system, opts.effort, { maxTurns: 4, outputFormat: { type: "json_schema", schema } }));
  let raw: unknown = "structured_output" in result ? result.structured_output : undefined;
  if (raw === undefined && result.subtype === "success") {
    try {
      raw = JSON.parse(result.result);
    } catch {
      /* handled below */
    }
  }
  const parsed = opts.schema.safeParse(raw);
  if (!parsed.success) throw new CoachError("The coach returned an unreadable response. Please try again.", 502);
  return parsed.data;
}

export async function ccText(opts: { system: string; prompt: string; effort: Effort }): Promise<string> {
  const result = await run(opts.prompt, baseOptions(opts.system, opts.effort, { maxTurns: 1 }));
  return result.subtype === "success" ? result.result.trim() : "";
}

// ── Streaming with a warm spare ────────────────────────────────────────────
// Each call starts a Claude Code process. For live role-play we start the
// next one in the background (while the user is speaking), keyed by session
// and system prompt, so the reply doesn't pay the startup cost.

const warmPool = new Map<string, { key: string; warm: Promise<WarmQuery | null>; at: number }>();
const WARM_TTL_MS = 5 * 60_000;

function streamOptions(system: string, effort: Effort): Options {
  return baseOptions(system, effort, { maxTurns: 1, includePartialMessages: true });
}

export function ccPrewarm(slot: string, system: string, effort: Effort) {
  const existing = warmPool.get(slot);
  if (existing && existing.key === system && Date.now() - existing.at < WARM_TTL_MS) return;
  if (existing) void existing.warm.then((w) => w?.close());
  const warm = startup({ options: streamOptions(system, effort), initializeTimeoutMs: 30_000 }).catch((e) => {
    console.warn("[claude-code] prewarm failed:", (e as Error).message);
    return null;
  });
  warmPool.set(slot, { key: system, warm, at: Date.now() });
}

async function takeWarm(slot: string | undefined, system: string): Promise<WarmQuery | undefined> {
  if (!slot) return undefined;
  const entry = warmPool.get(slot);
  warmPool.delete(slot);
  if (!entry) return undefined;
  const w = await entry.warm;
  if (!w) return undefined;
  if (entry.key !== system || Date.now() - entry.at > WARM_TTL_MS) {
    w.close();
    return undefined;
  }
  return w;
}

/** Turn a message history into one prompt: Claude Code sessions here are single-shot. */
function historyPrompt(messages: { role: "user" | "assistant"; content: string }[]): string {
  const lines = messages.map((m) => `${m.role === "assistant" ? "YOU" : "THEM"}: ${m.content}`);
  return `Here is the conversation so far. "YOU" is your character; "THEM" is the other person.

${lines.join("\n\n")}

Now say your character's next line. Output only the words you say out loud.`;
}

export async function* ccStreamReply(opts: {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  effort: Effort;
  warmSlot?: string;
}): AsyncGenerator<string, string> {
  const warm = await takeWarm(opts.warmSlot, opts.system);
  const queue: string[] = [];
  let wake: (() => void) | null = null;
  let done = false;
  let error: unknown = null;
  let full = "";
  const push = (t: string) => {
    queue.push(t);
    wake?.();
  };
  const task = run(historyPrompt(opts.messages), streamOptions(opts.system, opts.effort), push, warm)
    .catch((e) => (error = e))
    .finally(() => {
      done = true;
      wake?.();
    });
  // Warm the next turn's process while this reply plays and the user answers.
  if (opts.warmSlot) ccPrewarm(opts.warmSlot, opts.system, opts.effort);
  for (;;) {
    if (queue.length) {
      const t = queue.shift()!;
      full += t;
      yield t;
      continue;
    }
    if (done) break;
    await new Promise<void>((r) => (wake = r));
    wake = null;
  }
  await task;
  if (error) throw error;
  return full;
}

export function ccRelease(slot: string) {
  const entry = warmPool.get(slot);
  warmPool.delete(slot);
  void entry?.warm.then((w) => w?.close());
}
