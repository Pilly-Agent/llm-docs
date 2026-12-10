# Sell

Pilly checks open positions every 3 seconds and sells the whole position when an [exit rule](../RISK.md#exit-rules-srcexitrulests) fires.

| Curve state | Instruction |
| --- | --- |
| open | `sell_v2` through `@pump-fun/pump-sdk` |
| complete | PumpSwap sell on the canonical pool through `@pump-fun/pump-swap-sdk` |

The sell decision is sealed like a buy. If publishing the memo fails the sell is still sent, because a stop loss should not wait on a memo. `npm run verify` reports that decision as unpublished.

Between graduation and the PumpSwap pool being created a sell fails in simulation and is retried on the next check.
