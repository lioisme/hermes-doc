---
name: migrate-to-hermes-router
description: Migrate an existing NewAPI, one-api or Sub2API deployment to Hermes Router with a read-only source inventory, dry-run plan, idempotent import, real canary verification and a rollback path.
---

# Migrate to Hermes Router

Use this skill when a running AI gateway must be replaced by Hermes Router without losing providers, models, users or balances. The source may be NewAPI, one-api or Sub2API. The target is one Hermes Router instance.

## Non-negotiable rules

1. **The source is read-only.** Never update, delete or “fix” rows in NewAPI, one-api or Sub2API.
2. **Never print secrets.** No API keys, password hashes, OAuth tokens, encrypted credentials or connection strings in chat, logs, commits or reports.
3. **One writer on the target.** Run `hermes-router migrate` with the target gateway stopped, then start one instance. Keep it running for both the dry run and the import: `migrate.mjs` calls its HTTP API and never opens the target database.
4. **Dry run before writing.** Produce a plan with counts, skipped rows, wallet totals, URL normalizations and approval-threshold hits. Wait for explicit approval.
5. **Do not promise what cannot migrate.** API keys, passwords, group pricing, subscriptions, per-key quotas, model/IP allowlists, token expiry, historical logs and payment records do not migrate.
6. **One supported Hermes instance.** Do not put two replicas behind a load balancer or point two gateways at one database.
7. **Rollback is the source.** Keep a restorable, read-only source until the canary passes. Hermes never writes back to it.

## Inputs

Collect, without echoing values:

- Source kind and version (`newapi`, `one-api`, `sub2api` + version/tag).
- Source access: admin API URL + token, or a read-only SQLite/Postgres export.
- Target Hermes URL and an initial administrator account.
- Maintenance window and a key-rotation plan for callers.
- Policy decisions:
  - quota unit / ratio basis;
  - how group or subscription entitlements convert to wallet balance;
  - which platform models keep their public names;
  - how OAuth-only accounts will be re-issued as API keys (no bundled driver implements upstream OAuth).

## Phase 0 — inventory

Read the source schema and produce counts. Do not write.

For NewAPI/one-api:

- `users` (count, active count, quota sum)
- `channels` (count, active count, base URL patterns, key counts)
- distinct models across channels
- `tokens` (count, unlimited count, model/IP restrictions)
- `options` / price configuration (`QuotaPerUnit`, model/completion/cache ratios)
- redeem codes and their state

For Sub2API:

- `users` (count, balance sum)
- `accounts` by platform and type (`apikey` / `oauth`), status, priority
- encrypted credential count (these need plaintext or re-auth)
- `groups`, `account_groups`, `channel_model_pricing`
- `api_keys` count
- `user_subscriptions` (active, expired)
- redeem codes, usage logs

Report the inventory as a table. Flag rows that cannot map (OAuth-only accounts, negative balances, usernames outside the target policy, subscriptions). OAuth-only accounts cannot be imported as-is: obtain an API key upstream.

## Phase 1 — normalize to a bundle

Create one normalized bundle. Do not hand-write credentials into a committed file.

```json
{
  "source": "newapi",
  "users": [
    { "username": "alice", "email": "alice@example.com", "password": "TEMP#Passw0rd", "balanceUsd": 25, "keyName": "migrated-key" }
  ],
  "providers": [
    {
      "slug": "newapi-ch1",
      "displayName": "newapi-ch1",
      "driver": "custom",
      "protocols": ["openai-completions"],
      "baseUrl": "https://upstream.example/v1",
      "credentials": [{ "label": "key-1", "apiKey": "…" }],
      "models": ["gpt-4o-mini"]
    }
  ],
  "platformModels": [
    {
      "name": "gpt-4o-mini",
      "input": 0.15,
      "output": 0.6,
      "cache": 0.075,
      "routes": [{ "provider": "newapi-ch1", "vendorModelId": "gpt-4o-mini", "priority": 0, "weight": 100 }]
    }
  ],
  "redeemCodes": [{ "valueUsd": 10, "count": 1, "maxUses": 1 }]
}
```

Normalization rules:

- **Base URLs:** OpenAI-compatible → `https://host/v1`; Anthropic/Gemini → `https://host` (no version prefix). Put the OpenAI endpoint first when a provider has multiple endpoints.
- **Quota:** `balance_usd = quota / QuotaPerUnit`; read the constant from the source, do not assume 500,000.
- **Prices:** Hermes uses USD per 1M tokens. NewAPI ratio basis: `input = model_ratio × 2`, `output = model_ratio × completion_ratio × 2`, `cache = model_ratio × cache_ratio × 2`, only if the source uses the default `$0.002/1K` basis. Sub2API stores USD per token; multiply by 1,000,000.
- **Model names:** keep public names stable. One platform model per public name.
- **Priority/weight:** move them to route legs (per platform model), not the provider.
- **Users:** use temporary passwords ≥16 characters with upper/lower/digit. Never reuse a source password hash.

## Phase 1b — NewAPI extraction (practised, not theoretical)

