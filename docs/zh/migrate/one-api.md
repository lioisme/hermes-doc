---
title: 从 one-api 迁移
description: one-api 与 NewAPI 同源；复用 NewAPI 映射，再补一份关键差异清单。
---

# 从 one-api 迁移

one-api 与 NewAPI 共享同一套核心概念：渠道、令牌、用户、配额、模型倍率与兑换码。[NewAPI 迁移指南](./newapi.md)是完整流程；本页只列会改变命令或映射的差异。

## 简短清单

1. **确认分支与版本。** NewAPI 有 one-api 没有的字段（`model_mapping`、多 Key 渠道、分组）。导出前先读源 schema。
2. **导出 users、channels、tokens、options 与兑换码。** 导出期间源站保持只读。
3. **把 OpenAI 兼容 Base URL 归一成 `/v1`。** one-api 常只存 `https://host`；Hermes 会追加 `/chat/completions`。
4. **按源站 `QuotaPerUnit` 换算配额。** 常见默认是 500,000 quota = 1 USD；以实际配置为准。
5. **把倍率换算成 USD / 1M tokens。** 用源站自己的倍率基准；改过基准就不要盲套默认 `×2`。
6. **重发 API 密钥。** one-api 的 token 值不能导入；客户端需要新 `sk-` 密钥。
7. **用临时密码迁移用户。** 密码哈希不能导入。
8. **把渠道优先级/权重映射到分流腿。** one-api 按渠道生效；Hermes 按平台模型的分流腿生效。
9. **放弃没有等价物的东西。** 分组路由/定价、每令牌额度、模型白名单、IP 白名单、令牌过期与订阅都没有 Hermes 等价物。
10. **切换前用金丝雀、用量行与钱包差额验证。**

## 与 NewAPI 的差异

| 领域 | one-api | Hermes 后果 |
|---|---|---|
| 模型映射 | 通常没有或有限 | 每个公开名称建一个平台模型，并显式接分流腿。 |
| 多 Key 渠道 | 不是一等概念 | 每把 Key 一枚凭证；默认 credential-major。 |
| 定价 | 全局模型倍率 | 每个平台模型一个全局价；分组定价丢失。 |
| 令牌限制 | 可能有每令牌额度/模型/IP 限制 | 没有每密钥限制；用钱包余额与启停。 |
| 协议覆盖 | 以 OpenAI 兼容为主 | 用 `custom` + `openai-completions`；上游真支持时才加 Anthropic/Gemini 腿。 |
| 管理 API | 路径相似但版本不同 | 不要照抄 NewAPI 调用；对照你的分支路由。 |

## 执行

按[NewAPI 方案 A](./newapi.md#option-a-normalized-bundle-importer-recommended)

随附的导出器仅针对 NewAPI，默认写入 `"source": "newapi"`。将 bundle 的 `source` 设为 `one-api`。仅当 bundle 未提供来源时，`--source one-api` 才生效。

将[导入器](/tools/migrate.mjs)下载到当前工作目录。

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node migrate.mjs \
  --source one-api \
  --bundle ./oneapi-bundle.json \
  --target http://127.0.0.1:2017 \
  --dry-run
```

## 验证

与 NewAPI 相同的检查：

- `GET /ready` → HTTP 200, `ready: true`, `provider_instances_active_total > 0`.
- `/v1/models` 包含导入的名称；
- 一个 chat 金丝雀返回 200；
- `/api/v1/usage/logs` 有该行；
- 钱包减少实扣金额；
- dry-run 重跑零新增。

## 限制

与 NewAPI 相同：不能导入密钥/密码，没有分组/订阅，没有每密钥额度，不能通过 API 设置 `cache_write_price`，只支持单实例，单笔 ≥1000 USD 调账需要第二财务管理员。

## 下一步

- [从 NewAPI 迁移](./newapi.md) — 完整映射与 curl 序列。
- [计费与钱包](../concepts/billing.md) — 配额换算与账本行为。
