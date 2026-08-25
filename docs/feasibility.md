# html-memo 実現可能性メモ

このリポジトリは現状ほぼ空（README のみ）である。本メモは、自分で書いた HTML を Cloudflare 上に置いてプライベート配信する案の実現可能性を整理したものである。実装はまだ行っていない。

## 結論

**実現可能である。** 想定している「HTML を放り込む → ストレージに保存 → 薄い配信層で返す」構成は、Cloudflare の公式機能の組み合わせで足りる。自前のオリジンサーバーやコンテナは不要。

個人・少人数のプライベート利用なら、認証も Cloudflare Zero Trust（Access）に任せるのが妥当である。ログイン画面や IdP 連携を Worker 内で自作する必要はない。

推奨する第一構成は次のとおり。

```
ブラウザ
  → Cloudflare Access（メール allowlist + OTP など）
    → 薄い Worker（パス解決・MIME・将来の upload API）
      → 非公開 R2 バケット（HTML 本体）
```

アップロードは最初、CLI / Dashboard で十分である。

```
ローカルの HTML
  → wrangler r2 object put  または  Dashboard の Upload
    → R2
```

## なぜこの構成か

ユーザー案（R2 + 薄いサーバー + Zero Trust）は、Cloudflare の製品境界とよく一致する。

| 役割 | 担当 | 理由 |
|------|------|------|
| オブジェクト保存 | **R2（非公開）** | HTML を key 単位で置ける。egress 課金なし。デフォルト非公開 |
| HTTP 配信 | **Workers** | `BUCKET.get(path)` で返す薄いゲートウェイ。`index.html` 解決もここで書く |
| 閲覧認証 | **Access** | エッジでログイン必須。Worker にセッション実装は不要 |
| 投入 | **wrangler / S3 API / Dashboard** | 最初はアプリを書かなくてよい |

Pages や Workers Static Assets でも HTML は出せるが、どちらも「デプロイ単位でサイト全体を公開する」モデルである。単発の HTML をオブジェクトとして追加・差し替える用途には合わない。

## 候補アーキテクチャの比較

| 方式 | 「HTML を放り込む」 | 認証 | ディレクトリ / index.html | 向く用途 |
|------|---------------------|------|---------------------------|----------|
| **非公開 R2 + Worker + Access** | ◎ put 直後に反映 | ◎ Access を hostname に付ける | ◎ Worker で実装 | **本用途の本命** |
| R2 カスタムドメイン + Access（Worker なし） | ◎ 同上 | ◎ 公式チュートリアルあり | △ Transform Rules が必要 | ファイルを URL 直指定するだけなら最小 |
| 公開 R2（`r2.dev`） | ○ | ✗ Access 不可 | △ | 検証専用。本番では無効化 |
| Pages Direct Upload | △ デプロイ 1 回が必要 | ○ ただし hostname が複数あり取りこぼしやすい | ○ Pages 標準 | サイト丸ごと公開 |
| Workers Static Assets | △ `wrangler deploy` が必要 | ◎ Worker Access | ○ `html_handling` | コードと一体の静的サイト |

### R2 カスタムドメイン直配信について

Worker なしでも、R2 にカスタムドメインを付け、その hostname を Access で守る公式手順がある。

