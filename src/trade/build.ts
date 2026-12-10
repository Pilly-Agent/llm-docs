import type { Connection, PublicKey, TransactionInstruction } from "@solana/web3.js";
import { PublicKey as Key } from "@solana/web3.js";
import BN from "bn.js";
import { pumpSdk, pumpSwapSdk } from "../chain/sdk";

const {
  OnlinePumpSdk,
  PUMP_SDK,
  canonicalPumpPoolPda,
  getBuyTokenAmountFromSolAmount,
  getSellSolAmountFromTokenAmount,
} = pumpSdk;
const { OnlinePumpAmmSdk, PUMP_AMM_SDK } = pumpSwapSdk;

export type Order = { instructions: TransactionInstruction[]; venue: "curve" | "pumpswap" };

/** The token program that owns a mint: SPL Token or Token-2022. */
export async function tokenProgramOf(connection: Connection, mint: PublicKey) {
  const account = await connection.getAccountInfo(mint);
  if (!account) throw new Error(`mint ${mint.toBase58()} not found`);
  return account.owner;
}

function assertSolPaired(quoteMint: PublicKey) {
  const wsol = "So11111111111111111111111111111111111111112";
  if (!quoteMint.equals(Key.default) && quoteMint.toBase58() !== wsol) {
    throw new Error("only SOL paired coins are supported");
  }
}

/** Instructions that spend at most `lamports` on the coin's price and fees. */
export async function buildBuy(
  connection: Connection,
  user: PublicKey,
  mint: PublicKey,
  lamports: bigint,
  slippagePercent: number,
): Promise<Order> {
  const pump = new OnlinePumpSdk(connection);
  const tokenProgram = await tokenProgramOf(connection, mint);
  const curve = await pump.fetchBondingCurve(mint);
  assertSolPaired(curve.quoteMint);

  // size the order so that the slippage ceiling is still within the amount
  const spend = new BN(((lamports * 1000n) / BigInt(Math.round((100 + slippagePercent) * 10))).toString());

  if (curve.complete) {
    const amm = new OnlinePumpAmmSdk(connection);
    const swap = await amm.swapSolanaState(canonicalPumpPoolPda(mint), user);
    const instructions = await PUMP_AMM_SDK.buyQuoteInput(swap, spend, slippagePercent);
    return { instructions, venue: "pumpswap" };
  }

  const [global, feeConfig, state] = await Promise.all([
    pump.fetchGlobal(),
    pump.fetchFeeConfig(),
    pump.fetchBuyState(mint, user, tokenProgram),
  ]);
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
    slippage: slippagePercent,
    tokenProgram,
  });
  return { instructions, venue: "curve" };
}

/** Instructions that sell `tokens` base units of the coin. */
export async function buildSell(
  connection: Connection,
  user: PublicKey,
  mint: PublicKey,
  tokens: bigint,
  slippagePercent: number,
): Promise<Order> {
  const pump = new OnlinePumpSdk(connection);
  const tokenProgram = await tokenProgramOf(connection, mint);
  const amount = new BN(tokens.toString());
  const state = await pump.fetchSellState(mint, user, tokenProgram);
  assertSolPaired(state.bondingCurve.quoteMint);

  if (state.bondingCurve.complete) {
    const amm = new OnlinePumpAmmSdk(connection);
    const swap = await amm.swapSolanaState(canonicalPumpPoolPda(mint), user);
    const instructions = await PUMP_AMM_SDK.sellBaseInput(swap, amount, slippagePercent);
    return { instructions, venue: "pumpswap" };
  }

  const [global, feeConfig] = await Promise.all([pump.fetchGlobal(), pump.fetchFeeConfig()]);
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
    slippage: slippagePercent,
    tokenProgram,
  });
  return { instructions, venue: "curve" };
}
