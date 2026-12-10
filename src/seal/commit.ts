import { createHash, randomBytes } from "node:crypto";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";

export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

/** Stable key order, so the same decision always hashes to the same string. */
export function canonical(value: unknown): string {
  if (typeof value === "bigint") return JSON.stringify(value.toString());
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
}

export const commitHash = (payload: unknown, nonce: string) =>
  createHash("sha256").update(`pilly-commit-v1|${nonce}|${canonical(payload)}`).digest("hex");

export type Commitment = { hash: string; nonce: string; memoSignature: string | null; memoSlot: number | null };

export type Seal = (payload: unknown) => Promise<Commitment>;

/** Paper mode: hashes the decision and publishes nothing. */
export const localSeal: Seal = async (payload) => {
  const nonce = randomBytes(16).toString("hex");
  return { hash: commitHash(payload, nonce), nonce, memoSignature: null, memoSlot: null };
};

/** Live mode: publishes the hash as a Solana memo and waits for confirmation. */
export function memoSeal(connection: Connection, signer: Keypair): Seal {
  return async (payload) => {
    const local = await localSeal(payload);
    const instruction = new TransactionInstruction({
      programId: MEMO_PROGRAM_ID,
      keys: [{ pubkey: signer.publicKey, isSigner: true, isWritable: false }],
      data: Buffer.from(local.hash, "utf8"),
    });
    const signature = await sendAndConfirmTransaction(connection, new Transaction().add(instruction), [signer], {
      commitment: "confirmed",
    });
    const status = await connection.getSignatureStatus(signature, { searchTransactionHistory: true });
    return { ...local, memoSignature: signature, memoSlot: status.value?.slot ?? null };
  };
}
