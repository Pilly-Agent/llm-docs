export type Side = "buy" | "sell";

/** Live state of one coin, rebuilt from pump program events. */
export type Coin = {
  mint: string;
  name: string;
  symbol: string;
  creator: string;
  createdAt: number; // unix seconds, from the create event
  quoteMint: string;
  mayhemMode: boolean;
  complete: boolean;
  virtualQuoteReserves: bigint;
  virtualTokenReserves: bigint;
  realTokenReserves: bigint;
  initialRealTokenReserves: bigint;
  buys: number;
  sells: number;
  buyLamports: bigint;
  sellLamports: bigint;
  creatorSold: boolean;
  /** net token balance per wallet, as seen on the curve since creation */
  holdings: Map<string, bigint>;
};

export type Features = {
  mint: string;
  name: string;
  symbol: string;
  ageSeconds: number;
  solQuoted: boolean;
  mayhemMode: boolean;
  complete: boolean;
  creatorSold: boolean;
  curveProgress: number; // 0..1
  uniqueHolders: number;
  buys: number;
  sells: number;
  buySol: number;
  sellSol: number;
  creatorShare: number; // share of curve tokens held outside the curve
  topHolderShare: number;
};

export type Verdict = {
  action: "buy" | "pass";
  conviction: number; // 0..1
  thesis: string;
  invalidation: string;
};

export type Fill = {
  side: Side;
  mint: string;
  lamports: bigint; // spent on a buy, received on a sell
  tokens: bigint;
  signature: string | null; // null in paper mode
  slot: number | null;
};

export type Position = {
  mint: string;
  symbol: string;
  tokens: bigint;
  costLamports: bigint;
  openedAt: number;
  peakLamports: bigint;
};
