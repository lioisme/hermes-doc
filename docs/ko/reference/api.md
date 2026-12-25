---
title: API 표면
description: 인그레스 엔드포인트, 인증 헤더, 오류 응답 형식, 프로비저닝과 마이그레이션에 쓰는 핵심 관리 엔드포인트를 설명합니다.
---

# API 표면

게이트웨이는 기본적으로 `0.0.0.0:2017`에 바인딩합니다. 로컬 클라이언트는 `http://127.0.0.1:2017`을 사용합니다. 추론은 `/v1`과 `/v1beta`를 쓰고 계정 및 관리자 작업은 `/api/v1`을 씁니다.

## 추론 인그레스

| 메서드와 경로 | 방언 | 인증 |
|---|---|---|
| `POST /v1/chat/completions` | OpenAI Chat Completions | JWT 또는 `sk-` 키 |
| `POST /v1/responses` | OpenAI Responses | JWT 또는 키 |
| `POST /v1/messages` | Anthropic Messages | JWT 또는 키 |
| `POST /v1/messages/count_tokens` | Anthropic 토큰 수(청구되지 않음) | JWT 또는 키 |
| `POST /v1beta/models/{model}:generateContent` | Gemini | JWT 또는 키 |
| `POST /v1beta/models/{model}:streamGenerateContent?alt=sse` | Gemini SSE | JWT 또는 키 |
| `POST /v1beta/models/{model}:countTokens` | Gemini 토큰 수(청구되지 않음) | JWT 또는 키 |

미디어 및 작업 엔드포인트: `/v1/images/generations`, `/v1/images/edits`, `/v1/embeddings`, `/v1/audio/speech`, `/v1/audio/transcriptions`, `/v1/audio/translations`, `/v1/rerank`, `/v1/videos`, `/v1/videos/{id}`, `/v1/videos/{id}/content`.

모델 및 잔액 보기:

| 메서드와 경로 | 용도 |
|---|---|
| `GET /v1/models` | 라우팅 가능한 레그가 하나 이상 있는 활성 플랫폼 모델 |
| `GET /v1/balance` | Anthropic 형식 잔액 보기 |
| `GET /v1/dashboard/billing/subscription` | OpenAI 형식 구독/한도 보기 |
| `GET /v1/dashboard/billing/credit_grants` | OpenAI 형식 크레딧 보기 |

`/v1/models`는 업스트림 ID가 아니라 **플랫폼 모델 이름**을 반환합니다. 기본적으로 공개(`models_public`)이며 스위치가 꺼져 있으면 키가 필요합니다.

## 인증 헤더

| 헤더 | 허용 값 |
|---|---|
| `Authorization: Bearer …` | JWT 액세스 토큰 또는 `sk-` 키 |
| `x-api-key: …` | JWT 또는 `sk-` 키 |
| `x-goog-api-key: …` | JWT 또는 `sk-` 키 |
| `?key=…` | Gemini 호환. 값이 접근 로그에 남을 수 있으므로 헤더 사용 권장 |

`sk-` 키는 `/v1/*`, `/v1beta/*`와 GatewayAuth를 쓰는 사용량/카탈로그 경로에서 허용됩니다. 계정과 관리 경로에는 JWT가 필요합니다. 모든 응답에는 `x-request-id`가 붙으며 사용량과 의사결정 뷰를 연결할 수 있습니다.

## 오류 응답 형식

OpenAI 스타일:

```json
{
  "error": {
    "message": "The model is not available.",
    "type": "invalid_request_error",
    "param": "model",
    "code": "model_not_found"
  }
}
```

Anthropic 스타일:

```json
{
  "type": "error",
  "error": {
    "type": "invalid_request_error",
    "message": "The model is not available.",
    "code": "model_not_found"
  }
}
```

Gemini 스트리밍/비스트리밍 오류는 모두 Google RPC 응답 형식을 사용합니다. 클라이언트는 HTTP 상태로 분기할 수 있으며, 안정적인 게이트웨이 코드는 `details[0].reason`에 있습니다.

자주 쓰는 고정 오류 코드:

