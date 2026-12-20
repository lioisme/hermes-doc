---
title: Encaminhamento e failover
description: Modelos de plataforma, modelos upstream, pernas de rota, duas políticas de encaminhamento, três políticas de credenciais, saúde persistente das credenciais e os limites atuais.
---

# Encaminhamento e failover

O encaminhamento responde a uma pergunta: dado um modelo de plataforma e um pedido, qual é a chamada upstream a tentar primeiro e o que acontece quando falha?

## A cadeia

```text
platform model (what callers ask for)
  └─ route leg (position, priority, weight, active)
       └─ upstream model (the wire ID sent upstream)
            └─ provider (driver, base URL, config, credential policy)
                 ├─ endpoint (base URL + protocol scope)
                 └─ credential (upstream API key; priority, weight, position)
```

| Termo | Significado |
|---|---|
| **Provedor** | Uma ligação upstream configurada: driver, URL base e credenciais. |
| **Modelo upstream** | O ID do modelo enviado ao provedor, por exemplo `agnes-2.0-flash`. |
| **Modelo de plataforma** | O nome do modelo que os seus chamadores usam, com preços e rotas. |
| **Perna de rota** | Uma ligação de um modelo de plataforma a um modelo upstream, com posição, prioridade e peso. |
| **Endpoint** | Um URL base do lado do provedor limitado a um ou mais protocolos. |
| **Credencial** | Uma credencial de provedor, com prioridade, peso e posição usados pela política de credenciais do seu provedor. A sua saúde é persistida. |

Um modelo de plataforma pode ter muitas pernas. Uma perna pode apontar para o mesmo modelo upstream através de provedores diferentes. A ordem dos candidatos é construída a partir das pernas ativas e depois dos modelos upstream, provedores e endpoints ativos.

## Duas políticas de encaminhamento

Os modelos upstream nunca comunicam se estão ocupados ou livres. O modelo de plataforma pergunta às suas pernas pela ordem que a política de encaminhamento dá e passa à perna seguinte assim que a atual recusa.

| Política | Ordem |
|---|---|
| `ordered` (predefinição) | Pernas pela posição explícita, a mais pequena primeiro; pernas na mesma posição pela ordem de criação. A primeira perna que aceita trata o pedido; uma recusa passa à seguinte. |
| `weighted` | Pernas agrupadas por prioridade ascendente; dentro de cada camada de prioridade, o round-robin ponderado suave escolhe a primeira perna pelo peso e as restantes pernas da camada são alternativas. As camadas inferiores só são perguntadas quando todas as superiores recusaram. |

`ordered` é exatamente "principal, depois backup, depois backup do backup": a ordem é a que se vê na consola e nunca roda. `weighted` distribui o tráfego pelas pernas que devem partilhar o trabalho; pesos iguais dão uma divisão uniforme.

Seis nomes de políticas de versões anteriores (`priority_weight`, `weighted_round_robin`, `failover`, `random`, `least_inflight`, `least_cost`) estão reformados. As linhas que ainda tenham um deles mantêm um significado definido: `failover` e `least_cost` correm como `ordered`, os outros quatro como `weighted`.

## Três políticas de credenciais

Dentro do provedor da perna escolhida, a política de credenciais decide qual credencial é tentada primeiro. As credenciais são classificadas por prioridade (mais alta primeiro) e depois por posição. Cada credencial percorre todos os endpoints por prioridade antes de se usar a seguinte, e a lista é cortada em `upstream_attempt_cap`.

| Política | Primeira credencial |
|---|---|
| `rotate` (predefinição) | Começa cada pedido num cursor que avança uma vez por pedido, por isso a carga distribui-se uniformemente pelas credenciais. |
| `ordered` | Sempre a credencial melhor classificada. Comportamento determinístico de principal/backup. |
| `weighted` | Round-robin ponderado suave por peso dentro da camada de prioridade mais alta. As credenciais de prioridade inferior só são usadas quando todas as de prioridade superior recusaram. |

