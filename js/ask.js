// 질문으로 찾기(12-17) — '12월 10일에 나간 3만 원 정도 뭐지?' → 날짜·금액·이름 말을 뽑아 정기 결제 후보를 찾음
// AI 없이 규칙만 · 아무 데도 보내거나 남기지 않음 · 범위 = 결제일 ±2일(지난주는 ±3일), 금액 ±20%
const USD_KRW = 1450; // 원·달러를 대략 견줄 때만(match.js와 같은 값)
const DAY = 86400000;
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const num = s => Number(String(s).replace(/,/g, ''));
const norm = s => String(s || '').replace(/[\s.\-_()·]/g, '').toUpperCase();
const STOP = new Set(['나간', '나간거', '나온', '빠진', '정도', '되는', '금액', '뭐지', '뭐야', '뭔지', '뭐예요', '결제', '결제된', '이거', '그거', '카드', '카드로', '무슨', '어디', '얼마']);

// 날짜·금액이 하나도 없으면 질문이 아님 → null
export function parseQuestion(text, today = new Date()) {
  let s = String(text || '').trim();
  if (!s) return null;
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let date = null, tol = 2, m;
  const cut = re => { s = s.replace(re, ' '); };
  const past = (y, mo, d) => { // 앞날이면 한 해 전(달만 쓰면 한 달 전)
    const x = new Date(y, mo, d);
    return x.getMonth() === ((mo % 12) + 12) % 12 && x.getDate() === d ? x : null;
  };
  if ((m = s.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/))) {
    let d = past(t0.getFullYear(), +m[1] - 1, +m[2]); if (d && d > t0) d = past(t0.getFullYear() - 1, +m[1] - 1, +m[2]);
    date = d; cut(m[0]);
  } else if ((m = s.match(/(?<![\d,.])(\d{1,2})[./](\d{1,2})(?![\d,.])(?!\s*(?:달러|불|원|만|천|USD|\$))/i)) && +m[1] >= 1 && +m[1] <= 12) {
    let d = past(t0.getFullYear(), +m[1] - 1, +m[2]); if (d && d > t0) d = past(t0.getFullYear() - 1, +m[1] - 1, +m[2]);
    date = d; cut(m[0]);
  } else if ((m = s.match(/(\d{1,2})\s*일\s*전/))) {
    date = new Date(t0 - +m[1] * DAY); cut(m[0]);
  } else if ((m = s.match(/(?<![\d,.])(\d{1,2})\s*일(?!\s*전)/))) {
    let d = past(t0.getFullYear(), t0.getMonth(), +m[1]); if (!d || d > t0) d = past(t0.getFullYear(), t0.getMonth() - 1, +m[1]);
    date = d; cut(m[0]);
  } else if ((m = s.match(/오늘/))) { date = t0; cut(m[0]); }
  else if ((m = s.match(/엊그제|그저께|그제/))) { date = new Date(t0 - 2 * DAY); cut(m[0]); }
  else if ((m = s.match(/어제/))) { date = new Date(t0 - DAY); cut(m[0]); }
  else if ((m = s.match(/지난\s*주|저번\s*주/))) { date = new Date(t0 - 7 * DAY); tol = 3; cut(m[0]); }

  let amount = null, currency = 'KRW';
  if ((m = s.match(/([\d,]+(?:\.\d+)?)\s*(?:달러|불|USD)|\$\s*([\d,]+(?:\.\d+)?)/i))) { amount = num(m[1] || m[2]); currency = 'USD'; cut(m[0]); }
  else if ((m = s.match(/(\d+(?:\.\d+)?)\s*만\s*(?:(\d)\s*천)?\s*원?/))) { amount = Math.round(num(m[1]) * 10000 + (m[2] ? +m[2] * 1000 : 0)); cut(m[0]); }
  else if ((m = s.match(/(\d+)\s*천\s*원?/))) { amount = +m[1] * 1000; cut(m[0]); }
  else if ((m = s.match(/(\d{1,3}(?:,\d{3})+|\d{3,})\s*원?/))) { amount = num(m[1]); cut(m[0]); }
  else if ((m = s.match(/(\d+)\s*원/))) { amount = +m[1]; cut(m[0]); }

  if (!date && amount == null) return null;
  return { date: date ? iso(date) : null, tol, amount, currency, rest: s.replace(/\s+/g, ' ').trim() };
}

