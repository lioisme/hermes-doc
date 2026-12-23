---
title: Migrate from Sub2API
description: Map Sub2API subscription accounts, API keys, balances and channel pricing onto Hermes Router — including what cannot be imported and how to convert entitlements.
---

# Migrate from Sub2API

Sub2API (`Wei-Shaw/sub2api`) is a different shape from NewAPI. Its **accounts** are upstream subscription credentials, its **channels** are pricing groups, and its **subscriptions** are time-boxed entitlements. Hermes has providers, credentials, platform models and a wallet — not accounts, groups or plans.

The mapping below is based on the Sub2API **v0.2.27** schema in this repository’s donor copy (`third_party/donors/sub2api/backend/migrations/001_init.sql`, `003_subscription.sql`, `081_create_channels.sql`). Verify against the version you actually run.

## What maps

| Sub2API | Hermes | Notes |
|---|---|---|
| `accounts` (platform, type, status, priority) | Provider instance + credential + route priority | Group accounts by platform and base URL. |
| `accounts.credentials` (encrypted JSONB) | Credential plaintext | **Cannot decrypt blindly.** Use Sub2API’s own reveal/export path or re-authorize. |
| `accounts.type = apikey` | `auth_method = api_key` | Straightforward once the plaintext key is known. |
| `accounts.type = oauth` | Re-issued API key | No bundled driver implements an upstream OAuth flow; obtain an API key from the upstream. |
| `account_groups` / `groups` | Route legs and weights | Hermes has no account groups; replicate the desired order with route priority/weight. |
| `groups.rate_multiplier` | Platform model sale multiplier or baked-in price | Global, not per user/group. |
| `users.balance` (USD decimal) | Wallet balance (micro-USD) | Direct conversion; no quota unit. |
| `api_keys.key` (`sk-…`) | New `sk-` key | **Reissued**, not imported. |
| `channel_model_pricing` (USD per token) | Platform model prices (USD per 1M tokens) | Multiply by 1,000,000. |
| `redeem_codes` | Gift code batches | Re-mint as gift code batches. |
| `user_subscriptions` | Wallet credit / quota card | No subscription domain in Hermes. |
| `usage_logs` | — | Old logs stay in Sub2API. |

## What does not map

- **API keys.** Reissue and rotate.
- **Encrypted account credentials.** You need plaintext or a re-authorization flow.
- **OAuth-only accounts.** Credential acquisition differs by driver; Sub2API account passwords or cookies cannot be imported as-is. Re-issue an API key upstream, or add a credential matching the driver's declared acquisition; `custom` accepts API keys only.
- **Per-user concurrency and per-account concurrency.** Hermes has no user/account concurrency knob; capacity is expressed through routing and provider configuration.
- **Per-account HTTP proxies.** The custom driver disallows egress proxies. Move the proxy to the network layer or use a driver that supports it.
- **Groups, exclusive groups, daily/weekly/monthly subscription windows.** Use wallet balance, gift codes or quota cards.
- **Per-group pricing.** Hermes prices are global per platform model. Choose one price, or duplicate platform models per customer segment.
- **Subscriptions as plans.** Convert remaining entitlement to wallet balance; do not promise a 1:1 plan.

## Preflight

1. Freeze Sub2API writes or put it in read-only mode.
2. Export the tables you need: `users`, `accounts`, `account_groups`, `groups`, `api_keys`, `channel_model_pricing`, `user_subscriptions`, `redeem_codes`.
3. Decide the account grouping: one Hermes provider per (platform, base URL), with one credential per account.
4. Obtain plaintext credentials, or list the accounts that need re-authorization.
5. Start Hermes with an empty database and register the initial administrator.
6. Inject platform backing funds if the migrated wallet total exceeds the 10,000 USD negative limit.

A PostgreSQL export to JSON looks like:

```bash
psql "$SUB2API_DSN" -At -c \
  "select json_agg(row_to_json(t)) from (select id,email,balance,status from users) t" \
  > users.json
```

Repeat for each table. Do not export encrypted credentials to a shared machine; treat the bundle as a secret.

## Field mapping details

### Accounts → providers and credentials

- Group by `platform` (`anthropic` / `openai` / `gemini`) and the upstream base URL.
- Create one provider instance with the matching protocol:
  - `openai` → `openai-completions` (base URL ending in `/v1`)
  - `anthropic` → `anthropic-messages` (root base URL)
  - `gemini` → `gemini` (root base URL)
