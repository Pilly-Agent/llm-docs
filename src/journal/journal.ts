import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Position } from "../types";

export type Entry =
  | { type: "decision"; at: number; payload: unknown; hash: string; nonce: string; memoSignature: string | null; memoSlot: number | null }
  | { type: "fill"; at: number; hash: string; side: "buy" | "sell"; mint: string; symbol: string; lamports: string; tokens: string; signature: string | null; slot: number | null }
  | { type: "error"; at: number; hash: string; mint: string; message: string; signature: string | null };

/** Append-only JSON lines. Positions and spend are derived, never stored. */
export class Journal {
  constructor(private readonly path: string) {}

  read(): Entry[] {
    if (!existsSync(this.path)) return [];
    return readFileSync(this.path, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Entry);
  }

  append(entry: Entry) {
    mkdirSync(dirname(this.path), { recursive: true });
    appendFileSync(this.path, `${JSON.stringify(entry)}\n`);
  }

  positions(): Position[] {
    const open = new Map<string, Position>();
    for (const e of this.read()) {
      if (e.type !== "fill") continue;
      if (e.side === "sell") {
        open.delete(e.mint);
        continue;
      }
      open.set(e.mint, {
        mint: e.mint,
        symbol: e.symbol,
        tokens: BigInt(e.tokens),
        costLamports: BigInt(e.lamports),
        openedAt: e.at,
        peakLamports: BigInt(e.lamports),
      });
    }
    return [...open.values()];
  }

  /** coins that were already bought, or whose last order is unresolved */
  touched(): Set<string> {
    const mints = new Set<string>();
    for (const e of this.read()) {
      if (e.type === "fill" || (e.type === "error" && e.signature)) mints.add(e.mint);
    }
    return mints;
  }

  spentSince(since: number): bigint {
    return this.read().reduce(
      (sum, e) => (e.type === "fill" && e.side === "buy" && e.at >= since ? sum + BigInt(e.lamports) : sum),
      0n,
    );
  }
}
