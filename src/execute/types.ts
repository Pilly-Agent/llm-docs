import type { Coin, Fill, Position } from "../types";

export interface Executor {
  /** lamports available to trade */
  balance(): Promise<bigint>;
  buy(coin: Coin, lamports: bigint): Promise<Fill>;
  sell(position: Position, coin: Coin): Promise<Fill>;
  /** re-reads curve state for an open position */
  refresh(coin: Coin): Promise<void>;
}
