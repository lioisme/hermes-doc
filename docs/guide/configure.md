---
title: Configuration
description: Configuration precedence, CLI flags, non-secret environment variables, the data directory, health endpoints and the settings that live in the console.
---

# Configuration

Hermes Router reads configuration in one order:

**CLI arguments > environment variables > config file (`--config`) > defaults.**

The config file is JSON with optional `jwt_secret` and `channel_secret` keys; environment variables override it. A missing config file is not an error. Most operational settings can also be changed at runtime in the console; those live in the database and take effect without a restart where the implementation allows it.

## CLI

| Flag | Meaning |
|---|---|
| `--db <path>` | SQLite database path. Default: `hermes-router.db` in the working directory. |
| `--config <path>` | Optional config file. |
| `--bind <addr>` | Listen address. Default: `0.0.0.0`. |
| `--port <port>` | Listen port. Default: `2017`. |
| `--public-base-url <url>` | Public origin used for links and OAuth callbacks. Empty means derive from the request host. |
| `--console-base-url <url>` | Console origin used for OAuth redirects and payment return URLs. |
| `--trusted-proxy <cidr>` | Trusted reverse-proxy CIDR. Repeatable; each flag appends. Loopback is always trusted. |
| `migrate [--dry-run\|--status]` | Offline database creation/migration (generation 38; chain 35→38). The server itself never creates or migrates the database. |
| `restore` | Apply an uploaded pending restore while the server is stopped. |
| `retention` | Run one explicit retention pass for an external scheduler. |

```bash
./hermes-router migrate --db /data/hermes-router.db
./hermes-router --db /data/hermes-router.db --bind 127.0.0.1 --port 2017
```

## Separate console

With the embedded console, leave `VITE_API_BASE_URL` unset for same-origin requests. For a static **0.0.4** build, set it to one gateway origin, e.g. `https://api.example.com`. On the gateway:

```dotenv
HERMES_ROUTER_PUBLIC_BASE_URL=https://api.example.com
HERMES_ROUTER_CONSOLE_BASE_URL=https://console.example.com
HERMES_ROUTER_CORS_ALLOWED_ORIGINS=https://console.example.com,https://ops.example.com
```

CORS matches exact console origins (scheme, host, port), comma-separated without paths or wildcards. Preflight max-age is 600 s. `HERMES_ROUTER_CONSOLE_BASE_URL` sets one OAuth/payment browser return destination; it does not enable CORS.

**Development only:** `VITE_API_BASE_URL` accepts an ordered comma-separated list of trusted origins of the same deployment. The console probes `/ready` anonymously and selects the first successful JSON `ready: true`. Users cannot change the address. On failure only safe reads can be retried; writes are never replayed.

## Environment variables

These are the keys that matter for a normal deployment. The complete list, with comments, is in the repository’s `.env.example`.

| Variable | Default | Notes |
|---|---|---|
| `DATABASE_URL` | `hermes-router.db` | SQLite file path. |
| `BIND_ADDR` | `0.0.0.0` | Listen address. |
| `PORT` | `2017` | Listen port. |
| `HERMES_ROUTER_ENV` | `dev` | `production` sets `Secure` cookies and enables the data-fork guard; logging is configured separately. |
| `HERMES_ROUTER_DEPLOYMENT_ROLE` | `standalone` | `standalone`, `staging` or `test-replica`; `/ready` exposes it. |
| `HERMES_ROUTER_PUBLIC_BASE_URL` | empty | External origin; invalid values fail at startup. |
| `HERMES_ROUTER_CONSOLE_BASE_URL` | empty | Console origin for OAuth redirects and payment returns. |
| `HERMES_ROUTER_CORS_ALLOWED_ORIGINS` | empty | Comma-separated allowed origins; empty disables cross-origin access. |
| `HERMES_ROUTER_WEBUI_ENABLED` | `true` | `false` serves only the REST API and answers document routes with JSON 404. |
| `HERMES_ROUTER_TRUSTED_PROXIES` | empty | Comma-separated CIDRs. |
| `HERMES_ROUTER_CHANNEL_SECRET` | auto | Master key for upstream credentials, payment and mail ciphertext. Empty: generate `hermes-router.secret`. |
| `JWT_SECRET` | auto | HS256 signing key. Empty: generate `hermes-router.jwt-secret`. |
| `JWT_SECRET_OLD` | empty | Previous JWT key accepted for access tokens during rotation; refresh tokens must use the current key. |
| `DB_MAX_CONNECTIONS` | `8` | SQLite connection pool. |
| `HERMES_ROUTER_DB_BUSY_TIMEOUT_MS` | `10000` | Wait for the single writer. |
| `HERMES_ROUTER_METRICS_TOKEN` | empty | Bearer token for remote `/metrics`; empty means loopback only. |
| `HERMES_ROUTER_LOG_FORMAT` | text | `json` for structured logs. |
| `HERMES_ROUTER_LOG_MODE` | `both` with a log dir, else `stdout` | `stdout`, `file` or `both`. |
| `HERMES_ROUTER_LOG_DIR` | empty | Daily-rotated log directory; empty disables the file writer. |
| `HERMES_ROUTER_LOG_RETAIN_DAYS` | `14` | Rotated-file retention (1–90); expired files are pruned at startup. |
| `STATIC_DIR` | empty | Serve the console from a filesystem directory instead of the embedded copy. |
| `HERMES_ROUTER_ARCHIVE_ENABLED` | `true` | Cold-archive settled call logs when hot budgets are exceeded. |
| `HERMES_ROUTER_ARCHIVE_DIR` | `<db dir>/archive` | Cold archive directory. |
| `RUST_LOG` | `info` | Tracing filter. |
| `MIMALLOC_PURGE_DELAY` | — | `0` returns memory promptly; useful for predictable RSS. |

