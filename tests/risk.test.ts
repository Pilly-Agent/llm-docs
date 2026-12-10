import { describe, expect, it } from "vitest";
import { exitReason, markLamports } from "../src/exit/rules";
import { RISK, computeBudget } from "../src/risk/budget";
import type { Position } from "../src/types";

const SOL = 1_000_000_000n;

describe("budget", () => {
  it("sizes from equity and conviction", () => {
    expect(computeBudget(10n * SOL, 0n, 1).orderLamports).toBe(200_000_000n);
    expect(computeBudget(10n * SOL, 0n, 0.5).orderLamports).toBe(100_000_000n);
  });

  it("halves the ticket in a deep drawdown", () => {
    expect(computeBudget(10n * SOL, -2n * SOL, 1).orderLamports).toBe(100_000_000n);
  });

  it("never exceeds the ceiling, and skips dust", () => {
    expect(computeBudget(10_000n * SOL, 0n, 1).orderLamports).toBe(RISK.maxOrderLamports);
    expect(computeBudget(SOL / 10n, 0n, 1).orderLamports).toBe(0n);
    expect(computeBudget(0n, 0n, 1).orderLamports).toBe(0n);
  });
});

describe("exits", () => {
  const position: Position = {
    mint: "m",
    symbol: "M",
    tokens: 1_000n,
    costLamports: 1_000n,
    openedAt: 0,
    peakLamports: 1_000n,
  };
  const open = { complete: false, creatorSold: false };

  it("holds a flat position", () => {
    expect(exitReason(position, 1_000n, open, 10)).toBeNull();
  });

  it("applies each rule", () => {
    expect(exitReason(position, 700n, open, 10)).toBe("stop loss");
    expect(exitReason(position, 2_100n, open, 10)).toBe("take profit");
    expect(exitReason({ ...position, peakLamports: 1_600n }, 1_200n, open, 10)).toBe("trailing stop");
    expect(exitReason(position, 1_000n, open, 5_000)).toBe("max hold");
    expect(exitReason(position, 1_000n, { ...open, creatorSold: true }, 10)).toBe("creator sold");
    expect(exitReason(position, 1_000n, { ...open, complete: true }, 10)).toBe("graduated");
  });

  it("marks against the curve with price impact", () => {
    expect(markLamports(100n, 1_000n, 900n)).toBe(100n);
  });
});
