---
title: 配置
description: 配置优先级、CLI 参数、非密钥环境变量、数据目录、健康端点，以及保存在控制台里的运行期设置。
---

# 配置

Hermes Router 按一个顺序读配置：

**命令行参数 > 环境变量 > 配置文件（`--config`） > 默认值。**

配置文件是 JSON，可含 `jwt_secret` 与 `channel_secret`；环境变量优先。配置文件缺失不是错误。多数运营设置可以在控制台运行期修改；它们存在数据库里，能热生效的地方无需重启。

## CLI

| 参数 | 含义 |
|---|---|
| `--db <path>` | SQLite 数据库路径。默认工作目录下的 `hermes-router.db`。 |
| `--config <path>` | 可选配置文件。 |
| `--bind <addr>` | 监听地址。默认 `0.0.0.0`。 |
| `--port <port>` | 监听端口。默认 `2017`。 |
| `--public-base-url <url>` | 公开 origin，用于链接与 OAuth 回调。留空表示从请求 host 推导。 |
| `--console-base-url <url>` | 控制台 origin，用于 OAuth 重定向与支付 return URL。 |
| `--trusted-proxy <cidr>` | 受信反向代理 CIDR；可重复，逐个追加；环回始终受信。 |
| `migrate [--dry-run\|--status]` | 离线建库/迁移（代次 38；链 35→38）。服务本身从不创建或迁移数据库。 |
| `restore` | 停服后应用已上传的待恢复库。 |
| `retention` | 为外部调度器执行一次显式保留清理。 |

```bash
./hermes-router migrate --db /data/hermes-router.db
./hermes-router --db /data/hermes-router.db --bind 127.0.0.1 --port 2017
```

## 控制台分离部署

内嵌控制台不设 `VITE_API_BASE_URL`，默认同源。**0.0.4** 静态部署构建时填一个网关 origin，如 `https://api.example.com`。网关侧示例：

```dotenv
HERMES_ROUTER_PUBLIC_BASE_URL=https://api.example.com
HERMES_ROUTER_CONSOLE_BASE_URL=https://console.example.com
HERMES_ROUTER_CORS_ALLOWED_ORIGINS=https://console.example.com,https://ops.example.com
```

CORS 按协议、主机和端口精确匹配控制台来源，多个 origin 用逗号分隔，不含路径或通配符；预检缓存 600 秒。`HERMES_ROUTER_CONSOLE_BASE_URL` 只指定 OAuth 和支付后的浏览器回跳地址，不开启 CORS。

**仅开发版：** `VITE_API_BASE_URL` 可按顺序填多个逗号分隔的候选，仅限同一部署的可信 origin。控制台先匿名探测 `/ready`，选择首个成功且 JSON 为 `ready: true` 的地址。用户不能改址；故障时仅可重试安全读取，不重放写请求。

## 环境变量

以下是正常部署需要关心的键。完整清单与注释见仓库的 `.env.example`。

| 变量 | 默认 | 说明 |
|---|---|---|
| `DATABASE_URL` | `hermes-router.db` | SQLite 文件路径。 |
| `BIND_ADDR` | `0.0.0.0` | 监听地址。 |
| `PORT` | `2017` | 监听端口。 |
| `HERMES_ROUTER_ENV` | `dev` | `production` 会设置 `Secure` Cookie 并启用数据分叉守卫；日志另行配置。 |
| `HERMES_ROUTER_DEPLOYMENT_ROLE` | `standalone` | `standalone`、`staging` 或 `test-replica`；`/ready` 会暴露该值。 |
| `HERMES_ROUTER_PUBLIC_BASE_URL` | 空 | 外部 origin；非法值启动失败。 |
| `HERMES_ROUTER_CONSOLE_BASE_URL` | 空 | 控制台 origin，用于 OAuth 重定向与支付 return URL。 |
| `HERMES_ROUTER_CORS_ALLOWED_ORIGINS` | 空 | 逗号分隔的允许 origin；空表示禁用跨域访问。 |
| `HERMES_ROUTER_WEBUI_ENABLED` | `true` | `false` 只提供 REST API，文档路由返回 JSON 404。 |
| `HERMES_ROUTER_TRUSTED_PROXIES` | 空 | 逗号分隔的 CIDR。 |
| `HERMES_ROUTER_CHANNEL_SECRET` | 自动 | 上游凭证、支付与邮件密文的主密钥。留空则生成 `hermes-router.secret`。 |
| `JWT_SECRET` | 自动 | HS256 签名密钥。留空则生成 `hermes-router.jwt-secret`。 |
| `JWT_SECRET_OLD` | 空 | 轮换期间访问令牌仍接受的旧 JWT 密钥；刷新令牌必须使用当前密钥。 |
| `DB_MAX_CONNECTIONS` | `8` | SQLite 连接池。 |
| `HERMES_ROUTER_DB_BUSY_TIMEOUT_MS` | `10000` | 等待单写者的时间。 |
| `HERMES_ROUTER_METRICS_TOKEN` | 空 | 远程 `/metrics` 的 Bearer token；空表示仅环回。 |
| `HERMES_ROUTER_LOG_FORMAT` | text | `json` 输出结构化日志。 |
| `HERMES_ROUTER_LOG_MODE` | 有日志目录时 `both`，否则 `stdout` | `stdout`、`file` 或 `both`。 |
| `HERMES_ROUTER_LOG_DIR` | 空 | 按日滚动日志目录；空表示关闭文件写入。 |
| `HERMES_ROUTER_LOG_RETAIN_DAYS` | `14` | 轮转文件保留天数（1–90）；启动时清理过期文件。 |
| `STATIC_DIR` | 空 | 从文件系统提供控制台，而不是内嵌副本。 |
| `HERMES_ROUTER_ARCHIVE_ENABLED` | `true` | 热行数超预算时冷归档已结算调用日志。 |
| `HERMES_ROUTER_ARCHIVE_DIR` | `<db 目录>/archive` | 冷归档目录。 |
| `RUST_LOG` | `info` | tracing 过滤器。 |
| `MIMALLOC_PURGE_DELAY` | — | `0` 及时归还内存，便于稳定 RSS。 |

