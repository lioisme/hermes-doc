---
title: O que é o Hermes Router?
description: Gateway auto-alojado e compatível com OpenAI que coloca provedores, carteiras e encaminhamento atrás de um único endpoint — distribuído como um binário Rust com consola incorporada.
---

# O que é o Hermes Router?

O Hermes Router é um **gateway de IA auto-alojado e compatível com OpenAI**. Coloca um único endpoint à frente de vários provedores, mantém uma carteira por utilizador e expõe toda a operação através de uma consola que vai dentro do mesmo executável.

Se a sua equipa já chama a OpenAI, a Anthropic, a Gemini ou um provedor compatível com OpenAI, mantém esses SDKs. Muda o URL base, a chave e o nome do modelo.

## Para quem é

- **Operadores** que gerem uma conta de IA partilhada para uma equipa, uma comunidade ou um pequeno negócio.
- **Equipas** que precisam de chaves por utilizador, limites de despesa e uma fatura explicável.
- **Programadores** que querem um endpoint estável enquanto os provedores, as chaves e os preços mudam por trás.

Não é um provedor de modelos, não é um SaaS alojado e não é um balanceador de carga multi-região. É você que o executa; é você que é dono do diretório de dados; é você que paga diretamente aos provedores upstream.

## O que está incluído

| Camada | O que faz |
|---|---|
| Entrada | OpenAI Chat Completions, OpenAI Responses, Anthropic Messages e dialetos Gemini |
| Invoker | O único caminho para uma chamada upstream: autenticar → portão de saldo → encaminhar → chamar → medir → liquidação no fim do pedido |
| Provedores | 22 crates de drivers incluídos (24 nomes registados: 5 próprios e 17 públicos de fornecedores), incluindo um driver `custom` para qualquer upstream compatível com OpenAI, Anthropic ou Gemini |
| Encaminhamento | Duas políticas de encaminhamento e três de credenciais, failover por endpoint e estado de cooldown local ao processo, limitado |
| Carteira | Saldo inteiro em micro-USD, liquidação no fim do pedido, extrato append-only e valores a receber explícitos |
| Consola | Vue 3 + shadcn-vue, incorporada em tempo de compilação, claro/escuro, cinco idiomas |

## Visão geral

| Item | Valor |
|---|---|
| Versão atual | `0.0.4` |
| Licença | AGPL-3.0-only |
| Runtime | Rust, rustls, SQLite, interface Web incorporada |
| Anfitriões suportados | Linux, macOS, Windows, Android (incluindo Magisk) |
| Armazenamento de dados | Uma base de dados SQLite, escritor único; uma instância suportada |
| Protocolos de entrada | 4 |
| Crates de drivers incluídos | 22 (24 nomes registados) |
| Políticas de encaminhamento | 2 |
| Políticas de credenciais | 3 |
| Idiomas da consola | English, 简体中文, 日本語, 한국어, Português |

## Estado, com honestidade

Esta é a **versão 0.0.4**. O caminho principal dos pedidos, a liquidação da carteira, a consola e os alvos de distribuição estão implementados e testados, mas o projeto não reivindica estar completo para produção.

Dois limites são importantes antes de colocar em produção:

- **Só uma instância é suportada.** O SQLite tem um escritor único e o processo assume um lease de ficheiro. A operação multi-nó ainda não é suportada.
- **As opções de encaminhamento convergiram.** Versões anteriores listavam seis estratégias de encaminhamento e quatro políticas de tentativa; estão reformadas e as linhas antigas mantêm um significado definido (`failover`/`least_cost` como `ordered`, as restantes como `weighted`/`rotate`). Consulte [Encaminhamento e failover](./../concepts/routing.md) para as atuais duas políticas de encaminhamento e três de credenciais.
- **A base de dados é criada offline.** O servidor nunca migra automaticamente em tempo de execução; execute `hermes-router migrate` uma vez antes do primeiro arranque e de novo após atualizações de esquema.

As [FAQ](./../reference/faq.md) listam o resto das limitações conhecidas.

## Seguinte

- [Início rápido](./quickstart.md) — um contentor, um pedido.
- [Arquitetura](./../concepts/architecture.md) — o que o binário contém realmente.
- [Migrar a partir do NewAPI](./../migrate/newapi.md) — traga provedores, modelos e quotas consigo.
