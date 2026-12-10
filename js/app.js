// 온닥터 콕핏 화면 — 홈(문자 확인) · 목록 · 상세 · 넣기/고치기 · 카드 설정 · 로그인
import { parseAll } from './parse.js';
import { matchSms, merchantKey } from './match.js';
import { makeStore } from './store.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BUSINESSES = ['온닥터', '온닥터 파트너스', '엠디베라', '닥터쁘띠', '닥터멜락신', '확인 전'];
const ISSUERS = ['KB국민', '신한', '삼성', '현대', '롯데', '하나', '우리', 'BC', 'NH농협', '카카오페이', '국민은행 이체', '기타'];
const CYCLES = { '1m': '매달', '6m': '6개월마다', '1y': '1년마다', '2y': '2년마다', usage: '쓰는 만큼(광고)' };
const CUR = { KRW: '원', USD: '달러', CNY: '위안', JPY: '엔', EUR: '유로' };
const RATE = { KRW: 1, USD: 1450, EUR: 1550, CNY: 200, JPY: 9.5 }; // '큰 돈' 기준 셈에만 쓰는 대략 환율
const BIG = 500000, SOON_DAYS = 14;
const ICON = {
  check: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
  warn: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/></svg>',
  chev: '<svg class="chev" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  down: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9l7 7 7-7"/></svg>',
  back: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  image: '<svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/></svg>',
};

const S = { store: null, me: null, data: null, biz: localStorage.getItem('cockpit-biz') || '', result: null, busy: false, paste: false, listFilter: 'all' };
const today = () => { const d = window.COCKPIT_FAKE && window.COCKPIT_FAKE.today ? new Date(window.COCKPIT_FAKE.today) : new Date(); d.setHours(0, 0, 0, 0); return d; };
const canEdit = () => S.me && (S.me.role === 'support' || S.me.role === 'admin');

// ---------- 글자 모양 ----------
function money(n, cur = 'KRW', approx = false) {
  if (n == null || n === '') return '확인 전';
  const v = Number(n);
  if (cur === 'KRW' || cur === 'JPY') return (approx ? '약 ' : '') + Math.round(v).toLocaleString('ko-KR') + CUR[cur];
  return (approx ? '약 ' : '') + v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) + CUR[cur];
}
function man(v) { // 387만 원
  if (v < 10000) return Math.round(v).toLocaleString('ko-KR') + '원';
  const m = v / 10000; return (m >= 100 ? Math.round(m).toLocaleString('ko-KR') : (Math.round(m * 10) / 10).toLocaleString('ko-KR')) + '만 원';
}
const WD = ['일', '월', '화', '수', '목', '금', '토'];
function dayText(iso, time) {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  let s = `${d.getMonth() + 1}월 ${d.getDate()}일(${WD[d.getDay()]})`;
  if (time) { const [h, m] = time.split(':').map(Number); s += ` ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(m).padStart(2, '0')}`; }
  return s;
}
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const toKRW = p => p.amount == null ? null : +p.amount * (RATE[p.currency] || 0);

// ---------- 데이터 모양 맞추기 ----------
const forMatch = p => ({ ...p, kind: p.cycle === 'usage' ? 'usage' : 'fixed', day: p.pay_day });
const checkForMatch = c => ({ date: c.paid_date, time: c.paid_time, sub_id: c.payment_id, card_id: c.card_id, amount: c.amount == null ? null : +c.amount, currency: c.currency, status: c.status });
const cardName = id => { const c = S.data.cards.find(x => x.id === id); return c ? `${c.issuer} · ${c.alias}` : null; };
const visible = () => S.data.payments.filter(p => !S.biz || p.business === S.biz);

// 다음 결제일: 매달은 결제일로 셈, 나머지는 적어 둔 날
function nextDate(p, from = today()) {
  if (!p.active) return null;
  if (p.cycle === '1m' && p.pay_day) {
    const y = from.getFullYear(), m = from.getMonth();
    const last = new Date(y, m + 1, 0).getDate();
    let d = new Date(y, m, Math.min(p.pay_day, last));
    if (d < from) { const l2 = new Date(y, m + 2, 0).getDate(); d = new Date(y, m + 1, Math.min(p.pay_day, l2)); }
    return d;
  }
  if (!p.next_date) return null;
  // 6개월·1년·2년: 적어 둔 날이 지났으면 주기만큼 넘겨 셈(자동 갱신으로 봄 — 해지했으면 '끝났어요'로)
  const step = { '6m': 6, '1y': 12, '2y': 24 }[p.cycle] || 0;
  const base = new Date(p.next_date + 'T00:00:00'), day = base.getDate();
  let d = base, i = 0;
  while (step && d < from && i < 400) { i++; const t = new Date(base.getFullYear(), base.getMonth() + step * i, 1); d = new Date(t.getFullYear(), t.getMonth(), Math.min(day, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate())); }
  return d;
}

// ---------- 그리기 틀 ----------
function shell(title, body, { tab = '', back = '' } = {}) {
  const head = back
    ? `<button type="button" class="back" data-go="${back}">${ICON.back}<span>뒤로</span></button><span class="brand">${esc(title)}</span><span style="width:48px"></span>`
    : `<span class="brand">온닥터 콕핏</span><button type="button" class="business" data-act="biz">${esc(S.biz || '전체 사업자')}${ICON.down}</button>`;
  const t = (k, label, svg) => `<button type="button" class="tab" data-go="${k}" ${tab === k ? 'aria-current="page"' : ''}>${svg}<span>${label}</span></button>`;
  $('#app').innerHTML = `<div class="app">
    <header class="header">${head}</header>
    <main class="content" id="main" tabindex="-1">${body}</main>
    <nav class="tabbar" aria-label="주 메뉴">
      ${t('#/', '홈', '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11l8-7 8 7v9H4z"/></svg>')}
      ${t('#/list', '목록', '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M5 12h14M5 17h14"/></svg>')}
      ${t('#/new', '넣기', '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>')}
      <span class="tab off" aria-disabled="true"><span>마케팅</span><span>준비 중</span></span>
    </nav></div>`;
}
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2400); }

