---
title: Migrar a partir do NewAPI
description: Mapeamento verificado de canais, tokens e quota do NewAPI para provedores, chaves e carteiras em micro-USD — com importador de simulação, mudança e reversão.
---

# Migrar a partir do NewAPI

Este guia move uma implementação do NewAPI para o Hermes Router sem fingir que os dois modelos de dados são iguais. Leia a tabela «não migra» antes de agendar a janela: dois itens — chaves de API e palavras-passe — não podem ser importados de todo.

O mapeamento foi verificado contra o esquema doador do NewAPI neste repositório (`third_party/donors/new-api/model/channel.go`, `token.go`) e os endpoints do Hermes em `docs/API.md`. O percurso completo também foi executado a partir de um build real do snapshot doador NewAPI 6e40d9a6 (2026-12-05, linha de release v1.0.0-rc.52) + SQLite para o Hermes. Os comandos abaixo são a sequência exata usada pela execução de verificação local: um gateway em execução, um upstream determinístico compatível com OpenAI, uma linha de utilização e um delta na carteira. As afirmações públicas limitam-se ao que essa execução provou.

## O que migra

| NewAPI | Hermes | Notas |
|---|---|---|
| linha `channels` | Instância de provedor + canal + endpoints + credenciais | Um canal torna-se um provedor. Várias chaves tornam-se várias credenciais. |
| `channel.models` (CSV) | Modelos upstream (`vendor_model_id`) | Uma linha por modelo. |
| `channel.model_mapping` | Nome do modelo de plataforma + pernas de rota | A relação «nome pedido → nome upstream» torna-se modelo de plataforma → modelo upstream. |
| `channel.priority` / `weight` | `priority` / `weight` da perna de rota | O peso é por modelo de plataforma, não por canal. |
| `channel.status` | — | O exportador importa apenas canais com `status = 1`; os canais desativados são ignorados, não importados como inativos. |
| linha `tokens` | Chave `sk-` do utilizador | **Reemitida**, não importada. |
| `users.quota` | Saldo da carteira em micro-USD | Converta através do `QuotaPerUnit` da origem. |
| `tokens.remain_quota` | — | Apenas reportado para reemissão de chaves; não é creditado na carteira. |
| Contas de utilizador | Utilizadores do Hermes | Os hashes de palavras-passe não são importáveis. |
| Códigos de resgate | Códigos de resgate | Reemitir; os códigos antigos não podem ser importados. |
| Rácios / preços de modelo | Preços do modelo de plataforma | USD por 1M de tokens. |
| Registos de utilização | — | Os registos antigos ficam no NewAPI; o Hermes começa um novo livro-razão. |
| Histórico de pagamentos | — | Não migrado. Mantenha a instância antiga só de leitura para auditoria. |

## O que não migra

- **Chaves de API.** O Hermes guarda um hash e uma cópia cifrada e não tem endpoint de importação. Todos os chamadores precisam de uma nova chave.
- **Palavras-passe.** Crie utilizadores com palavras-passe temporárias e deixe-os redefini-las, ou complete um fluxo de reposição.
- **Encaminhamento e preços baseados em grupos.** Os preços do Hermes são globais por modelo de plataforma; não existe um multiplicador por utilizador ou por grupo. Use um preço global ou duplique um modelo de plataforma para cada segmento de clientes.
- **Quota por token, listas de modelos permitidos, listas de IP permitidos e expiração.** As chaves de API do Hermes têm apenas `is_active`; os limites de despesa residem na carteira.
- **Subscrições/planos.** Não são um domínio no Hermes.
- **Registos históricos e registos de pagamentos.**
- **`cache_write_price`.** A coluna existe na base de dados, mas o DTO de criação/atualização não a expõe; apenas o preço de leitura de cache é configurável através da API.

## Verificações prévias

1. **Congele as escritas na origem** ou coloque-a em modo só de leitura. Uma migração que corre enquanto os utilizadores criam tokens perderá linhas.
2. **Exporte as tabelas da origem** para JSON/CSV. No mínimo: users, channels, tokens, options (rácios de modelo e `QuotaPerUnit`) e códigos de resgate.
3. **Tenha uma instância Hermes de destino** em execução com uma base de dados vazia. Não crie utilizadores antes do administrador.
4. **Registe a primeira conta Hermes no navegador ou via API.** Essa conta torna-se `super_admin`.
5. **Recolha os URLs base upstream e as chaves em texto simples.** O Hermes não consegue desencriptar as credenciais do NewAPI; o bundle de migração precisa do material original das chaves.
6. **Verifique os nomes de utilizador da origem face à política de destino.** A predefinição é 4–7 caracteres alfanuméricos. Pré-mapeie os nomes ou execute o importador com `--relax-settings` (limite 64 e conjunto livre).

