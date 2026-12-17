// 온닥터 콕핏 화면 — 홈(문자 확인) · 목록 · 상세 · 넣기/고치기 · 카드 설정 · 광고 계정 · 로그인
import { parseAll } from './parse.js';
import { parseQuestion, findByQuestion } from './ask.js';
import { matchAds, adLine, adName, AD_PLATFORMS, AD_CHANNELS, channelPlatform } from './adMatch.js';
import * as Box from './secretBox.js';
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
const sv = (w, body, sw = 2.2, fill = 'none') => `<svg aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICON = {
  ring: (w = 30) => `<svg aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 30 30" fill="none"><path d="M15 3.5A11.5 11.5 0 1 0 26.5 15" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="15" cy="15" r="3.6" fill="#fff"/></svg>`,
  building: (w = 20) => sv(w, '<path d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h7A1.5 1.5 0 0 1 15 5.5V20M15 10h3.5a1.5 1.5 0 0 1 1.5 1.5V20M3.5 20h17M8.5 8h3M8.5 12h3M8.5 16h3"/>', 1.9),
  down: sv(18, '<path d="m6 9.5 6 6 6-6"/>', 2.4),
  chev: sv(22, '<path d="m9.5 6 6 6-6 6"/>', 2.4),
  back: sv(28, '<path d="m14.5 6-6 6 6 6"/>', 2.4),
  addImg: '<svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#0F1A30" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="13" height="13" rx="2.5"/><path d="m4 16 3.6-3.6a1 1 0 0 1 1.4 0L13 16.4"/><circle cx="12.5" cy="9.5" r="1.3"/><path d="M19.5 3v6M16.5 6h6"/></svg>',
  check: sv(20, '<path d="m5.5 12.5 4.2 4.2L18.5 8"/>', 2.6),
  x: sv(20, '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>', 2.2),
  warn: sv(20, '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.5"/>', 2.2),
  send: sv(22, '<path d="M20 4 9.5 14.5M20 4l-6.5 16-4-5.5L4 10.5z"/>', 2.1),
  plus: sv(22, '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>', 2.1),
  del: sv(32, '<path d="M9 6h10a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 18H9l-5.5-6z"/><path d="m11.5 9.5 5 5M16.5 9.5l-5 5"/>', 1.9),
  shield: sv(24, '<path d="M12 3.5 19 6v5.5c0 4.2-3 7.6-7 9-4-1.4-7-4.8-7-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>', 1.9),
  tabHome: on => on ? '<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24"><path fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/></svg>' : sv(26, '<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z"/>', 2.1),
  tabList: () => sv(26, '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".6"/><circle cx="4" cy="12" r=".6"/><circle cx="4" cy="18" r=".6"/>', 2.1),
  tabPlus: () => sv(26, '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>', 2.1),
};
// 서비스 로고(공식 파비콘 · logos/) — 결제 이름·찍히는 이름으로 고름, 없으면 건물 그림
const LOGOS = [['premiere', /PREMIERE|프리미어|영상 편집/], ['adobe', /ADOBE|어도비|디자인 프로그램/], ['meta', /FACEBK|FACEBOOK|META|메타|페이스북|인스타/], ['tiktok', /TIKTOK|틱톡/],
  ['slack', /SLACK|슬랙|메신저/], ['figma', /FIGMA|피그마|디자인 도구/], ['openai', /OPENAI|CHATGPT|챗GPT|AI 도구/], ['microsoft', /MICROSOFT|MSFT|오피스|OFFICE/], ['amazon', /AMZ|AMAZON|아마존/]];
function logoOf(...texts) { const s = texts.flat().filter(Boolean).join(' ').toUpperCase(); const hit = LOGOS.find(([, re]) => re.test(s)); return hit ? hit[0] : null; }
const logoTile = (key, big) => key ? `<span class="lt"><img src="logos/${key}.png" alt="" width="${big ? 34 : 30}" height="${big ? 34 : 30}"></span>` : `<span class="lt g">${ICON.building(big ? 28 : 24)}</span>`;
const payLogo = p => logoOf(p.aliases || [], p.name);

