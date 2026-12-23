---
title: 计费与钱包
description: micro-USD 记账、五个价格字段、余额门禁、请求末结算、付款方/收款方规则与钱包流水。
---

# 计费与钱包

Hermes Router 用整数 **micro-USD** 记账。1 美元 = `1,000,000` micro。只有 API 边界上人输入美元时才出现浮点。

## 价格计算

平台模型带五个价格：

| 价格 | 含义 |
|---|---|
| 输入 | 非缓存读取的输入 token |
| 输出 | 输出 token |
| 缓存读 | 上游缓存命中的输入 token |
| 缓存写 | 写入上游缓存的输入 token（一小时缓存 = 五分钟价 × 1.6） |
| 按次 | `pricing_mode = per_request` 时的固定价 |

`per_token` 模型：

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

`cache_write_price` 为零时回落到输入价，而不是免费缓存写。

`per_request` 模型使用固定价；token 仍可观测，但不改变费用。算术采用半入整数舍入；存储金额不出现浮点。

售卖价是调用方付的钱，采购价是生产者收到的钱。倍率为百万分比（`1,000,000 = 1.0×`）：消费者费用 = `round(base × sale_multiplier_ppm / 1e6)`，生产者入账 = `round(base × purchase_multiplier_ppm / 1e6)`。数据库与管理写路径强制 `purchase ≤ sale`。价格在请求开始时冻结；之后调价不会改写历史。

## 余额门禁

派发前，推理路径只读检查余额（准入不写账）。可选设置启用请求级内存预占来跟踪在途敞口；完成或 TTL 到期即释放，绝不落库成冻结行。自有凭证腿与额度卡覆盖的调用按各自规则处理。余额不足且没有额度卡覆盖时，请求返回 HTTP `402 insufficient_balance`，不会联系上游。

## 请求末结算

计费在终态事件里用**一条短事务**提交：

1. 写入不可变的调用事实。
2. 条件式钱包扣款（`WHERE balance >= cost`）记录余额覆盖的部分。
3. 写入一条用量条目。
4. 匹配的额度卡消耗按 `request_id` 幂等记录。
5. 可选的生产者入账。

若请求在途期间余额发生变化，未覆盖部分写成显式的 `platform_receivables` 行并限制后续调用；钱包永不为负。失败调用与不可计费调用按零结算。响应建立后客户端断开按已交付用量计费，上游用量缺失时置 `usage_estimated=1`。

没有第二份余额、持久冻结表、outbox、复式账本或后台经济 worker。`wallets` 存可花费余额；`wallet_transactions` 是不可变流水（充值、调整、用量、生产者收入、提现、兑换）。

## 付款方与收款方

| 模型档位 | 付款方 | 收款方 |
|---|---|---|
| 自有凭证（提交者 = 调用者） | — | — |
| `free` / `test` | 平台补贴 | 生产者钱包；没有生产者则无收款方 |
| 普通 | 用户钱包 | 凭证属于其他用户则为生产者钱包，否则平台 |

自有凭证调用免费：无消费者费用、无生产者收入、无钱包条目。生产者是提交上游凭证但不拥有调用实例的用户。

## 充值、兑换码与提现

- **充值**是支付订单（`wallet_topups`）。状态：`pending → paid → settled`；过期/取消/失败在晚到已验证回调时仍可恢复。金额在下单时冻结，回调金额只做比较，绝不当作价格。
- **回调**在任何订单或钱包写入前验签；来源 CIDR 允许列表非空时限制来源；被拒尝试记入 `payment_notify_attempts`。
- **兑换码**是营销对象（`gift_code_batches`、`gift_codes`、`gift_code_claims`），在 `/api/v1/rewards/codes/redeem` 兑换，不进钱包。新批次发放一次性码（`max_uses=1`，每用户每码一次）；码存为 SHA-256 哈希加管理员揭示用密文。
- **余额礼品**用一条事务入钱包，`ref_id=gift:<issue_id>`（唯一索引即幂等）。**Token 礼品**发额度卡，永不进钱包。
- **提现**记入 `withdrawal_orders`；管理员打款或驳回。提现扣减用户钱包并写一条流水。
- **平台铸造**仅管理员可做且审计。1000 USD 及以上需要第二名财务管理员批准；单目标用户日累计上限 10000 USD；备付不足返回 HTTP 422。

## 流水

管理员与用户流水都是对 `wallet_transactions` 与 `platform_receivables` 的查询。正确性由请求事务与数据库约束保证（业务 ref 唯一、条件式余额更新、非负检查）。没有复式账本、试算平衡、托管账户、守恒基线或周期对账端点。

## 值得知道的默认值

| 设置 | 默认 |
|---|---|
| `topup_enabled` | false |
| `withdraw_enabled` | false |
| `wallet_hold_enabled` | true（请求级内存预占） |

## 不存在的东西

没有订阅套餐、套餐倍率、配额窗口或模型级并发上限。没有平台钱包或平台账户，没有存库的经济守恒基线，也没有用量汇总重建端点。

## 下一步

- [分流与故障转移](./routing.md) —— 调用如何到达提供商。
- [从 NewAPI 迁移](../migrate/newapi.md) —— 额度换算与切换。
