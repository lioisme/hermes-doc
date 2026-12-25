---
title: クライアントの接続
description: OpenAI SDK、Claude Code、Gemini SDK、Cursor、Cline 向けのベース URL と認証ヘッダー。モデル ID にはプラットフォームモデル名を使います。
---

# クライアントの接続

Hermes Router は 4 つの入口方言を公開します。お使いのクライアントがすでに話すものを使ってください。Hermes 専用 SDK は不要です。

すべてのリクエストのモデル ID は、コンソールで作成した**プラットフォームモデル名**であり、上流モデルの ID ではありません。

推論の送信先は静的コンソールではなく**ゲートウェイ**です。OpenAI は `/v1`、Gemini は `/v1beta` を使います。アカウント・管理用の `/api/v1`（例：JWT で `GET /api/v1/wallet`）を推論パスの前に付けないでください。

## OpenAI SDK

### Python

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:2017/v1",
    api_key="sk-…",
)

response = client.chat.completions.create(
    model="my-model",
    messages=[{"role": "user", "content": "Hello"}],
)
print(response.choices[0].message.content)
```

### Node.js

```js
import OpenAI from 'openai'

const client = new OpenAI({
  baseURL: 'http://127.0.0.1:2017/v1',
  apiKey: 'sk-…',
})

const response = await client.chat.completions.create({
  model: 'my-model',
  messages: [{ role: 'user', content: 'Hello' }],
})
console.log(response.choices[0].message.content)
```

### curl

```bash
curl http://127.0.0.1:2017/v1/chat/completions \
  -H "Authorization: Bearer sk-…" \
  -H "Content-Type: application/json" \
  -d '{"model":"my-model","messages":[{"role":"user","content":"Hello"}]}'
```

## Claude Code

Claude Code は Anthropic Messages を話します。ゲートウェイのルートを指定します。`/v1/messages` では**ありません**。

```bash
export ANTHROPIC_BASE_URL="http://127.0.0.1:2017"
export ANTHROPIC_AUTH_TOKEN="sk-…"
export ANTHROPIC_MODEL="my-model"
claude
```

SDK が `/v1/messages` を自分で付加します。Hermes は `Authorization: Bearer`、`x-api-key`、`x-goog-api-key` のいずれでもキーを受け付けます。3 つとも同じ認証チェーンに到達します。

デプロイが上流で OpenAI プロトコルだけを宣言している場合は、`protocol_conversion_enabled` をオン（既定）のままにします。Hermes は Anthropic リクエストを上流の方言に変換します。対象が運べない機能は黙って捨てられるのではなく、明示的に拒否されます。

## Gemini SDK

SDK にはゲートウェイのオリジンを指定します。`/v1beta` パスではありません。

```bash
export GOOGLE_GEMINI_BASE_URL="http://127.0.0.1:2017"
export GEMINI_API_KEY="sk-…"
```

ストリーミングはネイティブパスを使い、`alt=sse` が必要です。

```bash
curl "http://127.0.0.1:2017/v1beta/models/my-model:streamGenerateContent?alt=sse" \
  -H "x-goog-api-key: sk-…" \
  -H "Content-Type: application/json" \
  -d '{"contents":[{"role":"user","parts":[{"text":"Hello"}]}]}'
```

`alt=sse` がない場合、非ストリーミングのレスポンスは JSON 配列です。`countTokens` エンドポイントは `:countTokens` で、上流が対応していればネイティブに数え、非対応時は推定にフォールバックします。課金されません。

## Cursor、Cline、その他の OpenAI 互換クライアント

OpenAI 互換プロバイダーの設定を使います。

| フィールド | 値 |
|---|---|
| ベース URL | `http://127.0.0.1:2017/v1` |
| API キー | `sk-…` |
| モデル | プラットフォームモデル名 |

クライアントが「OpenAI API base」を求めて `/chat/completions` を付加するなら、上の URL が正しいです。自分で `/v1/chat/completions` を付加するなら、`http://127.0.0.1:2017` を使ってください。

## モデルの検出

```bash
curl http://127.0.0.1:2017/v1/models
```

開発版の公開 `/models` ページではカードと表を手動で切り替えられます。API の結果は変わりません。

`/v1/models` は**ルーティング可能なレッグを 1 つ以上持つアクティブなプラットフォームモデル**のみを返します。`models_public` の設定によってはキーが必要です。

## よくある間違い

| 間違い | 修正 |
|---|---|
| 上流モデル ID を使う | プラットフォームモデル名を使う。 |
| Anthropic または Gemini でベース URL が `/v1` で終わる | ゲートウェイのオリジンを使う。クライアントがプロトコルパスを付加します。 |
| 管理 API に `sk-…` を送る | API キーは `/v1/*`、`/v1beta/*` と使用量/カタログのルートで機能します。管理面は JWT セッションを使います。 |
| キーごとのモデル許可リストを期待する | Hermes のキーはモデルや IP の許可リストを持ちません。それらは実装されていません。 |
| サブスクリプションプランを期待する | サブスクリプションのドメインはありません。ウォレットと引換コードを使ってください。 |

## 次に読む

- [クイックスタート](./quickstart.md) — 先にプロバイダー、モデル、キーを作成します。
- [課金とウォレット](../concepts/billing.md) — リクエストの費用と、いつ決済されるか。
