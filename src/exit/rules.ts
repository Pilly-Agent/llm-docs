import type { Coin, Position } from "../types";

export const EXIT = {
  stopLoss: 0.25,
  takeProfit: 1.0,
  trailingArm: 0.3,
  trailingDrop: 0.2,
  maxHoldSeconds: 1200,
} as const;

/** What the position would return if sold into the curve now, before fees. */
export function markLamports(tokens: bigint, virtualQuote: bigint, virtualToken: bigint) {
  return virtualToken > 0n ? (tokens * virtualQuote) / (virtualToken + tokens) : 0n;
}

/** Returns the reason to sell, or null to keep holding. */
export function exitReason(
  position: Position,
  mark: bigint,
  coin: Pick<Coin, "complete" | "creatorSold">,
  now: number,
): string | null {
  const cost = Number(position.costLamports);
  const change = cost > 0 ? Number(mark) / cost - 1 : 0;
  const peak = Math.max(Number(position.peakLamports), Number(mark));
  const fromPeak = peak > 0 ? 1 - Number(mark) / peak : 0;

  if (coin.complete) return "graduated";
  if (coin.creatorSold) return "creator sold";
  if (change <= -EXIT.stopLoss) return "stop loss";
  if (change >= EXIT.takeProfit) return "take profit";
  if (cost > 0 && peak / cost - 1 >= EXIT.trailingArm && fromPeak >= EXIT.trailingDrop) return "trailing stop";
  if (now - position.openedAt >= EXIT.maxHoldSeconds) return "max hold";
  return null;
}
