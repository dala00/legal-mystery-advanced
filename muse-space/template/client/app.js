// 法廷ミステリー（Muse スペース版）の画面。Claude Code 版の web/app.js を、スペースのアクション呼び出しに合わせたもの。
//
// 使い方：
//   import { mount } from './app.js';
//   mount(document.getElementById('root'), { call: (name, args) => スペースのアクションを呼んで結果を返す関数 });
//
// call は、アクションが失敗したときに Error を投げること（message をそのまま画面に出す）。
// 資料の本文は getdoc の戻り値でしか受け取らない。このファイルにも、ほかのクライアント側ファイルにも資料や判定基準は入っていない。
import { marked } from 'marked';
import { renderDoc } from './render.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (n) => Number(n).toLocaleString('ja-JP');

const FONTS = 'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&family=Noto+Serif+JP:wght@400;600;700&family=Yomogi&display=swap';

const MARKUP = `
  <header class="topbar">
    <div class="case">
      <div class="case-title" id="caseTitle"></div>
      <div class="case-number" id="caseNumber"></div>
    </div>
    <ol class="stepper" id="stepper"></ol>
    <button class="btn primary" id="nextPhase">次の段階へ進む</button>
  </header>

  <div class="banner" id="banner" hidden></div>

  <nav class="viewswitch" id="viewSwitch">
    <button data-view="list" class="active">資料一覧</button>
    <button data-view="pane">資料・メモ・弁論</button>
  </nav>

  <main class="layout">
    <aside class="sidebar">
      <div class="filters">
        <input type="search" id="search" placeholder="題名・証拠番号で絞り込み">
        <div class="filter-row">
          <select id="category"><option value="">すべての種別</option></select>
          <label class="check"><input type="checkbox" id="onlyEnabled"> 渡した資料だけ</label>
        </div>
      </div>
      <div class="doclist" id="doclist"></div>
      <div class="desk-summary">
        <div id="deskStat"></div>
        <button class="btn small" id="resetRead" title="新しいサイドチャットで相棒と話し始めたら押す">AIとの会話をリセットした</button>
      </div>
    </aside>

    <section class="pane">
      <nav class="tabs" id="tabs">
        <button data-tab="doc" class="active">資料</button>
        <button data-tab="notes">メモ</button>
        <button data-tab="plead" id="pleadTab" hidden>最終弁論</button>
        <button data-tab="help">遊び方</button>
      </nav>

      <div class="tab" data-tab="doc">
        <div class="empty" id="docEmpty">一覧から資料を選んでください。</div>
        <article class="doc" id="doc" hidden>
          <header class="doc-head">
            <div>
              <span class="doc-id" id="docId"></span>
              <span class="chip" id="docCat"></span>
              <span class="kind-help" id="kindHelp" hidden>
                <button type="button" class="kind-icon" id="kindIcon" aria-label="この種類の書類について" aria-expanded="false">?</button>
                <span class="kind-pop" id="kindPop" role="tooltip"></span>
              </span>
              <span class="badge" id="docRead" hidden>AI既読</span>
            </div>
            <div class="doc-actions">
              <label class="check" title="AIに渡るのと同じ、書き起こしのテキストで表示します"><input type="checkbox" id="rawText"> 書き起こしで見る</label>
              <label class="check strong"><input type="checkbox" id="docEnabled"> AIに渡す</label>
            </div>
          </header>
          <div class="paper" id="docBody"></div>
        </article>
      </div>

      <div class="tab" data-tab="notes" hidden>
        <p class="hint">自分用のメモです。自動で保存されます。相棒のAIには、頼んだときだけ読み書きさせることができます。</p>
        <textarea id="notes" spellcheck="false"></textarea>
      </div>

      <div class="tab" data-tab="plead" hidden>
        <div id="plead"></div>
      </div>

      <div class="tab help" data-tab="help" hidden>
        <h2>遊び方</h2>
        <p>あなたは桜坂法律事務所の弁護士です。業務上不正領得の罪で起訴された依頼人を弁護します。</p>
        <h3>AIと一緒に考える</h3>
        <ol>
          <li>このゲーム専用の<b>サイドチャット</b>を作り、そこで Muse を相棒にします。スペース（この画面）とチャットを行き来して遊びます。</li>
          <li>資料の「AIに渡す」にチェックを入れてから、チャットで話しかけます（例：「渡した資料を読んで、食い違いを探して」）。相棒は、チェックされた資料だけをこのスペースから受け取って読みます。</li>
          <li>相棒が読んだ資料には「AI既読」が付きます。</li>
          <li>AIの記憶には上限があります。「渡している資料」と「この会話でAIが既に読んだ資料」の合計が3万字までです。何を渡すかは、あなたが選んでください。メールのインターネットヘッダーは字数に数えません。</li>
          <li>一度読ませた資料を外しても、相棒はその内容を覚えています。忘れさせたいときは、新しいサイドチャットを作ってそちらで話し始め、「AIとの会話をリセットした」を押してください。</li>
          <li>相棒に頼むと、分析のまとめを「メモ」に、最終弁論の下書きを「最終弁論」に書き込んでもらえます。</li>
        </ol>
        <p class="hint">相棒が資料を「渡されたものしか読まない」のは、仕組みで閉じ込めているのではなく、相棒との約束事です。事件のことを専用のサイドチャット以外で話したり、相棒にネットやリポジトリを調べさせたりしないでください。</p>
        <h3>資料の見た目</h3>
        <p>資料は、書類の種類に合わせた紙の見た目で表示されます。AIに渡るのは、印影や手書きを「〔印影：…〕」「〔手書き〕」のような注記で書き起こしたテキストです。「書き起こしで見る」で、AIと同じテキストを確かめられます。</p>
        <h3>手続きを進める</h3>
        <p>「次の段階へ進む」で手続きが進み、新しい資料が届きます。段階は戻せません。</p>
        <h3>最終弁論</h3>
        <p>最後の段階で、公訴事実ごとに弁護側の主張と根拠の証拠番号を提出します。存在しない証拠番号を挙げた主張は却下されます。提出は一度きりで、相棒とは別のAIの「裁判官」が判定します。提出するのはあなたです（相棒は提出できません）。</p>
      </div>
    </section>
  </main>

  <div class="modal" id="modal" hidden>
    <div class="modal-box">
      <p id="modalText"></p>
      <div class="modal-actions">
        <button class="btn" id="modalCancel">やめる</button>
        <button class="btn primary" id="modalOk">進む</button>
      </div>
    </div>
  </div>`;

