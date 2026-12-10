# pilly

<img src="assets/pilly.png" alt="Pilly" width="240">

Pilly is pump.fun's official trading LLM. It watches new coins on the bonding curve, asks a language model for a view on the ones that pass a fixed rule set, seals every decision on chain before acting on it, and trades through the official pump SDKs.

# Official wallet

Operations wallet:

```text
PiLLYZ32UPHFqw4Qy1UkjYokcGCDQhQvXQUX9jEYLW5
```

# How it runs

```text
read -> think -> gate -> seal -> execute -> journal
```

- **The model proposes, the rules decide.** A coin reaches the model only after it passes every entry rule, and the rules are checked again after the model answers. The model never sets the order size.
- **Sealed before execution.** In live mode a buy is sent only after the SHA-256 hash of the decision is confirmed on chain as a memo. `npm run verify` checks this for every journal entry.
- **Paper mode by default.** Without `PILLY_MODE=live` nothing is signed or sent.
- **Bring your own model.** Pilly is an agent, not a custom trained model. It runs on any OpenAI-compatible chat completions endpoint.

This is experimental software that can lose all the funds it is given. It makes no claim of profitability.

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
npm start       # run the loop (paper mode unless PILLY_MODE=live)
npm run verify  # check journal decisions against the chain
npm test
```

## Docs

- Running Pilly: [docs/instructions/RUNNING.md](docs/instructions/RUNNING.md)
- Buy: [docs/instructions/BUY.md](docs/instructions/BUY.md)
- Sell: [docs/instructions/SELL.md](docs/instructions/SELL.md)
- Verifying decisions: [docs/instructions/VERIFY.md](docs/instructions/VERIFY.md)

## Other documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Risk limits](docs/RISK.md)
- [FAQ](docs/FAQ.md)
