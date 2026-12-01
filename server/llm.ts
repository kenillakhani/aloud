import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { config } from "./config";
import { CoachError } from "./errors";
import { ccPrewarm, ccRelease, ccStreamReply, ccStructured, ccText } from "./claude-code";

export { CoachError };

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!config.anthropicKey) throw new CoachError("ANTHROPIC_API_KEY is not set. Add it to .env and restart the server.", 503);
  client ??= new Anthropic({ apiKey: config.anthropicKey, baseURL: config.anthropicBaseUrl });
  return client;
}

// "claude-code" is always considered ready: whether you're logged in is only
// known when the first call runs, and that error says exactly what to do.
export const llmReady = () => config.llmProvider === "claude-code" || Boolean(config.anthropicKey);
const viaClaudeCode = () => config.llmProvider === "claude-code";
const systemText = (s: System) => (typeof s === "string" ? s : s.map((b) => b.text).join("\n\n"));

type Effort = "low" | "medium" | "high" | "xhigh" | "max";
type System = string | Anthropic.Beta.BetaTextBlockParam[];

// Server-side refusal fallbacks: if the primary model declines, the API re-runs the
// request on Anthropic's recommended fallback model instead of returning a refusal.
const fallbackParams = () =>
  config.fallbacks ? { betas: ["server-side-fallback-2026-07-01"] as Anthropic.Beta.AnthropicBeta[], fallbacks: "default" as const } : {};

function translateError(err: unknown): never {
  if (err instanceof CoachError) throw err;
  if (err instanceof Anthropic.AuthenticationError) throw new CoachError("Anthropic rejected the API key. Check ANTHROPIC_API_KEY.", 401);
  if (err instanceof Anthropic.RateLimitError) throw new CoachError("Rate limited by the Anthropic API — wait a moment and try again.", 429);
  if (err instanceof Anthropic.BadRequestError) throw new CoachError(`Claude request was rejected: ${err.message}`, 400);
  if (err instanceof Anthropic.APIError) throw new CoachError(`Claude API error (${err.status ?? "network"}): ${err.message}`, 502);
  throw err;
}

/** Models sometimes leave JSON escapes in prose (a literal \" in the coach's text). Strip them from every string. */
function tidy<T>(v: T): T {
  if (typeof v === "string") return v.replace(/\\"/g, '"').replace(/\\n/g, " ") as T;
  if (Array.isArray(v)) return v.map(tidy) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) as T;
  return v;
}

/** One structured call validated against a Zod schema. */
export async function structured<T extends z.ZodType>(opts: {
  system: System;
  prompt: string;
  schema: T;
  effort: Effort;
  maxTokens?: number;
}): Promise<z.infer<T>> {
  return tidy(await structuredRaw(opts));
}

async function structuredRaw<T extends z.ZodType>(opts: {
  system: System;
  prompt: string;
  schema: T;
  effort: Effort;
  maxTokens?: number;
}): Promise<z.infer<T>> {
  if (viaClaudeCode()) return ccStructured({ system: systemText(opts.system), prompt: opts.prompt, schema: opts.schema, effort: opts.effort });
  try {
    const res = await getClient().beta.messages.parse({
      model: config.model,
      max_tokens: opts.maxTokens ?? 16000,
      thinking: { type: "adaptive" },
      output_config: { effort: opts.effort, format: betaZodOutputFormat(opts.schema) },
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
      ...fallbackParams(),
    });
    if (res.stop_reason === "refusal") throw new CoachError("The model declined this request.", 422);
    if (res.stop_reason === "max_tokens") throw new CoachError("The coach's response was cut off. Please try again.", 502);
    if (!res.parsed_output) throw new CoachError("The coach returned an unreadable response. Please try again.", 502);
    return res.parsed_output as z.infer<T>;
  } catch (err) {
    translateError(err);
  }
}

/** Plain text completion (used for coach memory notes). */
export async function text(opts: { system: System; prompt: string; effort: Effort; maxTokens?: number }): Promise<string> {
  if (viaClaudeCode()) return ccText({ system: systemText(opts.system), prompt: opts.prompt, effort: opts.effort });
  try {
    const res = await getClient().beta.messages.create({
      model: config.model,
      max_tokens: opts.maxTokens ?? 8000,
      thinking: { type: "adaptive" },
      output_config: { effort: opts.effort },
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
      ...fallbackParams(),
    });
    if (res.stop_reason === "refusal") throw new CoachError("The model declined this request.", 422);
    return res.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
  } catch (err) {
    translateError(err);
  }
}

/**
 * Streamed conversational reply, used for the role-play counterpart where
 * time-to-first-word matters. Yields text deltas; resolves to the full text.
 */
export async function* streamReply(opts: {
  system: System;
  messages: Anthropic.Beta.BetaMessageParam[];
  effort: Effort;
  maxTokens?: number;
  /** Claude Code only: reuse/pre-start a process for this conversation. */
  warmSlot?: string;
}): AsyncGenerator<string, string> {
  if (viaClaudeCode()) {
    const messages = opts.messages
      .filter((m): m is typeof m & { role: "user" | "assistant" } => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: typeof m.content === "string" ? m.content : "" }));
    return yield* ccStreamReply({ system: systemText(opts.system), messages, effort: opts.effort, warmSlot: opts.warmSlot });
  }
  let full = "";
  try {
    const stream = getClient().beta.messages.stream({
      model: config.model,
      max_tokens: opts.maxTokens ?? 4000,
      thinking: { type: "adaptive" },
      output_config: { effort: opts.effort },
      // The system prompt is stable for the whole session: cache it.
      cache_control: { type: "ephemeral" },
      system: opts.system,
      messages: opts.messages,
      ...fallbackParams(),
    });
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        full += event.delta.text;
        yield event.delta.text;
      }
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") throw new CoachError("The model declined to continue this role-play.", 422);
  } catch (err) {
    translateError(err);
  }
  return full;
}

/** Start the next role-play reply's process early (Claude Code only; no-op for the API). */
export function prewarmReply(slot: string, system: System, effort: Effort) {
  if (viaClaudeCode()) ccPrewarm(slot, systemText(system), effort);
}
export function releaseReply(slot: string) {
  if (viaClaudeCode()) ccRelease(slot);
}
