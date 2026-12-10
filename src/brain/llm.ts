import { z } from "zod";
import type { Config } from "../config";
import type { Features, Verdict } from "../types";
import { SYSTEM_PROMPT, userPrompt } from "./prompt";

const verdictSchema = z
  .object({
    action: z.enum(["buy", "pass"]),
    conviction: z.number().min(0).max(1),
    thesis: z.string().min(1).max(600),
    invalidation: z.string().min(1).max(600),
  })
  .strict();

const refusal = (why: string): Verdict => ({ action: "pass", conviction: 0, thesis: why, invalidation: "n/a" });

/** Anything that is not exactly the expected object is a pass. */
export function parseVerdict(text: string): Verdict {
  const json = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    const parsed = verdictSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : refusal("model reply failed validation");
  } catch {
    return refusal("model reply was not JSON");
  }
}

export type Think = (features: Features) => Promise<Verdict>;

export type Message = { role: "system" | "user" | "assistant"; content: string };
export type Complete = (messages: Message[]) => Promise<string>;

/** A client for any OpenAI-compatible chat completions endpoint. Throws on failure. */
export function completions(config: Config, fetcher: typeof fetch = fetch): Complete {
  const { PILLY_LLM_URL: url, PILLY_LLM_MODEL: model, PILLY_LLM_API_KEY: key } = config;
  if (!url || !model) throw new Error("set PILLY_LLM_URL and PILLY_LLM_MODEL");

  return async (messages) => {
    const response = await fetcher(`${url.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model, temperature: 0.2, messages }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`model returned HTTP ${response.status}`);
    const body = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    return body.choices?.[0]?.message?.content ?? "";
  };
}

/** The trading loop's verdict. A failed call is a pass. */
export function llm(config: Config, fetcher: typeof fetch = fetch): Think {
  const complete = completions(config, fetcher);
  return async (features) => {
    try {
      const reply = await complete([
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt(features) },
      ]);
      return parseVerdict(reply);
    } catch (error) {
      return refusal(`model call failed: ${(error as Error).message}`);
    }
  };
}