// ---------- 홈 ----------
function homeNumbers() {
  const t = today(), y = t.getFullYear(), m = t.getMonth();
  const end = new Date(y, m + 1, 0);
  let krw = 0, hasAds = false; const other = {}, unknown = [];
  const add = p => { if (p.currency === 'KRW') krw += +p.amount; else other[p.currency] = (other[p.currency] || 0) + +p.amount; };
  for (const p of visible().filter(p => p.active)) {
    if (p.cycle === 'usage') { hasAds = true; continue; }
    const d = p.cycle === '1m' ? (p.pay_day ? new Date(y, m, Math.min(p.pay_day, end.getDate())) : null) : nextDate(p, new Date(y, m, 1));
    if (p.cycle === '1m' && !p.pay_day) { if (p.amount == null) unknown.push(p); else add(p); continue; }
    if (!d || d.getFullYear() !== y || d.getMonth() !== m) continue;
    if (p.amount == null) { unknown.push(p); continue; }
    add(p);
  }
  const limit = new Date(t); limit.setDate(limit.getDate() + SOON_DAYS);
  const soon = visible().filter(p => p.cycle !== 'usage').map(p => ({ p, d: nextDate(p) }))
    .filter(x => x.d && x.d >= t && x.d <= limit && (toKRW(x.p) || 0) >= BIG).sort((a, b) => a.d - b.d);
  const needs = visible().filter(p => p.active && p.needs_check).length;
  const asked = S.data.checks.filter(c => c.asked_at && !c.answer).length;
  return { month: m + 1, krw, other, hasAds, unknown, soon, needs, asked };
}

function checkPanel() {
  if (S.busy) return `<section class="panel"><h1>문자로 온 결제 확인</h1><div class="busy" role="status"><span class="spin"></span>${esc(S.busy)}</div></section>`;
  if (S.result) return resultPanel(S.result);
  return `<section class="panel">
    <h1>문자로 온 결제 확인</h1>
    <button type="button" class="drop" data-act="pick">${ICON.image}<strong>눌러서 이미지를 추가하세요</strong><span class="sub">결제 문자 캡처를 고르면 무슨 결제인지 알려 드려요</span></button>
    <input type="file" id="pick" accept="image/*" hidden>
    <div class="paste">${S.paste
      ? `<label for="pasteText" class="sub">문자 글자를 붙여 넣으세요</label><textarea id="pasteText" placeholder="KB국민카드 … 승인"></textarea><button type="button" class="primary" data-act="pasteGo">확인</button>`
      : `<button type="button" class="link" data-act="paste">글자로 붙여넣기</button>`}</div>
  </section>`;
}

