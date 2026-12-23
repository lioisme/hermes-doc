---
title: NewAPI에서 마이그레이션
description: NewAPI 채널, 토큰, 할당량을 Hermes 공급자, 키, micro-USD 지갑으로 옮기는 검증된 필드 매핑. 드라이런 임포터, 전환, 롤백을 포함합니다.
---

# NewAPI에서 마이그레이션

이 안내는 두 데이터 모델이 같다고 가정하지 않고 NewAPI 배포를 Hermes Router로 옮깁니다. 전환 시간을 잡기 전에 “마이그레이션되지 않는 것” 표를 읽으세요. API 키와 비밀번호 두 항목은 아예 가져올 수 없습니다.

매핑은 이 저장소의 NewAPI 원본 스키마(`third_party/donors/new-api/model/channel.go`, `token.go`)와 `docs/API.md`의 Hermes 엔드포인트에 대해 검증했습니다. NewAPI donor 6e40d9a6(2026-12-05, release 라인 v1.0.0-rc.52) 실제 빌드 + SQLite에서 Hermes로의 실주행도 완료했습니다. 아래 명령은 로컬 검증 실행에서 쓴 정확한 순서입니다. 실행 중인 게이트웨이, 결정론적 OpenAI 호환 업스트림, 사용량 행, 지갑 변화량입니다. 공개 주장은 그 실행이 입증한 것에 한정됩니다.

## 마이그레이션되는 것

| NewAPI | Hermes | 참고 |
|---|---|---|
| `channels` 행 | 공급자 인스턴스 + 채널 + 엔드포인트 + 자격 증명 | 채널 하나가 공급자 하나가 됩니다. 여러 키는 여러 자격 증명이 됩니다. |
| `channel.models`(CSV) | 업스트림 모델(`vendor_model_id`) | 모델당 행 하나. |
| `channel.model_mapping` | 플랫폼 모델 이름 + 라우트 레그 | “요청 이름 → 업스트림 이름” 관계가 플랫폼 모델 → 업스트림 모델이 됩니다. |
| `channel.priority` / `weight` | 라우트 레그 `priority` / `weight` | 가중치는 채널이 아니라 플랫폼 모델별입니다. |
| `channel.status` | — | 내보내기는 `status = 1`인 채널만 가져옵니다. 비활성 채널은 건너뛰며 비활성 상태로 가져오지 않습니다. |
| `tokens` 행 | 사용자 `sk-` API 키 | **재발급**되며 가져오지 않습니다. |
| `users.quota` | micro-USD 지갑 잔액 | 소스의 `QuotaPerUnit`으로 변환합니다. |
| `tokens.remain_quota` | — | 키 재발급 참고용이며 지갑에 더해지지 않습니다. |
| 사용자 계정 | Hermes 사용자 | 비밀번호 해시는 가져올 수 없습니다. |
| 교환 코드 | 교환 코드 | 다시 발행합니다. 이전 코드는 가져올 수 없습니다. |
| 모델 비율 / 가격 | 플랫폼 모델 가격 | 100만 토큰당 USD. |
| 사용량 로그 | — | 이전 로그는 NewAPI에 남습니다. Hermes는 새 원장을 시작합니다. |
| 결제 이력 | — | 마이그레이션하지 않습니다. 감사를 위해 이전 인스턴스를 읽기 전용으로 유지하세요. |

## 마이그레이션되지 않는 것

- **API 키.** Hermes는 해시와 암호문 사본을 저장하며 가져오기 엔드포인트가 없습니다. 모든 호출자에게 새 키가 필요합니다.
- **비밀번호.** 임시 비밀번호로 사용자를 만들고 재설정하게 하거나 재설정 흐름을 완료하세요.
- **그룹 기반 라우팅과 가격.** Hermes 가격은 플랫폼 모델별 전역이며 사용자별/그룹별 배수가 없습니다. 하나의 전역 가격을 쓰거나 고객 세그먼트별로 플랫폼 모델을 복제하세요.
- **토큰별 할당량, 모델 허용 목록, IP 허용 목록, 만료.** Hermes API 키에는 `is_active`만 있습니다. 지출 한도는 지갑에 있습니다.
- **구독/플랜.** Hermes의 도메인이 아닙니다.
- **과거 로그와 결제 기록.**
- **`cache_write_price`.** 데이터베이스 열은 있지만 생성/수정 DTO가 노출하지 않습니다. API로 설정할 수 있는 것은 캐시 읽기 가격뿐입니다.

## 사전 점검

