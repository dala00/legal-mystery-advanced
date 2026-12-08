import { marked } from '/vendor/marked.esm.js';
import { renderDoc } from '/render.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let S = null; // サーバーの状態
let selectedId = null;
const docCache = new Map();

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

const refresh = async () => render(await api('GET', '/api/state'));

// ---- 描画 ----

function render(state) {
  S = state;
  $('caseTitle').textContent = S.title;
  $('caseNumber').textContent = S.caseNumber;

  $('stepper').innerHTML = S.phases
    .filter((p) => p.id > 0)
    .map((p) => {
      const cls = p.id < S.phase ? 'done' : p.id === S.phase ? 'current' : 'locked';
      return `<li class="${cls}" title="${esc(p.description)}">${p.id}. ${esc(p.name)}</li>`;
    })
    .join('');
  $('nextPhase').disabled = S.phase >= S.lastPhase;
  $('pleadTab').hidden = S.phase < S.lastPhase;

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
  if (document.activeElement !== $('notes')) $('notes').value = S.notes ?? '';
}

function renderList() {
  const q = $('search').value.trim();
  const cat = $('category').value;
  const only = $('onlyEnabled').checked;
  const enabled = new Set(S.enabled);
  const read = new Set(S.read);

  const html = [];
  for (const phase of [...S.phases].reverse()) {
    const docs = S.docs.filter(
      (d) =>
        d.phase === phase.id &&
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
      const cls = ['item', enabled.has(d.id) && 'enabled', d.id === selectedId && 'selected', d.missing && 'missing'].filter(Boolean).join(' ');
      html.push(`<div class="${cls}" data-id="${esc(d.id)}">
        <input type="checkbox" data-toggle="${esc(d.id)}" ${enabled.has(d.id) ? 'checked' : ''} title="AIに渡す">
        <span class="id">${esc(d.id)}</span>
        <span class="title" title="${esc(d.title)}">${esc(d.title)}</span>
        <span class="meta">${read.has(d.id) ? '<span class="badge">AI既読</span>' : ''}${d.missing ? '未作成' : d.chars.toLocaleString() + '字'}</span>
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
    AIの記憶 ${S.memoryChars.toLocaleString()} / ${S.deskLimit.toLocaleString()}字`;
}

function renderBanner() {
  const leaked = S.read.filter((id) => !S.enabled.includes(id));
  const b = $('banner');
  b.hidden = !leaked.length;
  if (leaked.length) {
    b.innerHTML = `AIが既に読んだ資料が外されています（${leaked.map(esc).join('、')}）。AIは内容を覚えたままです。忘れさせるには Claude Code で <code>/clear</code> してから「AIとの会話をリセットした」を押してください。`;
  }
}

async function showDoc(id) {
  selectedId = id;
  $('docEmpty').hidden = true;
  $('doc').hidden = false;
  switchTab('doc');
  renderDocHead();
  renderList();
  if (!docCache.has(id)) {
    const r = await api('GET', `/api/doc?id=${encodeURIComponent(id)}`);
    docCache.set(id, r.text ?? '');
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
  renderKindHelp(S.docKinds?.[d.kind]);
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

function pleadKey(s) {
  return `${s.phase}|${s.judging?.status ?? ''}|${s.result ? 1 : 0}`;
}

async function renderPlead() {
  const el = $('plead');
  el.dataset.rendered = pleadKey(S);
  if (S.phase < S.lastPhase) return (el.innerHTML = '');

  if (S.result) {
    const r = S.result;
    const label = { accepted: '認容', partial: '一部認容', rejected: '排斥' };
    el.innerHTML = `<div class="plead">
      <h2>判決（${r.score}点）</h2>
      <div class="ending">${esc(r.judgment)}</div>
      ${r.counts
        .map((x) => {
          const c = S.charges.find((c) => c.count === x.count);
          return `<div class="charge result ${x.evaluation}">
            <h3>公訴事実${x.count}（${esc(c?.date ?? '')}）— ${esc(x.ruling)}（弁護側主張：${label[x.evaluation]}）</h3>
            <p>${esc(x.reason)}</p>
          </div>`;
        })
        .join('')}
      <div class="charge result ${r.culprit.evaluation}">
        <h3>事件の真相の見立て（${label[r.culprit.evaluation]}）</h3>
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
        docCache.clear();
        selectedId = null;
        $('doc').hidden = true;
        $('docEmpty').hidden = false;
        render(await api('POST', '/api/restart'));
        switchTab('doc');
      });
    return;
  }

  if (S.judging?.status === 'running') {
    el.innerHTML = `<div class="plead"><h2>判定中</h2><p>裁判所が最終弁論を検討しています。数分かかります。</p><div class="ending">${esc(S.judging.text)}</div></div>`;
    return;
  }

  const { text } = await api('GET', '/api/pleading');
  el.innerHTML = `<div class="plead">
    <h2>最終弁論</h2>
    ${S.judging?.status === 'error' ? `<p class="banner">判定に失敗しました。もう一度提出してください。<br>${esc(S.judging.error)}</p>` : ''}
    <p class="hint">この下書きは <code>desk/最終弁論.md</code> に保存され、AIも読み書きできます。Claude Code で <code>/judge</code> と打っても提出できます。提出は一度きりです。判定は、あなたのAIとは別の会話の「裁判官」が行います。</p>
    <textarea id="pleading" class="pleading" spellcheck="false"></textarea>
    <p><button class="btn" id="reloadPleading">ファイルから読み直す</button>
    <button class="btn primary" id="submitPlead">最終弁論を提出する</button></p>
  </div>`;
  const ta = $('pleading');
  ta.value = text;
  let t;
  ta.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => api('POST', '/api/pleading', { text: ta.value }), 500);
  });
  $('reloadPleading').onclick = async () => (ta.value = (await api('GET', '/api/pleading')).text);
  $('submitPlead').onclick = () =>
    confirmModal('最終弁論を提出しますか？ 提出後は変更できません。', async () => {
      await api('POST', '/api/pleading', { text: ta.value });
      render(await api('POST', '/api/submit', { text: ta.value }));
    });
}

// ---- 操作 ----

function switchTab(name) {
  for (const b of $('tabs').querySelectorAll('button')) b.classList.toggle('active', b.dataset.tab === name);
  for (const t of document.querySelectorAll('.tab')) t.hidden = t.dataset.tab !== name;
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
  const r = await api('POST', '/api/enable', { ids, enabled });
  if (r.error) {
    infoModal(r.error);
    delete $('doclist').dataset.html; // 中身が同じでも描き直して、チェックを元に戻す
    return render(S);
  }
  render(r);
};

$('doclist').addEventListener('click', (e) => {
  const t = e.target;
  if (t.dataset.toggle) return setEnabled([t.dataset.toggle], t.checked);
  if (t.dataset.bulk) {
    const ids = S.docs.filter((d) => d.phase === Number(t.dataset.phase)).map((d) => d.id);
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

$('nextPhase').addEventListener('click', () => {
  const next = S.phases.find((p) => p.id === S.phase + 1);
  confirmModal(`「${next.name}」に進みますか？ 段階は戻せません。\n\n${next.description}\n\nこれまでに届いた資料は、進んだあともそのまま読めますし、AIに渡すこともできます。`, async () => {
    render(await api('POST', '/api/phase/next'));
  });
});

$('resetRead').addEventListener('click', () =>
  confirmModal('Claude Code で /clear して新しい会話を始めましたか？ 「AI既読」の記録とAIのメモ（desk/notes）を消します。', async () => {
    render(await api('POST', '/api/reset-read'));
  }),
);

let notesTimer;
$('notes').addEventListener('input', () => {
  clearTimeout(notesTimer);
  notesTimer = setTimeout(() => api('POST', '/api/notes', { notes: $('notes').value }), 500);
});

await refresh();
setInterval(refresh, 3000); // AI既読の反映
