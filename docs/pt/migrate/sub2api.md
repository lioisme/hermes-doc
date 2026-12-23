---
title: Migrar a partir do Sub2API
description: Mapeie contas de subscrição, chaves, saldos e preços de canal do Sub2API para o Hermes Router — incluindo o que não pode ser importado.
---

# Migrar a partir do Sub2API

O Sub2API (`Wei-Shaw/sub2api`) tem uma forma diferente do NewAPI. As suas **contas** são credenciais de subscrição upstream, os seus **canais** são grupos de preços e as suas **subscrições** são direitos limitados no tempo. O Hermes tem provedores, credenciais, modelos de plataforma e uma carteira — não contas, grupos ou planos.

O mapeamento abaixo baseia-se no esquema do Sub2API **v0.2.27** na cópia doadora deste repositório (`third_party/donors/sub2api/backend/migrations/001_init.sql`, `003_subscription.sql`, `081_create_channels.sql`). Verifique contra a versão que executa realmente.

## O que é mapeado

| Sub2API | Hermes | Notas |
|---|---|---|
| `accounts` (plataforma, tipo, estado, prioridade) | Instância de provedor + credencial + prioridade da rota | Agrupe as contas por plataforma e URL base. |
| `accounts.credentials` (JSONB cifrado) | Credencial em texto simples | **Não é possível desencriptar às cegas.** Use o próprio caminho de revelação/exportação do Sub2API ou volte a autorizar. |
| `accounts.type = apikey` | `auth_method = api_key` | Direto assim que a chave em texto simples é conhecida. |
| `accounts.type = oauth` | Chave API reemitida | Nenhum driver incluído implementa um fluxo OAuth upstream; obtenha uma chave API no upstream. |
| `account_groups` / `groups` | Pernas de rota e pesos | O Hermes não tem grupos de contas; replique a ordem pretendida com a prioridade/peso das rotas. |
| `groups.rate_multiplier` | Multiplicador de venda do modelo de plataforma ou preço incorporado | Global, não por utilizador/grupo. |
| `users.balance` (decimal em USD) | Saldo da carteira (micro-USD) | Conversão direta; sem unidade de quota. |
| `api_keys.key` (`sk-…`) | Nova chave `sk-` | **Reemitida**, não importada. |
| `channel_model_pricing` (USD por token) | Preços do modelo de plataforma (USD por 1M de tokens) | Multiplique por 1,000,000. |
| `redeem_codes` | Códigos de resgate | Reemitir contra escrow. |
| `user_subscriptions` | Crédito na carteira / cartão de quota | Não existe um domínio de subscrições no Hermes. |
| `usage_logs` | — | Os registos antigos ficam no Sub2API. |

## O que não é mapeado

- **Chaves de API.** Reemitir e rodar.
- **Credenciais de conta cifradas.** Precisa de texto simples ou de um fluxo de reautorização.
- **Contas apenas OAuth.** A aquisição de credenciais varia por driver; palavras-passe ou cookies de contas Sub2API não podem ser importados tal como estão. Reemita uma chave API no upstream ou adicione uma credencial compatível com a aquisição declarada pelo driver; o `custom` só aceita chaves API.
- **Concorrência por utilizador e por conta.** O Hermes não tem um parâmetro de concorrência por utilizador/conta; a capacidade é expressa através do encaminhamento e da configuração do provedor.
- **Proxies HTTP por conta.** O driver custom não permite proxies de saída. Mova o proxy para a camada de rede ou use um driver que o suporte.
- **Grupos, grupos exclusivos e janelas de subscrição diárias/semanais/mensais.** Use o saldo da carteira, códigos de resgate ou cartões de quota.
- **Preços por grupo.** Os preços do Hermes são globais por modelo de plataforma. Escolha um preço ou duplique modelos de plataforma por segmento de clientes.
- **Subscrições como planos.** Converta o direito restante em saldo da carteira; não prometa um plano 1:1.

## Verificações prévias

1. Congele as escritas do Sub2API ou coloque-o em modo só de leitura.
2. Exporte as tabelas de que precisa: `users`, `accounts`, `account_groups`, `groups`, `api_keys`, `channel_model_pricing`, `user_subscriptions`, `redeem_codes`.
3. Decida o agrupamento de contas: um provedor Hermes por (plataforma, URL base), com uma credencial por conta.
4. Obtenha as credenciais em texto simples ou liste as contas que precisam de reautorização.
5. Inicie o Hermes com uma base de dados vazia e registe o administrador inicial.
6. Não há carteira da plataforma a pré-financiar; credite os utilizadores diretamente com ajustes de carteira de administração.

Uma exportação PostgreSQL para JSON tem este aspeto:

```bash
psql "$SUB2API_DSN" -At -c \
  "select json_agg(row_to_json(t)) from (select id,email,balance,status from users) t" \
  > users.json
```

Repita para cada tabela. Não exporte credenciais cifradas para uma máquina partilhada; trate o bundle como um segredo.

## Detalhes do mapeamento de campos

### Contas → provedores e credenciais

- Agrupe por `platform` (`anthropic` / `openai` / `gemini`) e pelo URL base upstream.
- Crie uma instância de provedor com o protocolo correspondente:
  - `openai` → `openai-completions` (URL base terminado em `/v1`)
  - `anthropic` → `anthropic-messages` (URL base na raiz)
  - `gemini` → `gemini` (URL base na raiz)
