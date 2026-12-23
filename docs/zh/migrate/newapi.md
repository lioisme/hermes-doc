---
title: 从 NewAPI 迁移
description: NewAPI 渠道、令牌与配额到 Hermes 提供商、密钥与 micro-USD 钱包的已验证字段映射；含 dry-run 导入器、切换与回滚。
---

# 从 NewAPI 迁移

本指南把 NewAPI 部署迁到 Hermes Router，但不假装两边数据模型一样。排期前先读“不迁移”表：API 密钥与密码完全不能导入。

映射已对照本仓库的 NewAPI 供体 schema 与 Hermes 端点清单。完整链路已于 2026-12-06 实跑：**NewAPI donor 6e40d9a6（2026-12-05；release 线 v1.0.0-rc.52）源码构建 + SQLite** → 真实管理 API → 停源 → 真实 SQLite 导出 → Hermes 导入 → 计费金丝雀。唯一替代项是上游使用了仓库自带的确定性 OpenAI 兼容 mock，因为可用第三方 key 不可用；证据中有记录。

## 会迁移什么

| NewAPI | Hermes | 说明 |
|---|---|---|
| `channels` 行 | 提供商实例 + 渠道 + 接入点 + 凭证 | 一个渠道变成一个提供商；多 Key 变成多凭证。 |
| `channel.models`（逗号串） | 上游模型（`vendor_model_id`） | 每个模型一行。 |
| `channel.model_mapping` | 平台模型名 + 分流腿 | “请求名 → 上游名”变成“平台模型 → 上游模型”。 |
| `channel.priority` / `weight` | 分流腿 `priority` / `weight` | 权重属于平台模型，不再属于渠道。 |
| `channel.status` | — | 导出器只导入 `status = 1` 的渠道；停用渠道会被跳过，不会作为停用状态导入。 |
| `tokens` 行 | 用户 `sk-` API 密钥 | **重发**，不是导入。 |
| `users.quota` | micro-USD 钱包余额 | 按源实例的 `QuotaPerUnit` 换算。 |
| `tokens.remain_quota` | — | 仅用于重发密钥时参考，不会计入钱包。 |
| 用户账号 | Hermes 用户 | 密码哈希不能导入。 |
| 兑换码 | 兑换码 | 重新铸造；旧码不能导入。 |
| 模型倍率/价格 | 平台模型价格 | USD / 1M tokens。 |
| 调用日志 | — | 旧日志留在 NewAPI；Hermes 从新账本开始。 |
| 支付历史 | — | 不迁移。旧实例保留只读供审计。 |

## 不会迁移什么

- **API 密钥。** Hermes 存哈希加加密副本，没有导入端点。每个调用方都需要新密钥。
- **密码。** 用临时密码创建用户，让用户重置，或走重置流程。
- **分组路由与分组定价。** Hermes 的价格是平台模型全局价；没有按用户/分组的倍率。用一个全局价，或为每个客户群复制一个平台模型。
- **每令牌额度、模型白名单、IP 白名单与过期时间。** Hermes 密钥只有 `is_active`；消费上限在钱包。
- **订阅/套餐。** Hermes 没有这个域。
- **历史日志与支付记录。**
- **`cache_write_price`。** 数据库有列，但创建/更新 DTO 不暴露；API 只能设置缓存读取价。

## 预检

1. **冻结源站写入**或设为只读。迁移期间用户新建令牌会漏行。
2. **导出源表**到 JSON/CSV。至少：users、channels、tokens、options（模型倍率与 `QuotaPerUnit`）、兑换码。
3. **准备一个空的 Hermes 实例。** 不要在导入用户之后再注册管理员。
4. **先在浏览器或 API 注册第一个 Hermes 账号。** 它成为 `super_admin`。
5. **收集上游 Base URL 与明文密钥。** Hermes 解不开 NewAPI 的凭证；迁移 bundle 需要原始密钥材料。
6. **检查源用户名是否符合目标策略。** 默认要求 4–7 位字母数字；可先改名，或给导入器加 `--relax-settings`（把上限放宽到 64 并允许自由字符集）。

