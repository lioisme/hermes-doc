---
title: 빠른 시작
description: Docker로 Hermes Router를 실행하고, 첫 관리자를 만들고, 공급자와 모델을 추가하고, API 키를 발급해 약 5분 만에 첫 청구 요청을 보냅니다.
---

# 빠른 시작

이 안내는 빈 데이터 디렉터리에서 시작해 청구되는 `chat/completions` 호출 하나로 끝납니다. Docker를 가정합니다. 릴리스 바이너리를 쓰는 경우에도 프로세스를 시작한 뒤 단계는 같습니다.

## 시작하기 전에

- Docker 또는 사용하는 플랫폼의 릴리스 바이너리.
- 호스트의 `2017` 포트가 비어 있어야 합니다.
- 업스트림 공급자 베이스 URL과 API 키. OpenAI 호환 공급자면 무엇이든 되며, 예제에서는 내장 `agnes` 드라이버를 사용합니다.
- 환경 변수는 필요 없습니다. 마스터 키와 JWT 키는 자동 생성됩니다. 데이터베이스는 첫 시작 전에 `migrate`로 한 번 생성해야 합니다.

## 1. 게이트웨이 실행

```bash
docker volume create hermes-router-data
docker run --rm -v hermes-router-data:/data ghcr.io/lioisme/hermes-router:latest migrate
docker run -d --name hermes-router \
  -p 127.0.0.1:2017:2017 -v hermes-router-data:/data \
  ghcr.io/lioisme/hermes-router:latest
```

`http://127.0.0.1:2017`을 여세요. 내장 콘솔은 동일 출처를 사용하며 [hermes-web을 별도로 배포](./configure.md)할 수도 있습니다. 바이너리라면 같은 디렉터리에서 `./hermes-router migrate` 후 `./hermes-router`를 실행하세요.

컨테이너가 시작되면 레디니스를 확인합니다:

```bash
curl -fsS http://127.0.0.1:2017/ready
```

`/health`는 생존 확인용입니다. 준비 상태는 `GET /ready` 성공과 JSON의 `ready: true`를 함께 확인하세요. 사용량 기록기가 멈추면 HTTP 200이어도 `ready: false`일 수 있습니다.

## 2. 첫 계정 등록

콘솔에서 **등록**을 선택합니다. **처음 등록한 사용자가 관리자**(`super_admin`)가 됩니다. 이후 등록은 일반 사용자입니다.

기본 비밀번호도, 미리 만들어진 계정도 없습니다. 이메일이 기본으로 활성화되어 있으면 양식에서 이메일 주소를 묻습니다. 이메일 인증은 기본적으로 꺼져 있습니다.

::: warning 이 계정을 안전하게 보관하세요
초기 관리자는 콘솔에서 삭제하거나 비활성화할 수 없습니다. 두 번째 관리자를 만드는 API가 없습니다. 팀 운영을 계획하기 전에 [FAQ](./../reference/faq.md#can-i-have-more-than-one-administrator)를 읽어 보세요.
:::

## 3. 라우트 만들기

콘솔에서 체인 위쪽에서 아래로 내려가며 설정합니다:

1. **공급자** — 공급자 인스턴스: 표시 이름, 드라이버, 베이스 URL, 하나 이상의 자격 증명.
2. **업스트림 모델** — 해당 공급자로 보내는 모델 ID(예: `agnes-2.0-flash`). 콘솔에서 직접 입력하는 대신 공급자의 `/models` 목록을 가져올 수 있습니다.
3. **플랫폼 모델** — 호출자가 사용할 모델 이름(예: `my-model`). 입력, 출력, 캐시 가격을 100만 토큰당 USD로 지정합니다.
4. **라우팅 규칙** — 플랫폼 모델을 하나 이상의 업스트림 모델에 연결하고 가중치와 우선순위를 정합니다.
5. **지갑** — 관리자 지갑 조정으로 계정에 크레딧을 넣거나 사용자에게 기프트 코드를 발급합니다.
6. **API 키** — **API 키** 화면에서 키를 만들어 복사합니다. 전체 값은 생성 시 반환되며 본인이 나중에 다시 볼 수 있습니다.

첫 실행이라면 이 모든 것을 공급자 하나, 업스트림 모델 하나, 플랫폼 모델 하나, 라우트 하나에 담을 수 있습니다.

## 4. 호출

```bash
curl http://127.0.0.1:2017/v1/chat/completions \
  -H "Authorization: Bearer sk-…" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "my-model",
    "messages": [{ "role": "user", "content": "Hello!" }]
  }'
```

어떤 OpenAI SDK든 됩니다. `base_url`을 `http://127.0.0.1:2017/v1`로 두고 `sk-…` 키를 사용하세요.

## 5. 청구서 확인

콘솔에서 **청구**를 엽니다. 호출이 플랫폼 모델, 키, 토큰 수, 가격, 정산 상태와 함께 나타나야 합니다.

지갑 잔액은 청구된 금액만큼 줄어야 합니다. 잔액이 0이면 업스트림 호출 전에 요청이 거부됩니다. 호출 도중 잔액이 바닥나면 차액은 조용히 사라지지 않고 미수금으로 기록됩니다.

## 문제 해결

| 증상 | 보통의 의미 |
|---|---|
| `model_not_found` | 해당 이름의 플랫폼 모델이 없습니다. 비활성 모델은 `503 model_withdrawn`, 라우트가 없는 모델은 503 코드를 반환합니다. |
| `no_available_upstream` | 라우트 레그나 자격 증명이 요청을 처리할 수 없습니다: 비활성 자격 증명, 프로세스 내 쿨다운 또는 용량 소진. |
| `insufficient_balance` | 요청 견적을 커버할 지갑 잔액이 부족합니다. |
| `invalid_api_key` | 키가 없거나 알 수 없습니다. 비활성 키는 `api_key_disabled`를 반환합니다. |
| 관리 페이지의 401 | API 키는 `/v1/*`, `/v1beta/*`와 사용량/카탈로그 경로에서 허용됩니다. 관리면에는 JWT 세션이 필요합니다. |

## 다음

- [클라이언트 연결](./clients.md) — Claude Code, Gemini SDK, Cursor 등.
- [설정](./configure.md) — 포트, 데이터 디렉터리, 비밀 값, 프록시.
- [청구와 지갑](../concepts/billing.md) — 요청 최종 정산과 지갑 명세의 동작 방식.
