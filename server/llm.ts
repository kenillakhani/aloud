import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { config } from "./config";

export class CoachError extends Error {
  constructor(
    message: string,
    public status = 500,
  ) {
    super(message);
  }
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!config.anthropicKey) throw new CoachError("ANTHROPIC_API_KEY is not set. Add it to .env and restart the server.", 503);
  client ??= new Anthropic({ apiKey: config.anthropicKey, baseURL: config.anthropicBaseUrl });
  return client;
}

export const llmReady = () => Boolean(config.anthropicKey);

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

/** One structured call validated against a Zod schema. */
export async function structured<T extends z.ZodType>(opts: {
  system: System;
  prompt: string;
  schema: T;
  effort: Effort;
  maxTokens?: number;
}): Promise<z.infer<T>> {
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
}): AsyncGenerator<string, string> {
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