::: danger 不要让两个写者指向同一个 Hermes 数据库
网关与迁移脚本不能同时写。对维护实例跑脚本，或在脚本运行期间停掉网关；单写者租约本来也会拒绝第二个进程。
:::

## 字段映射细节

### 提供商与 Base URL

NewAPI 渠道常把 `base_url` 存成 `https://host` 或 `https://host/v1`。Hermes 会追加协议路径：

| 协议 | Hermes 追加 | 正确的上游 Base |
|---|---|---|
| `openai-completions` | `/chat/completions` | `https://host/v1` |
| `openai-responses` | `/responses` | `https://host/v1` |
| `anthropic-messages` | `/v1/messages` | `https://host` |
| `gemini` | `/v1beta/models/...` | `https://host` |

所有 OpenAI 兼容渠道都归一成 `/v1` 形式。如果同一上游还原生支持 Anthropic 或 Gemini，建两个接入点，并把 OpenAI 接入点放在第一位（凭证校验与目录拉取使用第一个启用的接入点）。

不在内置驱动表里的 OpenAI 兼容上游，用 `driver_name: "custom"`。见[内置驱动](../reference/drivers.md)。

### 配额与价格

NewAPI 默认 `500,000` quota = 1 USD。从源配置读 `QuotaPerUnit`，不要硬编码：

```text
balance_usd = quota / QuotaPerUnit
balance_micros = balance_usd × 1,000,000
```

价格方面，NewAPI 的倍率口径：

```text
input_price_usd_per_1m  = model_ratio × 2
output_price_usd_per_1m = model_ratio × completion_ratio × 2
cache_price_usd_per_1m  = model_ratio × cache_ratio × 2
```

这假设默认 `$0.002 / 1K tokens` 的倍率基准。源站改过基准或使用按渠道定价时，以管理界面显示的价格为准，不要盲套公式。

### 用户与钱包

- 为每个用户设置符合目标策略的临时密码（默认至少 8 位，含大写、小写和数字）。
- 用 `POST /api/v1/admin/users/{id}/wallet/adjust` 充入 `balance_usd`。
- 单笔 **1000 USD 或以上**返回 `202`，需要第二财务管理员通过 `/api/v1/admin/mint-requests/{id}/approve` 批准。更大余额可以拆成多笔小于 1000 的调账，或在数据库层建第二个财务管理员。
- 没有平台钱包或平台账户需要预注资：用户余额在充值时直接记为钱包流水，未覆盖用量成为显式应收。

## 执行迁移

<a id="option-a-normalized-bundle-importer-recommended"></a>

### 方案 A — 导出真实数据库，再导入（推荐）

先停 NewAPI。用已验证的导出器读取它的 SQLite：

```bash
node export-newapi.mjs --db ./newapi.db --out ./newapi-bundle.json
```

不带 `--temp-password` 时，导出器会为每个用户生成唯一且符合策略的密码并写入 bundle。`--temp-password` 会把同一个值用于所有用户；该值必须符合目标策略，迁移后应轮换。

导出器只读 `channels`、`users`、`tokens`、`options`；默认跳过 root/管理员；把 OpenAI Base URL 归一成 `/v1`；应用 `model_mapping`；按 `QuotaPerUnit`（默认 500000）换算配额，把倍率换算成 USD/1M；只报告令牌用于重发，不导出密钥。下载：[`/tools/export-newapi.mjs`](/tools/export-newapi.mjs)。

然后 dry-run 导入器：

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node migrate.mjs \
  --bundle ./newapi-bundle.json \
  --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" \
  --admin-pass "$HERMES_ADMIN_PASSWORD" \
  --dry-run
