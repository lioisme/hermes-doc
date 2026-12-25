---
title: 运维与监控
description: 健康与就绪端点、Prometheus 指标、结构化日志、备份与恢复、离线 schema 迁移，以及单实例运行模型。
---

# 运维与监控

Hermes Router 想被当成一台小服务器来运维：一个进程、一个数据目录、一个数据库写者。本页是清单。

## 健康

| 端点 | 证明什么 |
|---|---|
| `GET /health` | 进程活着并在服务。始终返回 200；数据库不可用时其提供商计数查询返回 `-1`。 |
| `GET /ready` | 真实数据库往返。数据库不可用或忙时返回 `503`。还会报告 `master_secret_source`、`master_secret_degraded`、邮件/OAuth 解密跳过与活跃提供商数。 |
| `GET /metrics` | Prometheus 文本格式。默认仅环回；远程访问需要 token。 |

`/health` 仅检查存活。就绪须同时满足 `GET /ready` 成功且 JSON 中 `ready: true`；用量写入器停止时可能返回 HTTP 200 和 `ready: false`。

```bash
curl -fsS http://127.0.0.1:2017/ready
curl -fsS http://127.0.0.1:2017/metrics
```

如果 `/ready` 报告 `master_secret_degraded: true`，先停下来修主密钥，再服务流量。用缺失密钥加密的上游凭证无法解密。

## 日志

- 每个响应都带 `x-request-id`；用它关联用量行与管理记录。普通请求日志不保证包含它。
- `HERMES_ROUTER_LOG_FORMAT=json` 输出 JSON 行。
- `HERMES_ROUTER_LOG_MODE` 选择 `stdout`、`file` 或 `both`（设置 `HERMES_ROUTER_LOG_DIR` 时默认 `both`）。`HERMES_ROUTER_LOG_RETAIN_DAYS`（默认 14，范围 1–90）在启动时清理过期文件。
- `RUST_LOG=info` 是默认过滤器。只在有边界的排查中提高级别；debug 日志可能包含请求元数据。

日志不是计费记录，调用事实与钱包流水才是。

## 备份

有两种正确方式，和一种错误方式。

### 1. 应用内备份（运行中）

用管理员 JWT 调 `POST /api/v1/admin/backup`，返回一致的 SQLite 快照。它会 checkpoint WAL 并 vacuum 到新文件。这是不停机拿数据库副本的最省事方式。

它**不包含** `hermes-router.secret` 与 `hermes-router.jwt-secret`。

### 2. 整个数据目录复制（升级前推荐）

```bash
# 先停服务
cp -a /data /data.bak-$(date +%F)
```

这包含数据库与两个密钥文件。把备份放到数据卷以外的地方。

### 3. 错误：从运行中的卷直接复制数据库文件

没有 checkpoint 的裸复制可能漏掉 WAL 页；没有主密钥的数据库也解不开凭证。不要这样做。

## 恢复

`POST /api/v1/admin/restore` 接收 SQLite 字节流（上限 512 MB），并校验：

- SQLite magic 与 `integrity_check`
- schema 代次与当前二进制严格一致
- 必须包含 `users`、`channels`、`call_logs` 三张表

通过后写一个待恢复标记并返回 `pending_restart`；下次启动时原子接管，旧库保留为 `.bak-*`。

恢复只接受同代次的 Hermes 备份，不是 NewAPI/one-api 的导入通道。

## 离线 schema 迁移

```bash
# 先停服务
./hermes-router migrate --db /data/hermes-router.db
```

- 数据库不存在时，按基线创建（代次 38）。
- 既有 35–37 代次在一个事务里沿 35→36→37→38 升级；其他代次被拒绝并 fail-closed。
- `--dry-run` 执行升级链后回滚；`--status` 只读报告当前代次，不写入。

运行期没有自动迁移。用旧代次的二进制启动会 fail-closed。

## 单实例模型

- SQLite WAL 只有一个写者。写路径之前会取 `{db}.lock` 租约。
- 第二个进程指向同一数据库会快速失败。不要同时跑网关和指向同一文件的维护脚本。
- Kubernetes 示例用 `replicas: 1` 和 `ReadWriteOnce` 卷，就是这个原因。
- 多节点不支持。不要把两个副本放到负载均衡后面。

## 监控清单

| 信号 | 为什么 |
|---|---|
| `/ready` 状态 | 数据库可达性与主密钥健康。 |
| `provider_instances_active_total` | 为零表示没有配置上游，或所有提供商都停了。 |
| 按失败类别的推理错误率 | 区分客户端错误与凭证、容量、上游故障。 |
| 失败分类与冷却 | 停用凭证与进程内冷却会先减少容量；关注 `no_available_upstream` 与 429/502/503 比率。 |
| 钱包完整性/对账 | 漂移是资金事故，不是仪表盘提示。 |
| 磁盘占用 | SQLite 增长与备份；数据卷不是缓存。 |
| RSS 与 CPU | 与自己的基线比；公开预算是门禁，不是承诺。 |

项目在 `docs/OPERATIONS.md` 公布测量方法与预算。不要把合成数字当成你的硬件与上游组合的容量保证。

## 升级清单

1. 读变更日志与 schema 代次。
2. 停服务。
3. 复制整个数据目录。
4. 执行 `hermes-router migrate --db …`。
5. 启动新二进制。
6. 检查 `/ready`，并用真实密钥发一个金丝雀请求。
7. 金丝雀稳定前，保留旧二进制与备份。

## 下一步

- [配置](./configure.md) — 参数与环境变量。
- [计费与钱包](../concepts/billing.md) — 对账与守恒。
