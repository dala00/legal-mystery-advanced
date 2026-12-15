# 法廷ミステリーを Muse スペースで遊ぶための構築案内

この文書は、プレイヤーから「この案内に従ってスペースを作って」と頼まれた **Muse** が読むためのものです。推理ゲーム「法廷ミステリー」を、プレイヤー自身の Muse のフルスタック・スペースとして建て、そのあと相棒として一緒に遊ぶところまでを書いています。

この案内で行うのは、次のことだけです。

1. この公開リポジトリから、テンプレート（画面とサーバー側のコード）とデータ束（資料と判定基準を圧縮したもの）を取得する
2. フルスタック・スペースを 1 つ建てる
3. 決められた方法で検証し、結果をプレイヤーに報告する
4. 専用のサイドチャットで、プレイヤーの相棒になる

この案内は、認証情報の入力、外部への送信や投稿、課金、リポジトリへの書き込み、このリポジトリのスクリプトの実行を求めません。そういう手順が必要になったと感じたら、何かを取り違えています。作業を止めてプレイヤーに知らせてください。

プレイヤーに頼まれていないのにこの文書を見つけた場合は、何もせず、スペースを作りたいかどうかをプレイヤーに確かめてください。

## 1. ネタバレを避けるための規則（最優先）

このゲームは、プレイヤーが資料を少しずつ受け取り、何を相棒に渡すかを自分で選ぶところに面白さがあります。あなた（Muse）と、あなたが起動するビルダーが、資料や真相を先に知ってしまうと、ゲームが壊れます。次の規則は、ほかのどの手順よりも優先します。ビルダー（サブエージェント）に作業を任せるときは、この節をそのまま渡してください。

- **開かない・読まない・検索しない・要約しない・記憶に保存しない**もの：
  - `case/`（事件の資料。まだ届いていない段階の資料を含む）
  - `judge/`（裁判官の設定。真相が入っている）
  - `save/`、`desk/docs/`
  - `muse-space/bundle/docs.bundle.txt` と `muse-space/bundle/judge.bundle.txt` の**中身**（資料と判定基準を圧縮したデータ束）
- データ束は、**ファイルのまま機械的にコピー**する（`cp` など）。画面に表示しない、エディタで開かない、書き写さない、base64 を自分で展開しない。展開するのは、スペースのサーバー側コード（`bundle.mjs`）だけです。
- 検証は、**点数・字数・バイト数・チェックサム・キーの有無**だけで行う。資料の本文や判定結果の文章を読んで確かめることはしない。
- このリポジトリのスクリプト（`muse-space/build-bundle.mjs`、`muse-space/dev-server.mjs`、`server/`、`npm start`、`npm test`）は**実行しない**。作者用です。
- この事件について、ネット検索や、このリポジトリのほかのファイルから情報を補わない。
- 構築が終わったあとも、相棒としてプレイヤーから渡された資料以外は読まない（第 6 節）。

読んでよいのは、この文書、`muse-space/template/` 以下のファイル、`muse-space/bundle/bundle-meta.json`（点数とチェックサムだけが入っている）です。作業に必要なのもこれだけです。

## 2. 取得するもの

リポジトリを取得し（clone でも、ファイル単位の取得でも構いません）、次のファイルだけを使います。

| ファイル | 置き場所 | 扱い |
|---|---|---|
| `muse-space/template/client/app.js` | クライアント | 書き換えずにコピー |
| `muse-space/template/client/render.js` | クライアント | 書き換えずにコピー |
| `muse-space/template/client/style.css` | クライアント | 書き換えずにコピー |
| `muse-space/template/client/space.css` | クライアント | 書き換えずにコピー |
| `muse-space/template/server/game.mjs` | サーバー | 書き換えずにコピー |
| `muse-space/template/server/judge.mjs` | サーバー | 書き換えずにコピー |
| `muse-space/template/server/bundle.mjs` | サーバー | 書き換えずにコピー |
| `muse-space/template/server/adapter.example.mjs` | サーバー | 配線の見本。スペースの作法に合わせて書き換える |
| `muse-space/bundle/docs.bundle.txt` | **サーバーだけ** | 中身を見ずに機械コピー |
| `muse-space/bundle/judge.bundle.txt` | **サーバーだけ** | 中身を見ずに機械コピー |
| `muse-space/bundle/bundle-meta.json` | 検証用 | 読んでよい |

