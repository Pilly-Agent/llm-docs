import type { Features } from "../types";

export type RuleResult = { id: string; pass: boolean; detail: string };

export const LIMITS = {
  minAgeSeconds: 60,
  maxAgeSeconds: 1800,
  minHolders: 40,
  minBuySellRatio: 1.4,
  minProgress: 0.08,
  maxProgress: 0.8,
  maxCreatorShare: 0.08,
  maxTopHolderShare: 0.12,
} as const;

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

/** The only implementation of the entry criteria. The model cannot override it. */
export function evaluateRules(f: Features): RuleResult[] {
  const ratio = f.sellSol > 0 ? f.buySol / f.sellSol : f.buySol > 0 ? Infinity : 0;
  const rule = (id: string, pass: boolean, detail: string): RuleResult => ({ id, pass, detail });

  return [
    rule("sol_quoted", f.solQuoted, f.solQuoted ? "paired with SOL" : "not paired with SOL"),
    rule("not_mayhem", !f.mayhemMode, f.mayhemMode ? "mayhem mode coin" : "not a mayhem mode coin"),
    rule("on_curve", !f.complete, f.complete ? "bonding curve complete" : "bonding curve still open"),
    rule(
      "age",
      f.ageSeconds >= LIMITS.minAgeSeconds && f.ageSeconds <= LIMITS.maxAgeSeconds,
      `age ${f.ageSeconds}s, window ${LIMITS.minAgeSeconds}-${LIMITS.maxAgeSeconds}s`,
    ),
    rule("holders", f.uniqueHolders >= LIMITS.minHolders, `${f.uniqueHolders} holders, min ${LIMITS.minHolders}`),
    rule("flow", ratio >= LIMITS.minBuySellRatio, `buy/sell SOL ${ratio.toFixed(2)}, min ${LIMITS.minBuySellRatio}`),
    rule(
      "progress",
      f.curveProgress >= LIMITS.minProgress && f.curveProgress <= LIMITS.maxProgress,
      `curve ${pct(f.curveProgress)}, window ${pct(LIMITS.minProgress)}-${pct(LIMITS.maxProgress)}`,
    ),
    rule("creator_holding", !f.creatorSold, f.creatorSold ? "creator has sold" : "creator has not sold"),
    rule(
      "creator_share",
      f.creatorShare <= LIMITS.maxCreatorShare,
      `creator holds ${pct(f.creatorShare)}, max ${pct(LIMITS.maxCreatorShare)}`,
    ),
    rule(
      "concentration",
      f.topHolderShare <= LIMITS.maxTopHolderShare,
      `top holder ${pct(f.topHolderShare)}, max ${pct(LIMITS.maxTopHolderShare)}`,
    ),
  ];
}

export const passes = (results: RuleResult[]) => results.every((r) => r.pass);
