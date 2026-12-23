---
title: NewAPI からの移行
description: NewAPI のチャネル、トークン、クォータから Hermes のプロバイダー、キー、micro-USD ウォレットへの検証済みフィールドマッピング。ドライランインポーター、切り替え、ロールバック付き。
---

# NewAPI からの移行

このガイドは、2 つのデータモデルが同じであるふりをせずに、NewAPI のデプロイを Hermes Router へ移行します。作業ウィンドウを計画する前に「移行しないもの」の表を読んでください。API キーとパスワードの 2 つはまったくインポートできません。

マッピングは、このリポジトリの NewAPI ドナー schema（`third_party/donors/new-api/model/channel.go`、`token.go`）と `docs/API.md` の Hermes エンドポイントに対して検証されました。NewAPI donor 6e40d9a6（2026-12-05、release ライン v1.0.0-rc.52）の実ビルド + SQLite から Hermes への実走も完了しています。以下のコマンドは、ローカル検証実行で使われた正確な順序です。稼働中のゲートウェイ、決定論的な OpenAI 互換上流、使用量の行、ウォレットの差分です。公開している主張は、その実行が証明した内容に限られます。

## 移行するもの

| NewAPI | Hermes | 備考 |
|---|---|---|
| `channels` 行 | プロバイダーインスタンス + チャネル + エンドポイント + 認証情報 | 1 つのチャネルが 1 つのプロバイダーになります。複数のキーは複数の認証情報になります。 |
| `channel.models`（CSV） | 上流モデル（`vendor_model_id`） | モデルごとに 1 行。 |
| `channel.model_mapping` | プラットフォームモデル名 + ルートレッグ | 「要求名 → 上流名」の関係が、プラットフォームモデル → 上流モデルになります。 |
| `channel.priority` / `weight` | ルートレッグの `priority` / `weight` | 重みはチャネル単位ではなくプラットフォームモデル単位です。 |
| `channel.status` | — | エクスポーターは `status = 1` のチャネルだけをインポートします。無効なチャネルはスキップされ、無効状態としてインポートされません。 |
| `tokens` 行 | ユーザーの `sk-` API キー | **再発行**であり、インポートではありません。 |
| `users.quota` | micro-USD のウォレット残高 | ソースの `QuotaPerUnit` で換算します。 |
| `tokens.remain_quota` | — | キー再発行の参考用で、ウォレットには加算されません。 |
| ユーザーアカウント | Hermes ユーザー | パスワードハッシュはインポートできません。 |
| 引換コード | 引換コード | 再発行します。古いコードはインポートできません。 |
| モデル比率 / 価格 | プラットフォームモデルの価格 | 100 万トークンあたりの USD。 |
| 使用量ログ | — | 古いログは NewAPI に残ります。Hermes は新しい台帳を開始します。 |
| 決済履歴 | — | 移行しません。監査用に古いインスタンスを読み取り専用で保持します。 |

## 移行しないもの

- **API キー。** Hermes はハッシュと暗号化コピーを保存し、インポートエンドポイントを持ちません。すべての呼び出し側に新しいキーが必要です。
- **パスワード。** 一時パスワードでユーザーを作成し、リセットしてもらうか、リセットフローを完了してもらいます。
- **グループベースのルーティングと価格。** Hermes の価格はプラットフォームモデルごとにグローバルです。ユーザー別またはグループ別の乗数はありません。グローバル価格を 1 つ使うか、顧客セグメントごとにプラットフォームモデルを複製します。
- **トークンごとのクォータ、モデル許可リスト、IP 許可リスト、有効期限。** Hermes の API キーは `is_active` だけを持ち、支出上限はウォレットにあります。
- **サブスクリプション/プラン。** Hermes のドメインではありません。
- **履歴ログと決済記録。**
- **`cache_write_price`。** データベース列は存在しますが、作成/更新 DTO が公開しておらず、API で設定できるのはキャッシュ読み取り価格だけです。

## 事前準備