function resultPanel(R) {
  const p = R.parsed, sub = R.sub;
  const amt = p.amount != null ? money(p.amount, p.currency) : '';
  const head = `<div class="result-heading"><h1>문자로 온 결제 확인</h1><button type="button" class="link" data-act="clear">지우기</button></div>
    <div class="received"><p class="received-name">${amt ? `<span class="amount">${esc(amt)}</span> · ` : ''}${esc(p.merchant || '찍힌 이름 없음')}${!amt && p.country ? ' · ' + esc(p.country) : ''}</p>
    <p class="sub">${esc(dayText(p.date, p.time))}${amt && p.country ? ' · ' + esc(p.country) : ''}</p></div>`;
  const cardTxt = R.card ? cardName(R.card.id) : (p.hadLast4 ? `${p.issuer || ''} · 끝 네 자리를 안 넣은 카드`.replace(/^ · /, '') : (p.issuer || '확인 전'));
  const fact = (k, v, unknown) => `<div class="fact"><dt>${k}</dt><dd${unknown ? ' class="unknown"' : ''}>${esc(v)}</dd></div>`;
  const more = R.count > 1 ? `<p class="sub more-msgs">캡처에 결제 문자가 ${R.count}통 있어요 — 맨 아래 것을 보여 드려요</p>` : '';
  const askBtn = (label) => R.check && R.check.asked_at
    ? `<p class="done-line">${ICON.check}물어봤어요. 답이 오면 여기에 보여요.</p>`
    : `<button type="button" class="primary result-action" data-act="ask">${label}</button>`;

  if (R.state === 'rejected') {
    const what = sub ? sub.name : (R.hint || p.merchant);
    return `<section class="panel">${head}
      <p class="verdict alert">${ICON.warn}결제가 안 됐어요</p>
      <h2 class="result-name alert">${esc(p.reason ? p.reason.replace('한도초과', '한도 초과') + '로 거절됨' : '거절됨')}</h2>
      <p class="explanation">${esc(what)} 결제가 거절됐어요. 돈은 나가지 않았어요.</p>
      <dl class="facts">${fact('어디', what)}${fact('카드', cardTxt, !R.card)}</dl>
      ${askBtn('경영지원에 알리기')}${more}</section>`;
  }
  if (R.state === 'unknown') {
    return `<section class="panel">${head}
      <p class="verdict alert">${ICON.warn}앱에 없는 결제</p>
      <h2 class="result-name alert">모르는 결제예요</h2>
      <p class="explanation">앱에 적어 둔 결제 중에 맞는 게 없어요.${R.hint ? ` 찍힌 이름으로 보면 ${esc(R.hint)}예요.` : ''}</p>
      <dl class="facts">${fact('카드', cardTxt, !R.card)}</dl>
      ${canEdit() ? `<button type="button" class="primary result-action" data-act="newFrom">이 문자로 새 결제 넣기</button>` : askBtn('경영지원에 물어보기')}${more}</section>`;
  }
  // 찾았어요 · 여러 번째 · 비슷해요
  const monthChecks = S.data.checks.filter(c => c.payment_id === sub.id && c.status === '승인' && c.paid_date && c.paid_date.slice(0, 7) === (p.date || '').slice(0, 7) && (!R.card || c.card_id === R.card.id));
  const monthSum = monthChecks.reduce((s, c) => s + (+c.amount || 0), 0);
  const usual = sub.cycle === 'usage'
    ? (R.range ? `약 ${money(R.range.min, sub.currency)}~${money(R.range.max, sub.currency)}` : '확인 전')
    : money(sub.amount, sub.currency, sub.approx);
  let mid = '';
  if (R.state === 'repeat') {
    mid = `<p class="repeat-label">${p.date === iso(today()) ? '오늘' : '이날'} ${R.nth}번째${sub.cycle === 'usage' ? ` · ${esc(sub.name.replace(/ 광고$/, ''))} 결제 기준액 청구` : ''}</p>
      <p class="explanation">${sub.cycle === 'usage' ? `광고비가 기준액(${esc(money(p.amount, p.currency))})만큼 찰 때마다 한 번씩 결제돼서 같은 금액이 여러 번 와요.` : '같은 금액이 같은 날 여러 번 왔어요.'}</p>`;
  } else if (R.state === 'similar') {
    mid = `<p class="differ">그런데 ${esc(R.why)}</p>`;
  }
  const facts = (R.state === 'repeat'
    ? fact('이날 같은 금액', `${R.times.length}번 · 합계 ${money(R.dayTotal, p.currency)}`) + fact('온 시각', R.times.map(t => dayText(p.date, t).split(') ')[1]).join(', '))
    : '') + (R.state === 'similar' ? fact('이번 금액', money(p.amount, p.currency)) + fact('평소 한 번에', usual) : '')
    + fact('쓰는 곳', sub.team || '확인 전', !sub.team) + fact('누가 내나요', sub.business || '확인 전', !sub.business || sub.business === '확인 전')
    + fact('카드', cardTxt, !R.card)
    + (R.state !== 'repeat' && R.card && monthChecks.length > 0 ? fact('이번 달 이 카드로', `${monthChecks.length}번 · ${money(monthSum, p.currency)}`) : '')
    + (R.state === 'found' ? fact('평소 한 번에', usual, usual === '확인 전') : '');
  return `<section class="panel">${head}
    <p class="verdict">${ICON.check}찾았어요</p>
    <h2 class="result-name">${esc(sub.name)}</h2>${mid}
    ${R.state !== 'repeat' && sub.explain ? `<p class="explanation">${esc(sub.explain)}</p>` : ''}
    <dl class="facts">${facts}</dl>
    ${R.state === 'similar' ? askBtn('경영지원에 물어보기') : `<button type="button" class="outline result-action" data-go="#/p/${sub.id}">자세히 보기</button>`}${more}</section>`;
}

function renderHome() {
  const n = homeNumbers();
  const soon = n.soon[0];
  const days = soon ? Math.round((soon.d - today()) / 86400000) : 0;
  const plus = Object.entries(n.other).map(([c, v]) => `+ ${money(v, c)}`).concat(n.hasAds ? ['+ 광고비'] : []).join(' ');
  const body = checkPanel() + `
    <button type="button" class="summary" data-go="#/list">
      <span class="split"><span class="sub-label">${n.month}월에 나갈 돈</span><span class="sub">${today().getMonth() + 1}월 ${today().getDate()}일 기준</span></span>
      <span class="summary-total"><strong class="total amount">약 ${man(n.krw)}</strong><span class="plus">${esc(plus)}</span></span>
    </button>
    ${soon ? `<button type="button" class="row" data-go="${n.soon.length > 1 ? '#/list?f=soon' : '#/p/' + soon.p.id}">
      <span class="sub-label">${days === 0 ? '오늘' : days + '일 뒤'} 나갈 큰 돈${n.soon.length > 1 ? ` 외 ${n.soon.length - 1}건` : ''}</span>
      <span class="split"><span class="row-label">${esc(soon.p.name)}</span><strong class="amount row-amount alert">${esc(soon.p.currency === 'KRW' ? man(+soon.p.amount) : money(soon.p.amount, soon.p.currency))}</strong></span></button>`
    : `<div class="row"><span class="sub-label">곧 나갈 큰 돈</span><span class="row-label">${SOON_DAYS}일 안에 ${man(BIG)} 넘는 결제 없어요</span></div>`}
    <button type="button" class="row" data-go="#/list?f=check">
      <span class="sub-label">확인 필요</span>
      <span class="split"><span class="row-label">${n.needs + n.unknown.filter(p => !p.needs_check).length}건${n.asked ? ` · 물어본 문자 ${n.asked}건` : ''}</span>${ICON.chev}</span></button>
    ${S.store.mode === 'demo' ? '<p class="note">시험판 · 예시 데이터예요(진짜 결제 아님)</p>' : ''}`;
  shell('', body, { tab: '#/' });
}

