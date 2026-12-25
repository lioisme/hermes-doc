---
title: 安装
description: Docker、八个平台的 release 二进制、Android Magisk 模块与源码构建；包含升级、备份与 systemd 说明。
---

# 安装

选一个匹配主机的交付形态。它们运行同一个二进制，并创建同样的数据目录结构。

## Docker（推荐）

```bash
docker volume create hermes-router-data
docker run --rm -v hermes-router-data:/data ghcr.io/lioisme/hermes-router:latest migrate
docker run -d --name hermes-router \
  -p 127.0.0.1:2017:2017 -v hermes-router-data:/data \
  ghcr.io/lioisme/hermes-router:latest
```

- 多架构：`linux/amd64` 与 `linux/arm64`。
- 不需要环境变量。主密钥与 JWT 密钥会在数据卷内自动生成；数据库由上面的 `migrate` 命令创建一次（服务本身从不创建或迁移数据库）。
- 发布镜像由预编译二进制在 `scratch` 基底上组装。仓库里的 `Dockerfile` 用于源码构建与 CI，不是生产必需。
- 健康检查：`GET /ready`。`scratch` 发布镜像没有 shell，请在编排层配置探针；源码构建用的 `Dockerfile` 自带 30 秒启动宽限。

需要覆盖数据库路径或监听地址时，加参数或环境变量；见[配置](./configure.md)。

## Release 二进制

从 [Releases](https://github.com/lioisme/hermes-router/releases) 下载对应平台的压缩包。共发布八个目标：

| 系统 | 架构 | 说明 |
|---|---|---|
| Linux | amd64、arm64 | 静态 musl 二进制 |
| macOS | amd64、arm64 | — |
| Windows | amd64、arm64 | — |
| Android | amd64、arm64 | 压缩包内含 `libc++_shared.so` |

```bash
tar xzf hermes-router-server-linux-amd64.tar.gz
cd hermes-router-server-linux-amd64
./hermes-router migrate
./hermes-router --port 2017
```

Android 上需要把 C++ 运行时加入库路径：

```bash
cd hermes-router-server-android-arm64
LD_LIBRARY_PATH=. ./hermes-router migrate
LD_LIBRARY_PATH=. ./hermes-router --port 2017
```

## Magisk 模块（Android）

1. 在 Magisk App 中刷入 `hermes-router-magisk-arm64-v8a.zip`（或 `x86_64`）。
2. 重启。网关随开机启动。
3. 日志：`/data/adb/hermes-router/server.log`。
4. 可选配置：`/data/adb/hermes-router/config.env`，首次启动时生成，自带可用默认值。
5. 启动后运行 `/data/adb/modules/hermes-router/verify.sh`，检查 `/ready` 并打印日志尾部。

模块要求 Magisk `25000` 或更高；安装时 ABI 不匹配会拒绝。升级会先跑离线 schema 迁移，失败则 fail-closed。

## 从源码构建

四个仓库必须并列：`hermes-router`、`hermes-core`、`hermes-driver` 与控制台 `hermes-web`。三个配对仓的 revision 分别固定在 `.github/hermes-core-revision`、`.github/hermes-driver-revision` 与 `.github/hermes-web-revision`。

```bash
git clone https://github.com/lioisme/hermes-router.git hermes-router
git clone https://github.com/lioisme/hermes-core.git hermes-core
git clone https://github.com/lioisme/hermes-driver.git hermes-driver
git clone https://github.com/lioisme/hermes-web.git hermes-web
cd hermes-router
git -C ../hermes-core checkout --detach "$(tr -d '\r\n' < .github/hermes-core-revision)"
git -C ../hermes-driver checkout --detach "$(tr -d '\r\n' < .github/hermes-driver-revision)"
git -C ../hermes-web checkout --detach "$(tr -d '\r\n' < .github/hermes-web-revision)"
(cd ../hermes-web && npm ci && npm run build)
node scripts/webui_sync.mjs --from ../hermes-web/dist
cargo build --release -p hermes-router-server
# 产物：target/release/hermes-router
```

::: warning 先构建前端
`webui/dist` 是 `rust-embed` 的编译期输入，由 `scripts/webui_sync.mjs` 从构建好的 `hermes-web` 目录生成 —— 禁止手改。改过控制台源码后，重建 `hermes-web`、重跑同步脚本、再重编网关；只改源码，内嵌控制台不会变。
:::

工作区使用 Rust `1.96.0`（由 `rust-toolchain.toml` 固定），控制台需要 Node.js `>= 22`。

## systemd 示例

首次启动服务前，用服务账号建库：

```bash
sudo -u hermes /opt/hermes-router/hermes-router migrate --db /var/lib/hermes-router/hermes-router.db
```

```ini
[Unit]
Description=Hermes Router
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=hermes
Group=hermes
WorkingDirectory=/var/lib/hermes-router
ExecStart=/opt/hermes-router/hermes-router --db /var/lib/hermes-router/hermes-router.db --bind 127.0.0.1 --port 2017
Restart=on-failure
RestartSec=2
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/var/lib/hermes-router

[Install]
WantedBy=multi-user.target
```

这是示例，不是随产品发布的 unit。数据目录必须对服务用户可写；不要让两个进程指向同一个数据库。

## 升级

1. 停掉旧进程。运行中的服务持有数据库租约；迁移必须离线执行。
2. 备份**整个**数据目录，而不是只备份数据库：
   ```bash
   cp -a /data /data.bak-$(date +%F)
   ```
   目录里有 `hermes-router.db`、`hermes-router.secret` 与 `hermes-router.jwt-secret`。少了主密钥，数据库里的上游凭证无法解密。
3. 对存量库执行迁移：
   ```bash
   ./hermes-router migrate --db /data/hermes-router.db
   ```
   空库按基线创建（代次 38）；既有 35–37 代次在一个事务里沿 35→36→37→38 升级；其他代次被拒绝并 fail-closed。可用 `--dry-run` 或 `--status` 只读查看。
4. 启动新二进制，检查 `GET /ready`。

Magisk 模块与发布流程使用同样顺序。运行期没有自动迁移。

## 反向代理注意

- 设置 `--public-base-url` 为外部 origin，生成的链接与 OAuth 回调才会用对主机。
- 把代理 CIDR 放进 `--trusted-proxy` 或 `HERMES_ROUTER_TRUSTED_PROXIES`；环回始终受信。
- 流式路由要关闭响应缓冲。Nginx 在网关 location 上写 `proxy_buffering off;` 即可。
- `/metrics` 默认只允许环回；设置 `HERMES_ROUTER_METRICS_TOKEN` 后，用 Bearer 或 `x-metrics-token` 访问。

## 下一步

- [配置](./configure.md) — 每个 CLI 参数与非密钥环境变量。
- [运维与监控](./operate.md) — 健康、备份与迁移。