const S = { store: null, me: null, data: null, biz: localStorage.getItem('cockpit-biz') || '', result: null, busy: false, paste: false, listFilter: '1m', openEnded: false };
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
const cardName = id => { const c = S.data.cards.find(x => x.id === id); return c ? `${c.issuer} · ${c.alias}${c.last4 ? '\u00A0··' + c.last4 : ''}` : null; }; // 끝자리 = 12-10 사용자 '앱에 보이게'(계정 하나·대표 전용)
const visible = () => S.data.payments.filter(p => !S.biz || p.business === S.biz);
// 광고 계정 맞추기(요청서 12-11 B안) — 문자 기록 전체 ↔ 가져온 청구를 매번 다시 맞춤(저장 안 함, 청구가 늦게 들어와도 다음에 열면 맞춰짐)
const lastRun = (platform, okOnly) => (S.data.syncRuns || []).find(r => r.platform === platform && (!okOnly || r.ok)) || null;
const lastFetched = () => Object.fromEntries(Object.keys(AD_PLATFORMS).map(k => [k, (lastRun(k, true) || {}).at]).filter(x => x[1]));
const adResults = () => matchAds(S.data.checks, S.data.adCharges || [], S.data.adAccounts || [], lastFetched());
const agoText = at => { const m = Math.round((Date.now() - Date.parse(at)) / 60e3); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 48 * 60 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전`; };
function adText(r) { // 결과 화면 '광고 계정' 한 줄 → [글자, 확인 필요 여부]
  if (!r) return null;
  const who = a => `${adName(a)}${a.owner_name ? `(담당 ${a.owner_name})` : ''}`;
  if (r.state === 'matched') return [adLine(r.account), false];
  if (r.state === 'ambiguous') return [`확인 필요${r.why ? `(${r.why})` : ''} — 후보: ${r.candidates.map(who).join(', ')}`, true];
  if (r.state === 'waiting') return ['메타 결제 내역을 기다리는 중이에요(10분마다 가져와요)', true];
  if (r.state === 'none') return [`메타 결제 내역에 없어요 — 확인 필요${r.candidates.length ? ` · 이 카드를 쓰는 계정: ${r.candidates.map(who).join(', ')}` : ''}`, true];
  return (S.data.adAccounts || []).length ? ['메타 결제 내역 연결 전이에요', true] : ['광고 계정을 등록하면 어느 계정 결제인지 알려 드려요', true];
}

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


// ---------- 그리기 틀(디자인 B: 어두운 윗판 + 흰 판 + 아래 탭 3칸) ----------
// head: 'home'(로고 + 사업자 + 로그아웃) | { back: '#/…', backLabel, title, sub }
function shell(body, { tab = '', head = 'home', top = '' } = {}) {
  // 왼쪽 위 로고 = 홈 단추(홈에선 새로 불러오기, 다른 화면에선 홈으로)
  const homeBtn = `<button type="button" class="logo" data-act="home" aria-label="홈 — 홈에서 누르면 새로 불러와요">${ICON.ring()}온닥터 콕핏</button>`;
  const hd = head === 'home'
    ? `<header class="hd">${homeBtn}<div class="hd-r"><button type="button" class="biz" data-act="biz">${ICON.building(20)}${esc(S.biz || '전체 사업자')}${ICON.down}</button>${S.store.mode === 'demo' ? '' : '<button type="button" class="hd-out" data-act="logout">로그아웃</button>'}</div></header>`
    : `<header>${head.back ? `<button type="button" class="back" data-go="${head.back}">${ICON.back}<span>${esc(head.backLabel || '뒤로')}</span></button>` : `<div class="hd">${homeBtn}</div>`}
       <div class="hti">${head.titleHtml || `<h1>${esc(head.title)}</h1>`}${head.sub ? `<p>${esc(head.sub)}</p>` : ''}</div></header>`;
  const t = (k, label, svg) => `<button type="button" class="tab" data-go="${k}" ${tab === k ? 'aria-current="page"' : ''}>${svg}<span>${label}</span></button>`;
  $('#app').innerHTML = `<div class="app">${hd}${top}
    <main id="main" tabindex="-1">${body}</main>
    <nav class="tabbar" aria-label="주 메뉴">${t('#/', '홈', ICON.tabHome(tab === '#/'))}${t('#/list', '목록', ICON.tabList())}${t('#/new', '넣기', ICON.tabPlus())}</nav></div>`;
}
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2400); }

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
  return { month: m + 1, krw, other, hasAds, soon: soonList(), checkPays: checkList(), asked: askedList() };
}
const soonList = () => { const t = today(), limit = new Date(t); limit.setDate(limit.getDate() + SOON_DAYS);
  return visible().filter(p => p.cycle !== 'usage').map(p => ({ p, d: nextDate(p) })).filter(x => x.d && x.d >= t && x.d <= limit && (toKRW(x.p) || 0) >= BIG).sort((a, b) => a.d - b.d); };
const checkList = () => visible().filter(p => p.active && (p.needs_check || (p.amount == null && p.cycle !== 'usage')));
const askedList = () => S.data.checks.filter(c => c.asked_at && !c.answer && (!S.biz || ((p, k) => !p && !k || (p ? p.business : k.business) === S.biz)(S.data.payments.find(x => x.id === c.payment_id), S.data.cards.find(x => x.id === c.card_id))));

function topPanel() {
  if (S.busy) return `<p class="lab">문자로 온 결제 확인</p><div class="drop busy" role="status"><span class="spin"></span>${esc(S.busy)}</div>`;
  return `<p class="lab">문자로 온 결제 확인</p>
    <button type="button" class="drop" data-act="pick"><span class="o">${ICON.addImg}</span><span><b>눌러서 이미지를<br>추가하세요</b><span>결제 문자 캡처를 고르면 무슨 결제인지 알려 드려요</span></span></button>
    <input type="file" id="pick" accept="image/*" hidden>
    ${S.paste
      ? `<div class="paste-box"><label for="pasteText" class="lab">문자 글자를 붙여 넣거나, 궁금한 걸 써 주세요</label><textarea id="pasteText" placeholder="KB국민카드 … 승인&#10;또는: 12월 10일에 나간 3만 원 정도 뭐지?" style="margin-top:8px">${esc(S.pasteText || '')}</textarea>
         <div class="row2"><button type="button" class="outline-b w" data-act="pasteCancel">닫기</button><button type="button" class="cta w" data-act="pasteGo">확인</button></div></div>`
      : `<div class="paste-link"><button type="button" class="link-w" data-act="paste">글자로 붙여넣기</button></div>`}`;
}

// 질문으로 찾기 결과 — 후보는 눌러서 상세로
function askSheet(R) {
  const q = R.q;
  const ask = [q.date ? dayText(q.date) : '', q.amount != null ? money(q.amount, q.currency) + ' 정도' : ''].filter(Boolean).join(' · ');
  const rule = [q.date ? `결제일 ±${q.tol}일` : '', q.amount != null ? '금액 ±20%' : ''].filter(Boolean).join(', ');
  const gapTxt = g => g == null ? '' : g === 0 ? '같은 날' : `${g}일 차이`;
  const when = p => p.cycle === '1m' && p.pay_day ? `매달 ${p.pay_day}일` : p.next_date ? `${CYCLES[p.cycle] || ''} ${+p.next_date.slice(5, 7)}월 ${+p.next_date.slice(8, 10)}일`.trim() : (CYCLES[p.cycle] || '');
  const row = x => { const p = x.p, card = (p.card_ids || []).map(cardName).filter(Boolean).join(', ');
    return `<button type="button" class="it" data-go="#/p/${p.id}">${logoTile(payLogo(p))}
      <span class="m"><b>${esc(p.name)}</b><span>${esc([card || '카드 확인 전', when(p)].filter(Boolean).join(' · '))}</span></span>
      <span class="rt"><b>${esc(amountText(p))}</b><span>${esc(gapTxt(x.gap))}</span></span></button>`; };
  const n = R.main.length;
  return `<div class="dim" data-act="clear"></div>
    <section class="bs" role="dialog" aria-modal="true" aria-label="질문으로 찾은 결과"><div class="grab"></div>
      <div class="bt"><span class="fd${n ? '' : ' r'}">${n ? ICON.check : ICON.warn}질문으로 찾기</span><button type="button" class="x" data-act="clear">지우기</button></div>
      <div class="nm"><h2 class="name result-name${n ? '' : ' r'}">${n ? (n === 1 ? '이 결제 같아요' : `이 중 하나 같아요 (${n}건)`) : '정기결제 목록엔 없어요'}</h2></div>
      <p class="desc">${esc(ask)}${rule ? ` — ${esc(rule)}로 ${n ? '찾았어요' : '찾아봤어요'}.` : ''}${n ? '' : ' 광고비나 한 번만 낸 결제일 수 있어요. 카드 문자를 붙여 넣으면 찍힌 이름으로 더 정확히 찾아요.'}</p>
      ${n ? `<div class="ask-list">${R.main.map(row).join('')}</div>` : ''}
      ${R.noDate.length ? `<p class="more">결제일이 안 적혀 있어 날짜는 못 견줬지만 금액이 비슷한 것</p><div class="ask-list">${R.noDate.map(row).join('')}</div>` : ''}
      <div class="cta-wrap"><button type="button" class="outline-b" data-act="clear">닫기</button></div></section>`;
}

// 결과 바텀 시트 4가지(찾았어요·여러 번째·비슷해요 / 거절 / 모르는 결제)
function resultSheet(R) {
  const p = R.parsed, sub = R.sub;
  const amt = p.amount != null ? money(p.amount, p.currency) : '';
  const cardTxt = R.card ? cardName(R.card.id) : (p.shownLast4 ? `${p.issuer ? p.issuer + '\u00A0' : ''}··${p.shownLast4} · 앱에 안 넣은 카드` : (p.issuer || '확인 전'));
  const kv = (k, v, { unknown, html } = {}) => `<div class="r"><span class="k">${k}</span><span class="v${unknown ? ' n' : ''}">${html || esc(v)}</span></div>`;
  const when = dayText(p.date, p.time);
  const [wDay, wTime] = when.includes(') ') ? [when.split(') ')[0] + ')', when.split(') ')[1]] : [when, ''];
  const slip = (extra = '') => `<div class="slip"><div class="row"><div><div class="a amount">${esc(amt || p.merchant || '금액 확인 전')}</div><div class="m">${esc(amt ? (p.merchant || '찍힌 이름 없음') : (p.country || ''))}</div></div>
    <div class="d">${esc(wDay)}${wTime || p.country ? `<br>${esc([wTime, amt ? p.country : ''].filter(Boolean).join(' · '))}` : ''}</div></div>${extra}</div>`;
  const more = R.count > 1 ? `<p class="more">캡처에서 결제 문자 ${R.count}통을 읽었어요 — 맨 아래 것을 크게 보여 드려요</p>${R.all ? `<ul class="msgs">${R.all.map(x => `<li>${esc(dayText(x.date, x.time) || '날짜 확인 전')} · ${esc(x.amount != null ? money(x.amount, x.currency) : '')} · ${esc(x.status)}</li>`).join('')}</ul>` : ''}` : '';
  const keep = label => R.check && R.check.asked_at
    ? `<p class="done">${ICON.check}확인 필요에 남겼어요</p>`
    : `<button type="button" class="cta" data-act="ask">${ICON.send}${label}</button>`;
  const ad = R.check ? adText(adResults().get(R.check.id)) : null;
  const adRow = () => ad ? kv('광고 계정', ad[0], { unknown: ad[1] }) : '';
  const frame = (chip, inner, cta) => `<div class="dim" data-act="clear"></div>
    <section class="bs" role="dialog" aria-modal="true" aria-label="문자 확인 결과"><div class="grab"></div>
      <div class="bt">${chip}<button type="button" class="x" data-act="clear">지우기</button></div>${inner}${more}
      <div class="cta-wrap">${cta}</div></section>`;

  if (p.status === '취소' || p.status === '정정') { // 12-17: 취소·금액 정정은 새로 나간 결제가 아님
    const cancel = p.status === '취소', where = sub ? sub.name : (R.hint || p.merchant || '이');
    return frame(`<span class="fd">${cancel ? ICON.x : ICON.warn}${cancel ? '결제 취소 문자' : '금액 정정 문자'}</span>`,
      `<div class="nm"><h2 class="name result-name">${cancel ? '결제가 취소됐어요' : '금액이 바뀌었어요'}</h2></div>
       <p class="desc">${esc(where)} ${cancel ? '결제가 취소됐어요. 새로 나간 돈이 아니에요 — 카드 대금에서 빠져요.' : '결제의 금액이 이 금액으로 바뀌었어요. 새로 나간 결제가 아니에요(해외 결제는 환율로 금액이 조정돼요).'}</p>
       ${slip()}<div class="kv">${kv('카드', cardTxt, { unknown: !R.card })}</div>`,
      `<button type="button" class="outline-b" data-act="clear">닫기</button>`);
  }
  if (R.state === 'rejected') {
    const where = sub ? sub.name : R.hint; // 어디 = 앱의 결제 이름이나 찍힌 이름 풀이가 있을 때만
    return frame(`<span class="fd r">${ICON.x}결제가 안 됐어요</span>`,
      `<div class="nm"><h2 class="name r result-name">${esc(p.reason ? p.reason.replace('한도초과', '한도 초과') + '로 거절됨' : '거절됨')}</h2></div>
       <p class="desc">${esc(where || p.merchant || '이')} 결제가 거절됐어요. 돈은 나가지 않았어요.</p>
       ${slip()}<div class="kv">${where ? kv('어디', '', { html: `${logoOf(where, p.merchant) ? `<img src="logos/${logoOf(where, p.merchant)}.png" alt="">` : ''}${esc(where)}` }) : ''}${kv('카드', cardTxt, { unknown: !R.card })}</div>`,
      keep('확인 필요에 남기기'));
  }
  if (R.state === 'unknown') {
    return frame(`<span class="fd r">${ICON.warn}앱에 없는 결제</span>`,
      `<div class="nm"><h2 class="name r result-name">모르는 결제예요</h2></div>
       <p class="desc">앱에 적어 둔 결제 중에 맞는 게 없어요.${R.hint ? ` 찍힌 이름으로 보면 ${esc(R.hint)}예요.` : ''}</p>
       ${slip()}<div class="kv">${kv('카드', cardTxt, { unknown: !R.card })}${adRow()}</div>`,
      canEdit() ? `<button type="button" class="cta" data-act="newFrom">${ICON.plus}이 문자로 새 결제 넣기</button>` : keep('확인 필요에 남기기'));
  }
  // 찾았어요 · 여러 번째 · 비슷해요
  const monthChecks = S.data.checks.filter(c => c.payment_id === sub.id && c.status === '승인' && c.paid_date && c.paid_date.slice(0, 7) === (p.date || '').slice(0, 7) && (!R.card || c.card_id === R.card.id));
  const monthSum = monthChecks.reduce((s, c) => s + (+c.amount || 0), 0);
  const usual = sub.cycle === 'usage'
    ? (R.range ? `약 ${money(R.range.min, sub.currency)}~${money(R.range.max, sub.currency)}` : '확인 전')
    : money(sub.amount, sub.currency, sub.approx);
  let mid = '', times = '';
  if (R.state === 'repeat') {
    mid = `<span class="rep">${p.date === iso(today()) ? '오늘' : '이날'} ${R.nth}번째${sub.cycle === 'usage' ? ' · 결제 기준액 청구' : ''}</span>
      <p class="desc">${sub.cycle === 'usage' ? `광고비가 기준액(${esc(money(p.amount, p.currency))})만큼 찰 때마다 한 번씩 결제돼서 같은 금액이 여러 번 와요.` : '같은 금액이 같은 날 여러 번 왔어요.'}</p>`;
    times = `<div class="times">${R.times.map(t => `<span class="${t === p.time ? 'now' : ''}">${esc(dayText(p.date, t).split(') ')[1])}</span>`).join('')}</div>`;
  } else if (R.state === 'similar') {
    mid = `<p class="differ">그런데 ${esc(R.why)}</p>`;
  }
  const rows = (R.state === 'repeat' ? kv('이날 같은 금액', `${R.times.length}번 · 합계 ${money(R.dayTotal, p.currency)}`) : '')
    + (R.state === 'similar' ? kv('평소 한 번에', usual) : '')
    + kv('쓰는 곳', sub.team || '확인 전', { unknown: !sub.team }) + kv('누가 내나요', sub.business || '확인 전', { unknown: !sub.business || sub.business === '확인 전' })
    + kv('카드', cardTxt, { unknown: !R.card }) + adRow()
    + (R.state !== 'repeat' && R.card && monthChecks.length > 0 ? kv('이번 달 이 카드로', `${monthChecks.length}번 · ${money(monthSum, p.currency)}`) : '')
    + (R.state === 'found' ? kv('평소 한 번에', usual, { unknown: usual === '확인 전' }) : '');
  return frame(`<span class="fd">${ICON.check}찾았어요</span>`,
    `<div class="nm">${logoTile(payLogo(sub), true)}<h2 class="name result-name">${esc(sub.name)}</h2></div>${mid}
     ${R.state !== 'repeat' && sub.explain ? `<p class="desc">${esc(sub.explain)}</p>` : ''}
     ${slip(times)}<div class="kv">${rows}</div>`,
    R.state === 'similar' ? keep('확인 필요에 남기기') : `<button type="button" class="cta" data-go="#/p/${sub.id}">자세히 보기</button>`);
}

function renderHome() {
  const n = homeNumbers();
  const soon = n.soon[0];
  const days = soon ? Math.round((soon.d - today()) / 86400000) : 0;
  const extra = Object.entries(n.other).map(([c, v]) => `+ ${money(v, c)}`).concat(n.hasAds ? ['+ 광고비'] : []);
  const big = man(n.krw), num = big.replace(/[^\d.,]/g, ''), unit = big.replace(/[\d.,]/g, '').trim();
  const top = `<div class="top">${topPanel()}
    <button type="button" class="big-wrap" data-go="#/list" style="display:block;width:100%">
      <span class="mrow lab"><span>${n.month}월에 나갈 돈</span><span>${today().getMonth() + 1}월 ${today().getDate()}일 기준</span></span>
      <span class="big amount"><span class="y">약</span><span class="n">${esc(num)}</span><span class="u">${esc(unit)}</span></span>
    </button>${extra.length ? `<div class="ads">${extra.map(x => `<span class="ad">${esc(x)}</span>`).join('')}</div>` : ''}</div>`;
  const nCheck = n.checkPays.length + n.asked.length;
  const body = `<div class="home-sheet">
    ${soon ? `<button type="button" class="soon" data-go="${n.soon.length > 1 ? '#/soon' : '#/p/' + soon.p.id}">${logoTile(payLogo(soon.p))}
      <span class="t"><span>${days === 0 ? '오늘' : days + '일 뒤'} 나갈 큰 돈${n.soon.length > 1 ? ` 외 ${n.soon.length - 1}건` : ''}</span><b>${esc(soon.p.name)}</b></span>
      <span class="amt">${esc(soon.p.currency === 'KRW' ? man(+soon.p.amount) : money(soon.p.amount, soon.p.currency))}</span></button>`
    : `<div class="soon none"><span class="t"><span>곧 나갈 큰 돈</span><b>${SOON_DAYS}일 안에 ${man(BIG)} 넘는 결제 없어요</b></span></div>`}
    <button type="button" class="chk" data-go="#/check"><span>확인 필요</span><span class="n">${nCheck}건${ICON.chev}</span></button>
    ${S.store.mode === 'demo' ? '<p class="note">시험판 · 예시 데이터예요(진짜 결제 아님)</p>' : ''}</div>
    ${S.result ? (S.result.ask ? askSheet(S.result) : resultSheet(S.result)) : ''}`;
  shell(body, { tab: '#/', top });
  if (S.result) { const bs = $('.bs'); bs && bs.focus && bs.setAttribute('tabindex', '-1'); bs && bs.focus(); }
}

// ---------- 문자 확인 ----------
async function checkText(text, count, fromImage = false) {
  try { await checkTextInner(text, count, fromImage); }
  catch (e) { S.busy = false; render(); toast('확인하지 못했어요: ' + e.message); }
}
async function checkTextInner(text, count, fromImage = false) {
  const all = parseAll(text, today());
  if (!all.length) { // 12-17: 같은 말만 하지 말고 읽은 글자를 보여 줘서 어느 줄이 틀렸는지 알게(글자는 이 화면 메모리에만)
    const q = !fromImage && parseQuestion(text, today()); // 12-17: 문자 대신 질문('12월 10일 3만 원 정도 뭐지?') — 기록 안 남김
    if (q) { S.busy = false; S.paste = false; S.result = { ask: true, q, ...findByQuestion(q, S.data.payments, { cards: S.data.cards }) }; if ((location.hash || '#/') !== '#/') location.hash = '#/'; else render(); return; }
    S.busy = false; S.result = null;
    if (fromImage && text.trim()) { S.paste = true; S.pasteText = text.trim(); }
    render();
    toast(fromImage && text.trim() ? '결제 문자를 못 찾았어요 — 사진에서 읽은 글자를 글자 칸에 넣어 뒀어요. 카드사·금액·날짜 줄을 고치고 확인을 눌러 주세요' : '결제 문자를 못 찾았어요. 카드사 이름·금액·날짜 줄이 다 들어갔는지 봐 주세요');
    return;
  }
  const subs = S.data.payments.filter(p => p.active).map(forMatch);
  let last = null;
  for (const p of all) { // 위에서부터 차례로 기록 → '이날 n번째'가 맞게 셈
    const cardId = await S.store.findCard(p.issuer, p.last4);
    const cards = cardId ? [{ ...S.data.cards.find(c => c.id === cardId), last4: p.last4 }] : [];
    const R = matchSms(p, { subs, cards, checks: S.data.checks.map(checkForMatch) });
    if (R.sub) R.sub = S.data.payments.find(x => x.id === R.sub.id);
    const r = R.record;
    try { R.check = await S.store.addCheck({ paid_date: r.date, paid_time: r.time, merchant: r.merchant, amount: r.amount, currency: r.currency, country: r.country, status: r.status, card_id: r.card_id, payment_id: r.sub_id, state: r.state }); }
    catch (e) { if (r.status !== '정정') throw e; R.check = null; } // '정정'은 08 SQL 뒤부터 기록됨 — 그 전엔 화면에만
    if (R.check && !S.data.checks.some(c => c.id === R.check.id)) S.data.checks.unshift(R.check);
    p.shownLast4 = p.last4 && !cardId ? p.last4 : null; p.last4 = null; // 문자 기록엔 안 남김(화면에 '어느 카드인지'만 잠깐)
    last = R;
  }
  try { S.data = await S.store.load(); } catch { /* 못 읽으면 있던 것으로 — 광고 줄만 덜 맞음 */ } // 그사이 들어온 광고 청구까지(12-11)
  last.count = count || all.length; last.all = all;
  S.result = last; S.busy = false; S.paste = false;
  if ((location.hash || '#/') !== '#/') { location.hash = '#/'; } else render();
}

async function onImage(file) {
  if (!file) return;
  S.busy = '사진에서 글자를 읽고 있어요'; S.result = null; render();
  try {
    const { readImage } = await import('./ocr.js');
    const text = await readImage(file);
    await checkText(text, undefined, true);
  } catch (e) { S.busy = false; render(); toast('읽지 못했어요: ' + e.message); }
}

// ---------- 목록 ----------
const GROUPS = [['1m', '매달', p => p.cycle === '1m'], ['long', '1년·6개월·2년', p => ['6m', '1y', '2y'].includes(p.cycle)], ['usage', '광고', p => p.cycle === 'usage']];
function amountText(p) { return p.cycle === 'usage' ? (p.usual_max ? '한 번 ~' + money(p.usual_max, p.currency) : '쓰는 만큼') : money(p.amount, p.currency, p.approx); }
function item({ p, d }, { mark = true } = {}) {
  const meta = [p.team, p.business !== '확인 전' ? p.business : ''].filter(Boolean).join(' · ') || '쓰는 곳 확인 전';
  return `<button type="button" class="it${p.active ? '' : ' off'}" data-go="#/p/${p.id}">${logoTile(payLogo(p))}
    <span class="m"><b>${esc(p.name)}${mark && p.needs_check ? '<span class="tag">확인 필요</span>' : ''}</b><span>${esc(meta)}</span></span>
    <span class="rt"><b class="amount">${esc(amountText(p))}</b><span>${!p.active ? '끝남' : d ? esc(dayText(iso(d))) : (p.cycle === 'usage' ? '광고' : '날짜 확인 전')}</span></span></button>`;
}
const byDate = (a, b) => (a.d ? +a.d : 9e15) - (b.d ? +b.d : 9e15);
function renderList(q) {
  const qf = new URLSearchParams(q).get('f');
  if (qf && GROUPS.some(g => g[0] === qf)) S.listFilter = qf;
  const f = S.listFilter;
  const all = visible().map(p => ({ p, d: nextDate(p) }));
  const tabs = GROUPS.map(([k, label, fn]) => `<button type="button" data-filter="${k}" aria-pressed="${f === k}">${label}<em>${all.filter(x => x.p.active && fn(x.p)).length}</em></button>`).join('');
  const fn = GROUPS.find(g => g[0] === f)[2];
  const live = all.filter(x => x.p.active && fn(x.p)).sort(byDate);
  const ended = all.filter(x => !x.p.active && fn(x.p));
  let body = `<div class="wl"><div class="lh"><span>다음 결제일 순</span><span>${live.length}건</span></div>
    ${live.map(x => item(x)).join('') || '<p class="empty">여기에 맞는 결제가 없어요.</p>'}
    ${ended.length ? `<button type="button" class="fold" data-act="fold" aria-expanded="${S.openEnded}"><span>끝난 것 ${ended.length}건</span>${ICON.down}</button>${S.openEnded ? ended.map(x => item(x, { mark: false })).join('') : ''}` : ''}
    <div class="foot">${canEdit() ? `<button type="button" class="outline-b" data-go="#/cards">카드 · 결제 수단 설정</button><button type="button" class="outline-b mt" data-go="#/ads">광고 계정 설정</button>` : ''}${isAdmin() ? `<button type="button" class="outline-b mt" data-go="#/pins">로그인 번호 바꾸기</button>` : ''}
    ${S.store.mode === 'demo'
      ? `<p class="note" style="padding:8px 0 0">시험판이에요 — 예시 데이터이고, 넣고 고친 것은 이 기기 안에만 저장돼요.</p><button type="button" class="link" data-act="resetDemo">예시 데이터 처음으로 되돌리기</button>`
      : ''}</div></div>`;
  shell(body, { tab: '#/list', top: `<nav class="ut" aria-label="주기">${tabs}</nav>` });
}
// 홈 카드에서 들어가는 목록 2개
function renderSoon() {
  const rows = soonList();
  shell(`<div class="wl"><div class="lh"><span>${SOON_DAYS}일 안에 ${man(BIG)} 넘게 나가는 결제</span></div>${rows.map(x => item(x)).join('') || '<p class="empty">없어요.</p>'}</div>`,
    { tab: '#/', head: { back: '#/', backLabel: '홈', title: `곧 나갈 큰 돈 ${rows.length}건` } });
}
function renderCheck() {
  const pays = checkList().map(p => ({ p, d: nextDate(p) })).sort(byDate), asked = askedList();
  shell(`<div class="wl">
    ${pays.length ? `<div class="lh"><span>날짜·금액·사업자를 아직 모르는 결제</span></div>${pays.map(x => item(x, { mark: false })).join('')}` : ''}
    ${asked.length ? `<div class="lh" style="margin-top:12px"><span>남겨 둔 문자</span><span>${asked.length}건</span></div>` + asked.map(c => `<div class="it">${logoTile(logoOf(c.merchant))}
      <span class="m"><b>${esc(c.merchant || '찍힌 이름 없음')}</b><span>${esc(c.status === '승인' ? '앱과 다른 결제' : c.status || '')}</span></span>
      <span class="rt"><b class="amount">${esc(c.amount != null ? money(c.amount, c.currency) : '')}</b><span>${esc(dayText(c.paid_date))}</span></span></div>`).join('') : ''}
    ${!pays.length && !asked.length ? '<p class="empty">확인할 게 없어요.</p>' : ''}</div>`,
    { tab: '#/', head: { back: '#/', backLabel: '홈', title: `확인 필요 ${pays.length + asked.length}건` } });
}

// ---------- 상세 ----------
async function renderDetail(id) {
  const p = S.data.payments.find(x => x.id === id);
  if (!p) return go('#/list');
  const d = nextDate(p);
  const kv = (k, v, unknown) => `<div class="r"><span class="k">${k}</span><span class="v${unknown ? ' n' : ''}">${esc(v)}</span></div>`;
  const checks = S.data.checks.filter(c => c.payment_id === id).slice(0, 5);
  const ads = checks.length ? adResults() : new Map();
  const body = `<div class="wl"><div class="kv">
      ${kv('금액', p.cycle === 'usage' ? (p.usual_min != null ? `한 번 ${money(p.usual_min, p.currency)}~${money(p.usual_max, p.currency)}` : '쓰는 만큼') : money(p.amount, p.currency, p.approx), p.amount == null && p.cycle !== 'usage')}
      ${kv('얼마나 자주', CYCLES[p.cycle])}
      ${p.cycle !== 'usage' ? kv('다음 결제', d ? dayText(iso(d)) : '확인 전', !d) : ''}
      ${kv('쓰는 곳', p.team || '확인 전', !p.team)}
      ${kv('누가 내나요', p.business, p.business === '확인 전')}
      ${kv('결제 수단', (p.card_ids || []).map(cardName).filter(Boolean).join(', ') || '확인 전', !(p.card_ids || []).length)}
      ${kv('문자에 찍히는 이름', (p.aliases || []).join(', ') || '없음', !(p.aliases || []).length)}
      ${p.memo ? kv('메모', p.memo) : ''}
      ${!p.active ? kv('상태', '끝남' + (p.ended_on ? ` (${dayText(p.ended_on)})` : '')) : ''}
      ${p.needs_check ? kv('확인', '확인 필요', true) : ''}
    </div>
    <button type="button" class="cta mt" data-go="#/edit/${p.id}">고치기</button>
    ${checks.length ? `<h2 class="sec">최근 문자</h2>` + checks.map(c => `<div class="log"><div class="t"><span>${esc(dayText(c.paid_date, c.paid_time))}</span><b class="amount">${esc(money(c.amount, c.currency))}</b></div>${(t => t ? `<p class="log-diff">${esc(t[0])}</p>` : '')(ads.has(c.id) ? adText(ads.get(c.id)) : null)}</div>`).join('') : ''}
    <section id="logs"><h2 class="sec">고친 기록</h2><p class="note" style="padding:8px 0">불러오는 중…</p></section></div>`;
  shell(body, { tab: '#/list', head: { back: '#/list', backLabel: '목록', titleHtml: `<div class="nm">${logoTile(payLogo(p), true)}<h1 class="result-name">${esc(p.name)}</h1></div>`, sub: p.explain } });
  const logs = await S.store.logs(id);
  if (!$('#logs')) return;
  const LABEL = { name: '이름', amount: '금액', currency: '통화', pay_day: '결제일', next_date: '다음 결제', cycle: '주기', team: '쓰는 곳', business: '누가 내나', memo: '메모', needs_check: '확인 필요', active: '쓰는 중', aliases: '찍히는 이름', card_ids: '결제 수단', usual_min: '평소 최소', usual_max: '평소 최대', approx: '약', explain: '풀이', ended_on: '끝난 날' };
  const show = (k, v) => v == null || v === '' ? '빈칸' : k === 'card_ids' ? (v || []).map(cardName).join(', ') || '없음' : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? '예' : '아니오') : String(v);
  $('#logs').innerHTML = `<h2 class="sec">고친 기록</h2>` + (logs.length ? logs.map(l => {
    const when = new Date(l.at); const whenTxt = `${when.getMonth() + 1}월 ${when.getDate()}일 ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`;
    let diff = '';
    if (l.action === '고치기' && l.before && l.after) diff = Object.keys(LABEL).filter(k => JSON.stringify(l.before[k]) !== JSON.stringify(l.after[k])).map(k => `${LABEL[k]}: ${esc(show(k, l.before[k]))} → ${esc(show(k, l.after[k]))}`).join('<br>');
    return `<div class="log"><div class="t"><b>${esc(l.who)} · ${esc(l.action)}</b><span>${whenTxt}</span></div>${diff ? `<p class="log-diff">${diff}</p>` : ''}
      ${l.action === '고치기' && diff ? `<button type="button" class="link" data-undo="${l.id}">고치기 전으로 되돌리기</button>` : ''}</div>`;
  }).join('') : '<p class="note" style="padding:8px 0">아직 없어요</p>');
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
  const chip = (type, name, value, label, on) => `<label><input type="${type}" name="${name}" value="${esc(value)}" ${on ? 'checked' : ''}><span class="ck">${ICON.check}</span>${esc(label)}</label>`;
  const body = `<form class="wl" id="pform" novalidate>
    <div class="f"><label for="f_name">이름<em>(꼭)</em></label><input class="in" id="f_name" name="name" required value="${esc(p.name)}" placeholder="예: 슬랙 Pro"></div>
    <div class="f"><label for="f_aliases">문자에 찍히는 이름</label><input class="in" id="f_aliases" name="aliases" value="${esc((p.aliases || []).join(', '))}" placeholder="예: FACEBK, TIKTOK ADS"><p class="help">여러 개면 쉼표로 · 카드 문자에 나오는 영어 이름 앞부분</p></div>
    <div class="f"><label for="f_explain">한 줄 풀이</label><input class="in" id="f_explain" name="explain" value="${esc(p.explain || '')}" placeholder="예: 직원 메신저 요금이에요"></div>
    <div class="two"><div class="f"><label for="f_team">쓰는 팀</label><input class="in" id="f_team" name="team" value="${esc(p.team || '')}" placeholder="예: 디자인"></div>
      <div class="f"><label for="f_biz">누가 내나(사업자)</label><select class="in" id="f_biz" name="business">${opt(BUSINESSES, p.business)}</select></div></div>
    <fieldset class="f" style="border:0;padding:0;margin-inline:0"><legend class="fl" style="padding:0">결제 수단</legend><div class="chips">${cards.length ? cards.map(c => chip('checkbox', 'card_ids', c.id, cardName(c.id), (p.card_ids || []).includes(c.id))).join('') : '<p class="help">카드 설정에서 먼저 넣어 주세요</p>'}</div></fieldset>
    <fieldset class="f" style="border:0;padding:0;margin-inline:0"><legend class="fl" style="padding:0">주기</legend><div class="chips">${Object.entries(CYCLES).map(([k, v]) => chip('radio', 'cycle', k, v, p.cycle === k)).join('')}</div></fieldset>
    <div class="f" id="w_day"><label for="f_day">매달 결제일</label><input class="in" id="f_day" name="pay_day" type="number" inputmode="numeric" min="1" max="31" value="${esc(p.pay_day ?? '')}" placeholder="예: 3"></div>
    <div class="f" id="w_next"><label for="f_next">다음 결제일</label><input class="in" id="f_next" name="next_date" type="date" value="${esc(p.next_date || '')}"></div>
    <div class="f"><label for="f_cur">돈 단위</label><select class="in" id="f_cur" name="currency">${opt(Object.entries(CUR), p.currency)}</select></div>
    <div class="f" id="w_amount"><label for="f_amount">금액</label><input class="in" id="f_amount" name="amount" inputmode="decimal" value="${esc(p.amount ?? '')}" placeholder="모르면 비움">
      <label class="check-line"><input type="checkbox" name="approx" ${p.approx ? 'checked' : ''}>대략 금액(달러 결제가 원화로 오는 등)</label></div>
    <div class="f" id="w_usual"><span class="fl">평소 한 번 금액(광고)</span><div class="two"><input class="in" name="usual_min" inputmode="decimal" aria-label="가장 적게" value="${esc(p.usual_min ?? '')}" placeholder="가장 적게"><input class="in" name="usual_max" inputmode="decimal" aria-label="가장 많이" value="${esc(p.usual_max ?? '')}" placeholder="가장 많이"></div></div>
    <div class="f"><label for="f_memo">메모</label><textarea class="in" id="f_memo" name="memo">${esc(p.memo || '')}</textarea></div>
    <label class="check-line"><input type="checkbox" name="needs_check" ${p.needs_check ? 'checked' : ''}>확인 필요(나중에 맞춰 볼 것)</label>
    ${id ? `<label class="check-line"><input type="checkbox" name="ended" ${p.active ? '' : 'checked'}>이 결제는 끝났어요(해지)</label>` : ''}
    <p class="error" id="ferr" role="alert" hidden></p>
    <div class="save"><button type="submit" class="cta">${id ? '고친 내용 저장' : '넣기'}</button></div>
  </form>`;
  shell(body, { tab: '#/new', head: { back: id ? '#/p/' + id : '', backLabel: '상세', title: id ? '결제 고치기' : '새 결제 넣기' } });
  const f = $('#pform');
  const cyc = () => (f.querySelector('[name=cycle]:checked') || {}).value || '1m';
  const sync = () => { const c = cyc(); $('#w_day').hidden = c !== '1m'; $('#w_next').hidden = c === '1m' || c === 'usage'; $('#w_usual').hidden = c !== 'usage'; $('#w_amount').hidden = c === 'usage'; };
  f.onchange = e => { if (e.target.name === 'cycle') sync(); }; sync();
  f.onsubmit = async e => {
    e.preventDefault();
    const num = v => v === '' || v == null ? null : Number(String(v).replace(/[,\s원$]/g, ''));
    const c = cyc();
    const row = {
      ...(id ? { id } : {}),
      name: f.name.value.trim(), aliases: f.aliases.value.split(/[,\n]/).map(s => s.trim()).filter(Boolean),
      explain: f.explain.value.trim() || null, team: f.team.value.trim() || null, business: f.business.value,
      card_ids: [...f.querySelectorAll('[name=card_ids]:checked')].map(x => x.value), cycle: c,
      pay_day: c === '1m' ? num(f.pay_day.value) : null, next_date: ['6m', '1y', '2y'].includes(c) ? (f.next_date.value || null) : null,
      amount: c === 'usage' ? null : num(f.amount.value), currency: f.currency.value, approx: f.approx.checked,
      usual_min: c === 'usage' ? num(f.usual_min.value) : null, usual_max: c === 'usage' ? num(f.usual_max.value) : null,
      memo: f.memo.value.trim() || null, needs_check: f.needs_check.checked,
    };
    if (!id) row.active = true;
    if (id) { row.active = !f.ended.checked; if (!row.active && p.active) row.ended_on = iso(today()); if (row.active) row.ended_on = null; }
    const err = !row.name ? '이름을 넣어 주세요' : (row.pay_day != null && (row.pay_day < 1 || row.pay_day > 31 || !Number.isInteger(row.pay_day))) ? '결제일은 1~31' : [row.amount, row.usual_min, row.usual_max].some(v => v != null && (isNaN(v) || v < 0)) ? '금액은 숫자로 넣어 주세요' : '';
    if (err) { $('#ferr').textContent = err; $('#ferr').hidden = false; return; }
    const saved = await saveAndReload(() => S.store.savePayment(row));
    if (saved) { toast(id ? '고쳤어요' : '넣었어요'); go('#/p/' + saved.id); }
  };
}

// ---------- 카드 설정 ----------
function renderCards() {
  const body = `<div class="wl" style="padding-top:10px">` + S.data.cards.map((c, i) => `<button type="button" class="cardrow" data-go="#/card/${c.id}"><span class="mini ${c.issuer === '신한' ? 's' : ['', 'k'][i % 2]}"></span>
      <span class="m"><b>${esc(cardName(c.id))}${c.active ? '' : ' (안 씀)'}</b><span>${esc(c.business)} · ${c.last4 ? '끝자리 넣음' : '끝자리 안 넣음'}</span></span>${ICON.chev}</button>`).join('') +
    `<button type="button" class="outline-b mt" data-go="#/card/new">${ICON.plus}카드 · 결제 수단 넣기</button></div>`;
  shell(body, { tab: '#/list', head: { back: '#/list', backLabel: '목록', title: '카드 · 결제 수단', sub: '끝자리(3~4자리)를 넣으면 문자에 찍힌 카드와 맞추고, 카드 이름 뒤에 같이 보여요.' } });
}
function renderCardForm(id) {
  const c = id ? S.data.cards.find(x => x.id === id) : { issuer: 'KB국민', business: '확인 전', alias: '', purpose: '', active: true };
  if (!c) return go('#/cards');
  const opt = (list, v) => list.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const body = `<form class="wl" id="cform" novalidate>
    <div class="two"><div class="f"><label for="c_issuer">카드사</label><select class="in" id="c_issuer" name="issuer">${opt(ISSUERS, c.issuer)}</select></div>
    <div class="f"><label for="c_biz">사업자</label><select class="in" id="c_biz" name="business">${opt(BUSINESSES, c.business)}</select></div></div>
    <div class="f"><label for="c_alias">별칭<em>(꼭)</em></label><input class="in" id="c_alias" name="alias" value="${esc(c.alias)}" placeholder="예: 온닥터 고정지출"></div>
    <div class="f"><label for="c_purpose">용도</label><input class="in" id="c_purpose" name="purpose" value="${esc(c.purpose || '')}" placeholder="예: 구독 결제"></div>
    <div class="f"><label for="c_last4">끝자리</label><input class="in" id="c_last4" name="last4" inputmode="numeric" maxlength="4" autocomplete="off" value="${esc(c.last4 || '')}" placeholder="숫자 3~4자리">
      <p class="help">문자에 찍히는 카드 번호 끝 3~4자리 — 비우고 저장하면 지워져요</p></div>
    ${id ? `<label class="check-line"><input type="checkbox" name="off" ${c.active ? '' : 'checked'}>이제 안 쓰는 카드</label>` : ''}
    <p class="error" id="cerr" role="alert" hidden></p>
    <div class="save"><button type="submit" class="cta">저장</button></div></form>`;
  shell(body, { tab: '#/list', head: { back: '#/cards', backLabel: '카드', title: id ? '카드 고치기' : '카드 넣기' } });
  const f = $('#cform');
  f.onsubmit = async e => {
    e.preventDefault();
    const l4 = f.last4.value.trim();
    const err = !f.alias.value.trim() ? '별칭을 넣어 주세요' : (l4 && !/^\d{3,4}$/.test(l4)) ? '끝자리는 숫자 3~4자리' : '';
    if (err) { $('#cerr').textContent = err; $('#cerr').hidden = false; return; }
    const saved = await saveAndReload(async () => {
      const row = await S.store.saveCard({ ...(id ? { id } : {}), issuer: f.issuer.value, business: f.business.value, alias: f.alias.value.trim(), purpose: f.purpose.value.trim() || null, active: id ? !f.off.checked : true });
      if (l4 !== (c.last4 || '')) await S.store.setLast4(row.id, l4);
      return row;
    });
    if (saved) { toast('저장했어요'); go('#/cards'); }
  };
}

// ---------- 광고 계정(요청서 12-11 — 담당자가 광고 계정마다 한 번 · 비밀번호·로그인 정보는 받지 않음) ----------
const PAY_METHODS = { threshold: '결제 기준액', monthly: '월말 청구서', prepaid: '충전' };
function syncLine(platform) {
  const ok = lastRun(platform, true), last = lastRun(platform);
  const name = AD_PLATFORMS[platform];
  if (!last) return `<p class="note">${name} 결제 내역 — 아직 연결 전이에요. 연결되면 10분마다 가져와요.</p>`;
  const stale = !ok || Date.now() - Date.parse(ok.at) > 60 * 60e3;
  const failed = !last.ok ? ` · 마지막 가져오기 실패${last.error ? `(${esc(last.error)})` : ''}` : '';
  return `<p class="note${stale ? ' warn-t' : ''}">${name} 결제 내역 ${ok ? `${agoText(ok.at)} 기준` : '아직 못 가져왔어요'}${stale && ok ? ' — 1시간 넘게 안 들어와요' : ''}${failed}</p>`;
}
const MFA = { sms: '문자', app: '인증 앱', email: '이메일', none: '없음', etc: '기타' };
const isAdmin = () => S.me && S.me.role === 'admin';
// 시험판(이 폰에만 저장)에서는 비밀번호 보관을 끔 — 실제 비밀번호가 폰 저장소에 남지 않게(검토 12-11)
const vaultStatus = () => S.store.mode === 'demo' ? Promise.resolve({ public_jwk: null, saved: [], demo: true }) : S.store.secretStatus().catch(() => ({ public_jwk: null, saved: [] }));
const mfaText = a => a.mfa_method ? `2단계 ${MFA[a.mfa_method]}${a.mfa_holder ? ' · ' + a.mfa_holder : ''}${a.mfa_phone_last4 ? '\u00A0··' + a.mfa_phone_last4 : ''}` : '';
async function renderAds() {
  const vs = await vaultStatus();
  const list = S.data.adAccounts || [];
  const seenOf = p => { const r = lastRun(p, true); return r ? r.seen || [] : null; };
  const groups = Object.entries(AD_PLATFORMS).filter(([k]) => list.some(a => a.platform === k) || k === 'meta');
  const row = a => {
    const seen = seenOf(a.platform);
    const conn = !a.account_id ? '광고 계정 연결 전' : `광고 계정 ${a.name || 'ID ' + a.account_id}` + (seen == null ? '' : seen.some(x => x.account_id === a.account_id) ? ` · ${AD_PLATFORMS[a.platform]}에서 보여요` : ` · ${AD_PLATFORMS[a.platform]}에서 안 보여요`);
    const meta = [AD_CHANNELS[a.channel] || '', a.owner_name ? '담당 ' + a.owner_name : '담당 확인 전', a.business !== '확인 전' ? a.business : '', (a.card_ids || []).map(cardName).filter(Boolean)[0] || ''].filter(Boolean).join(' · ');
    const sec = [vs.saved.includes(a.id) ? '비밀번호 ••••' : '비밀번호 안 넣음', mfaText(a)].filter(Boolean).join(' · ');
    return `<button type="button" class="cardrow${a.active ? '' : ' off'}" data-go="#/ad/${a.id}"><span class="m"><b>${esc(adName(a))}${a.active ? '' : ' (안 씀)'}${a.needs_check ? '<span class="tag">확인 필요</span>' : ''}</b><span>${esc(meta)}</span><span>${esc(sec)}</span><span>${esc(conn)}</span></span>${ICON.chev}</button>`;
  };
  const body = `<div class="wl" style="padding-top:10px">` + groups.map(([k, label]) => {
    const mine = list.filter(a => a.platform === k);
    const seen = seenOf(k) || [];
    const fresh = seen.filter(x => !list.some(a => a.platform === k && a.account_id === x.account_id));
    return `<div class="lh"><span>${k === 'meta' ? '메타(인스타그램·페이스북)' : label}</span><span>${mine.length}개</span></div>${syncLine(k)}
      ${mine.map(row).join('') || '<p class="empty">아직 등록한 계정이 없어요.</p>'}
      ${fresh.length ? `<h2 class="sec">${label}에서 보이는데 등록 안 한 광고 계정 ${fresh.length}개</h2>` + fresh.map(x => `<button type="button" class="cardrow" data-go="#/ad/new?acc=${encodeURIComponent(x.account_id)}"><span class="m"><b>${esc(x.name || x.account_id)}</b><span>눌러서 등록</span></span>${ICON.chev}</button>`).join('') : ''}`;
  }).join('') + `<button type="button" class="outline-b mt" data-go="#/ad/new">${ICON.plus}계정 넣기</button>`
    + (isAdmin() ? `<button type="button" class="outline-b mt" data-go="#/vault">비밀번호 보관 · 본 기록</button>` : '') + `</div>`;
  shell(body, { tab: '#/list', head: { back: '#/list', backLabel: '목록', title: '광고 계정', sub: '계정마다 한 번 넣어 두면, 카드 문자가 왔을 때 어느 계정 결제인지 맞춰 드려요. 비밀번호는 잠가서 저장해요.' } });
}
// 넣기·고치기(12-11 사용자 고침): ① 맨 위 '어떤 계정' ② 로그인 아이디(사람이 알아보는 이름) ③ 광고 계정은 메타 목록에서 이름으로 고름(숫자 안 침, 연결 전엔 '나중에')
async function renderAdForm(id, q) {
  const vs = await vaultStatus();
  const list = S.data.adAccounts || [];
  const seen = (lastRun('meta', true) || {}).seen || [];
  const a = id ? list.find(x => x.id === id)
    : { channel: '', login_name: '', account_id: q.get('acc') && seen.some(x => x.account_id === q.get('acc')) ? q.get('acc') : null, currency: 'KRW', business: '확인 전', card_ids: [], pay_method: 'threshold', active: true };
  if (!a) return go('#/ads');
  const locked = !!(id && a.account_id);
  const saved = !!id && vs.saved.includes(id); // 연결한 광고 계정 ID·결제 묶음은 못 바꿈(DB 트리거도 막음)
  const pre = !locked && a.account_id ? seen.find(x => x.account_id === a.account_id) : null;
  if (pre && CUR[pre.currency] && !id) a.currency = pre.currency;
  const opt = (list, v) => list.map(x => Array.isArray(x) ? `<option value="${x[0]}" ${x[0] === v ? 'selected' : ''}>${esc(x[1])}</option>` : `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const chip = (type, name, value, label, on) => `<label><input type="${type}" name="${name}" value="${esc(value)}" ${on ? 'checked' : ''}><span class="ck">${ICON.check}</span>${esc(label)}</label>`;
  const cards = S.data.cards.filter(c => c.active || (a.card_ids || []).includes(c.id));
  const chans = Object.entries(AD_CHANNELS).filter(([k]) => !locked || channelPlatform(k) === a.platform);
  const free = seen.filter(x => !list.some(y => y.platform === 'meta' && y.account_id === x.account_id && y.id !== id));
  const dup = new Set(free.map(x => x.name).filter((n, i, all) => all.indexOf(n) !== i)); // 같은 이름이 둘이면 ID 끝 4자리를 붙여 구분
  const accLabel = x => `${x.name || '이름 없음'}${dup.has(x.name) || !x.name ? ` (ID ··${String(x.account_id).slice(-4)})` : ''}`;
  const accField = locked
    ? `<div class="f"><span class="fl">광고 계정</span><p class="in ro">${esc(a.name || '이름 없음')}</p><p class="help">연결한 광고 계정은 바꿀 수 없어요 — 다른 계정이면 새로 넣고 이건 '안 씀'으로</p></div>`
    : `<div class="f"><label for="a_acc">광고 계정</label><select class="in" id="a_acc" name="account_id"><option value="">나중에(연결 전)</option>${free.map(x => `<option value="${esc(x.account_id)}" ${x.account_id === a.account_id ? 'selected' : ''}>${esc(accLabel(x))}</option>`).join('')}</select>
      <p class="help" id="a_acc_help"></p></div>`;
  const body = `<form class="wl" id="aform" novalidate>
    <div class="f"><label for="a_ch">어떤 계정<em>(꼭)</em></label><select class="in" id="a_ch" name="channel">${a.channel ? '' : '<option value="" selected>고르세요</option>'}${opt(chans, a.channel)}</select>
      <p class="help">인스타그램·페이스북은 둘 다 메타 결제로 맞춰요</p></div>
    <div class="f"><label for="a_login">로그인 아이디<em>(꼭)</em></label><input class="in" id="a_login" name="login_name" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="120" value="${esc(a.login_name || '')}" placeholder="예: @핸들 · 이메일 · 계정 이름">
      <p class="help">목록·결과에 이 이름으로 보여요</p></div>
    <div class="f"><label for="a_pw">비밀번호</label><input class="in" id="a_pw" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false" maxlength="200"${vs.public_jwk ? '' : ' disabled'} placeholder="${saved ? '저장됨 — 바꿀 때만 새로 넣기' : '넣으면 폰에서 잠가서 저장해요'}">
      <p class="help">${vs.demo ? '시험판에서는 비밀번호를 넣지 않아요' : !vs.public_jwk ? (isAdmin() ? '먼저 \'비밀번호 보관\'에서 열람 비밀번호를 정해 주세요' : '관리자가 열람 비밀번호를 정하면 넣을 수 있어요') : '넣은 뒤엔 다시 볼 수 없어요 — 열람 비밀번호를 아는 관리자만 봐요'}</p>
      ${saved && isAdmin() ? `<div class="pwview" id="pwview"><button type="button" class="outline-b" data-act="pwshow">비밀번호 보기</button></div>` : ''}
      ${saved && isAdmin() ? `<label class="check-line"><input type="checkbox" name="secret_clear">저장된 비밀번호 지우기</label>` : ''}</div>
    <div class="f"><label for="a_mfa">2단계 인증</label><select class="in" id="a_mfa" name="mfa_method"><option value="" ${a.mfa_method ? '' : 'selected'}>고르세요</option>${opt(Object.entries(MFA), a.mfa_method)}</select></div>
    <div class="two"><div class="f"><label for="a_mfah">인증 받는 사람</label><input class="in" id="a_mfah" name="mfa_holder" maxlength="40" value="${esc(a.mfa_holder || '')}" placeholder="이름"></div>
      <div class="f"><label for="a_mfap">폰 끝 4자리</label><input class="in" id="a_mfap" name="mfa_phone_last4" inputmode="numeric" maxlength="4" autocomplete="off" value="${esc(a.mfa_phone_last4 || '')}" placeholder="예: 1234"></div></div>
    ${accField}
    <div class="two"><div class="f"><label for="a_biz">사업자</label><select class="in" id="a_biz" name="business">${opt(BUSINESSES, a.business)}</select></div>
      <div class="f"><label for="a_brand">브랜드</label><input class="in" id="a_brand" name="brand" value="${esc(a.brand || '')}" placeholder="예: 닥터쁘띠"></div></div>
    <div class="f"><label for="a_bm">비즈니스 관리자 이름</label><input class="in" id="a_bm" name="bm_name" value="${esc(a.bm_name || '')}" placeholder="예: 온닥터"></div>
    <div class="two"><div class="f"><label for="a_owner">담당자</label><input class="in" id="a_owner" name="owner_name" value="${esc(a.owner_name || '')}" placeholder="이름"></div>
      <div class="f"><label for="a_team">팀</label><input class="in" id="a_team" name="team" value="${esc(a.team || '')}" placeholder="예: 글로벌"></div></div>
    <fieldset class="f" style="border:0;padding:0;margin-inline:0"><legend class="fl" style="padding:0">결제 카드</legend><div class="chips">${cards.length ? cards.map(c => chip('checkbox', 'card_ids', c.id, cardName(c.id), (a.card_ids || []).includes(c.id))).join('') : '<p class="help">카드 설정에서 먼저 넣어 주세요</p>'}</div>
      <p class="help">끝자리는 카드 설정에 넣은 것을 써요</p></fieldset>
    <fieldset class="f" style="border:0;padding:0;margin-inline:0"><legend class="fl" style="padding:0">결제 방식</legend><div class="chips">${Object.entries(PAY_METHODS).map(([k, v]) => chip('radio', 'pay_method', k, v, a.pay_method === k)).join('')}</div></fieldset>
    <div class="two"><div class="f"><label for="a_amt">기준액·충전 금액</label><input class="in" id="a_amt" name="pay_amount" inputmode="decimal" value="${esc(a.pay_amount ?? '')}" placeholder="모르면 비움"></div>
      <div class="f"><label for="a_cur">돈 단위</label><select class="in" id="a_cur" name="currency">${opt(Object.entries(CUR), a.currency)}</select></div></div>
    <div class="f"><span class="fl">예산(선택)</span><div class="two"><input class="in" name="budget_daily" inputmode="decimal" aria-label="하루 예산" value="${esc(a.budget_daily ?? '')}" placeholder="하루"><input class="in" name="budget_monthly" inputmode="decimal" aria-label="한 달 예산" value="${esc(a.budget_monthly ?? '')}" placeholder="한 달"></div></div>
    <div class="f"><label for="a_memo">메모</label><textarea class="in" id="a_memo" name="memo">${esc(a.memo || '')}</textarea></div>
    <label class="check-line"><input type="checkbox" name="needs_check" ${a.needs_check ? 'checked' : ''}>확인 필요(나중에 맞춰 볼 것)</label>
    ${id ? `<label class="check-line"><input type="checkbox" name="off" ${a.active ? '' : 'checked'}>이제 안 쓰는 계정</label>` : ''}
    <p class="error" id="aerr" role="alert" hidden></p>
    <div class="save"><button type="submit" class="cta">저장</button></div></form>`;
  shell(body, { tab: '#/list', head: { back: '#/ads', backLabel: '광고 계정', title: id ? '계정 고치기' : '계정 넣기', sub: '비밀번호는 폰에서 잠가서 저장해요 — 열람 비밀번호를 아는 관리자만 봐요' } });
  const f = $('#aform');
  // 광고 계정 고르기는 메타(인스타·페이스북)만 — 다른 곳은 아직 연결 전이라 '나중에'만
  const syncAcc = () => {
    if (locked) return;
    const meta = channelPlatform(f.channel.value) === 'meta' || !f.channel.value;
    f.account_id.disabled = !meta; if (!meta) f.account_id.value = '';
    const nm = AD_CHANNELS[f.channel.value] || '', eun = nm && (nm.charCodeAt(nm.length - 1) - 0xAC00) % 28 ? '은' : '는'; // 받침 있으면 '은'
    $('#a_acc_help').textContent = !meta ? `${nm}${eun} 아직 연결 전이에요 — 나중에 골라요`
      : !seen.length ? '메타 연결 전이에요 — 연결되면 여기서 이름으로 골라요'
      : free.length ? '메타에서 보이는 광고 계정 — 이름으로 골라요' : '메타에서 보이는 광고 계정이 모두 등록돼 있어요';
  };
  syncAcc();
  f.channel.onchange = syncAcc;
  if (saved && isAdmin()) $('#pwview').onclick = e => { if (e.target.closest('[data-act=pwshow]')) showSecret(id, $('#pwview')); };
  if (!locked) f.account_id.onchange = () => { const x = seen.find(s => s.account_id === f.account_id.value); if (x && CUR[x.currency]) f.currency.value = x.currency; };
  f.onsubmit = async e => {
    e.preventDefault();
    const num = v => v === '' || v == null ? null : Number(String(v).replace(/[,\s원$]/g, ''));
    const accId = locked ? a.account_id : f.account_id.value || null;
    const pick = accId ? seen.find(x => x.account_id === accId) : null;
    const row = {
      ...(id ? { id } : {}), channel: f.channel.value, platform: channelPlatform(f.channel.value), login_name: f.login_name.value.trim(),
      ...(locked ? {} : { account_id: accId, name: pick ? pick.name || null : accId ? a.name || null : null }), bm_name: f.bm_name.value.trim() || null,
      business: f.business.value, brand: f.brand.value.trim() || null, owner_name: f.owner_name.value.trim() || null, team: f.team.value.trim() || null,
      card_ids: [...f.querySelectorAll('[name=card_ids]:checked')].map(x => x.value), pay_method: (f.querySelector('[name=pay_method]:checked') || {}).value || null,
      pay_amount: num(f.pay_amount.value), currency: f.currency.value, budget_daily: num(f.budget_daily.value), budget_monthly: num(f.budget_monthly.value),
      memo: f.memo.value.trim() || null, needs_check: f.needs_check.checked, active: id ? !f.off.checked : true,
      mfa_method: f.mfa_method.value || null, mfa_holder: f.mfa_holder.value.trim() || null, mfa_phone_last4: f.mfa_phone_last4.value.trim() || null,
    };
    if (id) delete row.platform;
    const secret = $('#a_pw').value, clear = !!(f.secret_clear && f.secret_clear.checked); // 결제 묶음은 DB가 channel로 정함(고치기 칸에 없음)
    const err = !row.channel ? '어떤 계정인지 골라 주세요'
      : !row.login_name ? '로그인 아이디(계정 이름·이메일·@핸들)를 넣어 주세요'
      : row.mfa_phone_last4 && !/^\d{4}$/.test(row.mfa_phone_last4) ? '폰 끝 4자리는 숫자 4개예요'
      : secret && secret.length > 200 ? '비밀번호가 너무 길어요(200자까지)'
      : [row.pay_amount, row.budget_daily, row.budget_monthly].some(v => v != null && (isNaN(v) || v < 0)) ? '금액은 숫자로 넣어 주세요' : '';
    if (err) { $('#aerr').textContent = err; $('#aerr').hidden = false; return; }
    // 계정 저장 → (넣었으면) 폰에서 잠근 상자만 보냄 · 입력칸은 바로 비움 · 비밀번호만 실패하면 그렇게 알림
    $('#a_pw').value = '';
    const done = await saveAndReload(() => S.store.saveAdAccount(row));
    if (!done) return;
    if (secret || clear) {
      try {
        if (secret) await S.store.secretPut(done.id, await Box.seal(vs.public_jwk, done.id, secret), vs.kid);
        else await S.store.secretPut(done.id, null);
      } catch (er) { toast('계정은 저장됐어요 — 비밀번호는 안 됐어요: ' + er.message); go('#/ad/' + done.id); return; }
    }
    toast('저장했어요'); go('#/ads');
  };
}