// ---------- 문자 확인 ----------
async function checkText(text, count) {
  try { await checkTextInner(text, count); }
  catch (e) { S.busy = false; render(); toast('확인하지 못했어요: ' + e.message); }
}
async function checkTextInner(text, count) {
  const all = parseAll(text, today());
  if (!all.length) { S.busy = false; S.result = null; render(); toast('결제 문자를 못 찾았어요. 문자가 잘 보이게 다시 캡처하거나 글자로 붙여 넣어 주세요'); return; }
  const subs = S.data.payments.filter(p => p.active).map(forMatch);
  let last = null;
  for (const p of all) { // 위에서부터 차례로 기록 → '이날 n번째'가 맞게 셈
    const cardId = await S.store.findCard(p.issuer, p.last4);
    const cards = cardId ? [{ ...S.data.cards.find(c => c.id === cardId), last4: p.last4 }] : [];
    const R = matchSms(p, { subs, cards, checks: S.data.checks.map(checkForMatch) });
    if (R.sub) R.sub = S.data.payments.find(x => x.id === R.sub.id);
    const r = R.record;
    R.check = await S.store.addCheck({ paid_date: r.date, paid_time: r.time, merchant: r.merchant, amount: r.amount, currency: r.currency, country: r.country, status: r.status, card_id: r.card_id, payment_id: r.sub_id, state: r.state });
    if (!S.data.checks.some(c => c.id === R.check.id)) S.data.checks.unshift(R.check);
    p.hadLast4 = !!p.last4; p.last4 = null; // 끝 네 자리는 여기서 버림
    last = R;
  }
  last.count = count || all.length;
  S.result = last; S.busy = false; S.paste = false; render();
}

async function onImage(file) {
  if (!file) return;
  S.busy = '사진에서 글자를 읽고 있어요'; S.result = null; render();
  try {
    const { readImage } = await import('./ocr.js');
    const text = await readImage(file);
    await checkText(text);
  } catch (e) { S.busy = false; render(); toast('읽지 못했어요: ' + e.message); }
}

// ---------- 목록 ----------
function renderList(q) {
  const f = new URLSearchParams(q).get('f') || S.listFilter;
  S.listFilter = f;
  const t = today(), limit = new Date(t); limit.setDate(limit.getDate() + SOON_DAYS);
  let rows = visible().map(p => ({ p, d: nextDate(p) }));
  if (f === 'check') rows = rows.filter(x => x.p.active && (x.p.needs_check || x.p.amount == null));
  else if (f === 'soon') rows = rows.filter(x => x.d && x.d >= t && x.d <= limit && (toKRW(x.p) || 0) >= BIG);
  else if (f === 'ended') rows = rows.filter(x => !x.p.active);
  else rows = rows.filter(x => x.p.active);
  const groups = [['1m', '매달'], ['long', '1년 · 6개월 · 2년'], ['usage', '쓰는 만큼(광고)']];
  const chip = (k, label) => `<button type="button" class="chip" data-filter="${k}" aria-pressed="${f === k}">${label}</button>`;
  let body = `<div class="chips">${chip('all', '전체')}${chip('soon', '곧 나갈 큰 돈')}${chip('check', '확인 필요')}${chip('ended', '끝난 것')}</div>`;
  for (const [g, label] of groups) {
    const list = rows.filter(x => g === 'long' ? ['6m', '1y', '2y'].includes(x.p.cycle) : x.p.cycle === g)
      .sort((a, b) => (a.d ? a.d - 0 : 9e15) - (b.d ? b.d - 0 : 9e15));
    if (!list.length) continue;
    body += `<h2 class="group-title">${label} <span class="sub">${list.length}건</span></h2>` + list.map(({ p, d }) => `
      <button type="button" class="row" data-go="#/p/${p.id}">
        <span class="split"><span class="row-label">${esc(p.name)}${p.needs_check ? '<span class="check-mark">확인 필요</span>' : ''}</span>
        <strong class="amount row-amount">${p.cycle === 'usage' ? (p.usual_max ? '한 번 ' + money(p.usual_max, p.currency).replace(/^/, '~') : '쓰는 만큼') : esc(money(p.amount, p.currency, p.approx))}</strong></span>
        <span class="split row-meta"><span class="sub">${esc([p.team, p.business !== '확인 전' ? p.business : ''].filter(Boolean).join(' · ') || '쓰는 곳 확인 전')}</span>
        <span class="sub amount">${d ? esc(dayText(iso(d))) : (p.cycle === 'usage' ? '' : '날짜 확인 전')}</span></span>
      </button>`).join('');
  }
  if (!rows.length) body += `<p class="note">여기에 맞는 결제가 없어요.</p>`;
  body += canEdit() ? `<div style="margin:24px 16px 0"><button type="button" class="outline" data-go="#/cards">카드 · 결제 수단 설정</button></div>` : '';
  body += S.store.mode === 'demo'
    ? `<p class="note">시험판이에요 — 예시 데이터이고, 넣고 고친 것은 이 폰 안에만 저장돼요.</p><div style="margin:4px 16px 0"><button type="button" class="link" data-act="resetDemo">예시 데이터 처음으로 되돌리기</button></div>`
    : `<div style="margin:12px 16px 0"><button type="button" class="link" data-act="logout">${esc(S.me.name)} · 로그아웃</button></div>`;
  shell('', body, { tab: '#/list' });
}

