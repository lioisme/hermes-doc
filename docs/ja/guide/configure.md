---
title: 設定
description: 設定の優先順位、CLI フラグ、非シークレット環境変数、データディレクトリ、ヘルスエンドポイント、コンソールで管理する設定。
---

# 設定

Hermes Router は設定を次の順序で読みます。

**CLI 引数 > 環境変数 > 設定ファイル（`--config`）> 既定値。**

設定ファイルは JSON で、任意の `jwt_secret` と `channel_secret` を含みます。環境変数が優先します。設定ファイルがなくてもエラーではありません。ほとんどの運用設定は実行中にコンソールでも変更できます。それらはデータベースに保存され、実装が許す範囲で再起動なしに反映されます。

## CLI

| フラグ | 意味 |
|---|---|
| `--db <path>` | SQLite データベースのパス。既定: 作業ディレクトリの `hermes-router.db`。 |
| `--config <path>` | 任意の設定ファイル。 |
| `--bind <addr>` | リッスンアドレス。既定: `0.0.0.0`。 |
| `--port <port>` | リッスンポート。既定: `2017`。 |
| `--public-base-url <url>` | リンクと OAuth コールバックに使う公開オリジン。空ならリクエストのホストから導出。 |
| `--console-base-url <url>` | OAuth リダイレクトと決済戻り URL に使うコンソールオリジン。 |
| `--trusted-proxy <cidr>` | 信頼するリバースプロキシの CIDR。繰り返し指定でき、追加されます。ループバックは常に信頼。 |
| `migrate [--dry-run\|--status]` | オフラインのデータベース作成/移行（世代 38、チェーン 35→38）。サーバーは実行時に作成も移行もしません。 |
| `restore` | 停止中にアップロード済みの保留復元を適用。 |
| `retention` | 外部スケジューラー向けに 1 回限りの保持パージを実行。 |

```bash
./hermes-router migrate --db /data/hermes-router.db
./hermes-router --db /data/hermes-router.db --bind 127.0.0.1 --port 2017
```

## コンソールの別ホスト配信

内蔵時は `VITE_API_BASE_URL` を設定せず同一オリジンを使います。**0.0.4** を静的配信する場合はビルド時にゲートウェイのオリジンを一つ（例：`https://api.example.com`）指定します。ゲートウェイ側の例：

```dotenv
HERMES_ROUTER_PUBLIC_BASE_URL=https://api.example.com
HERMES_ROUTER_CONSOLE_BASE_URL=https://console.example.com
HERMES_ROUTER_CORS_ALLOWED_ORIGINS=https://console.example.com,https://ops.example.com
```

CORS はカンマ区切りのコンソールのオリジン（スキーム、ホスト、ポート）に完全一致します。パスやワイルドカードは不可、プリフライトの有効期間は 600 秒です。`HERMES_ROUTER_CONSOLE_BASE_URL` は OAuth・決済後のブラウザーの戻り先で、CORS は有効にしません。

**開発版のみ：** `VITE_API_BASE_URL` に同じデプロイの信頼済みオリジンだけを優先順にカンマ区切りで指定できます。匿名で `/ready` を確認し、最初に成功して JSON の `ready: true` を返す候補を選びます。利用者は接続先を変更できません。障害時の再試行は安全な読み取りのみで、書き込みは再送しません。

## 環境変数

通常のデプロイで重要なキーです。コメント付きの完全な一覧はリポジトリの `.env.example` にあります。

| 変数 | 既定値 | 備考 |
|---|---|---|
| `DATABASE_URL` | `hermes-router.db` | SQLite ファイルパス。 |
| `BIND_ADDR` | `0.0.0.0` | リッスンアドレス。 |
| `PORT` | `2017` | リッスンポート。 |
| `HERMES_ROUTER_ENV` | `dev` | `production` は `Secure` Cookie を設定し、データ分岐ガードを有効にします。ログは別途設定します。 |
| `HERMES_ROUTER_DEPLOYMENT_ROLE` | `standalone` | `standalone`、`staging`、`test-replica`。`/ready` が公開。 |
| `HERMES_ROUTER_PUBLIC_BASE_URL` | 空 | 外部オリジン。不正な値は起動時に失敗します。 |
| `HERMES_ROUTER_CONSOLE_BASE_URL` | 空 | OAuth リダイレクトと決済戻り URL のコンソールオリジン。 |
| `HERMES_ROUTER_CORS_ALLOWED_ORIGINS` | 空 | カンマ区切りの許可オリジン。空ならクロスオリジンアクセス無効。 |
| `HERMES_ROUTER_WEBUI_ENABLED` | `true` | `false` は REST API のみ提供し、ドキュメントルートに JSON 404 を返します。 |
| `HERMES_ROUTER_TRUSTED_PROXIES` | 空 | カンマ区切りの CIDR。 |
| `HERMES_ROUTER_CHANNEL_SECRET` | 自動 | 上流認証情報、決済、メールの暗号文用マスターキー。空なら `hermes-router.secret` を生成。 |
| `JWT_SECRET` | 自動 | HS256 署名キー。空なら `hermes-router.jwt-secret` を生成。 |
| `JWT_SECRET_OLD` | 空 | ローテーション中にアクセストークンで受け入れる以前の JWT キー。リフレッシュトークンは現在のキーが必要です。 |
| `DB_MAX_CONNECTIONS` | `8` | SQLite 接続プール。 |
| `HERMES_ROUTER_DB_BUSY_TIMEOUT_MS` | `10000` | 単一ライターを待つ時間。 |
| `HERMES_ROUTER_METRICS_TOKEN` | 空 | リモート `/metrics` 用の Bearer トークン。空ならループバック専用。 |
| `HERMES_ROUTER_LOG_FORMAT` | text | 構造化ログには `json`。 |
| `HERMES_ROUTER_LOG_MODE` | ログディレクトリがあれば `both`、それ以外は `stdout` | `stdout`、`file`、`both`。 |
| `HERMES_ROUTER_LOG_DIR` | 空 | 日次ローテーションするログディレクトリ。空ならファイル書き込み無効。 |
| `HERMES_ROUTER_LOG_RETAIN_DAYS` | `14` | ローテートファイルの保持日数（1–90）。起動時に期限切れを削除。 |
| `STATIC_DIR` | 空 | 埋め込みコピーの代わりにファイルシステムのディレクトリからコンソールを配信。 |
| `HERMES_ROUTER_ARCHIVE_ENABLED` | `true` | ホット予算超過時に確定済み呼び出しログをコールドアーカイブ。 |
| `HERMES_ROUTER_ARCHIVE_DIR` | `<db ディレクトリ>/archive` | コールドアーカイブディレクトリ。 |
| `RUST_LOG` | `info` | トレーシングフィルター。 |
| `MIMALLOC_PURGE_DELAY` | — | `0` はメモリを速やかに返却。予測可能な RSS に有用。 |

