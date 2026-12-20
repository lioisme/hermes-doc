---
title: 常见问题
description: 首次公开发布状态、生产可用性、扩容、备份、密钥迁移、多管理员、订阅，以及安全问题该往哪里报。
---

# 常见问题

## 生产可用了吗？

这是 **0.0.3 首次公开发布**，不是 1.0。核心请求路径、钱包账本与控制台已经实现并有测试，但项目不宣称完备。把关键业务放上去之前，请先读[如实说状态](./../guide/what-is-hermes-router.md#status-honestly)与[分流已知差距](./../concepts/routing.md#known-gaps)。

## 必须用 Docker 吗？

不。Docker 是推荐安装方式，但同时发布八个目标（Linux、macOS、Windows、Android × amd64/arm64），另有 Android 的 Magisk 模块。Linux 为静态 musl 二进制。

## 可以跑多个副本吗？

不可以。一个 SQLite 库只有一个写者，进程会取文件租约。单实例受支持，多节点未实现；Kubernetes 示例刻意使用 `replicas: 1` 与 `ReadWriteOnce` 卷。

## 怎么做备份？

备份**整个数据目录**：数据库、`hermes-router.secret` 与 `hermes-router.jwt-secret`。应用内备份端点会返回一致的数据库快照，但不含密钥文件。没有主密钥的数据库无法解密上游凭证。

## 可以导入已有 API 密钥吗？

不可以。API 密钥以哈希加加密副本存储，没有导入端点。旧密钥必须重发，客户端需要更新。这是迁移中最大的一笔运维成本，请预留轮换窗口。

## 可以导入用户和密码吗？

可以通过管理 API 创建用户，但密码哈希不能导入。设置临时密码让用户重置，或走一遍密码重置流程。

<a id="can-i-have-more-than-one-administrator"></a>

## 可以有多个管理员吗？
首个注册账号是初始 `super_admin`。没有 API 或控制台入口给另一个用户管理员权限；需要运维人员改数据库。这也影响大额调账：单笔 **1000 USD 或以上**返回 `202`，需要第二财务管理员批准。

## 支持订阅或套餐吗？

不支持。订阅/商品域已退役。用钱包、兑换码与额度卡。迁移订阅制网关时，把剩余权益折算成钱包余额或兑换码；不要期待 1:1 套餐映射。

## API 密钥有额度、模型白名单或过期时间吗？

没有。密钥只能启用、停用或删除。消费上限在用户钱包；模型可见性是全局的（`models_public`）；没有每密钥额度、模型白名单、IP 白名单或过期时间。

## 支持流式吗？

支持。同协议请求体原样流过，不二次编码。首字节之后不再故障转移，所以中途失败会以入口方言的终态错误暴露，而不是悄悄切换。

## 能接 Claude Code、Cursor、Cline 吗？

能。Claude Code 使用 Anthropic Messages 入口；Cursor 与 Cline 使用 OpenAI 兼容 Base URL。见[接入客户端](./../guide/clients.md)。

## 价格和用量会按请求冻结吗？

会。请求开始时会冻结价格快照；之后调价不改写历史。用量从上游响应计量；上游没报 usage 时，输出会估算并标记该行。

## 网关会向外上报吗？

不会。没有遥测，站点没有第三方分析，也没有托管控制面。控制台在本机。对外调用仅限你配置的上游与集成（模型目录/价格源、OAuth 登录、支付、邮件），以及控制台仓库星标徽章使用的一次固定 GitHub API 请求。

## 怎么从 NewAPI 或 Sub2API 迁移？

从映射表与 dry-run 导入器开始：

- [从 NewAPI 迁移](./../migrate/newapi.md)
- [从 Sub2API 迁移](./../migrate/sub2api.md)
- [从 one-api 迁移](./../migrate/one-api.md)

## 安全问题向哪里报告？

按仓库 `SECURITY.md` 私下联系维护者。不要在公开 issue 里放真实密钥或未修复的漏洞。

## 为什么叫 Hermes？

它在调用方与提供商之间传递消息，所以用双蛇杖。名称纯属巧合：Hermes Router 与 **Hermes Agent** 或任何其它使用“Hermes”名称的产品无隶属关系。见[许可与名称](./../legal.md#name)。
