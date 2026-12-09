# pump.fun — Candidate 1 devnet reproduction (Finding #1128)

Harness + result JSONs for the Candidate 1 mechanism: a 0.5 SOL pump of a
quote-chain coin moves the `initial_virtual_quote_reserves` seed of a new
depth-1 coin created afterwards (seed drops 74.47%), so the same buy gets
~2.2x more tokens than at the baseline seed.

**Devnet ONLY. Never mainnet. Never real funds.** All runs below were on
Solana devnet, 5 Dec 2026, wallet
`284nsKDhjEh8Xg9YVNzeapEPeq6KVtRBxCiZtPZZ34PJ` (10 SOL devnet faucet).

## Files

- `01-candidate1.cjs` — seed manipulation test (create A, B_base, C_base;
  pump A 0.5 SOL; create B_pump, C_pump; unwind A)
- `01-candidate1-result.json` — its output (seed baseline 279,899,999,951,207
  vs pumped 71,462,650,511,836; ratio 0.2553; mispricing 0.058277 SOL vs
  net pump cost 0.013038 SOL; depth-2 ratio 1.0000, drop 0.00%)
- `01b-candidate1-loop.cjs` + `01b-candidate1-loop-result.json` — full-loop
  round-trip: pump A, buy B_pump with 100e12 A (received 622,548,917,997,237 B
  vs ~282.4e12 B at baseline seed), sell all B back (received
  97,530,864,197,527 A — a wash, ~2.5% fee/slippage loss)
- `01c-candidate1-unwind.cjs` + `01c-candidate1-unwind-result.json` — unwind
  via migration + pool sale (A migrated, pool
  `CU7XmvnEGuouEfSgLGQAnKisoSiK6oQLpsJAqswwYWZM`; sold 569,967,046,639,968 A
  for 2,567,097,558 lamports WSOL)
- `common.cjs`, `ix.cjs` — harness infra + instruction builders
- `curves-devnet.json` — fee/curve data probed on devnet
- `package.json` — deps: `@solana/web3.js ^1.99.0`,
  `@solana/spl-token ^0.4.15`, `undici ^8.14.1`

## Setup

```bash
node --version   # v24 used here; Node 18+ should work
npm install
```

The scripts load the signing keypair from
`~/workspace/wallets/miss-wallet/solana-id.json` (see `common.cjs`) — replace
with your own funded devnet keypair file. RPC is
`https://api.devnet.solana.com`. `common.cjs` also sets an egress proxy via
undici (`http://hatch-egress-proxy:3128`) — delete the `ProxyAgent` /
`setGlobalDispatcher` lines when running outside that VM. The websocket
confirm path is replaced by REST `getSignatureStatus` polling (see
`common.cjs` `sendTx`).

## Run

```bash
node 01-candidate1.cjs    # writes 01-candidate1-result.json
node 01b-candidate1-loop.cjs
node 01c-candidate1-unwind.cjs
```

Scripts create fresh mints on every run (`Keypair.generate()`), so exact
numbers differ per run — the JSONs in this gist are the record of the
5 Dec 2026 run.

## Key on-chain references (devnet, 5 Dec 2026)

- Create A: `26oL3eNbVK13ja3B1uWSXc3YJEv4Jx7gt5HBGL77ZNwRUW6vnHTPK38n5Pc86Sz1hmKJEJgN57BVk4GfgW3wUqtd`
- Pump A (0.5 SOL): `4pSp61UE6cFXSu9ZkLPfjrWwWKWDgNvsPQJqZWmzXCVF7YYCpkhNhWgtJSFAJbaH3B38Wiok9e9qT6UZfBckje1w`
- Create B_pump: `3qcEAi8guQLdSYTn3CBbyua7rZMQEg3QesWMk139XPa9DcGPpnzN4adZWN6y4qb5AqDoy2vyh4f4CTYKqAMN54qC`
- Loop buy B_pump (100e12 A -> 622,548,917,997,237 B):
  `56hPcT7SdyJz1xZjnWDjEquqNH4MyYF5RbiBYRjMaJFmT8Qz22Fk7qfbxGR3uZ3QZGnGmitgtJfo3h6Luh6gUhCe`
- Loop sell B_pump (all B -> 97,530,864,197,527 A):
  `39KznBySPqrZxH1qr6dvDnq2ohcvz81fjYXuPXDqaUepqWmxw9ntLu9hXFU8BPJqzNnFGSUsA4FmNmX5nJrTz5t3`
- Migrate A: `646Yc8uBEY5VRnxZMWmzgDywVYhx7X1ancuAn5iiAKdSjmLr4PjyFbBasB8rnmLuWuG3huMTv3Sy3wXXoW6Kzwqo`
- Mints: A `99bKtWj874FQrhHr6jk8f872UEenLjQ4xzeQLiJjfChV`,
  B_base `8BK8otongeyvMy7FuuhrXGrE1M3g3GKG8GhC9oWrxQa6`,
  B_pump `HAegsbzeiVX5CxgkZ7MEaUGbRaUhaPyNVqHjDN9M7Tud`,
  C_base `ArSFTz2Gx91a81SBhfUocLQKyKYa8TvTSJrpZwyhndvf`,
  C_pump `9inMjUMRB3Qw5wmFVVmzXNmZKDpGdRxAM1NpowEVdiUm`

## Honest limits (stated in the finding itself)

- No deterministic theft: a pure round-trip LOSES money (fees + slippage).
  Profit only exists if a later buyer buys at the higher price — the devnet
  run had no independent later buyer; the only B buyer was the test wallet
  itself.
- Depth-2 is immune (seed ratio 1.0000, verified).
- The seed-from-live-reserves mechanism is documented as intended behavior
  in pump.fun's own docs (`CREATE_WITH_PUMP_COIN_QUOTE.md`), which is why
  this is filed as Medium, not High.
