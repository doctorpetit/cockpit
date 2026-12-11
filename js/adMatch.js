// 카드 문자 ↔ 광고 플랫폼 결제 내역(가져온 청구) 맞추기 — 요청서 12-11 B안 · 규칙 = docs/2026-12-11_광고비연동_첫단계_Fable.md 5장
// 문자 1통 ↔ 청구 1건(한 번 짝지은 청구는 다른 문자에 안 씀) · 하나로 좁혀질 때만 '확정', 아니면 '확인 필요 + 후보'
// 허용 폭(시각 10분·넓힌 36시간·기다림 15분)은 첫 2주 실제 차이를 재서 다시 정함(문서 5-3)

export const AD_PLATFORMS = { meta: '메타', tiktok: '틱톡', google: '구글', amazon: '아마존', etc: '기타' };
// 어떤 계정(12-11 사용자 '셀렉트박스로') → 결제 묶음: 인스타·페이스북은 둘 다 메타 결제(DB 트리거와 같은 규칙)
export const AD_CHANNELS = { instagram: '인스타그램', facebook: '페이스북', amazon: '아마존', tiktok: '틱톡', google: '구글', etc: '기타' };
export const channelPlatform = ch => (ch === 'instagram' || ch === 'facebook' ? 'meta' : ch);
export const adName = a => a.login_name || a.name || a.account_id || '이름 없음'; // 사람이 알아보는 이름
const NEAR = 10 * 60e3, WIDE = 36 * 3600e3, WAIT = 15 * 60e3;

// 문자에 찍힌 이름 → 플랫폼(지금은 메타만 맞춤 — 다른 곳은 API가 붙으면 여기 한 줄)
export function adPlatformOf(merchant) {
  const k = String(merchant || '').replace(/^\([A-Z]{2}\)/, '').trim().toUpperCase();
  if (/^(FACEBK|FACEBOOK|META)/.test(k)) return 'meta';
  return null;
}
// 'FACEBK *7F' → '7F' (메타 참조 번호의 일부 — 메타 도움말 「신용카드 내역서에서 Meta 광고 비용 찾기」)
export function refCode(merchant) {
  const m = String(merchant || '').match(/\*\s*([A-Z0-9]{2,12})\s*$/i);
  return m ? m[1].toUpperCase() : null;
}
// 문자 글자가 참조 번호의 앞인지 뒤인지는 아직 모름(문서 2-3 '추정') → 둘 다 받음. 첫 문자 1통 견줘 보고 한쪽으로 좁힘
const refHit = (ref, code) => !!(ref && code) && (String(ref).toUpperCase().startsWith(code) || String(ref).toUpperCase().endsWith(code));

const checkTime = c => (c.paid_date && c.paid_time ? Date.parse(`${c.paid_date}T${c.paid_time}:00+09:00`) : NaN);
const sameMoney = (a, b) => a != null && b != null && Math.abs(+a - +b) < 0.005;