1. **ソースの書き込みを凍結する**か、読み取り専用モードにします。ユーザーがトークンを作成している間に移行すると、行を取りこぼします。
2. **ソースのテーブルを JSON/CSV にエクスポートします。** 最低限: users、channels、tokens、options（モデル比率と `QuotaPerUnit`）、引換コード。
3. **空のデータベースで稼働する移行先の Hermes インスタンスを用意します。** 管理者より前にユーザーを作成しないでください。
4. **最初の Hermes アカウントをブラウザまたは API で登録します。** そのアカウントが `super_admin` になります。
5. **上流のベース URL と平文キーを集めます。** Hermes は NewAPI の認証情報を復号できません。移行バンドルには元のキー情報が必要です。
6. **ソースのユーザー名が対象ポリシーに合うか確認します。** 既定は 4〜7 文字の英数字です。事前に名前を変えるか、インポーターに `--relax-settings` を付けます（上限 64・自由文字セット）。

::: danger 同じ Hermes データベースに対して 2 つのライターを実行しない
ゲートウェイと移行スクリプトは同時に書き込んではいけません。メンテナンスインスタンスに対してスクリプトを実行するか、スクリプトの実行中はゲートウェイを停止してください。単一ライターのリースが 2 つ目のプロセスを拒否します。
:::

## フィールドマッピングの詳細

### プロバイダーとベース URL

NewAPI のチャネルは通常、`base_url` を `https://host` または `https://host/v1` として保存します。Hermes はプロトコルパスを付加します。

| プロトコル | Hermes が付加するもの | 正しい上流ベース |
|---|---|---|
| `openai-completions` | `/chat/completions` | `https://host/v1` |
| `openai-responses` | `/responses` | `https://host/v1` |
| `anthropic-messages` | `/v1/messages` | `https://host` |
| `gemini` | `/v1beta/models/...` | `https://host` |

すべての OpenAI 互換チャネルを `/v1` 形式に正規化します。同じ上流が Anthropic や Gemini をネイティブに話す場合も、2 つのエンドポイントを作成し、OpenAI のエンドポイントを最初に置きます（認証情報の検証とカタログ取得は最初のアクティブなエンドポイントを使います）。

内蔵ドライバーでない任意の OpenAI 互換上流には `driver_name: "custom"` を使います。内蔵ドライバーは [内蔵ドライバー](../reference/drivers.md) に一覧されています。

### クォータと価格

NewAPI の既定クォータ単位は `500,000` クォータ = 1 USD です。ハードコードせず、ソース設定から `QuotaPerUnit` を読み取ってください。

```text
balance_usd = quota / QuotaPerUnit
balance_micros = balance_usd × 1,000,000
```

価格については、NewAPI の比率の慣例は次のとおりです。

```text
input_price_usd_per_1m  = model_ratio × 2
output_price_usd_per_1m = model_ratio × completion_ratio × 2
cache_price_usd_per_1m  = model_ratio × cache_ratio × 2
```

これは既定の `$0.002 / 1K tokens` 比率基準を前提としています。ソースが比率基準を変更している場合やチャネル別価格を使っている場合は、その管理 UI に表示される価格を正としてください。式を盲目的に適用しないでください。

### ユーザーとウォレット

- 各ユーザーを対象ポリシーを満たす一時パスワード（既定: 8 文字以上、大文字/小文字/数字）で作成します。
- `balance_usd` を `POST /api/v1/admin/users/{id}/wallet/adjust` で入金します。
- **1000 USD 以上**の単一の調整は `202` を返し、2 人目の財務管理者が `/api/v1/admin/mint-requests/{id}/approve` で承認する必要があります。より大きな残高には、1000 未満の複数の調整に分割するか、データベースレベルで 2 人目の財務管理者を作成してください。
- 事前に資金を入れるプラットフォームウォレットやプラットフォームアカウントはありません。ユーザー残高は入金時に直接ウォレット明細として記録され、未カバーの使用量は明示的な売掛になります。

## 移行を実行する

<a id="option-a-normalized-bundle-importer-recommended"></a>

### オプション A — 正規化バンドル + インポーター（推奨）

実運用では、まず NewAPI を停止し、`/tools/export-newapi.mjs` で実 SQLite をエクスポートします（`node export-newapi.mjs --db ./newapi.db --out ./newapi-bundle.json`）。以下の dry-run はその bundle に対して実行します。

