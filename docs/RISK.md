# Risk limits

All limits are constants in the source. The model cannot change them.

## Entry rules (`src/gate/rules.ts`)

| Rule | Requirement |
| --- | --- |
| `sol_quoted` | coin is paired with SOL |
| `not_mayhem` | not a mayhem mode coin |
| `on_curve` | bonding curve not complete |
| `age` | 60s to 1800s |
| `holders` | at least 40 wallets holding |
| `flow` | SOL bought is at least 1.4x SOL sold |
| `progress` | 8% to 80% of the curve sold |
| `creator_holding` | creator has not sold |
| `creator_share` | creator holds at most 8% of tokens bought from the curve |
| `concentration` | top wallet holds at most 12% |

## Order size (`src/risk/budget.ts`)

```text
order = equity * 2% * drawdown factor * conviction
```

| Limit | Value |
| --- | --- |
| Largest order | 0.5 SOL |
| Smallest order (smaller is skipped) | 0.01 SOL |
| Rolling 24h spend | 5 orders, at most 2.5 SOL |
| Open positions | 4 |
| SOL kept for fees | 0.05 SOL |
| Slippage | 5% |

The drawdown factor runs from 1 down to 0.5 as open positions lose value.

## Exit rules (`src/exit/rules.ts`)

| Reason | Trigger |
| --- | --- |
| `graduated` | curve completed, sold on PumpSwap |
| `creator sold` | the creator sold |
| `stop loss` | down 25% |
| `take profit` | up 100% |
| `trailing stop` | 20% off the peak after a 30% gain |
| `max hold` | 20 minutes |
