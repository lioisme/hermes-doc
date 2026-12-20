---
title: What is Hermes Router?
description: A self-hosted, OpenAI-compatible gateway that puts providers, wallets and routing behind one endpoint — shipped as a single Rust binary with an embedded console.
---

# What is Hermes Router?

Hermes Router is a **self-hosted, OpenAI-compatible AI gateway**. It puts one endpoint in front of many providers, keeps a per-user wallet, and exposes the whole operation through a console that ships inside the same executable.

If your team already calls OpenAI, Anthropic, Gemini or an OpenAI-compatible provider, you keep those SDKs. You change the base URL, the key and the model name.

## Who it is for

- **Operators** running a shared AI account for a team, a community or a small business.
- **Teams** that need per-user keys, spending limits and an explainable bill.
- **Developers** who want one stable endpoint while providers, keys and prices change behind it.

It is not a model provider, not a hosted SaaS, and not a multi-region load balancer. You run it; you own the data directory; you pay the upstream providers directly.

## What is inside

| Layer | What it does |
|---|---|
| Ingress | OpenAI Chat Completions, OpenAI Responses, Anthropic Messages and Gemini dialects |
| Invoker | The only path to an upstream call: auth → balance hold → route → call → meter → settle |
| Providers | 12 first-party driver crates (14 registered names), including a `custom` driver for any OpenAI-compatible, Anthropic or Gemini upstream |
| Routing | Two routing policies and three credential policies, per-endpoint failover and persistent credential health |
| Wallet | Integer micro-USD balances, holds, a double-entry ledger and conservation checks |
| Console | Vue 3 + shadcn-vue, embedded at compile time, light/dark, five languages |

## At a glance

| Item | Value |
|---|---|
| Current version | `0.0.3` — initial public release |
| License | AGPL-3.0-only |
| Runtime | Rust, rustls, SQLite, embedded Web UI |
| Supported hosts | Linux, macOS, Windows, Android (including Magisk) |
| Datastore | One SQLite database, single writer; one supported instance |
| Ingress protocols | 4 |
| Built-in driver crates | 12 (14 registered names) |
| Routing policies | 2 |
| Credential policies | 3 |
| Console languages | English, 简体中文, 日本語, 한국어, Português |

## Status, honestly

This is the **0.0.3 initial public release**. The core request path, billing ledger, console and deployment targets are implemented and tested, but the project does not claim 1.0 completeness.

Two limits matter before you deploy:

- **One instance is supported.** SQLite has a single writer and the process takes a file lease. Multi-node operation is not supported yet.
- **Some advertised options were still settling.** Earlier releases listed six routing strategies and four attempt policies; four of the routing strategies and all four attempt policies were near-duplicates and are retired in 0.0.3. Rows that carry a retired name keep a defined meaning. See [Routing & failover](./../concepts/routing.md) for the current semantics.

The [FAQ](./../reference/faq.md) lists the rest of the known limitations.

## Next

- [Quickstart](./quickstart.md) — one container, one request.
- [Architecture](./../concepts/architecture.md) — what the binary actually contains.
- [Migrate from NewAPI](./../migrate/newapi.md) — bring providers, models and quotas with you.