- Crie uma credencial por conta. `priority` torna-se a prioridade da perna de rota; o valor mais baixo é tentado primeiro.
- As contas com `status = disabled/error` devem ser ignoradas ou importadas inativas.

Se precisar de várias pernas de protocolo para o mesmo upstream, crie dois endpoints: OpenAI `/v1` primeiro, depois a raiz para Anthropic/Gemini.

### Preços

`channel_model_pricing` guarda **USD por token**. O Hermes espera **USD por 1M de tokens**:

```text
input_price  = input_price_per_token  × 1,000,000
output_price = output_price_per_token × 1,000,000
cache_price  = cache_read_price_per_token × 1,000,000
```

A linha do modelo tem preço de escrita de cache, mas o payload público de criação/atualização não o expõe. Se o seu plano depende dele, pare e reconsidere; não pode ser definido através dessa API.

`groups.rate_multiplier` é um multiplicador por grupo. O Hermes aplica um multiplicador de venda por modelo de plataforma. Ou incorpora o multiplicador no preço ou define o `sale_multiplier` do modelo de plataforma; não pode preservar preços diferentes para grupos diferentes com um único nome de modelo.

### Saldos e subscrições

- `users.balance` já está em USD; credite-o com `wallet/adjust`.
- Um único ajuste ≥1000 USD precisa de um segundo administrador financeiro. Divida o crédito ou emita códigos de resgate.
- Para `user_subscriptions`, calcule o valor restante a partir do preço do plano e da janela não utilizada, e depois credite a carteira ou emita um cartão de quota. Registe a regra de conversão utilizada; é uma decisão de política, não um mapeamento técnico.
- As subscrições expiradas tornam-se zero; não as converta silenciosamente em saldo.

## Executar a migração

Este repositório **não tem exportador Sub2API**. O importador consome apenas o bundle normalizado mostrado em [newapi-bundle.example.json](/examples/newapi-bundle.example.json); construa esse JSON a partir das tabelas exportadas usando o mapeamento acima. `--source sub2api` apenas rotula a evidência e o relatório; não altera o comportamento do importador.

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

A simulação reporta as mesmas contagens do caminho NewAPI: provedores, credenciais, modelos upstream/de plataforma, rotas, utilizadores, créditos de carteira, chaves, linhas ignoradas e erros. Não consegue inspecionar o Sub2API, pelo que as listas de reautorização e de linhas não mapeáveis têm de vir do seu inventário prévio.

Execute sem `--dry-run` quando o plano coincidir. Se os nomes de utilizador da origem não cumprirem a política de destino (predefinição 4–7 alfanuméricos), pré-mapeie-os ou use `--relax-settings`. O importador nunca escreve no Sub2API.

Se preferir ver os pedidos em bruto, a sequência principal é idêntica à [secção 2–6 do NewAPI](./newapi.md#option-b-curl-the-core-steps): criar provedor → credencial → modelo upstream → modelo de plataforma → rota → utilizador → carteira → chave.

## Verificação

1. `GET /ready` mostra uma contagem de provedores diferente de zero.
2. `GET /v1/models` lista os modelos de plataforma que importou.
3. Uma chamada canário para cada plataforma (Anthropic, OpenAI, Gemini) devolve 200.
4. `/api/v1/usage/logs` mostra as chamadas; a carteira diminuiu.
5. Execute novamente o importador com `--dry-run`: reporta zero linhas novas e o mesmo conjunto de ignoradas.
6. Para contas apenas OAuth, reautorize no upstream, obtenha uma chave API e importe essa chave.

Se uma conta foi importada com um URL base errado, a falha é normalmente `upstream_transport` ou `driver_build_request`. Corrija o endpoint, não a rota.

## Mudança e reversão

- Altere o URL base e as chaves dos clientes para o Hermes.
- Mantenha o Sub2API só de leitura durante um ciclo de faturação.
- A reversão é voltar a apontar os clientes para o Sub2API; o Hermes não modifica o Sub2API.
- Não execute os dois gateways contra o mesmo conjunto de contas upstream sem um plano; ambos consumirão os mesmos limites de subscrição e nenhum conhece a concorrência do outro.

## Skill

Use a mesma skill de migração do NewAPI; inclui o passo de introspeção da origem e os limites específicos do Sub2API:

- Descarregar: <a href="/skills/migrate-to-hermes-router.md"><code>/skills/migrate-to-hermes-router.md</code></a>

<SkillPrompt />

## Limites conhecidos

- As credenciais cifradas requerem texto simples ou reautenticação.
- Contas apenas OAuth não podem ser importadas; reemita chaves API no upstream.
- Sem grupos, subscrições, limites de concorrência ou proxies por conta.
- Sem quota por chave, lista de modelos permitidos ou expiração.
- Um único ajuste de carteira ≥1000 USD precisa de um segundo administrador financeiro.
- `cache_write_price` não é configurável através da API.

## Seguinte

- [Migrar a partir do NewAPI](./newapi.md) — a migração baseada em canais.
- [Encaminhamento e failover](../concepts/routing.md) — como a prioridade da conta se torna na prioridade da rota.