Historical example only, not evidence for a new migration. The 2026-12-06 run was performed against a source build of the NewAPI donor snapshot **6e40d9a6 (2026-12-05)**; the inspected release line is **v1.0.0-rc.52**. The source was driven through its real admin API, stopped, exported from its real database, imported into a real Hermes gateway, and verified with a billed canary.

### 1. Start NewAPI with SQLite

```bash
SQLITE_PATH=$PWD/newapi.db PORT=13000 \
SESSION_SECRET=local-session-secret CRYPTO_SECRET=local-crypto-secret \
./new-api
```

### 2. Initialize root and login

```bash
curl -sS -X POST http://127.0.0.1:13000/api/setup \
  -H 'content-type: application/json' \
  -d '{"username":"root","password":"Newapi#2026","confirmPassword":"Newapi#2026","SelfUseModeEnabled":false,"DemoSiteEnabled":false}'

TOKEN=$(curl -sS -X POST http://127.0.0.1:13000/api/user/login \
  -H 'content-type: application/json' \
  -d '{"username":"root","password":"Newapi#2026"}' | jq -r .data.access_token)
```

The admin API accepts `Authorization: Bearer $TOKEN`; no `New-Api-User` header was required in this version.

### 3. Create a channel (public model mapped to an upstream model)

```bash
curl -sS -X POST http://127.0.0.1:13000/api/channel/ \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{
    "mode":"single",
    "channel":{
      "name":"mock-openai","type":1,"key":"mock-key",
      "base_url":"http://127.0.0.1:25110",
      "models":"public-model",
      "group":"default",
      "model_mapping":"{\"public-model\":\"mock-chat\"}",
      "priority":0,"weight":100,"status":1
    }
  }'
```

`models` must contain the **public** name so NewAPI creates an ability for it; `model_mapping` maps it to the upstream wire name.

### 4. Create a user, fund quota, create a token

`POST /api/user/` ignores the `quota` field. Fund it explicitly:

```bash
curl -sS -X POST http://127.0.0.1:13000/api/user/ \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"username":"miguser","password":"Temp#Passw0rd","display_name":"Mig User","role":1,"group":"default"}'

curl -sS -X POST http://127.0.0.1:13000/api/user/manage \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"id":2,"action":"add_quota","mode":"add","value":5000000}'
```

Then log in as the user and create a token; token creation is user-scoped:

```bash
U=$(curl -sS -X POST http://127.0.0.1:13000/api/user/login \
  -H 'content-type: application/json' \
  -d '{"username":"miguser","password":"Temp#Passw0rd"}' | jq -r .data.access_token)

curl -sS -X POST http://127.0.0.1:13000/api/token/ \
  -H "Authorization: Bearer $U" -H 'content-type: application/json' \
  -d '{"name":"newapi-token-1","remain_quota":1000000,"unlimited_quota":false,"expired_time":-1,"model_limits_enabled":false,"model_limits":"","allow_ips":"","group":"default"}'
```

The token key is **never imported**. It is reported for reissue.

### 5. Set model ratios (optional but must be read as the source of truth)

`GET /api/option/` returns a list of `{key,value}`; update by PUT with a JSON string value. For `public-model` this run used:

```text
ModelRatio      0.5
CompletionRatio 2.0
CacheRatio      0.5
```

With NewAPI’s default `$0.002/1K` ratio basis this yields input `$1/1M`, output `$2/1M`, cache `$0.5/1M`. `QuotaPerUnit` was absent from options; the default `500000` was used.

### 6. Stop the source and export the real database

