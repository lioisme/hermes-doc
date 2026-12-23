---
title: 从 Sub2API 迁移
description: 把 Sub2API 的订阅账号、API 密钥、余额与渠道定价映射到 Hermes Router；哪些不能导入、权益如何折算，全部讲清。
---

# 从 Sub2API 迁移

Sub2API（`Wei-Shaw/sub2api`）与 NewAPI 形状不同。它的 **accounts** 是上游订阅凭证，**channels** 是定价分组，**subscriptions** 是有时限的权益。Hermes 有提供商、凭证、平台模型与钱包——没有 accounts、groups 或 plans。

以下映射基于本仓库的 Sub2API **v0.2.27** 供体 schema（`third_party/donors/sub2api/backend/migrations/001_init.sql`、`003_subscription.sql`、`081_create_channels.sql`）。请对照你实际运行的版本复核。

## 能映射什么

| Sub2API | Hermes | 说明 |
|---|---|---|
| `accounts`（platform、type、status、priority） | 提供商实例 + 凭证 + 分流腿优先级 | 按平台与 Base URL 分组。 |
| `accounts.credentials`（加密 JSONB） | 凭证明文 | **不能盲目解密。** 用 Sub2API 自己的回显/导出路径，或重新授权。 |
| `accounts.type = apikey` | `auth_method = api_key` | 拿到明文密钥后可直接映射。 |
| `accounts.type = oauth` | 重新签发的 API 密钥 | 随包驱动都不实现上游 OAuth 流程；请在上游获取 API 密钥。 |
| `account_groups` / `groups` | 分流腿与权重 | Hermes 没有账号分组；用路由优先级/权重复刻顺序。 |
| `groups.rate_multiplier` | 平台模型出售倍率或直接烘焙进价格 | 全局，不能按用户/分组。 |
| `users.balance`（USD 十进制） | 钱包余额（micro-USD） | 直接换算；没有配额单位。 |
| `api_keys.key`（`sk-…`） | 新 `sk-` 密钥 | **重发**，不是导入。 |
| `channel_model_pricing`（USD / token） | 平台模型价格（USD / 1M tokens） | 乘以 1,000,000。 |
| `redeem_codes` | 兑换码 | 对备付重新铸造。 |
| `user_subscriptions` | 钱包余额 / 额度卡 | Hermes 没有订阅域。 |
| `usage_logs` | — | 旧日志留在 Sub2API。 |

## 不能映射什么

- **API 密钥。** 重发并轮换。
- **加密的账号凭证。** 需要明文或重新授权。
- **纯 OAuth 账号。** 各驱动的凭证获取方式不同；Sub2API 的账号密码或 Cookie 不能原样导入。请在上游重新签发 API 密钥，或按驱动声明的获取方式添加凭证；`custom` 只接受 API 密钥。
- **用户级与账号级并发。** Hermes 没有这个旋钮；容量通过分流与提供商配置表达。
- **按账号的 HTTP 代理。** custom 驱动不允许出口代理。把代理放到网络层，或用支持它的驱动。
- **分组、专属分组、日/周/月订阅窗口。** 用钱包余额、兑换码或额度卡。
- **按分组定价。** Hermes 价格是平台模型全局价。选一个价格，或为每个客户群复制平台模型。
- **把订阅当套餐。** 把剩余权益折算成钱包余额；不要承诺 1:1。

## 预检

1. 冻结 Sub2API 写入或设为只读。
2. 导出需要的表：`users`、`accounts`、`account_groups`、`groups`、`api_keys`、`channel_model_pricing`、`user_subscriptions`、`redeem_codes`。
3. 决定账号分组：每个（平台，Base URL）一个 Hermes 提供商，每个账号一枚凭证。
4. 拿到明文凭证，或列出需要重新授权的账号。
5. 启动空的 Hermes，注册初始管理员。
6. 没有平台钱包或平台账户需要预注资；直接通过管理员钱包调整给用户入账。

PostgreSQL 导出 JSON 的例子：

```bash
psql "$SUB2API_DSN" -At -c \
  "select json_agg(row_to_json(t)) from (select id,email,balance,status from users) t" \
  > users.json
```

每张表重复一次。不要把加密凭证导出到共享机器；把 bundle 当作秘密。

## 字段映射细节

### 账号 → 提供商与凭证

- 按 `platform`（`anthropic` / `openai` / `gemini`）与上游 Base URL 分组。
- 用匹配的协议建一个提供商：
  - `openai` → `openai-completions`（Base URL 以 `/v1` 结尾）
  - `anthropic` → `anthropic-messages`（根 Base URL）
  - `gemini` → `gemini`（根 Base URL）
