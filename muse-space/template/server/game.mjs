// 法廷ミステリー（Muse スペース版）のサーバー側ロジック。
// Claude Code 版の server/server.mjs と同じルールを、保存先と AI 呼び出しを差し替えられる形で実装している。
// このファイルはサーバー側でだけ読み込むこと。クライアントのバンドルに入れてはいけない。
//
// 使い方（スペースへの配線は adapter.example.mjs を参照）：
//   const game = createGame({ docsBundle, judgeBundle, store, ai });
//   const result = await game.run('getstate', {});
import { unpack } from './bundle.mjs';
import { JUDGE_SCHEMA, buildJudgePrompt, validateJudgment } from './judge.mjs';

const DOCS_FORMAT = 'legal-mystery-docs/1';
const JUDGE_FORMAT = 'legal-mystery-judge/1';

// 資料の字数。メールのインターネットヘッダー（``` で囲んだ部分）は数えない
// （全メールに付いていて量が多く、数えると上限がメール資料だけで埋まってしまうため）
export const countChars = (text) => (text == null ? 0 : text.replace(/```[\s\S]*?```\n*/g, '').length);

// 甲1 / 乙2 / 類-01 / 事-05 / 法-01 / 起訴状
export const ID_PATTERN = /(?:甲|乙)\d+|(?:類|事|法)-\d+|起訴状/g;
const comma = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const citedIds = (text) => [...new Set(String(text).match(ID_PATTERN) ?? [])];

// プレイヤーや相棒 AI にそのまま見せてよいエラー
export class GameError extends Error {
  constructor(message, code = 'bad_request') {
    super(message);
    this.name = 'GameError';
    this.code = code;
  }
}

// チャットの Muse から呼べる公開アクション。ここに無いものは画面（UI）専用。
// 画面用のアクションもチャットから呼べてしまう環境があるので、説明文の先頭に「呼ばないこと」と書いてある
export const PUBLIC_ACTIONS = {
  getstate: { description: 'ゲームの状態を返す（段階、届いている資料の一覧（本文なし）、AIに渡している資料、AI既読、メモ、最終弁論の下書き、判定結果）', params: {} },
  fetchdoc: { description: '「AIに渡す」にチェックされた資料の本文を返し、AI既読として記録する。チェックされていない資料・届いていない資料はエラー', params: { id: 'string（証拠番号）' } },
  setnotes: { description: 'メモを書き換える（全文を置き換える）', params: { notes: 'string' } },
  setpleading: { description: '最終弁論の下書きを書き換える（全文を置き換える）。提出後はエラー', params: { text: 'string' } },
  resetread: { description: 'AI既読の記録を消す（プレイヤーが新しいサイドチャットに移ったとき）', params: {} },
  restart: { description: 'ゲームを最初からやり直す（段階・チェック・既読・メモ・最終弁論・判決をすべて初期化）', params: {} },
};
export const UI_ACTIONS = {
  getmeta: { description: '画面用。チャットの相棒は呼ばないこと。画面の固定情報（事件名、段階の説明、書類の種類の実務メモ）', params: {} },
  getdoc: { description: '画面用。チャットの相棒は呼ばないこと。届いている資料の本文（画面表示用。AI既読にはしない）', params: { id: 'string' } },
  setenabled: { description: '画面用。チャットの相棒は呼ばないこと。資料の「AIに渡す」を切り替える。上限を超えると ok:false と理由を返す', params: { id: 'string', ids: 'string[]（一括操作用。id の代わり）', enabled: 'boolean' } },
  advancestage: { description: '画面用。チャットの相棒は呼ばないこと。次の段階へ進む（戻れない）', params: {} },
  submitpleading: { description: '画面用。チャットの相棒は呼ばないこと。最終弁論を提出して裁判官 AI の判定を受ける（一度きり。判定に失敗したときは再提出できる）', params: { text: 'string' } },
  selfcheck: { description: '画面用。チャットの相棒は呼ばないこと。束が正しく取り込まれたかを確かめるための、点数・字数・チェックサム（本文は含まない）', params: {} },
};

const initialState = (pleadingTemplate) => ({ v: 1, stage: 1, enabled: [], read: [], notes: '', pleading: pleadingTemplate, judging: null, result: null });

/**
 * @param {object} opts
 * @param {string | (() => string | Promise<string>)} opts.docsBundle  docs.bundle.txt の中身（または、それを返す関数）
 * @param {string | (() => string | Promise<string>)} opts.judgeBundle judge.bundle.txt の中身（または、それを返す関数）
 * @param {{ load(): Promise<object|null>, save(state: object): Promise<void> }} opts.store  スペースの保存領域（DB）
 * @param {{ generateStructured(req: { system: string, prompt: string, schema: object }): Promise<object> }} opts.ai  スペースの AI 呼び出し
 * @param {() => Date} [opts.now]
 * @param {number} [opts.judgeTimeoutMs]  判定がこの時間を過ぎても終わっていなければ失敗扱いにして、再提出できるようにする
 */