エクスポートからバンドルを生成します。バンドルの形はダウンロード可能なインポーターと [SKILL](#skill) に文書化されています。`--temp-password` を付けない場合、エクスポーターはユーザーごとに一意でポリシー準拠のパスワードを生成します。付ける場合は全ユーザーに同じ値を使うため、対象ポリシーを満たし、移行後にローテーションしてください。次に:

```bash
export HERMES_ADMIN_USER=gwadm
export HERMES_ADMIN_PASSWORD='...'
node migrate.mjs \
  --bundle ./newapi-bundle.json \
  --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" \
  --admin-pass "$HERMES_ADMIN_PASSWORD" \
  --dry-run
```

計画を確認します。件数、スキップされた行、ウォレット合計、名前の競合、すべての URL 正規化です。次に `--dry-run` なしで実行します。

```bash
node migrate.mjs --bundle ./newapi-bundle.json --target http://127.0.0.1:2017 \
  --admin-user "$HERMES_ADMIN_USER" --admin-pass "$HERMES_ADMIN_PASSWORD"
```

インポーターをダウンロード: <a href="/tools/migrate.mjs"><code>/tools/migrate.mjs</code></a>。プロバイダー、上流モデル、プラットフォームモデルに対して名前で冪等です。再実行すると既存行をスキップして報告します。ソースには決して書き込みません。

<a id="option-b-curl-the-core-steps"></a>

### オプション B — 主要ステップを curl する

すべてのリクエストを見たいときに使います。パスとボディはインポーターが呼ぶものです。

**1. 初期管理者としてログイン**

```bash
BASE=http://127.0.0.1:2017
TOKEN=$(curl -sS -X POST "$BASE/api/v1/auth/login" \
  -H 'content-type: application/json' \
  -d '{"username":"gwadm","password":"..."}' | jq -r .access_token)
```

**2. プロバイダーを作成**

```bash
PI=$(curl -sS -X POST "$BASE/api/v1/admin/provider-instances" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{
    "id": "newapi-ch1",
    "display_name": "newapi-ch1",
    "driver_name": "custom",
    "protocols": ["openai-completions"],
    "base_url": "https://upstream.example/v1",
    "is_public": true
  }' | jq -r .provider_instance.id)
```

**3. 上流認証情報を追加**

```bash
curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/credentials" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"label":"newapi-key-1","api_key":"sk-upstream-…","auth_method":"api_key","visibility":"public"}'
```

この呼び出しは既定で `GET {base_url}/models` に対して検証します。上流が `/models` を実装していない場合は、数値のチャネル ID を使うレガシーの一括パスを使います。

```bash
CH=$(curl -sS "$BASE/api/v1/admin/channels?page=1&page_size=100" \
  -H "Authorization: Bearer $TOKEN" | jq -r '.channels[] | select(.slug=="newapi-ch1") | .id')

curl -sS -X POST "$BASE/api/v1/admin/channels/$CH/credentials/batch" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"credentials":[{"label":"k1","api_key":"sk-upstream-…"}]}'
```

**4. 上流モデルをインポート**

```bash
# Pull the upstream catalog (requires GET /models)
curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/catalog" \
  -H "Authorization: Bearer $TOKEN"

# Or add one model and capture its mdl_ id
MDL=$(curl -sS -X POST "$BASE/api/v1/admin/provider-instances/$PI/models" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"vendor_model_id":"gpt-4o-mini"}' | jq -r .instance_model.id)
```

**5. プラットフォームモデルとルートを作成**

```bash
VM=$(curl -sS -X POST "$BASE/api/v1/admin/virtual-models" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{
    "name":"gpt-4o-mini",
    "input_price":0.15,
    "output_price":0.60,
    "cache_price":0.075,
    "model_tier":"normal",
    "pricing_mode":"per_token",
    "is_active":true
  }' | jq -r .virtual_model.id)

curl -sS -X POST "$BASE/api/v1/admin/virtual-models/$VM/routes" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d "{\"physical_model_uid\":\"$MDL\",\"priority\":0,\"weight\":100}"
```

**6. ユーザー、ウォレット、キーを作成**

```bash
curl -sS -X POST "$BASE/api/v1/admin/users" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"username":"alice","password":"Temp#Passw0rd","email":"alice@example.com","email_verified":true}'

UID=$(curl -sS "$BASE/api/v1/admin/users/by-username/alice" \
  -H "Authorization: Bearer $TOKEN" | jq -r .user.id)

curl -sS -X POST "$BASE/api/v1/admin/users/$UID/wallet/adjust" \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"amount":25.0,"memo":"newapi quota"}'

# Each user logs in and creates their own key; there is no admin endpoint for this.
UTOKEN=$(curl -sS -X POST "$BASE/api/v1/auth/login" \
  -H 'content-type: application/json' \
  -d '{"username":"alice","password":"Temp#Passw0rd"}' | jq -r .access_token)

curl -sS -X POST "$BASE/api/v1/keys" \
  -H "Authorization: Bearer $UTOKEN" -H 'content-type: application/json' \
  -d '{"name":"newapi-token-1"}'
```

## 検証

次のチェックを順番に実行します。すべて合格する前にトラフィックを切り替えないでください。

```bash
# 1. Readiness and a non-zero provider count
curl -fsS "$BASE/ready"

# 2. The platform model is visible
curl -fsS "$BASE/v1/models" -H "Authorization: Bearer sk-…"

# 3. A canary call
curl -fsS "$BASE/v1/chat/completions" \
  -H "Authorization: Bearer sk-…" -H 'content-type: application/json' \
  -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"ping"}]}'

# 4. The call appears in usage and the wallet decreased
curl -fsS "$BASE/api/v1/usage/logs?page=1&page_size=5" -H "Authorization: Bearer $UTOKEN"
curl -fsS "$BASE/api/v1/wallet" -H "Authorization: Bearer $UTOKEN"

# 5. Cross-protocol canaries (if those ingress dialects are exposed)
curl -fsS "$BASE/v1/messages" -H "x-api-key: sk-…" -H 'content-type: application/json' \
  -d '{"model":"gpt-4o-mini","max_tokens":32,"messages":[{"role":"user","content":"ping"}]}'

curl -fsS "$BASE/v1beta/models/gpt-4o-mini:generateContent" -H "x-goog-api-key: sk-…" \
  -H 'content-type: application/json' \
  -d '{"contents":[{"role":"user","parts":[{"text":"ping"}]}]}'
```

このサイトのローカル検証では、稼働中のゲートウェイと決定論的な OpenAI 互換上流に対して手順 1〜4 を実行し、課金行とウォレットの差分をアサートします。証拠はリポジトリの非公開検証ログに記録されています。上記のコマンドは公開版の同等物です。

## 切り替えとロールバック

1. ソースを稼働させ、読み取り専用のままにします。
2. DNS またはクライアントのベース URL を Hermes に変更します。
3. 定義したローテーション期間中に新しい `sk-` キーを配布します。古い NewAPI キーは切り替え時に機能しなくなります。互換シムはありません。
4. 1 請求サイクルの間、エラー率、認証情報の健全性、ウォレットの整合性を監視します。
5. 観測期間の後、ソースを退役させます。監査用にそのデータベースのオフラインコピーを保持します。

ロールバックは、ベース URL とキーをソースに戻す切り替えです。Hermes は独自の台帳とログを書くため、Hermes のデータを逆移行する必要はありません。古いインスタンスは履歴を持ち続けています。

<a id="skill"></a>

## スキル
移行スキルをコーディングエージェントにコピーすると、同じガードレールでインベントリ、ドライラン、インポート、検証を実行できます。

<SkillPrompt />

ダウンロード: <a href="/skills/migrate-to-hermes-router.md"><code>/skills/migrate-to-hermes-router.md</code></a>

## 既知の制限

- API キーとパスワードのインポートはありません。
- ユーザー別/グループ別の価格、サブスクリプション、キーごとのクォータ、モデル許可リスト、IP 許可リスト、有効期限はありません。
- API 経由の `cache_write_price` はありません。
- 2 人目の管理者にはデータベース更新が必要です。
- 1000 USD 以上の単一ウォレット調整には 2 人目の財務管理者が必要です。
- 古いログ、決済記録、引換コードはインポートされません。

## 次に読む

- [Sub2API から](./sub2api.md) — チャネルの代わりにサブスクリプションアカウント。
- [課金とウォレット](../concepts/billing.md) — リクエスト最終決済とウォレット明細。
