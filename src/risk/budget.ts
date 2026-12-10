export const RISK = {
  perOrderFraction: 0.02,
  dayMultiple: 5,
  maxOpenPositions: 4,
  minOrderLamports: 10_000_000n, // 0.01 SOL
  maxOrderLamports: 500_000_000n, // 0.5 SOL
  maxDailyLamports: 2_500_000_000n, // 2.5 SOL
  feeReserveLamports: 50_000_000n, // never spent
  maxSlippagePercent: 5,
} as const;

export type Budget = { orderLamports: bigint; dailyLamports: bigint; drawdownFactor: number };

/**
 * Order size is a function of equity and open losses. The model decides whether
 * to take a coin, never how large.
 *
 * -20% of equity in open losses halves the ticket.
 */
export function computeBudget(equityLamports: bigint, unrealizedLamports: bigint, conviction: number): Budget {
  const equity = equityLamports > 0n ? Number(equityLamports) : 0;
  const drawdown = equity ? Math.min(0, Number(unrealizedLamports)) / equity : 0;
  const drawdownFactor = Math.max(0.5, Math.min(1, 1 + drawdown * 2.5));
  const scale = Math.max(0, Math.min(1, conviction));

  let order = BigInt(Math.floor(equity * RISK.perOrderFraction * drawdownFactor * scale));
  if (order > RISK.maxOrderLamports) order = RISK.maxOrderLamports;
  // below the minimum the fees dominate, so the order is skipped, not rounded up
  if (order < RISK.minOrderLamports) order = 0n;

  let daily = order * BigInt(RISK.dayMultiple);
  if (daily > RISK.maxDailyLamports) daily = RISK.maxDailyLamports;
  return { orderLamports: order, dailyLamports: daily, drawdownFactor };
}
