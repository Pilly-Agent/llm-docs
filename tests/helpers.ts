import type { Coin } from "../src/types";

/** A coin that passes every rule at `now = createdAt + 300`. */
export function healthyCoin(over: Partial<Coin> = {}): Coin {
  const holdings = new Map<string, bigint>();
  for (let i = 0; i < 60; i++) holdings.set(`wallet${i}`, 1_000_000_000n);
  return {
    mint: "Mint111111111111111111111111111111111111111",
    name: "Test Coin",
    symbol: "TEST",
    creator: "creator",
    createdAt: 1_000,
    quoteMint: "So11111111111111111111111111111111111111112",
    mayhemMode: false,
    complete: false,
    virtualQuoteReserves: 40_000_000_000n,
    virtualTokenReserves: 800_000_000_000_000n,
    realTokenReserves: 560_000_000_000_000n,
    initialRealTokenReserves: 793_100_000_000_000n,
    buys: 90,
    sells: 20,
    buyLamports: 30_000_000_000n,
    sellLamports: 8_000_000_000n,
    creatorSold: false,
    holdings,
    ...over,
  };
}
