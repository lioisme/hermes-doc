---
title: FAQ
description: 0.0.4 status, production readiness, scaling, backups, key migration, multiple administrators, subscriptions and where to report security issues.
---

# FAQ

## Is Hermes Router production-ready?

It is the **0.0.4 release**, not a 1.0. The core request path, wallet settlement and console are implemented and tested, but the project does not claim completeness. Read [Status, honestly](./../guide/what-is-hermes-router.md#status-honestly) and the known gaps in [Routing](./../concepts/routing.md#known-gaps) before putting critical workloads on it.

## Does it require Docker?

No. Docker is the recommended install, but eight release targets are published (Linux, macOS, Windows, Android × amd64/arm64), plus a Magisk module for Android. Linux builds are static musl binaries.

## Can I run multiple replicas?

No. One SQLite database has one writer, and the process takes a file lease. One instance is supported. Multi-node operation is not implemented; the Kubernetes example deliberately uses `replicas: 1` and a `ReadWriteOnce` volume.

## How do I back up?

Back up the **whole data directory**: the database, `hermes-router.secret` and `hermes-router.jwt-secret`. The application backup endpoint returns a consistent database snapshot but does not include the key files. A database without the master key cannot decrypt upstream credentials. The database must be created once with `hermes-router migrate` before the first start; the server never creates or migrates it at runtime.

## Can I import existing API keys?

No. API keys are stored as hashes plus encrypted copies and there is no import endpoint. Old keys must be reissued and clients updated. This is the largest operational cost of a migration; plan a rotation window.

## Can I import users and their passwords?

You can create users through the admin API, but password hashes cannot be imported. Set temporary passwords and let users reset them, or create the accounts and complete a password-reset flow.

## Can I have more than one administrator?

The first registered account is the initial `super_admin`. There is no API or console flow to grant admin rights to another user; it requires a database update by the operator. This also affects large wallet adjustments: a single adjustment of **1000 USD or more** returns `202` and needs a second finance admin to approve.

## Does it support subscriptions or plans?

No. The subscription/product domain is retired. Use the wallet, gift codes and quota cards. When migrating a subscription-based gateway, convert remaining entitlement into wallet balance or codes; do not expect a 1:1 plan mapping.

## Do API keys have quotas, model allowlists or expiry?

No. A key can be enabled, disabled or deleted. Spending limits live on the user wallet; model visibility is global (`models_public`); there is no per-key quota, model allowlist, IP allowlist or expiry.

## Does it support streaming?

Yes. Same-protocol requests stream through without re-encoding. Failover does not happen after the first byte, so a mid-stream failure is surfaced as a terminal error in the ingress dialect rather than a silent switch.

## Does it work with Claude Code, Cursor and Cline?

Yes. Claude Code uses the Anthropic Messages ingress; Cursor and Cline use the OpenAI-compatible base URL. See [Connect a client](./../guide/clients.md).

## Are prices and usage frozen per request?

Yes. A price snapshot is captured at request start. A later price change does not rewrite history. Usage is metered from the upstream response; if the upstream omits usage, the completion is estimated and the row is flagged.

## Does the gateway phone home?

No. There is no telemetry, no third-party analytics on the site, and no hosted control plane. The console is local. Outbound calls are limited to the upstream providers and integrations you configure (catalog/price sources, OAuth login, payments, mail), plus a fixed GitHub API request used by the console’s repository-stats badge.

## How do I migrate from NewAPI or Sub2API?

Start with the mapping tables and the dry-run importer:

- [From NewAPI](./../migrate/newapi.md)
- [From Sub2API](./../migrate/sub2api.md)
- [From one-api](./../migrate/one-api.md)

## Where do I report a security issue?

Follow `SECURITY.md` in the repository and contact the maintainer privately. Do not open a public issue with a live secret or an unreported exploit.

## Why is it called Hermes?

It routes messages between callers and providers, hence the caduceus. The name is coincidental: Hermes Router is **not affiliated with Hermes Agent** or any other product using the name “Hermes”. See [License and name](./../legal.md#name).
