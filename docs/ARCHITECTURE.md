# Architecture

Pilly is one Node process. It subscribes to pump program logs over a websocket, keeps recently created coins in memory and writes everything it decides to an append-only journal.

| Stage | Module | What it does |
| --- | --- | --- |
| read | `src/chain/events.ts`, `src/chain/feed.ts`, `src/market/book.ts` | decode `CreateEvent`, `TradeEvent` and `CompleteEvent`, rebuild each coin's flow and holders |
| gate | `src/gate/rules.ts` | the entry rules |
| think | `src/brain/prompt.ts`, `src/brain/llm.ts` | ask the model, accept only a strict JSON verdict |
| seal | `src/seal/commit.ts` | hash the decision, publish the hash as a memo |
| execute | `src/execute/live.ts`, `src/execute/paper.ts` | trade or simulate |
| journal | `src/journal/journal.ts` | JSON lines, positions are derived from fills |
| exit | `src/exit/rules.ts` | when to sell |
| verify | `src/verify.ts` | re-check commitments against the chain |

The whole sequence is joined in `src/pipeline.ts`.

## Untrusted input

- **Program logs.** Any program can log bytes carrying pump's event discriminator. A `Program data:` line is decoded only while the pump program is the one executing.
- **Coin names and symbols.** These are written by the creator and reach the model. They are reduced to a short run of printable characters and the prompt marks them as data.
- **Model output.** Anything other than the exact verdict object is a pass. Even a manipulated `buy` is bounded by the rules and the risk limits.

## What the book does not see

Holder counts and shares are built from curve trades. Wallet to wallet transfers are not tracked, and one person using many wallets looks like many holders. Only coins created while Pilly is running are considered.