::: danger シークレットはデータディレクトリに残る
`HERMES_ROUTER_CHANNEL_SECRET` と `JWT_SECRET` はデータベースから復元できません。`hermes-router.secret` と `hermes-router.jwt-secret` をデータベースと一緒にバックアップしてください。マスターキーなしで復元すると、上流認証情報を復号できなくなります。
:::

## 優先順位の例

```bash
# 環境変数は 2018、CLI は 2019。
PORT=2018 ./hermes-router --port 2019
# listens on 2019
```

## データディレクトリ

| ファイル | 目的 |
|---|---|
| `hermes-router.db` | SQLite データベース（WAL モード）。 |
| `hermes-router.db-wal`, `-shm` | WAL と共有メモリのファイル。 |
| `hermes-router.secret` | 認証情報、決済、メールの暗号文用マスターキー。 |
| `hermes-router.jwt-secret` | JWT 署名キー。 |
| `{db}.lock` | 単一インスタンス用のファイルリース。 |
| `{db}.pending-restore` | 再起動を待つアップロード済みデータベース。 |

このディレクトリをキャッシュとして扱わないでください。削除すると、ユーザー、呼び出し履歴、ウォレット明細、認証情報を復号する能力が失われます。

## プロバイダー egress プロキシ

プロバイダーインスタンスは `config.proxy_url` で egress プロキシを持てます。`config` には保存されず、`provider_instances.proxy_url_cipher` に封入され（AAD は行 id に束縛）、`proxy_url_hint`（`scheme://host:port`）と `has_proxy_url` のみ返されます。`GET /api/v1/admin/provider-instances/{id}/proxy-url/reveal` は平文を返し監査イベントを記録します。ドライバーは `egress_proxy_allowed` を宣言する必要があります。

- `http://`、`https://`、`socks5://`、`socks5h://` はドライバー HTTP スタックへ渡されます。
- `vless://` は初回使用時にプロセス内のループバック SOCKS5 ブリッジを起動し、TCP 宛てに接続します。トランスポートは RAW/TCP または WebSocket（`ws`）、保護方式は `none`、`tls`、`reality` です。REALITY は `sni` と `pbk` が必須で `sid` は任意、`pqv` は非対応です。Vision（`xtls-rprx-vision` または `xtls-rprx-vision-udp443`）は RAW/TCP 上の TLS 1.3 または REALITY に限定され、WebSocket や UDP には対応しません。
- 不正または未対応の値は `proxy_misconfigured` または `proxy_unsupported` で fail-closed し、ゲートウェイが黙って直接接続することはありません。

## ヘルスと可観測性

| エンドポイント | 認証 | 意味 |
|---|---|---|
| `GET /health` | なし | ライブネス。常に 200 を返し、バージョン、デプロイロール、アクティブなプロバイダー数を報告します（カウントクエリ失敗時は `-1`）。 |
| `GET /ready` | なし | 実際のデータベース往復。データベースが利用不可またはビジーなら `503`。マスターシークレットの劣化も報告。 |
| `GET /metrics` | ループバックまたはトークン | Prometheus テキスト形式。 |
| `GET /api/v1/public/config` | なし | 公開機能スイッチ。 |

`/health` は生存確認用です。準備完了と判定するには `GET /ready` の成功と JSON の `ready: true` の両方が必要です。使用量の書き込み処理が停止すると HTTP 200 でも `ready: false` になり得ます。

コンテナやロードバランサーのチェックにはレディネスのエンドポイントを使ってください。ライブネスはプロバイダー数クエリが失敗しても 200 を返すため、データベースの一時的な問題で回復可能なプロセスが再起動されません。

## コンソールで管理する設定

実行時設定はデータベースに保存され、**システム設定**で編集します。例: 登録スイッチ、ユーザー名ポリシー、`max_api_keys_per_user`、`models_public`、プロトコル変換、決済と出金のスイッチ、価格/カタログの同期間隔、信頼するプロキシ CIDR。メトリクスの公開はプロセスレベルの設定（`HERMES_ROUTER_METRICS_TOKEN`）で、コンソール設定ではありません。

これらの値の正はコンソールです。環境変数はブートストラップとプロセスレベルの設定です。コンソールで設定を変更したときに、競合する環境変数を固定して環境側が勝つと期待しないでください。プロセスレベルの値は起動時に読まれ、実行時設定はリクエストごとに読まれます。

## 次に読む

- [クライアントの接続](./clients.md) — 各 SDK のベース URL とヘッダー。
- [運用と監視](./operate.md) — バックアップ、マイグレーション、監視チェックリスト。
