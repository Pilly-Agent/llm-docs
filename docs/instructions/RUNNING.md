# Running Pilly

## Environment

| Variable | Needed for | Description |
| --- | --- | --- |
| `PILLY_MODE` | - | `paper` (default) or `live` |
| `SOLANA_RPC_URL` | - | RPC endpoint with websocket support |
| `PILLY_LLM_URL` | `run` | base URL of an OpenAI-compatible API |
| `PILLY_LLM_MODEL` | `run` | model id |
| `PILLY_LLM_API_KEY` | `run` | bearer token, if the endpoint needs one |
| `PILLY_TRADING_KEY` | live | base58 secret key that signs trades |
| `PILLY_COMMIT_KEY` | live | base58 secret key that signs memos only |
| `PILLY_JOURNAL` | - | journal path, default `data/journal.jsonl` |

## Commands

- `npm run watch` prints coins that pass the entry rules.
- `npm start` runs the loop.
- `npm run verify` checks the journal against the chain.

## Going live

1. Run in paper mode first and read the journal.
2. Create two new keypairs. Fund the trading key only with what you can lose, and the commit key with a little SOL for memo fees.
3. Set `PILLY_MODE=live`, both keys and a dedicated RPC endpoint.
4. Use a new journal path. Paper and live fills cannot share a journal.

Stopping the process stops exit management. Open positions stay in the wallet until Pilly is restarted with the same journal or they are sold by hand.
