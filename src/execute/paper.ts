import { markLamports } from "../exit/rules";
import type { Coin, Fill, Position } from "../types";
import type { Executor } from "./types";

/** total curve fee assumed by the simulation, in basis points */
const FEE_BPS = 125n;

/**
 * Fills against the live curve reserves without signing anything. It ignores
 * latency and other traders, so paper results are better than live ones.
 */
export class PaperExecutor implements Executor {
  constructor(private cash = 10_000_000_000n) {}

  async balance() {
    return this.cash;
  }

  async buy(coin: Coin, lamports: bigint): Promise<Fill> {
    const net = (lamports * 10_000n) / (10_000n + FEE_BPS);
    const tokens = (net * coin.virtualTokenReserves) / (coin.virtualQuoteReserves + net);
    this.cash -= lamports;
    return { side: "buy", mint: coin.mint, lamports, tokens, signature: null, slot: null };
  }

  async sell(position: Position, coin: Coin): Promise<Fill> {
    const gross = markLamports(position.tokens, coin.virtualQuoteReserves, coin.virtualTokenReserves);
    const lamports = gross - (gross * FEE_BPS) / 10_000n;
    this.cash += lamports;
    return { side: "sell", mint: coin.mint, lamports, tokens: position.tokens, signature: null, slot: null };
  }

  async refresh() {}
}
