---
title: Sub2API에서 마이그레이션
description: Sub2API 구독 계정, API 키, 잔액, 채널 가격을 Hermes Router에 매핑합니다. 가져올 수 없는 것과 권리 변환 방법을 포함합니다.
---

# Sub2API에서 마이그레이션

Sub2API(`Wei-Shaw/sub2api`)는 NewAPI와 모양이 다릅니다. **계정**은 업스트림 구독 자격 증명이고, **채널**은 가격 그룹이며, **구독**은 기간이 정해진 권리입니다. Hermes에는 공급자, 자격 증명, 플랫폼 모델, 지갑이 있으며 계정, 그룹, 플랜은 없습니다.

아래 매핑은 이 저장소에 포함된 Sub2API 스키마 사본의 **v0.2.27** 버전(`third_party/donors/sub2api/backend/migrations/001_init.sql`, `003_subscription.sql`, `081_create_channels.sql`)을 기준으로 합니다. 실제로 실행하는 버전에 대해 검증하세요.

## 매핑되는 것

| Sub2API | Hermes | 참고 |
|---|---|---|
| `accounts`(platform, type, status, priority) | 공급자 인스턴스 + 자격 증명 + 라우트 우선순위 | 플랫폼과 베이스 URL로 계정을 묶습니다. |
| `accounts.credentials`(암호화된 JSONB) | 자격 증명 평문 | **무작정 복호화할 수 없습니다.** Sub2API 자체 공개/내보내기 경로를 쓰거나 다시 인증하세요. |
| `accounts.type = apikey` | `auth_method = api_key` | 평문 키를 알면 간단합니다. |
| `accounts.type = oauth` | 재발급한 API 키 | 번들 드라이버는 업스트림 OAuth 흐름을 구현하지 않습니다. 업스트림에서 API 키를 발급받으세요. |
| `account_groups` / `groups` | 라우트 레그와 가중치 | Hermes에는 계정 그룹이 없습니다. 원하는 순서를 라우트 우선순위/가중치로 재현하세요. |
| `groups.rate_multiplier` | 플랫폼 모델 판매 배수 또는 가격에 반영 | 전역이며 사용자/그룹별이 아닙니다. |
| `users.balance`(USD 십진수) | 지갑 잔액(micro-USD) | 직접 변환. 할당량 단위가 없습니다. |
| `api_keys.key`(`sk-…`) | 새 `sk-` 키 | **재발급**되며 가져오지 않습니다. |
| `channel_model_pricing`(토큰당 USD) | 플랫폼 모델 가격(100만 토큰당 USD) | 1,000,000을 곱합니다. |
| `redeem_codes` | 교환 코드 | 에스크로에 대해 다시 발행합니다. |
| `user_subscriptions` | 지갑 크레딧 / 할당량 카드 | Hermes에 구독 도메인이 없습니다. |
| `usage_logs` | — | 이전 로그는 Sub2API에 남습니다. |

## 매핑되지 않는 것

- **API 키.** 재발급하고 교체하세요.
- **암호화된 계정 자격 증명.** 평문이나 재인증 흐름이 필요합니다.
- **OAuth 전용 계정.** 자격 증명 획득 방식은 드라이버마다 다르며 Sub2API 계정 비밀번호나 쿠키를 그대로 가져올 수 없습니다. 업스트림에서 API 키를 재발급하거나 드라이버가 선언한 방식에 맞는 자격 증명을 추가하세요. `custom`은 API 키만 받습니다.
- **사용자별 동시성과 계정별 동시성.** Hermes에는 사용자/계정 동시성을 조절하는 설정이 없습니다. 용량은 라우팅과 공급자 설정으로 표현합니다.
- **계정별 HTTP 프록시.** custom 드라이버는 이그레스 프록시를 허용하지 않습니다. 프록시를 네트워크 계층으로 옮기거나 지원하는 드라이버를 사용하세요.
- **그룹, 배타적 그룹, 일/주/월 구독 기간.** 지갑 잔액, 교환 코드, 할당량 카드를 사용하세요.
- **그룹별 가격.** Hermes 가격은 플랫폼 모델별 전역입니다. 하나의 가격을 고르거나 고객 세그먼트별로 플랫폼 모델을 복제하세요.
- **플랜으로서의 구독.** 남은 권리를 지갑 잔액으로 변환하고 1:1 플랜을 약속하지 마세요.

