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
| Invoker | The only path to an upstream call: auth → balance gate → route → call → meter → request-final settlement |
| Providers | 22 bundled driver crates (24 registered names): 5 first-party plus 17 public vendor drivers, including a `custom` driver for any OpenAI-compatible, Anthropic or Gemini upstream |
| Routing | Two routing policies and three credential policies, per-endpoint failover and bounded process-local cooldown state |
| Wallet | Integer micro-USD balance, request-final settlement, an append-only wallet statement and explicit receivables |
| Console | Vue 3 + shadcn-vue, embedded at compile time, light/dark, five languages |

## At a glance

| Item | Value |
|---|---|
| Current version | `0.0.4` |
| License | AGPL-3.0-only |
| Runtime | Rust, rustls, SQLite, embedded Web UI |
| Supported hosts | Linux, macOS, Windows, Android (including Magisk) |
| Datastore | One SQLite database, single writer; one supported instance |
| Ingress protocols | 4 |
| Bundled driver crates | 22 (24 registered names) |
| Routing policies | 2 |
| Credential policies | 3 |
| Console languages | English, 简体中文, 日本語, 한국어, Português |

## Status, honestly

This is the **0.0.4 release**. The core request path, wallet settlement, console and deployment targets are implemented and tested, but the project does not claim 1.0 completeness.

Two limits matter before you deploy:

- **One instance is supported.** SQLite has a single writer and the process takes a file lease. Multi-node operation is not supported yet.
- **Routing options converged.** Earlier releases listed six routing strategies and four attempt policies; they are retired, and legacy rows keep a defined meaning (`failover`/`least_cost` as `ordered`, the rest as `weighted`/`rotate`). See [Routing & failover](./../concepts/routing.md) for the current two routing policies and three credential policies.
- **The database is created offline.** The server never auto-migrates at runtime; run `hermes-router migrate` once before the first start and again after schema upgrades.

The [FAQ](./../reference/faq.md) lists the rest of the known limitations.

## Next

- [Quickstart](./quickstart.md) — one container, one request.
- [Architecture](./../concepts/architecture.md) — what the binary actually contains.
- [Migrate from NewAPI](./../migrate/newapi.md) — bring providers, models and quotas with you.