1. **소스의 쓰기를 중지**하거나 읽기 전용 모드로 둡니다. 사용자가 토큰을 만드는 동안 실행하는 마이그레이션은 행을 놓칩니다.
2. **소스 테이블을 JSON/CSV로 내보냅니다.** 최소한 사용자, 채널, 토큰, 옵션(모델 비율과 `QuotaPerUnit`), 교환 코드.
3. **빈 데이터베이스로 대상 Hermes 인스턴스**를 준비합니다. 관리자보다 먼저 사용자를 만들지 마세요.
4. **브라우저나 API로 첫 Hermes 계정을 등록합니다.** 그 계정이 `super_admin`이 됩니다.
5. **업스트림 베이스 URL과 평문 키를 수집합니다.** Hermes는 NewAPI 자격 증명을 복호화할 수 없으므로 마이그레이션 번들에 원본 키 자료가 필요합니다.
6. **소스 사용자 이름이 대상 정책에 맞는지 확인합니다.** 기본은 4–7자 영숫자입니다. 미리 이름을 바꾸거나 가져오기에 `--relax-settings`를 붙입니다(상한 64, 자유 문자 집합).

::: danger 같은 Hermes 데이터베이스에 두 쓰기자를 실행하지 마세요
게이트웨이와 마이그레이션 스크립트가 동시에 쓰면 안 됩니다. 유지보수 인스턴스에 스크립트를 실행하거나 스크립트가 도는 동안 게이트웨이를 중지하세요. 단일 쓰기자 임대가 두 번째 프로세스를 어차피 거부합니다.
:::

## 필드 매핑 세부

### 공급자와 베이스 URL

NewAPI 채널은 보통 `base_url`을 `https://host` 또는 `https://host/v1`로 저장합니다. Hermes는 프로토콜 경로를 붙입니다:

| 프로토콜 | Hermes가 붙이는 것 | 올바른 업스트림 베이스 |
|---|---|---|
| `openai-completions` | `/chat/completions` | `https://host/v1` |
| `openai-responses` | `/responses` | `https://host/v1` |
| `anthropic-messages` | `/v1/messages` | `https://host` |
| `gemini` | `/v1beta/models/...` | `https://host` |

모든 OpenAI 호환 채널을 `/v1` 형식으로 정규화하세요. 같은 업스트림이 Anthropic이나 Gemini도 네이티브로 지원하면 엔드포인트를 두 개 만들고 OpenAI 엔드포인트를 먼저 두세요(자격 증명 검증과 카탈로그 가져오기가 첫 번째 활성 엔드포인트를 사용합니다).

내장 드라이버가 아닌 OpenAI 호환 업스트림에는 `driver_name: "custom"`을 사용하세요. 내장 드라이버는 [내장 드라이버](../reference/drivers.md)에 나열되어 있습니다.

### 할당량과 가격

NewAPI의 기본 할당량 단위는 `500,000` 할당량 = 1 USD입니다. 하드코딩하지 말고 소스 설정에서 `QuotaPerUnit`을 읽으세요:

```text
balance_usd = quota / QuotaPerUnit
balance_micros = balance_usd × 1,000,000
```

가격에 대해 NewAPI의 비율 규칙은 다음과 같습니다:

```text
input_price_usd_per_1m  = model_ratio × 2
output_price_usd_per_1m = model_ratio × completion_ratio × 2
cache_price_usd_per_1m  = model_ratio × cache_ratio × 2
```

이는 기본 `$0.002 / 1K tokens` 비율 기준을 가정합니다. 소스가 비율 기준을 바꿨거나 채널별 가격을 쓰면 관리 UI에 표시되는 가격을 기준으로 삼고 공식을 무작정 적용하지 마세요.

### 사용자와 지갑

- 각 사용자를 대상 정책을 충족하는 임시 비밀번호(기본: 8자 이상, 대문자/소문자/숫자)로 만듭니다.
- `POST /api/v1/admin/users/{id}/wallet/adjust`로 `balance_usd`를 넣습니다.
- **1000 USD 이상**의 단일 조정은 `202`를 반환하고 두 번째 재무 관리자가 `/api/v1/admin/mint-requests/{id}/approve`로 승인해야 합니다. 더 큰 잔액은 1000 미만 조정 여러 개로 나누거나 데이터베이스 수준에서 두 번째 재무 관리자를 만드세요.
- 미리 자금을 넣는 플랫폼 지갑이나 플랫폼 계정은 없습니다. 사용자 잔액은 입금 시 바로 지갑 명세로 기록되고 미커버 사용량은 명시적 미수금이 됩니다.

## 마이그레이션 실행

<a id="option-a-normalized-bundle-importer-recommended"></a>

### 옵션 A — 정규화된 번들 + 임포터(권장)

