---
title: Arquitetura
description: O que o binário único contém, como um pedido passa da autenticação à liquidação e onde fica a fronteira entre o hermes-router e o hermes-core.
---

# Arquitetura

O Hermes Router é um único processo com quatro responsabilidades: servir a API, retransmitir inferência, manter a contabilidade e servir a consola.

```text
            ┌──────────── clients ────────────┐
            │ OpenAI SDK · Claude Code ·      │
            │ Gemini SDK · Cursor / Cline     │
            └────────────────┬────────────────┘
                             │ 4 ingress dialects
                    ┌────────▼────────┐
                    │    ingress      │  auth, body limits, protocol adapters
                    └────────┬────────┘
                    ┌────────▼────────┐
                    │    invoker      │  route → call → meter → settle
                    └────────┬────────┘
        ┌───────────────────┼───────────────────┐
        │                   │                   │
 ┌──────▼──────┐    ┌───────▼───────┐   ┌───────▼───────┐
 │ providers   │    │ wallet/statement │   │ SQLite (WAL)  │
 │ 22 drivers  │    │ micro-USD     │   │ single writer │
 └─────────────┘    └───────────────┘   └───────────────┘
                    ┌───────────────────────────────┐
                    │ embedded Vue console (rust-embed) │
                    └───────────────────────────────┘
```

## Um binário, quatro tarefas

| Componente | Responsabilidade |
|---|---|
| Interface HTTP | Rotas Axum, middleware, IDs de pedido, limites de corpo, streaming. |
| Adaptadores de entrada | Analisar OpenAI Chat, Responses, Anthropic Messages e Gemini; preservar os corpos do mesmo protocolo. |
| Invoker | O único caminho de chamada upstream. Verifica a carteira só em leitura, seleciona uma rota, chama, mede e confirma a liquidação no fim do pedido numa transação curta. |
| Serviços de domínio | Identidade, utilizadores, comércio, correio, anúncios, OAuth, pagamentos, análise de utilização. |
| Consola | Vue 3 + shadcn-vue, compilada para o binário por `rust-embed`. |
| Superfície de operações | `/health`, `/ready`, `/metrics`, cópia de segurança/restauro, migração offline. |

Não há Redis, nem fila de mensagens, nem ORM, nem segundo cliente HTTP. São restrições do projeto, não funcionalidades em falta para adicionar mais tarde.

## Caminho do pedido

1. **Autenticar.** Sessão JWT (validada contra o utilizador, `token_version` e a linha `user_sessions` do `sid`) ou chave `sk-` por utilizador. Os predicados de proprietário fazem parte do SQL que lê linhas do utilizador.
2. **Admitir.** Verificar o estado do modelo de plataforma e o portão de saldo só em leitura; uma reserva em memória opcional acompanha a exposição em voo por pedido.
3. **Encaminhar.** Construir a cadeia de candidatos: modelo de plataforma → perna de rota (ordem da política, posição) → modelo upstream → provedor → endpoint → credencial (política, prioridade, peso, posição).
4. **Chamar.** Usar o protocolo nativo quando o provedor o suporta. Converter apenas quando os dialetos de entrada e saída diferem e a conversão está ativa. Falhas classificadas podem avançar para o candidato seguinte dentro do orçamento de retry do pedido.
5. **Medir.** Ler tokens de prompt, conclusão e cache da utilização upstream; assinalar utilização estimada quando o upstream a omite.
6. **Liquidar.** Confirmar uma transação terminal curta: facto imutável da chamada, débito condicional da carteira, linha de utilização, consumo de cartão de quota e crédito opcional do produtor; o remanescente não coberto torna-se uma linha explícita em `platform_receivables`.

O preço é capturado no início do pedido. Uma alteração posterior de preço não reescreve o histórico.

## Modelo de dados num parágrafo

Uma **instância de provedor** é uma ligação upstream configurada (driver, Base URL, política de credenciais e credenciais). Cada provedor tem **modelos upstream** — os IDs de wire enviados a esse upstream. Um **modelo de plataforma** é o nome que os chamadores veem, com preços, política de encaminhamento e um conjunto de **pernas de rota** que apontam para modelos upstream. A perna de rota tem posição, prioridade e peso; a **credencial** pertence ao provedor com factos de agendamento (prioridade, peso, posição) e um interruptor explícito de ativação. Não há tabela de saúde persistida: falhas alimentam estado de cooldown local ao processo. A **carteira** pertence a um utilizador: um saldo gastável mais o extrato append-only `wallet_transactions`; utilização não coberta torna-se uma linha `platform_receivables`.

## Armazenamento de escritor único

- SQLite com WAL, `synchronous=NORMAL`, chaves estrangeiras ativas.
- Um processo por base de dados. Um lease de ficheiro `{db}.lock` é obtido antes de qualquer caminho de escrita; um segundo processo falha rapidamente.
- O pool de ligações (`DB_MAX_CONNECTIONS`, padrão 8) serve leitores concorrentes; as escritas serializam no único escritor SQLite. `busy_timeout` espera; não torna escritores concorrentes seguros.
- Não há migração de esquema em runtime. `hermes-router migrate` cria ou atualiza a base de dados offline (geração atual 38, cadeia 35→38). O arranque apenas verifica a igualdade de geração e falha fechado.

Esta é a principal troca de escalabilidade. Uma instância é suportada. Operação multi-nó exigiria externalizar limites de taxa, o cursor SWRR e buffers de decisão; não está implementada.

## Fronteira do hermes-core

`hermes-core` é um workspace de biblioteca, não um serviço. Possui:

- algoritmos de encaminhamento e estado técnico local ao processo
- adaptadores de protocolo e tipos de wire canónicos
- contratos de driver e política de transporte
- aritmética inteira de preços
- resumos genéricos de utilização e parsers de catálogo de modelos

`hermes-router` possui a aplicação: esquemas, identidade, permissões, registos de ciclo de vida de pedidos, liquidação, livros de preços, credenciais, a consola incorporada e a implementação. O código da consola vive no repositório irmão `hermes-web` e é incorporado em tempo de compilação. A fronteira está documentada em `docs/CORE_BOUNDARY.md` e imposta por um portão de dependências.

## O que o binário não inclui

- Um modelo. O upstream é trazido por você.
- Um plano de controlo alojado. A consola é local à instância.
- Uma garantia de isolamento multi-inquilino além dos predicados de proprietário e dos papéis de administração da aplicação.
- Uma base de dados escalável horizontalmente. O SQLite é o armazenamento suportado.

## Seguinte

- [Encaminhamento e failover](./routing.md) — como a cadeia candidata é ordenada.
- [Faturação e carteira](./billing.md) — como funciona a liquidação no fim do pedido.
- [Operar e monitorizar](./../guide/operate.md) — saúde, cópias de segurança e atualizações.
