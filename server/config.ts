import path from "node:path";

const env = process.env;

export const config = {
  port: Number(env.PORT ?? 8787),
  dataDir: path.resolve(env.COACH_DATA_DIR ?? "data"),
  anthropicKey: env.ANTHROPIC_API_KEY ?? "",
  // Deliberately NOT read from ANTHROPIC_BASE_URL: tools like Claude Code set that
  // variable for their own proxy, and we don't want the app to inherit it.
  anthropicBaseUrl: env.COACH_ANTHROPIC_BASE_URL || "https://api.anthropic.com",
  model: env.COACH_MODEL || "claude-opus-5",
  fallbacks: (env.COACH_FALLBACKS ?? "on").toLowerCase() !== "off",
  deepgramKey: env.DEEPGRAM_API_KEY ?? "",
  isProd: env.NODE_ENV === "production",
};

export const sttProvider = (): "deepgram" | "browser" => (config.deepgramKey ? "deepgram" : "browser");
