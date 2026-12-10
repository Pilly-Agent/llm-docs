# Buy

Buys use `buy_v2` through `@pump-fun/pump-sdk`, with wrapped SOL as the quote mint.

## Order of operations

1. The coin passes every [entry rule](../RISK.md).
2. The model returns a verdict.
3. The rules run again on the coin's current state.
4. The order is sized from equity and conviction.
5. The decision (features, rules, verdict, size) is sealed. A refusal is sealed too.
6. The transaction is simulated, sent once and confirmed.
7. The real SOL and token changes are read from the transaction and journaled.

## Arguments

| Argument | Value |
| --- | --- |
| `amount` | tokens the curve gives for `order / 1.05` |
| `quoteAmount` | `order / 1.05` |
| `slippage` | `5`, so the most that can be paid for the tokens is about `order` |

Transaction fees and account rent are paid on top and are included in the journaled cost.
