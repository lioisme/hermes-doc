---
title: Encaminhamento e failover
description: Modelos de plataforma, modelos upstream, pernas de rota, duas políticas de encaminhamento, três de credenciais, estado por pedido e os limites atuais.
---

# Encaminhamento e failover

O encaminhamento responde a uma pergunta: dado um modelo de plataforma e um pedido, qual chamada upstream deve ser tentada primeiro e o que acontece quando falha?

A consola em desenvolvimento organiza a gestão de encaminhamento em seis separadores em `/console/routing`. Continuam a existir apenas duas políticas de encaminhamento.

## A cadeia

```text
modelo de plataforma (o que os chamadores pedem)
  └─ perna de rota (posição, prioridade, peso, ativa)
       └─ modelo upstream (o ID de wire enviado ao upstream)
            └─ provedor (driver, Base URL, configuração, política de credenciais)
                 ├─ endpoint (Base URL + âmbito de protocolo)
                 └─ credencial (chave upstream ou material de conta; prioridade, peso, posição)
```

| Termo | Significado |
|---|---|
| **Provedor** | Ligação upstream configurada: driver, Base URL, política de credenciais e credenciais. |
| **Modelo upstream** | O ID de modelo enviado ao provedor, por exemplo `agnes-2.0-flash`. |
| **Modelo de plataforma** | O nome usado pelos chamadores, com preços, política de encaminhamento e rotas. |
| **Perna de rota** | Ligação de um modelo de plataforma a um modelo upstream, com posição, prioridade e peso. |
| **Endpoint** | Base URL do provedor limitada a um ou mais protocolos. |
| **Credencial** | Credencial do provedor com prioridade, peso e posição; a disponibilidade durável é um interruptor explícito. |

Um modelo de plataforma pode ter várias pernas. A ordem dos candidatos é construída a partir de pernas ativas, modelos upstream, provedores e endpoints. Antes de aplicar a ordem da política, candidatos conhecidos como ocupados pelo estado local de capacidade são movidos para trás dos disponíveis; se todas as pernas estiverem ocupadas, volta à ordem da política.

## Duas políticas de encaminhamento

Os modelos upstream nunca reportam se estão ocupados ou livres. O modelo de plataforma pergunta às pernas na ordem da política e passa à próxima assim que a atual recusa.

| Política | Ordem |
|---|---|
| `ordered` (padrão) | Pernas pela posição explícita crescente; na mesma posição pela ordem de criação. A primeira que aceita atende; a recusa passa à seguinte. |
| `weighted` | Pernas agrupadas por prioridade crescente; dentro de cada camada, round-robin ponderado suave escolhe a primeira pelo peso e as restantes são fallback. Camadas inferiores só são usadas depois de todas as superiores recusarem. |

`ordered` responde a "principal, depois backup, depois backup do backup"; `weighted` distribui tráfego entre pernas que devem partilhar o trabalho.

Seis nomes de políticas de versões anteriores (`priority_weight`, `weighted_round_robin`, `failover`, `random`, `least_inflight`, `least_cost`) estão reformados. Linhas com esses nomes mantêm um significado definido: `failover` e `least_cost` correm como `ordered`, os outros quatro como `weighted`.

## Três políticas de credenciais

Dentro do provedor da perna escolhida, a política de credenciais decide qual credencial é tentada primeiro. As credenciais são ordenadas por prioridade (maior primeiro), depois posição. Cada credencial percorre todos os endpoints por prioridade antes da seguinte, e a lista é cortada em `upstream_attempt_cap`.

| Política | Primeira credencial |
|---|---|
| `rotate` (padrão) | Começa cada pedido um passo à frente no ranking, distribuindo carga uniformemente. |
| `ordered` | Sempre a credencial melhor classificada. Comportamento determinista principal/backup. |
| `weighted` | Round-robin ponderado suave pelo peso dentro da camada de maior prioridade. Camadas inferiores só após todas as superiores recusarem. |

`rotate` e `weighted` avançam o cursor apenas quando uma credencial é realmente tentada; candidatos saltados não gastam a vez. Quatro nomes antigos (`credential_major`, `round_robin_endpoint_major`, `weighted_random`, `fill_first`) estão reformados e todos correm como `rotate`. Um provedor sem linhas de credenciais é um canal anónimo: cada endpoint é tentado uma vez.

## Tratamento de falhas e estado local

- **A disponibilidade durável é um interruptor.** Credenciais e provedores têm estado ativo/inativo. Credenciais inativas são ignoradas; um provedor com linhas mas todas inativas falha fechado com `credential_unavailable` e nunca é tratado como anónimo.
- **Não há tabela de saúde persistida.** Uma tentativa falhada é classificada no pedido atual e avança para o candidato seguinte quando a responsabilidade o permite. Falhas classificadas alimentam estado de cooldown local ao processo e limitado, limpo no reinício e reiniciável pelo administrador.
- **A responsabilidade decide o rematch.** Responsabilidade do utilizador (comprimento de contexto, max tokens, política de conteúdo, parâmetro/recurso/raciocínio não suportado, 413/415) e do gateway (construção/unsupported do driver, admissão/configuração) terminam sem rematch. Responsabilidade upstream (401/402/403/408/429, 5xx, transporte, parsing, envelope, capacidade/modelo indisponível) pode fazer rematch.
- **A capacidade é transitória.** Falhas de capacidade gravam um marcador de ocupado com TTL curto (`capacity_busy_ttl_secs`, padrão 30 s, `0` desativa) e não entram no cálculo da taxa de erros do canal; nunca abrem um circuit breaker do canal nem retiram uma associação de rota. Pedidos ficam `queued` apenas enquanto esperam capacidade.
- **Bloqueios de conta são linhas explícitas.** Um `429` de quota esgotada pode bloquear a janela de conta `(channel_id, account_key)` com prazo opcional; contas bloqueadas falham fechado. O administrador pode reiniciar a janela.
- **Orçamentos e prazos.** Orçamentos de retry, tentativas e tempo total são limitados (`upstream_attempt_cap`, `rematch_max_attempts`, `retry_same_leg_max`, `retry_total_time_budget_ms`). Mudar de perna não dorme e pedidos em streaming não fazem failover após o primeiro byte.
- **Erros sobem com honestidade.** Quota e capacidade esgotadas respondem HTTP `429` com `Retry-After` (valor upstream ou padrões 60 s / 5 s); falha upstream responde `502`; base de dados ocupada/indisponível responde `503`. O esgotamento de candidatos devolve o último erro classificado.

## Registo de decisões

Cada decisão de encaminhamento é registada em `routing_decisions` com o ID do pedido, lista de candidatos, rota escolhida, classes de falha e tempos. Administradores consultam em `/api/v1/admin/routing-decisions` e podem reproduzir um pedido.

<a id="known-gaps"></a>

## Lacunas conhecidas

- Sem escala horizontal: o estado de encaminhamento e o SQLite são locais ao processo / escritor único.
- Sem reserva de concorrência persistente ou entre processos.
- Sem entidade de "grupo" de utilizador/rota.

## Próximo

- [Faturação e carteira](./billing.md) — o que acontece depois de uma perna ter sucesso.
- [Superfície da API](./../reference/api.md) — endpoints de administração de modelos e rotas.