// ---------- 상세 ----------
async function renderDetail(id) {
  const p = S.data.payments.find(x => x.id === id);
  if (!p) return go('#/list');
  const d = nextDate(p);
  const fact = (k, v, unknown) => `<div class="fact"><dt>${k}</dt><dd${unknown ? ' class="unknown"' : ''}>${esc(v)}</dd></div>`;
  const checks = S.data.checks.filter(c => c.payment_id === id).slice(0, 5);
  let body = `<div class="detail">
    <h1 class="result-name">${esc(p.name)}${p.needs_check ? '<span class="check-mark">확인 필요</span>' : ''}</h1>
    ${p.explain ? `<p class="explanation">${esc(p.explain)}</p>` : ''}
    <dl class="facts">
      ${fact('금액', p.cycle === 'usage' ? (p.usual_min != null ? `한 번 ${money(p.usual_min, p.currency)}~${money(p.usual_max, p.currency)}` : '쓰는 만큼') : money(p.amount, p.currency, p.approx), p.amount == null && p.cycle !== 'usage')}
      ${fact('얼마나 자주', CYCLES[p.cycle])}
      ${p.cycle !== 'usage' ? fact('다음 결제', d ? dayText(iso(d)) : '확인 전', !d) : ''}
      ${fact('쓰는 곳', p.team || '확인 전', !p.team)}
      ${fact('누가 내나요', p.business, p.business === '확인 전')}
      ${fact('결제 수단', (p.card_ids || []).map(cardName).filter(Boolean).join(', ') || '확인 전', !(p.card_ids || []).length)}
      ${fact('문자에 찍히는 이름', (p.aliases || []).join(', ') || '없음', !(p.aliases || []).length)}
      ${p.memo ? fact('메모', p.memo) : ''}
      ${!p.active ? fact('상태', '끝남' + (p.ended_on ? ` (${dayText(p.ended_on)})` : '')) : ''}
    </dl>
    <button type="button" class="primary result-action" data-go="#/edit/${p.id}">고치기</button>
    ${checks.length ? `<h2 class="group-title" style="margin:24px 0 0">최근 문자</h2>` + checks.map(c => `<div class="log"><span class="split"><span>${esc(dayText(c.paid_date, c.paid_time))}</span><strong class="amount">${esc(money(c.amount, c.currency))}</strong></span></div>`).join('') : ''}
    <section class="logs" id="logs"><h2 class="group-title" style="margin:0">고친 기록</h2><p class="sub">불러오는 중…</p></section>
  </div>`;
  shell(p.name, body, { tab: '#/list', back: '#/list' });
  const logs = await S.store.logs(id);
  const LABEL = { name: '이름', amount: '금액', currency: '통화', pay_day: '결제일', next_date: '다음 결제', cycle: '주기', team: '쓰는 곳', business: '누가 내나', memo: '메모', needs_check: '확인 필요', active: '쓰는 중', aliases: '찍히는 이름', card_ids: '결제 수단', usual_min: '평소 최소', usual_max: '평소 최대', approx: '약', explain: '풀이', ended_on: '끝난 날' };
  const show = (k, v) => v == null || v === '' ? '빈칸' : k === 'card_ids' ? (v || []).map(cardName).join(', ') || '없음' : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? '예' : '아니오') : String(v);
  $('#logs').innerHTML = `<h2 class="group-title" style="margin:0">고친 기록</h2>` + (logs.length ? logs.map(l => {
    const when = new Date(l.at); const whenTxt = `${when.getMonth() + 1}월 ${when.getDate()}일 ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`;
    let diff = '';
    if (l.action === '고치기' && l.before && l.after) diff = Object.keys(LABEL).filter(k => JSON.stringify(l.before[k]) !== JSON.stringify(l.after[k])).map(k => `${LABEL[k]}: ${esc(show(k, l.before[k]))} → ${esc(show(k, l.after[k]))}`).join('<br>');
    return `<div class="log"><span class="split"><strong>${esc(l.who)} · ${esc(l.action)}</strong><span class="sub">${whenTxt}</span></span>${diff ? `<p class="log-diff">${diff}</p>` : ''}
      ${l.action === '고치기' && diff ? `<button type="button" class="link" data-undo="${l.id}">고치기 전으로 되돌리기</button>` : ''}</div>`;
  }).join('') : '<p class="sub">아직 없어요</p>');
  $('#logs').onclick = async e => {
    const b = e.target.closest('[data-undo]'); if (!b) return;
    const l = logs.find(x => String(x.id) === b.dataset.undo);
    if (!confirm('고치기 전 값으로 되돌릴까요?')) return;
    const back = { id }; for (const k of Object.keys(LABEL)) if (JSON.stringify(l.before[k]) !== JSON.stringify(l.after[k])) back[k] = l.before[k];
    await saveAndReload(() => S.store.savePayment(back)); toast('되돌렸어요'); renderDetail(id);
  };
}

