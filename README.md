# html-memo

自分で書いた HTML を Cloudflare R2 に置き、薄い Worker で配信するプライベートな置き場です。

管理画面とアップロード UI は Worker の静的アセットとして同梱しています。閲覧・操作は本番では Cloudflare Access で守ります。

- [実現可能性メモ](docs/feasibility.md)

## 今必要なもの（環境変数・シークレット）

**Worker 自身が読むシークレットは、現時点ではありません。** ログインもアプリ内では実装せず、Cloudflare Access に任せます。`.dev.vars` に書く値も今は不要です。

デプロイとバケット作成のために、作業マシン（または CI）へ次を渡してください。リポジトリには入れないでください。

| 名前 | 種類 | 用途 |
|------|------|------|
| `CLOUDFLARE_ACCOUNT_ID` | 環境変数 | アカウントの識別。ダッシュボード右サイドバーまたは Workers 概要にあります |
| `CLOUDFLARE_API_TOKEN` | シークレット | `wrangler` の認証。下の権限で発行します |

API トークンの権限（Account スコープ）:

- Workers Scripts: **Edit**
- Workers R2 Storage: **Edit**
- Account Settings: **Read**（`wrangler` がアカウントを解決するため）

任意:

| 名前 | 種類 | 用途 |
|------|------|------|
| `CLOUDFLARE_API_TOKEN` を使う代わりの `npx wrangler login` | OAuth | 手元の対話ログイン。自動化にはトークンの方が向きます |

ダッシュボード側で用意するもの（環境変数ではない）:

1. **R2 バケット** `html-memo`（未作成なら `pnpm wrangler r2 bucket create html-memo`）
2. **Zero Trust Access** の Self-hosted アプリ（Worker の hostname）
3. Access ポリシー: 自分のメールを Allow。IdP は One-time PIN で足りる
4. 独自ドメインを使う場合は、その Zone が同じ Cloudflare アカウントにあること

Access の JWT 検証用シークレット（`CF_ACCESS_AUD` など）は、まだ Worker に入れていません。エッジの Access で閲覧を止め、アプリは全入口が Access 配下にある前提です。

## 画面

- `/` 一覧（管理画面）
- `/upload` アップロード
- `/v/<path>` 保存した HTML の配信

## 開発

```bash
pnpm install
pnpm test
pnpm dev
```

`pnpm dev` はローカルの模擬 R2 を使います。Access は掛かりません。

## デプロイ

```bash
export CLOUDFLARE_ACCOUNT_ID=...
export CLOUDFLARE_API_TOKEN=...
pnpm wrangler r2 bucket create html-memo   # 初回のみ
pnpm deploy
```

本番 URL は https://memo.r31bn1z.com です。`*.workers.dev` は入口を増やさないため無効にしています。Access は Worker 単位なので、このサブドメインも同じログインです。
