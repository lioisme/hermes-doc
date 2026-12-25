---
title: Migrar a partir do one-api
description: O one-api e o NewAPI partilham uma linhagem; reutilize o mapeamento do NewAPI com uma lista curta das diferenças que importam.
---

# Migrar a partir do one-api

O one-api e o NewAPI partilham os mesmos conceitos principais: canais, tokens, utilizadores, quota, rácios de modelo e códigos de resgate. O [guia de migração do NewAPI](./newapi.md) é o procedimento completo; esta página lista as diferenças que alteram um comando ou um mapeamento.

## Lista de verificação curta

1. **Confirme o fork e a versão.** O NewAPI acrescenta campos que o one-api não tem (`model_mapping`, canais com várias chaves, grupos). Leia o esquema da origem antes de exportar.
2. **Exporte utilizadores, canais, tokens, options e códigos de resgate.** Mantenha a origem só de leitura durante a exportação.
3. **Normalize os URLs base compatíveis com OpenAI para `/v1`.** O one-api guarda frequentemente `https://host` sem `/v1`; o Hermes acrescenta `/chat/completions`.
4. **Converta a quota com o `QuotaPerUnit` da origem.** A predefinição comum é 500,000 de quota = 1 USD; verifique-a.
5. **Converta os rácios para USD por 1M de tokens.** Use a base de rácio da própria origem; não assuma o `×2` predefinido se a implementação o alterou.
6. **Reemita as chaves de API.** Os valores de token do one-api não podem ser importados; os clientes precisam de novas chaves `sk-`.
7. **Converta os utilizadores com palavras-passe temporárias.** Os hashes de palavras-passe não são importáveis.
8. **Mapeie a prioridade/peso do canal para as pernas de rota.** O one-api aplica-os por canal; o Hermes aplica-os por rota de modelo de plataforma.
9. **Descarte o que não tem equivalente.** O encaminhamento/preços baseados em grupos, a quota por token, as listas de modelos permitidos, as listas de IP permitidos, a expiração de tokens e as subscrições não têm equivalente no Hermes.
10. **Verifique com um canário, uma linha de utilização e um delta da carteira** antes da mudança.

## Diferenças em relação ao NewAPI

| Área | one-api | Consequência no Hermes |
|---|---|---|
| Mapeamento de modelos | Normalmente ausente ou limitado | Crie um modelo de plataforma por nome público e encaminhe-o explicitamente. |
| Canais com várias chaves | Não é um conceito de primeira classe | Crie uma credencial por chave; o encaminhamento é credential-major por omissão. |
| Preços | Rácios de modelo globais | Um preço global por modelo de plataforma; os preços por grupo perdem-se. |
| Limites de token | Podem existir limites de quota/modelo/IP por token | Sem limites por chave; use o saldo da carteira e a ativação/desativação de chaves. |
| Cobertura de protocolos | Sobretudo compatível com OpenAI | Use `custom` com `openai-completions`; adicione pernas Anthropic/Gemini apenas se o upstream as suportar realmente. |
| API de administração | Caminhos semelhantes, versões diferentes | Não copie as chamadas do NewAPI às cegas; verifique contra as rotas do seu fork. |

## Executar

Siga o [NewAPI → Opção A](./newapi.md#option-a-normalized-bundle-importer-recommended)

O exportador incluído é específico do NewAPI e escreve `"source": "newapi"`. Defina `source` como `one-api` no bundle. `--source one-api` só se aplica na ausência de um rótulo no bundle.

Descarregue o [importador](/tools/migrate.mjs) para o diretório de trabalho.

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node migrate.mjs \
  --source one-api \
  --bundle ./oneapi-bundle.json \
  --target http://127.0.0.1:2017 \
  --dry-run
```

## Verificação

Use as mesmas verificações do NewAPI:

- `GET /ready` → HTTP 200, `ready: true`, `provider_instances_active_total > 0`.
- `/v1/models` contém os nomes importados,
- um canário de chat devolve 200,
- `/api/v1/usage/logs` tem a linha,
- a carteira diminuiu pelo montante cobrado,
- uma nova execução de simulação reporta zero linhas novas.

## Limites

Os limites são os mesmos do NewAPI: sem importação de chaves/palavras-passe, sem grupos/subscrições, sem quota por chave, sem `cache_write_price` através da API, uma instância suportada, e ajustes de carteira ≥1000 USD precisam de um segundo administrador financeiro.

## Seguinte

- [Migrar a partir do NewAPI](./newapi.md) — o mapeamento completo e a sequência curl.
- [Faturação e carteira](../concepts/billing.md) — conversão de quota e comportamento do livro-razão.