// ---------- 넣기 / 고치기 ----------
function renderForm(id, prefill) {
  const p = id ? S.data.payments.find(x => x.id === id) : { name: '', aliases: [], cycle: '1m', currency: 'KRW', business: '확인 전', card_ids: [], active: true, needs_check: false, approx: false, ...(prefill || {}) };
  if (!p) return go('#/list');
  const opt = (list, v) => list.map(x => Array.isArray(x) ? `<option value="${x[0]}" ${x[0] === v ? 'selected' : ''}>${x[1]}</option>` : `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const cards = S.data.cards.filter(c => c.active || (p.card_ids || []).includes(c.id));
  const body = `<form class="form" id="pform" novalidate>
    <h1>${id ? '결제 고치기' : '새 결제 넣기'}</h1>
    <div class="field"><label for="f_name">이름 <span class="required">(꼭)</span></label><input class="control" id="f_name" name="name" required value="${esc(p.name)}" placeholder="예: 슬랙 Pro"></div>
    <div class="field"><label for="f_aliases">문자에 찍히는 이름</label><input class="control" id="f_aliases" name="aliases" value="${esc((p.aliases || []).join(', '))}" placeholder="예: FACEBK, TIKTOK ADS"><p class="sub" style="margin-top:6px">여러 개면 쉼표로 · 카드 문자에 나오는 영어 이름 앞부분</p></div>
    <div class="field"><label for="f_explain">한 줄 풀이</label><input class="control" id="f_explain" name="explain" value="${esc(p.explain || '')}" placeholder="예: 직원 메신저 요금이에요"></div>
    <div class="pair">
      <div class="field"><label for="f_team">쓰는 팀</label><input class="control" id="f_team" name="team" value="${esc(p.team || '')}" placeholder="예: 디자인"></div>
      <div class="field"><label for="f_biz">누가 내나(사업자)</label><select class="control" id="f_biz" name="business">${opt(BUSINESSES, p.business)}</select></div>
    </div>
    <div class="field"><span class="field-label">결제 수단</span><div class="checks">${cards.length ? cards.map(c => `<label class="check-line"><input type="checkbox" name="card_ids" value="${c.id}" ${(p.card_ids || []).includes(c.id) ? 'checked' : ''}>${esc(c.issuer + ' · ' + c.alias)}</label>`).join('') : '<p class="sub">카드 설정에서 먼저 넣어 주세요</p>'}</div></div>
    <div class="pair">
      <div class="field"><label for="f_cycle">주기</label><select class="control" id="f_cycle" name="cycle">${opt(Object.entries(CYCLES), p.cycle)}</select></div>
      <div class="field" id="w_day"><label for="f_day">매달 결제일</label><input class="control" id="f_day" name="pay_day" type="number" inputmode="numeric" min="1" max="31" value="${esc(p.pay_day ?? '')}" placeholder="예: 3"></div>
      <div class="field" id="w_next"><label for="f_next">다음 결제일</label><input class="control" id="f_next" name="next_date" type="date" value="${esc(p.next_date || '')}"></div>
    </div>
    <div class="field" id="w_amount"><label for="f_amount">금액</label><div class="money"><input class="control" id="f_amount" name="amount" inputmode="decimal" value="${esc(p.amount ?? '')}" placeholder="모르면 비움"><select class="control" name="currency" aria-label="통화">${opt(Object.entries(CUR), p.currency)}</select></div>
      <label class="check-line"><input type="checkbox" name="approx" ${p.approx ? 'checked' : ''}>대략 금액(달러 결제가 원화로 오는 등)</label></div>
    <div class="field" id="w_usual"><span class="field-label">평소 한 번 금액(광고)</span><div class="pair"><input class="control" name="usual_min" inputmode="decimal" aria-label="가장 적게" value="${esc(p.usual_min ?? '')}" placeholder="가장 적게"><input class="control" name="usual_max" inputmode="decimal" aria-label="가장 많이" value="${esc(p.usual_max ?? '')}" placeholder="가장 많이"></div></div>
    <div class="field"><label for="f_memo">메모</label><textarea class="control" id="f_memo" name="memo">${esc(p.memo || '')}</textarea></div>
    <label class="check-line"><input type="checkbox" name="needs_check" ${p.needs_check ? 'checked' : ''}>확인 필요(경영지원이 맞춰 볼 것)</label>
    ${id ? `<label class="check-line"><input type="checkbox" name="ended" ${p.active ? '' : 'checked'}>이 결제는 끝났어요(해지)</label>` : ''}
    <p class="error" id="ferr" hidden></p>
    <div class="save-bar"><button type="submit" class="primary">${id ? '고친 내용 저장' : '넣기'}</button></div>
  </form>`;
  shell(id ? '고치기' : '넣기', body, { tab: '#/new', back: id ? '#/p/' + id : '' });
  const f = $('#pform');
  const sync = () => { const c = f.cycle.value; $('#w_day').hidden = c !== '1m'; $('#w_next').hidden = c === '1m' || c === 'usage'; $('#w_usual').hidden = c !== 'usage'; $('#w_amount').hidden = c === 'usage'; };
  f.cycle.onchange = sync; sync();
  f.onsubmit = async e => {
    e.preventDefault();
    const num = v => v === '' || v == null ? null : Number(String(v).replace(/[,\s원$]/g, ''));
    const row = {
      ...(id ? { id } : {}),
      name: f.name.value.trim(), aliases: f.aliases.value.split(/[,\n]/).map(s => s.trim()).filter(Boolean),
      explain: f.explain.value.trim() || null, team: f.team.value.trim() || null, business: f.business.value,
      card_ids: [...f.querySelectorAll('[name=card_ids]:checked')].map(x => x.value), cycle: f.cycle.value,
      pay_day: f.cycle.value === '1m' ? num(f.pay_day.value) : null, next_date: ['6m', '1y', '2y'].includes(f.cycle.value) ? (f.next_date.value || null) : null,
      amount: f.cycle.value === 'usage' ? null : num(f.amount.value), currency: f.currency.value, approx: f.approx.checked,
      usual_min: f.cycle.value === 'usage' ? num(f.usual_min.value) : null, usual_max: f.cycle.value === 'usage' ? num(f.usual_max.value) : null,
      memo: f.memo.value.trim() || null, needs_check: f.needs_check.checked,
    };
    if (id) { row.active = !f.ended.checked; if (!row.active && p.active) row.ended_on = iso(today()); if (row.active) row.ended_on = null; }
    const err = !row.name ? '이름을 넣어 주세요' : (row.pay_day != null && (row.pay_day < 1 || row.pay_day > 31 || !Number.isInteger(row.pay_day))) ? '결제일은 1~31' : [row.amount, row.usual_min, row.usual_max].some(v => v != null && (isNaN(v) || v < 0)) ? '금액은 숫자로 넣어 주세요' : '';
    if (err) { $('#ferr').textContent = err; $('#ferr').hidden = false; return; }
    const saved = await saveAndReload(() => S.store.savePayment(row));
    if (saved) { toast(id ? '고쳤어요' : '넣었어요'); go('#/p/' + saved.id); }
  };
}

// ---------- 카드 설정 ----------
function renderCards() {
  const body = `<div class="detail"><h1 style="margin-bottom:8px">카드 · 결제 수단</h1>
    <p class="sub">끝 네 자리는 문자와 맞추는 데만 써요. 넣은 뒤엔 화면에 다시 안 보여요.</p></div>` +
    S.data.cards.map(c => `<button type="button" class="row" data-go="#/card/${c.id}"><span class="split"><span class="row-label">${esc(c.issuer + ' · ' + c.alias)}${c.active ? '' : ' (안 씀)'}</span>${ICON.chev}</span>
      <span class="sub">${esc(c.business)} · 끝 네 자리 ${S.data.last4Set.includes(c.id) ? '넣음' : '<b class="alert">안 넣음</b>'}</span></button>`).join('') +
    `<div style="margin:16px"><button type="button" class="outline" data-go="#/card/new">카드 · 결제 수단 넣기</button></div>`;
  shell('카드 설정', body, { tab: '#/list', back: '#/list' });
}
function renderCardForm(id) {
  const c = id ? S.data.cards.find(x => x.id === id) : { issuer: 'KB국민', business: '확인 전', alias: '', purpose: '', active: true };
  if (!c) return go('#/cards');
  const has = id && S.data.last4Set.includes(id);
  const opt = (list, v) => list.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const body = `<form class="form" id="cform" novalidate><h1>${id ? '카드 고치기' : '카드 넣기'}</h1>
    <div class="pair"><div class="field"><label for="c_issuer">카드사</label><select class="control" id="c_issuer" name="issuer">${opt(ISSUERS, c.issuer)}</select></div>
    <div class="field"><label for="c_biz">사업자</label><select class="control" id="c_biz" name="business">${opt(BUSINESSES, c.business)}</select></div></div>
    <div class="field"><label for="c_alias">별칭 <span class="required">(꼭)</span></label><input class="control" id="c_alias" name="alias" value="${esc(c.alias)}" placeholder="예: 온닥터 고정지출"></div>
    <div class="field"><label for="c_purpose">용도</label><input class="control" id="c_purpose" name="purpose" value="${esc(c.purpose || '')}" placeholder="예: 구독 결제"></div>
    <div class="field"><label for="c_last4">끝 네 자리 ${has ? '(넣음)' : ''}</label><input class="control" id="c_last4" name="last4" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="${has ? '바꿀 때만 새로 입력' : '숫자 4자리'}">
      <p class="sub" style="margin-top:6px">문자에 찍히는 네 자리 — 저장하면 화면에 다시 안 보여요</p>${has ? '<label class="check-line"><input type="checkbox" name="clear4">끝 네 자리 지우기</label>' : ''}</div>
    ${id ? `<label class="check-line"><input type="checkbox" name="off" ${c.active ? '' : 'checked'}>이제 안 쓰는 카드</label>` : ''}
    <p class="error" id="cerr" hidden></p>
    <div class="save-bar"><button type="submit" class="primary">저장</button></div></form>`;
  shell(id ? '카드 고치기' : '카드 넣기', body, { tab: '#/list', back: '#/cards' });
  const f = $('#cform');
  f.onsubmit = async e => {
    e.preventDefault();
    const l4 = f.last4.value.trim();
    const err = !f.alias.value.trim() ? '별칭을 넣어 주세요' : (l4 && !/^\d{4}$/.test(l4)) ? '끝 네 자리는 숫자 4개' : '';
    if (err) { $('#cerr').textContent = err; $('#cerr').hidden = false; return; }
    const saved = await saveAndReload(async () => {
      const row = await S.store.saveCard({ ...(id ? { id } : {}), issuer: f.issuer.value, business: f.business.value, alias: f.alias.value.trim(), purpose: f.purpose.value.trim() || null, active: id ? !f.off.checked : true });
      if (l4) await S.store.setLast4(row.id, l4); else if (f.clear4 && f.clear4.checked) await S.store.setLast4(row.id, '');
      return row;
    });
    f.last4.value = '';
    if (saved) { toast('저장했어요'); go('#/cards'); }
  };
}

// ---------- 로그인 ----------
async function renderLogin() {
  const accounts = await S.store.accounts();
  $('#app').innerHTML = `<div class="login"><h1>온닥터 콕핏</h1><p class="sub" style="margin-top:8px">누구세요?</p>
    <div class="accounts">${accounts.map(a => `<button type="button" class="account" data-login="${esc(a.login_id)}">${esc(a.name)}</button>`).join('')}</div></div>`;
  $('#app').onclick = e => { const b = e.target.closest('[data-login]'); if (b) renderPin(b.dataset.login, b.textContent); };
}
function renderPin(loginId, name) {
  let pin = '';
  const draw = (msg = '') => {
    $('#app').innerHTML = `<div class="login"><button type="button" class="back" data-act="relogin">${ICON.back}<span>뒤로</span></button>
      <h1 style="margin-top:8px">${esc(name)}</h1><p class="sub">숫자 6자리를 눌러 주세요</p>
      <div class="pin-dots" aria-label="${pin.length}자리 입력">${[0, 1, 2, 3, 4, 5].map(i => `<span class="${i < pin.length ? 'on' : ''}"></span>`).join('')}</div>
      <p class="error" role="alert" ${msg ? '' : 'hidden'}>${esc(msg)}</p>
      <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => `<button type="button" class="key" data-k="${k}">${k}</button>`).join('')}<span></span><button type="button" class="key" data-k="0">0</button><button type="button" class="key" data-k="del" aria-label="지우기">←</button></div></div>`;
  };
  draw();
  $('#app').onclick = async e => {
    if (e.target.closest('[data-act=relogin]')) return renderLogin();
    const k = e.target.closest('[data-k]'); if (!k) return;
    pin = k.dataset.k === 'del' ? pin.slice(0, -1) : (pin + k.dataset.k).slice(0, 6);
    draw();
    if (pin.length < 6) return;
    const r = await S.store.login(loginId, pin).catch(err => ({ ok: false, reason: err.message }));
    if (r.ok) { $('#app').onclick = null; return start(); }
    pin = '';
    draw(r.reason === 'locked' ? `5번 틀려서 잠겼어요. ${Math.ceil((r.retry_seconds || 900) / 60)}분 뒤에 다시 해 주세요` : r.reason === 'wrong' ? `번호가 달라요${r.remaining != null ? ` (${r.remaining}번 더 틀리면 15분 잠김)` : ''}` : '로그인이 안 됐어요: ' + r.reason);
  };
}

// ---------- 공통 ----------
async function saveAndReload(fn) {
  try { const r = await fn(); S.data = await S.store.load(); return r; }
  catch (e) { toast('저장이 안 됐어요: ' + e.message); return null; }
}
function go(h) { if (location.hash === h) render(); else location.hash = h; }

function bizSheet() {
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-label="사업자 고르기"><h2>누가 내는 돈만 볼까요?</h2>
    ${['', ...BUSINESSES].map(b => `<button type="button" class="row" data-b="${esc(b)}" aria-pressed="${S.biz === b}">${esc(b || '전체 사업자')}</button>`).join('')}</div>`;
  bg.onclick = e => { const b = e.target.closest('[data-b]'); if (b) { S.biz = b.dataset.b; localStorage.setItem('cockpit-biz', S.biz); render(); } if (b || e.target === bg) bg.remove(); };
  document.body.appendChild(bg);
}

