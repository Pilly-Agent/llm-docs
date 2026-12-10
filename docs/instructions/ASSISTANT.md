# Using the assistant

```bash
npm run serve
```

Chat needs `PILLY_LLM_URL` and `PILLY_LLM_MODEL`. Coin reports and trading work without a model.

## Trading

1. Paste a mint address and look it up.
2. Connect a Solana wallet.
3. Choose an amount and slippage, then buy or sell.
4. Check the transaction in your wallet and approve it.

`SOL` on a buy is the most spent on the coin's price and trading fees. Network fees and account rent are paid on top. A sell takes a percentage of what the wallet holds. Slippage can be set from 0.5% to 30%.

The agent's [risk limits](../RISK.md) do not apply to your trades. You choose the size. A `FAIL` in a report does not block a trade.

## API

| Route | Body | Returns |
| --- | --- | --- |
| `GET /api/coin/:mint` | - | coin report |
| `POST /api/chat` | `question`, optional `mint`, `history` | `answer`, `report` |
| `POST /api/tx` | `side`, `mint`, `user`, `sol` or `percent`, optional `slippagePercent` | `venue`, base64 unsigned `transaction` |

Each client gets 60 requests a minute, 10 of them questions.

## Making it public

The server listens on `127.0.0.1` by default. To open it to users, put it behind a reverse proxy with HTTPS and set `PILLY_TRUST_PROXY=true` so limits apply per visitor. Set `PILLY_HOST=0.0.0.0` only if the proxy is on another machine.

- Model calls are paid by whoever runs the server. Set a spending limit with the model provider.
- Use a dedicated RPC endpoint.
- The rate limits are in memory and per process.
- Do not put `PILLY_TRADING_KEY` or `PILLY_COMMIT_KEY` on a public server. The assistant does not use them.