export async function mount(root, { call, pollMs = 5000 }) {
  if (!document.querySelector(`link[href="${FONTS}"]`)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONTS;
    document.head.append(link);
  }
  root.classList.add('lm-root');
  root.innerHTML = MARKUP;
  const $ = (id) => root.querySelector(`#${id}`);

  let M = null; // 固定情報（getmeta）
  let S = null; // 状態（getstate）
  let selectedId = null;
  const docCache = new Map();

  // アクションを呼ぶ。失敗したら理由を画面に出して null を返す
  async function api(name, args = {}, { quiet = false } = {}) {
    try {
      return await call(name, args);
    } catch (e) {
      if (!quiet) infoModal(String(e?.message ?? e));
      return null;
    }
  }

  const refresh = async (opts) => {
    const state = await api('getstate', {}, opts);
    if (state) render(state);
  };

  // ---- 描画 ----

  function render(state) {
    S = state;
    $('caseTitle').textContent = M.title;
    $('caseNumber').textContent = M.caseNumber;

    $('stepper').innerHTML = M.phases
      .filter((p) => p.id > 0)
      .map((p) => {
        const cls = p.id < S.stage ? 'done' : p.id === S.stage ? 'current' : 'locked';
        return `<li class="${cls}" title="${esc(p.description ?? '')}">${p.id}. ${esc(p.name)}</li>`;
      })
      .join('');
    $('nextPhase').disabled = S.stage >= S.lastStage;
    $('pleadTab').hidden = S.stage < S.lastStage;

    const cats = [...new Set(S.docs.map((d) => d.category))];
    const catSel = $('category');
    const cur = catSel.value;
    catSel.innerHTML = '<option value="">すべての種別</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
    catSel.value = cats.includes(cur) ? cur : '';

    renderList();
    renderDeskStat();
    renderBanner();
    if (selectedId) renderDocHead();
    if ($('plead').dataset.rendered !== pleadKey(S)) renderPlead();
    else syncPleading();
    if (document.activeElement !== $('notes') && !notesTimer) $('notes').value = S.notes ?? '';
  }

  function renderList() {
    const q = $('search').value.trim();
    const cat = $('category').value;
    const only = $('onlyEnabled').checked;
    const enabled = new Set(S.enabled);
    const read = new Set(S.read);

    const html = [];
    for (const phase of [...M.phases].reverse()) {
      const docs = S.docs.filter(
        (d) =>
          d.stage === phase.id &&
          (!cat || d.category === cat) &&
          (!only || enabled.has(d.id)) &&
          (!q || d.title.includes(q) || d.id.includes(q)),
      );
      if (!docs.length) continue;
      const on = docs.filter((d) => enabled.has(d.id)).length;
      html.push(`<div class="group-head">
        <span>${esc(phase.name)}<span class="count">${on}/${docs.length} 渡し済み</span></span>
        <span class="group-actions">
          <button data-bulk="on" data-phase="${phase.id}">全部渡す</button>
          <button data-bulk="off" data-phase="${phase.id}">全部外す</button>
        </span></div>`);
      for (const d of docs) {
        const cls = ['item', enabled.has(d.id) && 'enabled', d.id === selectedId && 'selected'].filter(Boolean).join(' ');
        html.push(`<div class="${cls}" data-id="${esc(d.id)}">
          <input type="checkbox" data-toggle="${esc(d.id)}" ${enabled.has(d.id) ? 'checked' : ''} title="AIに渡す">
          <span class="id">${esc(d.id)}</span>
          <span class="title" title="${esc(d.title)}">${esc(d.title)}</span>
          <span class="meta">${read.has(d.id) ? '<span class="badge">AI既読</span>' : ''}${num(d.chars)}字</span>
        </div>`);
      }
    }
    // 定期更新のたびに描き直すとスクロール位置がずれるので、変わったときだけ描き直す
    const list = $('doclist');
    const next = html.join('') || '<div class="empty">該当する資料がありません</div>';
    if (list.dataset.html === next) return;
    const top = list.scrollTop;
    list.innerHTML = next;
    list.dataset.html = next;
    list.scrollTop = top;
  }

  function renderDeskStat() {
    const on = S.docs.filter((d) => S.enabled.includes(d.id));
    const pct = Math.min(100, (S.memoryChars / S.deskLimit) * 100);
    $('deskStat').innerHTML = `AIに渡している資料：<b>${on.length}</b>点
      <div class="meter" title="渡している資料と、この会話でAIが既に読んだ資料の合計"><span style="width:${pct}%"></span></div>
      AIの記憶 ${num(S.memoryChars)} / ${num(S.deskLimit)}字`;
  }

  function renderBanner() {
    const leaked = S.read.filter((id) => !S.enabled.includes(id));
    const b = $('banner');
    b.hidden = !leaked.length;
    if (leaked.length) {
      b.innerHTML = `AIが既に読んだ資料が外されています（${leaked.map(esc).join('、')}）。AIは内容を覚えたままです。忘れさせるには、新しいサイドチャットで相棒と話し始めてから「AIとの会話をリセットした」を押してください。`;
    }
  }

  async function showDoc(id) {
    selectedId = id;
    $('docEmpty').hidden = true;
    $('doc').hidden = false;
    switchTab('doc');
    setView('pane');
    renderDocHead();
    renderList();
    if (!docCache.has(id)) {
      $('docBody').className = 'paper';
      $('docBody').textContent = '読み込み中…';
      const r = await api('getdoc', { id });
      if (r) docCache.set(id, r.text ?? '');
    }
    if (selectedId !== id) return;
    renderBody();
    $('doc').parentElement.scrollTop = 0;
  }

  // 紙の見た目で描くか、AI に渡るのと同じ書き起こしテキストのまま見せるか
  function renderBody() {
    const d = S.docs.find((x) => x.id === selectedId);
    const text = docCache.get(selectedId);
    if (!d || text == null) return;
    const body = $('docBody');
    if ($('rawText').checked) {
      body.className = 'paper layout-raw';
      body.innerHTML = marked.parse(text, { breaks: true });
    } else {
      renderDoc(body, text, d.kind, marked);
    }
  }

  function renderDocHead() {
    const d = S.docs.find((x) => x.id === selectedId);
    if (!d) return;
    $('docId').textContent = d.id;
    $('docCat').textContent = d.category;
    renderKindHelp(M.docKinds?.[d.kind]);
    $('docRead').hidden = !S.read.includes(d.id);
    $('docEnabled').checked = S.enabled.includes(d.id);
  }

  // 資料の種類の「実務メモ」。hover で表示、クリックで固定
  function renderKindHelp(k) {
    $('kindHelp').hidden = !k;
    if (!k) return;
    $('kindPop').innerHTML = `<b>${esc(k.name)}とは</b>
      <dl>
        <dt>誰が書くか</dt><dd>${esc(k.who)}</dd>
        <dt>何のためか</dt><dd>${esc(k.purpose)}</dd>
        <dt>読むときの注意</dt><dd>${esc(k.pitfalls)}</dd>
      </dl>`;
  }

  const setKindPinned = (on) => {
    $('kindHelp').classList.toggle('pinned', on);
    $('kindIcon').setAttribute('aria-expanded', String(on));
  };
  $('kindIcon').addEventListener('click', (e) => {
    e.stopPropagation();
    setKindPinned(!$('kindHelp').classList.contains('pinned'));
  });
  document.addEventListener('click', (e) => {
    if (!$('kindHelp').contains(e.target)) setKindPinned(false);
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && setKindPinned(false));

  // ---- 最終弁論 ----

  let pleadTimer = null;

  function pleadKey(s) {
    return `${s.stage}|${s.judging?.status ?? ''}|${s.judgment ? 1 : 0}`;
  }

  // 相棒がチャットから下書きを書き換えたときに、編集中でなければ画面にも反映する
  function syncPleading() {
    const ta = $('pleading');
    if (ta && document.activeElement !== ta && !pleadTimer && ta.value !== S.pleading) ta.value = S.pleading;
  }

  function renderPlead() {
    const el = $('plead');
    el.dataset.rendered = pleadKey(S);
    if (S.stage < S.lastStage) return (el.innerHTML = '');

    if (S.judgment) {
      const r = S.judgment;
      const label = { accepted: '認容', partial: '一部認容', rejected: '排斥' };
      el.innerHTML = `<div class="plead">
        <h2>判決（${esc(r.score)}点）</h2>
        <div class="ending">${esc(r.judgment)}</div>
        ${r.counts
          .map((x) => {
            const c = M.charges.find((c) => c.count === x.count);
            return `<div class="charge result ${esc(x.evaluation)}">
              <h3>公訴事実${esc(x.count)}（${esc(c?.date ?? '')}）— ${esc(x.ruling)}（弁護側主張：${label[x.evaluation] ?? ''}）</h3>
              <p>${esc(x.reason)}</p>
            </div>`;
          })
          .join('')}
        <div class="charge result ${esc(r.culprit.evaluation)}">
          <h3>事件の真相の見立て（${label[r.culprit.evaluation] ?? ''}）</h3>
          <p>${esc(r.culprit.reason)}</p>
        </div>
        <h3>講評</h3>
        <div class="ending">${esc(r.feedback)}</div>
        ${r.unknownIds?.length ? `<p class="hint">存在しない証拠番号の引用：${r.unknownIds.map(esc).join('、')}</p>` : ''}
        <details class="truth"><summary>事件の真相を見る（ネタバレ）</summary><div class="ending">${esc(r.truth)}</div></details>
        <p><button class="btn" id="restart">最初からやり直す</button></p>
      </div>`;
      $('restart').onclick = () =>
        confirmModal('最初からやり直しますか？ 段階・チェック・メモ・最終弁論・判決がすべて消えます。', async () => {
          if (!(await api('restart'))) return;
          docCache.clear();
          selectedId = null;
          $('doc').hidden = true;
          $('docEmpty').hidden = false;
          await refresh();
          switchTab('doc');
        });
      return;
    }

    if (S.judging?.status === 'running') {
      el.innerHTML = `<div class="plead"><h2>判定中</h2><p>裁判所が最終弁論を検討しています。数分かかることがあります。この画面は自動で更新されます。</p><div class="ending">${esc(S.pleading)}</div></div>`;
      return;
    }

    el.innerHTML = `<div class="plead">
      <h2>最終弁論</h2>
      ${S.judging?.status === 'error' ? `<p class="banner">判定に失敗しました。もう一度提出してください。<br>${esc(S.judging.error ?? '')}</p>` : ''}
      <p class="hint">この下書きは自動で保存されます。相棒のAIに頼んで書き込んでもらうこともできます。提出は一度きりです。判定は、相棒とは別のAIの「裁判官」が行います。</p>
      <textarea id="pleading" class="pleading" spellcheck="false"></textarea>
      <p><button class="btn" id="reloadPleading">最新の下書きを読み込む</button>
      <button class="btn primary" id="submitPlead">最終弁論を提出する</button></p>
    </div>`;
    const ta = $('pleading');
    ta.value = S.pleading;
    const save = () => {
      clearTimeout(pleadTimer);
      pleadTimer = null;
      return api('setpleading', { text: ta.value });
    };
    ta.addEventListener('input', () => {
      clearTimeout(pleadTimer);
      pleadTimer = setTimeout(save, 500);
    });
    $('reloadPleading').onclick = async () => {
      clearTimeout(pleadTimer);
      pleadTimer = null;
      await refresh();
      ta.value = S.pleading;
    };
    $('submitPlead').onclick = () =>
      confirmModal('最終弁論を提出しますか？ 提出後は変更できません。判定には数分かかることがあります。', async () => {
        clearTimeout(pleadTimer);
        pleadTimer = null;
        const text = ta.value;
        // 判定を待つ間、画面を「判定中」にしておく（結果は下の呼び出しが返ったとき、または定期更新で届く）
        render({ ...S, pleading: text, judging: { status: 'running' }, submitted: true });
        const r = await api('submitpleading', { text });
        if (r) render(r);
        else await refresh({ quiet: true });
      });
  }

  // ---- 操作 ----

  function switchTab(name) {
    for (const b of $('tabs').querySelectorAll('button')) b.classList.toggle('active', b.dataset.tab === name);
    for (const t of root.querySelectorAll('.tab')) t.hidden = t.dataset.tab !== name;
  }

  // 幅の狭い画面では、一覧と本文を切り替えて表示する（広い画面では両方並ぶ）
  function setView(view) {
    root.classList.toggle('view-pane', view === 'pane');
    for (const b of $('viewSwitch').querySelectorAll('button')) b.classList.toggle('active', b.dataset.view === view);
  }

  function infoModal(text) {
    $('modalText').textContent = text;
    $('modal').hidden = false;
    $('modalCancel').hidden = true;
    $('modalOk').textContent = 'OK';
    $('modalOk').onclick = () => ($('modal').hidden = true);
  }

  function confirmModal(text, onOk) {
    $('modalText').textContent = text;
    $('modal').hidden = false;
    $('modalCancel').hidden = false;
    $('modalOk').textContent = '進む';
    $('modalOk').onclick = () => {
      $('modal').hidden = true;
      onOk();
    };
    $('modalCancel').onclick = () => ($('modal').hidden = true);
  }

  const setEnabled = async (ids, enabled) => {
    const r = await api('setenabled', { ids, enabled });
    if (r && !r.ok) infoModal(r.reason);
    delete $('doclist').dataset.html; // 中身が同じでも描き直して、拒否されたチェックを元に戻す
    if (r) render({ ...S, enabled: r.enabled, memoryChars: r.memoryChars });
    else render(S);
  };

  $('doclist').addEventListener('click', (e) => {
    const t = e.target;
    if (t.dataset.toggle) return setEnabled([t.dataset.toggle], t.checked);
    if (t.dataset.bulk) {
      const ids = S.docs.filter((d) => d.stage === Number(t.dataset.phase)).map((d) => d.id);
      return setEnabled(ids, t.dataset.bulk === 'on');
    }
    const item = t.closest('.item');
    if (item) showDoc(item.dataset.id);
  });

  $('docEnabled').addEventListener('change', (e) => setEnabled([selectedId], e.target.checked));
  try {
    $('rawText').checked = localStorage.getItem('rawText') === '1';
  } catch {}
  $('rawText').addEventListener('change', (e) => {
    try {
      localStorage.setItem('rawText', e.target.checked ? '1' : '0');
    } catch {}
    renderBody();
  });
  $('search').addEventListener('input', renderList);
  $('category').addEventListener('change', renderList);
  $('onlyEnabled').addEventListener('change', renderList);
  $('tabs').addEventListener('click', (e) => e.target.dataset.tab && switchTab(e.target.dataset.tab));
  $('viewSwitch').addEventListener('click', (e) => e.target.dataset.view && setView(e.target.dataset.view));

  $('nextPhase').addEventListener('click', () => {
    const next = M.phases.find((p) => p.id === S.stage + 1);
    if (!next) return;
    confirmModal(`「${next.name}」に進みますか？ 段階は戻せません。\n\n${next.description ?? ''}\n\nこれまでに届いた資料は、進んだあともそのまま読めますし、AIに渡すこともできます。`, async () => {
      if (await api('advancestage')) await refresh();
    });
  });

  $('resetRead').addEventListener('click', () =>
    confirmModal('新しいサイドチャットで相棒と話し始めましたか？ 「AI既読」の記録を消します。（同じチャットのままだと、相棒は読んだ内容を覚えています）', async () => {
      if (await api('resetread')) await refresh();
    }),
  );

  let notesTimer = null;
  $('notes').addEventListener('input', () => {
    clearTimeout(notesTimer);
    notesTimer = setTimeout(() => {
      notesTimer = null;
      api('setnotes', { notes: $('notes').value });
    }, 500);
  });

  // ---- 開始 ----

  M = await api('getmeta');
  if (!M) return;
  await refresh();
  // 相棒がチャット側で資料を読む・メモを書くと状態が変わるので、画面が見えている間だけ定期的に取り直す
  const tick = () => document.visibilityState === 'visible' && refresh({ quiet: true });
  setInterval(tick, pollMs);
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('focus', tick);
}