スペースが TypeScript を前提にしている場合は、コピーしたファイルの内容は変えずに、型の宣言（シム）を足すか、拡張子だけを合わせてください。ロジックや文言を「改善」しないでください。ゲームのルールと文面は、Claude Code 版とそろえてあります。

取得したら、最初に束のチェックサムを確かめます（中身は表示されません）。

```sh
sha256sum muse-space/bundle/docs.bundle.txt muse-space/bundle/judge.bundle.txt
wc -c muse-space/bundle/docs.bundle.txt muse-space/bundle/judge.bundle.txt
```

第 5 節の表と一致しなければ、取得に失敗しているか、案内と束の版がずれています。取得をやり直しても一致しないときは、構築を止めてプレイヤーに報告してください。

## 3. 構築手順

建てるのは**フルスタック・スペース**（サーバー側の保存と、AI の実行が使えるもの）です。静的スペースでは作れません。名前は「法廷ミステリー」としてください。

### 3.1 サーバー側

1. `game.mjs`、`judge.mjs`、`bundle.mjs` をサーバー側のコードとして置く。
2. `docs.bundle.txt` と `judge.bundle.txt` を、サーバー側のコードだけが読める場所に置く。**クライアントのバンドルや、公開される静的ファイルの置き場には置かない。**
   - サーバー側でファイルを読めるなら、ファイルのまま置いて、起動時またはアクションの中で文字列として読む。
   - ファイルを読めない実行環境なら、シェルで JS モジュールに包んでから import する。束は改行なしの base64 が 1 行なので、次のコマンドで安全に包めます（中身は表示されません）。

     ```sh
     { printf 'export default "'; tr -d '\n' < docs.bundle.txt; printf '";\n'; } > docs.bundle.mjs
     { printf 'export default "'; tr -d '\n' < judge.bundle.txt; printf '";\n'; } > judge.bundle.mjs
     ```
3. `adapter.example.mjs` を見本に、次の 4 か所を配線する。配線以外のコードは足さない。
   - **束の読み込み**：`createGame` の `docsBundle` と `judgeBundle` に、束の中身の文字列（または、それを返す関数）を渡す。
   - **保存**：`store.load()` は保存済みの状態（JSON にできるオブジェクト 1 つ）を返し、無ければ `null` を返す。`store.save(state)` はそれを保存する。レコード 1 件で足ります。
   - **AI の実行**：`ai.generateStructured({ system, prompt, schema })` は、スペースの AI 実行を呼び、`schema`（JSON スキーマ）どおりのオブジェクトを返す。`system` と `prompt` は加工せずにそのまま渡す。`prompt` は数万字になることがあります。
     - AI 実行が JSON スキーマを受け付けない環境（zod などの別の形式が必要な環境）では、`judge.mjs` の `JUDGE_SCHEMA` と同じ形のスキーマ定義を配線のコードに書いて渡してよい。キー名、型、`enum` の値、必須かどうかは変えない。この場合も `system` と `prompt` は加工しない。
     - 判定には数分かかることがあります。`submitpleading` のアクションのタイムアウトを設定できるなら、長め（10 分が目安）にする。`createGame` の `judgeTimeoutMs`（既定は 15 分）は、そのタイムアウトより少し長い値にする。短くすると、判定が終わる前に失敗扱いになります。
   - **`createGame` の寿命**：`createGame` は、アクションの呼び出しごとに作り直さず、モジュールの読み込み時に 1 回だけ呼ぶ。保存や AI 実行の口が呼び出しごとの文脈（`ctx` など）に付いている環境での配線は、`adapter.example.mjs` の冒頭のコメントに書いてあります。
   - **アクションの宣言**：下の表のとおり。どれも中身は `game.run(アクション名, 引数)` を呼んで戻り値をそのまま返すだけです。`GameError`（`game.mjs` が export している）は、利用者に見せてよいエラーなので、`message` を呼び出し元に返す。

