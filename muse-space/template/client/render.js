// 資料の Markdown を、書類の種類に合わせた「紙」として描く。
// 正本（AI に渡すテキスト）は書き起こしの注記（〔印影：…〕〔手書き〕〔斜線〕など）を含んだまま変えない。
// ここではその注記を読み取って、印影・手書き・斜線などの見た目に置き換えるだけで、見た目にしかない情報は足さない。

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// 資料の種類 → 紙の様式
const LAYOUTS = {
  供述調書: 'statement',
  弁解録取書: 'statement',
  身上調書: 'statement',
  捜査報告書: 'statement',
  起訴状: 'statement',
  告訴状: 'statement',
  勾留状: 'statement',
  預金取引明細: 'ledger',
  システム記録: 'ledger',
  社内台帳: 'ledger',
  報道: 'news',
  稟議書: 'ringi',
  メッセージ履歴: 'chat',
  メール: 'mail',
  接見メモ: 'memo',
  被疑者ノート: 'memo',
};

// 同じ印でも少しずつ傾きを変える（毎回同じ角度になるよう、文字列から決める）
function tilt(s) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.codePointAt(0)) % 997;
  return (h % 13) - 6;
}

function stamp(desc) {
  const name = desc.match(/『([^』]+)』/)?.[1] ?? '印';
  const shape = /日付印|角印/.test(desc) ? 'rect' : 'round';
  const chipped = /欠け/.test(desc) ? ' chipped' : '';
  const vertical = shape === 'round' && [...name].length <= 3 ? ' vertical' : '';
  const long = shape === 'round' && [...name].length >= 3 ? ' long' : '';
  return `<span class="inkan ${shape}${chipped}${vertical}${long}" style="--tilt:${tilt(desc)}deg" title="${esc(desc)}" role="img" aria-label="${esc(desc)}">${esc(name)}</span>`;
}

// 「小松　誠　（印）」のように、印の直前の姓を印影の文字にする
function sealAfterName(line, marker) {
  const before = line.slice(0, line.indexOf(marker)).trim().split(/[\s　]+/);
  const surname = before.length >= 2 && /^[\p{Script=Han}々]{1,3}$/u.test(before.at(-2)) && /^[\p{Script=Han}々]{1,3}$/u.test(before.at(-1)) ? before.at(-2) : '印';
  return stamp(`印『${surname}』`);
}

// メッセージのスタンプ：オリジナルの「おもち」のキャラクター。
// 書き起こし［スタンプ：絵柄］の説明から、ポーズ（なでる／両手を上げる／ほほえむ）と「」内の文字を拾って描く
function sticker(desc) {
  const caption = desc.match(/「([^」]+)」/)?.[1] ?? '';
  const pose = /なで|よしよし/.test(desc) ? 'pat' : /両手|やった|ばんざい/.test(desc) ? 'cheer' : 'smile';
  const ink = '#5b4636';
  const eyes =
    pose === 'smile'
      ? `<circle cx="47" cy="78" r="3.2" fill="${ink}"/><circle cx="73" cy="78" r="3.2" fill="${ink}"/>`
      : `<path d="M41 79 q6 -7 12 0 M67 79 q6 -7 12 0" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`;
  const extra = {
    // 頭の上から手がのびて、なでている
    pat: `<path d="M118 22 C104 26 92 34 80 40" fill="none" stroke="${ink}" stroke-width="12" stroke-linecap="round"/>
          <path d="M118 22 C104 26 92 34 80 40" fill="none" stroke="#fff3dc" stroke-width="7" stroke-linecap="round"/>
          <ellipse cx="70" cy="44" rx="13" ry="9" fill="#fff3dc" stroke="${ink}" stroke-width="2.5" transform="rotate(-18 70 44)"/>
          <path d="M88 34 l8 -4 M90 44 l9 0 M86 26 l5 -7" stroke="#e2574c" stroke-width="2.5" stroke-linecap="round"/>`,
    // 両手を上げて、まわりがきらきら
    cheer: `<path d="M26 84 L10 50 M94 84 L110 50" fill="none" stroke="${ink}" stroke-width="11" stroke-linecap="round"/>
            <path d="M26 84 L10 50 M94 84 L110 50" fill="none" stroke="#fffaf0" stroke-width="6" stroke-linecap="round"/>
            <path d="M14 30 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3z M104 26 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2z" fill="#f4b740"/>`,
    smile: '',
  }[pose];
  const mouth = pose === 'cheer' ? `<path d="M53 88 q7 9 14 0z" fill="#e2574c" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>` : `<path d="M54 87 q3 4 6 0 q3 4 6 0" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>`;
  return `<span class="sticker" role="img" aria-label="${esc(`スタンプ：${desc}`)}" title="${esc(desc)}">
    <svg viewBox="0 0 120 120" width="112" height="112" aria-hidden="true">
      ${pose === 'cheer' ? extra : ''}
      <path d="M18 92 C14 66 34 50 60 50 C86 50 106 66 102 92 C99 108 80 112 60 112 C40 112 21 108 18 92Z" fill="#fffaf0" stroke="${ink}" stroke-width="3"/>
      <ellipse cx="38" cy="90" rx="7" ry="4.5" fill="#f7b4b4" opacity=".8"/><ellipse cx="82" cy="90" rx="7" ry="4.5" fill="#f7b4b4" opacity=".8"/>
      ${eyes}${mouth}
      ${pose === 'pat' ? extra : ''}
      ${caption ? `<text x="${pose === 'pat' ? 42 : 60}" y="${pose === 'cheer' ? 24 : 26}" text-anchor="middle" font-family="Yomogi, sans-serif" font-size="19" font-weight="700" fill="#e2574c" stroke="#fff" stroke-width="4" paint-order="stroke">${esc(caption)}</text>` : ''}
    </svg></span>`;
}