function render() {
  const h = location.hash || '#/';
  const [path, q = ''] = h.slice(1).split('?');
  window.scrollTo(0, 0);
  if (path === '/' || path === '') return renderHome();
  if (path === '/list') return renderList(q);
  if (path === '/new') { const pre = S.prefill; S.prefill = null; return renderForm(null, pre); }
  if (path === '/cards') return canEdit() ? renderCards() : go('#/list');
  let m;
  if ((m = path.match(/^\/p\/(.+)$/))) return renderDetail(m[1]);
  if ((m = path.match(/^\/edit\/(.+)$/))) return renderForm(m[1]);
  if ((m = path.match(/^\/card\/(.+)$/))) return canEdit() ? renderCardForm(m[1] === 'new' ? null : m[1]) : go('#/list');
  go('#/');
}

document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
  const fl = e.target.closest('[data-filter]'); if (fl) { go('#/list?f=' + fl.dataset.filter); return; }
  const a = e.target.closest('[data-act]'); if (!a || !S.me) return;
  const act = a.dataset.act;
  if (act === 'biz') bizSheet();
  if (act === 'pick') { import('./ocr.js').then(m => m.warmUp()); $('#pick').click(); }
  if (act === 'paste') { S.paste = true; render(); $('#pasteText') && $('#pasteText').focus(); }
  if (act === 'pasteGo') { const t = $('#pasteText').value; S.busy = '읽고 있어요'; render(); checkText(t); }
  if (act === 'clear') { S.result = null; render(); }
  if (act === 'ask' && S.result && S.result.check) { S.store.askCheck(S.result.check.id).then(() => { S.result.check.asked_at = new Date().toISOString(); const c = S.data.checks.find(x => x.id === S.result.check.id); if (c) c.asked_at = S.result.check.asked_at; render(); }); }
  if (act === 'newFrom' && S.result) {
    const p = S.result.parsed;
    S.prefill = { name: S.result.hint || p.merchant || '', aliases: [merchantKey(p.merchant) ? p.merchant.split('*')[0].replace(/^\([A-Z]{2}\)/, '').trim() : ''].filter(Boolean), amount: p.amount, currency: p.currency || 'KRW', card_ids: S.result.card ? [S.result.card.id] : [], needs_check: true };
    go('#/new');
  }
  if (act === 'resetDemo') { if (confirm('넣고 고친 것을 지우고 예시 데이터를 처음으로 되돌릴까요?')) { S.store.reset(); location.reload(); } }
  if (act === 'logout') { if (confirm('로그아웃할까요? 다음에 숫자 6자리를 다시 눌러야 해요')) S.store.logout().then(() => location.reload()); }
});
document.addEventListener('change', e => { if (e.target.id === 'pick') { const f = e.target.files[0]; e.target.value = ''; onImage(f); } });
window.addEventListener('hashchange', () => S.me && render());