// ---------- 비밀번호 보기·열람 비밀번호(관리자만) — 열린 개인 열쇠는 이 화면 메모리에만, 30분 뒤 지움(12-17 사용자 '30분으로' — 앱을 잠깐 나가도 열쇠는 그대로, 보이던 평문만 가림) ----------
const VAULT_TTL = 30 * 60e3;
function vaultKey() { if (S.vaultKey && Date.now() - S.vaultKey.at >= VAULT_TTL) S.vaultKey = null; return S.vaultKey ? S.vaultKey.key : null; }
// 열린 값·열쇠 지우기(앱을 나갈 때 · 30초 뒤) — 화면에 남은 평문도 같이
function clearSecrets() { S.vaultKey = null; hidePlain(); }
function hidePlain() { document.querySelectorAll('.pwview').forEach(el => { el.innerHTML = '<button type="button" class="outline-b" data-act="pwshow">비밀번호 보기</button>'; }); }
function askPass(box, label, onPass) {
  box.innerHTML = `<div class="two pwask"><input class="in" type="password" autocomplete="off" aria-label="${label}" placeholder="${label}"><button type="button" class="outline-b">열기</button></div><p class="error" role="alert" hidden></p>`;
  const inp = box.querySelector('input'), err = box.querySelector('.error'), btn = box.querySelector('button');
  const go_ = async () => { const v = inp.value; inp.value = ''; if (!v) return; btn.disabled = true; const m = await onPass(v); btn.disabled = false; if (m) { err.textContent = m; err.hidden = false; inp.focus(); } };
  btn.onclick = go_; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go_(); } }; inp.focus();
}
async function showSecret(accountId, box) {
  const reveal = async key => {
    try {
      const d = await S.store.secretGet(accountId); // 여기서 본 기록이 남음
      const text = await Box.open(key, accountId, d.box);
      if (!box.isConnected || document.hidden) return null; // 그사이 화면을 떠났으면 안 보임
      box.innerHTML = `<div class="pwshow"><code class="in ro" id="pwtext"></code><button type="button" class="outline-b" data-act="pwcopy">복사</button></div><p class="help">30초 뒤 가려져요 · 본 기록이 남아요</p>`;
      $('#pwtext').textContent = text;
      box.querySelector('[data-act=pwcopy]').onclick = () => navigator.clipboard && navigator.clipboard.writeText(text).then(() => toast('복사했어요'), () => toast('복사가 안 됐어요'));
      setTimeout(() => { if (box.isConnected) box.innerHTML = '<button type="button" class="outline-b" data-act="pwshow">비밀번호 보기</button>'; }, 30e3);
      box.querySelector('.help').textContent = '30초 뒤 가려져요 · 연 기록이 남아요 · 복사했으면 붙여 넣은 뒤 지워 주세요';
      return null;
    } catch (e) { return '열 수 없어요: ' + e.message; }
  };
  const k = vaultKey();
  if (k) { const m = await reveal(k); if (m) toast(m); return; }
  askPass(box, '열람 비밀번호', async pass => {
    let ring; try { ring = await S.store.secretKeyring(); } catch (e) { return e.message; }
    const key = ring && await Box.unlock(pass, ring);
    if (!key) return '열람 비밀번호가 달라요';
    S.vaultKey = { key, at: Date.now() };
    return reveal(key);
  });
}
async function renderVault() {
  const vs = await vaultStatus(), views = await S.store.secretViews();
  const accName = id => { const a = (S.data.adAccounts || []).find(x => x.id === id); return a ? adName(a) : '지운 계정'; };
  const when = at => new Date(at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const has = !!vs.public_jwk;
  const pw = (id, label, ph = '') => `<div class="f"><label for="${id}">${label}</label><input class="in" id="${id}" type="password" autocomplete="${id === 'v_old' ? 'current-password' : 'new-password'}" placeholder="${ph}"></div>`;
  const body = `<form class="wl" id="vform" novalidate><div class="lh"><span>열람 비밀번호</span><span>${vs.demo ? '시험판엔 없음' : has ? '정해져 있어요' : '아직 없어요'}</span></div>
    <p class="note">담당자가 넣은 광고 계정 비밀번호는 폰에서 잠가서 저장돼요. 여는 건 이 열람 비밀번호로만 — 콕핏 회사 DB도 못 열어요.${has && vs.set_at ? ` 정한 때 ${esc(when(vs.set_at))} · ${esc(vs.set_by || '')}` : ''}</p>
    ${vs.demo ? '' : has ? `<div class="chips" role="radiogroup" style="margin-top:8px"><label><input type="radio" name="mode" value="change" checked><span class="ck">${ICON.check}</span>바꾸기</label><label><input type="radio" name="mode" value="reset"><span class="ck">${ICON.check}</span>잊었어요 — 새로 정하기</label></div>
      <div id="v_oldwrap">${pw('v_old', '지금 열람 비밀번호')}</div>` : ''}
    ${vs.demo ? '' : pw('v_p1', has ? '새 열람 비밀번호' : '열람 비밀번호', '12자 이상 — 문장처럼 길게') + pw('v_p2', '한 번 더')}
    ${vs.demo ? '' : `<p class="help">잊으면 저장된 비밀번호를 다시 볼 수 없어요(담당자가 다시 넣어야 해요) · 콕핏 번호 4자리와 다르게 · 어디에도 적어 두지 마세요</p>`}
    ${has ? `<label class="check-line" id="v_resetwrap" hidden><input type="checkbox" name="reset">새로 정하면 지금 저장된 비밀번호 ${vs.saved.length}개가 모두 지워져요 — 알겠어요</label>` : ''}
    <p class="error" id="verr" role="alert" hidden></p>
    <div class="lh" style="margin-top:28px"><span>비밀번호 연 기록</span><span>최근 ${views.length}번</span></div>
    ${views.length ? `<div class="kv">${views.map(v => `<div class="r"><span class="k">${esc(when(v.at))}</span><span class="v">${esc(v.who)} · ${esc(accName(v.ad_account_id))}</span></div>`).join('')}</div>` : '<p class="empty">아직 연 기록이 없어요.</p>'}
    ${vs.demo ? '' : `<div class="save"><button type="submit" class="cta">${has ? '바꾸기' : '정하기'}</button></div>`}</form>`;
  shell(body, { tab: '#/list', head: { back: '#/ads', backLabel: '광고 계정', title: '비밀번호 보관', sub: '열람 비밀번호를 아는 관리자만 봐요 · 열 때마다 기록이 남아요' } });
  const f = $('#vform'), mode = () => (f.querySelector('[name=mode]:checked') || {}).value || 'new';
  f.onchange = e => { if (e.target.name === 'mode') { $('#v_oldwrap').hidden = mode() === 'reset'; $('#v_resetwrap').hidden = mode() !== 'reset'; f.querySelector('.cta').textContent = mode() === 'reset' ? '새로 정하기' : '바꾸기'; } };
  f.onsubmit = async e => {
    e.preventDefault();
    if (vs.demo) return;
    const read = id => { const el = $('#' + id); if (!el) return ''; const v = el.value; el.value = ''; return v; };
    const old = read('v_old'), p1 = read('v_p1'), p2 = read('v_p2'), m = mode();
    const fail = t => { $('#verr').textContent = t; $('#verr').hidden = false; };
    const err = m === 'change' && !old ? '지금 열람 비밀번호를 넣어 주세요' : p1.length < 12 ? '12자 이상으로 정해 주세요' : p1 !== p2 ? '두 번 넣은 것이 달라요'
      : /^(.)\1+$/.test(p1) || /^\d+$/.test(p1) ? '같은 글자·숫자만으로는 안 돼요' : m === 'reset' && !f.reset.checked ? '지워진다는 칸에 체크해 주세요' : '';
    if (err) return fail(err);
    f.querySelector('.cta').disabled = true;
    try {
      if (m === 'change') {
        const w = await Box.rewrap(old, p1, await S.store.secretKeyring());
        if (!w) { f.querySelector('.cta').disabled = false; return fail('지금 열람 비밀번호가 달라요'); }
        await S.store.secretRewrap(vs.kid, w);
      } else await S.store.secretSetup(await Box.makeKeyring(p1), m === 'reset');
    } catch (er) { f.querySelector('.cta').disabled = false; return fail('안 됐어요: ' + er.message); }
    clearSecrets(); toast(m === 'change' ? '열람 비밀번호를 바꿨어요' : '열람 비밀번호를 정했어요'); go('#/ads');
  };
}

// ---------- 로그인(계정 하나 — 12-10 사용자 '사용자 통합': 번호 4칸만) ----------
// ---------- 로그인 번호 바꾸기(관리자만 — 12-17 사용자: 대표·직원·관리자 번호를 사용자가 직접) ----------
async function renderPins() {
  const accounts = await S.store.accounts();
  const body = `<form class="wl" id="nform" novalidate>
    <fieldset class="f" style="border:0;padding:0;margin-inline:0"><legend class="fl" style="padding:0">어느 계정</legend><div class="chips">${accounts.map((a, i) => `<label><input type="radio" name="login" value="${esc(a.login_id)}" ${i ? '' : 'checked'}><span class="ck">${ICON.check}</span>${esc(a.name)}</label>`).join('')}</div></fieldset>
    <div class="f"><label for="n_p1">새 번호 4자리</label><input class="in" id="n_p1" type="password" inputmode="numeric" maxlength="4" autocomplete="off"></div>
    <div class="f"><label for="n_p2">한 번 더</label><input class="in" id="n_p2" type="password" inputmode="numeric" maxlength="4" autocomplete="off">
      <p class="help">0으로 시작해도 돼요 · 계정마다 다른 번호 · 바꾸면 그 계정으로 로그인된 기기는 모두 다시 로그인해야 해요</p></div>
    <p class="error" id="nerr" role="alert" hidden></p>
    <div class="save"><button type="submit" class="cta">바꾸기</button></div></form>`;
  shell(body, { tab: '#/list', head: { back: '#/list', backLabel: '목록', title: '로그인 번호 바꾸기', sub: '바꾼 번호는 어디에도 남지 않아요 — 바꿨다는 기록만 남아요' } });
  const f = $('#nform');
  f.onsubmit = async e => {
    e.preventDefault();
    const login = (f.querySelector('[name=login]:checked') || {}).value;
    const p1 = f.n_p1.value, p2 = f.n_p2.value; f.n_p1.value = ''; f.n_p2.value = '';
    const fail = t => { $('#nerr').textContent = t; $('#nerr').hidden = false; };
    if (!/^\d{4}$/.test(p1)) return fail('숫자 4자리로 넣어 주세요');
    if (p1 !== p2) return fail('두 번 넣은 번호가 달라요');
    const mine = login === S.me.login_id;
    if (mine && !confirm('지금 쓰는 계정이에요. 바꾸면 이 기기도 로그아웃돼요 — 바꿀까요?')) return;
    f.querySelector('.cta').disabled = true;
    try { await S.store.setPin(login, p1); } catch (er) { f.querySelector('.cta').disabled = false; return fail(/같은 번호/.test(er.message) ? '다른 계정과 같은 번호예요 — 다르게 정해 주세요' : '안 됐어요: ' + er.message); }
    if (mine) { await S.store.logout(); location.reload(); return; }
    toast('번호를 바꿨어요'); go('#/list');
  };
}

async function renderLogin() {
  const accounts = await S.store.accounts();
  if (accounts.length === 1) return renderPin(accounts[0].login_id);
  // 계정이 여럿일 때만(04 SQL 실행 전) 고르기
  $('#app').innerHTML = `<div class="login">${ICON.ring(72)}<h1>온닥터 콕핏</h1><p class="pl">누구세요?</p>
    <div class="accounts">${accounts.map(a => `<button type="button" class="account" data-login="${esc(a.login_id)}">${esc(a.name)}</button>`).join('')}</div></div>`;
  $('#app').onclick = e => { const b = e.target.closest('[data-login]'); if (b) renderPin(b.dataset.login, true); };
}
function renderPin(loginId, canBack) {
  let pin = '', busy = false;
  // 키패드는 한 번만 그리고, 점·안내만 바꿈(누를 때마다 다시 그리면 키보드 포커스가 사라짐)
  $('#app').innerHTML = `<div class="login">${canBack ? `<button type="button" class="back" data-act="relogin" style="position:absolute;left:8px;top:8px">${ICON.back}<span>뒤로</span></button>` : ''}
    ${ICON.ring(72)}<h1>온닥터 콕핏</h1><p class="pl">비밀번호 4자리</p>
    <div class="pin-dots" role="img"></div><div class="msg" role="alert"></div>
    <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => `<button type="button" class="key" data-k="${k}">${k}</button>`).join('')}<span></span><button type="button" class="key" data-k="0">0</button><button type="button" class="key" data-k="del" aria-label="지우기">${ICON.del}</button></div></div>`;
  const draw = (msg = '') => {
    const dots = $('.pin-dots'); dots.setAttribute('aria-label', `${pin.length}자리 입력`);
    dots.innerHTML = [0, 1, 2, 3].map(i => `<span class="${i < pin.length ? 'on' : ''}"></span>`).join('');
    $('.login .msg').innerHTML = msg ? `<span class="fd r error">${esc(msg)}</span>` : '';
  };
  draw();
  $('#app').onclick = async e => {
    if (e.target.closest('[data-act=relogin]')) return renderLogin();
    const k = e.target.closest('[data-k]'); if (!k || busy) return;
    pin = k.dataset.k === 'del' ? pin.slice(0, -1) : (pin + k.dataset.k).slice(0, 4);
    draw();
    if (pin.length < 4) return;
    busy = true;
    const r = await S.store.login(loginId, pin).catch(err => ({ ok: false, reason: err.message }));
    busy = false;
    if (r.ok) { $('#app').onclick = null; return start(); }
    pin = '';
    draw(r.reason === 'locked' ? `5번 틀려서 잠겼어요. ${(r.retry_seconds || 30) < 60 ? (r.retry_seconds || 30) + '초' : Math.ceil(r.retry_seconds / 60) + '분'} 뒤에 다시 해 주세요` : r.reason === 'wrong' ? `번호가 달라요${r.remaining != null ? ` (${r.remaining}번 더 틀리면 30초 잠김)` : ''}` : '로그인이 안 됐어요: ' + r.reason);
  };
}

// ---------- 공통 ----------
async function saveAndReload(fn) {
  try { const r = await fn(); S.data = await S.store.load(); return r; }
  catch (e) { toast('저장이 안 됐어요: ' + e.message); return null; }
}
function go(h) { if (location.hash === h) render(); else location.hash = h; }

function bizSheet() {
  const wrap = document.createElement('div'); wrap.dataset.sheet = '';
  wrap.innerHTML = `<div class="dim" data-close></div><section class="bs" role="dialog" aria-modal="true" aria-label="사업자 고르기"><div class="grab"></div><h2>누가 내는 돈만 볼까요?</h2>
    ${['', ...BUSINESSES].map(b => `<button type="button" class="biz-row" data-b="${esc(b)}" aria-pressed="${S.biz === b}"><span>${ICON.building(24)}${esc(b === '확인 전' ? '사업자 확인 전' : b || '전체 사업자')}</span>${S.biz === b ? ICON.check : ''}</button>`).join('')}<div class="pad"></div></section>`;
  wrap.onclick = e => { const b = e.target.closest('[data-b]'); if (b) { S.biz = b.dataset.b; localStorage.setItem('cockpit-biz', S.biz); render(); } if (b || e.target.closest('[data-close]')) { wrap.remove(); $('[data-act=biz]')?.focus(); } };
  document.body.appendChild(wrap);
  wrap.querySelector('[aria-pressed=true]')?.focus();
}

function render() {
  const h = location.hash || '#/';
  const [path, q = ''] = h.slice(1).split('?');
  window.scrollTo(0, 0);
  if (path === '/' || path === '') return renderHome();
  if (path === '/list') { const f = new URLSearchParams(q).get('f'); if (f === 'soon' || f === 'check') { history.replaceState(null, '', '#/' + f); return f === 'soon' ? renderSoon() : renderCheck(); } return renderList(q); }
  if (path === '/soon') return renderSoon();
  if (path === '/check') return renderCheck();
  if (path === '/new') { const pre = S.prefill; S.prefill = null; return renderForm(null, pre); }
  if (path === '/cards') return canEdit() ? renderCards() : go('#/list');
  if (path === '/ads') return canEdit() ? renderAds() : go('#/list');
  if (path === '/vault') return isAdmin() ? renderVault() : go('#/list');
  if (path === '/pins') return isAdmin() ? renderPins() : go('#/list');
  let m;
  if ((m = path.match(/^\/p\/(.+)$/))) return renderDetail(m[1]);
  if ((m = path.match(/^\/edit\/(.+)$/))) return renderForm(m[1]);
  if ((m = path.match(/^\/card\/(.+)$/))) return canEdit() ? renderCardForm(m[1] === 'new' ? null : m[1]) : go('#/list');
  if ((m = path.match(/^\/ad\/(.+)$/))) return canEdit() ? renderAdForm(m[1] === 'new' ? null : m[1], new URLSearchParams(q)) : go('#/list');
  go('#/');
}

document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) { if (S.result && !g.closest('.bs') && g.dataset.go !== '#/') S.result = null; go(g.dataset.go); return; }
  const fl = e.target.closest('[data-filter]'); if (fl) { S.openEnded = false; go('#/list?f=' + fl.dataset.filter); return; }
  const a = e.target.closest('[data-act]'); if (!a || !S.me) return;
  const act = a.dataset.act;
  if (act === 'biz') bizSheet();
  if (act === 'home') {
    S.result = null; S.paste = false; S.pasteText = '';
    if (!['', '#', '#/'].includes(location.hash)) return go('#/');
    S.store.load().then(d => { S.data = d; render(); toast('새로 불러왔어요'); }).catch(er => toast('불러오지 못했어요: ' + er.message));
  }
  if (act === 'pick') { import('./ocr.js').then(m => m.warmUp()); $('#pick').click(); }
  if (act === 'paste') { S.paste = true; render(); $('#pasteText') && $('#pasteText').focus(); }
  if (act === 'pasteCancel') { S.paste = false; S.pasteText = ''; render(); }
  if (act === 'pasteGo') { const t = $('#pasteText').value; S.pasteText = ''; S.busy = '읽고 있어요'; render(); checkText(t); }
  if (act === 'clear') { S.result = null; render(); $('[data-act=pick]')?.focus(); }
  if (act === 'fold') { S.openEnded = !S.openEnded; render(); }
  if (act === 'ask' && S.result && S.result.check) { const id = S.result.check.id; S.store.askCheck(id).then(() => { const at = new Date().toISOString(); const c = S.data.checks.find(x => x.id === id); if (c) c.asked_at = at; if (S.result && S.result.check && S.result.check.id === id) S.result.check.asked_at = at; render(); }).catch(err => toast('남기지 못했어요: ' + err.message)); }
  if (act === 'newFrom' && S.result) {
    const p = S.result.parsed;
    S.prefill = { name: S.result.hint || p.merchant || '', aliases: [merchantKey(p.merchant) ? p.merchant.split('*')[0].replace(/^\([A-Z]{2}\)/, '').trim() : ''].filter(Boolean), amount: p.amount, currency: p.currency || 'KRW', card_ids: S.result.card ? [S.result.card.id] : [], needs_check: true };
    S.result = null;
    go('#/new');
  }
  if (act === 'resetDemo') { if (confirm('넣고 고친 것을 지우고 예시 데이터를 처음으로 되돌릴까요?')) { S.store.reset(); location.reload(); } }
  if (act === 'logout') { if (confirm('로그아웃할까요? 다음에 숫자 4자리를 다시 눌러야 해요')) S.store.logout().then(() => { location.hash = '#/'; location.reload(); }); }
});
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; const sh = document.querySelector('[data-sheet]'); if (sh) { sh.remove(); $('[data-act=biz]')?.focus(); } else if (S.result) { S.result = null; render(); $('[data-act=pick]')?.focus(); } });
document.addEventListener('change', e => { if (e.target.id === 'pick') { const f = e.target.files[0]; e.target.value = ''; onImage(f); } });
window.addEventListener('hashchange', () => S.me && render());
// 앱으로 돌아오면 다시 읽음(그사이 들어온 광고 청구) — 넣기·고치기 화면은 쓰던 글이 지워지지 않게 다시 그리지 않음
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { hidePlain(); return; } // 앱을 나가면 보이던 평문만 가림(열쇠는 30분까지)
  if (!S.me || !S.data) return;
  try { S.data = await S.store.load(); } catch { return; }
  if (!document.querySelector('form')) render();
});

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
  if (!S.store) { $('#app').innerHTML = `<div class="login">${ICON.ring(72)}<h1>온닥터 콕핏</h1><p class="pl">아직 연결 준비 중이에요.</p></div>`; return; }
  S.me = await S.store.session().catch(() => null);
  if (!S.me) return renderLogin();
  $('#app').onclick = null;
  S.data = await S.store.load();
  if (location.hash.startsWith('#/?shared') || new URLSearchParams(location.search).has('shared')) { history.replaceState(null, '', location.pathname + '#/'); }
  render();
  if (shared) shared.image ? onImage(shared.image) : (shared.text.trim() && (S.busy = '읽고 있어요', render(), checkText(shared.text)));
}
// PC에 '앱으로 설치'해 처음 열 때만 폰 크기 창으로(12-17 사용자 '모바일 크기로 나와도 돼') — 그 뒤엔 사람이 바꾼 크기를 크롬·엣지가 기억
if (matchMedia('(display-mode: standalone) and (pointer: fine)').matches && !localStorage.getItem('cockpit-win')) { try { window.resizeTo(430, 900); } catch {} localStorage.setItem('cockpit-win', '1'); }
if ('serviceWorker' in navigator && !window.COCKPIT_FAKE) navigator.serviceWorker.register('./sw.js').catch(() => {});
start();