// 書き起こしの注記を見た目に置き換える（Markdown の段階で、行・表のセル単位で）
function inline(md) {
  return md
    .split('\n')
    .map((line) => {
      for (const m of ['（印）', '〔印〕', '㊞']) if (line.includes(m)) line = line.replace(m, sealAfterName(line, m));
      return line
        .replace(/〔印影：([^〕]*)〕/g, (_, d) => stamp(`印影：${d}`))
        .replace(/（指印）/g, '<span class="inkan finger" title="指印" role="img" aria-label="指印"></span>')
        .replace(/〔斜線〕/g, '<span class="slash" title="斜線" role="img" aria-label="斜線"></span>')
        .replace(/〔抹消〕/g, '<span class="erased" title="線で消した部分" role="img" aria-label="線で消した部分"></span>')
        .replace(/〔手書き〕([^|\n]*)/g, (_, t) => `<span class="hw">${t}</span>`)
        .replace(/〔(欄外[^〕]*)〕([^|\n]*)/g, (_, k, t) => `<span class="margin-note" title="${esc(k)}">${t || esc(k)}</span>`)
        .replace(/［スタンプ(?:：([^］]*))?］/g, (_, d) => sticker(d ?? ''))
        .replace(/〔([^〕]+)〕/g, (_, t) => `<span class="anno">〔${esc(t)}〕</span>`);
    })
    .join('\n');
}

// メッセージ履歴：「2025/09/25（木）」の日付行と「19:52　遼：本文」の行を、チャット画面の印刷のように並べる
// 但し書きにある「相手の表示名」（other）を左側、それ以外（端末の持ち主）を右側に置く
function chat(md, marked, other) {
  const out = [];
  let rest = [];
  const flush = () => rest.length && (out.push(marked.parse(inline(rest.join('\n')), { breaks: true })), (rest = []));
  for (const line of md.split('\n')) {
    const date = line.match(/^(\d{4}\/\d{2}\/\d{2}（.）)\s*$/);
    const msg = line.match(/^(\d{1,2}:\d{2})[\s　]+([^：]+)：(.*)$/);
    if (line.trim() === '---') continue;
    if (date) {
      flush();
      out.push(`<div class="chat-date">${esc(date[1])}</div>`);
    } else if (msg) {
      flush();
      const [, time, who, body] = msg;
      const mine = other ? who !== other : false;
      out.push(`<div class="chat-row ${mine ? 'mine' : 'theirs'}">
        ${mine ? '' : `<span class="chat-name">${esc(who)}</span>`}
        <span class="${/^［スタンプ[^］]*］$/.test(body.trim()) ? 'chat-sticker' : 'chat-bubble'}">${inline(esc(body))}</span><span class="chat-time">${esc(time)}</span></div>`);
    } else {
      rest.push(line);
    }
  }
  flush();
  return out.join('\n');
}