// 공유로 받은 문자(서비스 워커가 잠깐 맡아 둔 것) → 읽고 바로 지움
async function takeShared() {
  if (!('caches' in window)) return null;
  const cache = await caches.open('cockpit-share');
  const [tRes, iRes] = await Promise.all([cache.match('shared-text'), cache.match('shared-image')]);
  await Promise.all([cache.delete('shared-text'), cache.delete('shared-image')]);
  if (iRes) return { image: await iRes.blob() };
  if (tRes) return { text: await tRes.text() };
  return null;
}

async function start() {
  const shared = await takeShared(); // 맡겨 둔 공유는 로그인 전이라도 먼저 꺼내 지움(메모리에만)
  S.store = makeStore();
  if (!S.store) { $('#app').innerHTML = '<div class="login"><h1>온닥터 콕핏</h1><p class="note">아직 연결 준비 중이에요.</p></div>'; return; }
  S.me = await S.store.session().catch(() => null);
  if (!S.me) return renderLogin();
  $('#app').onclick = null;
  S.data = await S.store.load();
  if (location.hash.startsWith('#/?shared') || new URLSearchParams(location.search).has('shared')) { history.replaceState(null, '', location.pathname + '#/'); }
  render();
  if (shared) shared.image ? onImage(shared.image) : (shared.text.trim() && (S.busy = '읽고 있어요', render(), checkText(shared.text)));
}
if ('serviceWorker' in navigator && !window.COCKPIT_FAKE) navigator.serviceWorker.register('./sw.js').catch(() => {});
start();
