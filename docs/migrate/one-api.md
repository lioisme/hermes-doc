---
title: Migrate from one-api
description: one-api and NewAPI share a lineage; reuse the NewAPI mapping with a short checklist for the differences that matter.
---

# Migrate from one-api

one-api and NewAPI share the same core concepts: channels, tokens, users, quota, model ratios and redeem codes. The [NewAPI migration guide](./newapi.md) is the full procedure; this page lists the differences that change a command or a mapping.

## Short checklist

1. **Confirm the fork and version.** NewAPI adds fields that one-api does not have (`model_mapping`, multi-key channels, groups). Read the source schema before you export.
2. **Export users, channels, tokens, options and redeem codes.** Keep the source read-only during the export.
3. **Normalize OpenAI-compatible base URLs to `/v1`.** one-api often stores `https://host` without `/v1`; Hermes appends `/chat/completions`.
4. **Convert quota with the source’s `QuotaPerUnit`.** The common default is 500,000 quota = 1 USD; verify it.
5. **Convert ratios to USD per 1M tokens.** Use the source’s own ratio basis; do not assume the default `×2` if the deployment changed it.
6. **Reissue API keys.** one-api token values cannot be imported; clients need new `sk-` keys.
7. **Convert users with temporary passwords.** Password hashes are not importable.
8. **Map channel priority/weight to route legs.** one-api applies them per channel; Hermes applies them per platform model route.
9. **Drop what has no equivalent.** Group-based routing/pricing, per-token quota, model allowlists, IP allowlists, token expiry and subscriptions have no Hermes equivalent.
10. **Verify with a canary, usage row and wallet delta** before cutover.

## Differences from NewAPI

| Area | one-api | Hermes consequence |
|---|---|---|
| Model mapping | Usually absent or limited | Create one platform model per public name and route it explicitly. |
| Multi-key channels | Not a first-class concept | Create one credential per key; route-through is credential-major by default. |
| Pricing | Global model ratios | One global price per platform model; group pricing is lost. |
| Token limits | Per-token quota/model/IP limits may exist | No per-key limits; use wallet balance and key enable/disable. |
| Protocol coverage | Mostly OpenAI-compatible | Use `custom` with `openai-completions`; add Anthropic/Gemini legs only if the upstream truly supports them. |
| Admin API | Similar paths, different versions | Do not copy NewAPI calls blindly; verify against your fork’s routes. |

## Run it

Follow [NewAPI → Option A](./newapi.md#option-a-normalized-bundle-importer-recommended). The shipped exporter is NewAPI-specific and writes `"source": "newapi"`; to keep one-api provenance in the report, set the bundle’s `source` field or pass `--source one-api` (a label only). The importer treats one-api and NewAPI the same after normalization.

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node scripts/migrate.mjs \
  --source one-api \
  --bundle ./oneapi-bundle.json \
  --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" \
  --admin-pass "$HERMES_ADMIN_PASSWORD" \
  --dry-run
```

## Verification

Use the same checks as NewAPI:

- `/ready` with a non-zero provider count,
- `/v1/models` contains the imported names,
- a chat canary returns 200,
- `/api/v1/usage/logs` has the row,
- the wallet decreased by the charged amount,
- a dry-run rerun reports zero new rows.

## Limits

The limits are the same as NewAPI: no key/password import, no groups/subscriptions, no per-key quota, no `cache_write_price` through the API, one supported instance, and ≥1000 USD wallet adjustments need a second finance admin.

## Next

- [From NewAPI](./newapi.md) — the full mapping and curl sequence.
- [Billing & wallet](../concepts/billing.md) — quota conversion and settlement behavior.
