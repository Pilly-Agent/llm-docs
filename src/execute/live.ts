import type { OnlinePumpSdk as OnlinePump } from "@pump-fun/pump-sdk";
import { Connection, Keypair, PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { pumpSdk } from "../chain/sdk";
import { RISK } from "../risk/budget";
import { buildBuy, buildSell } from "../trade/build";
import { compile } from "../trade/unsigned";
import type { Coin, Fill, Position, Side } from "../types";
import type { Executor } from "./types";

/** A transaction that was sent but could not be confirmed either way. */
export class UnconfirmedError extends Error {
  constructor(readonly signature: string) {
    super(`unconfirmed transaction ${signature}`);
  }
}

/**
 * Trades with the official pump SDKs: `buy_v2` / `sell_v2` on the bonding
 * curve, PumpSwap once the coin has graduated.
 */
export class LiveExecutor implements Executor {
  private readonly pump: OnlinePump;

  constructor(
    private readonly connection: Connection,
    private readonly signer: Keypair,
  ) {
    this.pump = new pumpSdk.OnlinePumpSdk(connection);
  }

  async balance() {
    const lamports = BigInt(await this.connection.getBalance(this.signer.publicKey));
    return lamports > RISK.feeReserveLamports ? lamports - RISK.feeReserveLamports : 0n;
  }

  async buy(coin: Coin, lamports: bigint): Promise<Fill> {
    const mint = new PublicKey(coin.mint);
    const order = await buildBuy(this.connection, this.signer.publicKey, mint, lamports, RISK.maxSlippagePercent);
    return this.send("buy", coin.mint, order.instructions);
  }

  async sell(position: Position): Promise<Fill> {
    const mint = new PublicKey(position.mint);
    const order = await buildSell(this.connection, this.signer.publicKey, mint, position.tokens, RISK.maxSlippagePercent);
    return this.send("sell", position.mint, order.instructions);
  }

  async refresh(coin: Coin) {
    const curve = await this.pump.fetchBondingCurve(new PublicKey(coin.mint));
    coin.complete = curve.complete;
    if (curve.complete) return;
    coin.virtualQuoteReserves = BigInt(curve.virtualQuoteReserves.toString());
    coin.virtualTokenReserves = BigInt(curve.virtualTokenReserves.toString());
  }

  /** Simulates, sends once, confirms, then reads the real amounts off chain. */
  private async send(side: Side, mint: string, instructions: TransactionInstruction[]): Promise<Fill> {
    const { transaction, latest } = await compile(this.connection, this.signer.publicKey, instructions);
    transaction.sign([this.signer]);

    const simulation = await this.connection.simulateTransaction(transaction);
    if (simulation.value.err) throw new Error(`simulation failed: ${JSON.stringify(simulation.value.err)}`);

    const signature = await this.connection.sendTransaction(transaction, { maxRetries: 3 });
    let failure: unknown;
    try {
      const result = await this.connection.confirmTransaction({ signature, ...latest }, "confirmed");
      failure = result.value.err;
    } catch {
      throw new UnconfirmedError(signature);
    }
    if (failure) throw new Error(`transaction failed: ${JSON.stringify(failure)}`);
    return this.fill(side, mint, signature);
  }

  private async fill(side: Side, mint: string, signature: string): Promise<Fill> {
    // a confirmed transaction can take a moment to become readable
    let tx = null;
    for (let attempt = 0; attempt < 5 && !tx; attempt++) {
      if (attempt) await new Promise((resolve) => setTimeout(resolve, 1_000));
      tx = await this.connection
        .getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 })
        .catch(() => null);
    }
    if (!tx?.meta) throw new UnconfirmedError(signature);

    const owner = this.signer.publicKey.toBase58();
    const held = (list: typeof tx.meta.preTokenBalances) =>
      BigInt(list?.find((b) => b.owner === owner && b.mint === mint)?.uiTokenAmount.amount ?? "0");
    // the signer is the fee payer, so index 0; the delta includes fees and rent
    const sol = BigInt(tx.meta.postBalances[0]!) - BigInt(tx.meta.preBalances[0]!);
    const tokens = held(tx.meta.postTokenBalances) - held(tx.meta.preTokenBalances);

    return {
      side,
      mint,
      lamports: sol < 0n ? -sol : sol,
      tokens: tokens < 0n ? -tokens : tokens,
      signature,
      slot: tx.slot,
    };
  }
}
