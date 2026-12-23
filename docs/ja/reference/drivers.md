---
title: 同梱ドライバー
description: 5 つのファーストパーティ crate と 17 の公開ベンダードライバー（計 22 crate、24 登録名）のプロトコル、既定 Base URL、機能。
---

# 同梱ドライバー

Hermes Router は **22 のドライバー crate** を同梱し、**24 のドライバー名**を登録します：このリポジトリの 5 つのファーストパーティ crate と、兄弟 `hermes-driver` リポジトリから固定された 17 の公開ベンダー crate です。`agnes` と `opencode` はそれぞれ 2 つのファサードを持ち、基底名は登録されません。

- `agnes` → `agnes-intl`、`agnes-cn`
- `opencode` → `opencode-zen`、`opencode-go`

ドライバーはベンダー事実とプロトコルだけを宣言し、wire 実装は `hermes-core` にあります。

<DriverTable />

## 補足

- 公開ドライバーはベンダーに応じて API キー、Cookie、OAuth/アカウントパスワード材料、匿名アクセスを使います。認証情報の種類は各ドライバーが宣言します。
- `anthropic` と `gemini` は組み込みエンドポイントを持つファーストパーティドライバーです。その他の互換エンドポイントには `custom` を使います。
- `zai` と `cloudflare` はライブカタログを持ちません（`list_models=false`）。上流モデルは手動で追加します。
- 上流残高照会を実装しているのは `deepseek` と `openrouter` だけです。他は `balance_unsupported` を返します。
- `ollama` はセルフホストで組み込み Base URL がありません。自分で Base URL を入力します（キーは空でも可）。
- `custom` は既定の Base URL を持たず、4 つのプロトコル脚すべてに対応します。
- Base URL はプロトコル単位です。OpenAI 互換 Base は通常 `/v1` で終わり、Anthropic と Gemini はインスタンスルートに独自のバージョンパスを追加します。複数エンドポイントがある場合は OpenAI を先頭にします。
- MiniMax 中国 (`api.minimax.cn`)、Moonshot 中国 (`api.moonshot.cn`)、Z.AI BigModel (`open.bigmodel.cn`) は登録済みですが既定では無効です。必要なものを有効にしてください。
- プロバイダーの egress プロキシ（`http`、`https`、`socks5`、`vless`）は `egress_proxy_allowed` を宣言したドライバーでのみ使えます。プロキシは暗号化保存され、マスクされたヒントのみ返します。

## プロトコル名

| 名前 | Wire |
|---|---|
| `openai-completions` | OpenAI Chat Completions |
| `openai-responses` | OpenAI Responses |
| `anthropic-messages` | Anthropic Messages |
| `gemini` | Google Gemini `generateContent` |

入口プロトコルがプロバイダーの有効プロトコル集合に含まれる場合、リクエストはネイティブに中継されます。含まれない場合は変換が有効なら最初の有効プロトコルへ変換します。表現できないリクエストは明示的に拒否されます。

## ドライバーの追加

新しいファーストパーティドライバーには `rust/drivers/vendors/<name>` の crate、`DriverManifest` と登録、5 言語の `i18n.json`、workspace と bundle の配線、境界規則、契約テスト、ドライバー集合ゲートの更新が必要です。公開ベンダードライバーは兄弟 `hermes-driver` リポジトリの `drivers/<name>/` にあり、`.github/hermes-driver-revision` で固定されます。契約は [`docs/DRIVERS.md`](https://github.com/lioisme/hermes-router/blob/main/docs/DRIVERS.md)、プロトコル規則は [`docs/PROTOCOLS.md`](https://github.com/lioisme/hermes-router/blob/main/docs/PROTOCOLS.md) にあります。

同梱ドライバーがない場合は `custom` を使います。互換 Base URL とプロトコル脚を指定すれば、新しい crate は不要です。

## 次へ

- [API サーフェス](./api.md) — エンドポイントと認証情報の作成。
- [NewAPI から移行](../migrate/newapi.md) — 旧チャネル種別の対応。
