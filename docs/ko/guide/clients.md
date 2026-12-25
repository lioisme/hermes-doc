---
title: 클라이언트 연결
description: OpenAI SDK, Claude Code, Gemini SDK, Cursor, Cline의 베이스 URL과 인증 헤더입니다. 플랫폼 모델 이름을 모델 ID로 사용합니다.
---

# 클라이언트 연결

Hermes Router는 네 가지 인그레스 방언을 노출합니다. 클라이언트가 이미 쓰는 방언을 그대로 사용하면 되며 Hermes 전용 SDK는 필요 없습니다.

모든 요청의 모델 ID는 콘솔에서 만든 **플랫폼 모델 이름**이며 업스트림 모델 ID가 아닙니다.

추론은 정적 콘솔이 아니라 **게이트웨이**로 보내세요. OpenAI는 `/v1`, Gemini는 `/v1beta`를 씁니다. 계정 및 관리 경로 접두사 `/api/v1`(예: JWT로 `GET /api/v1/wallet`)를 추론 경로에 붙이지 마세요.

## OpenAI SDK

### Python

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:2017/v1",
    api_key="sk-…",
)

response = client.chat.completions.create(
    model="my-model",
    messages=[{"role": "user", "content": "Hello"}],
)
print(response.choices[0].message.content)
```

### Node.js

```js
import OpenAI from 'openai'

const client = new OpenAI({
  baseURL: 'http://127.0.0.1:2017/v1',
  apiKey: 'sk-…',
})

const response = await client.chat.completions.create({
  model: 'my-model',
  messages: [{ role: 'user', content: 'Hello' }],
})
console.log(response.choices[0].message.content)
```

### curl

```bash
curl http://127.0.0.1:2017/v1/chat/completions \
  -H "Authorization: Bearer sk-…" \
  -H "Content-Type: application/json" \
  -d '{"model":"my-model","messages":[{"role":"user","content":"Hello"}]}'
```

## Claude Code

Claude Code는 Anthropic Messages를 사용합니다. `/v1/messages`가 아니라 게이트웨이 루트를 가리키세요:

```bash
export ANTHROPIC_BASE_URL="http://127.0.0.1:2017"
export ANTHROPIC_AUTH_TOKEN="sk-…"
export ANTHROPIC_MODEL="my-model"
claude
```

SDK가 `/v1/messages`를 스스로 붙입니다. Hermes는 `Authorization: Bearer`, `x-api-key`, `x-goog-api-key` 모두에서 키를 받으며 세 방식은 같은 인증 체인에 도달합니다.

배포에서 업스트림에 OpenAI 프로토콜만 선언했다면 `protocol_conversion_enabled`를 켜 두세요(기본값입니다). Hermes가 Anthropic 요청을 업스트림 방언으로 변환하며, 대상이 전달할 수 없는 기능은 조용히 버리지 않고 명시적으로 거부합니다.

## Gemini SDK

SDK를 `/v1beta` 경로가 아니라 게이트웨이 오리진으로 가리키세요:

```bash
export GOOGLE_GEMINI_BASE_URL="http://127.0.0.1:2017"
export GEMINI_API_KEY="sk-…"
```

스트리밍은 네이티브 경로를 사용하며 `alt=sse`가 필요합니다:

```bash
curl "http://127.0.0.1:2017/v1beta/models/my-model:streamGenerateContent?alt=sse" \
  -H "x-goog-api-key: sk-…" \
  -H "Content-Type: application/json" \
  -d '{"contents":[{"role":"user","parts":[{"text":"Hello"}]}]}'
```

`alt=sse`가 없으면 스트리밍이 아닌 응답은 JSON 배열입니다. `countTokens` 엔드포인트는 `:countTokens`이며, 업스트림이 지원하면 네이티브로 계산하고 아니면 추정으로 대체합니다. 청구되지 않습니다.

## Cursor, Cline 및 기타 OpenAI 호환 클라이언트

OpenAI 호환 공급자 설정을 사용하세요:

| 필드 | 값 |
|---|---|
| 베이스 URL | `http://127.0.0.1:2017/v1` |
| API 키 | `sk-…` |
| 모델 | 플랫폼 모델 이름 |

클라이언트가 “OpenAI API base”를 묻고 `/chat/completions`를 붙인다면 위 URL이 맞습니다. 클라이언트가 `/v1/chat/completions`를 직접 붙인다면 `http://127.0.0.1:2017`을 사용하세요.

## 모델 검색

```bash
curl http://127.0.0.1:2017/v1/models
```

개발 버전의 공개 `/models` 페이지에서는 카드와 표를 직접 전환할 수 있습니다. API 결과에는 영향이 없습니다.

`/v1/models`는 **라우팅 가능한 레그가 하나 이상 있는 활성 플랫폼 모델**만 반환합니다. `models_public` 설정에 따라 키가 필요할 수 있습니다.

## 흔한 실수

| 실수 | 해결 |
|---|---|
| 업스트림 모델 ID 사용 | 플랫폼 모델 이름을 사용하세요. |
| Anthropic 또는 Gemini에 `/v1`로 끝나는 베이스 URL 사용 | 게이트웨이 오리진을 사용하세요. 클라이언트가 프로토콜 경로를 붙입니다. |
| 관리 API에 `sk-…` 전송 | API 키는 `/v1/*`, `/v1beta/*`와 사용량/카탈로그 경로에서 동작합니다. 관리면은 JWT 세션을 사용합니다. |
| 키별 모델 허용 목록 기대 | Hermes 키에는 모델이나 IP 허용 목록이 없습니다. 구현되어 있지 않습니다. |
| 구독 플랜 기대 | 구독 도메인이 없습니다. 지갑과 교환 코드를 사용하세요. |

## 다음

- [빠른 시작](./quickstart.md) — 공급자, 모델, 키를 먼저 만드세요.
- [청구와 지갑](../concepts/billing.md) — 요청 비용과 정산 시점.
