---
title: Migrate from NewAPI
description: A verified field mapping from NewAPI channels, tokens and quota to Hermes providers, keys and micro-USD wallets — with a dry-run importer, cutover and rollback.
---

# Migrate from NewAPI

This guide moves a NewAPI deployment onto Hermes Router without pretending the two data models are the same. Read the “does not migrate” table before you schedule the window: two items — API keys and passwords — cannot be imported at all.

The mapping was verified against NewAPI’s donor schema in this repository (`third_party/donors/new-api/model/channel.go`, `token.go`) and the Hermes endpoints in `docs/API.md`. The full path below was run on 2026-12-06 against a **source build of the NewAPI donor snapshot 6e40d9a6 (2026-12-05; release line v1.0.0-rc.52)** with SQLite: real NewAPI admin API → stop source → real SQLite export → Hermes import → billed canary. The upstream was the repository's deterministic OpenAI-compatible mock because the available third-party provider keys were not usable; that is the only substituted component and it is recorded in the evidence.

## What migrates

| NewAPI | Hermes | Notes |
|---|---|---|
| `channels` row | Provider instance + channel + endpoints + credentials | One channel becomes one provider. Multiple keys become multiple credentials. |
| `channel.models` (CSV) | Upstream models (`vendor_model_id`) | One row per model. |
| `channel.model_mapping` | Platform model name + route legs | The “requested name → upstream name” relation becomes platform model → upstream model. |
| `channel.priority` / `weight` | Route leg `priority` / `weight` | Weight is per platform model, not per channel. |
| `channel.status` | — | The exporter imports only `status = 1` channels; disabled channels are skipped, not imported inactive. |
| `tokens` row | User `sk-` API key | **Reissued**, not imported. |
| `users.quota` | Wallet balance in micro-USD | Convert via the source’s `QuotaPerUnit`. |
| `tokens.remain_quota` | — | Reported for key reissue only; it is not added to the wallet. |
| User accounts | Hermes users | Password hashes are not importable. |
| Redeem codes | Gift code batches | Re-mint as gift code batches; old codes cannot be imported. |
| Model ratios / prices | Platform model prices | USD per 1M tokens. |
| Usage logs | — | Old logs stay in NewAPI; Hermes starts a new call history. |
| Payment history | — | Not migrated. Keep the old instance read-only for audit. |

## What does not migrate

- **API keys.** Hermes stores a hash plus an encrypted copy and has no import endpoint. Every caller needs a new key.
- **Passwords.** Create users with temporary passwords and let them reset, or complete a reset flow.
- **Group-based routing and pricing.** Hermes prices are global per platform model; there is no per-user or per-group multiplier. Use one global price or duplicate a platform model for each customer segment.
- **Per-token quota, model allowlists, IP allowlists and expiry.** Hermes API keys have only `is_active`; spending limits live on the wallet.
- **Subscriptions/plans.** Not a domain in Hermes.
- **Historical logs and payment records.**

## Preflight

1. **Freeze writes on the source** or put it in read-only mode. A migration that runs while users create tokens will miss rows.
2. **Export the source tables** to JSON/CSV. At minimum: users, channels, tokens, options (model ratios and `QuotaPerUnit`), and redeem codes.
3. **Have a target Hermes instance** running with an empty database. Do not create users before the administrator.
4. **Register the first Hermes account in the browser or via API.** That account becomes `super_admin`.
5. **Collect the upstream base URLs and plaintext keys.** Hermes cannot decrypt NewAPI’s credentials; the migration bundle needs the original key material.
6. **Check source usernames against the target policy.** The default is 4–7 alphanumeric characters. Either pre-map the names or run the importer with `--relax-settings` (it raises the limit to 64 and allows a free charset).

::: danger Do not run two writers against the same Hermes database
The gateway and the migration script must not write simultaneously. Run the script against a maintenance instance, or stop the gateway while the script runs; the single-writer lease will reject the second process anyway.
:::

## Field mapping details

### Providers and base URLs

NewAPI channels usually store `base_url` as `https://host` or `https://host/v1`. Hermes appends protocol paths:

| Protocol | Hermes appends | Correct upstream base |
|---|---|---|
| `openai-completions` | `/chat/completions` | `https://host/v1` |
| `openai-responses` | `/responses` | `https://host/v1` |
| `anthropic-messages` | `/v1/messages` | `https://host` |
| `gemini` | `/v1beta/models/...` | `https://host` |

Normalize every OpenAI-compatible channel to the `/v1` form. If the same upstream also speaks Anthropic or Gemini natively, create two endpoints and put the OpenAI endpoint first (credential validation and catalog pulls use the first active endpoint).

Use `driver_name: "custom"` for any OpenAI-compatible upstream that is not a built-in driver. The built-in drivers are listed in [Built-in drivers](../reference/drivers.md).

### Quota and prices

NewAPI’s default quota unit is `500,000` quota = 1 USD. Read `QuotaPerUnit` from the source configuration instead of hard-coding it:

