---
title: インストール
description: Docker、8 つのターゲット向けリリースバイナリ、Android Magisk モジュール、ソースからのビルド。アップグレード、バックアップ、systemd の注意点も含みます。
---

# インストール

ホストに合ったデプロイ形態を選びます。どれも同じバイナリを実行し、同じデータディレクトリ構成を作成します。

## Docker（推奨）

```bash
docker volume create hermes-router-data
docker run --rm -v hermes-router-data:/data ghcr.io/lioisme/hermes-router:latest migrate
docker run -d --name hermes-router \
  -p 127.0.0.1:2017:2017 -v hermes-router-data:/data \
  ghcr.io/lioisme/hermes-router:latest
```

- マルチアーキテクチャ: `linux/amd64` と `linux/arm64`。
- 環境変数は不要です。マスターキーと JWT キーはボリューム内で自動生成されます。データベースは上記の `migrate` コマンドで一度だけ作成します（サーバーは実行時に作成も移行もしません）。
- 公開イメージは、ビルド済みバイナリを `scratch` ベースに組み込んだものです。リポジトリの `Dockerfile` はソースビルドと CI 用で、本番では不要です。
- ヘルスチェック: `GET /ready`。`scratch` リリースイメージには shell がないため、オーケストレーター側でプローブを設定してください。ソースビルド用 `Dockerfile` には 30 秒の起動期間があります。

データベースのパスやバインドアドレスを上書きする必要がある場合は、フラグまたは環境変数を追加します。[設定](./configure.md)を参照してください。

## リリースバイナリ

[Releases](https://github.com/lioisme/hermes-router/releases) からお使いのプラットフォーム向けアーカイブをダウンロードします。8 つのターゲットが公開されています。

| OS | アーキテクチャ | 備考 |
|---|---|---|
| Linux | amd64、arm64 | 静的 musl バイナリ |
| macOS | amd64、arm64 | — |
| Windows | amd64、arm64 | — |
| Android | amd64、arm64 | アーカイブに `libc++_shared.so` を含む |

```bash
tar xzf hermes-router-server-linux-amd64.tar.gz
cd hermes-router-server-linux-amd64
./hermes-router migrate
./hermes-router --port 2017
```

Android では、共有 C++ ランタイムをライブラリパスに置く必要があります。

```bash
cd hermes-router-server-android-arm64
LD_LIBRARY_PATH=. ./hermes-router migrate
LD_LIBRARY_PATH=. ./hermes-router --port 2017
```

## Magisk モジュール（Android）

1. Magisk アプリで `hermes-router-magisk-arm64-v8a.zip`（または `x86_64`）をフラッシュします。
2. 再起動します。ゲートウェイは起動時に立ち上がります。
3. ログ: `/data/adb/hermes-router/server.log`。
4. 任意設定: `/data/adb/hermes-router/config.env`。初回起動時に動作する既定値で作成されます。
5. 起動後、`/data/adb/modules/hermes-router/verify.sh` を実行して `/ready` を確認し、ログの末尾を表示します。

モジュールは Magisk `25000` 以降が必要で、インストール時に ABI の不一致を拒否します。アップグレードは先にオフラインのスキーママイグレーションを実行し、成功しなければフェイルクローズします。

## ソースからビルド

4 つのリポジトリを兄弟ディレクトリに置く必要があります: `hermes-router`、`hermes-core`、`hermes-driver`、そしてコンソールの `hermes-web`。ペアリポジトリのリビジョンは `.github/hermes-core-revision`、`.github/hermes-driver-revision`、`.github/hermes-web-revision` に固定されています。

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
# binary: target/release/hermes-router
```

::: warning 先にフロントエンドをビルドする
`webui/dist` は `rust-embed` のコンパイル時入力で、ビルド済みの `hermes-web` から `scripts/webui_sync.mjs` が生成します — 手で編集しないでください。コンソールのソースを変更した後は、`hermes-web` を再ビルドし、同期スクリプトを再実行してから、ゲートウェイを再コンパイルしてください。
:::

ワークスペースは Rust `1.96.0`（`rust-toolchain.toml` で固定）と、コンソール用に Node.js `>= 22` を使用します。

## systemd で実行する（例）

サービスの初回起動前に、サービスユーザーでデータベースを作成します。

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

このユニットは例であり、同梱物ではありません。データディレクトリをサービスユーザーが書き込める状態に保ち、同じデータベースに対して 2 つのプロセスを実行しないでください。

## アップグレード

1. 古いプロセスを停止します。実行中のサーバーはデータベースリースを保持しています。マイグレーションはオフラインです。
2. **データディレクトリ全体**をバックアップします。データベースだけではありません。
   ```bash
   cp -a /data /data.bak-$(date +%F)
   ```
   ディレクトリには `hermes-router.db`、`hermes-router.secret`、`hermes-router.jwt-secret` が含まれます。マスターキーなしのデータベースコピーでは、上流認証情報を復号できません。
3. 既存データベースに対してマイグレーションを実行します。
   ```bash
   ./hermes-router migrate --db /data/hermes-router.db
   ```
   空のデータベースはベースラインから作成されます（世代 38）。既存の 35–37 世代は 1 トランザクションで 35→36→37→38 のチェーンを進みます。他の世代は拒否され fail-closed します。`--dry-run` / `--status` で書き込まずに確認できます。
4. 新しいバイナリを起動し、`GET /ready` を確認します。

Magisk モジュールとリリースプロセスも同じ順序を適用します。実行時の自動マイグレーションはありません。

## リバースプロキシの注意点

- 生成されるリンクと OAuth コールバックが正しいホストを使うよう、`--public-base-url` に外部オリジンを設定します。
- プロキシの CIDR を `--trusted-proxy` または `HERMES_ROUTER_TRUSTED_PROXIES` 変数に設定します。ループバックは常に信頼されます。
- ストリーミングルートではレスポンスバッファリングを無効にします。Nginx なら、ゲートウェイの location に `proxy_buffering off;` を置くだけで十分です。
- `/metrics` は、`HERMES_ROUTER_METRICS_TOKEN` が設定され、Bearer トークンまたは `x-metrics-token` ヘッダーとして送信されない限り、ループバック専用です。

## 次に読む

- [設定](./configure.md) — すべてのフラグと非シークレット環境変数。
- [運用と監視](./operate.md) — ヘルス、バックアップ、マイグレーション。