- Create one credential per account. `priority` becomes the route leg priority; lower is tried first.
- `status = disabled/error` accounts should be skipped or imported inactive.

If you need multiple protocol legs for the same upstream, create two endpoints: OpenAI `/v1` first, then the root for Anthropic/Gemini.

### Prices

`channel_model_pricing` stores **USD per token**. Hermes expects **USD per 1M tokens**:

```text
input_price  = input_price_per_token  × 1,000,000
output_price = output_price_per_token × 1,000,000
cache_price  = cache_read_price_per_token × 1,000,000
```

The model row has a cache-write price, but the public create/update payload does not expose it. If your plan depends on it, stop and reconsider; it cannot be set through that API.

`groups.rate_multiplier` is a per-group multiplier. Hermes applies one sale multiplier per platform model. Either bake the multiplier into the price or set the platform model’s `sale_multiplier`; you cannot preserve different prices for different groups with one model name.

### Balances and subscriptions

- `users.balance` is already USD; credit it with `wallet/adjust`.
- A single adjustment ≥1000 USD needs a second finance admin. Split the credit, or mint gift code batches.
- For `user_subscriptions`, compute the remaining value from the plan price and unused window, then credit the wallet or issue a quota card. Record the conversion rule you used; it is a policy decision, not a technical mapping.
- Expired subscriptions become zero; do not silently convert them to balance.

## Run the migration

This repository has **no Sub2API exporter**. The importer consumes the normalized bundle shown in [newapi-bundle.example.json](/examples/newapi-bundle.example.json); build that JSON from the exported tables using the mapping above. `--source sub2api` only labels the evidence and report; it does not change importer behavior.

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node scripts/migrate.mjs \
  --source sub2api \
  --bundle ./sub2api-bundle.json \
  --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" \
  --admin-pass "$HERMES_ADMIN_PASSWORD" \
  --dry-run
```

The dry run reports the same counts as the NewAPI path: providers, credentials, upstream and platform models, routes, users, wallet credits, keys, skipped rows and errors. It cannot inspect Sub2API, so re-authorization and unmappable-row lists must come from your own preflight inventory.

Run without `--dry-run` when the plan matches. If source usernames do not fit the target policy (default 4–7 alphanumeric), pre-map them or run with `--relax-settings`.

Then run without `--dry-run`. The importer never writes to Sub2API.

If you prefer to see the raw requests, the core sequence is identical to [NewAPI step 2–6](./newapi.md#option-b-curl-the-core-steps): create provider → credential → upstream model → platform model → route → user → wallet → key.

## Verification

1. `GET /ready` shows a non-zero provider count.
2. `GET /v1/models` lists the platform models you imported.
3. A canary call for each platform (Anthropic, OpenAI, Gemini) returns 200.
4. `/api/v1/usage/logs` shows the calls; the wallet decreased.
5. Re-run the importer with `--dry-run`: it reports zero new rows and the same skipped set.
6. For OAuth-only accounts, re-authorize upstream, obtain an API key, and import that key.

If an account was imported with a wrong base URL, the failure is usually `upstream_transport` or `driver_build_request`. Fix the endpoint, not the route.

## Cutover and rollback

- Change the client base URL and keys to Hermes.
- Keep Sub2API read-only for one billing cycle.
- Rollback is switching clients back; Hermes does not modify Sub2API.
- Do not run both gateways against the same upstream account pool without a plan; both will consume the same subscription limits and neither knows about the other’s concurrency.

## Skill

Use the same migration skill as NewAPI; it includes the source-introspection step and the Sub2API-specific limits:

- Download: <a href="/skills/migrate-to-hermes-router.md"><code>/skills/migrate-to-hermes-router.md</code></a>

<SkillPrompt />

## Known limits

- Encrypted credentials require plaintext or re-auth.
- OAuth-only accounts cannot be imported; re-issue API keys upstream.
- No groups, subscriptions, concurrency limits or per-account proxies.
- No per-key quota, model allowlist or expiry.
- Single wallet adjustment ≥1000 USD needs a second finance admin.
- `cache_write_price` is not settable through the API.

## Next

- [From NewAPI](./newapi.md) — the channel-based migration.
- [Routing & failover](../concepts/routing.md) — how account priority becomes route priority.
