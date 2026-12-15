// 画面のテンプレート：流用元と同一であること、ダミー資料で各様式が描けること、画面が立ち上がること
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { marked } from 'marked';
import { renderDoc } from '../template/client/render.js';
import { createGame } from '../template/server/game.mjs';
import { LAYOUTS } from './render-kinds.mjs';
import { MUSE, ROOT, FIXTURE, read, buildFixture, memoryStore, unpackText } from './helpers.mjs';

const fixture = unpackText(buildFixture().files['docs.bundle.txt']);

test('render.js と style.css は、Claude Code 版（web/）と同一', () => {
  for (const name of ['render.js', 'style.css']) {
    assert.equal(read(MUSE, 'template', 'client', name), read(ROOT, 'web', name), `${name} が web/ と違う。web/ からコピーし直す`);
  }
});

test('ダミー資料は、紙の様式を全種類ふくんでいる', () => {
  const layouts = new Set(fixture.docs.map((d) => LAYOUTS[d.kind] ?? 'plain'));
  assert.deepEqual([...layouts].sort(), [...new Set(Object.values(LAYOUTS)), 'plain'].sort());
});

test('各様式が描ける（印影・手書き・斜線・スタンプ・メールのヘッダーなど）', () => {
  const dom = new JSDOM('<!doctype html><div id="body"></div>');
  const el = dom.window.document.getElementById('body');
  const draw = (id) => {
    const d = fixture.docs.find((x) => x.id === id);
    renderDoc(el, d.text, d.kind, marked);
    assert.equal(el.className, `paper layout-${LAYOUTS[d.kind] ?? 'plain'}`);
    assert.ok(el.querySelector('.sheet').textContent.trim().length > 0);
    assert.equal(el.querySelector('.paper-label').textContent, `【${id}】${d.title}`);
    return el;
  };

  for (const d of fixture.docs) draw(d.id);

  // 接見メモ：但し書きは紙の外、手書きと欄外の注記
  let e = draw('事-01');
  assert.match(e.querySelector('.transcription-note').textContent, /テキストに起こしたもの/);
  assert.ok(e.querySelector('.hw') && e.querySelector('.margin-note'));
  // メッセージ履歴：日付、左右の吹き出し、スタンプ
  e = draw('事-02');
  assert.equal(e.querySelectorAll('.chat-date').length, 2);
  assert.ok(e.querySelector('.chat-row.mine') && e.querySelector('.chat-row.theirs'));
  assert.equal(e.querySelectorAll('.chat-sticker svg').length, 2);
  // 報道：紙名と見出し
  e = draw('事-03');
  assert.ok(e.querySelector('.news-dateline') && e.querySelector('.news-headline'));
  // 起訴状：表題の中央寄せ、署名の印
  e = draw('起訴状');
  assert.ok(e.querySelector('.doc-title'));
  assert.equal(e.querySelector('.inkan').textContent, '山田');
  // 預金取引明細：表と日付印
  e = draw('甲1');
  assert.ok(e.querySelector('table') && e.querySelector('.inkan.rect'));
  // 稟議書：承認印の表、欠けた印、斜線
  e = draw('甲2');
  assert.ok(e.querySelector('table.stamp-table') && e.querySelector('.inkan.chipped') && e.querySelector('td.slashed'));
  // メール：1 通ずつの体裁、折りたたんだヘッダー
  e = draw('甲3');
  assert.equal(e.querySelectorAll('article.mail').length, 2);
  assert.match(e.querySelector('.mail-header pre').textContent, /Message-ID/);
  assert.match(e.querySelector('.mail-fields').textContent, /差出人/);
  // 供述調書：指印
  e = draw('乙1');
  assert.ok(e.querySelector('.inkan.finger') && e.querySelector('.signature'));
});