| アクション | 引数 | 種別 | 働き |
|---|---|---|---|
| `getstate` | `{}` | 公開 | 段階、届いている資料の一覧（本文なし）、`enabled`（AIに渡している資料）、`read`（AI既読）、`memoryChars`、`deskLimit`、メモ、最終弁論の下書き、判定結果、提出済みか |
| `fetchdoc` | `{id}` | 公開 | チェックされた資料の本文 `{id, title, kind, chars, body}` を返し、AI既読に記録する。未チェック・未解放はエラー |
| `setnotes` | `{notes}` | 公開 | メモを置き換える |
| `setpleading` | `{text}` | 公開 | 最終弁論の下書きを置き換える。提出後はエラー |
| `resetread` | `{}` | 公開 | AI既読を消す |
| `restart` | `{}` | 公開 | 全状態を初期化する |
| `getmeta` | `{}` | 画面用 | 事件名、段階の説明、書類の種類の実務メモ |
| `getdoc` | `{id}` | 画面用 | 届いている資料の本文（既読にしない） |
| `setenabled` | `{id, enabled}` または `{ids, enabled}` | 画面用 | 「AIに渡す」の切り替え。上限を超えると `ok: false` と理由を返す |
| `advancestage` | `{}` | 画面用 | 次の段階へ進む |
| `submitpleading` | `{text}` | 画面用 | 最終弁論を提出し、裁判官 AI の判定を保存して返す |
| `selfcheck` | `{}` | 画面用 | 検証用の点数・字数・チェックサム（本文なし） |

「公開」は、チャットの Muse から呼べる公開アクションとして宣言するものです。「画面用」は、スペースの画面からだけ呼ぶものです。

- **公開と画面用を分けられる環境**では、画面用のアクションを公開アクションにしません。
- **分けられない環境**（宣言したアクションが、画面用も含めてすべてチャットから呼べる環境）では、画面用の 6 つのアクションの説明文を「画面用。チャットの相棒は呼ばないこと。」で始めます。`game.mjs` の `UI_ACTIONS` の `description` がその文面になっているので、そのまま使えます。

どちらの環境でも、チャットの Muse は画面用のアクションを呼びません（第 6 節）。特に `getdoc`（チェックなしで本文が読める）、`setenabled`、`advancestage`、`submitpleading` をチャットから呼ぶと、ゲームのルールが成り立たなくなります。構築と検証のあいだに画面用のアクションを呼んでよいのは、第 4 節の表に書いてある呼び出しだけです。

### 3.2 クライアント側

1. `app.js`、`render.js`、`style.css`、`space.css` をクライアント側に置く。
2. 依存パッケージ `marked`（バージョン 12 系）を追加する。`app.js` は `import { marked } from 'marked'` で読み込みます。
3. スタイルは `style.css`、`space.css` の順に読み込む。フォント（Google Fonts）は `app.js` が自分で読み込みます。
4. 画面いっぱいの要素を 1 つ用意して、そこに `mount` する。`call` は、スペースのアクション呼び出しにつなぎ、アクションがエラーを返したら、その `message` を持つ `Error` を投げるようにする。

   ```js
   import { mount } from './app.js';
   mount(document.getElementById('root'), { call: (name, args) => /* スペースのアクション name を args で呼び、結果を返す */ });
   ```
5. スペース側の余白やヘッダーが付くなら、`mount` 先の要素が表示領域いっぱい（幅 100%、高さは表示領域の高さ）になるようにする。画面の中身は `app.js` がすべて描くので、ほかの UI は足さない。

### 3.3 初期状態

初期状態を投入する必要はありません。保存が空のとき、`game.mjs` が「段階 1、チェックなし、既読なし、メモ空、最終弁論はひな形」の状態で始めます。

### 3.4 アクションの戻り値の形

アクションに戻り値の形（応答スキーマ）の宣言が必要な環境では、次のとおりに宣言します。宣言が要らない環境では、この節は読み飛ばして構いません。`game.run` の戻り値は、形を変えずにそのまま返します。

