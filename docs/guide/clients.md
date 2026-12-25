---
title: Connect a client
description: Base URLs and auth headers for the OpenAI SDK, Claude Code, Gemini SDK, Cursor and Cline. Use your platform model name as the model ID.
---

# Connect a client

Hermes Router exposes four ingress dialects. Use the one your client already speaks; you do not need a Hermes-specific SDK.

The model ID in every request is the **platform model name** you created in the console, not the upstream model ID.

Send inference to the **gateway**, not the static console. OpenAI uses `/v1`, Gemini `/v1beta`. Account and admin calls use `/api/v1` (for example `GET /api/v1/wallet` with a JWT); never prepend it to inference paths.

## OpenAI SDK

### Python

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:2017/v1",
    api_key="sk-…",
)

response = client.chat.completions.create(
    model="my-model",
    messages=[{"role": "user", "content": "Hello"}],
)
print(response.choices[0].message.content)
```

### Node.js

```js
import OpenAI from 'openai'

const client = new OpenAI({
  baseURL: 'http://127.0.0.1:2017/v1',
  apiKey: 'sk-…',
})

const response = await client.chat.completions.create({
  model: 'my-model',
  messages: [{ role: 'user', content: 'Hello' }],
})
console.log(response.choices[0].message.content)
```

### curl

```bash
curl http://127.0.0.1:2017/v1/chat/completions \
  -H "Authorization: Bearer sk-…" \
  -H "Content-Type: application/json" \
  -d '{"model":"my-model","messages":[{"role":"user","content":"Hello"}]}'
```

## Claude Code

Claude Code speaks Anthropic Messages. Point it at the gateway root, **not** `/v1/messages`:

```bash
export ANTHROPIC_BASE_URL="http://127.0.0.1:2017"
export ANTHROPIC_AUTH_TOKEN="sk-…"
export ANTHROPIC_MODEL="my-model"
claude
```

The SDK appends `/v1/messages` itself. Hermes accepts the key through `Authorization: Bearer`, `x-api-key` or `x-goog-api-key`; all three reach the same auth chain.

If your deployment only declares the OpenAI protocol on the upstream, leave `protocol_conversion_enabled` on (it is the default). Hermes converts the Anthropic request to the upstream dialect; features the target cannot carry are rejected explicitly instead of being dropped silently.

## Gemini SDK

Point the SDK at the gateway origin, not a `/v1beta` path:

```bash
export GOOGLE_GEMINI_BASE_URL="http://127.0.0.1:2017"
export GEMINI_API_KEY="sk-…"
```

Streaming uses the native path and requires `alt=sse`:

```bash
curl "http://127.0.0.1:2017/v1beta/models/my-model:streamGenerateContent?alt=sse" \
  -H "x-goog-api-key: sk-…" \
  -H "Content-Type: application/json" \
  -d '{"contents":[{"role":"user","parts":[{"text":"Hello"}]}]}'
```

Without `alt=sse`, the non-streaming response is a JSON array. The `countTokens` endpoint is `:countTokens`; it counts natively when the upstream supports it, falls back to an estimate otherwise, and is not billed.

## Cursor, Cline and other OpenAI-compatible clients

Use the OpenAI-compatible provider settings:

| Field | Value |
|---|---|
| Base URL | `http://127.0.0.1:2017/v1` |
| API key | `sk-…` |
| Model | your platform model name |

If the client asks for an “OpenAI API base” and appends `/chat/completions`, the URL above is correct. If it appends `/v1/chat/completions` itself, use `http://127.0.0.1:2017`.

## Model discovery

```bash
curl http://127.0.0.1:2017/v1/models
```

In the development console, switch the public `/models` page between cards and a table manually. This changes presentation, not API results.

`/v1/models` returns only **active platform models with at least one routable leg**. Depending on the `models_public` setting, it may require a key.

## Common mistakes

| Mistake | Fix |
|---|---|
| Using the upstream model ID | Use the platform model name. |
| Base URL ends in `/v1` for Anthropic or Gemini | Use the gateway origin; the client appends the protocol path. |
| Sending `sk-…` to a management API | API keys work on `/v1/*`, `/v1beta/*` and usage/catalog routes; management uses JWT sessions. |
| Expecting per-key model allowlists | Hermes keys do not carry model or IP allowlists; those are not implemented. |
| Expecting subscription plans | There is no subscription domain; use the wallet, gift codes and quota cards. |

## Next

- [Quickstart](./quickstart.md) — create the provider, model and key first.
- [Billing](../concepts/billing.md) — what the request costs and when it settles.