::: danger Não execute dois escritores contra a mesma base de dados Hermes
O gateway e o script de migração não devem escrever em simultâneo. Execute o script contra uma instância de manutenção, ou pare o gateway enquanto o script corre; o lease de escritor único rejeitará o segundo processo de qualquer forma.
:::

## Detalhes do mapeamento de campos

### Provedores e URLs base

Os canais do NewAPI guardam normalmente o `base_url` como `https://host` ou `https://host/v1`. O Hermes acrescenta os caminhos do protocolo:

| Protocolo | O Hermes acrescenta | URL base upstream correto |
|---|---|---|
| `openai-completions` | `/chat/completions` | `https://host/v1` |
| `openai-responses` | `/responses` | `https://host/v1` |
| `anthropic-messages` | `/v1/messages` | `https://host` |
| `gemini` | `/v1beta/models/...` | `https://host` |

Normalize todos os canais compatíveis com OpenAI para a forma `/v1`. Se o mesmo upstream também falar Anthropic ou Gemini nativamente, crie dois endpoints e coloque o endpoint OpenAI primeiro (a validação de credenciais e as obtenções de catálogo usam o primeiro endpoint ativo).

Use `driver_name: "custom"` para qualquer upstream compatível com OpenAI que não seja um driver integrado. Os drivers integrados estão listados em [Drivers integrados](../reference/drivers.md).

### Quota e preços

A unidade de quota predefinida do NewAPI é `500,000` de quota = 1 USD. Leia `QuotaPerUnit` da configuração da origem em vez de o codificar fixamente:

```text
balance_usd = quota / QuotaPerUnit
balance_micros = balance_usd × 1,000,000
```

Para os preços, a convenção de rácios do NewAPI é:

```text
input_price_usd_per_1m  = model_ratio × 2
output_price_usd_per_1m = model_ratio × completion_ratio × 2
cache_price_usd_per_1m  = model_ratio × cache_ratio × 2
```

Isto pressupõe a base de rácio predefinida de `$0.002 / 1K tokens`. Se a origem alterou a sua base de rácio ou usa preços por canal, use o preço apresentado na sua interface de administração como fonte de verdade; não aplique a fórmula às cegas.

### Utilizadores e carteiras

- Crie cada utilizador com uma palavra-passe temporária que cumpra a política de destino (predefinição: pelo menos 8 caracteres com maiúscula, minúscula e dígito).
- Credite `balance_usd` com `POST /api/v1/admin/users/{id}/wallet/adjust`.
- Um único ajuste de **1000 USD ou mais** devolve `202` e precisa de aprovação de um segundo administrador financeiro em `/api/v1/admin/mint-requests/{id}/approve`. Para saldos maiores, divida em vários ajustes abaixo de 1000 ou crie um segundo administrador financeiro ao nível da base de dados.
- Não há carteira ou conta da plataforma a pré-financiar: os saldos dos utilizadores são registados diretamente como extratos da carteira no crédito, e a utilização não coberta torna-se um valor a receber explícito.

## Executar a migração

<a id="option-a-normalized-bundle-importer-recommended"></a>

### Opção A — bundle normalizado + importador (recomendada)

Em produção, pare primeiro o NewAPI e exporte o SQLite real com `/tools/export-newapi.mjs` (`node export-newapi.mjs --db ./newapi.db --out ./newapi-bundle.json`). Sem `--temp-password`, o exportador gera uma palavra-passe única e conforme à política por utilizador. Com essa opção, aplica o mesmo valor a todos; tem de cumprir a política e deve ser rodado após a migração. O dry-run abaixo corre sobre esse bundle.