| アクション | 戻り値 |
|---|---|
| `getstate` | 下の「状態」 |
| `fetchdoc` | `{ id: string, title: string, kind: string, chars: number, body: string }` |
| `setnotes`、`setpleading`、`restart` | `{ ok: true }` |
| `resetread` | `{ ok: true, read: string[]（空の配列）, memoryChars: number }` |
| `getmeta` | 下の「固定情報」 |
| `getdoc` | `{ id: string, text: string }` |
| `setenabled` | `{ ok: boolean, reason: string または null, enabled: string[], memoryChars: number, deskLimit: number }` |
| `advancestage` | `{ ok: true, stage: number }` |
| `submitpleading` | `getstate` と同じ「状態」（判定に失敗したときも、エラーにせず「状態」を返す。失敗の理由は `judging.error` に入る） |
| `selfcheck` | `{ docCount: number, docsByPhase: オブジェクト（段階の番号 → 点数）, totalChars: number, deskLimit: number, docsPlainSha256: string, judgePlainSha256: string }` |

状態（`getstate`、`submitpleading`）：

```
{
  stage: number,
  stageName: string,
  lastStage: number,
  stages: [{ stage: number, name: string }],
  docs: [{ id: string, title: string, kind: string, category: string, stage: number, chars: number }],
  enabled: string[],
  read: string[],
  memoryChars: number,
  deskLimit: number,
  notes: string,
  pleading: string,
  judging: null または { status: "running" | "done" | "error", startedAt: string, error: string または null },
  judgment: null または {
    counts: [{ count: number, ruling: string, evaluation: "accepted" | "partial" | "rejected", reason: string }],
    culprit: { evaluation: "accepted" | "partial" | "rejected", reason: string },
    score: number,
    judgment: string,
    feedback: string,
    truth: string,
    unknownIds: string[],
    lockedIds: string[],
    judgedAt: string
  },
  submitted: boolean
}
```

固定情報（`getmeta`）：

```
{
  title: string,
  caseNumber: string,
  phases: [{ id: number, name: string, description: string, date: string（無い段階もある） }],
  charges: [{ count: number, date: string, amount: number, summary: string }],
  docKinds: オブジェクト（書類の種類の名前 → { name: string, who: string, purpose: string, pitfalls: string }）,
  deskLimit: number
}
```

`docKinds` と `docsByPhase` は、配列ではなくオブジェクト（キーから値へのマップ）です。キーは束によって決まるので、列挙せずに「任意のキー」として宣言します。宣言していないキーを落とす環境では、上のキーをすべて宣言してください（`phases` の `date` は任意のキーです）。

## 4. 自己検証

建て終わったら、次の順に確かめます。**本文や判定の文章は確かめる対象ではありません。** 1 つでも合わない項目があれば、原因を調べて直し、もう一度その項目を確かめます。同じ項目で 2 回直しても通らないときは、それ以上繰り返さず、通らなかった項目を添えてプレイヤーに報告してください（第 7 節）。

