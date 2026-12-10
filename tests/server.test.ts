import type { AddressInfo } from "node:net";
import type { Connection } from "@solana/web3.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { answer } from "../src/assist/chat";
import type { Message } from "../src/brain/llm";
import { CoinBook } from "../src/market/book";
import { createApp, txRequest } from "../src/server/app";
import { rateLimit } from "../src/server/limit";

const mint = "So11111111111111111111111111111111111111112";
const app = createApp({ connection: {} as Connection, book: new CoinBook(), complete: null });
let base = "";

beforeAll(async () => {
  await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
});
afterAll(() => void app.close());

const post = (path: string, body: string, type = "application/json") =>
  fetch(base + path, { method: "POST", headers: { "content-type": type }, body });

describe("server", () => {
  it("serves the page with a same origin policy", async () => {
    const response = await fetch(base);
    expect(response.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(await response.text()).toContain("never asks for your private key");
  });

  it("rejects bad requests", async () => {
    expect((await fetch(`${base}/api/coin/nope`)).status).toBe(400);
    expect((await post("/api/chat", "{}", "text/plain")).status).toBe(415);
    expect((await post("/api/tx", "{")).status).toBe(400);
    expect((await post("/api/chat", JSON.stringify({ question: "hi" }))).status).toBe(503);
  });

  it("does not accept keys or unbounded slippage in a trade request", () => {
    const buy = { side: "buy", mint, user: mint, sol: 1 };
    expect(txRequest.parse(buy)).toMatchObject({ slippagePercent: 5 });
    expect(txRequest.safeParse({ ...buy, secretKey: "x" }).success).toBe(false);
    expect(txRequest.safeParse({ ...buy, slippagePercent: 90 }).success).toBe(false);
  });

  it("limits each client", () => {
    let at = 0;
    const allow = rateLimit(2, 1_000, () => at);
    expect([allow("a"), allow("a"), allow("a"), allow("b")]).toEqual([true, true, false, true]);
    at = 1_000;
    expect(allow("a")).toBe(true);
  });
});

describe("chat", () => {
  it("gives the model the report and only the last turns", async () => {
    let sent: Message[] = [];
    const history = Array.from({ length: 10 }, (_, i) => ({ role: "user" as const, content: `${i}` }));
    await answer(async (m) => ((sent = m), "ok"), "question", null, history);
    expect(sent).toHaveLength(9);
    expect(sent[1]!.content).toContain("no coin selected");
    expect(sent.at(-1)).toEqual({ role: "user", content: "question" });
  });
});