- 每个账号一枚凭证。`priority` 变成分流腿优先级；数字越小越先尝试。
- `status = disabled/error` 的账号应跳过或以停用状态导入。

同一上游需要多条协议腿时，建两个接入点：OpenAI `/v1` 第一，根路径用于 Anthropic/Gemini。

### 价格

`channel_model_pricing` 存 **USD / token**。Hermes 要 **USD / 1M tokens**：

```text
input_price  = input_price_per_token  × 1,000,000
output_price = output_price_per_token × 1,000,000
cache_price  = cache_read_price_per_token × 1,000,000
```

模型行有缓存写入价，但公开创建/更新请求体不暴露它。依赖它的方案要先停下来重新评估；该接口设不了这个值。

`groups.rate_multiplier` 是分组倍率。Hermes 每个平台模型只有一个出售倍率。要么把倍率烘焙进价格，要么设置平台模型 `sale_multiplier`；同一个模型名无法保留不同分组的价格。

### 余额与订阅

- `users.balance` 本身就是 USD；用 `wallet/adjust` 充入。
- 单笔 ≥1000 USD 需要第二财务管理员。拆单，或铸造兑换码。
- `user_subscriptions` 按套餐价格与未使用窗口计算剩余价值，再充钱包或发额度卡。记录你用的折算规则；这是政策决定，不是技术映射。
- 过期订阅折为零；不要悄悄转成余额。

## 执行迁移

本仓库**没有 Sub2API 导出器**。导入器只接收 [newapi-bundle.example.json](/examples/newapi-bundle.example.json) 形状的归一化 bundle；请按上面的映射从导出的表构造该 JSON。`--source sub2api` 只用于给证据和报告打标签，不改变导入器行为。

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node migrate.mjs \
  --source sub2api \
  --bundle ./sub2api-bundle.json \
  --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" \
  --admin-pass "$HERMES_ADMIN_PASSWORD" \
  --dry-run
```

dry-run 报告与 NewAPI 路径相同的计数：提供商、凭证、上游/平台模型、分流腿、用户、钱包充值、密钥、跳过行与错误。它无法检查 Sub2API，因此“需要重新授权”和“无法映射”的清单要来自你自己的预检。

计划一致后去掉 `--dry-run`。若源用户名不符合目标策略（默认 4–7 位字母数字），先改名，或加 `--relax-settings`。导入器绝不写 Sub2API。

想直接看请求的话，核心序列与[NewAPI 第 2–6 步](./newapi.md#option-b-curl-the-core-steps)相同：建提供商 → 凭证 → 上游模型 → 平台模型 → 分流腿 → 用户 → 钱包 → 密钥。

## 验证

1. `GET /ready` 显示非零提供商数。
2. `GET /v1/models` 列出导入的平台模型。
3. 每个平台（Anthropic、OpenAI、Gemini）各发一个金丝雀，返回 200。
4. `/api/v1/usage/logs` 有这些调用；钱包减少。
5. 再跑一次 `--dry-run`：零新增，跳过集合一致。
6. 对纯 OAuth 账号在上游重新授权、取得 API 密钥，再导入该密钥。

如果某账号的 Base URL 导错，失败通常是 `upstream_transport` 或 `driver_build_request`。修接入点，不要修分流腿。

## 切换与回滚

- 把客户端 Base URL 与密钥切到 Hermes。
- Sub2API 保持只读一个计费周期。
- 回滚是把客户端切回去；Hermes 不修改 Sub2API。
- 不要让两个网关同时消耗同一个上游账号池；它们会共享订阅限额，而且互相不知道对方的并发。

## Skill

使用与 NewAPI 相同的迁移 skill；它包含源站盘点和 Sub2API 特有约束：

- 下载：<a href="/skills/migrate-to-hermes-router.md"><code>/skills/migrate-to-hermes-router.md</code></a>

<SkillPrompt />

## 已知限制

- 加密凭证需要明文或重新授权。
- 纯 OAuth 账号无法导入；请在上游重新签发 API 密钥。
- 没有分组、订阅、并发限制或按账号代理。
- 没有每密钥额度、模型白名单或过期时间。
- 单笔钱包调账 ≥1000 USD 需要第二财务管理员。
- `cache_write_price` 不能通过 API 设置。

## 下一步

- [从 NewAPI 迁移](./newapi.md) — 基于渠道的迁移。
- [分流与故障转移](../concepts/routing.md) — 账号优先级如何变成分流腿优先级。
