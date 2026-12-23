---
title: Billing & wallet
description: Micro-USD accounting, five price fields, the balance gate, request-final settlement, payer/payee rules and wallet statements.
---

# Billing & wallet

Hermes Router keeps money in integer **micro-USD**. One US dollar is `1,000,000` micros. Floating point appears only at the API boundary when a human enters dollars.

## Price calculation

A platform model carries five prices:

| Price | Meaning |
|---|---|
| Input | Prompt tokens that are not cache reads |
| Output | Completion tokens |
| Cache read | Prompt tokens served from the upstream cache |
| Cache write | Prompt tokens written to the upstream cache (one-hour cache = five-minute × 1.6) |
| Per request | Flat price when `pricing_mode = per_request` |

For `per_token` models:

```text
uncached   = max(prompt − cached − cache_write, 0)
write_rate = cache_write_price > 0 ? cache_write_price : input_price
write_1h   = min(cache_write_1h, cache_write)
write_5m   = cache_write − write_1h

cost = (uncached × input_price
      + completion × output_price
      + cached × cache_read_price
      + write_5m × write_rate
      + write_1h × round(write_rate × 1.6)) / 1M
```

A zero `cache_write_price` falls back to the input rate, not to free cache writes.

`per_request` models use the flat price instead; token counts remain observable but do not change the charge. Arithmetic is half-up integer rounding; no floating point enters stored money.

The sale price is what the caller pays; the purchase price is what a producer receives. Multipliers are parts-per-million (`1,000,000 = 1.0×`): consumer charge = `round(base × sale_multiplier_ppm / 1e6)`, producer credit = `round(base × purchase_multiplier_ppm / 1e6)`. The database and admin write paths enforce `purchase ≤ sale`. Price is captured at request start; a later price change does not rewrite history.

## Balance gate

Before dispatch, the inference path checks the balance read-only (no ledger write on admission). An optional setting enables an in-memory, request-scoped reservation for in-flight exposure; it is released on completion or TTL expiry and is never a persisted hold row. Own-credential legs and quota-card-covered calls follow their own rules. When the wallet balance is insufficient and no quota card covers the call, the request returns HTTP `402 insufficient_balance` without contacting upstream.

## Request-final settlement

Billing commits at the terminal event in **one short transaction**:

1. The immutable call fact is written.
2. A conditional wallet debit (`WHERE balance >= cost`) records what the balance covers.
3. One usage entry is written.
4. Matched quota-card consumption is recorded idempotently by `request_id`.
5. Optional producer income is credited.

If the balance changed while the request was in flight, the uncovered part is recorded as an explicit `platform_receivables` row and future calls are gated; the wallet never goes negative. Failed calls and non-billable calls settle at zero. A client disconnect after the response is established bills the delivered usage and sets `usage_estimated=1` when upstream usage was unavailable.

There is no second balance, persisted hold table, outbox, double-entry ledger or background economy worker. `wallets` stores the spendable balance; `wallet_transactions` is the immutable statement (top-up, adjust, usage, producer income, withdraw, redeem).

## Payer and payee

| Model tier | Payer | Payee |
|---|---|---|
| Own credential (submitter = caller) | — | — |
| `free` / `test` | Platform subsidy | Producer wallet, or no payee if there is no producer |
| Normal | User wallet | Producer wallet if the credential belongs to another user; otherwise platform |

An own-credential call is free: no consumer charge, no producer income and no wallet entry. A producer is a user who submitted the upstream credential and does not own the calling instance.

## Top-ups, gift codes and withdrawals

- **Top-ups** are payment orders (`wallet_topups`). State: `pending → paid → settled`; expired/canceled/failed are recoverable if a verified callback arrives late. The amount is frozen at creation and a callback amount is only compared, never trusted as the price.
- **Callbacks** are signature-verified before any order or wallet write and restricted to configured source CIDRs when non-empty; rejected attempts are recorded in `payment_notify_attempts`.
- **Gift codes** are marketing objects (`gift_code_batches`, `gift_codes`, `gift_code_claims`) redeemed under `/api/v1/rewards/codes/redeem`, not the wallet. New batches issue single-use codes (`max_uses=1`, one claim per user per code); codes are stored as a SHA-256 hash plus an encrypted copy for administrator reveal.
- **Balance gifts** credit the wallet in one transaction with `ref_id=gift:<issue_id>` (unique index = idempotent). **Token gifts** issue quota cards and never enter the wallet.
- **Withdrawals** are recorded in `withdrawal_orders`; admins pay or reject. Withdrawals debit the user wallet and record one statement entry.
- **Platform minting** is admin-only and audited. Requests at or above 1000 USD require a second approval; the daily cumulative limit is 10000 USD; insufficient reserves return HTTP 422.

## Statements

Admin and user statements are queries over `wallet_transactions` and `platform_receivables`. Correctness is enforced by the request transaction and database constraints (unique business refs, conditional balance updates, non-negative checks). There is no double-entry ledger, trial balance, escrow account, conservation baseline or periodic reconciliation endpoint.

## Defaults worth knowing

| Setting | Default |
|---|---|
| `topup_enabled` | false |
| `withdraw_enabled` | false |
| `wallet_hold_enabled` | true (request-scoped in-memory reservation) |

## What does not exist

There are no subscription plans, plan multipliers, quota windows or model-level concurrency limits. There is no platform wallet or platform account, no stored economy-conservation baseline and no usage rollup rebuild endpoint.

## Next

- [Routing & failover](./routing.md) — how a call reaches a provider.
- [Migrate from NewAPI](../migrate/newapi.md) — quota conversion and cutover.