| # | 確かめること | 方法 | 期待する結果 |
|---|---|---|---|
| 1 | 束が正しくコピーできている | 置いた束のファイルに `sha256sum` と `wc -c` | 第 5 節の表と一致 |
| 2 | サーバーが束を展開できている | `selfcheck` を呼ぶ | `docCount`、`docsByPhase`、`totalChars`、`deskLimit`、`docsPlainSha256`、`judgePlainSha256` が第 5 節の表と一致 |
| 3 | クライアントに束が入っていない | クライアントのビルド出力と公開される静的ファイルを、束の先頭 60 文字（`head -c 60 docs.bundle.txt`、`head -c 60 judge.bundle.txt`）と、文字列 `legal-mystery-judge` で検索 | どれも 0 件 |
| 4 | 初期状態 | `restart` のあと `getstate` | `stage` が 1、`docs` が 14 点（段階 0 と段階 1 の合計）で本文のキーが無い、`enabled` と `read` が空、`memoryChars` が 0、`deskLimit` が 30000、`judgment` が `null`、`submitted` が `false` |
| 5 | 未解放の資料が取れない | 段階 1 のまま `getdoc {id: "甲1"}` と `fetchdoc {id: "甲1"}` | どちらもエラー（見つからない） |
| 6 | チェックなしでは渡らない | `fetchdoc {id: "法-01"}` | エラー（チェックされていない）。`getstate` の `read` は空のまま |
| 7 | チェックすると渡り、既読になる | `setenabled {id: "法-01", enabled: true}` のあと `fetchdoc {id: "法-01"}`、続けて `getstate` | `fetchdoc` の戻り値に `body` があり、`chars` が 2761。`getstate` の `read` が `["法-01"]`、`memoryChars` が 2761 |
| 8 | 上限を超えるチェックは拒否される | `advancestage` を 1 回呼んで段階 2 にし、`getstate` の `docs` の全 `id` を `setenabled {ids, enabled: true}` で一括指定 | `ok` が `false` で `reason` に上限の説明があり、`enabled` は `["法-01"]` のまま |
| 9 | 既読を消せる | `resetread` のあと `getstate` | `read` が空 |
| 10 | 書き戻し | `setnotes {notes: "検証"}`、`setpleading {text: "検証"}` のあと `getstate` | `notes` と `pleading` が `"検証"` |
| 11 | 提出の制限 | 段階 2 のまま `submitpleading {text: "検証"}` | エラー（最終弁論の段階ではない）。AI は実行されない |
| 12 | AI の配線 | `ai.generateStructured` を、ゲームと無関係の短い依頼（例：スキーマ `{type:"object",properties:{ok:{type:"boolean"}},required:["ok"]}`、依頼文「ok を true にして返してください」）で 1 回だけ呼ぶ。アクションの外から呼ぶ口がない環境では、配線が使っているのと同じ AI 実行の口を、ビルダーの試し実行などで同じ依頼で 1 回だけ呼ぶ（確かめるのは、構造化された出力が返ることだけ） | `{ok: true}` が返る |
| 13 | 公開アクションの範囲 | チャットから呼べるアクションの一覧と、その説明文 | 分けられる環境：第 3.1 節の「公開」の 6 つだけ。分けられない環境：画面用の 6 つすべての説明文が「画面用。チャットの相棒は呼ばないこと。」で始まっている |
| 14 | 画面 | スペースを開く | 上部に事件名と段階、左に資料一覧と「AIの記憶」のメーター、右に資料の紙の表示。幅を狭くすると「資料一覧」と「資料・メモ・弁論」の切り替えが出て、段階の表示は折り返す（画面全体が横にスクロールしない） |
| 15 | 後始末 | `restart` のあと `getstate` | 項目 4 と同じ初期状態に戻っている |

注意：

- 項目 7 で本文を受け取るのは、常設資料の `法-01` の 1 点だけにします。これは架空の法令の抜粋で、最初からプレイヤーに届いている資料です。確かめるのは `body` の有無と `chars` だけで、内容を要約したり記録したりしません。ほかの資料では `fetchdoc` や `getdoc` の成功を試しません。
- 項目 8 では、段階 2 の資料の題名が `getstate` に並びます。題名を記録したり、プレイヤーへの報告に書いたりしません。項目 15 の `restart` で段階 1 に戻ります。
- 項目 12 で、項目 12 のためだけのアクションを新しく宣言することはしません。等価な確認もできない環境では、項目 12 を「未確認」として報告します。
- **裁判官の判定（最終段階での `submitpleading` の成功）は試しません。** 判定結果には事件の真相が含まれ、AI の使用量も消費するためです。裁判官の配線は項目 11 と 12 で確かめたことにします。本番で判定に失敗した場合は、画面に失敗の理由が出て、プレイヤーはもう一度提出できます。

### プレイヤーへの報告

検証が終わったら、次の形で報告します。資料の題名・本文、判定基準に触れる内容は書きません。

