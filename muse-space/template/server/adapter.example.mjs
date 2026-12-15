// スペースへの配線の見本。このファイルだけは、スペースの作法に合わせて書き換えてよい
// （game.mjs / judge.mjs / bundle.mjs と client/ のファイルは書き換えない）。
//
// 配線するのは次の 4 か所だけ。「★」の部分を、スペースが用意している仕組みに置き換える。
//   1. 束の読み込み     サーバー側で docs.bundle.txt / judge.bundle.txt の中身を文字列として得る
//   2. 保存（DB）       状態の JSON を 1 件、読む・書く
//   3. AI の実行        system / prompt / JSON スキーマを渡して、スキーマどおりのオブジェクトを得る
//   4. アクションの宣言  下の表のとおりに、公開アクションと画面用アクションを宣言する
//
// createGame は、モジュールの読み込み時に 1 回だけ呼ぶ（アクションの呼び出しごとに作り直さない）。
// 作り直すと、展開済みの束のキャッシュと、書き込みを 1 つずつ順に処理するキューが、呼び出しごとに失われる。
//
// 保存や AI 実行の口が、アクションの呼び出しごとに渡される文脈（ctx など）に付いている環境では、
// game は単例のままにして、store と ai が「いまの呼び出しの ctx」を見るようにする：
//
//   let current = null;                                   // いまの呼び出しの ctx
//   const store = {
//     load: () => ★current から保存領域を読む,
//     save: (state) => ★current の保存領域に書く,
//   };
//   const ai = { generateStructured: (req) => ★current の AI 実行を呼ぶ };
//   const game = createGame({ docsBundle, judgeBundle, store, ai });
//   export async function handleAction(ctx, name, args) {
//     current = ctx;
//     return game.run(name, args);
//   }
//
// submitpleading は AI の判定を待つあいだ ctx を使い続ける（判定のあとに結果を保存する）。
// 判定の途中に別の呼び出しが current を差し替えても保存先が同じなら問題ないが、
// ctx が呼び出しの終了とともに無効になる環境では、submitpleading の中で使う store と ai が
// その呼び出し自身の ctx を最後まで使えるようにすること。
import { createGame, GameError, PUBLIC_ACTIONS, UI_ACTIONS } from './game.mjs';

// 1. 束の読み込み。束は開いて読まず、ファイルのまま扱う。
//    サーバー側でファイルを読めるなら、そのまま読む：
//      const docsBundle = () => fs.promises.readFile(new URL('./docs.bundle.txt', import.meta.url), 'utf8');
//    読めない実行環境なら、シェルで JS モジュールに包んでから import する（中身を表示しない・書き写さない）：
//      { printf 'export default "'; tr -d '\n' < docs.bundle.txt; printf '";\n'; } > docs.bundle.mjs
//      import docsBundle from './docs.bundle.mjs';
const docsBundle = async () => { throw new Error('★ docs.bundle.txt の読み込みを配線してください'); };
const judgeBundle = async () => { throw new Error('★ judge.bundle.txt の読み込みを配線してください'); };

// 2. 保存。状態はオブジェクト 1 つ（数 KB〜数十 KB の JSON）。キー 1 件のレコードで足りる
const store = {
  async load() { throw new Error('★ 保存領域から状態を読む。まだ無ければ null を返す'); },
  async save(state) { throw new Error('★ 保存領域に状態を書く'); },
};

// 3. AI の実行。裁判官の判定に使う。prompt は数万字になることがある。
//    schema（JSON スキーマ）どおりのオブジェクトを返すこと。文字列で返る仕組みなら JSON.parse してから返す。
//    JSON スキーマを受け付けない仕組み（zod など）なら、judge.mjs の JUDGE_SCHEMA と同じ形のスキーマを
//    ここに書いて渡してよい（キー名・型・enum・必須を変えない）。system と prompt は加工しない。
//    判定には数分かかることがある。submitpleading のタイムアウトは長め（10 分が目安）にし、
//    createGame の judgeTimeoutMs は、それより少し長い値にする（既定は 15 分）
const ai = {
  async generateStructured({ system, prompt, schema }) { throw new Error('★ スペースの AI 実行を呼ぶ'); },
};

const game = createGame({ docsBundle, judgeBundle, store, ai });

// 4. アクションの宣言。
//    PUBLIC_ACTIONS … チャットの Muse から呼べる公開アクションとして宣言する（getstate / fetchdoc / setnotes / setpleading / resetread / restart）
//    UI_ACTIONS     … 画面からだけ呼ぶ（getmeta / getdoc / setenabled / advancestage / submitpleading / selfcheck）。
//                      公開と画面用を分けられる環境では、公開アクションにしない。
//                      分けられない環境（宣言したアクションがすべてチャットから呼べる）では、
//                      UI_ACTIONS の description（「画面用。チャットの相棒は呼ばないこと。」で始まる）をそのまま説明文に使う
//    戻り値の形の宣言が必要な環境では、MUSE-SPACE.md の第 3.4 節の表のとおりに宣言する
//    どちらも中身は game.run(名前, 引数) を呼んで、戻り値をそのまま返すだけ。
//    GameError は、プレイヤーや相棒にそのまま見せてよいエラー。message を呼び出し元に返す
export async function handleAction(name, args) {
  try {
    return await game.run(name, args);
  } catch (e) {
    if (e instanceof GameError) throw new Error(e.message); // ★ スペースの「利用者に見せるエラー」の返し方に合わせる
    throw e;
  }
}

export { PUBLIC_ACTIONS, UI_ACTIONS };

// 画面側（クライアント）は、次のように mount する。call は上の handleAction に届くようにする：
//   import 'client/style.css'; import 'client/space.css';   ← この順で読み込む
//   import { mount } from 'client/app.js';
//   mount(document.getElementById('root'), { call: (name, args) => ★スペースのアクション呼び出し(name, args) });