// checks: 문자 기록(cockpit_sms_checks) · charges: 가져온 청구(cockpit_ad_charges) · accounts: 등록 광고 계정 · lastFetched: { meta: ISO }(마지막으로 가져온 때)
// 돌려줌: Map(check.id → { state, account, charge, how, why, candidates })
//   state: matched(확정) · ambiguous(여럿 — 확인 필요) · waiting(아직 안 들어옴) · none(가져왔는데 없음 — 확인 필요) · off(연동 전)
// 틀린 확정을 막는 3가지(12-11 코덱스 검토): ① 문자 카드와 계정 카드가 다르면 후보 X ② 청구 1건을 문자 여러 통이 나눠 가지면 확정 X
//   ③ 짝은 '서로 하나뿐'일 때만 먼저 정하고, 남은 건 후보 계정이 하나 + 그 청구를 노리는 문자 수 ≤ 청구 수일 때만 확정
export function matchAds(checks, charges, accounts, lastFetched = {}) {
  const acc = new Map(accounts.map(a => [a.id, a]));
  const out = new Map();
  const targets = checks
    .map(c => ({ c, platform: c.status === '승인' ? adPlatformOf(c.merchant) : null, t: checkTime(c), code: refCode(c.merchant) }))
    .filter(x => x.platform && !isNaN(x.t));
  const cardOk = (x, g) => { const cs = acc.get(g.ad_account_id).card_ids || []; return !x.c.card_id || (g.card_id ? g.card_id === x.c.card_id : !cs.length || cs.includes(x.c.card_id)); };
  const pool = (x, span) => charges.filter(g => (g.kind || 'charge') === 'charge' && acc.has(g.ad_account_id)
    && acc.get(g.ad_account_id).platform === x.platform && g.currency === x.c.currency && sameMoney(g.amount, x.c.amount)
    && Math.abs(Date.parse(g.charged_at) - x.t) <= span);
  const nearest = (list, t) => list.slice().sort((a, b) => Math.abs(Date.parse(a.charged_at) - t) - Math.abs(Date.parse(b.charged_at) - t))[0];
  const accountsOf = list => [...new Set(list.map(g => g.ad_account_id))];

  // 문자마다 후보 청구: 시각 ±10분·금액·카드 → 참조 번호가 맞는 게 있으면 그것만(없으면 ±36시간에서 참조 번호로)
  for (const x of targets) {
    const near = pool(x, NEAR);
    let cands = near.filter(g => cardOk(x, g));
    const byRef = x.code ? cands.filter(g => refHit(g.reference, x.code)) : [];
    const wide = x.code && !byRef.length ? pool(x, WIDE).filter(g => cardOk(x, g) && refHit(g.reference, x.code)) : [];
    x.byRef = byRef.length > 0 || wide.length > 0;
    x.cands = byRef.length ? byRef : wide.length ? wide : cands;
    x.cardOff = !x.cands.length && near.length ? near : null; // 시각·금액은 맞는데 카드가 다른 청구
  }
  const how = x => x.byRef ? '참조 번호' : x.c.card_id ? '시각·금액·카드' : '시각·금액';
  const fixed = new Set(); // 짝이 정해진 청구
  const done = new Set();
  // 서로 하나뿐인 짝부터(같은 계정 같은 금액 여러 통도 시각으로 하나씩)
  for (let changed = true; changed;) {
    changed = false;
    for (const x of targets) {
      if (done.has(x)) continue;
      const mine = x.cands.filter(g => !fixed.has(g.id));
      if (mine.length !== 1) continue;
      const g = mine[0];
      const rivals = targets.filter(y => y !== x && !done.has(y) && y.cands.some(h => h.id === g.id));
      if (rivals.length) continue;
      fixed.add(g.id); done.add(x); changed = true;
      out.set(x.c.id, { state: 'matched', account: acc.get(g.ad_account_id), charge: g, how: how(x), why: null, candidates: [] });
    }
  }
  for (const x of targets) {
    if (done.has(x)) continue;
    const mine = x.cands.filter(g => !fixed.has(g.id));
    const ids = accountsOf(mine);
    const last = lastFetched[x.platform] ? Date.parse(lastFetched[x.platform]) : NaN;
    const res = (state, extra = {}) => out.set(x.c.id, { state, account: null, charge: null, how: null, why: null, candidates: [], ...extra });
    if (ids.length === 1) {
      const rivals = targets.filter(y => !done.has(y) && y.cands.some(h => mine.some(g => g.id === h.id)));
      if (rivals.length <= mine.length) { out.set(x.c.id, { state: 'matched', account: acc.get(ids[0]), charge: nearest(mine, x.t), how: how(x), why: null, candidates: [] }); continue; }
      if (!isNaN(last) && last < x.t + WAIT) { res('waiting'); continue; }
      res('ambiguous', { why: '같은 금액 문자가 더 있어요', candidates: [acc.get(ids[0])] }); continue;
    }
    if (ids.length > 1) { res('ambiguous', { candidates: ids.map(id => acc.get(id)) }); continue; }
    if (x.cardOff) { res('ambiguous', { why: '등록한 카드와 달라요', candidates: accountsOf(x.cardOff).map(id => acc.get(id)) }); continue; }
    const mineAcc = accounts.filter(a => a.platform === x.platform && a.active !== false);
    if (!mineAcc.some(a => a.account_id) || isNaN(last)) { res('off'); continue; }
    if (last < x.t + WAIT) { res('waiting'); continue; }
    // 없음: 그 카드를 쓰는 계정 → 기준액(또는 + 부가세 10%)이 문자 금액과 같은 계정을 위로
    const useCard = a => !x.c.card_id || !(a.card_ids || []).length || a.card_ids.includes(x.c.card_id);
    const payOk = a => a.currency === x.c.currency && (sameMoney(a.pay_amount, x.c.amount) || sameMoney(Math.round(a.pay_amount * 1.1 * 100) / 100, x.c.amount));
    res('none', { candidates: mineAcc.filter(useCard).sort((a, b) => payOk(b) - payOk(a)).slice(0, 5) });
  }
  return out;
}

// 결과 화면 한 줄: '메타 · ○○ 광고 계정 · 담당 ○○ · 사업자'
export function adLine(a) {
  return [AD_CHANNELS[a.channel] || AD_PLATFORMS[a.platform] || a.platform, adName(a), a.owner_name ? '담당 ' + a.owner_name : '', a.business && a.business !== '확인 전' ? a.business : ''].filter(Boolean).join(' · ');
}
