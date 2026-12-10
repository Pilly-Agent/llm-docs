import { existsSync } from "node:fs";
import { PublicKey, Connection, Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { completions, llm } from "./brain/llm";
import { subscribePump } from "./chain/feed";
import { pumpSdk } from "./chain/sdk";
import { createApp } from "./server/app";
import { loadConfig } from "./config";
import { LiveExecutor } from "./execute/live";
import { PaperExecutor } from "./execute/paper";
import { evaluateRules, passes } from "./gate/rules";
import { Journal } from "./journal/journal";
import { CoinBook, applyTrade, features } from "./market/book";
import { Pipeline } from "./pipeline";
import { localSeal, memoSeal } from "./seal/commit";
import type { Coin, Position } from "./types";
import { rpcMemo, verifyJournal } from "./verify";

const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);
const now = () => Math.floor(Date.now() / 1000);
const keypair = (secret: string) => Keypair.fromSecretKey(bs58.decode(secret));

async function main(command: string) {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const config = loadConfig();
  const connection = new Connection(config.SOLANA_RPC_URL, "confirmed");
  const journal = new Journal(config.PILLY_JOURNAL);

  if (command === "verify") {
    const checks = await verifyJournal(journal.read(), rpcMemo(connection));
    for (const c of checks) console.log(`${c.ok ? "ok  " : "FAIL"} ${c.hash.slice(0, 16)} ${c.detail}`);
    console.log(`${checks.filter((c) => c.ok).length}/${checks.length} verified`);
    process.exitCode = checks.every((c) => c.ok) ? 0 : 1;
    return;
  }

  const book = new CoinBook();

  if (command === "watch") {
    const reported = new Set<string>();
    subscribePump(connection, (event) => {
      const coin = book.apply(event);
      if (!coin || reported.has(coin.mint)) return;
      const f = features(coin, now());
      if (!passes(evaluateRules(f))) return;
      reported.add(coin.mint);
      log(`${coin.symbol} ${coin.mint} holders=${f.uniqueHolders} curve=${(f.curveProgress * 100).toFixed(1)}%`);
    });
    setInterval(() => book.prune(now()), 60_000);
    log("watching the pump program");
    return;
  }

  if (command === "serve") {
    subscribePump(connection, (event) => void book.apply(event));
    setInterval(() => book.prune(now()), 60_000);
    const complete = config.PILLY_LLM_URL && config.PILLY_LLM_MODEL ? completions(config) : null;
    createApp({ connection, book, complete, trustProxy: config.PILLY_TRUST_PROXY === "true" }).listen(
      config.PILLY_PORT,
      config.PILLY_HOST,
      () => log(`assistant on http://${config.PILLY_HOST}:${config.PILLY_PORT}${complete ? "" : " (no model: chat is off)"}`),
    );
    return;
  }

  if (command !== "run") throw new Error("usage: cli.ts run | watch | serve | verify");

  const live = config.PILLY_MODE === "live";
  if (!live && journal.read().some((e) => e.type === "fill" && e.signature)) {
    throw new Error("this journal holds live fills; point PILLY_JOURNAL elsewhere for paper mode");
  }
  if (live && journal.read().some((e) => e.type === "fill" && !e.signature)) {
    throw new Error("this journal holds paper fills; point PILLY_JOURNAL elsewhere for live mode");
  }

  const pipeline = new Pipeline({
    think: llm(config),
    seal: live ? memoSeal(connection, keypair(config.PILLY_COMMIT_KEY!)) : localSeal,
    executor: live ? new LiveExecutor(connection, keypair(config.PILLY_TRADING_KEY!)) : new PaperExecutor(),
    journal,
    log,
  });

  // open positions outlive the book, so they keep their own coin state
  const held = new Map<string, Coin>();
  const lookup = (position: Position) => held.get(position.mint) ?? null;

  subscribePump(connection, (event) => {
    const coin = book.apply(event);
    const mint = event.kind === "complete" ? event.mint : event.data.mint.toBase58();
    const open = held.get(mint);
    // the book may have pruned or never seen a held coin
    if (open && open !== coin && event.kind === "trade") applyTrade(open, event.data);
    if (open && event.kind === "complete") open.complete = true;
    if (!coin) return;
    void pipeline.consider(coin).then(() => {
      if (journal.positions().some((p) => p.mint === coin.mint)) held.set(coin.mint, coin);
    });
  });

  // after a restart, rebuild coin state for positions left open
  for (const position of journal.positions()) {
    const curve = await new pumpSdk.OnlinePumpSdk(connection).fetchBondingCurve(new PublicKey(position.mint));
    held.set(position.mint, {
      mint: position.mint,
      symbol: position.symbol,
      name: position.symbol,
      creator: curve.creator.toBase58(),
      createdAt: position.openedAt,
      quoteMint: "So11111111111111111111111111111111111111112",
      mayhemMode: curve.isMayhemMode,
      complete: curve.complete,
      virtualQuoteReserves: BigInt(curve.virtualQuoteReserves.toString()),
      virtualTokenReserves: BigInt(curve.virtualTokenReserves.toString()),
      realTokenReserves: BigInt(curve.realTokenReserves.toString()),
      initialRealTokenReserves: BigInt(curve.realTokenReserves.toString()),
      buys: 0,
      sells: 0,
      buyLamports: 0n,
      sellLamports: 0n,
      creatorSold: false,
      holdings: new Map(),
    });
  }

  setInterval(() => void pipeline.manage(lookup), 3_000);
  setInterval(() => book.prune(now()), 60_000);
  log(`running in ${config.PILLY_MODE} mode`);
}

main(process.argv[2] ?? "").catch((error) => {
  console.error((error as Error).message);
  process.exit(1);
});
