import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Think } from "../src/brain/llm";
import { PaperExecutor } from "../src/execute/paper";
import { Journal } from "../src/journal/journal";
import { Pipeline } from "../src/pipeline";
import { commitHash, localSeal } from "../src/seal/commit";
import { verifyJournal } from "../src/verify";
import { healthyCoin } from "./helpers";

const think: Think = async () => ({ action: "buy", conviction: 1, thesis: "t", invalidation: "i" });
const journal = () => new Journal(join(mkdtempSync(join(tmpdir(), "pilly-")), "journal.jsonl"));

describe("pipeline", () => {
  it("seals, buys, then sells on an exit rule", async () => {
    const book = journal();
    const coin = healthyCoin();
    const pipeline = new Pipeline({ think, seal: localSeal, executor: new PaperExecutor(), journal: book, now: () => 1_300 });

    await pipeline.consider(coin);
    expect(book.positions()).toHaveLength(1);

    coin.creatorSold = true;
    await pipeline.manage(() => coin);
    expect(book.positions()).toHaveLength(0);
    expect(book.read().map((e) => e.type)).toEqual(["decision", "fill", "decision", "fill"]);
  });

  it("does not buy when the seal fails", async () => {
    const book = journal();
    const pipeline = new Pipeline({
      think,
      seal: async () => Promise.reject(new Error("rpc down")),
      executor: new PaperExecutor(),
      journal: book,
      now: () => 1_300,
    });
    await pipeline.consider(healthyCoin());
    expect(book.read()).toEqual([]);
  });

  it("records a refusal", async () => {
    const book = journal();
    const pass: Think = async () => ({ action: "pass", conviction: 0, thesis: "no", invalidation: "n/a" });
    const pipeline = new Pipeline({ think: pass, seal: localSeal, executor: new PaperExecutor(), journal: book, now: () => 1_300 });
    await pipeline.consider(healthyCoin());
    expect(book.read().map((e) => e.type)).toEqual(["decision"]);
  });
});

describe("verify", () => {
  const payload = { side: "buy" };
  const hash = commitHash(payload, "n");
  const decision = { type: "decision" as const, at: 1, payload, hash, nonce: "n", memoSignature: "sig", memoSlot: 10 };
  const fill = { type: "fill" as const, at: 2, hash, side: "buy" as const, mint: "m", symbol: "M", lamports: "1", tokens: "1", signature: "f", slot: 11 };
  const memo = async () => ({ logs: [`Program log: Memo (len 64): "${hash}"`], slot: 10 });

  it("accepts a memo that precedes the fill", async () => {
    expect((await verifyJournal([decision, fill], memo))[0]!.ok).toBe(true);
  });

  it("rejects an edited plaintext or a fill that came first", async () => {
    expect((await verifyJournal([{ ...decision, payload: { side: "sell" } }], memo))[0]!.ok).toBe(false);
    expect((await verifyJournal([decision, { ...fill, slot: 10 }], memo))[0]!.ok).toBe(false);
  });
});