실제 운영에서는 먼저 NewAPI를 중지하고 `/tools/export-newapi.mjs`로 실제 SQLite를 내보냅니다(`node export-newapi.mjs --db ./newapi.db --out ./newapi-bundle.json`). `--temp-password`를 생략하면 내보내기가 사용자마다 고유하고 정책을 충족하는 비밀번호를 생성합니다. 지정하면 모든 사용자에게 같은 값을 쓰므로 대상 정책을 충족해야 하며 마이그레이션 후 교체해야 합니다. 아래 dry-run은 그 번들에 대해 실행합니다.

내보낸 데이터로 번들을 만듭니다. 번들 형식은 내려받을 수 있는 임포터와 [SKILL](#skill)에 문서화되어 있습니다. 그다음:

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node migrate.mjs \
  --bundle ./newapi-bundle.json \
  --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" \
  --admin-pass "$HERMES_ADMIN_PASSWORD" \
  --dry-run
```

계획을 검토합니다: 개수, 건너뛴 행, 지갑 합계, 이름 충돌, 모든 URL 정규화. 그런 다음 `--dry-run` 없이 실행합니다:

```bash
node migrate.mjs --bundle ./newapi-bundle.json --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" --admin-pass "$HERMES_ADMIN_PASSWORD"
```

임포터 다운로드: <a href="/tools/migrate.mjs"><code>/tools/migrate.mjs</code></a>. 공급자, 업스트림 모델, 플랫폼 모델을 이름 기준으로 멱등 처리하며 다시 실행하면 기존 행을 건너뛰고 보고합니다. 소스에는 절대 쓰지 않습니다.

<a id="option-b-curl-the-core-steps"></a>

### 옵션 B — 핵심 단계를 curl로 실행

모든 요청을 직접 보고 싶을 때 사용합니다. 경로와 본문은 임포터가 호출하는 것과 같습니다.

**1. 초기 관리자로 로그인**

```bash
BASE=http://127.0.0.1:2017
TOKEN=$(curl -sS -X POST "$BASE/api/v1/auth/login" \
  -H 'content-type: application/json' \
  -d '{"username":"gwadm","password":"..."}' | jq -r .access_token)
```

**2. 공급자 생성**

```bash
PI=$(curl -sS -X POST "$BASE/api/v1/admin/provider-instances" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{
    "id": "newapi-ch1",
    "display_name": "newapi-ch1",
    "driver_name": "custom",
    "protocols": ["openai-completions"],
    "base_url": "https://upstream.example/v1",
    "is_public": true
  }' | jq -r .provider_instance.id)
```

**3. 업스트림 자격 증명 추가**

```bash
curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/credentials" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"label":"newapi-key-1","api_key":"sk-upstream-…","auth_method":"api_key","visibility":"public"}'
```

이 호출은 기본적으로 `GET {base_url}/models`에 대해 검증합니다. 업스트림이 `/models`를 구현하지 않으면 숫자 채널 ID를 쓰는 레거시 일괄 경로를 사용하세요:

```bash
CH=$(curl -sS "$BASE/api/v1/admin/channels?page=1&page_size=100" \
  -H "Authorization: Bearer $TOKEN" | jq -r '.channels[] | select(.slug=="newapi-ch1") | .id')

curl -sS -X POST "$BASE/api/v1/admin/channels/$CH/credentials/batch" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"credentials":[{"label":"k1","api_key":"sk-upstream-…"}]}'
```

**4. 업스트림 모델 가져오기**

```bash
# Pull the upstream catalog (requires GET /models)
curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/catalog" \
  -H "Authorization: Bearer $TOKEN"

# Or add one model and capture its mdl_ id
MDL=$(curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/models" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"vendor_model_id":"gpt-4o-mini"}' | jq -r .instance_model.id)
```

**5. 플랫폼 모델과 라우트 생성**

```bash
VM=$(curl -sS -X POST "$BASE/api/v1/admin/virtual-models" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{
    "name":"gpt-4o-mini",
    "input_price":0.15,
    "output_price":0.60,
    "cache_price":0.075,
    "model_tier":"normal",
    "pricing_mode":"per_token",
    "is_active":true
  }' | jq -r .virtual_model.id)

curl -sS -X POST "$BASE/api/v1/admin/virtual-models/$VM/routes" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d "{\"physical_model_uid\":\"$MDL\",\"priority\":0,\"weight\":100}"
```

**6. 사용자, 지갑, 키 생성**

```bash
curl -sS -X POST "$BASE/api/v1/admin/users" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"username":"alice","password":"Temp#Passw0rd","email":"alice@example.com","email_verified":true}'

UID=$(curl -sS "$BASE/api/v1/admin/users/by-username/alice" \
  -H "Authorization: Bearer $TOKEN" | jq -r .user.id)

curl -sS -X POST "$BASE/api/v1/admin/users/$UID/wallet/adjust" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"amount":25.0,"memo":"newapi quota"}'

# Each user logs in and creates their own key; there is no admin endpoint for this.
UTOKEN=$(curl -sS -X POST "$BASE/api/v1/auth/login" \
  -H 'content-type: application/json' \
  -d '{"username":"alice","password":"Temp#Passw0rd"}' | jq -r .access_token)

curl -sS -X POST "$BASE/api/v1/keys" \
  -H "Authorization: Bearer $UTOKEN" -H 'content-type: application/json' \
  -d '{"name":"newapi-token-1"}'
```

## 검증

이 검사를 순서대로 실행하고 모두 통과하기 전에는 트래픽을 전환하지 마세요.

```bash
# 1. Readiness and a non-zero provider count
curl -fsS "$BASE/ready"

# 2. The platform model is visible
curl -fsS "$BASE/v1/models" -H "Authorization: Bearer sk-…"

# 3. A canary call
curl -fsS "$BASE/v1/chat/completions" \
  -H "Authorization: Bearer sk-…" -H 'content-type: application/json' \
  -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"ping"}]}'

