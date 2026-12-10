import type { OnlinePumpSdk as OnlinePump } from "@pump-fun/pump-sdk";
import type { OnlinePumpAmmSdk as OnlineAmm } from "@pump-fun/pump-swap-sdk";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import BN from "bn.js";
import { pumpSdk, pumpSwapSdk } from "../chain/sdk";
import { RISK } from "../risk/budget";
import type { Coin, Fill, Position, Side } from "../types";
import type { Executor } from "./types";

const { OnlinePumpSdk, PUMP_SDK, canonicalPumpPoolPda, getBuyTokenAmountFromSolAmount, getSellSolAmountFromTokenAmount } =
  pumpSdk;
const { OnlinePumpAmmSdk, PUMP_AMM_SDK } = pumpSwapSdk;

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
  private readonly amm: OnlineAmm;

  constructor(
    private readonly connection: Connection,
    private readonly signer: Keypair,
  ) {
    this.pump = new OnlinePumpSdk(connection);
    this.amm = new OnlinePumpAmmSdk(connection);
  }

  async balance() {
    const lamports = BigInt(await this.connection.getBalance(this.signer.publicKey));
    return lamports > RISK.feeReserveLamports ? lamports - RISK.feeReserveLamports : 0n;
  }

  async buy(coin: Coin, lamports: bigint): Promise<Fill> {
    const mint = new PublicKey(coin.mint);
    const user = this.signer.publicKey;
    const tokenProgram = await this.tokenProgram(mint);
    const [global, feeConfig, state] = await Promise.all([
      this.pump.fetchGlobal(),
      this.pump.fetchFeeConfig(),
      this.pump.fetchBuyState(mint, user, tokenProgram),
    ]);

    // size the order so that the slippage ceiling is still within the budget
    const spend = new BN(((lamports * 100n) / BigInt(100 + RISK.maxSlippagePercent)).toString());
    const amount = getBuyTokenAmountFromSolAmount({
      global,
      feeConfig,
      mintSupply: state.bondingCurve.tokenTotalSupply,
      bondingCurve: state.bondingCurve,
      amount: spend,
      quoteMint: state.quoteMint,
    });
    const instructions = await PUMP_SDK.buyV2Instructions({
      global,
      ...state,
      mint,
      user,
      amount,
      quoteAmount: spend,
      slippage: RISK.maxSlippagePercent,
      tokenProgram,
    });
    return this.send("buy", coin.mint, instructions);
  }

  async sell(position: Position, coin: Coin): Promise<Fill> {
    const mint = new PublicKey(position.mint);
    const user = this.signer.publicKey;
    const tokenProgram = await this.tokenProgram(mint);
    const amount = new BN(position.tokens.toString());
    const state = await this.pump.fetchSellState(mint, user, tokenProgram);

    if (state.bondingCurve.complete) {
      const swap = await this.amm.swapSolanaState(canonicalPumpPoolPda(mint), user);
      const instructions = await PUMP_AMM_SDK.sellBaseInput(swap, amount, RISK.maxSlippagePercent);
      return this.send("sell", position.mint, instructions);
    }

    const [global, feeConfig] = await Promise.all([this.pump.fetchGlobal(), this.pump.fetchFeeConfig()]);
    const quoteAmount = getSellSolAmountFromTokenAmount({
      global,
      feeConfig,
      mintSupply: state.bondingCurve.tokenTotalSupply,
      bondingCurve: state.bondingCurve,
      amount,
    });
    const instructions = await PUMP_SDK.sellV2Instructions({
      global,
      ...state,
      mint,
      user,
      amount,
      quoteAmount,
      slippage: RISK.maxSlippagePercent,
      tokenProgram,
    });
    return this.send("sell", position.mint, instructions);
  }

  async refresh(coin: Coin) {
    const curve = await this.pump.fetchBondingCurve(new PublicKey(coin.mint));
    coin.complete = curve.complete;
    if (curve.complete) return;
    coin.virtualQuoteReserves = BigInt(curve.virtualQuoteReserves.toString());
    coin.virtualTokenReserves = BigInt(curve.virtualTokenReserves.toString());
  }

  private async tokenProgram(mint: PublicKey) {
    const account = await this.connection.getAccountInfo(mint);
    if (!account) throw new Error(`mint ${mint.toBase58()} not found`);
    return account.owner;
  }

  /** Simulates, sends once, confirms, then reads the real amounts off chain. */
  private async send(side: Side, mint: string, instructions: TransactionInstruction[]): Promise<Fill> {
    const latest = await this.connection.getLatestBlockhash("confirmed");
    const message = new TransactionMessage({
      payerKey: this.signer.publicKey,
      recentBlockhash: latest.blockhash,
      instructions: [
        ComputeBudgetProgram.setComputeUnitLimit({ units: 300_000 }),
        ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 200_000 }),
        ...instructions,
      ],
    }).compileToV0Message();
    const transaction = new VersionedTransaction(message);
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
