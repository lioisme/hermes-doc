---
title: Faturação e carteira
description: Contabilidade em micro-USD, cinco campos de preço, portão de saldo, liquidação no fim do pedido, regras de pagador/beneficiário e extratos da carteira.
---

# Faturação e carteira

O Hermes Router guarda dinheiro em **micro-USD** inteiros. Um dólar americano são `1,000,000` micros. Ponto flutuante só aparece na fronteira da API quando alguém introduz dólares.

## Cálculo de preço

Um modelo de plataforma tem cinco preços:

| Preço | Significado |
|---|---|
| Entrada | Tokens de prompt que não são leituras de cache |
| Saída | Tokens de conclusão |
| Leitura de cache | Tokens de prompt servidos pelo cache upstream |
| Escrita de cache | Tokens gravados no cache upstream (cache de 1 h = preço de 5 min × 1.6) |
| Por pedido | Preço fixo quando `pricing_mode = per_request` |

Modelos `per_token`:

```text
uncached   = max(prompt − cached − cache_write, 0)
write_rate = cache_write_price > 0 ? cache_write_price : input_price
write_1h   = min(cache_write_1h, cache_write)
write_5m   = cache_write − write_1h

cost = (uncached × input_price
      + completion × output_price
      + cached × cache_read_price
      + write_5m × write_rate
      + write_1h × round(write_rate × 1.6)) / 1M
```

`cache_write_price` igual a zero recorre ao preço de entrada, não a escritas grátis. Modelos `per_request` usam o preço fixo; os tokens continuam observáveis mas não alteram a cobrança. A aritmética usa arredondamento meio-para-cima; não entra ponto flutuante no dinheiro guardado.

O preço de venda é o que o chamador paga; o de compra é o que o produtor recebe. Os multiplicadores são partes por milhão (`1,000,000 = 1.0×`): cobrança do consumidor = `round(base × sale_multiplier_ppm / 1e6)`, crédito do produtor = `round(base × purchase_multiplier_ppm / 1e6)`. `purchase ≤ sale` é imposto. O preço é capturado no início do pedido; uma alteração posterior não reescreve o histórico.

## Portão de saldo

Antes do despacho, o caminho de inferência verifica o saldo apenas em leitura (a admissão não escreve no extrato). Uma definição opcional ativa uma reserva em memória por pedido para exposição em voo; é libertada na conclusão ou expiração do TTL e nunca vira uma linha de retenção persistida. Pernas com credencial própria e chamadas cobertas por cartão de quota seguem regras próprias. Quando o saldo é insuficiente e nenhum cartão de quota cobre, o pedido devolve HTTP `402 insufficient_balance` sem contactar o upstream.

## Liquidação no fim do pedido

A faturação confirma no evento terminal numa **única transação curta**:

1. Escreve o facto imutável da chamada.
2. Débito condicional da carteira (`WHERE balance >= cost`) regista o que o saldo cobre.
3. Escreve uma linha de utilização.
4. O consumo de cartão de quota correspondente é registado de forma idempotente por `request_id`.
5. Crédito opcional do produtor.

Se o saldo mudou durante o pedido, a parte não coberta fica registada como linha explícita em `platform_receivables` e os pedidos futuros são limitados; a carteira nunca fica negativa. Chamadas falhadas e não faturáveis liquidam a zero. Um corte do cliente após estabelecer a resposta cobra a utilização entregue e define `usage_estimated=1` quando a utilização upstream não estava disponível.

Não existe segundo saldo, tabela de retenção persistida, outbox, livro-razão de partidas dobradas nem trabalhador económico em background. `wallets` guarda o saldo gastável; `wallet_transactions` é o extrato imutável (carregamento, ajuste, utilização, rendimento do produtor, levantamento, resgate).

## Pagador e beneficiário

| Nível do modelo | Pagador | Beneficiário |
|---|---|---|
| Credencial própria (submissor = chamador) | — | — |
| `free` / `test` | Subsídio da plataforma | Carteira do produtor, ou sem beneficiário se não houver produtor |
| Normal | Carteira do utilizador | Carteira do produtor se a credencial pertencer a outro utilizador; senão plataforma |

Uma chamada com credencial própria é gratuita: sem cobrança, rendimento ou linha de carteira. Um produtor é o utilizador que submeteu a credencial upstream e não possui a instância chamada.

## Carregamentos, códigos de presente e levantamentos

- **Carregamentos** são ordens de pagamento (`wallet_topups`). Estado `pending → paid → settled`; expirados/cancelados/falhados são recuperáveis se um callback verificado chegar tarde. O valor é congelado na criação e o valor do callback é apenas comparado, nunca aceite como preço.
- **Callbacks** são verificados por assinatura antes de qualquer escrita na ordem ou carteira e restritos aos CIDRs de origem configurados; tentativas rejeitadas ficam em `payment_notify_attempts`.
- **Códigos de presente** são objetos de marketing (`gift_code_batches`, `gift_codes`, `gift_code_claims`) resgatados em `/api/v1/rewards/codes/redeem`, não na carteira. Novos lotes emitem códigos de uso único (`max_uses=1`, um resgate por utilizador por código); são guardados como hash SHA-256 mais cópia cifrada para revelação pelo administrador.
- **Presentes de saldo** creditam a carteira numa transação com `ref_id=gift:<issue_id>` (índice único = idempotente). **Presentes de tokens** emitem cartões de quota e nunca entram na carteira.
- **Levantamentos** ficam em `withdrawal_orders`; o administrador paga ou rejeita.
- **Emissão da plataforma** é apenas de administrador e auditada. Pedidos de 1000 USD ou mais exigem aprovação de um segundo administrador financeiro; o limite diário acumulado por utilizador é 10000 USD; reservas insuficientes devolvem HTTP 422.

## Extratos

Os extratos de administrador e utilizador são consultas sobre `wallet_transactions` e `platform_receivables`. A correção é imposta pela transação do pedido e por restrições da base de dados. Não há livro-razão de partidas dobradas, balanço de verificação, conta de escrow, linha de base de conservação nem endpoint de reconciliação periódica.

## Predefinições a conhecer

| Definição | Padrão |
|---|---|
| `topup_enabled` | false |
| `withdraw_enabled` | false |
| `wallet_hold_enabled` | true (reserva em memória por pedido) |

## O que não existe

Não há planos de subscrição, multiplicadores de plano, janelas de quota nem limites de concorrência por modelo. Não há carteira ou conta da plataforma, linha de base de conservação económica nem endpoint de reconstrução de rollups de utilização.

## Próximo

- [Encaminhamento e failover](./routing.md) — como uma chamada chega ao provedor.
- [Migrar do NewAPI](../migrate/newapi.md) — conversão de quota e corte.