test('画面が立ち上がり、資料を開く・渡す・上限で拒否される、まで動く', async () => {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  const { window } = dom;
  const globals = { window, document: window.document, localStorage: window.localStorage };
  const saved = {};
  for (const [k, v] of Object.entries(globals)) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  }
  const timers = [];
  const realSetInterval = globalThis.setInterval;
  globalThis.setInterval = (...a) => {
    const t = realSetInterval(...a);
    timers.push(t);
    return t;
  };
  try {
    const { files } = buildFixture();
    const game = createGame({ docsBundle: files['docs.bundle.txt'], judgeBundle: files['judge.bundle.txt'], store: memoryStore(), ai: {} });
    const { mount } = await import('../template/client/app.js');
    const root = window.document.getElementById('root');
    await mount(root, { call: (name, args) => game.run(name, args), pollMs: 3_600_000 });
    const $ = (sel) => root.querySelector(sel);
    const settle = () => new Promise((r) => setTimeout(r, 20));

    assert.equal($('#caseTitle').textContent, 'テスト商店街りんご事件');
    assert.equal(root.querySelectorAll('#stepper li').length, 3);
    assert.equal($('#stepper li.current').textContent, '1. 受任');
    assert.equal(root.querySelectorAll('#doclist .item').length, 4);
    assert.equal($('#pleadTab').hidden, true);
    assert.ok(window.document.head.querySelector('link[href*="fonts.googleapis.com"]'));

    // 資料を開くと、紙の見た目で表示される
    $('#doclist .item[data-id="事-02"] .title').click();
    await settle();
    assert.equal($('#docId').textContent, '事-02');
    assert.equal($('#docBody').className, 'paper layout-chat');
    assert.ok(root.classList.contains('view-pane'));
    assert.match($('#kindPop').textContent, /メッセージ履歴とは/);

    // 「AIに渡す」にチェックすると、メーターに反映される
    const box = $('#doclist input[data-toggle="事-02"]');
    box.click();
    await settle();
    assert.deepEqual((await game.run('getstate')).enabled, ['事-02']);
    assert.match($('#deskStat').textContent, /AIの記憶 214 \/ 1,200字/);

    // 段階を進める（確認ダイアログ）と、新しい資料が並ぶ
    $('#nextPhase').click();
    assert.equal($('#modal').hidden, false);
    assert.match($('#modalText').textContent, /「証拠開示」に進みますか/);
    $('#modalOk').click();
    await settle();
    assert.equal(root.querySelectorAll('#doclist .item').length, 9);

    // 上限を超える一括チェックは拒否され、理由が出て、チェックは戻る
    $('#doclist button[data-bulk="on"][data-phase="2"]').click();
    await settle();
    assert.equal($('#modal').hidden, false);
    assert.match($('#modalText').textContent, /1,200 字まで/);
    $('#modalOk').click();
    assert.equal(root.querySelectorAll('#doclist input[data-toggle]:checked').length, 1);

    // 相棒が読むと「AI既読」が付き、外すと警告が出る
    await game.run('fetchdoc', { id: '事-02' });
    await game.run('setenabled', { id: '事-02', enabled: false });
    window.dispatchEvent(new window.Event('focus'));
    await settle();
    assert.ok($('#doclist .item[data-id="事-02"] .badge'));
    assert.equal($('#banner').hidden, false);
    assert.match($('#banner').textContent, /事-02/);

    // 最後の段階で最終弁論のタブが出て、下書きが入っている
    await game.run('advancestage');
    window.dispatchEvent(new window.Event('focus'));
    await settle();
    assert.equal($('#pleadTab').hidden, false);
    assert.match($('#pleading').value, /公訴事実1/);
    assert.equal($('#nextPhase').disabled, true);
  } finally {
    for (const t of timers) clearInterval(t);
    globalThis.setInterval = realSetInterval;
    for (const [k, d] of Object.entries(saved)) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k];
    window.close();
  }
});

test('クライアント側のファイルは、サーバー側のコードや束を読み込まない', () => {
  const dir = path.join(MUSE, 'template', 'client');
  for (const name of fs.readdirSync(dir)) {
    const src = read(dir, name);
    const imports = [...src.matchAll(/(?:import|from)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const spec of imports) assert.ok(['marked', './render.js', './app.js'].includes(spec), `${name} が ${spec} を読み込んでいる`);
    assert.ok(!/bundle\.txt|judge\.mjs|game\.mjs|node:/.test(src), `${name} がサーバー側を参照している`);
  }
  assert.ok(fs.existsSync(path.join(FIXTURE, 'case', 'manifest.json')));
});