```

检查计划：数量、跳过行、钱包总额、名称冲突、每个 URL 归一化。确认后去掉 `--dry-run`：

```bash
node migrate.mjs --bundle ./newapi-bundle.json --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" --admin-pass "$HERMES_ADMIN_PASSWORD"
```

下载导入器：<a href="/tools/migrate.mjs"><code>/tools/migrate.mjs</code></a>。它对提供商、上游模型与平台模型按名称幂等；重跑会跳过已有行并报告。它绝不写源站。

<a id="option-b-curl-the-core-steps"></a>

### 方案 B — 用 curl 走核心步骤

想看每一个请求时用这个方案。路径与请求体就是导入器调用的那些。

**1. 用初始管理员登录**

```bash
BASE=http://127.0.0.1:2017
TOKEN=$(curl -sS -X POST "$BASE/api/v1/auth/login" \
  -H 'content-type: application/json' \
  -d '{"username":"gwadm","password":"..."}' | jq -r .access_token)
```

**2. 创建提供商**

```bash
PI=$(curl -sS -X POST "$BASE/api/v1/admin/provider-instances" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{
    "id": "newapi-ch1",
    "display_name": "newapi-ch1",
    "driver_name": "custom",
    "protocols": ["openai-completions"],
    "base_url": "https://upstream.example/v1",
    "is_public": true
  }' | jq -r .provider_instance.id)
```

**3. 添加上游凭证**

```bash
curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/credentials" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"label":"newapi-key-1","api_key":"sk-upstream-…","auth_method":"api_key","visibility":"public"}'
```

这个调用默认会向 `GET {base_url}/models` 校验。上游没有 `/models` 时，用带数字渠道 ID 的旧批量路径：

```bash
CH=$(curl -sS "$BASE/api/v1/admin/channels?page=1&page_size=100" \
  -H "Authorization: Bearer $TOKEN" | jq -r '.channels[] | select(.slug=="newapi-ch1") | .id')

curl -sS -X POST "$BASE/api/v1/admin/channels/$CH/credentials/batch" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"credentials":[{"label":"k1","api_key":"sk-upstream-…"}]}'
```

**4. 导入上游模型**

```bash
# 拉取上游目录（要求 GET /models）
curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/catalog" \
  -H "Authorization: Bearer $TOKEN"

# 或添加一个模型并拿到 mdl_ id
MDL=$(curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/models" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"vendor_model_id":"gpt-4o-mini"}' | jq -r .instance_model.id)
```

**5. 创建平台模型与分流腿**

```bash
VM=$(curl -sS -X POST "$BASE/api/v1/admin/virtual-models" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{
    "name":"gpt-4o-mini",
    "input_price":0.15,
    "output_price":0.60,
    "cache_price":0.075,
    "model_tier":"normal",
    "pricing_mode":"per_token",
    "is_active":true
  }' | jq -r .virtual_model.id)

curl -sS -X POST "$BASE/api/v1/admin/virtual-models/$VM/routes" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d "{\"physical_model_uid\":\"$MDL\",\"priority\":0,\"weight\":100}"
```

**6. 创建用户、钱包与密钥**

```bash
curl -sS -X POST "$BASE/api/v1/admin/users" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"username":"alice","password":"Temp#Passw0rd","email":"alice@example.com","email_verified":true}'

UID=$(curl -sS "$BASE/api/v1/admin/users/by-username/alice" \
  -H "Authorization: Bearer $TOKEN" | jq -r .user.id)

curl -sS -X POST "$BASE/api/v1/admin/users/$UID/wallet/adjust" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"amount":25.0,"memo":"newapi quota"}'

# 每个用户自己登录并创建密钥；没有管理员替他人创建密钥的端点。
UTOKEN=$(curl -sS -X POST "$BASE/api/v1/auth/login" \
  -H 'content-type: application/json' \
  -d '{"username":"alice","password":"Temp#Passw0rd"}' | jq -r .access_token)