## 사전 점검

1. Sub2API 쓰기를 중지하거나 읽기 전용 모드로 둡니다.
2. 필요한 테이블을 내보냅니다: `users`, `accounts`, `account_groups`, `groups`, `api_keys`, `channel_model_pricing`, `user_subscriptions`, `redeem_codes`.
3. 계정 그룹을 정합니다: (플랫폼, 베이스 URL)당 Hermes 공급자 하나, 계정당 자격 증명 하나.
4. 평문 자격 증명을 확보하거나 재인증이 필요한 계정을 나열합니다.
5. 빈 데이터베이스로 Hermes를 시작하고 초기 관리자를 등록합니다.
6. 미리 자금을 넣는 플랫폼 지갑은 없습니다. 관리자 지갑 조정으로 사용자에게 직접 입금하세요.

PostgreSQL에서 JSON으로 내보내는 예:

```bash
psql "$SUB2API_DSN" -At -c \
  "select json_agg(row_to_json(t)) from (select id,email,balance,status from users) t" \
  > users.json
```

각 테이블에 반복합니다. 암호화된 자격 증명을 공유 머신으로 내보내지 말고 번들을 비밀 값으로 취급하세요.

## 필드 매핑 세부

### 계정 → 공급자와 자격 증명

- `platform`(`anthropic` / `openai` / `gemini`)과 업스트림 베이스 URL로 묶습니다.
- 일치하는 프로토콜로 공급자 인스턴스를 만듭니다:
  - `openai` → `openai-completions`(`/v1`로 끝나는 베이스 URL)
  - `anthropic` → `anthropic-messages`(루트 베이스 URL)
  - `gemini` → `gemini`(루트 베이스 URL)
- 계정당 자격 증명 하나를 만듭니다. `priority`가 라우트 레그 우선순위가 되며 낮을수록 먼저 시도합니다.
- `status = disabled/error` 계정은 건너뛰거나 비활성으로 가져옵니다.

같은 업스트림에 프로토콜 레그가 여러 개 필요하면 엔드포인트를 두 개 만듭니다. OpenAI `/v1`을 먼저 두고 Anthropic/Gemini용 루트를 그다음에 둡니다.

### 가격

`channel_model_pricing`은 **토큰당 USD**를 저장합니다. Hermes는 **100만 토큰당 USD**를 기대합니다:

```text
input_price  = input_price_per_token  × 1,000,000
output_price = output_price_per_token × 1,000,000
cache_price  = cache_read_price_per_token × 1,000,000
```

모델 행에는 캐시 쓰기 가격이 있지만 공개 생성/수정 페이로드는 이를 노출하지 않습니다. 계획이 이것에 의존한다면 멈추고 다시 검토하세요. 해당 API로는 설정할 수 없습니다.

`groups.rate_multiplier`는 그룹별 배수입니다. Hermes는 플랫폼 모델당 하나의 판매 배수를 적용합니다. 배수를 가격에 반영하거나 플랫폼 모델의 `sale_multiplier`를 설정하세요. 하나의 모델 이름으로 서로 다른 그룹의 가격을 보존할 수는 없습니다.

### 잔액과 구독

- `users.balance`는 이미 USD입니다. `wallet/adjust`로 넣습니다.
- 1000 USD 이상의 단일 조정에는 두 번째 재무 관리자가 필요합니다. 크레딧을 나누거나 교환 코드를 발행하세요.
- `user_subscriptions`는 플랜 가격과 미사용 기간으로 남은 가치를 계산한 뒤 지갑에 넣거나 할당량 카드를 발급합니다. 사용한 변환 규칙을 기록하세요. 기술적 매핑이 아니라 정책 결정입니다.
- 만료된 구독은 0이 됩니다. 조용히 잔액으로 변환하지 마세요.

## 마이그레이션 실행

