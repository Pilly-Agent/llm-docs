import type { Think } from "./brain/llm";
import { UnconfirmedError } from "./execute/live";
import type { Executor } from "./execute/types";
import { exitReason, markLamports } from "./exit/rules";
import { evaluateRules, passes } from "./gate/rules";
import type { Journal } from "./journal/journal";
import { features } from "./market/book";
import { RISK, computeBudget } from "./risk/budget";
import { canonical, localSeal, type Commitment, type Seal } from "./seal/commit";
import type { Coin, Fill, Position } from "./types";

export type Deps = {
  think: Think;
  seal: Seal;
  executor: Executor;
  journal: Journal;
  now?: () => number;
  log?: (line: string) => void;
};

/** read -> think -> gate -> seal -> execute -> journal */
export class Pipeline {
  private readonly seen = new Set<string>();
  private readonly peaks = new Map<string, bigint>();
  private readonly marks = new Map<string, bigint>();
  // separate, so a slow model call never delays a stop loss
  private thinking = false;
  private managing = false;

  constructor(private readonly deps: Deps) {}

  private now() {
    return this.deps.now?.() ?? Math.floor(Date.now() / 1000);
  }

  /** One entry decision. Each coin is put to the model at most once. */
  async consider(coin: Coin) {
    const { journal, executor, think } = this.deps;
    if (this.thinking || this.seen.has(coin.mint)) return;

    const f = features(coin, this.now());
    const rules = evaluateRules(f);
    if (!passes(rules)) return;

    const open = journal.positions();
    if (open.length >= RISK.maxOpenPositions || journal.touched().has(coin.mint)) return;

    this.thinking = true;
    this.seen.add(coin.mint);
    try {
      const verdict = await think(f);
      // the coin moved while the model was thinking: check it again
      const after = evaluateRules(features(coin, this.now()));
      const equity = await executor.balance();
      // open positions count at their last mark, so a losing book trades smaller
      let held = 0n;
      let unrealized = 0n;
      for (const p of journal.positions()) {
        const mark = this.marks.get(p.mint) ?? p.costLamports;
        held += mark;
        unrealized += mark - p.costLamports;
      }
      const budget = computeBudget(equity + held, unrealized, verdict.conviction);
      const spent = journal.spentSince(this.now() - 86_400);
      const approved =
        verdict.action === "buy" &&
        passes(after) &&
        budget.orderLamports > 0n &&
        budget.orderLamports <= equity &&
        spent + budget.orderLamports <= budget.dailyLamports;

      const commitment = await this.decide({
        side: "buy",
        mint: coin.mint,
        action: approved ? "buy" : "refuse",
        features: f,
        rules: after,
        verdict,
        lamports: approved ? budget.orderLamports.toString() : "0",
      });
      if (!approved) return;

      await this.execute(commitment, coin, () => executor.buy(coin, budget.orderLamports));
    } catch (error) {
      this.deps.log?.(`${coin.symbol}: ${(error as Error).message}`);
    } finally {
      this.thinking = false;
    }
  }

  /** Checks every open position against the exit rules. */
  async manage(lookup: (position: Position) => Coin | null) {
    if (this.managing) return;
    this.managing = true;
    try {
      for (const position of this.deps.journal.positions()) {
        const coin = lookup(position);
        if (!coin) continue;
        try {
          await this.deps.executor.refresh(coin);
          const mark = markLamports(position.tokens, coin.virtualQuoteReserves, coin.virtualTokenReserves);
          const peak = this.peaks.get(position.mint) ?? position.peakLamports;
          this.peaks.set(position.mint, mark > peak ? mark : peak);
          this.marks.set(position.mint, mark);

          const reason = exitReason({ ...position, peakLamports: peak }, mark, coin, this.now());
          if (!reason) continue;

          const commitment = await this.decide(
            { side: "sell", mint: position.mint, action: "sell", reason, mark: mark.toString() },
            true,
          );
          await this.execute(commitment, coin, () => this.deps.executor.sell(position, coin));
          this.peaks.delete(position.mint);
          this.marks.delete(position.mint);
        } catch (error) {
          this.deps.log?.(`${position.symbol}: ${(error as Error).message}`);
        }
      }
    } finally {
      this.managing = false;
    }
  }

  /**
   * Seals a decision before anything acts on it. A buy does not happen without
   * its commitment. A sell still happens if publishing fails, because a stop
   * loss must not wait on a memo; the journal shows it as unpublished.
   */
  private async decide(decision: Record<string, unknown>, mayProceedUnsealed = false): Promise<Commitment> {
    const payload = JSON.parse(canonical({ ...decision, at: this.now() })) as unknown;
    let commitment: Commitment;
    try {
      commitment = await this.deps.seal(payload);
    } catch (error) {
      if (!mayProceedUnsealed) throw error;
      commitment = await localSeal(payload);
    }
    this.deps.journal.append({ type: "decision", at: this.now(), payload, ...commitment });
    return commitment;
  }

  private async execute(commitment: Commitment, coin: Coin, order: () => Promise<Fill>) {
    const { journal, log } = this.deps;
    try {
      const fill = await order();
      journal.append({
        type: "fill",
        at: this.now(),
        hash: commitment.hash,
        side: fill.side,
        mint: fill.mint,
        symbol: coin.symbol,
        lamports: fill.lamports.toString(),
        tokens: fill.tokens.toString(),
        signature: fill.signature,
        slot: fill.slot,
      });
      log?.(`${fill.side} ${coin.symbol} ${Number(fill.lamports) / 1e9} SOL`);
    } catch (error) {
      journal.append({
        type: "error",
        at: this.now(),
        hash: commitment.hash,
        mint: coin.mint,
        message: (error as Error).message,
        signature: error instanceof UnconfirmedError ? error.signature : null,
      });
      throw error;
    }
  }
}