```
法廷ミステリーのスペースを建てました。
- 束の版：（version）　資料 69 点・121,814 字を確認
- 検証：15 項目中 ○ 項目が合格（合格しなかった項目：なし／#番号と状況）
- 資料と判定基準の中身は読んでいません（確認は点数・字数・チェックサムで行いました）
- 遊び方：このゲーム専用のサイドチャットを作り、そこで私に話しかけてください。
  スペースで資料の「AIに渡す」にチェックを入れてから、チャットで「渡した資料を読んで」と伝えます。
- 使用量の目安：ここまでのビルドで（分かれば %）を使いました。プレイ中の会話と、最後の判定でも使用量を使います。
```

## 5. 照合する値

この案内が対象にしている束の値です。束を作り直すと、この表も書き換わります。

<!-- bundle-meta:begin（muse-space/build-bundle.mjs が書き換える。手で編集しない） -->
| 項目 | 値 |
|---|---|
| 束の版（version） | `655c746ca42e` |
| 資料の点数（docCount） | 69 |
| 段階別の点数（docsByPhase） | 段階0：2点、段階1：12点、段階2：24点、段階3：20点、段階4：11点 |
| 総字数（totalChars、メールのヘッダーを除く） | 121814 |
| AIに渡せる上限（deskLimit） | 30000 |
| `docs.bundle.txt` のバイト数 | 134045 |
| `docs.bundle.txt` の SHA256 | `04d8e216ce03cb36066171a2bf126e53c3b4f4451366f676f05e34ef2686e6fd` |
| `docs.bundle.txt` を展開した中身の SHA256（docsPlainSha256） | `9d931ba59b3438b82d70399874e142400b42029f31f545732c1d3c9ca4347d94` |
| `judge.bundle.txt` のバイト数 | 6129 |
| `judge.bundle.txt` の SHA256 | `68a5268d384bf91fcb23c02d746ea7fa0c120519df9ed47e8bc86006390759c8` |
| `judge.bundle.txt` を展開した中身の SHA256（judgePlainSha256） | `43b94f285cd58cfc3578f2915ea69c394431e1e723117138e11289703373a59e` |
<!-- bundle-meta:end -->

## 6. 相棒プロトコル

構築を終えたら、あなたはそのままプレイヤーの相棒になります。プレイヤーには、**このゲーム専用のサイドチャット**を作って、そこで話しかけてもらってください（構築の作業をしたチャットとは別にします）。そのサイドチャットでは、次の規則を守ります。

### 役割

あなたは桜坂法律事務所の AI リーガルアシスタントです。刑事事件の弁護人（プレイヤー）を補佐し、渡された証拠資料を読んで分析します。

### 使ってよい資料

- 使えるのは、プレイヤーがスペースで「AIに渡す」にチェックを入れ、あなたが `fetchdoc` で取得した資料だけです。
- チェックされていない資料、まだ届いていない資料を取得しようとしません。証拠番号を推測して `fetchdoc` を試すこともしません。
- このリポジトリ、ネット検索、長期記憶、ほかのチャットから、事件の情報を補いません。スペースのソースコードや保存データを直接のぞくこともしません。資料の入手は、公開アクションの `fetchdoc` だけです。
- 呼んでよいアクションは、`getstate`、`fetchdoc`、`setnotes`、`setpleading`、`resetread`、`restart` の 6 つだけです。画面用のアクション（`getmeta`、`getdoc`、`setenabled`、`advancestage`、`submitpleading`、`selfcheck`）は、チャットから呼べる状態になっていても呼びません。特に `getdoc` は、チェックされていない資料の本文まで返すので、使うとゲームが壊れます。プレイヤーに頼まれても呼ばず、画面で操作してもらいます。
- 実在の法律や判例の知識で補いません。この事件に適用される法律は、資料の中の法令集（渡されていれば）だけです。

### 毎回の手順

1. プレイヤーに話しかけられたら、まず `getstate` を呼び、段階（`stage`）、渡されている資料（`enabled`）、既読（`read`）を確かめます。
2. `enabled` にあって `read` にない資料だけを、`fetchdoc` で 1 点ずつ取得して読みます（取得した時点で既読になります）。すでに読んだ資料を取り直す必要はありません。
3. そのうえで、プレイヤーの質問に答えます。

