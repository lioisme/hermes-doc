---
title: 凭证与安全
description: JWT 会话、每用户 API 密钥、加密的上游凭证、管理员角色、归属谓词、支付回调验签，以及 AGPL 源码提供义务。
---

# 凭证与安全

网关站在调用方与上游密钥之间，因此持有两类不同的秘密：调用方使用的密钥，以及它自己用于上游的密钥。两者的存储方式不同。

## 调用方鉴权

| 机制 | 适用范围 | 细节 |
|---|---|---|
| JWT access token | 控制台、账户 API 与网关推理 | 短时（默认 15 分钟），HS256 签名，带指向 `user_sessions` 行的 `sid`。 |
| Refresh token | `/api/v1/auth/refresh` | 默认 7 天；刷新轮换存储的 `jti`；会话可逐个吊销、登出或 `revoke-all`。 |
| API 密钥 | `/v1/*`、`/v1beta/*` 及 usage/catalog 网关路由（GatewayAuth） | 每用户一把；本人可稍后回看完整值。前缀默认 `sk`。 |
| `x-api-key` | 所有网关入口 | Anthropic SDK 风格；同一条鉴权链。 |
| `x-goog-api-key` | 所有网关入口 | Gemini SDK 风格；同一条鉴权链。 |

API 密钥不能管理密钥、钱包或管理资源。管理调用需要 JWT。

每个候选网关都可能收到会话令牌。只使用同一部署的可信 HTTPS 来源。用 `HERMES_ROUTER_CORS_ALLOWED_ORIGINS` 精确允许控制台来源，不能用浏览器回跳地址代替。VLESS 限制与分离部署见[配置](../guide/configure.md)。

JWT 会校验用户记录、启用位、`token_version` 以及 `sid` 指向的 `user_sessions` 行。已吊销或过期的会话行立即拒绝 token。改密、停用用户或撤销会话后，已有 access token 在下一次请求时失效。

::: info 会话是行记录
每次登录创建一条 `user_sessions` 行（每用户最多保留 100 条，最旧的丢弃）。access 与 refresh token 都带 `sid`；刷新轮换存储的 `jti`。`POST /api/v1/auth/logout` 吊销当前会话，`revoke-all` 递增 `token_version` 并吊销全部行。升级前签发的 token 会被拒绝，升级后用户需重新登录一次。
:::

## 每用户 API 密钥

- 格式：`{prefix}-` + 43 个 base64url 字符（32 字节随机）。前缀是 `api_key_prefix` 设置，默认 `sk`（1–8 个小写字符）。
- 数据库存 SHA-256 哈希用于查找，另存一份密文供本人回看。
- 创建时返回完整密钥，本人可稍后回看；列表只显示 `sk-xxxxxx…abcd`。
- 每用户默认上限 10 把（`max_api_keys_per_user`，最大 100）。
- 密钥没有模型白名单、IP 白名单、过期时间或额度。这些概念未实现。需要时停用或删除密钥。

## 上游凭证

- API key、OAuth 材料与提供商出网代理都用 AES-256-GCM 加密后落库。出网代理密封进 `provider_instances.proxy_url_cipher`，AAD 绑定行 id，只返回掩码 `proxy_url_hint`；揭示明文走专门的管理审计端点。非法或不支持的代理（含 `vless://` 形态）以 `proxy_misconfigured` 或 `proxy_unsupported` fail-closed，绝不回退直连。
- 密文绑定域分离的 AAD，同一份密文不能跨域重放。
- 主密钥来自 `HERMES_ROUTER_CHANNEL_SECRET`，或由数据目录里的 `hermes-router.secret` 生成。
- 解密发生在 invoker、管理端 reveal、用户本人凭证 reveal/probe、凭证校验/余额处理与上游 OAuth 流。
- 启动时 Mail/OAuth 解密失败是 fail-closed，并通过 `/ready` 显形；上游凭证按请求解密。有密文但没有主密钥的数据库不会被当成“空”。
- 可用管理端 rotate-secret 端点轮换主密钥；各密文域一起重加密。

## 角色与授权

| 角色 | 范围 |
|---|---|
| `super_admin` | 管理 API；初始管理员还负责密钥轮换。 |
| `finance_admin` | 管理 API；可批准其他管理员提交的铸币申请。 |
| `finance_operator` | 管理 API；当前路由守卫没有再按角色收窄。 |
| `none` | 普通用户；没有管理面。 |

**首个注册账号**成为 `super_admin`，并标记为初始管理员。它不能在控制台删除或停用。新增第二个管理员没有 API 或控制台入口；需要运维人员改数据库。管理守卫对三种管理员角色一视同仁，不按角色收窄路由；`rotate-secret` 仅限初始管理员，铸币审批禁止自批。需要双人复核大额调账时，请提前规划。

用户资源在 SQL 里带归属谓词。跨属主访问返回 `404`，不是 `403`；API 不确认别人的对象存在。

## 支付与回调安全

- 支付回调按设计免登录，但会验签并限制来源 CIDR。
- 验签发生在任何订单、钱包或账本写入之前；被拒绝的回调仍会记入尝试账本。
- 通知金额与冻结的订单金额比对，不会被当作新价格。
- 重放是幂等的，并记录在回调尝试台账里，结局是闭集。
- 发件池、支付通道与 OAuth client secret 和上游凭证一样加密。

## 传输与暴露

- 在网关前面放 TLS。二进制提供 HTTP；用反向代理或私有网络。
- 把 `--trusted-proxy` 设为代理 CIDR；环回默认受信。
- `/metrics` 默认仅环回；设置 `HERMES_ROUTER_METRICS_TOKEN` 后，用 `Authorization: Bearer …` 或 `x-metrics-token`。
- 不要暴露数据目录。里面有数据库和两个密钥文件。
- 一个数据库一个进程。文件租约挡住第二个写者，但不能保护你从运行中的卷直接裸拷贝数据库。

## 这不是什么

- 没有硬件密钥库。除非你从自己的 secret manager 注入，主密钥就是一个文件。
- 没有每密钥额度、IP 白名单或模型白名单。
- 没有超出应用层归属与管理员角色的多租户隔离。
- 没有外部审计级追加日志；控制台与数据库就是记录。

## 许可与名称

Hermes Router 以 **AGPL-3.0-only** 许可。网络用户可在项目仓库获取对应源码。`NOTICE` 记录版权与源码链接。

Hermes Router 是独立项目，与 **Hermes Agent** 或任何其它使用“Hermes”名称的产品**无隶属、无关联、无背书**。名称重合纯属巧合。

## 报告漏洞

怀疑有安全漏洞时，不要开公开 issue。按仓库 `SECURITY.md` 私下联系维护者，附上版本、复现与影响；不要包含真实密钥。

## 下一步

- [计费与钱包](./billing.md) — 资金不变量。
- [运维与监控](../guide/operate.md) — 备份与密钥轮换的实践。