::: danger 密钥必须跟数据目录一起备份
`HERMES_ROUTER_CHANNEL_SECRET` 与 `JWT_SECRET` 无法从数据库反推。备份时必须同时带走 `hermes-router.secret` 与 `hermes-router.jwt-secret`。只恢复数据库，会导致上游凭证无法解密。
:::

## 优先级示例

```bash
# 环境变量写 2018；命令行写 2019。
PORT=2018 ./hermes-router --port 2019
# 实际监听 2019
```

## 数据目录

| 文件 | 用途 |
|---|---|
| `hermes-router.db` | SQLite 数据库（WAL）。 |
| `hermes-router.db-wal`、`-shm` | WAL 与共享内存文件。 |
| `hermes-router.secret` | 凭证、支付、邮件密文的主密钥。 |
| `hermes-router.jwt-secret` | JWT 签名密钥。 |
| `{db}.lock` | 单实例文件租约。 |
| `{db}.pending-restore` | 等待重启接管的已上传数据库。 |

不要把它当缓存。删除它就删除了用户、调用、钱包流水，以及解密凭证的能力。

## 提供商出网代理

提供商实例可在 `config.proxy_url` 携带出网代理。它从不存进 `config`：密封进 `provider_instances.proxy_url_cipher`（AAD 绑定行 id），只返回 `proxy_url_hint`（`scheme://host:port`）与 `has_proxy_url`。`GET /api/v1/admin/provider-instances/{id}/proxy-url/reveal` 返回明文并记录审计事件。驱动必须声明 `egress_proxy_allowed`。

- `http://`、`https://`、`socks5://`、`socks5h://` 传给驱动 HTTP 栈。
- `vless://` 通过按需启动的进程内回环 SOCKS5 桥连接 TCP 目标。传输为 RAW/TCP 或 WebSocket（`ws`），安全模式为 `none`、`tls` 或 `reality`。REALITY 必填 `sni` 与 `pbk`，`sid` 可选，不支持 `pqv`。Vision（`xtls-rprx-vision` 或 `xtls-rprx-vision-udp443`）仅支持 RAW/TCP 上的 TLS 1.3 或 REALITY，不支持 WebSocket；后缀不表示支持 UDP。
- 非法或不支持的值以 `proxy_misconfigured` 或 `proxy_unsupported` fail-closed；网关绝不静默直连。

## 健康与可观测性

| 端点 | 鉴权 | 含义 |
|---|---|---|
| `GET /health` | 无 | 存活；始终返回 200，报告版本、部署角色与活跃提供商数（查询失败时为 `-1`）。 |
| `GET /ready` | 无 | 真实数据库往返；数据库不可用或忙时返回 `503`。还会报告主密钥降级。 |
| `GET /metrics` | 环回或 token | Prometheus 文本格式。 |
| `GET /api/v1/public/config` | 无 | 公开功能开关。 |

`/health` 仅检查存活。就绪须同时满足 `GET /ready` 成功且 JSON 中 `ready: true`；用量写入器停止时可能返回 HTTP 200 和 `ready: false`。

容器或负载均衡检查用 `/ready`。存活检查在提供商计数查询失败时仍返回 200，避免数据库抖动导致一个本可自愈的进程被重启。

## 保存在控制台里的设置

运行期设置存在数据库里，在**系统设置**中编辑。例如：注册开关、用户名策略、`max_api_keys_per_user`、`models_public`、协议转换、支付与提现开关、价格/目录同步间隔、受信代理 CIDR。指标暴露是进程级设置（`HERMES_ROUTER_METRICS_TOKEN`），不是控制台设置。

这些值以控制台为准；环境变量是启动与进程级设置。在控制台改过的开关，不要再用冲突的环境变量去覆盖——进程级值在启动时读取，运行期设置按请求读取。

## 下一步

- [接入客户端](./clients.md) — 每个 SDK 的 Base URL 与请求头。
- [运维与监控](./operate.md) — 备份、迁移与监控清单。