| HTTP | 코드 | 의미 |
|---|---|---|
| 400 | `invalid_payload` | 업스트림이 구조적으로 유효한 요청 본문을 거부했습니다. 파싱할 수 없는 JSON에는 `code`가 없습니다. |
| 400 | `unsupported_parameter` | 선택한 업스트림이 요청한 파라미터를 전달할 수 없습니다. |
| 401 | `invalid_api_key` | 키가 없거나 알 수 없습니다. |
| 401 | `api_key_disabled` | 키는 있지만 비활성입니다. |
| 402 | `insufficient_balance` | 지갑 잔액이 요청에 필요한 금액보다 적습니다. |
| 404 | `model_not_found` | 해당 이름의 플랫폼 모델이 없습니다. 비활성 모델은 `503 model_withdrawn`, 라우트가 없는 모델은 503 코드를 반환합니다. |
| 404 | `protocol_disabled` | 인그레스 프로토콜이 비활성화되었습니다. |
| 422 | `modality_unsupported` | 대상 방언이 요청된 모달리티를 표현할 수 없습니다. |
| 429 | `rate_limit_exceeded` | 보호 한도에 걸렸습니다. |
| 429 | `provider_capacity_exhausted` / `provider_credential_cooling` | 용량 소진 또는 자격 증명 쿨다운 중; `Retry-After` 포함. |
| 502 | `upstream_transport` | 업스트림 연결, 응답 또는 드라이버 요청 구성이 실패했습니다. |
| 503 | `no_available_upstream` | 요청을 처리할 라우트나 자격 증명이 없습니다. |
| 503 | `credential_unavailable` | 공급자에 사용 가능한 자격 증명이 없습니다(예: 모든 행 비활성). |
| 503 | `upstream_quota_exhausted` | 업스트림이 할당량 이유로 계정을 거부했습니다. |
| 503 | `model_withdrawn` | 플랫폼 모델이 활성 상태가 아닙니다. |
| 503 | `db_busy` / `db_unavailable` | 데이터베이스 쓰기 경합 또는 사용 불가. |

업스트림 상태 코드와 오류 본문은 그대로 전달되지 않습니다. 클라이언트는 인그레스 방언으로 게이트웨이가 만든 응답을 봅니다.

## 핵심 관리 엔드포인트

| 메서드와 경로 | 용도 |
|---|---|
| `POST /api/v1/admin/provider-instances` | 공급자 생성(드라이버, 베이스 URL, 엔드포인트, 프로토콜). |
| `POST /api/v1/admin/provider-instances/{id}/credentials` | 자격 증명 추가. 업스트림에 대해 검증합니다. |
| `POST /api/v1/admin/provider-instances/{id}/models` | 업스트림 모델 하나 추가(`vendor_model_id`). |
| `POST /api/v1/admin/provider-instances/{id}/catalog` | 업스트림 `/models` 목록을 가져와 upsert합니다. |
| `POST /api/v1/admin/provider-instances/{id}/catalog/bind` | 선택한 업스트림 모델 ID를 가져옵니다. |
| `POST /api/v1/admin/physical-models/batch` | 업스트림 모델 일괄 생성(레거시 채널 ID 경로). |
| `POST /api/v1/admin/virtual-models` | 가격과 배수를 포함한 플랫폼 모델 생성. |
| `POST /api/v1/admin/virtual-models/{id}/routes` | 플랫폼 모델을 업스트림 모델에 연결. |
| `POST /api/v1/admin/users` | 사용자 생성. |
| `POST /api/v1/admin/users/{id}/wallet/adjust` | USD로 지갑 조정. 1000 이상은 두 번째 재무 관리자 필요. |
| `POST /api/v1/admin/mint-requests/{id}/approve` | 두 번째 재무 관리자가 대액 지갑 조정을 승인. |
| `POST /api/v1/admin/marketing/codes` | 기프트 코드 배치 생성. |
| `POST /api/v1/keys` | 사용자 API 키 생성(사용자 본인의 JWT만). 접두사 기본값 `sk`(`api_key_prefix`). |
| `POST /api/v1/admin/backup` | 일관된 SQLite 스냅샷 다운로드. |
| `GET /health`, `GET /ready`, `GET /metrics` | 운영 표면. |

`/health`는 생존 확인용입니다. 준비 상태는 `GET /ready` 성공과 JSON의 `ready: true`를 함께 확인하세요. 사용량 기록기가 멈추면 HTTP 200이어도 `ready: false`일 수 있습니다.

## 목록 알림(개발 버전, 0.0.4 미포함)

- `GET /api/v1/events/{topic}`
- `GET /api/v1/admin/events/{topic}`
- `topic`: `calls`, `wallet`, `credentials`

내 목록은 `Authorization: Bearer <JWT>`, 관리 목록은 관리자 JWT로 인증합니다. 관리용 `credentials`에서만 선택적으로 `instance_uid`로 필터링합니다. SSE의 `ready`와 `change`는 최소한의 알림입니다. 해당 목록만 다시 조회하고 상세는 갱신하지 않습니다. 전체 레코드나 추론 토큰은 보내지 않습니다.

폐기된 `POST /api/v1/admin/channels` 경로는 `405`를 반환합니다. 새 작업에는 `provider-instances`를 사용하세요. 레거시 `channels` 엔드포인트는 채널 ID 일괄 작업과 상태 스냅샷에 남아 있습니다.

저장소에는 [`docs/API.md`](https://github.com/lioisme/hermes-router/blob/main/docs/API.md)도 함께 있습니다. 동봉 문서와 라우트 조립이 다르면 코드가 우선입니다. 이 페이지는 통합에 중요한 엔드포인트만 나열합니다.

## 다음

- [번들 드라이버](./drivers.md) — 자체 5개와 공개 벤더 17개 드라이버 crate.
- [NewAPI에서 마이그레이션](../migrate/newapi.md) — 이 엔드포인트들을 실제 순서로.
