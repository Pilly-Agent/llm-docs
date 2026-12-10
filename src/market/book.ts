import type { TradeEventBc } from "@pump-fun/pump-sdk";
import { PublicKey } from "@solana/web3.js";
import type { PumpEvent } from "../chain/events";
import type { Coin, Features } from "../types";

const WSOL = "So11111111111111111111111111111111111111112";
const big = (v: { toString(): string }) => BigInt(v.toString());

/** Folds one curve trade into a coin's state. */
export function applyTrade(coin: Coin, e: TradeEventBc) {
  const user = e.user.toBase58();
  const tokens = big(e.tokenAmount);
  const lamports = big(e.solAmount);
  const held = coin.holdings.get(user) ?? 0n;

  if (e.isBuy) {
    coin.buys += 1;
    coin.buyLamports += lamports;
    coin.holdings.set(user, held + tokens);
  } else {
    coin.sells += 1;
    coin.sellLamports += lamports;
    const left = held - tokens;
    if (left > 0n) coin.holdings.set(user, left);
    else coin.holdings.delete(user);
    if (user === coin.creator) coin.creatorSold = true;
  }

  coin.virtualQuoteReserves = big(e.virtualQuoteReserves);
  coin.virtualTokenReserves = big(e.virtualTokenReserves);
  coin.realTokenReserves = big(e.realTokenReserves);
}

/**
 * In-memory view of recently created coins.
 *
 * Only coins whose create event was seen are tracked, so every holder count and
 * share covers the coin's whole life on the curve. Wallet to wallet transfers
 * do not pass through the curve and are not counted.
 */
export class CoinBook {
  private coins = new Map<string, Coin>();

  constructor(private readonly maxAgeSeconds = 3600) {}

  apply(event: PumpEvent): Coin | null {
    if (event.kind === "create") {
      const e = event.data;
      const coin: Coin = {
        mint: e.mint.toBase58(),
        name: e.name,
        symbol: e.symbol,
        creator: e.creator.toBase58(),
        createdAt: e.timestamp.toNumber(),
        quoteMint: e.quoteMint.equals(PublicKey.default) ? WSOL : e.quoteMint.toBase58(),
        mayhemMode: e.isMayhemMode,
        complete: false,
        virtualQuoteReserves: big(e.virtualQuoteReserves),
        virtualTokenReserves: big(e.virtualTokenReserves),
        realTokenReserves: big(e.realTokenReserves),
        initialRealTokenReserves: big(e.realTokenReserves),
        buys: 0,
        sells: 0,
        buyLamports: 0n,
        sellLamports: 0n,
        creatorSold: false,
        holdings: new Map(),
      };
      this.coins.set(coin.mint, coin);
      return coin;
    }

    if (event.kind === "complete") {
      const coin = this.coins.get(event.mint);
      if (coin) coin.complete = true;
      return coin ?? null;
    }

    const coin = this.coins.get(event.data.mint.toBase58());
    if (coin) applyTrade(coin, event.data);
    return coin ?? null;
  }

  get(mint: string) {
    return this.coins.get(mint) ?? null;
  }

  prune(now: number) {
    for (const [mint, coin] of this.coins) {
      if (now - coin.createdAt > this.maxAgeSeconds) this.coins.delete(mint);
    }
  }

  static isSolQuoted(coin: Coin) {
    return coin.quoteMint === WSOL;
  }
}

export function features(coin: Coin, now: number): Features {
  const balances = [...coin.holdings.values()];
  const outside = balances.reduce((sum, v) => sum + v, 0n);
  const share = (v: bigint) => (outside > 0n ? Number((v * 10_000n) / outside) / 10_000 : 0);
  const top = balances.reduce((max, v) => (v > max ? v : max), 0n);
  const initial = coin.initialRealTokenReserves;

  return {
    mint: coin.mint,
    name: coin.name,
    symbol: coin.symbol,
    ageSeconds: Math.max(0, now - coin.createdAt),
    solQuoted: CoinBook.isSolQuoted(coin),
    mayhemMode: coin.mayhemMode,
    complete: coin.complete,
    creatorSold: coin.creatorSold,
    curveProgress: initial > 0n ? 1 - Number((coin.realTokenReserves * 10_000n) / initial) / 10_000 : 0,
    uniqueHolders: balances.length,
    buys: coin.buys,
    sells: coin.sells,
    buySol: Number(coin.buyLamports) / 1e9,
    sellSol: Number(coin.sellLamports) / 1e9,
    creatorShare: share(coin.holdings.get(coin.creator) ?? 0n),
    topHolderShare: share(top),
  };
}