이 저장소에는 **Sub2API 내보내기가 없습니다**. 임포터는 [newapi-bundle.example.json](/examples/newapi-bundle.example.json) 형태의 정규화 번들만 읽습니다. 위 매핑에 따라 내보낸 테이블에서 그 JSON을 만드세요. `--source sub2api`는 증거와 보고서 라벨일 뿐이며 임포터 동작을 바꾸지 않습니다.

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node scripts/migrate.mjs \
  --source sub2api \
  --bundle ./sub2api-bundle.json \
  --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" \
  --admin-pass "$HERMES_ADMIN_PASSWORD" \
  --dry-run
```

드라이런은 NewAPI 경로와 같은 개수를 보고합니다: 공급자, 자격 증명, 업스트림/플랫폼 모델, 라우트, 사용자, 지갑 크레딧, 키, 건너뛴 행, 오류. Sub2API 자체는 검사할 수 없으므로 재인증 및 매핑 불가 행 목록은 사전 점검에서 직접 만들어야 합니다.

계획이 맞으면 `--dry-run` 없이 실행합니다. 소스 사용자 이름이 대상 정책(기본 4–7자 영숫자)에 맞지 않으면 미리 이름을 바꾸거나 `--relax-settings`를 붙입니다. 임포터는 Sub2API에 절대 쓰지 않습니다.

원시 요청을 보고 싶다면 핵심 순서는 [NewAPI 2–6단계](./newapi.md#option-b-curl-the-core-steps)와 같습니다: 공급자 → 자격 증명 → 업스트림 모델 → 플랫폼 모델 → 라우트 → 사용자 → 지갑 → 키.

## 검증

1. `GET /ready`가 0이 아닌 공급자 수를 보여줍니다.
2. `GET /v1/models`에 가져온 플랫폼 모델이 나열됩니다.
3. 플랫폼(Anthropic, OpenAI, Gemini)별 카나리 호출이 200을 반환합니다.
4. `/api/v1/usage/logs`에 호출이 보이고 지갑이 줄어듭니다.
5. `--dry-run`으로 임포터를 다시 실행하면 새 행이 0개이고 건너뛴 집합이 같다고 보고합니다.
6. OAuth 전용 계정은 업스트림에서 재인증한 뒤 API 키를 받아 그 키를 가져옵니다.

잘못된 베이스 URL로 계정을 가져오면 실패는 보통 `upstream_transport` 또는 `driver_build_request`입니다. 라우트가 아니라 엔드포인트를 고치세요.

## 전환과 롤백

- 클라이언트 베이스 URL과 키를 Hermes로 바꿉니다.
- 한 청구 주기 동안 Sub2API를 읽기 전용으로 유지합니다.
- 롤백은 클라이언트를 되돌리는 것이며 Hermes는 Sub2API를 수정하지 않습니다.
- 계획 없이 두 게이트웨이를 같은 업스트림 계정 풀에 실행하지 마세요. 둘 다 같은 구독 한도를 소비하고 서로의 동시성을 알지 못합니다.

## 스킬

NewAPI와 같은 마이그레이션 스킬을 사용합니다. 소스 분석 단계와 Sub2API 특유의 한계를 포함합니다:

- 다운로드: <a href="/skills/migrate-to-hermes-router.md"><code>/skills/migrate-to-hermes-router.md</code></a>

<SkillPrompt />

## 알려진 한계

- 암호화된 자격 증명은 평문이나 재인증이 필요합니다.
- OAuth 전용 계정은 가져올 수 없습니다. 업스트림에서 API 키를 재발급하세요.
- 그룹, 구독, 동시성 한도, 계정별 프록시 없음.
- 키별 할당량, 모델 허용 목록, 만료 없음.
- 1000 USD 이상 단일 지갑 조정에는 두 번째 재무 관리자가 필요합니다.
- `cache_write_price`는 API로 설정할 수 없습니다.

## 다음

- [NewAPI에서](./newapi.md) — 채널 기반 마이그레이션.
- [라우팅과 장애 조치](../concepts/routing.md) — 계정 우선순위가 라우트 우선순위가 되는 방식.
