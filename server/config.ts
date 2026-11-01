import path from "node:path";

const env = process.env;

// "api": Anthropic API key. "claude-code": your Claude subscription via the
// official Agent SDK (runs your locally logged-in Claude Code). Auto-selects
// the API when a key is present, otherwise Claude Code.
const llmProvider: "api" | "claude-code" =
  env.COACH_LLM === "api" || env.COACH_LLM === "claude-code" ? env.COACH_LLM : env.ANTHROPIC_API_KEY ? "api" : "claude-code";

export const config = {
  port: Number(env.PORT ?? 8787),
  llmProvider,
  dataDir: path.resolve(env.COACH_DATA_DIR ?? "data"),
  anthropicKey: env.ANTHROPIC_API_KEY ?? "",
  // Deliberately NOT read from ANTHROPIC_BASE_URL: tools like Claude Code set that
  // variable for their own proxy, and we don't want the app to inherit it.
  anthropicBaseUrl: env.COACH_ANTHROPIC_BASE_URL || "https://api.anthropic.com",
  model: env.COACH_MODEL || "claude-opus-5-5",
  fallbacks: (env.COACH_FALLBACKS ?? "on").toLowerCase() !== "off",
  deepgramKey: env.DEEPGRAM_API_KEY ?? "",
  isProd: env.NODE_ENV === "production",
};

export const sttProvider = (): "deepgram" | "browser" => (config.deepgramKey ? "deepgram" : "browser");
