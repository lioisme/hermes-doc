---
title: API 面
description: 入口端点、鉴权头、错误信封，以及用于开通与迁移的核心管理端点。
---

# API 面

网关默认绑定 `0.0.0.0:2017`；本机客户端使用 `http://127.0.0.1:2017`。推理走 `/v1` 与 `/v1beta`；账户与管理操作走 `/api/v1`。

## 推理入口

| 方法与路径 | 方言 | 鉴权 |
|---|---|---|
| `POST /v1/chat/completions` | OpenAI Chat Completions | JWT 或 `sk-` 密钥 |
| `POST /v1/responses` | OpenAI Responses | JWT 或密钥 |
| `POST /v1/messages` | Anthropic Messages | JWT 或密钥 |
| `POST /v1/messages/count_tokens` | Anthropic token 计数（不计费） | JWT 或密钥 |
| `POST /v1beta/models/{model}:generateContent` | Gemini | JWT 或密钥 |
| `POST /v1beta/models/{model}:streamGenerateContent?alt=sse` | Gemini SSE | JWT 或密钥 |
| `POST /v1beta/models/{model}:countTokens` | Gemini token 计数（不计费） | JWT 或密钥 |

媒体与任务端点：`/v1/images/generations`、`/v1/images/edits`、`/v1/embeddings`、`/v1/audio/speech`、`/v1/audio/transcriptions`、`/v1/audio/translations`、`/v1/rerank`、`/v1/videos`、`/v1/videos/{id}`、`/v1/videos/{id}/content`。

模型与余额视图：

| 方法与路径 | 用途 |
|---|---|
| `GET /v1/models` | 启用且至少有一条可服务分流腿的平台模型 |
| `GET /v1/balance` | Anthropic 形状的余额视图 |
| `GET /v1/dashboard/billing/subscription` | OpenAI 形状的额度视图 |
| `GET /v1/dashboard/billing/credit_grants` | OpenAI 形状的授予视图 |

`/v1/models` 返回**平台模型名**，不是上游 ID。它默认公开（`models_public`），开关关闭时需要密钥。

## 鉴权头

| 头 | 接受的值 |
|---|---|
| `Authorization: Bearer …` | JWT access token 或 `sk-` 密钥 |
| `x-api-key: …` | JWT 或 `sk-` 密钥 |
| `x-goog-api-key: …` | JWT 或 `sk-` 密钥 |
| `?key=…` | Gemini 兼容；值可能进访问日志，优先用头 |

`sk-` 密钥可用于 `/v1/*`、`/v1beta/*`，以及使用 GatewayAuth 的用量/目录路由；账户与管理路径需要 JWT。每个响应都带 `x-request-id`，用量与决策视图可按它关联。

## 错误信封

OpenAI 风格：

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

Anthropic 风格：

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

Gemini 的流式与非流式错误都使用 Google RPC 信封；客户端可按 HTTP 状态分支，稳定网关错误码在 `details[0].reason`。

常见稳定码：

| HTTP | 码 | 含义 |
|---|---|---|
| 400 | `invalid_payload` | 上游拒绝了结构有效的请求体。无法解析的 JSON 没有 `code`。 |
| 400 | `unsupported_parameter` | 选中的上游无法承载请求参数。 |
| 401 | `invalid_api_key` | 密钥缺失或未知。 |
| 401 | `api_key_disabled` | 密钥存在但已停用。 |
| 402 | `insufficient_balance` | 钱包余额低于请求所需金额。 |
| 404 | `model_not_found` | 没有该名称的平台模型。未启用的模型返回 `503 model_withdrawn`；没有分流腿的模型返回 503 错误码。 |
| 404 | `protocol_disabled` | 入口协议已禁用。 |
| 422 | `modality_unsupported` | 目标方言无法表达请求的多模态。 |
| 429 | `rate_limit_exceeded` | 触发保护性限流。 |
| 429 | `provider_capacity_exhausted` / `provider_credential_cooling` | 容量耗尽或凭证冷却中；带 `Retry-After`。 |
| 502 | `upstream_transport` | 上游连接、响应或驱动构建请求失败。 |
| 503 | `no_available_upstream` | 没有可服务请求的路由或凭证。 |
| 503 | `credential_unavailable` | 提供商没有可用凭证（例如全部行停用）。 |
| 503 | `upstream_quota_exhausted` | 上游因额度拒绝账号。 |
| 503 | `model_withdrawn` | 平台模型未启用。 |
| 503 | `db_busy` / `db_unavailable` | 数据库写竞争或不可用。 |

上游状态码与错误体不会原样透传。客户端看到的是网关按入口方言重建的信封。

## 核心管理端点

| 方法与路径 | 用途 |
|---|---|
| `POST /api/v1/admin/provider-instances` | 创建提供商（驱动、Base URL、接入点、协议）。 |
| `POST /api/v1/admin/provider-instances/{id}/credentials` | 添加上游凭证；会做上游校验。 |
| `POST /api/v1/admin/provider-instances/{id}/models` | 添加一个上游模型（`vendor_model_id`）。 |
| `POST /api/v1/admin/provider-instances/{id}/catalog` | 拉取上游 `/models` 并 upsert。 |
| `POST /api/v1/admin/provider-instances/{id}/catalog/bind` | 导入选中的上游模型 ID。 |
| `POST /api/v1/admin/physical-models/batch` | 批量建上游模型（旧 channel ID 路径）。 |
| `POST /api/v1/admin/virtual-models` | 创建平台模型，带价格与倍率。 |
| `POST /api/v1/admin/virtual-models/{id}/routes` | 把平台模型接到上游模型。 |
| `POST /api/v1/admin/users` | 创建用户。 |
| `POST /api/v1/admin/users/{id}/wallet/adjust` | 以 USD 调整钱包；≥1000 需第二财务管理员。 |
| `POST /api/v1/admin/mint-requests/{id}/approve` | 第二名财务管理员批准大额钱包调整。 |
| `POST /api/v1/admin/marketing/codes` | 创建兑换码批次。 |
| `POST /api/v1/keys` | 创建用户 API 密钥（仅用户本人 JWT）。前缀默认 `sk`（`api_key_prefix`）。 |
| `POST /api/v1/admin/backup` | 下载一致的 SQLite 快照。 |
| `GET /health`、`GET /ready`、`GET /metrics` | 运维面。 |

`/health` 仅检查存活。就绪须同时满足 `GET /ready` 成功且 JSON 中 `ready: true`；用量写入器停止时可能返回 HTTP 200 和 `ready: false`。

## 列表通知（开发版，非 0.0.4）

- `GET /api/v1/events/{topic}`
- `GET /api/v1/admin/events/{topic}`
- `topic`: `calls`, `wallet`, `credentials`

个人列表用 `Authorization: Bearer <JWT>`，管理列表须管理员 JWT。仅管理端 `credentials` 流可选 `instance_uid` 过滤。SSE 的 `ready` 和 `change` 只发最小通知；按需重取对应列表，不刷新详情，也不传完整记录或推理内容。

已退役的 `POST /api/v1/admin/channels` 返回 `405`。新工作用 `provider-instances`；旧的 `channels` 端点只保留给按 channel ID 的批量操作与健康快照。

仓库还提供 [`docs/API.md`](https://github.com/lioisme/hermes-router/blob/main/docs/API.md) 作为配套文档。若配套文档与路由装配不一致，以代码为准。本页只列集成最相关的端点。

## 下一步

- [随包驱动](./drivers.md) — 5 个第一方与 17 个公开厂商驱动 crate。
- [从 NewAPI 迁移](../migrate/newapi.md) — 这些端点的真实执行序列。
