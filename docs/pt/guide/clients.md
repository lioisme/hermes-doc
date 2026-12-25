---
title: Ligar um cliente
description: URL base e cabeçalhos de autenticação para o SDK OpenAI, Claude Code, SDK Gemini, Cursor e Cline. Use o nome do modelo de plataforma como ID do modelo.
---

# Ligar um cliente

O Hermes Router expõe quatro dialetos de entrada. Use aquele que o seu cliente já fala; não precisa de um SDK específico do Hermes.

O ID do modelo em cada pedido é o **nome do modelo de plataforma** que criou na consola, não o ID do modelo upstream.

Envie os pedidos de inferência ao **gateway**, não à consola estática. OpenAI usa `/v1` e Gemini `/v1beta`. Não acrescente o prefixo de conta e administração `/api/v1` (por exemplo, `GET /api/v1/wallet` com JWT) aos caminhos de inferência.

## SDK OpenAI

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

O Claude Code fala Anthropic Messages. Aponte-o para a raiz do gateway, **não** para `/v1/messages`:

```bash
export ANTHROPIC_BASE_URL="http://127.0.0.1:2017"
export ANTHROPIC_AUTH_TOKEN="sk-…"
export ANTHROPIC_MODEL="my-model"
claude
```

O SDK acrescenta `/v1/messages` por si. O Hermes aceita a chave através de `Authorization: Bearer`, `x-api-key` ou `x-goog-api-key`; todas as três chegam à mesma cadeia de autenticação.

Se a sua implementação só declara o protocolo OpenAI no upstream, mantenha `protocol_conversion_enabled` ativado (é a predefinição). O Hermes converte o pedido Anthropic para o dialeto upstream; as funcionalidades que o alvo não consegue transportar são rejeitadas explicitamente em vez de serem descartadas em silêncio.

## SDK Gemini

Aponte o SDK para a origem do gateway, não para um caminho `/v1beta`:

```bash
export GOOGLE_GEMINI_BASE_URL="http://127.0.0.1:2017"
export GEMINI_API_KEY="sk-…"
```

O streaming usa o caminho nativo e requer `alt=sse`:

```bash
curl "http://127.0.0.1:2017/v1beta/models/my-model:streamGenerateContent?alt=sse" \
  -H "x-goog-api-key: sk-…" \
  -H "Content-Type: application/json" \
  -d '{"contents":[{"role":"user","parts":[{"text":"Hello"}]}]}'
```

Sem `alt=sse`, a resposta não-streaming é um array JSON. O endpoint `countTokens` é `:countTokens`; conta nativamente quando o upstream o suporta, recorre a uma estimativa caso contrário, e não é faturado.

## Cursor, Cline e outros clientes compatíveis com OpenAI

Use as definições do provedor compatível com OpenAI:

| Campo | Valor |
|---|---|
| URL base | `http://127.0.0.1:2017/v1` |
| Chave de API | `sk-…` |
| Modelo | o nome do seu modelo de plataforma |

Se o cliente pede uma “OpenAI API base” e acrescenta `/chat/completions`, o URL acima está correto. Se acrescenta ele próprio `/v1/chat/completions`, use `http://127.0.0.1:2017`.

## Descoberta de modelos

```bash
curl http://127.0.0.1:2017/v1/models
```

Na consola em desenvolvimento pode alternar manualmente entre cartões e tabela na página pública `/models`. A resposta da API não muda.

`/v1/models` devolve apenas **modelos de plataforma ativos com pelo menos uma perna encaminhável**. Dependendo da definição `models_public`, pode exigir uma chave.

## Erros comuns

| Erro | Correção |
|---|---|
| Usar o ID do modelo upstream | Use o nome do modelo de plataforma. |
| URL base termina em `/v1` para Anthropic ou Gemini | Use a origem do gateway; o cliente acrescenta o caminho do protocolo. |
| Enviar `sk-…` para uma API de gestão | As chaves de API funcionam em `/v1/*`, `/v1beta/*` e rotas de utilização/catálogo; a gestão usa sessões JWT. |
| Esperar listas de modelos permitidos por chave | As chaves do Hermes não transportam listas de modelos ou IP permitidos; isso não está implementado. |
| Esperar planos de subscrição | Não existe um domínio de subscrições; use a carteira e os códigos de resgate. |

## Seguinte

- [Início rápido](./quickstart.md) — crie primeiro o provedor, o modelo e a chave.
- [Faturação](../concepts/billing.md) — quanto custa o pedido e quando é liquidado.