Produza um bundle a partir da sua exportação. A forma do bundle está documentada no importador descarregável e no [SKILL](#skill). Depois:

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

Reveja o plano: contagens, linhas ignoradas, totais das carteiras, conflitos de nomes e cada normalização de URL. Depois execute sem `--dry-run`:

```bash
node migrate.mjs --bundle ./newapi-bundle.json --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" --admin-pass "$HERMES_ADMIN_PASSWORD"
```

Descarregue o importador: <a href="/tools/migrate.mjs"><code>/tools/migrate.mjs</code></a>. É idempotente para provedores, modelos upstream e modelos de plataforma por nome; uma nova execução ignora as linhas existentes e reporta-as. Nunca escreve na origem.

<a id="option-b-curl-the-core-steps"></a>

### Opção B — executar os passos principais com curl

Use esta opção quando quiser ver cada pedido. Os caminhos e os corpos são os que o importador chama.

**1. Inicie sessão como administrador inicial**

```bash
BASE=http://127.0.0.1:2017
TOKEN=$(curl -sS -X POST "$BASE/api/v1/auth/login" \
  -H 'content-type: application/json' \
  -d '{"username":"gwadm","password":"..."}' | jq -r .access_token)
```

**2. Crie um provedor**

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

**3. Adicione a credencial upstream**

```bash
curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/credentials" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"label":"newapi-key-1","api_key":"sk-upstream-…","auth_method":"api_key","visibility":"public"}'
```

Esta chamada valida contra `GET {base_url}/models` por omissão. Se o upstream não implementar `/models`, use o caminho de lote legado com o ID numérico do canal:

```bash
CH=$(curl -sS "$BASE/api/v1/admin/channels?page=1&page_size=100" \
  -H "Authorization: Bearer $TOKEN" | jq -r '.channels[] | select(.slug=="newapi-ch1") | .id')

curl -sS -X POST "$BASE/api/v1/admin/channels/$CH/credentials/batch" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"credentials":[{"label":"k1","api_key":"sk-upstream-…"}]}'
```

**4. Importe os modelos upstream**

```bash
# Pull the upstream catalog (requires GET /models)
curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/catalog" \
  -H "Authorization: Bearer $TOKEN"

# Or add one model and capture its mdl_ id
MDL=$(curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/models" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"vendor_model_id":"gpt-4o-mini"}' | jq -r .instance_model.id)
```

**5. Crie o modelo de plataforma e a rota**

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

**6. Crie utilizadores, carteiras e chaves**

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

## Verificação

Execute estas verificações por ordem; não mude o tráfego antes de todas passarem.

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

A verificação local deste site exercita os passos 1 a 4 contra um gateway em execução e um upstream determinístico compatível com OpenAI, e depois verifica a linha de faturação e o delta da carteira. As evidências estão registadas no registo de verificação privado do repositório; os comandos acima são o equivalente público.

## Mudança e reversão

1. Mantenha a origem em execução e só de leitura.
2. Altere o DNS ou o URL base dos clientes para o Hermes.
3. Distribua novas chaves `sk-` durante uma janela de rotação definida. As chaves antigas do NewAPI deixam de funcionar na mudança; não existe uma camada de compatibilidade.
4. Observe a taxa de erros, a saúde das credenciais e a integridade da carteira durante um ciclo de faturação.
5. Após a janela de observação, retire a origem. Guarde uma cópia offline da sua base de dados para auditoria.

A reversão é uma troca de URL base/chave de volta para a origem. Como o Hermes escreve o seu próprio livro-razão e registos, nenhum dado do Hermes precisa de ser migrado de volta; a instância antiga nunca deixou de ter o seu histórico.

## Skill

Copie a skill de migração para o seu agente de programação para que execute o inventário, a simulação, a importação e a verificação com as mesmas proteções:

<SkillPrompt />

Descarregar: <a href="/skills/migrate-to-hermes-router.md"><code>/skills/migrate-to-hermes-router.md</code></a>

## Limites conhecidos

- Sem importação de chaves de API ou palavras-passe.
- Sem preços por utilizador/por grupo, subscrições, quota por chave, lista de modelos permitidos, lista de IP permitidos ou expiração.
- Sem `cache_write_price` através da API.
- Um segundo administrador requer uma atualização da base de dados.
- Um único ajuste de carteira ≥1000 USD precisa de um segundo administrador financeiro.
- Os registos antigos, os registos de pagamentos e os códigos de resgate não são importados.

## Seguinte

- [Migrar a partir do Sub2API](./sub2api.md) — contas de subscrição em vez de canais.
- [Faturação e carteira](../concepts/billing.md) — liquidação no fim do pedido e extratos da carteira.