::: danger Secrets stay in the data directory
`HERMES_ROUTER_CHANNEL_SECRET` and `JWT_SECRET` are not recoverable from the database. Back up `hermes-router.secret` and `hermes-router.jwt-secret` together with the database. A restore without the master key leaves upstream credentials undecryptable.
:::

## Precedence example

```bash
# environment says 2018; CLI says 2019.
PORT=2018 ./hermes-router --port 2019
# listens on 2019
```

## Data directory

| File | Purpose |
|---|---|
| `hermes-router.db` | SQLite database (WAL mode). |
| `hermes-router.db-wal`, `-shm` | WAL and shared-memory files. |
| `hermes-router.secret` | Master key for credential, payment and mail ciphertext. |
| `hermes-router.jwt-secret` | JWT signing key. |
| `{db}.lock` | Single-instance file lease. |
| `{db}.pending-restore` | Uploaded database waiting for a restart. |

Do not treat this directory as a cache. Deleting it removes the users, calls, wallet statements and the ability to decrypt credentials.

## Health and observability

| Endpoint | Auth | Meaning |
|---|---|---|
| `GET /health` | none | Liveness; always returns 200 and reports version, deployment role and the active provider count (`-1` if the count query fails). |
| `GET /ready` | none | Real database round-trip; `503` when the database is unavailable or busy. Also reports master-secret degradation. |
| `GET /metrics` | loopback or token | Prometheus text format. |
| `GET /api/v1/public/config` | none | Public feature switches. |

Use `/health` for liveness only. For readiness, require a successful `GET /ready` and JSON `ready: true`: a stopped usage writer can produce HTTP 200 with `ready: false`.

Readiness is the endpoint to put in a container or load-balancer check. Liveness stays 200 even when its provider-count query fails, so a database hiccup does not restart a process that can recover.

## Provider egress proxy

A provider instance may carry an egress proxy as `config.proxy_url`. It is never stored in `config`: it is sealed into `provider_instances.proxy_url_cipher` (AAD bound to the row id) and exposed only as `proxy_url_hint` (`scheme://host:port`) plus `has_proxy_url`. `GET /api/v1/admin/provider-instances/{id}/proxy-url/reveal` returns the plaintext and records an audit event. The driver must declare `egress_proxy_allowed`.

- `http://`, `https://`, `socks5://`, `socks5h://` are passed to the driver HTTP stack.
- `vless://` uses a lazy in-process loopback SOCKS5 bridge for TCP destinations. Transports: RAW/TCP or WebSocket (`ws`); security: `none`, `tls` or `reality`. REALITY requires `sni` and `pbk` (`sid` optional); `pqv` is unsupported. Vision (`xtls-rprx-vision` or `xtls-rprx-vision-udp443`) requires RAW/TCP with TLS 1.3 or REALITY, never WebSocket. The suffix does not enable UDP.
- Invalid or unsupported values fail closed with `proxy_misconfigured` or `proxy_unsupported`; the gateway never silently connects directly.

## Settings that live in the console

Runtime settings are stored in the database and edited in **System settings**. Examples: registration switches, username policy, `max_api_keys_per_user`, `models_public`, protocol conversion, payment and withdrawal switches, price/catalog sync intervals and trusted proxy CIDRs. Metrics exposure is process-level (`HERMES_ROUTER_METRICS_TOKEN`), not a console setting.

The console is the source of truth for these values; environment variables are bootstrap and process-level settings. When a setting is changed in the console, do not also pin a conflicting environment variable and expect the environment to win — the process-level value is read at startup, while the runtime setting is read per request.

## Next

- [Connect a client](./clients.md) — base URLs and headers for each SDK.
- [Operate and monitor](./operate.md) — backups, migrations and the monitoring checklist.
