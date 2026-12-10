import {
  ComputeBudgetProgram,
  type Connection,
  type PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";

/** A v0 transaction with the compute budget set and `payer` as fee payer. */
export async function compile(connection: Connection, payer: PublicKey, instructions: TransactionInstruction[]) {
  const latest = await connection.getLatestBlockhash("confirmed");
  const message = new TransactionMessage({
    payerKey: payer,
    recentBlockhash: latest.blockhash,
    instructions: [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 300_000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 200_000 }),
      ...instructions,
    ],
  }).compileToV0Message();
  return { transaction: new VersionedTransaction(message), latest };
}
