import { PublicKey, type Connection } from "@solana/web3.js";
import { untrusted } from "../brain/prompt";
import { pumpSdk } from "../chain/sdk";
import { LIMITS, evaluateRules, type RuleResult } from "../gate/rules";
import { features, type CoinBook } from "../market/book";

export type Report = {
  mint: string;
  name: string | null;
  symbol: string | null;
  /** `live` when Pilly saw the launch, `snapshot` when read from accounts now */
  source: "live" | "snapshot";
  graduated: boolean;
  curveProgress: number;
  priceSol: number | null;
  creator: string;
  creatorShare: number | null;
  topHolderShare: number | null;
  checks: RuleResult[];
  /** what this report could not measure */
  unknown: string[];
};

/**
 * What Pilly can say about any pump coin. A coin seen since launch gets every
 * rule. Any other is read from its accounts, and whatever cannot be read is
 * listed as unknown rather than guessed.
 */
export async function coinReport(connection: Connection, book: CoinBook, address: string): Promise<Report> {
  const mint = new PublicKey(address);
  const curve = await new pumpSdk.OnlinePumpSdk(connection).fetchBondingCurve(mint);
  const global = await new pumpSdk.OnlinePumpSdk(connection).fetchGlobal();

  const initial = BigInt(global.initialRealTokenReserves.toString());
  const left = BigInt(curve.realTokenReserves.toString());
  const progress = curve.complete ? 1 : initial > 0n ? Math.max(0, 1 - Number((left * 10_000n) / initial) / 10_000) : 0;
  const virtualToken = Number(curve.virtualTokenReserves.toString());
  // lamports per base unit to SOL per token: 1e6 base units / 1e9 lamports
  const priceSol =
    curve.complete || !virtualToken ? null : Number(curve.virtualQuoteReserves.toString()) / virtualToken / 1_000;

  const base = {
    mint: address,
    graduated: curve.complete,
    curveProgress: progress,
    priceSol,
    creator: curve.creator.toBase58(),
  };

  const seen = book.get(address);
  if (seen) {
    const f = features(seen, Math.floor(Date.now() / 1000));
    return {
      ...base,
      // the same numbers the checks below were run on
      curveProgress: curve.complete ? 1 : f.curveProgress,
      name: untrusted(f.name),
      symbol: untrusted(f.symbol, 12),
      source: "live",
      creatorShare: f.creatorShare,
      topHolderShare: f.topHolderShare,
      checks: evaluateRules(f),
      unknown: [],
    };
  }

  // some public endpoints throttle these calls for a long time, so give up early
  const holders = await Promise.race([
    holderShares(connection, mint, curve.creator).catch(() => null),
    new Promise<null>((resolve) => setTimeout(resolve, 4_000, null).unref()),
  ]);
  const check = (id: string, pass: boolean, detail: string): RuleResult => ({ id, pass, detail });
  const checks = [check("on_curve", !curve.complete, curve.complete ? "bonding curve complete" : "bonding curve still open")];
  if (holders) {
    checks.push(
      check("creator_share", holders.creator <= LIMITS.maxCreatorShare, `creator holds ${percent(holders.creator)} of supply`),
      check("concentration", holders.top <= LIMITS.maxTopHolderShare, `top holder ${percent(holders.top)} of supply`),
    );
  }

  return {
    ...base,
    name: null,
    symbol: null,
    source: "snapshot",
    creatorShare: holders?.creator ?? null,
    topHolderShare: holders?.top ?? null,
    checks,
    unknown: ["age", "buy and sell flow", "holder count", "whether the creator has sold", ...(holders ? [] : ["holder shares"])],
  };
}

const percent = (v: number) => `${(v * 100).toFixed(1)}%`;

/** Shares of total supply, leaving out the curve's and the pool's own accounts. */
async function holderShares(connection: Connection, mint: PublicKey, creator: PublicKey) {
  const [supply, largest] = await Promise.all([
    connection.getTokenSupply(mint),
    connection.getTokenLargestAccounts(mint),
  ]);
  const total = Number(supply.value.amount);
  const accounts = await connection.getMultipleParsedAccounts(largest.value.map((a) => a.address));
  const venues = new Set([
    pumpSdk.bondingCurvePda(mint).toBase58(),
    pumpSdk.canonicalPumpPoolPda(mint).toBase58(),
  ]);

  let top = 0;
  largest.value.forEach((entry, i) => {
    const data = accounts.value[i]?.data;
    const owner = data && "parsed" in data ? (data.parsed.info.owner as string) : null;
    if (owner && !venues.has(owner)) top = Math.max(top, Number(entry.amount) / total);
  });

  const owned = await connection.getTokenAccountsByOwner(creator, { mint }, "confirmed");
  let held = 0;
  for (const account of owned.value) {
    const balance = await connection.getTokenAccountBalance(account.pubkey);
    held += Number(balance.value.amount);
  }
  return { top, creator: total ? held / total : 0 };
}
