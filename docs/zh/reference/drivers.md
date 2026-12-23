---
title: 随包驱动
description: 5 个第一方驱动 crate 与 17 个公开厂商驱动（共 22 个 crate、24 个注册名）的协议、默认 Base URL 与能力。
---

# 随包驱动

Hermes Router 随包提供 **22 个驱动 crate**，注册 **24 个驱动名**：本仓 5 个第一方 crate，以及从相邻 `hermes-driver` 仓库钉入的 17 个公开厂商 crate。`agnes` 与 `opencode` 各注册两个门面，基础名本身不注册：

- `agnes` → `agnes-intl`、`agnes-cn`
- `opencode` → `opencode-zen`、`opencode-go`

驱动只声明厂商事实与协议；wire 适配器住在 `hermes-core`。

<DriverTable />

## 说明

- 公开驱动按厂商声明 API 密钥、Cookie、OAuth/账号密码材料或匿名访问；凭证类型由各驱动声明。
- `anthropic` 与 `gemini` 是带内置接入点的第一方驱动；其它兼容端点仍可用 `custom`。
- `zai` 与 `cloudflare` 没有实时模型目录（`list_models=false`），需手工添加上游模型。
- 只有 `deepseek` 与 `openrouter` 实现上游余额查询；其余驱动返回 `balance_unsupported`。
- `ollama` 自部署、无内置 Base URL；请填写自己的 Base URL（密钥可为空）。
- `custom` 没有默认 Base URL，支持四种协议腿。
- Base URL 按协议分址。OpenAI 兼容 Base 通常以 `/v1` 结尾；Anthropic 与 Gemini 在实例根路径上追加各自的版本路径。多个接入点时把 OpenAI 接入点放第一位。
- MiniMax 中国域（`api.minimax.cn`）、Moonshot 中国域（`api.moonshot.cn`）与 Z.AI BigModel（`open.bigmodel.cn`）已注册但默认停用；按需启用。
- 提供商出网代理（`http`、`https`、`socks5`、`vless`）仅在驱动声明 `egress_proxy_allowed` 时可用。代理静态密封保存，仅返回掩码提示。

## 协议名

| 名称 | Wire |
|---|---|
| `openai-completions` | OpenAI Chat Completions |
| `openai-responses` | OpenAI Responses |
| `anthropic-messages` | Anthropic Messages |
| `gemini` | Google Gemini `generateContent` |

入口协议在提供商有效协议集内时，请求走原生转发；否则在开启转换时转成第一个有效协议。目标无法承载的请求会显式拒绝。

## 新增驱动

新的第一方厂商驱动需要 `rust/drivers/vendors/<name>` 下的 crate、`DriverManifest` 与注册、五语 `i18n.json`、workspace 与 bundle 接线、边界规则、契约测试，以及驱动集合门禁更新。公开厂商驱动住相邻 `hermes-driver` 仓库的 `drivers/<name>/`，由 `.github/hermes-driver-revision` 钉入。完整契约见 [`docs/DRIVERS.md`](https://github.com/lioisme/hermes-router/blob/main/docs/DRIVERS.md)；协议规则见 [`docs/PROTOCOLS.md`](https://github.com/lioisme/hermes-router/blob/main/docs/PROTOCOLS.md)。

没有随包驱动时，`custom` 就是逃生口：填兼容 Base URL、选择协议腿即可，不必新增 crate。

## 下一步

- [API 面](./api.md) — 如何创建接入点与凭证。
- [从 NewAPI 迁移](../migrate/newapi.md) — 旧渠道类型到这些驱动的映射。
