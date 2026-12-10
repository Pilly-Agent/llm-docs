# Frequently Asked Questions

## Why did Pilly not buy anything?

Most coins never pass the rules. `npm run watch` prints only the ones that do. A coin must also be at least 60 seconds old and created after Pilly started.

## Which model should I use?

Any model served on an OpenAI-compatible endpoint that can return a single JSON object. Set `PILLY_LLM_URL` and `PILLY_LLM_MODEL`. Calls time out after 20 seconds, and a timeout is a pass.

## Are paper results realistic?

No. Paper fills use the live curve reserves and an assumed 1.25% fee, and ignore latency, priority fees, rent and other traders. Live results will be worse.

## What happens if a transaction cannot be confirmed?

Pilly records an `error` entry with the signature and will not buy that coin again. If the signature later shows as successful, the tokens are in the wallet but not in the journal, so sell them by hand.

## Does the public RPC endpoint work?

It works for `watch` and paper mode, with gaps under load. Use a dedicated endpoint to trade.

## Does Pilly hold my funds?

No. The assistant builds a transaction and your wallet signs and sends it. Read what your wallet shows before approving. Never give anyone, including something claiming to be Pilly, your private key or seed phrase.

## Why are some values "unknown"?

Flow and holder counts need the coin to have been seen since launch. Holder shares need RPC calls that public endpoints often throttle. Pilly lists what it could not measure instead of guessing.