curl -sS -X POST "$BASE/api/v1/keys" \
  -H "Authorization: Bearer $UTOKEN" -H 'content-type: application/json' \
  -d '{"name":"newapi-token-1"}'
```

## 验证

按顺序跑，全部通过前不要切流量。

```bash
# 1. 就绪与提供商数非零
curl -fsS "$BASE/ready"

# 2. 平台模型可见
curl -fsS "$BASE/v1/models" -H "Authorization: Bearer sk-…"

# 3. 金丝雀调用
curl -fsS "$BASE/v1/chat/completions" \
  -H "Authorization: Bearer sk-…" -H 'content-type: application/json' \
  -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"ping"}]}'

# 4. 用量与钱包
curl -fsS "$BASE/api/v1/usage/logs?page=1&page_size=5" -H "Authorization: Bearer $UTOKEN"
curl -fsS "$BASE/api/v1/wallet" -H "Authorization: Bearer $UTOKEN"

# 5. 跨协议金丝雀（暴露了这些入口时）
curl -fsS "$BASE/v1/messages" -H "x-api-key: sk-…" -H 'content-type: application/json' \
  -d '{"model":"gpt-4o-mini","max_tokens":32,"messages":[{"role":"user","content":"ping"}]}'

curl -fsS "$BASE/v1beta/models/gpt-4o-mini:generateContent" -H "x-goog-api-key: sk-…" \
  -H 'content-type: application/json' \
  -d '{"contents":[{"role":"user","parts":[{"text":"ping"}]}]}'
```

**实测记录（2026-12-06）。** NewAPI donor 6e40d9a6（2026-12-05；release 线 v1.0.0-rc.52）源码构建 + SQLite：1 个渠道（`public-model → mock-chat`）、1 个用户配额 `5,000,000`（=$10）、1 个令牌 `newapi-token-1`。导出得到 1 个提供商、1 个平台模型、1 条分流腿、1 个迁移用户（root 跳过，令牌只报告重发）。Hermes 导入后 `POST /v1/chat/completions` 返回 200（`mock ok`）；用量 120+30=150 tokens；list/quote/paid 均为 **$0.00018**，结算状态 `user_paid`；钱包 **$10 → $9.99982**；dry-run 重跑 **0** 新增。上游为确定性 mock；源实例、数据库、导出、导入与计费链路都是真实的。证据：`private/evidence/migration-newapi-2026-12-06.json`。

## 切换与回滚

1. 保持源站运行并只读。
2. 把 DNS 或客户端 Base URL 切到 Hermes。
3. 在明确的轮换窗口里分发新 `sk-` 密钥。旧 NewAPI 密钥在切换时失效；没有兼容层。
4. 观察一个计费周期的错误率、凭证健康与钱包完整性。
5. 观察期结束后下线源站。保留一份离线数据库供审计。

回滚就是把 Base URL/密钥切回源站。Hermes 写自己的账本与日志，不需要反向迁移；旧实例的历史从未停止存在。

## Skill

把迁移 skill 交给编码代理，让它按同样的护栏完成盘点、dry-run、导入与验证：

<SkillPrompt />

下载：<a href="/skills/migrate-to-hermes-router.md"><code>/skills/migrate-to-hermes-router.md</code></a>

## 已知限制

- 不能导入 API 密钥或密码。
- 没有按用户/分组定价、订阅、每密钥额度、模型白名单、IP 白名单或过期时间。
- 不能通过 API 设置 `cache_write_price`。
- 第二个管理员需要改数据库。
- 单笔钱包调账 ≥1000 USD 需要第二财务管理员。
- 旧日志、支付记录与兑换码不导入。

## 下一步

- [从 Sub2API 迁移](./sub2api.md) — 订阅账号而不是渠道。
- [计费与钱包](../concepts/billing.md) — 请求末结算与钱包流水。