- [Protect an R2 Bucket with Cloudflare Access](https://developers.cloudflare.com/r2/tutorials/cloudflare-access/)
- [Public buckets](https://developers.cloudflare.com/r2/buckets/public-buckets/)

ただし次の制約がある。

- カスタムドメイン接続は **バケットを公開にする操作** である。Access アプリを先に作らないと、接続直後に誰でも読める瞬間が生まれる。
- R2 自体は Web サーバーではない。`/` → `index.html` の自動解決はない。
- `r2.dev` を残すと Access を迂回できる。本番では無効化する。

「一覧ページや upload API は後で欲しくなりそう」なら、最初から非公開 R2 + Worker の方が取りこぼしが少ない。最小実験だけなら R2 + Access 直結でも成立する。

## 配信 Worker に必要なもの

公式の R2 Workers API で足りる。概要は次のとおり。

```js
const key = pathname.slice(1) || "index.html";
const object = await env.BUCKET.get(key);
if (!object) return new Response("Not Found", { status: 404 });
const headers = new Headers();
object.writeHttpMetadata(headers);
return new Response(object.body, { headers });
```

実装時に足すとよい薄いロジック:

- 末尾 `/` を `index.html` に解決する
- `..` などのパストラバーサルを拒否する
- put 時に `Content-Type: text/html; charset=utf-8` を明示する（拡張子推測に頼らない）
- SPA 用の「全部 index.html」フォールバックは入れない（存在しないメモがトップに化けないようにする）

参考:

- [Use R2 from Workers](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/)
- [Workers API reference](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
- [Securely access and upload assets with R2](https://developers.cloudflare.com/workers/tutorials/upload-assets-with-r2/)

## 認証（Zero Trust / Access）

### できること

ブラウザからの **閲覧 HTTP** は Access で十分守れる。Worker / Pages / R2 カスタムドメインのいずれも、Cloudflare を通る hostname に Self-hosted Application を付けられる。Workers は 2025 年 10 月以降、`workers.dev` / Preview URL へのワンクリック保護もある。

個人利用の現実的なポリシー:

- Action: Allow
- Include: 自分のメールアドレス（必要なら数件）
- IdP: One-time PIN（設定が最少）または Google / GitHub
- セッション: 24h 程度で足りる

Free プランはおおよそ **50 user seat** まで。個人メモ用途では余裕がある。seat は Access ログイン等の認証イベントで消費される。上限到達後は追加ユーザーがブロックされる（自動課金にはならない、という公式コミュニティ回答がある）。

参考:

- [Cloudflare Access for Workers](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)
- [Self-hosted applications](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)
- [One-time PIN](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/)

### 守れない経路（設計上の前提）

Access は「その hostname へのブラウザアクセス」を守る。次は別系統である。

| 経路 | 守り方 |
|------|--------|
| `wrangler` / Cloudflare API によるデプロイ | アカウントの API トークン管理 |
| R2 S3 API（`*.r2.cloudflarestorage.com`） | R2 API トークンの最小権限とローテーション |
| `r2.dev` 公開 URL | 無効化する |
| Access 未設定の別 hostname（`*.pages.dev` など） | 入口を列挙して全部に Access を付ける |
| presigned URL | 個人用途では発行しない |

したがって「完全な秘密保持」ではなく、「URL を知られてもログイン必須」が正しい期待値である。個人の HTML メモとしては十分な水準と判断する。

### Worker 内 JWT 検証は必要か

静的 HTML を返すだけなら、エッジ Access だけで閲覧保護は成立する。公式は defense in depth として `Cf-Access-Jwt-Assertion` の検証、または Workers の `ctx.access` を推奨している。同一 Worker に `workers.dev` とカスタムドメインなど複数入口がある場合は特に有効。

upload API を同じ Worker に載せる場合は、Access 通過後でも「誰が書けて誰は読めるだけか」を Worker 側で分ける必要がある。最初の投入を CLI に限定すれば、この分岐は後回しにできる。

Service Token や mTLS は、CI から Access 保護 URL を叩くのでなければ個人用途では不要。

## アップロードの段階

実装を急がなくてよい。段階を分けるのがよい。

1. **手動投入（推奨スタート）**  
   Dashboard の Upload、または  
   `wrangler r2 object put <bucket>/<key> --file=memo.html --content-type=text/html`
2. **S3 互換同期**  
   `aws s3 cp` / `rclone`。ローカルフォルダを R2 にミラーしたい場合。
3. **Worker の PUT**  
   公式チュートリアルどおり Bearer または Access 必須の upload エンドポイント。ブラウザから放り込みたいときに追加する。
4. **簡易 UI**  
   一覧・削除・新規作成。必要になってからでよい。R2 `list()` で prefix 一覧は取れる。

Worker 経由 PUT のリクエストボディ上限はアカウント Free でも 100 MB。通常の HTML メモなら問題にならない。`wrangler r2 object put` はファイルあたり 315 MB まで。

## コストと制限（個人利用の目安）

無料枠で足りる可能性が高い。ボトルネックになり得るのはストレージ量より **Workers の日次リクエスト数** である。

| 項目 | Free の目安 | 本用途での意味 |
|------|-------------|----------------|
| R2 ストレージ | 10 GB-month/月 | HTML メモなら十分 |
| R2 Class B（GET） | 1,000 万/月 | 閲覧 |
| R2 Class A（PUT/LIST） | 100 万/月 | 投入・一覧 |
| R2 egress | 無料 | 配信コストを気にしなくてよい |
| Workers リクエスト | 100,000/日 | **view 1 回 ≒ Worker 1 + R2 GET 1** |
| Workers CPU | 10 ms/invocation（Free） | パス解決と get だけなら足りる |
| Access seats | 50 users | 個人・家族なら十分 |
| Access ログ保持 | 短い（Free は 24h という二次情報あり） | 監査用途には向かない |

Pages の純静的配信はリクエスト無制限だが、本用途の「オブジェクト投入」モデルとは噛み合わない。Workers 100,000/日を超える見込みがなければ、R2 + Worker を選んで問題ない。

## 前提条件と落とし穴

実装前に必要なもの:

- Cloudflare アカウント（Workers / R2 / Zero Trust が使えること）
- できれば Cloudflare に乗っている独自ドメイン（カスタム URL と R2+Access 直結に必要。暫定は `workers.dev` + Worker Access でも可）
- 閲覧者のメールアドレス（OTP または Google/GitHub）

注意点:

1. **入口の取りこぼし**が最大のリスク。Access を付けた URL 以外（`r2.dev`、未保護の `workers.dev`、Pages の preview）が残ると無認証になる。
2. R2 カスタムドメインは接続時点で公開になる。Access を先に作る。
3. HTML はブラウザで script が動く。upload 経路を公開すると、自分が閲覧したときに XSS 相当が起きる。投入は認証付きに限定する。自分だけが置く前提なら、保存 HTML をそのまま返す設計でよい。
4. キャッシュは HTML を長くキャッシュしすぎない。差し替えがすぐ見えない。
5. 相対パスの画像・CSS は、R2 上の key 配置と URL パスを一致させる必要がある。
6. ディレクトリ listing は R2 にない。一覧 UI が欲しくなったら Worker で `list()` する。

## このリポジトリでやる場合の最小スコープ

コードはまだ無い。実装するなら、最初は次で足りる。

- `wrangler.jsonc`（Worker 名、R2 binding）
- GET だけする Worker（数十行）
- カスタムドメインまたは `workers.dev`
- Access の Allow ポリシー（自分のメール）
- 投入手順（README に `wrangler r2 object put` を書く）

後回しでよいもの:

- ブラウザ upload UI
- メモ一覧・検索
- JWT の手実装（`ctx.access` で足りるか確認してから）
- Pages プロジェクト
- Durable Objects / D1 / KV（HTML 本体の保存先としては R2 で十分）

## 総合判断

| 問い | 答え |
|------|------|
| Cloudflare だけで成立するか | する |
| R2 + 薄いサーバーという直感は正しいか | 正しい。そのサーバーは Worker が相当する |
| Pages を主にするべきか | この用途では主にしない |
| Zero Trust 認証は付けられるか | 付けられる。閲覧は Access、書き込みは API トークンという分担になる |
| 個人利用のコストは現実的か | Free 枠で足りる見込み |
| 今すぐ大きなフレームワークが要るか | 不要。薄い Worker で開始できる |

次の実装に進む場合は、非公開 R2 + GET Worker + Access の最小構成から始めるのがよい。
