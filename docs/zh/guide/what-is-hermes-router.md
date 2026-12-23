---
title: Hermes Router 是什么？
description: 自托管、OpenAI 兼容的 AI 网关：把多个提供商、钱包与分流规则收在一个端点后面，以单个 Rust 二进制交付，控制台直接内嵌。
---

# Hermes Router 是什么？

Hermes Router 是一个**自托管、OpenAI 兼容的 AI 网关**。它把多个提供商收在一个端点后面，为每个用户保留一本钱包，并用一个随二进制一起交付的控制台管理整个运营面。

如果你的团队已经在用 OpenAI、Anthropic、Gemini 或任意 OpenAI 兼容提供商，SDK 不用换。你只需要改 Base URL、密钥和模型名。

## 给谁用

- **运营者**：为团队、社区或小生意维护一套共享的 AI 账户。
- **团队**：需要每用户 API 密钥、消费上限和一本解释得清的账单。
- **开发者**：想要一个稳定端点，提供商、密钥和价格在背后变化。

它不是模型提供商，不是托管 SaaS，也不是多地域负载均衡器。你来运行它、拥有数据目录，并直接向上游付费。

## 里面有什么

| 层 | 职责 |
|---|---|
| 入口 | OpenAI Chat Completions、OpenAI Responses、Anthropic Messages、Gemini 四种入口方言 |
| Invoker | 通往上游的唯一路径：鉴权 → 余额门禁 → 路由 → 调用 → 计量 → 请求末结算 |
| 提供商 | 22 个随包驱动 crate（24 个注册名）：5 个第一方加 17 个公开厂商驱动，含一个可接任意 OpenAI 兼容、Anthropic 或 Gemini 上游的 `custom` 驱动 |
| 分流 | 两种路由策略与三种凭证策略、逐接入点故障转移与有界进程内冷却态 |
| 钱包 | 整数 micro-USD 余额、请求末结算、追加式钱包流水与显式应收 |
| 控制台 | Vue 3 + shadcn-vue，编译期内嵌，亮/暗双主题，五语 |

## 一眼看清

| 项 | 值 |
|---|---|
| 当前版本 | `0.0.4` |
| 许可证 | AGPL-3.0-only |
| 运行时 | Rust、rustls、SQLite、内嵌 Web UI |
| 支持主机 | Linux、macOS、Windows、Android（含 Magisk） |
| 数据存储 | 单个 SQLite 库，单写者；单实例受支持 |
| 入口协议 | 4 |
| 随包驱动 crate | 22（24 个注册名） |
| 路由策略 | 2 |
| 凭证策略 | 3 |
| 控制台语言 | English、简体中文、日本語、한국어、Português |

<a id="status-honestly"></a>

## 如实说状态
这是 **0.0.4 版本**。核心请求路径、钱包结算、控制台与部署目标已经实现并有测试，但项目不宣称 1.0 完备。

上线前有两个限制必须知道：

- **只支持单实例。** SQLite 只有一个写者，进程会持有文件租约。多节点尚未支持。
- **路由选项已收敛。** 早期版本列出六种路由策略与四种尝试策略；它们已退役，旧行保持确定含义（`failover`/`least_cost` 按 `ordered`，其余按 `weighted`/`rotate`）。当前两种路由策略与三种凭证策略见[分流与故障转移](../concepts/routing.md)。
- **数据库离线创建。** 服务运行时从不自动迁移；首次启动前运行一次 `hermes-router migrate`，schema 升级后再次运行。

其余已知限制列在[常见问题](../reference/faq.md)。

## 下一步

- [快速开始](./quickstart.md) — 一个容器，一个请求。
- [架构](../concepts/architecture.md) — 二进制里到底装了什么。
- [从 NewAPI 迁移](../migrate/newapi.md) — 把提供商、模型与额度一起带过来。
