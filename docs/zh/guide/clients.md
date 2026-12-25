---
title: 接入客户端
description: OpenAI SDK、Claude Code、Gemini SDK、Cursor 与 Cline 的 Base URL 与鉴权头。请求里的模型名填平台模型名。
---

# 接入客户端

Hermes Router 提供四种入口方言。客户端原来说什么协议，就继续说什么协议；不需要 Hermes 专用 SDK。

每个请求里的模型 ID 都是你在控制台创建的**平台模型名**，不是上游模型 ID。

推理请求应发到**网关**，而非静态控制台。OpenAI 走 `/v1`，Gemini 走 `/v1beta`。账户与管理接口走 `/api/v1`（如用 JWT 访问 `GET /api/v1/wallet`），不要给推理路径加此前缀。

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

Claude Code 说 Anthropic Messages。把地址指向网关根路径，**不要**带 `/v1/messages`：

```bash
export ANTHROPIC_BASE_URL="http://127.0.0.1:2017"
export ANTHROPIC_AUTH_TOKEN="sk-…"
export ANTHROPIC_MODEL="my-model"
claude
```

SDK 自己会追加 `/v1/messages`。Hermes 接受 `Authorization: Bearer`、`x-api-key` 或 `x-goog-api-key`，三种走同一条鉴权链。

如果上游只声明了 OpenAI 协议，保持 `protocol_conversion_enabled` 开启（默认开启）。Hermes 会把 Anthropic 请求转换成上游方言；目标承载不了的字段会显式拒绝，不会被静默丢弃。

## Gemini SDK

把 SDK 指向网关 origin，不要带 `/v1beta` 路径：

```bash
export GOOGLE_GEMINI_BASE_URL="http://127.0.0.1:2017"
export GEMINI_API_KEY="sk-…"
```

流式使用原生路径，并且必须带 `alt=sse`：

```bash
curl "http://127.0.0.1:2017/v1beta/models/my-model:streamGenerateContent?alt=sse" \
  -H "x-goog-api-key: sk-…" \
  -H "Content-Type: application/json" \
  -d '{"contents":[{"role":"user","parts":[{"text":"Hello"}]}]}'
```

不带 `alt=sse` 时，非流式响应是一个 JSON 数组。`countTokens` 端点是 `:countTokens`；上游支持时用原生计数，否则回退估算；不计费。

## Cursor、Cline 等 OpenAI 兼容客户端

使用 OpenAI 兼容提供商设置：

| 字段 | 值 |
|---|---|
| Base URL | `http://127.0.0.1:2017/v1` |
| API 密钥 | `sk-…` |
| 模型 | 你的平台模型名 |

如果客户端要求「OpenAI API Base」并自己追加 `/chat/completions`，上面的 URL 正确。如果它自己追加 `/v1/chat/completions`，则填 `http://127.0.0.1:2017`。

## 发现模型

```bash
curl http://127.0.0.1:2017/v1/models
```

开发版控制台的公开 `/models` 页可手动切换卡片与表格，不改变 API 返回值。

`/v1/models` 只返回**启用且至少有一条可服务分流腿**的平台模型。根据 `models_public` 开关，可能需要密钥。

## 常见错误

| 错误 | 修正 |
|---|---|
| 使用了上游模型 ID | 用平台模型名。 |
| Anthropic/Gemini 的 Base URL 带了 `/v1` | 用网关 origin；协议路径由客户端追加。 |
| 把 `sk-…` 发给管理 API | API 密钥可用于 `/v1/*`、`/v1beta/*` 与用量/目录路由；管理面用 JWT 会话。 |
| 期待每密钥的模型白名单 | Hermes 密钥不带模型/IP 白名单；未实现。 |
| 期待订阅套餐 | 没有订阅域；用钱包与兑换码。 |

## 下一步

- [快速开始](./quickstart.md) — 先创建提供商、模型与密钥。
- [计费与钱包](../concepts/billing.md) — 请求花多少、何时结算。