Quatro nomes de políticas de versões anteriores (`credential_major`, `round_robin_endpoint_major`, `weighted_random`, `fill_first`) estão reformados e correm todos como `rotate`.

## Saúde das credenciais

| Estado | Selecionada? | Persistida? | Escrita quando |
|---|---|---|---|
| `active` | sim | sim | Qualquer chamada bem-sucedida também atualiza a saúde. |
| `cooling` | não, até `cooldown_until` | sim | `429` (pelo menos 30 s) ou `5xx` (60 s). |
| `disabled` | não | sim | O upstream rejeita autenticação, saldo ou permissão (`401/403/402`). |
| `retired` | não | sim | Nenhum caminho de código o escreve hoje; se existir, é tratado como estado de bloqueio. |

Uma linha de saúde em falta significa selecionável (equivalente a `active`). `disabled` não tem botão de restauro manual na consola atual; a recuperação faz-se substituindo a credencial ou removendo a linha de saúde. `retired` é excluído permanentemente, mas nenhuma ação de administração o define atualmente.

O disjuntor em processo é uma segunda camada. A despromoção escreve apenas uma de três chaves de cobertura: `(channel, *, *)`, `(channel, endpoint, *)` ou `(channel, *, credential)` — nunca o triplo combinado. Cada chave tem `Closed / Open / HalfOpen`, cooldown exponencial limitado por `resilience_backoff_cap_secs` (predefinição 3600 s, máximo 86400 s) e uma sonda half-open.

## Tratamento de falhas

- Mudar para outra perna não dorme.
- A nova tentativa na mesma perna está desativada por omissão (`retry_same_leg_max = 0`) e aplica-se apenas a falhas de transporte e de análise.
- Uma classificação determina o nível de despromoção: credencial, endpoint, canal ou nenhuma despromoção.
- Os pedidos em streaming não fazem failover após o primeiro byte.
- O esgotamento de candidatos devolve o último erro; o `Retry-After` do upstream dimensiona o cooldown e as janelas de conta, mas não é devolvido como cabeçalho de resposta; o gateway não dorme durante o cooldown.
- As desconexões do cliente e os candidatos esgotados são terminais.
- A janela de conta (`channel_id`, `account_key`) pode bloquear permanentemente uma conta após um 429 de quota esgotada. É fail-closed: se todas as contas estiverem bloqueadas, a sequência de tentativas fica vazia e a camada de rota avança.
- Uma janela de taxa de erros ao nível do canal (60 s, pelo menos 20 amostras, ≥65% de falhas) faz com que esse canal se afaste durante a ronda.

## Definições

| Chave | Predefinição | Intervalo |
|---|---|---|
| `leg_cooldown_secs` | 60 | 0–3600; 0 desativa a quebra de circuito |
| `upstream_attempt_cap` | 6 | 1–32 |
| `rematch_max_attempts` | 8 | 1–64 |
| `retry_same_leg_max` | 0 | 0–5 |
| `retry_total_time_budget_ms` | 0 | 0–600000 |
| `resilience_failure_threshold` | 1 | 1–10 |
| `resilience_backoff_multiplier_permille` | 2000 | 1000–10000 |
| `resilience_backoff_cap_secs` | 3600 | 60–86400 |
| `resilience_error_rate_window_secs` | 60 | 0–3600; 0 desativa |
| `resilience_error_rate_min_samples` | 20 | 1–1000 |
| `resilience_error_rate_threshold_permille` | 650 | 1–1000 |
| `resilience_half_open_probes` | 1 | 1–10; atualmente sem consumidor — o disjuntor admite exatamente uma sonda |
| `rematch_on_empty` | true | Repetir uma resposta 200 com conteúdo vazio |

## Lacunas conhecidas

- Sem escalabilidade horizontal: o estado de encaminhamento e o SQLite são locais ao processo / de escritor único.

Estas lacunas estão listadas para que possa planear em conformidade. Não são comportamento prometido.

## Seguinte

- [Faturação e carteira](./billing.md) — o que acontece depois de uma perna ter sucesso.
- [Superfície da API](./../reference/api.md) — endpoints de administração para modelos e rotas.
