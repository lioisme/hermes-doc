---
title: Routing & failover
description: Platform models, upstream models, route legs, two routing policies, three credential policies, persistent credential health and the current limits.
---

# Routing & failover

Routing answers one question: given a platform model and a request, which upstream call should be attempted first, and what happens when it fails?

## The chain

```text
platform model (what callers ask for)
  └─ route leg (position, priority, weight, active)
       └─ upstream model (the wire ID sent upstream)
            └─ provider (driver, base URL, config, credential policy)
                 ├─ endpoint (base URL + protocol scope)
                 └─ credential (upstream API key; priority, weight, position)
```

| Term | Meaning |
|---|---|
| **Provider** | A configured upstream connection: driver, base URL and credentials. |
| **Upstream model** | The model ID sent to the provider, for example `agnes-2.0-flash`. |
| **Platform model** | The model name your callers use, with prices and routes. |
| **Route leg** | A link from a platform model to an upstream model, with a position, a priority and a weight. |
| **Endpoint** | A provider-side base URL scoped to one or more protocols. |
| **Credential** | A provider credential. It carries a priority, a weight and a position for its provider's credential policy, and its health is persisted. |

A platform model can have many legs. A leg can point to the same upstream model through different providers. The candidate order is built from active legs, then active upstream models, providers and endpoints.

## Two routing policies

Upstream models never report whether they are busy or idle. The platform model asks its legs in the order its routing policy gives, and moves to the next leg as soon as the current one refuses.

| Policy | Order |
|---|---|
| `ordered` (default) | Legs in their explicit position, smallest first; legs at the same position by creation order. The first leg that accepts serves the request; a refusal hands over to the next one. |
| `weighted` | Legs grouped by ascending priority; inside each priority layer, smooth weighted round-robin picks the first leg by weight, and the remaining legs of the layer are fallbacks. Lower layers are only asked when every higher layer refused. |

`ordered` is the answer to "primary, then backup, then backup of the backup": the order is what you see in the console and it never rotates. `weighted` spreads traffic across legs that should share the work; set equal weights for an even split.

Six policy names from earlier versions (`priority_weight`, `weighted_round_robin`, `failover`, `random`, `least_inflight`, `least_cost`) are retired. Rows that still carry one keep a defined meaning: `failover` and `least_cost` run as `ordered`, the other four run as `weighted`.

## Three credential policies

Inside the provider of a chosen leg, the credential policy decides which credential is tried first. Credentials are ranked by priority (higher first), then position. Each credential walks every endpoint by priority before the next credential is used, and the list is cut at `upstream_attempt_cap`.

| Policy | First credential |
|---|---|
| `rotate` (default) | Starts each request at a cursor that advances once per request, so load spreads evenly across credentials. |
| `ordered` | Always the highest-ranked credential. Deterministic primary/backup behaviour. |
| `weighted` | Smooth weighted round-robin by weight inside the top priority layer. Lower-priority credentials are only used when every higher-priority credential refused. |

Four policy names from earlier versions (`credential_major`, `round_robin_endpoint_major`, `weighted_random`, `fill_first`) are retired and all run as `rotate`.

## Credential health

| State | Selected? | Persisted? | Written when |
|---|---|---|---|
| `active` | yes | yes | Any successful call also refreshes health. |
| `cooling` | no, until `cooldown_until` | yes | `429` (at least 30 s) or `5xx` (60 s). |
| `disabled` | no | yes | Upstream rejects auth, balance or permission (`401/403/402`). |
| `retired` | no | yes | No code path writes it today; if present, it is honored as a blocking state. |

A missing health row means selectable (equivalent to `active`). `disabled` has no manual restore button in the current console; recovery is by replacing the credential or removing the health row. `retired` is permanently excluded, but no admin action currently sets it.

In-process circuit breaking is a second layer. Demotion writes one of three covering keys: `(channel, *, *)`, `(channel, endpoint, *)` or `(channel, *, credential)` — never a combined triple. Each key has `Closed / Open / HalfOpen`, exponential cooldown capped by `resilience_backoff_cap_secs` (default 3600 s, maximum 86400 s), and one half-open probe.

## Failure handling

- Switching to another leg does not sleep.
- Same-leg retry is off by default (`retry_same_leg_max = 0`) and applies only to transport and parse failures.
- A classification determines the demotion level: credential, endpoint, channel, or no demotion.
- Streaming requests do not fail over after the first byte.
- Candidate exhaustion returns the last error; the upstream `Retry-After` sizes cooldown and account windows but is not echoed as a response header, and the gateway does not sleep through the cooldown.
- Client disconnects and exhausted candidates are terminal.
- The account window (`channel_id`, `account_key`) can permanently block an account after a quota-exhaustion 429. It is fail-closed: if every account is blocked, the attempt sequence is empty and the route layer moves on.
- A channel-level error-rate window (60 s, at least 20 samples, ≥65% failures) makes that channel step aside for the round.

## Settings

| Key | Default | Range |
|---|---|---|
| `leg_cooldown_secs` | 60 | 0–3600; 0 disables circuit breaking |
| `upstream_attempt_cap` | 6 | 1–32 |
| `rematch_max_attempts` | 8 | 1–64 |
| `retry_same_leg_max` | 0 | 0–5 |
| `retry_total_time_budget_ms` | 0 | 0–600000 |
| `resilience_failure_threshold` | 1 | 1–10 |
| `resilience_backoff_multiplier_permille` | 2000 | 1000–10000 |
| `resilience_backoff_cap_secs` | 3600 | 60–86400 |
| `resilience_error_rate_window_secs` | 60 | 0–3600; 0 disables |
| `resilience_error_rate_min_samples` | 20 | 1–1000 |
| `resilience_error_rate_threshold_permille` | 650 | 1–1000 |
| `resilience_half_open_probes` | 1 | 1–10; currently unused — the breaker admits exactly one probe |
| `rematch_on_empty` | true | Retry a 200 response with empty content |

## Known gaps

- No horizontal scaling: routing state and SQLite are process-local / single-writer.

These gaps are listed so you can plan around them. They are not promised behavior.

## Next

- [Billing & wallet](./billing.md) — what happens after a leg succeeds.
- [API surface](./../reference/api.md) — admin endpoints for models and routes.
