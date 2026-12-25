---
title: API surface
description: Ingress endpoints, auth headers, error envelopes and the core admin endpoints used for provisioning and migration.
---

# API surface

The gateway binds `0.0.0.0:2017` by default; loopback clients use `http://127.0.0.1:2017`. Inference uses `/v1` and `/v1beta`; account and admin operations use `/api/v1`.

## Inference ingress

| Method and path | Dialect | Auth |
|---|---|---|
| `POST /v1/chat/completions` | OpenAI Chat Completions | JWT or `sk-` key |
| `POST /v1/responses` | OpenAI Responses | JWT or key |
| `POST /v1/messages` | Anthropic Messages | JWT or key |
| `POST /v1/messages/count_tokens` | Anthropic token count (not billed) | JWT or key |
| `POST /v1beta/models/{model}:generateContent` | Gemini | JWT or key |
| `POST /v1beta/models/{model}:streamGenerateContent?alt=sse` | Gemini SSE | JWT or key |
| `POST /v1beta/models/{model}:countTokens` | Gemini token count (not billed) | JWT or key |

Media and task endpoints: `/v1/images/generations`, `/v1/images/edits`, `/v1/embeddings`, `/v1/audio/speech`, `/v1/audio/transcriptions`, `/v1/audio/translations`, `/v1/rerank`, `/v1/videos`, `/v1/videos/{id}`, `/v1/videos/{id}/content`.

Model and balance views:

| Method and path | Purpose |
|---|---|
| `GET /v1/models` | Active platform models with at least one routable leg |
| `GET /v1/balance` | Anthropic-shaped balance view |
| `GET /v1/dashboard/billing/subscription` | OpenAI-shaped subscription/limit view |
| `GET /v1/dashboard/billing/credit_grants` | OpenAI-shaped grant view |

`/v1/models` returns the **platform model name**, not the upstream ID. It is public by default (`models_public`) and requires a key when that switch is off.

## Auth headers

| Header | Accepted value |
|---|---|
| `Authorization: Bearer …` | JWT access token or `sk-` key |
| `x-api-key: …` | JWT or `sk-` key |
| `x-goog-api-key: …` | JWT or `sk-` key |
| `?key=…` | Gemini-compatible, but the value can appear in access logs; prefer a header |

`sk-` keys are accepted on `/v1/*`, `/v1beta/*` and on usage/catalog routes that use GatewayAuth. Account and admin management require a JWT. Every response carries an `x-request-id` header; usage and decision views can be joined on it.

## Error envelopes

OpenAI-style:

```json
{
  "error": {
    "message": "The model is not available.",
    "type": "invalid_request_error",
    "param": "model",
    "code": "model_not_found"
  }
}
```

Anthropic-style:

```json
{
  "type": "error",
  "error": {
    "type": "invalid_request_error",
    "message": "The model is not available.",
    "code": "model_not_found"
  }
}
```

Gemini errors use the Google RPC envelope for both streaming and non-streaming responses. Clients can branch on the HTTP status; the stable gateway code is in `details[0].reason`.

Common stable codes:

| HTTP | Code | Meaning |
|---|---|---|
| 400 | `invalid_payload` | The upstream rejected a structurally valid request body. Malformed JSON has no `code`. |
| 400 | `unsupported_parameter` | The selected upstream cannot carry a requested parameter. |
| 401 | `invalid_api_key` | Missing or unknown key. |
| 401 | `api_key_disabled` | The key exists but is disabled. |
| 402 | `insufficient_balance` | The wallet balance is below the request's required amount. |
| 404 | `model_not_found` | No platform model row with that name. An inactive model returns `503 model_withdrawn`; an unrouted model returns a 503 code. |
| 404 | `protocol_disabled` | The ingress protocol is disabled. |
| 422 | `modality_unsupported` | The target dialect cannot represent the requested modality. |
| 429 | `rate_limit_exceeded` | A protection limit was hit. |
| 429 | `provider_capacity_exhausted` / `provider_credential_cooling` | Capacity is exhausted or the credential is cooling; includes `Retry-After`. |
| 502 | `upstream_transport` | The upstream connection, response or driver request build failed. |
| 503 | `no_available_upstream` | No route or credential can serve the request. |
| 503 | `credential_unavailable` | No usable credential exists for the provider (for example all rows are disabled). |
| 503 | `upstream_quota_exhausted` | The upstream rejected the account for quota reasons. |
| 503 | `model_withdrawn` | The platform model is not active. |
| 503 | `db_busy` / `db_unavailable` | Database write contention or unavailability. |

Upstream status codes and error bodies are not passed through verbatim. The client sees a gateway-built envelope in the ingress dialect.

## Core admin endpoints

| Method and path | Purpose |
|---|---|
| `POST /api/v1/admin/provider-instances` | Create a provider (driver, base URL, endpoints, protocols). |
| `POST /api/v1/admin/provider-instances/{id}/credentials` | Add a credential; validates against the upstream. |
| `POST /api/v1/admin/provider-instances/{id}/models` | Add one upstream model (`vendor_model_id`). |
| `POST /api/v1/admin/provider-instances/{id}/catalog` | Pull the upstream `/models` list and upsert it. |
| `POST /api/v1/admin/provider-instances/{id}/catalog/bind` | Import selected upstream model IDs. |
| `POST /api/v1/admin/physical-models/batch` | Batch-create upstream models (legacy channel ID path). |
| `POST /api/v1/admin/virtual-models` | Create a platform model with prices and multipliers. |
| `POST /api/v1/admin/virtual-models/{id}/routes` | Link a platform model to an upstream model. |
| `POST /api/v1/admin/users` | Create a user. |
| `POST /api/v1/admin/users/{id}/wallet/adjust` | Adjust a wallet in USD; ≥1000 needs a second finance admin. |
| `POST /api/v1/admin/mint-requests/{id}/approve` | Second finance admin approves a large wallet adjustment. |
| `POST /api/v1/admin/marketing/codes` | Create a gift code batch. |
| `POST /api/v1/keys` | Create a user API key (the user’s own JWT only). The prefix defaults to `sk` (`api_key_prefix`). |
| `POST /api/v1/admin/backup` | Download a consistent SQLite snapshot. |
| `GET /health`, `GET /ready`, `GET /metrics` | Operations surface. |

Use `/health` for liveness only. For readiness, require a successful `GET /ready` and JSON `ready: true`: a stopped usage writer can produce HTTP 200 with `ready: false`.

## List notifications (development, not 0.0.4)

- `GET /api/v1/events/{topic}`
- `GET /api/v1/admin/events/{topic}`
- `topic`: `calls`, `wallet`, `credentials`

Use `Authorization: Bearer <JWT>` for your own lists or an admin JWT for admin lists. Only the admin `credentials` stream accepts an optional `instance_uid` filter. SSE `ready` and `change` events are minimal notifications: refetch the affected list, not details. They do not carry full records or inference tokens.

The retired `POST /api/v1/admin/channels` path returns `405`. Use `provider-instances` for new work; the legacy `channels` endpoints remain for channel-ID batch operations and health snapshots.

The repository also ships [`docs/API.md`](https://github.com/lioisme/hermes-router/blob/main/docs/API.md) as a companion. When a companion page and the route assembly disagree, the code is authoritative. This page lists the endpoints most relevant to integration.

## Next

- [Bundled drivers](./drivers.md) — the 5 first-party and 17 public vendor driver crates.
- [Migrate from NewAPI](../migrate/newapi.md) — these endpoints in a real sequence.
