---
title: Drivers incluídos
description: Os 5 crates de drivers próprios e 17 drivers públicos de fornecedores (22 crates, 24 nomes registados), protocolos, Base URLs predefinidos e capacidades.
---

# Drivers incluídos

O Hermes Router inclui **22 crates de drivers** que registam **24 nomes de driver**: 5 crates próprios neste repositório e 17 crates públicos de fornecedores fixados do repositório irmão `hermes-driver`. `agnes` e `opencode` são bases com duas fachadas cada; os nomes base não são registados.

- `agnes` → `agnes-intl`, `agnes-cn`
- `opencode` → `opencode-zen`, `opencode-go`

Os drivers declaram factos do fornecedor e protocolos; as implementações wire vivem no `hermes-core`.

<DriverTable />

## Notas

- Os drivers públicos usam chave API, cookie, material OAuth/conta-palavra-passe ou acesso anónimo conforme o fornecedor; o tipo de credencial é declarado por cada driver.
- `anthropic` e `gemini` são drivers próprios com endpoints integrados; `custom` continua a cobrir qualquer outro endpoint compatível.
- `zai` e `cloudflare` não têm catálogo em tempo real (`list_models=false`); adicione os modelos upstream manualmente.
- Apenas `deepseek` e `openrouter` implementam consulta de saldo upstream. Os restantes devolvem `balance_unsupported`.
- `ollama` é auto-alojado e não tem Base URL integrado; indique o seu próprio Base URL (a chave pode ficar vazia).
- `custom` não tem Base URL predefinido e suporta os quatro protocolos.
- O Base URL é específico do protocolo. Um base compatível com OpenAI termina normalmente em `/v1`; Anthropic e Gemini acrescentam o seu próprio caminho de versão à raiz da instância. Coloque o endpoint OpenAI primeiro quando existirem vários.
- MiniMax CN (`api.minimax.cn`), Moonshot CN (`api.moonshot.cn`) e Z.AI BigModel (`open.bigmodel.cn`) estão registados mas desativados por omissão; ative o endpoint necessário.
- Proxies de saída do provedor (`http`, `https`, `socks5`, `vless`) só estão disponíveis em drivers que declaram `egress_proxy_allowed`. O proxy é selado em repouso e apenas uma dica mascarada é devolvida.

## Nomes dos protocolos

| Nome | Wire |
|---|---|
| `openai-completions` | OpenAI Chat Completions |
| `openai-responses` | OpenAI Responses |
| `anthropic-messages` | Anthropic Messages |
| `gemini` | Google Gemini `generateContent` |

Quando o protocolo de entrada pertence ao conjunto efetivo do provedor, o pedido é reencaminhado nativamente. Caso contrário, com a conversão ativa, é convertido para o primeiro protocolo efetivo. Um destino que não consegue representar o pedido é rejeitado explicitamente.

## Adicionar um driver

Um novo driver próprio de fornecedor requer um crate em `rust/drivers/vendors/<name>`, um `DriverManifest` e registo, um `i18n.json` em cinco línguas, ligação ao workspace e ao bundle, regras de fronteira, testes de contrato e atualização da barreira do conjunto de drivers. Os drivers públicos de fornecedores vivem no repositório irmão `hermes-driver` em `drivers/<name>/` e são fixados por `.github/hermes-driver-revision`. O contrato completo está em [`docs/DRIVERS.md`](https://github.com/lioisme/hermes-router/blob/main/docs/DRIVERS.md); as regras de protocolo em [`docs/PROTOCOLS.md`](https://github.com/lioisme/hermes-router/blob/main/docs/PROTOCOLS.md).

`custom` é a saída quando não existe driver incluído: indique um Base URL compatível, escolha os protocolos e use-o sem criar um crate.

## Seguinte

- [Superfície da API](./api.md) — como criar endpoints e credenciais.
- [Migrar do NewAPI](../migrate/newapi.md) — mapear os tipos de canal antigos.
