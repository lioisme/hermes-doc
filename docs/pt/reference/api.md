---
title: Superfície da API
description: Endpoints de entrada, cabeçalhos de autenticação, envelopes de erro e os principais endpoints de administração usados para aprovisionamento e migração.
---

# Superfície da API

O gateway liga-se a `0.0.0.0:2017` por omissão; os clientes locais usam `http://127.0.0.1:2017`. A inferência usa `/v1` e `/v1beta`; as operações de conta e administração usam `/api/v1`.

## Entrada de inferência

| Método e caminho | Dialeto | Autenticação |
|---|---|---|
| `POST /v1/chat/completions` | OpenAI Chat Completions | JWT ou chave `sk-` |
| `POST /v1/responses` | OpenAI Responses | JWT ou chave |
| `POST /v1/messages` | Anthropic Messages | JWT ou chave |
| `POST /v1/messages/count_tokens` | Contagem de tokens Anthropic (não faturada) | JWT ou chave |
| `POST /v1beta/models/{model}:generateContent` | Gemini | JWT ou chave |
| `POST /v1beta/models/{model}:streamGenerateContent?alt=sse` | Gemini SSE | JWT ou chave |
| `POST /v1beta/models/{model}:countTokens` | Contagem de tokens Gemini (não faturada) | JWT ou chave |

Endpoints de multimédia e tarefas: `/v1/images/generations`, `/v1/images/edits`, `/v1/embeddings`, `/v1/audio/speech`, `/v1/audio/transcriptions`, `/v1/audio/translations`, `/v1/rerank`, `/v1/videos`, `/v1/videos/{id}`, `/v1/videos/{id}/content`.

Vistas de modelos e saldo:

| Método e caminho | Finalidade |
|---|---|
| `GET /v1/models` | Modelos de plataforma ativos com pelo menos uma perna encaminhável |
| `GET /v1/balance` | Vista de saldo em formato Anthropic |
| `GET /v1/dashboard/billing/subscription` | Vista de subscrição/limite em formato OpenAI |
| `GET /v1/dashboard/billing/credit_grants` | Vista de concessões em formato OpenAI |

`/v1/models` devolve o **nome do modelo de plataforma**, não o ID upstream. É público por omissão (`models_public`) e requer uma chave quando esse interruptor está desligado.

## Cabeçalhos de autenticação

| Cabeçalho | Valor aceite |
|---|---|
| `Authorization: Bearer …` | Token de acesso JWT ou chave `sk-` |
| `x-api-key: …` | JWT ou chave `sk-` |
| `x-goog-api-key: …` | JWT ou chave `sk-` |
| `?key=…` | Compatível com Gemini, mas o valor pode aparecer nos registos de acesso; prefira um cabeçalho |

As chaves `sk-` são aceites em `/v1/*`, `/v1beta/*` e nas rotas de utilização/catálogo que usam GatewayAuth. A conta e a gestão requerem um JWT. Cada resposta leva `x-request-id`; as vistas de utilização e decisão podem ser correlacionadas por ele.

## Envelopes de erro

Estilo OpenAI:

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

Estilo Anthropic:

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

Os erros Gemini usam o envelope Google RPC tanto em streaming como em não-streaming. Os clientes podem ramificar pelo estado HTTP; o código estável do gateway está em `details[0].reason`.

Códigos estáveis comuns:

| HTTP | Código | Significado |
|---|---|---|
| 400 | `invalid_payload` | O upstream rejeitou um corpo de pedido estruturalmente válido. JSON malformado não tem `code`. |
| 400 | `unsupported_parameter` | O upstream selecionado não consegue transportar um parâmetro pedido. |
| 401 | `invalid_api_key` | Chave em falta ou desconhecida. |
| 401 | `api_key_disabled` | A chave existe mas está desativada. |
| 402 | `insufficient_balance` | O saldo da carteira está abaixo do valor necessário para o pedido. |
| 404 | `model_not_found` | Não existe um modelo de plataforma com esse nome. Um modelo inativo devolve `503 model_withdrawn`; um modelo sem rota devolve um código 503. |
| 404 | `protocol_disabled` | O protocolo de entrada está desativado. |
| 422 | `modality_unsupported` | O dialeto de destino não consegue representar a modalidade pedida. |
| 429 | `rate_limit_exceeded` | Um limite de proteção foi atingido. |
| 429 | `provider_capacity_exhausted` / `provider_credential_cooling` | Capacidade esgotada ou credencial em cooldown; inclui `Retry-After`. |
| 502 | `upstream_transport` | A ligação, resposta upstream ou construção do pedido pelo driver falhou. |
| 503 | `no_available_upstream` | Nenhuma rota ou credencial consegue servir o pedido. |
| 503 | `credential_unavailable` | O provedor não tem credenciais utilizáveis (por exemplo, todas as linhas desativadas). |
| 503 | `upstream_quota_exhausted` | O upstream rejeitou a conta por motivos de quota. |
| 503 | `model_withdrawn` | O modelo de plataforma não está ativo. |
| 503 | `db_busy` / `db_unavailable` | Contenção de escrita ou indisponibilidade da base de dados. |