Save the [exporter](https://hermesrouter.org/tools/export-newapi.mjs) and [importer](https://hermesrouter.org/tools/migrate.mjs) in the working directory. The exporter needs the `sqlite3` CLI with `-json` support.

```bash
# stop NewAPI first; SQLite must not have a second writer
node export-newapi.mjs \
  --db ./newapi.db \
  --out ./newapi-bundle.json
```

Exporter behavior:

- reads `channels`, `users`, `tokens`, `options` read-only via `sqlite3 -json`;
- skips `role >= 10` (root/admin) by default;
- normalizes `http://host` to `http://host/v1` for OpenAI-type channels;
- applies `model_mapping` public → upstream;
- converts quota with `QuotaPerUnit` (default 500000);
- converts ratios to USD/1M: `input = ratio×2`, `output = ratio×completion×2`, `cache = ratio×cache×2`;
- reports token remain-quota for reissue and never exports the key.

Without `--temp-password` the exporter generates a unique, policy-compliant password per user. Passing it applies one shared value to every user; the 2026-12-06 practised run used the shared flag. Observed export: 1 channel, 2 users, 1 token → 1 provider, 1 platform model, 1 route, 1 migrated user; root skipped; base URL normalized; token reported for reissue.

### 7. Import and verify

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node migrate.mjs --bundle ./newapi-bundle.json \
  --target http://127.0.0.1:20171 --dry-run
node migrate.mjs --bundle ./newapi-bundle.json \
  --target http://127.0.0.1:20171
```

Historical results (2026-12-06); record fresh results for each migration:

- Hermes platform model `public-model` routed to upstream `mock-chat`;
- `POST /v1/chat/completions` returned 200 with content `mock ok`;
- usage: prompt 120, completion 30, total 150; list/quote/paid **0.00018 USD**; settlement `user_paid`;
- wallet **10 → 9.99982** (−0.00018);
- rerun dry-run: providers 0, models 0, routes 0, users 0, wallet 0, keys 0, skipped 6.

### Gotchas found by running it

- NewAPI masks channel keys in `GET /api/channel/` (`key:""`); export from the database or use the channel-key reveal path.
- `POST /api/user/` accepts `quota` but does not persist it. Use `POST /api/user/manage` with `mode:"add"`.
- `POST /api/user/manage` without `mode` returns “Invalid parameters”.
- A channel base URL without `/v1` produces the wrong upstream path after migration; normalize it.
- Hermes route creation with `(channel_id + vendor_model_id)` tries to create a new physical model and returns 409 `physical_model_anchor_conflict` when it already exists. Use the `physical_model_uid` returned by model creation (the importer now does).
- API keys and passwords cannot be imported; plan a rotation window. A single wallet credit ≥1000 USD needs a second finance admin.

## Phase 2 — dry run and write

Save the [importer](https://hermesrouter.org/tools/migrate.mjs) in the working directory and run:

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node migrate.mjs --bundle ./bundle.json --target http://127.0.0.1:2017 --dry-run
```

Review the reported counts, skips, errors and wallet chunks. Then stop and ask for approval.

After approval:

```bash
node migrate.mjs --bundle ./bundle.json --target http://127.0.0.1:2017
```

There is no Sub2API exporter in this repository. For Sub2API, build the same normalized bundle from the exported tables; the importer cannot read Sub2API directly.

Guardrails:

- The importer writes a state file under `private/evidence/` and is idempotent for providers, upstream models, platform models, routes, users and wallet credits. Reuse the same `--state` file only for reruns of this bundle against the same target. Use a separate working directory for each migration.
- API keys are reissued per user and written to a `0600` file. Deliver them through a secure channel; do not paste them into chat.
- A wallet adjustment of 1000 USD or more needs a second finance admin. Use `--max-adjust-usd 999` (default) to split; if the target has only one admin, split into multiple calls.
- There is no platform wallet or platform account to pre-fund; credit users directly with wallet adjustments. Old redeem codes are not imported; re-mint them as gift code batches in the console.

## Phase 3 — verify (do not skip)

Run all checks and record the evidence:

1. `GET /ready` returns HTTP 200 with `ready: true` and `provider_instances_active_total > 0`.
2. `GET /v1/models` lists every imported platform model.
3. One canary `POST /v1/chat/completions` per platform model returns 200 with a non-empty content.
4. Cross-protocol canaries: `/v1/messages` and Gemini `:generateContent` if those dialects are exposed.
5. `GET /api/v1/usage/logs` contains the canary rows.
6. `GET /api/v1/wallet` decreased by the charged amount; the call row has a price and settlement status.
7. Re-run the importer with `--dry-run`: zero new providers/models/routes/users, the same skipped set.
8. For every OAuth-only account, re-authorize upstream, obtain an API key and import that key. OAuth tokens themselves are not imported.

If any check fails, stop. Do not cut over.

## Phase 4 — cutover and rollback

1. Keep the source available for rollback, with writes frozen.
2. Change client base URLs, keys and model names during the maintenance window. Old keys do not work at the target.
3. Watch error rate, failure classes/cooldown state, usage rows and wallet statements for one billing cycle.
4. Rollback = switch clients back to the source. Hermes data does not need reverse migration; the source kept its history.
5. After the observation window, archive the source database and retire it.

## Acceptance checklist

- [ ] Inventory counts match the source (users, providers, models, keys, balances) or every difference is explained.
- [ ] No secret was printed, committed or sent to an unapproved channel.
- [ ] Dry run reviewed and approved.
- [ ] Import ran twice without duplicating providers/models/routes/wallet credits.
- [ ] Canary calls pass for every imported platform.
- [ ] Usage row and wallet delta verified.
- [ ] Key rotation plan exists and old keys are disabled at the source.
- [ ] Rollback path tested or documented.
- [ ] Remaining limitations documented for the owner.

## Do not

- Do not import API keys, password hashes, subscriptions, historical logs or payment records; they have no target representation.
- Do not set a global price that silently changes a customer’s bill. If groups had different prices, ask which single price is correct or duplicate platform models.
- Do not create a second Hermes writer.
- Do not expose the target’s data directory or master key files.
- Do not claim success from a dry run; success requires a real canary and a billing row.

## Output format

Report:

1. Source and target versions.
2. Inventory table and unmappable rows.
3. Normalization decisions (quota basis, price formula, group/subscription conversion).
4. Dry-run plan and approval.
5. Write-phase summary (created/skipped/errors).
6. Verification evidence (status codes, usage row, wallet delta; no secrets).
7. Cutover and rollback status.
8. Residual limitations and owner actions.
