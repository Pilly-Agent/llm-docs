# pilly

<img src="assets/pilly.png" alt="Pilly" width="240">

Pilly is pump.fun's official trading LLM. Anyone can use it to look up a coin, ask questions about it and trade it from their own wallet. It can also run as an agent that trades its own wallet under fixed rules.

# Official wallet

Operations wallet:

```text
PiLLYZ32UPHFqw4Qy1UkjYokcGCDQhQvXQUX9jEYLW5
```

# Trade with Pilly

Run the assistant and open `http://127.0.0.1:8787`:

```bash
npm run serve
```

- Look up any SOL paired pump coin: curve progress, price, holder concentration and which of Pilly's checks it passes.
- Ask questions about the coin, slippage, graduation or risk.
- Buy and sell with your own wallet. Pilly builds and simulates the transaction, your wallet signs it. Pilly never sees a private key.

Answers can be wrong and are not financial advice. See [Using the assistant](docs/instructions/ASSISTANT.md).

# How the agent runs

```text
read -> think -> gate -> seal -> execute -> journal
```

- **The model proposes, the rules decide.** A coin reaches the model only after it passes every entry rule, and the rules are checked again after the model answers. The model never sets the order size.
- **Sealed before execution.** In live mode a buy is sent only after the SHA-256 hash of the decision is confirmed on chain as a memo. `npm run verify` checks this for every journal entry.
- **Paper mode by default.** Without `PILLY_MODE=live` nothing is signed or sent.
- **Bring your own model.** Pilly is an agent, not a custom trained model. It runs on any OpenAI-compatible chat completions endpoint.

This is experimental software, and trading with it can lose all the funds involved. It makes no claim of profitability.

## Quick start

Needs Node 22 or later.

```bash
npm install
```

```bash
cp .env.example .env
```

```bash
npm run watch   # print coins that pass the rules, no model or keys needed
npm run serve   # the assistant for people trading their own wallets
npm start       # run the agent loop (paper mode unless PILLY_MODE=live)
npm run verify  # check journal decisions against the chain
npm test
```

## Docs

- Using the assistant: [docs/instructions/ASSISTANT.md](docs/instructions/ASSISTANT.md)
- Running Pilly: [docs/instructions/RUNNING.md](docs/instructions/RUNNING.md)
- Buy: [docs/instructions/BUY.md](docs/instructions/BUY.md)
- Sell: [docs/instructions/SELL.md](docs/instructions/SELL.md)
- Verifying decisions: [docs/instructions/VERIFY.md](docs/instructions/VERIFY.md)

## Other documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Risk limits](docs/RISK.md)
- [FAQ](docs/FAQ.md)
