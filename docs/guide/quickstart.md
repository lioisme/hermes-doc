---
title: Quickstart
description: Run Hermes Router with Docker, create the first administrator, add a provider and a model, issue an API key, and make your first billed request in about five minutes.
---

# Quickstart

This walkthrough starts from an empty data directory and ends with a billed `chat/completions` call. It assumes Docker. If you use a release binary, the steps are identical after you start the process.

## Before you start

- Docker, or a release binary for your platform.
- Port `2017` free on the host.
- An upstream provider base URL and API key. Any OpenAI-compatible provider works; the built-in `agnes` driver is used in the examples.
- No environment variables are required. The master key and JWT key are created on first start; the database must be created once with `migrate`.

## 1. Run the gateway

```bash
docker volume create hermes-router-data
docker run --rm -v hermes-router-data:/data ghcr.io/lioisme/hermes-router:latest migrate
docker run -d --name hermes-router \
  -p 127.0.0.1:2017:2017 -v hermes-router-data:/data \
  ghcr.io/lioisme/hermes-router:latest
```

Open `http://127.0.0.1:2017`. The embedded console uses the gateway origin. You can also [host hermes-web separately](./configure.md). For a binary install, run `./hermes-router migrate` before `./hermes-router` in the same directory.

Check readiness when the container starts:

```bash
curl -fsS http://127.0.0.1:2017/ready
```

Use `/health` for liveness only. For readiness, require a successful `GET /ready` and JSON `ready: true`: a stopped usage writer can produce HTTP 200 with `ready: false`.

## 2. Register the first account

Choose **Register** in the console. The **first registered user becomes the administrator** (`super_admin`). Later registrations are ordinary users.

There is no default password and no seeded account. If email is enabled by default, the form asks for an email address; email verification is off by default.

::: warning Keep this account safe
The initial administrator cannot be deleted or disabled through the console. There is no second-admin API; see the [FAQ](./../reference/faq.md#can-i-have-more-than-one-administrator) before you plan a team.
:::

## 3. Create the route

In the console, work from the top of the chain down:

1. **Provider** — a provider instance: display name, driver, base URL and one or more credentials.
2. **Upstream model** — the model ID that is sent to that provider (for example `agnes-2.0-flash`). The console can pull the provider's `/models` list instead of typing it.
3. **Platform model** — the model name your callers will use (for example `my-model`), with input, output and cache prices in USD per 1M tokens.
4. **Routing rule** — connect the platform model to one or more upstream models, with weight and priority.
5. **Wallet** — credit the account with an admin wallet adjustment or issue a gift code for the user.
6. **API key** — open **API Keys**, create a key and copy it. The full value is returned at creation and its owner can reveal it later.

For a first run, all of this can live in one provider, one upstream model, one platform model and one route.

## 4. Make the call

```bash
curl http://127.0.0.1:2017/v1/chat/completions \
  -H "Authorization: Bearer sk-…" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "my-model",
    "messages": [{ "role": "user", "content": "Hello!" }]
  }'
```

Any OpenAI SDK works: set `base_url` to `http://127.0.0.1:2017/v1` and use the `sk-…` key.

## 5. Verify the bill

Open **Billing** in the console. The call should appear with its platform model, key, token counts, price and settlement status.

The wallet balance should decrease by the charged amount. If the balance was zero, the request is rejected before an upstream call; if the balance runs out mid-flight, the difference is recorded as a receivable instead of silently disappearing.

## Troubleshooting

| Symptom | Usually means |
|---|---|
| `model_not_found` | No platform model has that name. Inactive models return `503 model_withdrawn`; unrouted models return a 503 code. |
| `no_available_upstream` | No route leg or credential can serve the request: disabled credentials, process-local cooldown or capacity exhausted. |
| `insufficient_balance` | The wallet has no available balance to cover the request estimate. |
| `invalid_api_key` | The key is missing or unknown. A disabled key returns `api_key_disabled`. |
| 401 on a management page | API keys work on `/v1/*`, `/v1beta/*` and usage/catalog routes; management needs a JWT session. |

## Next

- [Connect a client](./clients.md) — Claude Code, Gemini SDK, Cursor and more.
- [Configuration](./configure.md) — ports, data directory, secrets and proxies.
- [Billing](../concepts/billing.md) — how request-final settlement and wallet statements work.