```text
balance_usd = quota / QuotaPerUnit
balance_micros = balance_usd × 1,000,000
```

For prices, NewAPI’s ratio convention is:

```text
input_price_usd_per_1m  = model_ratio × 2
output_price_usd_per_1m = model_ratio × completion_ratio × 2
cache_price_usd_per_1m  = model_ratio × cache_ratio × 2
```

This assumes the default `$0.002 / 1K tokens` ratio basis. If the source has changed its ratio basis or uses per-channel pricing, use the price shown in its admin UI as the source of truth; do not apply the formula blindly.

### Users and wallets

- Create each user with a temporary password that satisfies the target policy (default: at least 8 characters with upper, lower and digit).
- Credit `balance_usd` with `POST /api/v1/admin/users/{id}/wallet/adjust`.
- A single adjustment of **1000 USD or more** returns `202` and needs a second finance admin to approve it through `/api/v1/admin/mint-requests/{id}/approve`. For larger balances, split into multiple sub-1000 adjustments or create a second finance admin at the database level.
- There is no platform wallet or platform account to pre-fund: user balances are recorded directly as wallet statements when credited, and uncovered usage becomes an explicit receivable.

## Run the migration

<a id="option-a-normalized-bundle-importer-recommended"></a>

### Option A — export the real database, then import (recommended)

Stop NewAPI first. Export its SQLite database with the tested exporter:

```bash
node export-newapi.mjs --db ./newapi.db --out ./newapi-bundle.json
```

Without `--temp-password`, the exporter generates a unique, policy-compliant password per user and writes it into the bundle. `--temp-password` applies the same value to every user; it must satisfy the target policy and should be rotated after the migration.

The exporter reads `channels`, `users`, `tokens` and `options` read-only, skips root/admin users by default, normalizes OpenAI base URLs to `/v1`, applies `model_mapping`, converts quota with `QuotaPerUnit` (default 500000) and ratios to USD/1M, and reports tokens for reissue without exporting keys. Download: [`/tools/export-newapi.mjs`](/tools/export-newapi.mjs).

Then dry-run the importer:

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node migrate.mjs \
  --bundle ./newapi-bundle.json \
  --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" \
  --admin-pass "$HERMES_ADMIN_PASSWORD" \
  --dry-run
```

Review the plan: counts, skipped rows, wallet totals, name conflicts and every URL normalization. Then run without `--dry-run`:

```bash
node migrate.mjs --bundle ./newapi-bundle.json --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" --admin-pass "$HERMES_ADMIN_PASSWORD"
```

Download the importer: <a href="/tools/migrate.mjs"><code>/tools/migrate.mjs</code></a>. It is idempotent for providers, upstream models and platform models by name; rerunning skips existing rows and reports them. It never writes to the source.

<a id="option-b-curl-the-core-steps"></a>

### Option B — curl the core steps

Use this when you want to see every request. The paths and bodies are the ones the importer calls.

**1. Login as the initial administrator**

```bash
BASE=http://127.0.0.1:2017
TOKEN=$(curl -sS -X POST "$BASE/api/v1/auth/login" \
  -H 'content-type: application/json' \
  -d '{"username":"gwadm","password":"..."}' | jq -r .access_token)
```

**2. Create a provider**

```bash
PI=$(curl -sS -X POST "$BASE/api/v1/admin/provider-instances" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{
    "id": "newapi-ch1",
    "display_name": "newapi-ch1",
    "driver_name": "custom",
    "protocols": ["openai-completions"],
    "base_url": "https://upstream.example/v1",
    "is_public": true
  }' | jq -r .provider_instance.id)
```

**3. Add the upstream credential**

```bash
curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/credentials" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"label":"newapi-key-1","api_key":"sk-upstream-…","auth_method":"api_key","visibility":"public"}'
```

This call validates against `GET {base_url}/models` by default. If the upstream does not implement `/models`, use the legacy batch path with the numeric channel ID:

```bash
CH=$(curl -sS "$BASE/api/v1/admin/channels?page=1&page_size=100" \
  -H "Authorization: Bearer $TOKEN" | jq -r '.channels[] | select(.slug=="newapi-ch1") | .id')

curl -sS -X POST "$BASE/api/v1/admin/channels/$CH/credentials/batch" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"credentials":[{"label":"k1","api_key":"sk-upstream-…"}]}'
```

**4. Import upstream models**

```bash
# Pull the upstream catalog (requires GET /models)
curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/catalog" \
  -H "Authorization: Bearer $TOKEN"

