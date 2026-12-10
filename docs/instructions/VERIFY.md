# Verifying decisions

Each decision is serialised with sorted keys, salted with a random nonce and hashed:

```text
sha256("pilly-commit-v1|" + nonce + "|" + canonical(payload))
```

In live mode the hash is published with the Memo program (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`).

```bash
npm run verify
```

For every decision in the journal this checks that:

1. the payload and nonce hash to the recorded commitment
2. the memo transaction carries that hash
3. a fill for the decision landed in a later slot than the memo

Paper decisions are hashed but not published, so they report as unpublished.

The check shows that a decision existed before its fill. It does not show that the journal is complete, or that a particular model produced the verdict.
