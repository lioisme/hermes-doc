---
title: 快速开始
description: 用 Docker 启动 Hermes Router，注册首个管理员，添加提供商与模型，签发 API 密钥，并在五分钟内发出第一个计费请求。
---

# 快速开始

本教程从空数据目录开始，到一次真实计费的 `chat/completions` 调用结束。以下假设使用 Docker；如果用 release 二进制，启动之后步骤相同。

## 开始之前

- Docker，或对应平台的 release 二进制。
- 主机上的 `2017` 端口空闲。
- 一个上游提供商的 Base URL 与 API 密钥。任何 OpenAI 兼容上游都可以；示例使用内置 `agnes` 驱动。
- 不需要环境变量。主密钥与 JWT 密钥会自动生成；数据库需在首次启动前用 `migrate` 创建一次。

## 1. 运行网关

```bash
docker volume create hermes-router-data
docker run --rm -v hermes-router-data:/data ghcr.io/lioisme/hermes-router:latest migrate
docker run -d --name hermes-router \
  -p 127.0.0.1:2017:2017 -v hermes-router-data:/data \
  ghcr.io/lioisme/hermes-router:latest
```

打开 `http://127.0.0.1:2017`。内嵌控制台默认同源，也可[独立部署 hermes-web](./configure.md)。若使用二进制，先执行 `./hermes-router migrate`，再在同一目录启动 `./hermes-router`。

启动后检查就绪状态：

```bash
curl -fsS http://127.0.0.1:2017/ready
```

`/health` 仅检查存活。就绪须同时满足 `GET /ready` 成功且 JSON 中 `ready: true`；用量写入器停止时可能返回 HTTP 200 和 `ready: false`。

## 2. 注册第一个账号

在控制台选择**注册**。**首个注册用户会成为管理员**（`super_admin`），之后的注册都是普通用户。

没有默认密码，也没有预置账号。邮箱默认开启，所以表单会要求邮箱；邮箱验证默认关闭。

::: warning 保护好这个账号
初始管理员不能在控制台删除或停用。系统没有新增第二个管理员的 API；团队使用前请先读[常见问题](../reference/faq.md#can-i-have-more-than-one-administrator)。
:::

## 3. 创建路由

在控制台里，从上到下走一遍：

1. **提供商** — 一个提供商实例：显示名、驱动、Base URL 与一枚或多枚凭证。
2. **上游模型** — 发往该提供商的模型 ID（例如 `agnes-2.0-flash`）。控制台可以直接拉取上游 `/models` 列表，不必手打。
3. **平台模型** — 调用方看到的模型名（例如 `my-model`），并填写输入、输出、缓存三个价格（USD / 1M tokens）。
4. **分流规则** — 把平台模型接到一个或多个上游模型，设置权重与优先级。
5. **钱包** — 用管理员钱包调整给账户充值，或发放兑换码。
6. **API 密钥** — 打开 **API 密钥**，创建密钥并复制。完整值在创建时返回，本人可稍后回看。

第一次跑通只需要一个提供商、一个上游模型、一个平台模型和一条分流规则。

## 4. 发起调用

```bash
curl http://127.0.0.1:2017/v1/chat/completions \
  -H "Authorization: Bearer sk-…" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "my-model",
    "messages": [{ "role": "user", "content": "Hello!" }]
  }'
```

任意 OpenAI SDK 都可以：把 `base_url` 设为 `http://127.0.0.1:2017/v1`，使用 `sk-…`。

## 5. 核对账单

打开控制台的**账单**。这次调用应该出现在用量明细里，带平台模型、API 密钥、token 数、价格与结算状态。

钱包余额应该减少实扣金额。余额为零时，请求在上游调用之前就会被拒绝；如果调用途中余额不够，差额会落成应收，而不是悄悄消失。

## 排查

| 现象 | 通常意味着 |
|---|---|
| `model_not_found` | 没有该名称的平台模型。未启用的模型返回 `503 model_withdrawn`；没有分流腿的模型返回 503 错误码。 |
| `no_available_upstream` | 没有分流腿或凭证能服务请求：凭证停用、进程内冷却或容量耗尽。 |
| `insufficient_balance` | 钱包余额不足以覆盖请求预估。 |
| `invalid_api_key` | 密钥缺失或未知。被停用的密钥返回 `api_key_disabled`。 |
| 管理页返回 401 | API 密钥可用于 `/v1/*`、`/v1beta/*` 与用量/目录路由；管理面需要 JWT 会话。 |

## 下一步

- [接入客户端](./clients.md) — Claude Code、Gemini SDK、Cursor 等。
- [配置](./configure.md) — 端口、数据目录、密钥与代理。
- [计费与钱包](../concepts/billing.md) — 请求末结算与钱包流水。
