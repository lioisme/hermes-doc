---
title: API サーフェス
description: 入口エンドポイント、認証ヘッダー、エラーエンベロープ、プロビジョニングと移行に使う主要な管理エンドポイント。
---

# API サーフェス

ゲートウェイは既定で `0.0.0.0:2017` にバインドします。ローカルクライアントは `http://127.0.0.1:2017` を使います。推論は `/v1` と `/v1beta`、アカウントと管理操作は `/api/v1` を使います。

## 推論入口

| メソッドとパス | 方言 | 認証 |
|---|---|---|
| `POST /v1/chat/completions` | OpenAI Chat Completions | JWT または `sk-` キー |
| `POST /v1/responses` | OpenAI Responses | JWT またはキー |
| `POST /v1/messages` | Anthropic Messages | JWT またはキー |
| `POST /v1/messages/count_tokens` | Anthropic トークン数（課金なし） | JWT またはキー |
| `POST /v1beta/models/{model}:generateContent` | Gemini | JWT またはキー |
| `POST /v1beta/models/{model}:streamGenerateContent?alt=sse` | Gemini SSE | JWT またはキー |
| `POST /v1beta/models/{model}:countTokens` | Gemini トークン数（課金なし） | JWT またはキー |

メディアとタスクのエンドポイント: `/v1/images/generations`、`/v1/images/edits`、`/v1/embeddings`、`/v1/audio/speech`、`/v1/audio/transcriptions`、`/v1/audio/translations`、`/v1/rerank`、`/v1/videos`、`/v1/videos/{id}`、`/v1/videos/{id}/content`。

モデルと残高のビュー:

| メソッドとパス | 目的 |
|---|---|
| `GET /v1/models` | ルーティング可能なレッグを 1 つ以上持つアクティブなプラットフォームモデル |
| `GET /v1/balance` | Anthropic 形式の残高ビュー |
| `GET /v1/dashboard/billing/subscription` | OpenAI 形式のサブスクリプション/上限ビュー |
| `GET /v1/dashboard/billing/credit_grants` | OpenAI 形式の付与ビュー |

`/v1/models` は**プラットフォームモデル名**を返し、上流 ID ではありません。既定では公開（`models_public`）で、スイッチがオフのときはキーが必要です。

## 認証ヘッダー

| ヘッダー | 受け付ける値 |
|---|---|
| `Authorization: Bearer …` | JWT アクセストークンまたは `sk-` キー |
| `x-api-key: …` | JWT または `sk-` キー |
| `x-goog-api-key: …` | JWT または `sk-` キー |
| `?key=…` | Gemini 互換だが、値がアクセスログに現れうる。ヘッダーを推奨 |

`sk-` キーは `/v1/*`、`/v1beta/*` と GatewayAuth を使う使用量/カタログルートで受け付けられます。アカウントと管理パスには JWT が必要です。すべての応答に `x-request-id` が付き、使用量と意思決定ビューを関連付けられます。

## エラーエンベロープ

OpenAI 形式:

```json
{
  "error": {
    "message": "The model is not available.",
    "type": "invalid_request_error",
    "param": "model",
    "code": "model_not_found"
  }
}
```

Anthropic 形式:

```json
{
  "type": "error",
  "error": {
    "type": "invalid_request_error",
    "message": "The model is not available.",
    "code": "model_not_found"
  }
}
```

Gemini のストリーミング/非ストリーミングエラーはどちらも Google RPC エンベロープを使います。クライアントは HTTP ステータスで分岐でき、安定したゲートウェイコードは `details[0].reason` にあります。

一般的で安定したコード:

| HTTP | コード | 意味 |
|---|---|---|
| 400 | `invalid_payload` | 上流が構造的に有効なリクエストボディを拒否した。解析できない JSON には `code` がない。 |
| 400 | `unsupported_parameter` | 選択した上流が要求パラメーターを運べない。 |
| 401 | `invalid_api_key` | キーがない、または不明。 |
| 401 | `api_key_disabled` | キーは存在するが無効化されている。 |
| 402 | `insufficient_balance` | ウォレット残高がリクエストの必要額を下回っている。 |
| 404 | `model_not_found` | その名前のプラットフォームモデルがない。無効なモデルは `503 model_withdrawn`、ルートがないモデルは 503 コードを返す。 |
| 404 | `protocol_disabled` | 入口プロトコルが無効。 |
| 422 | `modality_unsupported` | 対象の方言が要求されたモダリティを表現できない。 |
| 429 | `rate_limit_exceeded` | 保護上限に達した。 |
| 429 | `provider_capacity_exhausted` / `provider_credential_cooling` | 容量枯渇またはクレデンシャルが冷却中。`Retry-After` 付き。 |
| 502 | `upstream_transport` | 上流接続、レスポンス、またはドライバーのリクエスト構築が失敗した。 |
| 503 | `no_available_upstream` | リクエストを処理できるルートまたは認証情報がない。 |
| 503 | `credential_unavailable` | プロバイダーに利用可能な認証情報がない（例：全行が無効）。 |
| 503 | `upstream_quota_exhausted` | 上流がクォータ理由でアカウントを拒否した。 |
| 503 | `model_withdrawn` | プラットフォームモデルがアクティブでない。 |
| 503 | `db_busy` / `db_unavailable` | データベースの書込み競合または利用不可。 |