// メール：「---」で区切られた 1 通ずつを、メールソフトから印刷したような体裁にする。
// インターネットヘッダー（``` で囲んだ部分）は折りたたんでおき、開くと読める
const MAIL_FIELD = /^(日時|From|To|CC|Cc|件名|Date|Subject)\s*[：:]\s?(.*)$/;
const FIELD_LABEL = { 日時: '日時', Date: '日時', From: '差出人', To: '宛先', CC: 'CC', Cc: 'CC', 件名: '件名', Subject: '件名' };

function mail(md, marked) {
  const [intro, ...messages] = md.split(/\n---\n/);
  const out = [intro.trim() ? `<div class="mail-intro">${marked.parse(inline(intro), { breaks: true })}</div>` : ''];
  for (const raw of messages) {
    const headerBlock = raw.match(/```\n?([\s\S]*?)```/)?.[1];
    const lines = raw.replace(/```[\s\S]*?```/, '').split('\n');
    const label = [];
    const fields = [];
    const body = [];
    let stage = 'label';
    for (const line of lines) {
      const f = line.match(MAIL_FIELD);
      if (stage !== 'body' && f) {
        stage = 'fields';
        fields.push([FIELD_LABEL[f[1]], f[2]]);
      } else if (stage === 'fields' && /^本文\s*[：:]\s*$/.test(line)) {
        stage = 'body';
      } else if (stage === 'fields' && line.trim() === '' && fields.length) {
        stage = 'body';
      } else if (stage === 'label') {
        if (line.trim()) label.push(line);
      } else {
        body.push(line);
      }
    }
    if (!fields.length) {
      out.push(marked.parse(inline(raw), { breaks: true }));
      continue;
    }
    out.push(`<article class="mail">
      ${label.length ? `<div class="mail-label">${esc(label.join(' '))}</div>` : ''}
      <table class="mail-fields">${fields
        .filter(([, v]) => v.trim())
        .map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`)
        .join('')}</table>
      ${headerBlock ? `<details class="mail-header"><summary>インターネットヘッダー</summary><pre>${esc(headerBlock.trim())}</pre></details>` : ''}
      <div class="mail-body">${esc(body.join('\n').trim())}</div>
    </article>`);
  }
  return out.join('\n');
}

// 先頭の「【証拠番号】題名」と書き起こしの但し書きを、紙の外の見出しに分ける
function splitHeader(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const title = lines[0].startsWith('【') ? lines.shift() : '';
  while (lines[0]?.trim() === '') lines.shift();
  const note = /^（※?.*(書き起こ|テキストに起こ|書き写|写したもの)/.test(lines[0] ?? '') ? lines.shift() : '';
  return { title, note, body: lines.join('\n') };
}

export function renderDoc(el, md, kind, marked) {
  const layout = LAYOUTS[kind] ?? 'plain';
  const { title, note, body } = splitHeader(md);
  const other = md.match(/相手の表示名は「([^」]+)」/)?.[1];
  const html =
    layout === 'chat' ? chat(body, marked, other)
    : layout === 'mail' ? mail(body, marked)
    : marked.parse(inline(body), { breaks: true });
  el.className = `paper layout-${layout}`;
  el.innerHTML = `${title ? `<div class="paper-label">${esc(title)}</div>` : ''}
    ${note ? `<p class="transcription-note">${esc(note)}</p>` : ''}
    <div class="sheet">${html}</div>`;
  decorate(el.querySelector('.sheet'));
}

// 描いたあとの仕上げ：表題の中央寄せ、署名欄の右寄せ、印の欄の表の体裁
function decorate(sheet) {
  for (const p of sheet.querySelectorAll('p')) {
    const t = p.textContent.trim();
    if (/^[\p{Script=Han}ぁ-んァ-ヶ](　[\p{Script=Han}ぁ-んァ-ヶ]){2,}$/u.test(t)) p.classList.add('doc-title');
    if (p.querySelector('.inkan.finger') || /^前同日/.test(t)) p.classList.add('signature');
  }
  for (const table of sheet.querySelectorAll('table')) {
    if (table.querySelector('.inkan, .slash')) table.classList.add('stamp-table');
  }
  for (const td of sheet.querySelectorAll('td')) {
    if (td.querySelector('.slash')) td.classList.add('slashed');
    if (td.textContent.trim().length > 10) td.classList.add('wrap');
  }
  // 新聞記事：最初の段落が紙名と日付、次が見出し
  if (sheet.parentElement.classList.contains('layout-news')) {
    const [dateline, headline] = sheet.querySelectorAll(':scope > p');
    dateline?.classList.add('news-dateline');
    headline?.classList.add('news-headline');
  }
}
