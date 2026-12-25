---
title: Início rápido
description: Execute o Hermes Router com Docker, crie o primeiro administrador, adicione um provedor e um modelo, emita uma chave de API e faça o primeiro pedido faturado em cerca de cinco minutos.
---

# Início rápido

Este percurso começa num diretório de dados vazio e termina com uma chamada `chat/completions` faturada. Pressupõe Docker. Se usar um binário de lançamento, os passos são idênticos depois de iniciar o processo.

## Antes de começar

- Docker, ou um binário de lançamento para a sua plataforma.
- A porta `2017` livre no anfitrião.
- Um URL base de provedor upstream e uma chave de API. Qualquer provedor compatível com OpenAI serve; o driver integrado `agnes` é usado nos exemplos.
- Não são necessárias variáveis de ambiente. A chave mestra e a chave JWT são geradas automaticamente; a base de dados tem de ser criada uma vez com `migrate` antes do primeiro arranque.

## 1. Executar o gateway

```bash
docker volume create hermes-router-data
docker run --rm -v hermes-router-data:/data ghcr.io/lioisme/hermes-router:latest migrate
docker run -d --name hermes-router \
  -p 127.0.0.1:2017:2017 -v hermes-router-data:/data \
  ghcr.io/lioisme/hermes-router:latest
```

Abra `http://127.0.0.1:2017`. A consola integrada usa a mesma origem. Também pode [alojar o hermes-web em separado](./configure.md). Com o binário, execute `./hermes-router migrate` antes de `./hermes-router` no mesmo diretório.

Verifique a prontidão quando o contentor arranca:

```bash
curl -fsS http://127.0.0.1:2017/ready
```

Use `/health` apenas para verificar se o processo está ativo. Para aceitar tráfego, exija sucesso em `GET /ready` e `ready: true` no JSON. Se o processo de escrita de utilização parar, pode receber HTTP 200 com `ready: false`.

## 2. Registar a primeira conta

Escolha **Registar** na consola. O **primeiro utilizador registado torna-se administrador** (`super_admin`). Os registos seguintes são utilizadores comuns.

Não há palavra-passe predefinida nem conta pré-criada. Se o correio estiver ativado por omissão, o formulário pede um endereço de correio eletrónico; a verificação de correio está desativada por omissão.

::: warning Mantenha esta conta segura
O administrador inicial não pode ser eliminado nem desativado através da consola. Não existe uma API para um segundo administrador; consulte as [FAQ](./../reference/faq.md#can-i-have-more-than-one-administrator) antes de planear uma equipa.
:::

## 3. Criar a rota

Na consola, comece no topo da cadeia e siga para baixo:

1. **Provedor** — uma instância de provedor: nome a apresentar, driver, URL base e uma ou mais credenciais.
2. **Modelo upstream** — o ID do modelo enviado para esse provedor (por exemplo `agnes-2.0-flash`). A consola pode obter a lista `/models` do provedor em vez de o introduzir à mão.
3. **Modelo de plataforma** — o nome do modelo que os seus chamadores vão usar (por exemplo `my-model`), com preços de entrada, saída e cache em USD por 1M de tokens.
4. **Regra de encaminhamento** — ligue o modelo de plataforma a um ou mais modelos upstream, com peso e prioridade.
5. **Carteira** — credite a conta a partir de **Conta da plataforma** ou crie um código de resgate para o utilizador.
6. **Chave de API** — abra **Chaves de API**, crie uma chave e copie-a. O valor completo é devolvido na criação e o proprietário pode revelá-lo mais tarde.

Para uma primeira execução, tudo isto pode caber num provedor, um modelo upstream, um modelo de plataforma e uma rota.

## 4. Fazer a chamada

```bash
curl http://127.0.0.1:2017/v1/chat/completions \
  -H "Authorization: Bearer sk-…" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "my-model",
    "messages": [{ "role": "user", "content": "Hello!" }]
  }'
```

Qualquer SDK OpenAI funciona: defina `base_url` como `http://127.0.0.1:2017/v1` e use a chave `sk-…`.

## 5. Verificar a fatura

Abra **Billing** na consola. A chamada deve aparecer com o modelo de plataforma, a chave, as contagens de tokens, o preço e o estado da liquidação.

O saldo da carteira deve diminuir pelo montante cobrado. Se o saldo fosse zero, o pedido é rejeitado antes de uma chamada upstream; se o saldo se esgotar a meio da execução, a diferença é registada como valor a receber em vez de desaparecer silenciosamente.

## Resolução de problemas

| Sintoma | Significa normalmente |
|---|---|
| `model_not_found` | Não existe um modelo de plataforma com esse nome. Um modelo inativo devolve `503 model_withdrawn`; um modelo sem rota devolve um código 503. |
| `no_available_upstream` | Nenhuma perna de rota ou credencial consegue servir o pedido: credenciais desativadas, cooldown local ao processo ou capacidade esgotada. |
| `insufficient_balance` | A carteira não tem saldo disponível para cobrir a estimativa do pedido. |
| `invalid_api_key` | A chave está ausente ou é desconhecida. Uma chave desativada devolve `api_key_disabled`. |
| 401 numa página de gestão | As chaves de API funcionam em `/v1/*`, `/v1beta/*` e rotas de utilização/catálogo; a gestão precisa de uma sessão JWT. |

## Seguinte

- [Ligar um cliente](./clients.md) — Claude Code, SDK Gemini, Cursor e mais.
- [Configuração](./configure.md) — portas, diretório de dados, segredos e proxies.
- [Faturação](../concepts/billing.md) — como funcionam a liquidação no fim do pedido e os extratos da carteira.
