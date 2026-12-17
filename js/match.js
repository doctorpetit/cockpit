// 읽은 문자 ↔ 정기 결제 맞추기. 규칙 = 러프 설계 3-6
// state: found(찾았어요) · repeat(여러 번째) · similar(비슷해요) · rejected(거절) · unknown(모르는 결제)

// 앱에 없는 결제일 때 찍힌 이름 풀이(모르는 결제·거절 화면 한 줄)
const HINTS = [
  ['WEIXIN', '위챗페이(중국 결제)'], ['ALIPAY', '알리페이(중국 결제)'], ['AMZ', '아마존'], ['AMAZON', '아마존'],
  ['FACEBK', '메타(페이스북·인스타) 광고'], ['FACEBOOK', '메타(페이스북·인스타) 광고'], ['TIKTOK', '틱톡 광고'], ['GOOGLE', '구글'], ['APPLE', '애플'],
  ['OPENAI', '챗GPT'], ['CHATGPT', '챗GPT'], ['ANTHROPIC', '클로드'], ['CLAUDE', '클로드'], ['ADOBE', '어도비'],
  ['FIGMA', '피그마'], ['SLACK', '슬랙'], ['NOTION', '노션'], ['MICROSOFT', '마이크로소프트'], ['MSFT', '마이크로소프트'],
  ['CAPCUT', 'CapCut(영상 편집)'], ['HEYGEN', 'HeyGen(AI 영상)'], ['PAYPAL', '페이팔'],
];

const USD_KRW = 1450; // 원·달러를 대략 견줄 때만

export function merchantKey(s) {
  return String(s || '').replace(/^\([A-Z]{2}\)/, '').split('*')[0].replace(/[\s.\-_]/g, '').toUpperCase();
}

function hintFor(merchant) {
  const k = merchantKey(merchant);
  const h = HINTS.find(([p]) => k.startsWith(p));
  return h ? h[1] : null;
}

// 같은 찍힌 이름이 여러 결제면(어도비 CC·프리미어·팬톤) 금액·카드가 맞는 쪽
function findSub(subs, merchant, p, card, checks) {
  const k = merchantKey(merchant);
  if (!k) return null;
  const hits = subs.filter(s => (s.aliases || []).some(a => { const ak = merchantKey(a); return ak && k.startsWith(ak); }));
  if (hits.length < 2) return hits[0] || null;
  const cardOk = s => !card || !s.card_ids || !s.card_ids.length || s.card_ids.includes(card.id);
  // 금액·카드가 맞는 쪽 → 여럿이면 결제일이 문자 날짜와 가까운 쪽(클로드 ad·cs처럼 같은 금액 두 계정)
  const dayGap = s => { if (!p.date || !s.day) return 99; const d = +p.date.slice(8, 10); const g = Math.abs(d - s.day); return Math.min(g, 31 - g); };
  const best = list => list.slice().sort((a, b) => dayGap(a) - dayGap(b))[0];
  const both = hits.filter(s => amountOk(s, p, checks).ok && cardOk(s));
  if (both.length) return best(both);
  const amt = hits.filter(s => amountOk(s, p, checks).ok);
  return amt.length ? best(amt) : best(hits);
}

// 평소 범위: 적어 둔 범위 + 최근 5번 기록 → ±20%
function usualRange(sub, checks) {
  const past = checks.filter(c => c.sub_id === sub.id && c.status === '승인' && c.currency === sub.currency && c.amount != null)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).slice(0, 5).map(c => +c.amount);
  const vals = past.concat([sub.usual_min, sub.usual_max].filter(v => v != null).map(Number));
  if (!vals.length) return null;
  return { min: Math.min(...vals), max: Math.max(...vals) };
}

function amountOk(sub, p, checks) {
  if (p.amount == null) return { ok: true };
  if (sub.kind !== 'usage' && sub.amount != null) {
    let want = +sub.amount, got = p.amount, tol = sub.approx ? 0.15 : 0.001;
    if (sub.currency && p.currency && sub.currency !== p.currency) {
      // 달러 결제를 원화로 적어 둔 것 등: 원·달러만 대략 환율로 견줌(±15%), 다른 돈 단위는 견줄 수 없음
      const k = c => c === 'KRW' ? 1 : c === 'USD' ? USD_KRW : null;
      if (k(sub.currency) == null || k(p.currency) == null) return { ok: false, why: '평소와 다른 돈 단위예요' };
      want *= k(sub.currency); got *= k(p.currency); tol = Math.max(tol, 0.15);
    }
    const ok = Math.abs(got - want) <= want * tol;
    return { ok, why: ok ? null : (got > want ? '평소보다 많아요' : '평소보다 적어요') };
  }
  const r = usualRange(sub, checks);
  if (sub.currency && p.currency && sub.currency !== p.currency) return { ok: false, why: '평소와 다른 돈 단위예요', range: r };
  if (!r) return { ok: true, range: r };
  if (p.amount > r.max * 1.2) return { ok: false, why: '평소보다 많아요', range: r };
  if (p.amount < r.min * 0.8) return { ok: false, why: '평소보다 적어요', range: r };
  return { ok: true, range: r };
}

export function matchSms(p, { subs = [], cards = [], checks = [] } = {}) {
  if (!p) return null;
  const card = (p.last4 && cards.find(c => c.last4 && c.last4 === p.last4 && (!c.issuer || !p.issuer || c.issuer === p.issuer))) || null;
  const sub = findSub(subs, p.merchant, p, card, checks);
  const out = { state: 'unknown', parsed: p, sub, card, hint: hintFor(p.merchant), nth: 1, times: [], dayTotal: null, why: null, range: null, duplicate: false };

  if (p.status === '거절') out.state = 'rejected';
  else if (sub) {
    const a = amountOk(sub, p, checks);
    out.range = a.range || null;
    const otherCard = card && sub.card_ids && sub.card_ids.length && !sub.card_ids.includes(card.id);
    if (!a.ok) { out.state = 'similar'; out.why = a.why; }
    else if (otherCard) { out.state = 'similar'; out.why = '평소와 다른 카드예요'; }
    else out.state = 'found';

    // 같은 날 · 같은 카드 · 같은 결제 · 같은 금액 묶음
    if (out.state === 'found' && p.status === '승인' && p.date) {
      const same = checks.filter(c => c.date === p.date && c.sub_id === sub.id && c.status === '승인'
        && +c.amount === p.amount && c.currency === p.currency && (c.card_id || null) === (card ? card.id : null));
      out.duplicate = same.some(c => c.time === p.time);
      const times = [...new Set(same.map(c => c.time).concat(p.time ? [p.time] : []))].sort();
      out.nth = times.indexOf(p.time) + 1 || times.length;
      out.times = times;
      out.dayTotal = Math.round(times.length * p.amount * 100) / 100;
      if (times.length > 1) out.state = 'repeat';
    }
  }
  // 남기는 것(카드 끝 네 자리·사람 이름·원문 X)
  out.record = { date: p.date, time: p.time, merchant: p.merchant, amount: p.amount, currency: p.currency,
    country: p.country, status: p.status, card_id: card ? card.id : null, sub_id: sub ? sub.id : null, state: out.state };
  return out;
}
