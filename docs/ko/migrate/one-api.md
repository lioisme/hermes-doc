---
title: one-api에서 마이그레이션
description: one-api와 NewAPI는 같은 계보입니다. NewAPI 매핑을 재사용하되 실제로 중요한 차이를 짧은 체크리스트로 정리합니다.
---

# one-api에서 마이그레이션

one-api와 NewAPI는 채널, 토큰, 사용자, 할당량, 모델 비율, 교환 코드라는 핵심 개념을 공유합니다. [NewAPI 마이그레이션 안내](./newapi.md)가 전체 절차이며, 이 페이지는 명령이나 매핑을 바꾸는 차이만 나열합니다.

## 짧은 체크리스트

1. **포크와 버전을 확인합니다.** NewAPI에는 one-api에 없는 필드(`model_mapping`, 다중 키 채널, 그룹)가 추가됩니다. 내보내기 전에 소스 스키마를 읽으세요.
2. **사용자, 채널, 토큰, 옵션, 교환 코드를 내보냅니다.** 내보내는 동안 소스를 읽기 전용으로 유지합니다.
3. **OpenAI 호환 베이스 URL을 `/v1`로 정규화합니다.** one-api는 종종 `https://host`를 `/v1` 없이 저장합니다. Hermes가 `/chat/completions`를 붙입니다.
4. **소스의 `QuotaPerUnit`으로 할당량을 변환합니다.** 흔한 기본값은 500,000 할당량 = 1 USD이지만 확인하세요.
5. **비율을 100만 토큰당 USD로 변환합니다.** 소스 자체의 비율 기준을 사용하고, 배포가 바꿨다면 기본 `×2`를 가정하지 마세요.
6. **API 키를 재발급합니다.** one-api 토큰 값은 가져올 수 없습니다. 클라이언트에 새 `sk-` 키가 필요합니다.
7. **임시 비밀번호로 사용자를 변환합니다.** 비밀번호 해시는 가져올 수 없습니다.
8. **채널 우선순위/가중치를 라우트 레그로 매핑합니다.** one-api는 채널별로 적용하고 Hermes는 플랫폼 모델 라우트별로 적용합니다.
9. **대응이 없는 것은 버립니다.** 그룹 기반 라우팅/가격, 토큰별 할당량, 모델 허용 목록, IP 허용 목록, 토큰 만료, 구독에는 Hermes 대응이 없습니다.
10. **전환 전에 카나리, 사용량 행, 지갑 변화량으로 검증합니다.**

## NewAPI와의 차이

| 영역 | one-api | Hermes에 미치는 영향 |
|---|---|---|
| 모델 매핑 | 보통 없거나 제한적 | 공개 이름마다 플랫폼 모델을 하나 만들고 명시적으로 라우트합니다. |
| 다중 키 채널 | 일급 개념이 아님 | 키마다 자격 증명을 하나 만듭니다. 기본 라우팅은 credential-major입니다. |
| 가격 | 전역 모델 비율 | 플랫폼 모델당 하나의 전역 가격. 그룹 가격은 사라집니다. |
| 토큰 한도 | 토큰별 할당량/모델/IP 한도가 있을 수 있음 | 키별 한도 없음. 지갑 잔액과 키 활성화/비활성화를 사용합니다. |
| 프로토콜 범위 | 대부분 OpenAI 호환 | `custom`과 `openai-completions`을 사용합니다. 업스트림이 실제로 지원할 때만 Anthropic/Gemini 레그를 추가하세요. |
| 관리자 API | 비슷한 경로, 다른 버전 | NewAPI 호출을 무작정 복사하지 말고 포크의 라우트에 대해 검증하세요. |

## 실행

[NewAPI → 옵션 A](./newapi.md#option-a-normalized-bundle-importer-recommended)

제공된 내보내기는 NewAPI 전용이며 `"source": "newapi"`를 기록합니다. 번들의 `source`를 `one-api`로 지정하세요. `--source one-api`는 번들에 출처가 없을 때만 적용됩니다.

[임포터](/tools/migrate.mjs)를 작업 디렉터리에 내려받으세요.

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node migrate.mjs \
  --source one-api \
  --bundle ./oneapi-bundle.json \
  --target http://127.0.0.1:2017 \
  --dry-run
```

## 검증

NewAPI와 같은 검사를 사용합니다:

- `GET /ready` → HTTP 200, `ready: true`, `provider_instances_active_total > 0`.
- `/v1/models`에 가져온 이름이 포함됨,
- 채팅 카나리가 200을 반환,
- `/api/v1/usage/logs`에 행이 있음,
- 지갑이 청구 금액만큼 감소,
- 드라이런 재실행이 새 행 0개를 보고.

## 한계

한계는 NewAPI와 같습니다. 키/비밀번호 가져오기 없음, 그룹/구독 없음, 키별 할당량 없음, API를 통한 `cache_write_price` 없음, 하나의 지원 인스턴스, 1000 USD 이상 지갑 조정에는 두 번째 재무 관리자가 필요합니다.

## 다음

- [NewAPI에서](./newapi.md) — 전체 매핑과 curl 순서.
- [청구와 지갑](../concepts/billing.md) — 할당량 변환과 원장 동작.