const krw = (v, cur) => cur === 'USD' ? v * USD_KRW : cur === 'KRW' || !cur ? v : null;

// 결제일과 묻는 날짜 사이 날 수(가장 가까운 번) — 결제일이 안 적혀 있으면 null
function dayGap(p, date) {
  const q = new Date(date + 'T00:00:00');
  const step = { '1m': 1, '6m': 6, '1y': 12, '2y': 24 }[p.cycle];
  if (!step) return null;
  const base = p.next_date ? new Date(p.next_date + 'T00:00:00') : null;
  const day = p.pay_day || (base && base.getDate());
  if (!day) return null;
  const at = (y, mo) => new Date(y, mo, Math.min(day, new Date(y, mo + 1, 0).getDate()));
  let best = Infinity;
  if (step === 1) for (const k of [-1, 0, 1]) best = Math.min(best, Math.abs(at(q.getFullYear(), q.getMonth() + k) - q));
  else if (base) for (let k = -40; k <= 40; k++) best = Math.min(best, Math.abs(at(base.getFullYear(), base.getMonth() + k * step) - q));
  else return null;
  return Math.round(best / DAY);
}

// 금액 차이(0 = 딱 맞음, 0.2 넘으면 아님) — 견줄 금액이 없으면 null
function amountDiff(p, q) {
  const got = krw(q.amount, q.currency);
  if (got == null) return null;
  if (p.amount != null) { const want = krw(+p.amount, p.currency); return want ? Math.abs(got - want) / want : null; }
  const lo = p.usual_min != null ? krw(+p.usual_min, p.currency) : null, hi = p.usual_max != null ? krw(+p.usual_max, p.currency) : null;
  if (lo == null && hi == null) return null;
  const a = lo ?? hi, b = hi ?? lo;
  if (got >= a && got <= b) return 0;
  return got < a ? (a - got) / a : (got - b) / b;
}

// main = 날짜·금액 다 맞는 것(가까운 순), noDate = 결제일이 안 적혀 금액만 맞는 것
export function findByQuestion(q, payments, { cards = [] } = {}) {
  let list = payments.filter(p => p.active && p.cycle !== 'usage');
  // 카드 별칭 말이 있으면 그 카드로 내는 결제만 · 결제 이름 말이 있으면 그 결제만
  let rest = norm(q.rest);
  const cardHit = cards.filter(c => c.alias && norm(c.alias).length >= 2 && rest.includes(norm(c.alias)));
  if (cardHit.length) {
    const ids = new Set(cardHit.map(c => c.id));
    const byCard = list.filter(p => (p.card_ids || []).some(id => ids.has(id)));
    if (byCard.length) list = byCard;
    for (const c of cardHit) rest = rest.replace(norm(c.alias), ' ');
  }
  const words = String(q.rest || '').split(/[\s,.?!~]+/).map(w => w.replace(/(으로|에서|에|로|의|는|은|이|가|를|을|쯤|정도|요)$/, ''))
    .filter(w => w.length >= 2 && !STOP.has(w) && !/^\d+$/.test(w)).map(norm).filter(w => w.length >= 2 && (!cardHit.length || rest.includes(w)));
  if (words.length) {
    const byName = list.filter(p => [p.name, ...(p.aliases || [])].some(n => words.some(w => norm(n).includes(w))));
    if (byName.length) list = byName;
  }
  const main = [], noDate = [];
  for (const p of list) {
    const diff = q.amount != null ? amountDiff(p, q) : 0;
    if (diff == null || diff > 0.2 + 1e-9) continue;
    const gap = q.date ? dayGap(p, q.date) : null;
    if (q.date && gap == null) { if (q.amount != null) noDate.push({ p, gap, diff }); continue; }
    if (gap != null && gap > q.tol) continue;
    main.push({ p, gap, diff });
  }
  const score = x => (x.gap ?? 0) / (q.tol + 1) + x.diff * 2; // 질문 금액은 대략이라 날짜를 더 믿음
  main.sort((a, b) => score(a) - score(b));
  noDate.sort((a, b) => a.diff - b.diff);
  return { main: main.slice(0, 5), noDate: noDate.slice(0, 3) };
}