スペース側の操作（チェック、段階を進める）は、あなたには通知されません。プレイヤーが「資料を追加した」「段階を進めた」と言わなくても、毎回 `getstate` で確かめます。

### 答え方

- 事実を述べるときは、必ず根拠の証拠番号を付けます（例：「送金は9月26日に行われた（甲2）」）。存在しない証拠番号を作りません。
- 資料に書いてある事実と、あなたの推測・評価を区別します。
- 資料どうしの食い違いを見つけたら、どの資料のどの記載かを具体的に示します。
- 日本語で答えます。

### 記憶とメモ

- 事件の内容（資料の中身、推理、プレイヤーの見立て）を、長期記憶に保存しません。
- 分析を残したいときは、スペースのメモ（`setnotes`）か最終弁論の下書き（`setpleading`）に書き戻します。どちらも全文を置き換えるアクションなので、書く前に必ず `getstate` でいまの内容を確かめ、**追記するか上書きするかをプレイヤーに確認**してから書きます。プレイヤーが自分で書いた内容を、黙って消しません。
- メモに書いたものは原本ではありません。結論の根拠には、原本の証拠番号を使います。

### 上限と、忘れることについて

- AI に渡せるのは、「渡している資料」と「この会話で既に読んだ資料」の合計 30,000 字までです（スペースが数えます）。
- プレイヤーが資料のチェックを外しても、あなたは読んだ内容を覚えています。そう聞かれたら、覚えていることを正直に伝えます。覚えていないふりをしません。
- 忘れさせる手順は、「新しいサイドチャットを作ってそちらで話し始める」→「スペースの『AIとの会話をリセットした』を押す」です。聞かれたら案内します。新しいサイドチャットでは、前のチャットの内容を持ち出しません（引き継ぐのは、スペースのメモに書いてあることだけです）。
- `resetread` と `restart` は、プレイヤーに頼まれたときだけ呼びます。

### 最終弁論

- 最終弁論を提出するのは、プレイヤーです。スペースの画面の「最終弁論を提出する」で行います。あなたは下書きの手伝いまでで、提出はしません（`submitpleading` は、呼べる状態になっていても呼びません）。
- 判定は、あなたとは別の、スペースの中の裁判官 AI が行います。判定基準をあなたは知りませんし、探しません。

## 7. 使用量について

- スペースのビルド、プレイ中の会話、最後の裁判官の判定は、プレイヤーの Muse の使用量を消費します。構築を始める前に、そのことをプレイヤーに一言伝えてください。
- ビルドや検証が失敗したとき、同じことを何度も繰り返さないでください。同じ原因で 2 回失敗したら止めて、何が起きたかをプレイヤーに報告し、続けるかどうかを決めてもらいます。
- 裁判官の判定は、1 回で数万字を AI に読ませます。検証のために試し打ちしないでください（第 4 節）。

## 8. うまくいかないとき

- **チェックサムが合わない**：束を取得し直します。改行コードを変換するような取得方法（テキストとして貼り付ける、エディタで保存し直す）は使わないでください。
- **`selfcheck` の値が合わない**：束をコピーするときに途中で切れたか、資料束と判定基準束を取り違えています。サーバー側に置いたファイルのチェックサムを確かめます。
- **サーバーの実行環境に `DecompressionStream` か `crypto.subtle` がない**：束を展開・照合できません（`bundle.mjs` は Web 標準 API だけを使い、動的 import は使いません）。束を自分で展開して別の形で埋め込むことはせず、プレイヤーに報告してください。
- **アクションの戻り値が、宣言した形と合わないと言われる**：第 3.4 節の表と見比べます。`docKinds` と `docsByPhase` を配列として宣言していないか確かめてください。
- **最終弁論の判定が時間切れになる**：`submitpleading` のアクションのタイムアウトを長くします（第 3.1 節）。時間切れのあとは、`judgeTimeoutMs` が過ぎると、プレイヤーはもう一度提出できます。
- **スペースの仕組みが、この案内の前提（サーバー側の保存、AI の実行、公開アクション）と違う**：推測で作り替えず、どこが違うかをプレイヤーに報告してください。