# 4. The call appears in usage and the wallet decreased
curl -fsS "$BASE/api/v1/usage/logs?page=1&page_size=5" -H "Authorization: Bearer $UTOKEN"
curl -fsS "$BASE/api/v1/wallet" -H "Authorization: Bearer $UTOKEN"

# 5. Cross-protocol canaries (if those ingress dialects are exposed)
curl -fsS "$BASE/v1/messages" -H "x-api-key: sk-…" -H 'content-type: application/json' \
  -d '{"model":"gpt-4o-mini","max_tokens":32,"messages":[{"role":"user","content":"ping"}]}'

curl -fsS "$BASE/v1beta/models/gpt-4o-mini:generateContent" -H "x-goog-api-key: sk-…" \
  -H 'content-type: application/json' \
  -d '{"contents":[{"role":"user","parts":[{"text":"ping"}]}]}'
```

이 사이트의 로컬 검증은 실행 중인 게이트웨이와 결정론적 OpenAI 호환 업스트림에 대해 1–4단계를 수행한 뒤 청구 행과 지갑 변화량을 검증합니다. 증거는 저장소의 비공개 검증 로그에 기록되어 있으며 위 명령은 공개용 등가물입니다.

## 전환과 롤백

1. 소스를 읽기 전용으로 계속 실행합니다.
2. DNS나 클라이언트 베이스 URL을 Hermes로 바꿉니다.
3. 정해진 교체 기간에 새 `sk-` 키를 배포합니다. 기존 NewAPI 키는 전환 시점에 작동을 멈춥니다. 호환 shim은 없습니다.
4. 한 청구 주기 동안 오류율, 자격 증명 상태, 지갑 무결성을 봅니다.
5. 관찰 기간이 끝나면 소스를 폐기합니다. 감사를 위해 데이터베이스의 오프라인 사본을 보관하세요.

롤백은 소스로 베이스 URL/키를 되돌리는 스위치입니다. Hermes가 자체 원장과 로그를 쓰므로 Hermes 데이터를 되돌릴 필요가 없습니다. 이전 인스턴스의 기록은 그대로 남아 있습니다.

<a id="skill"></a>

## 스킬
마이그레이션 스킬을 코딩 에이전트에 복사하면 같은 가드레일로 인벤토리, 드라이런, 가져오기, 검증을 수행하게 할 수 있습니다:

<SkillPrompt />

다운로드: <a href="/skills/migrate-to-hermes-router.md"><code>/skills/migrate-to-hermes-router.md</code></a>

## 알려진 한계

- API 키나 비밀번호 가져오기 없음.
- 사용자별/그룹별 가격, 구독, 키별 할당량, 모델 허용 목록, IP 허용 목록, 만료 없음.
- API를 통한 `cache_write_price` 없음.
- 두 번째 관리자는 데이터베이스 업데이트가 필요합니다.
- 1000 USD 이상 단일 지갑 조정에는 두 번째 재무 관리자가 필요합니다.
- 이전 로그, 결제 기록, 교환 코드는 가져오지 않습니다.

## 다음

- [Sub2API에서](./sub2api.md) — 채널 대신 구독 계정.
- [청구와 지갑](../concepts/billing.md) — 요청 최종 정산과 지갑 명세.
