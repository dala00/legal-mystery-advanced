# Muse スペース版（開発する人向け）

プレイヤーの Muse が読む案内は、リポジトリ直下の [`MUSE-SPACE.md`](../MUSE-SPACE.md) です。ここは、作者・開発者向けのメモです。

| 場所 | 役割 |
|---|---|
| `template/client/` | スペースの画面。`app.js` は `web/app.js` をアクション呼び出しに合わせたもの。`render.js` と `style.css` は `web/` の無改変コピー。`space.css` はスペース用の上書き（スマホ幅など） |
| `template/server/` | スペースのサーバー側。`game.mjs`（ルールとアクション）、`judge.mjs`（裁判官への依頼文と出力の形）、`bundle.mjs`（束の展開）、`adapter.example.mjs`（配線の見本） |
| `bundle/` | データ束（**ネタバレ**。圧縮してあるが、展開すれば全資料と真相が読める）と、そのメタデータ |
| `build-bundle.mjs` | 束を作るスクリプト |
| `dev-server.mjs` | テンプレートを手元のブラウザで確かめるためのサーバー |
| `test/` | テスト。`test/fixture/` はダミーの事件（ネタバレなし） |

## 資料や判定役の設定を変えたとき

```sh
npm run muse:bundle
npm test
```

`bundle/` の 3 ファイルと、`MUSE-SPACE.md` の「照合する値」の表が書き換わります。まとめてコミットしてください。作り直しを忘れると、`npm test` が「束が古い」と知らせます。

テストと `dev-server.mjs` には Node.js 20 以上が要ります（`template/server/bundle.mjs` が Web 標準の `DecompressionStream` と `crypto.subtle` だけを使うため）。Claude Code 版（`npm start`）は、これまでどおり 18 以上で動きます。

`MUSE-SPACE.md` の検証手順には、束から決まる数値（最初に届いている資料の点数、`法-01` の字数など）を書いてあります。資料を変えてこれらがずれた場合も、`npm test` が知らせます。

## web/ の画面を変えたとき

- `web/render.js`、`web/style.css` を変えたら、`template/client/` に同じ名前でコピーし直します（同一でないと `npm test` が落ちます）。
- `web/app.js`、`web/index.html`、`server/server.mjs`、`server/judge.mjs` のルールや文言を変えたら、`template/client/app.js`、`template/server/game.mjs`、`template/server/judge.mjs` にも同じ変更を入れます（こちらは自動では検出しません）。

## 手元で画面を確かめる

```sh
node muse-space/dev-server.mjs          # ダミーの事件で動かす（ネタバレなし）
node muse-space/dev-server.mjs --real   # 本物の束で動かす
```

http://localhost:8788 を開きます。状態はメモリに持つだけで、裁判官は AI を呼ばずにダミーの判決を返します。

## スペースの実行環境に合わせてあること

Muse での再現テストで分かった制約です。`template/server/` を変えるときは守ってください（1 つ目と 2 つ目は `npm test` が確かめます）。

- 動的 import（`import(...)`）と `node:` のモジュールを使わない。スペースのサーバー検証が拒否する。
- 画面用のアクションもチャットから呼べるので、`UI_ACTIONS` の説明文は「画面用。チャットの相棒は呼ばないこと。」で始める。
- アクションには戻り値の形の宣言が要る。戻り値のキーを変えたら、`MUSE-SPACE.md` の第 3.4 節も直す。
- 保存と AI 実行の口は、呼び出しごとの `ctx` に付いている。`createGame` は単例で使う（`adapter.example.mjs` の冒頭）。
- AI 実行のスキーマは zod。配線側で `JUDGE_SCHEMA` と同じ形に書き直して渡す。

## Claude Code 版との違い

- 相棒はチャットの Muse。資料は `desk/docs/` へのコピーではなく、公開アクション `fetchdoc` で渡す。既読は、フックのログではなく `fetchdoc` の成功で記録する。
- 「渡された資料しか読まない」は、フックによる強制ではなく、`MUSE-SPACE.md` の相棒プロトコルによる約束事。
- 裁判官は、原本をファイルで開く代わりに、弁論が証拠番号を挙げた資料の全文（メールのヘッダーを含む）を依頼文に添付されて受け取る。弁論が挙げていない資料は、裁判官からは見えない。
- 字数は、改行を LF にそろえて数える。Windows の作業フォルダで資料の改行が CRLF になっていると、Claude Code 版の画面の字数は、その分だけ多く表示される。
