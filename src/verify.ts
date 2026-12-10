import type { Connection } from "@solana/web3.js";
import type { Entry } from "./journal/journal";
import { commitHash } from "./seal/commit";

export type Check = { hash: string; ok: boolean; detail: string };

/** Reads the memo text and slot of a confirmed transaction. */
export type FetchMemo = (signature: string) => Promise<{ logs: string[]; slot: number } | null>;

export const rpcMemo =
  (connection: Connection): FetchMemo =>
  async (signature) => {
    const tx = await connection.getTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    return tx?.meta ? { logs: tx.meta.logMessages ?? [], slot: tx.slot } : null;
  };

/**
 * For every decision: the plaintext hashes to the commitment, the memo on chain
 * carries that hash, and the memo landed in an earlier slot than the fill.
 */
export async function verifyJournal(entries: Entry[], fetchMemo: FetchMemo): Promise<Check[]> {
  const checks: Check[] = [];
  for (const entry of entries) {
    if (entry.type !== "decision") continue;
    const fail = (detail: string) => checks.push({ hash: entry.hash, ok: false, detail });

    if (commitHash(entry.payload, entry.nonce) !== entry.hash) {
      fail("plaintext does not match the hash");
      continue;
    }
    if (!entry.memoSignature) {
      fail("unpublished, nothing to check on chain");
      continue;
    }
    const memo = await fetchMemo(entry.memoSignature);
    if (!memo) {
      fail("memo transaction not found");
      continue;
    }
    if (!memo.logs.some((line) => line.includes(entry.hash))) {
      fail("memo does not carry the hash");
      continue;
    }
    const fill = entries.find((e) => e.type === "fill" && e.hash === entry.hash);
    if (fill?.type === "fill" && fill.slot !== null && fill.slot <= memo.slot) {
      fail(`fill slot ${fill.slot} is not after memo slot ${memo.slot}`);
      continue;
    }
    checks.push({ hash: entry.hash, ok: true, detail: `memo slot ${memo.slot}` });
  }
  return checks;
}
