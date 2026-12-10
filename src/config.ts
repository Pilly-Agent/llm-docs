import { z } from "zod";

const blank = (v: unknown) => (v === "" ? undefined : v);

const schema = z.object({
  PILLY_MODE: z.preprocess(blank, z.enum(["paper", "live"]).default("paper")),
  SOLANA_RPC_URL: z.preprocess(blank, z.string().url().default("https://api.mainnet-beta.solana.com")),
  PILLY_LLM_URL: z.preprocess(blank, z.string().url().optional()),
  PILLY_LLM_MODEL: z.preprocess(blank, z.string().optional()),
  PILLY_LLM_API_KEY: z.preprocess(blank, z.string().optional()),
  PILLY_TRADING_KEY: z.preprocess(blank, z.string().optional()),
  PILLY_COMMIT_KEY: z.preprocess(blank, z.string().optional()),
  PILLY_HOST: z.preprocess(blank, z.string().default("127.0.0.1")),
  PILLY_PORT: z.preprocess(blank, z.coerce.number().int().min(1).max(65535).default(8787)),
  PILLY_TRUST_PROXY: z.preprocess(blank, z.enum(["true", "false"]).default("false")),
  PILLY_JOURNAL: z.preprocess(blank, z.string().default("data/journal.jsonl")),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const config = schema.parse(env);
  if (config.PILLY_MODE === "live" && !(config.PILLY_TRADING_KEY && config.PILLY_COMMIT_KEY)) {
    throw new Error("live mode needs PILLY_TRADING_KEY and PILLY_COMMIT_KEY");
  }
  return config;
}
