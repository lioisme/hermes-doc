---
title: Routing & failover
description: Platform models, upstream models, route legs, two routing policies, three credential policies, request-scoped state and the current limits.
---

# Routing & failover

Routing answers one question: given a platform model and a request, which upstream call should be attempted first, and what happens when it fails?

The development console groups routing governance into six tabs at `/console/routing`. These are views, not six routing policies.

## The chain

```text
platform model (what callers ask for)
  └─ route leg (position, priority, weight, active)
       └─ upstream model (the wire ID sent upstream)
            └─ provider (driver, base URL, config, credential policy)
                 ├─ endpoint (base URL + protocol scope)
                 └─ credential (upstream key or account material; priority, weight, position)
```

| Term | Meaning |
|---|---|
| **Provider** | A configured upstream connection: driver, base URL, credential policy and credentials. |
| **Upstream model** | The model ID sent to the provider, for example `agnes-2.0-flash`. |
| **Platform model** | The model name your callers use, with prices, a routing policy and routes. |
| **Route leg** | A link from a platform model to an upstream model, with a position, a priority and a weight. |
| **Endpoint** | A provider-side base URL scoped to one or more protocols. |
| **Credential** | A provider credential carrying priority, weight and position for its provider's credential policy; durable availability is an explicit enabled switch. |

A platform model can have many legs. A leg can point to the same upstream model through different providers. The candidate order is built from active legs, then active upstream models, providers and endpoints. Before the policy order is applied, candidates known to be busy from process-local capacity state are moved behind known-available ones; if every leg is busy, ordering falls back to the policy order.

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
| `rotate` (default) | Starts each request one step further around the rank, so load spreads evenly across credentials. |
| `ordered` | Always the highest-ranked credential. Deterministic primary/backup behaviour. |
| `weighted` | Smooth weighted round-robin by weight inside the top priority layer. Lower-priority credentials are only used when every higher-priority credential refused. |

`rotate` and `weighted` advance their cursor only when a credential is actually attempted; skipped candidates do not consume their turn. Four policy names from earlier versions (`credential_major`, `round_robin_endpoint_major`, `weighted_random`, `fill_first`) are retired and all run as `rotate`. A provider with no credential rows is an anonymous channel: each endpoint is tried once.

## Failure handling and local state

- **Durable availability is one switch.** Credentials and providers have an enabled/disabled state. Disabled credentials are skipped; a provider whose credential rows exist but are all disabled fails closed with `credential_unavailable` and is never treated as anonymous.
- **No persisted health table.** A failing attempt is classified in the current request and advances to the next candidate when responsibility allows. Classified failures feed bounded process-local cooldown state, which is cleared on restart and resettable by an administrator.
- **Responsibility decides rematch.** User responsibility (context length, max tokens, content policy, unsupported parameter/feature, unsupported reasoning effort, 413/415) and gateway responsibility (driver build/unsupported, admission/configuration) terminate without rematch. Upstream responsibility (401/402/403/408/429, 5xx, transport, parse, envelope, capacity/model-unavailable) may rematch.
- **Capacity is transient.** Capacity failures write a short TTL busy marker (`capacity_busy_ttl_secs`, default 30 s, `0` disables it) and do not feed the channel error-rate window; they never open a channel-wide circuit or retire a route association. Requests wait in `queued` only while actually waiting for capacity.
- **Account blocks are explicit rows.** A quota-exhaustion `429` can block an account window `(channel_id, account_key)` with an optional deadline; blocked accounts are fail-closed. Administrators can reset an account window.
- **Budgets and deadlines.** Retry, attempt and total-time budgets are bounded (`upstream_attempt_cap`, `rematch_max_attempts`, `retry_same_leg_max`, `retry_total_time_budget_ms`). Switching to another leg does not sleep, and streaming requests do not fail over after the first byte.
- **Errors surface honestly.** Quota and capacity exhaustion answer HTTP `429` with `Retry-After` (the upstream value or the 60 s / 5 s defaults); upstream failure answers `502`; database busy/unavailable answers `503`. Candidate exhaustion returns the last classified error; the gateway never sleeps through a cooldown.

## Decision log

Every routing decision is recorded in `routing_decisions` with the request id, candidate list, selected route, failure classes and timings. Administrators can inspect it at `/api/v1/admin/routing-decisions` and replay a specific request. This is the primary tool for answering "why did this request go there?".

## Known gaps

- No horizontal scaling: routing state and SQLite are process-local / single-writer.
- No cross-process or persistent concurrency reservation.
- No user/route "group" entity; username reservation is separate.

These gaps are listed so you can plan around them. They are not promised behavior.

## Next

- [Billing & wallet](./billing.md) — what happens after a leg succeeds.
- [API surface](./../reference/api.md) — admin endpoints for models and routes.