Os códigos de estado e corpos de erro upstream não são transmitidos literalmente. O cliente vê um envelope construído pelo gateway no dialeto de entrada.

## Endpoints principais de administração

| Método e caminho | Finalidade |
|---|---|
| `POST /api/v1/admin/provider-instances` | Criar um provedor (driver, URL base, endpoints, protocolos). |
| `POST /api/v1/admin/provider-instances/{id}/credentials` | Adicionar uma credencial; valida contra o upstream. |
| `POST /api/v1/admin/provider-instances/{id}/models` | Adicionar um modelo upstream (`vendor_model_id`). |
| `POST /api/v1/admin/provider-instances/{id}/catalog` | Obter a lista `/models` upstream e fazer upsert. |
| `POST /api/v1/admin/provider-instances/{id}/catalog/bind` | Importar IDs de modelos upstream selecionados. |
| `POST /api/v1/admin/physical-models/batch` | Criar modelos upstream em lote (caminho legado de ID de canal). |
| `POST /api/v1/admin/virtual-models` | Criar um modelo de plataforma com preços e multiplicadores. |
| `POST /api/v1/admin/virtual-models/{id}/routes` | Ligar um modelo de plataforma a um modelo upstream. |
| `POST /api/v1/admin/users` | Criar um utilizador. |
| `POST /api/v1/admin/users/{id}/wallet/adjust` | Ajustar uma carteira em USD; ≥1000 requer um segundo administrador financeiro. |
| `POST /api/v1/admin/mint-requests/{id}/approve` | Segundo administrador financeiro aprova um ajuste de carteira elevado. |
| `POST /api/v1/admin/marketing/codes` | Criar um lote de códigos de presente. |
| `POST /api/v1/keys` | Criar uma chave API do utilizador (apenas o próprio JWT do utilizador). O prefixo é `sk` por omissão (`api_key_prefix`). |
| `POST /api/v1/admin/backup` | Descarregar um snapshot SQLite consistente. |
| `GET /health`, `GET /ready`, `GET /metrics` | Superfície de operações. |

Use `/health` apenas para verificar se o processo está ativo. Para aceitar tráfego, exija sucesso em `GET /ready` e `ready: true` no JSON. Se o processo de escrita de utilização parar, pode receber HTTP 200 com `ready: false`.

## Notificações de listas (em desenvolvimento, não incluídas em 0.0.4)

- `GET /api/v1/events/{topic}`
- `GET /api/v1/admin/events/{topic}`
- `topic`: `calls`, `wallet`, `credentials`

Use `Authorization: Bearer <JWT>` para as suas listas e um JWT de administrador para as de administração. Só o fluxo administrativo `credentials` admite o filtro opcional `instance_uid`. Os eventos SSE `ready` e `change` são avisos mínimos: volte a obter apenas a lista afetada, não os detalhes. Não transportam registos completos nem tokens de inferência.

O caminho retirado `POST /api/v1/admin/channels` devolve `405`. Use `provider-instances` para trabalho novo; os endpoints legados `channels` permanecem para operações em lote por ID de canal e snapshots de saúde.

O repositório também inclui [`docs/API.md`](https://github.com/lioisme/hermes-router/blob/main/docs/API.md) como documento complementar. Quando o documento complementar e a montagem das rotas divergem, o código é autoritativo. Esta página lista os endpoints mais relevantes para integração.

## Seguinte

- [Drivers incluídos](./drivers.md) — os 5 crates próprios e os 17 drivers públicos de fornecedores.
- [Migrar a partir do NewAPI](../migrate/newapi.md) — estes endpoints numa sequência real.