# Or add one model and capture its mdl_ id
MDL=$(curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/models" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"vendor_model_id":"gpt-4o-mini"}' | jq -r .instance_model.id)
```

**5. Create the platform model and the route**

```bash
VM=$(curl -sS -X POST "$BASE/api/v1/admin/virtual-models" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{
    "name":"gpt-4o-mini",
    "input_price":0.15,
    "output_price":0.60,
    "cache_price":0.075,
    "model_tier":"normal",
    "pricing_mode":"per_token",
    "is_active":true
  }' | jq -r .virtual_model.id)

curl -sS -X POST "$BASE/api/v1/admin/virtual-models/$VM/routes" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d "{\"physical_model_uid\":\"$MDL\",\"priority\":0,\"weight\":100}"
```

**6. Create users, wallets and keys**

```bash
curl -sS -X POST "$BASE/api/v1/admin/users" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"username":"alice","password":"Temp#Passw0rd","email":"alice@example.com","email_verified":true}'

UID=$(curl -sS "$BASE/api/v1/admin/users/by-username/alice" \
  -H "Authorization: Bearer $TOKEN" | jq -r .user.id)

curl -sS -X POST "$BASE/api/v1/admin/users/$UID/wallet/adjust" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"amount":25.0,"memo":"newapi quota"}'

# Each user logs in and creates their own key; there is no admin endpoint for this.
UTOKEN=$(curl -sS -X POST "$BASE/api/v1/auth/login" \
  -H 'content-type: application/json' \
  -d '{"username":"alice","password":"Temp#Passw0rd"}' | jq -r .access_token)

curl -sS -X POST "$BASE/api/v1/keys" \
  -H "Authorization: Bearer $UTOKEN" -H 'content-type: application/json' \
  -d '{"name":"newapi-token-1"}'
```

## Verification

Run these checks in order; do not switch traffic before all of them pass.

```bash
# 1. Readiness and a non-zero provider count
curl -fsS "$BASE/ready"

# 2. The platform model is visible
curl -fsS "$BASE/v1/models" -H "Authorization: Bearer sk-…"

# 3. A canary call
curl -fsS "$BASE/v1/chat/completions" \
  -H "Authorization: Bearer sk-…" -H 'content-type: application/json' \
  -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"ping"}]}'

# 4. The call appears in usage and the wallet decreased
curl -fsS "$BASE/api/v1/usage/logs?page=1&page_size=5" -H "Authorization: Bearer $UTOKEN"
curl -fsS "$BASE/api/v1/wallet" -H "Authorization: Bearer $UTOKEN"

# 5. Cross-protocol canaries (if those ingress dialects are exposed)
curl -fsS "$BASE/v1/messages" -H "x-api-key: sk-…" -H 'content-type: application/json' \
  -d '{"model":"gpt-4o-mini","max_tokens":32,"messages":[{"role":"user","content":"ping"}]}'

curl -fsS "$BASE/v1beta/models/gpt-4o-mini:generateContent" -H "x-goog-api-key: sk-…" \
  -H 'content-type: application/json' \
  -d '{"contents":[{"role":"user","parts":[{"text":"ping"}]}]}'
```

**Verified run (2026-12-06).** NewAPI donor 6e40d9a6 source build (release line v1.0.0-rc.52), SQLite: one channel with `public-model → mock-chat`, one user with quota `5,000,000` (=$10), one token `newapi-token-1`. The exporter produced 1 provider, 1 platform model, 1 route and 1 migrated user (root skipped; token reported for reissue). Hermes created them; `POST /v1/chat/completions` returned 200 with `mock ok`; usage was 120 prompt + 30 completion = 150 tokens; list/quote/paid were **$0.00018**, settlement `user_paid`; the wallet moved **$10 → $9.99982**; a dry-run rerun reported **0** new rows. The upstream was the deterministic mock; source instance, database, export, import and billing path were real. Evidence: `private/evidence/migration-newapi-2026-12-06.json`.

## Cutover and rollback

1. Keep the source running and read-only.
2. Change DNS or the client base URL to Hermes.
3. Distribute new `sk-` keys during a defined rotation window. Old NewAPI keys stop working at cutover; there is no compatibility shim.
4. Watch error rate, failure classes/cooldown state and wallet statements for one billing cycle.
5. After the observation window, retire the source. Keep an offline copy of its database for audit.

Rollback is a base-URL/key switch back to the source. Because Hermes writes its own call history and wallet statements, no Hermes data needs to be reverse-migrated; the old instance never stopped having its history.

## Skill

Copy the migration skill into your coding agent to have it perform the inventory, dry-run, import and verification with the same guardrails:

<SkillPrompt />

Download: <a href="/skills/migrate-to-hermes-router.md"><code>/skills/migrate-to-hermes-router.md</code></a>

## Known limits

- No API key or password import.
- No per-user/per-group pricing, subscriptions, per-key quota, model allowlist, IP allowlist or expiry.
- No `cache_write_price` through the API.
- A second administrator requires a database update.
- Single wallet adjustment ≥1000 USD needs a second finance admin.
- Old logs, payment records and redeem codes are not imported.

## Next

- [From Sub2API](./sub2api.md) — subscription accounts instead of channels.
- [Billing & wallet](../concepts/billing.md) — request-final settlement and wallet statements.
