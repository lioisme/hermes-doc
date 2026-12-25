---
title: Operate & monitor
description: Health and readiness endpoints, Prometheus metrics, structured logs, backup and restore, offline schema migration, and the single-instance operating model.
---

# Operate & monitor

Hermes Router is designed to be operated like a small server: one process, one data directory, one database writer. This page is the checklist.

## Health

| Endpoint | What it proves |
|---|---|
| `GET /health` | The process is alive and serving. It always returns 200; its provider-count query may return `-1` when the database is unavailable. |
| `GET /ready` | A real database round-trip. `503` when the database is unavailable or busy. Also reports `master_secret_source`, `master_secret_degraded`, mail/OAuth decrypt skips and the active provider count. |
| `GET /metrics` | Prometheus text format. Loopback by default; remote access requires a token. |

Use `/health` for liveness only. For readiness, require a successful `GET /ready` and JSON `ready: true`: a stopped usage writer can produce HTTP 200 with `ready: false`.

```bash
curl -fsS http://127.0.0.1:2017/ready
curl -fsS http://127.0.0.1:2017/metrics
```

If `/ready` reports `master_secret_degraded: true`, stop and fix the master key before serving traffic. Upstream credentials encrypted with the missing key cannot be decrypted.

## Logs

- Every response carries an `x-request-id`; use it to correlate usage rows and admin records. General request logs are not guaranteed to include it.
- `HERMES_ROUTER_LOG_FORMAT=json` emits JSON lines.
- `HERMES_ROUTER_LOG_MODE` selects `stdout`, `file` or `both` (default `both` when `HERMES_ROUTER_LOG_DIR` is set). `HERMES_ROUTER_LOG_RETAIN_DAYS` (default 14, range 1–90) prunes rotated files at startup.
- `RUST_LOG=info` is the default filter. Raise it only for a bounded investigation; debug logs can include request metadata.

Logs are not a billing record. The call facts and wallet statements are.

## Backups

There are two correct ways to back up, and one incorrect one.

### 1. Application backup (running instance)

`POST /api/v1/admin/backup` with an admin JWT returns a consistent SQLite snapshot. It checkpoints the WAL and vacuums into a new file. This is the easiest way to get a database copy without stopping the service.

It does **not** include `hermes-router.secret` or `hermes-router.jwt-secret`.

### 2. Full data-directory copy (recommended before upgrades)

```bash
# stop the service first
cp -a /data /data.bak-$(date +%F)
```

This includes the database and both key files. Store the backup somewhere that is not the data volume.

### 3. Incorrect: copying only the database file from a live volume

A raw file copy without a checkpoint can miss WAL pages, and a database without the master key cannot decrypt credentials. Avoid it.

## Restore

`POST /api/v1/admin/restore` accepts a SQLite byte stream (maximum 512 MB) and validates SQLite `integrity_check`, the required host tables (`users`, `channels`, `call_logs`) and a schema generation equal to the running binary. It writes a pending-restore marker; the next `restore` run (with the server stopped) atomically takes over, keeping the previous database as a `.bak-*` file.

Restore only accepts a Hermes backup of the same schema generation. It is not a NewAPI/one-api import path.

## Offline schema migration

```bash
# stop the service
./hermes-router migrate --db /data/hermes-router.db
```

- A missing database is created from the baseline (generation 38).
- Existing generations 35–37 upgrade along the chain 35→36→37→38 in one transaction (schema 36 removes hold/outbox/ledger/health storage; 37 moves routing/credential policies onto their owners; 38 seals the provider egress proxy into `provider_instances.proxy_url_cipher`).
- Any other generation is rejected and the command fails closed; there is no object-by-object repair.
- `--dry-run` runs the chain and rolls back; `--status` reports the current generation without writing.

There is no runtime auto-migration. Starting a binary against a missing or older database fails closed.

## Single-instance model

- SQLite WAL has one writer. A `{db}.lock` lease is taken before write paths.
- A second process pointing at the same database fails fast. Do not run a gateway and a maintenance script against the same file at the same time.
- Kubernetes examples use `replicas: 1` and a `ReadWriteOnce` volume for this reason.
- Multi-node operation is not supported. Do not put two replicas behind a load balancer.

## Monitoring checklist

| Signal | Why |
|---|---|
| `/ready` status | Database reachability and master-key health. |
| `provider_instances_active_total` | Zero means no upstream is configured or every provider is inactive. |
| Inference error rate by failure class | Distinguish client errors from credential, capacity and upstream failures. |
| Failure classes and cooldown | Disabled credentials and process-local cooldowns shrink capacity before users notice; watch `no_available_upstream` and 429/502/503 rates. |
| Wallet integrity / reconciliation | Drift is a financial incident, not a dashboard warning. |
| Disk usage | SQLite growth plus backups; the volume is not a cache. |
| RSS and CPU | Compare against your own baseline; published budgets are gates, not promises. |

The project publishes measurement methods and budgets in `docs/OPERATIONS.md`. Do not treat a synthetic number as a capacity guarantee for your hardware and upstream mix.

## Upgrade checklist

1. Read the changelog and the schema generation.
2. Stop the service.
3. Copy the whole data directory.
4. Run `hermes-router migrate --db …`.
5. Start the new binary.
6. Check `/ready` and one canary request with a real key.
7. Keep the old binary and backup until the canary is stable.

## Next

- [Configuration](./configure.md) — flags and environment variables.
- [Billing & wallet](./../concepts/billing.md) — reconciliation and conservation.