上流のステータスコードとエラーボディはそのまま通過しません。クライアントは、入口方言でゲートウェイが構築したエンベロープを見ます。

## 主要な管理エンドポイント

| メソッドとパス | 目的 |
|---|---|
| `POST /api/v1/admin/provider-instances` | プロバイダーを作成（ドライバー、ベース URL、エンドポイント、プロトコル）。 |
| `POST /api/v1/admin/provider-instances/{id}/credentials` | 認証情報を追加。上流に対して検証。 |
| `POST /api/v1/admin/provider-instances/{id}/models` | 上流モデルを 1 つ追加（`vendor_model_id`）。 |
| `POST /api/v1/admin/provider-instances/{id}/catalog` | 上流の `/models` 一覧を取得して upsert。 |
| `POST /api/v1/admin/provider-instances/{id}/catalog/bind` | 選択した上流モデル ID をインポート。 |
| `POST /api/v1/admin/physical-models/batch` | 上流モデルを一括作成（レガシーなチャネル ID 経路）。 |
| `POST /api/v1/admin/virtual-models` | 価格と乗数付きでプラットフォームモデルを作成。 |
| `POST /api/v1/admin/virtual-models/{id}/routes` | プラットフォームモデルを上流モデルにリンク。 |
| `POST /api/v1/admin/users` | ユーザーを作成。 |
| `POST /api/v1/admin/users/{id}/wallet/adjust` | USD でウォレットを調整。1000 以上は 2 人目の財務管理者が必要。 |
| `POST /api/v1/admin/mint-requests/{id}/approve` | 2 人目の財務管理者が大きなウォレット調整を承認。 |
| `POST /api/v1/admin/marketing/codes` | ギフトコードバッチを作成。 |
| `POST /api/v1/keys` | ユーザーの API キーを作成（ユーザー自身の JWT のみ）。接頭辞は既定 `sk`（`api_key_prefix`）。 |
| `POST /api/v1/admin/backup` | 整合性のある SQLite スナップショットをダウンロード。 |
| `GET /health`, `GET /ready`, `GET /metrics` | 運用サーフェス。 |

`/health` は生存確認用です。準備完了と判定するには `GET /ready` の成功と JSON の `ready: true` の両方が必要です。使用量の書き込み処理が停止すると HTTP 200 でも `ready: false` になり得ます。

## 一覧の通知（開発版、0.0.4 には未収録）

- `GET /api/v1/events/{topic}`
- `GET /api/v1/admin/events/{topic}`
- `topic`: `calls`, `wallet`, `credentials`

本人の一覧には `Authorization: Bearer <JWT>`、管理用には管理者 JWT が必要です。管理用 `credentials` のみ `instance_uid` で絞り込めます。SSE の `ready` と `change` は最小限の通知です。該当する一覧だけを再取得し、詳細は更新しません。レコード本体や推論トークンは流れません。

退役した `POST /api/v1/admin/channels` パスは `405` を返します。新しい作業には `provider-instances` を使ってください。レガシーの `channels` エンドポイントは、チャネル ID の一括操作と健全性スナップショットのために残っています。

リポジトリは [`docs/API.md`](https://github.com/lioisme/hermes-router/blob/main/docs/API.md) も同梱しています。同梱ドキュメントとルートアセンブリが食い違う場合はコードが優先です。このページは統合に重要な端点だけを載せています。

## 次に読む

- [同梱ドライバー](./drivers.md) — 5 つのファーストパーティと 17 の公開ベンダードライバー crate。
- [NewAPI からの移行](../migrate/newapi.md) — これらのエンドポイントを実際の順序で。