export function createGame({ docsBundle, judgeBundle, store, ai, now = () => new Date(), judgeTimeoutMs = 15 * 60 * 1000 }) {
  const text = async (src) => (typeof src === 'function' ? src() : src);

  // 資料束は最初に使うときに展開して、サーバーのメモリに持つ
  let casePromise = null;
  const loadCase = () =>
    (casePromise ??= (async () => {
      const { data, plainSha256 } = await unpack(await text(docsBundle), DOCS_FORMAT);
      const docById = new Map(data.docs.map((d) => [d.id, d]));
      const lastStage = Math.max(...data.phases.map((p) => p.id));
      return { ...data, docById, lastStage, plainSha256 };
    })().catch((e) => {
      casePromise = null;
      throw e;
    }));

  async function loadState(c) {
    const s = (await store.load()) ?? {};
    const base = initialState(c.pleadingTemplate);
    const state = { ...base, ...s };
    state.stage = Math.min(Math.max(Number(state.stage) || 1, 1), c.lastStage);
    state.enabled = (Array.isArray(state.enabled) ? state.enabled : []).filter((id) => c.docById.has(id));
    state.read = (Array.isArray(state.read) ? state.read : []).filter((id) => c.docById.has(id));
    state.notes = String(state.notes ?? '');
    state.pleading = String(state.pleading ?? '');
    // 判定の途中でサーバーが止まった場合に、提出済みのまま動かなくなるのを防ぐ
    if (state.judging?.status === 'running' && now() - new Date(state.judging.startedAt) > judgeTimeoutMs) {
      state.judging = { ...state.judging, status: 'error', error: '判定が時間内に終わりませんでした。' };
      await store.save(state);
    }
    return state;
  }

  const isUnlocked = (state, doc) => doc.phase <= state.stage;

  // AI の記憶に載っている（載りうる）字数：渡している資料 ∪ 既読の資料
  const memoryChars = (c, state, enabledIds = state.enabled) =>
    [...new Set([...enabledIds, ...state.read])].reduce((n, id) => n + (c.docById.get(id)?.chars ?? 0), 0);

  const submitted = (state) => Boolean(state.result) || state.judging?.status === 'running';

  // 判定基準・未解放の資料・資料の本文は、ここには入れない
  function publicState(c, state) {
    const stageInfo = c.phases.find((p) => p.id === state.stage);
    return {
      stage: state.stage,
      stageName: stageInfo?.name ?? '',
      lastStage: c.lastStage,
      stages: c.phases.map((p) => ({ stage: p.id, name: p.name })),
      docs: c.docs.filter((d) => isUnlocked(state, d)).map((d) => ({ id: d.id, title: d.title, kind: d.kind, category: d.category, stage: d.phase, chars: d.chars })),
      enabled: state.enabled,
      read: state.read,
      memoryChars: memoryChars(c, state),
      deskLimit: c.deskLimit,
      notes: state.notes,
      pleading: state.pleading,
      judging: state.judging ? { status: state.judging.status, startedAt: state.judging.startedAt, error: state.judging.error ?? null } : null,
      judgment: state.result,
      submitted: submitted(state),
    };
  }

  const unlockedDoc = (c, state, id) => {
    const doc = c.docById.get(String(id ?? ''));
    // 存在しない番号と、まだ届いていない番号を区別しない（未解放の資料があることを漏らさない）
    if (!doc || !isUnlocked(state, doc)) throw new GameError(`資料「${id}」は見つかりません。getstate の docs にある証拠番号を指定してください。`, 'not_found');
    return doc;
  };

  const handlers = {
    async getstate(c, state) {
      return publicState(c, state);
    },

    async fetchdoc(c, state, { id }) {
      const doc = unlockedDoc(c, state, id);
      if (!state.enabled.includes(doc.id)) {
        throw new GameError(`資料「${doc.id}」は「AIに渡す」にチェックされていません。弁護人がスペースの画面でチェックを入れた資料だけ読めます。`, 'not_enabled');
      }
      if (!state.read.includes(doc.id)) {
        state.read = c.docs.map((d) => d.id).filter((x) => x === doc.id || state.read.includes(x));
        await store.save(state);
      }
      return { id: doc.id, title: doc.title, kind: doc.kind, chars: doc.chars, body: doc.text };
    },

    async setnotes(c, state, { notes }) {
      state.notes = String(notes ?? '');
      await store.save(state);
      return { ok: true };
    },

    async setpleading(c, state, { text }) {
      if (submitted(state)) throw new GameError('最終弁論は提出済みなので、書き換えられません。', 'submitted');
      state.pleading = String(text ?? '');
      await store.save(state);
      return { ok: true };
    },

    async resetread(c, state) {
      state.read = [];
      await store.save(state);
      return { ok: true, read: [], memoryChars: memoryChars(c, state) };
    },

    async restart(c) {
      await store.save(initialState(c.pleadingTemplate));
      return { ok: true };
    },

    async getmeta(c) {
      return { title: c.title, caseNumber: c.caseNumber, phases: c.phases, charges: c.charges, docKinds: c.docKinds, deskLimit: c.deskLimit };
    },

    async getdoc(c, state, { id }) {
      const doc = unlockedDoc(c, state, id);
      return { id: doc.id, text: doc.text };
    },

    async setenabled(c, state, { id, ids, enabled }) {
      const targets = (Array.isArray(ids) ? ids : [id]).filter((x) => c.docById.has(x) && isUnlocked(state, c.docById.get(x)));
      const set = new Set(state.enabled);
      for (const x of targets) enabled ? set.add(x) : set.delete(x);
      const result = (ok, reason) => ({ ok, reason, enabled: state.enabled, memoryChars: memoryChars(c, state), deskLimit: c.deskLimit });
      // 上限は「渡している資料」と「この会話で AI が既に読んだ資料」の合計で数える
      if (enabled && memoryChars(c, state, [...set]) > c.deskLimit) {
        return result(false, `AIに渡せるのは、既読の資料と合わせて ${comma(c.deskLimit)} 字までです。資料を外すか、AIとの会話をリセットしてください。`);
      }
      state.enabled = c.docs.map((d) => d.id).filter((x) => set.has(x));
      await store.save(state);
      return result(true, null);
    },

    async advancestage(c, state) {
      if (state.stage < c.lastStage) {
        state.stage += 1;
        await store.save(state);
      }
      return { ok: true, stage: state.stage };
    },

    async selfcheck(c) {
      const docsByPhase = {};
      for (const d of c.docs) docsByPhase[d.phase] = (docsByPhase[d.phase] ?? 0) + 1;
      const judge = await unpack(await text(judgeBundle), JUDGE_FORMAT);
      return {
        docCount: c.docs.length,
        docsByPhase,
        totalChars: c.docs.reduce((n, d) => n + countChars(d.text), 0),
        deskLimit: c.deskLimit,
        docsPlainSha256: c.plainSha256,
        judgePlainSha256: judge.plainSha256,
      };
    },
  };

  // 状態を読んで書くまでを 1 つずつ順に処理する（同時に来た書き込みで状態が巻き戻らないように）
  let queue = Promise.resolve();
  function locked(fn) {
    const job = queue.then(async () => {
      const c = await loadCase();
      return fn(c, await loadState(c));
    });
    queue = job.catch(() => {});
    return job;
  }

  // 最終弁論の提出。AI の判定は数分かかることがあるので、その間はほかのアクション（画面の更新など）を止めない
  async function submitpleading({ text: input }) {
    const prepared = await locked(async (c, state) => {
      if (state.stage < c.lastStage) throw new GameError('最終弁論の段階ではありません。', 'wrong_stage');
      if (submitted(state)) throw new GameError('提出済みです。', 'submitted');
      const pleading = String(input ?? '').trim();
      if (!pleading) throw new GameError('最終弁論が空です。', 'empty');

      // 引用された証拠番号を拾い、存在しないもの・未入手のものを裁判官に伝える
      const cited = citedIds(pleading);
      const unknownIds = cited.filter((id) => !c.docById.has(id));
      const lockedIds = cited.filter((id) => c.docById.has(id) && !isUnlocked(state, c.docById.get(id)));
      const citedDocs = c.docs.filter((d) => cited.includes(d.id));
      const unlockedDocs = c.docs.filter((d) => isUnlocked(state, d));

      state.pleading = pleading;
      state.judging = { status: 'running', startedAt: now().toISOString() };
      await store.save(state);
      return {
        startedAt: state.judging.startedAt,
        unknownIds,
        lockedIds,
        prompt: buildJudgePrompt({ text: pleading, charges: c.charges, unlockedDocs, unknownIds, lockedIds, citedDocs }),
      };
    });

    let result = null;
    let error = null;
    try {
      // 判定基準は、判定のときだけ展開する。状態にも戻り値にも入れない
      const { data: judge } = await unpack(await text(judgeBundle), JUDGE_FORMAT);
      const raw = await ai.generateStructured({ system: judge.criteria, prompt: prepared.prompt, schema: JUDGE_SCHEMA });
      result = validateJudgment(raw);
    } catch (e) {
      error = String(e?.message ?? e).slice(0, 500);
    }

    return locked(async (c, state) => {
      // 判定を待つ間に「最初からやり直す」が押されていたら、結果は捨てる
      if (state.judging?.startedAt === prepared.startedAt && state.judging.status === 'running') {
        if (result) {
          state.result = { ...result, unknownIds: prepared.unknownIds, lockedIds: prepared.lockedIds, judgedAt: now().toISOString() };
          state.judging = { ...state.judging, status: 'done' };
        } else {
          state.judging = { ...state.judging, status: 'error', error };
        }
        await store.save(state);
      }
      return publicState(c, state);
    });
  }

  const actions = [...Object.keys(handlers), 'submitpleading'];
  async function run(name, args = {}) {
    if (name === 'submitpleading') return submitpleading(args ?? {});
    if (!Object.hasOwn(handlers, name)) throw new GameError(`アクション「${name}」はありません。`, 'unknown_action');
    return locked((c, state) => handlers[name](c, state, args ?? {}));
  }

  return { run, actions };
}
