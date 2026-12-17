// 카드 승인 문자 글자 → 결제 정보. 사진·원문은 여기서 끝(저장 X).
// 사람 이름·주소 줄은 읽지 않고 버림. last4는 카드를 찾는 데만 쓰고 문자 기록엔 저장하지 않음.

const COUNTRY = {
  '아일': '아일랜드', IE: '아일랜드', '싱가': '싱가포르', SG: '싱가포르',
  '미국': '미국', US: '미국', '중국': '중국', CN: '중국', '일본': '일본', JP: '일본',
  '영국': '영국', GB: '영국', '홍콩': '홍콩', HK: '홍콩', '독일': '독일', DE: '독일',
  '네덜': '네덜란드', NL: '네덜란드', '캐나': '캐나다', CA: '캐나다', '호주': '호주', AU: '호주',
};
const CUR = 'KRW|USD|CNY|JPY|EUR|GBP|HKD|SGD|AUD|CAD';
// 카드사(앱 카드 설정의 이름으로) — 12-17 삼성 해외승인 0건 → 국민·신한 밖도 읽음
const ISSUERS = [['신한', '신한'], ['국민|KB', 'KB국민'], ['삼성', '삼성'], ['현대', '현대'], ['롯데', '롯데'], ['하나', '하나'], ['우리', '우리'], ['BC|비씨', 'BC'], ['NH|농협', 'NH농협'], ['카카오', '카카오페이']];
const ISSUER_RE = ISSUERS.map(x => x[0]).join('|');
// 문자 머리 '[Web발신]' — 사진 읽기에서 [Webs]·[Web®]·[//66발신]처럼 깨짐
export const WEBTAG = /^\[\s*(?:w\s*e\s*b|[\\/|]+\s*66|[\\/|]{2,})[^\]]{0,8}\]/i;
// 결제와 상관없는 줄(안내·사람 이름·주소·누적·할부)
const NOISE = [
  /^\[web발신\]$/i, WEBTAG, /^알림$/, /^\[[^\]]*카드\]/, /님$/, /kbcard\.com|shinhancard\.com|https?:/i,
  /^누적/, /^(일시불|\d+개월)$/, /^신한카드 ?승인안내$/, /발신/, /^[가-힣]\*[가-힣*]{1,3}/,
];

function pad(n) { return String(n).padStart(2, '0'); }

function toNumber(s, currency) {
  if (currency === 'KRW' || currency === 'JPY') return Number(s.replace(/[.,]/g, '')); // 소수점 없는 돈
  // 달러 등: 마지막 구분자가 소수점(점 뒤 두 자리)
  const m = s.match(/^([\d.,]*?)[.,](\d{1,2})$/);
  return m ? Number(m[1].replace(/[.,]/g, '') + '.' + m[2]) : Number(s.replace(/[.,]/g, ''));
}

export function parseSms(text, now = new Date()) {
  if (!text) return null;
  // 글자 읽기 잡음 바로잡기: 시각 12;59 → 12:59, 여러 칸 띄움 하나로(줄바꿈은 둠)
  const lines = String(text).replace(/(\d{1,2})[;：](\d{2})/g, '$1:$2')
    .split(/\r?\n/).map(l => l.replace(/[ \t ]+/g, ' ').trim()).filter(Boolean);
  const body = lines.filter(l => !/^\[[^\]]*카드\]/.test(l) && !WEBTAG.test(l) && !/^알림$/.test(l));
  const all = body.join('\n');
  // 카드 문자인지: 카드사 이름이 있어야 함. '승인' 글자는 사진 읽기에서 깨질 수 있어 금액이 있으면 승인으로 봄
  if (!new RegExp(`(${ISSUER_RE}|카드)`).test(all)) return null;
  const hasMoney = new RegExp(`\\((${CUR})\\)|\\b(${CUR})\\s*\\d|\\d원`).test(all);
  if (!/(승인|거절|취소)/.test(all) && !hasMoney) return null;
  if (/^\[KB국민카드\]/m.test(String(text).trim()) && !hasMoney && !/거절/.test(all)) return null;

  const r = { issuer: null, corporate: false, last4: null, amount: null, currency: null,
    date: null, time: null, country: null, merchant: null, status: '승인', reason: null };

  const iss = ISSUERS.find(([re]) => new RegExp(re).test(all));
  if (iss) r.issuer = iss[1];
  if (/기업|법인/.test(all)) r.corporate = true;

  // 카드 끝자리 3~4자리(가린 '5*5*'도) — 회사 이름 바로 뒤나 '(기업)' 앞, '신한…승인 0000'
  const l4 = all.match(/(?:국민카드|승인)\s*([\d*]{3,4})(?=\s|님|\(|승인|해외|$)/m) || all.match(/^([\d*]{3,4})\(기업\)/m)
    || all.match(/(?:삼성|현대|롯데|하나|우리|BC|비씨|NH|농협)(?:카드)?\s*([\d*]{4})(?=\s|[가-힣]|$)/) // 삼성0000해외승인
    || all.match(/\((\d{4})\)/); // 신한(0000)해외승인정정 · 고*덕(0000)
  if (l4) r.last4 = l4[1];

  // 상태
  const rej = all.match(/거절[:：]?\s*([^\n]*)/);
  if (rej) { r.status = '거절'; r.reason = rej[1].trim() || null; }
  else if (/정정|금액변경/.test(all)) r.status = '정정'; // 해외승인정정 … 금액변경 = 먼저 온 승인의 금액이 바뀜(새 결제 X)
  else if (/취소/.test(all)) r.status = '취소'; // 승인취소 · 신한해외취소

  // 날짜·시각
  const dt = all.match(/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/) || all.match(/(\d{1,2})\/(\d{1,2})/);
  if (dt && +dt[1] >= 1 && +dt[1] <= 12 && +dt[2] >= 1 && +dt[2] <= 31) { // 사진 읽기가 13/39 같은 날을 내면 버림
    const mo = +dt[1], d = +dt[2];
    let y = now.getFullYear();
    const soon = new Date(now); soon.setDate(soon.getDate() + 2);
    if (new Date(y, mo - 1, d) > soon) y -= 1; // 문자에 연도가 없음 → 오늘보다 뒤면 작년 문자
    r.date = `${y}-${pad(mo)}-${pad(d)}`;
    if (dt[3] && +dt[3] < 24 && +dt[4] < 60) r.time = `${pad(dt[3])}:${dt[4]}`;
  }

  // 금액: 12,345(KRW) · KRW 12,345 · 12,345원 — '누적' 줄은 결제액이 아님
  const money = body.filter(l => !/^누적/.test(l)).join('\n');
  let am = money.match(new RegExp(`([\\d][\\d.,]*)\\s*\\((${CUR})\\)`));
  if (am) { r.currency = am[2]; r.amount = toNumber(am[1], r.currency); }
  else if ((am = money.match(new RegExp(`\\b(${CUR})\\s*([\\d][\\d.,]*)`)))) { r.currency = am[1]; r.amount = toNumber(am[2], r.currency); }
  else if ((am = money.match(/([\d][\d.,]*)원/))) {
    r.currency = 'KRW'; r.amount = toNumber(am[1], 'KRW');
  }

  // 가맹점 이름
  r.merchant = findMerchant(body, r);
  return r;
}

// 캡처 한 장에 문자가 여러 통 → 한 통씩 나눠 읽음(위에서 아래 순서 — 맨 아래가 방금 온 문자)
const START = /^(\[web발신\]|KB국민카드|신한법인|신한카드|신한체크|\[KB국민카드\]|신한(?:\(\d|해외|\d)|(?:삼성|현대|롯데|하나|우리|BC|비씨|NH|농협)\d{4})/i;
// 말풍선 아래 '오후 12:59'(사진 읽기에서 '235 12:59'·'오우 2:38'로 깨지기도) — 띄어쓰기 없는 '14:38'은 문자 안 시각이라 아님
const BUBBLE_TIME = /^(오전|오후|\S{1,3}\s)\s*\d{1,2}[:;]\d{2}$/;
const DIVIDER = /요일$|읽었습니다/; // 날짜 칸 '10월 1일 목요일' · '여기까지 읽었습니다'
export function parseAll(text, now = new Date()) {
  const chunks = []; let cur = [];
  const src = String(text || '');
  // 대화방 이름(맨 위 '삼성카드')의 카드사 = 카드사가 가려진 문자(맨 위 반쯤 잘린 말풍선)에 씀
  const head = src.split(/\r?\n/).slice(0, 4).join(' ').match(new RegExp(`(${ISSUER_RE})\\S*카드`));
  const roomIssuer = head ? ISSUERS.find(([re]) => new RegExp(re).test(head[1]))[1] : null;
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.split(/\s{4,}/)[0].trim(); // 사진 읽기에서 오른쪽 '오후 1:56' 같은 토막이 같은 줄로 붙음 → 왼쪽(말풍선)만
    if (!line || /^알림$/.test(line)) continue;
    if (BUBBLE_TIME.test(line) || DIVIDER.test(line)) { if (cur.length) chunks.push(cur); cur = []; continue; }
    const prevStartsMsg = cur.length && !WEBTAG.test(cur[cur.length - 1]);
    const isStart = START.test(line) || WEBTAG.test(line); // 깨진 [Web발신]도 새 문자 시작
    if (isStart && prevStartsMsg && !/^\[KB국민카드\]/.test(cur[0] || '')) { chunks.push(cur); cur = []; }
    else if (isStart && /^\[KB국민카드\]/.test(cur[0] || '')) { chunks.push(cur); cur = []; }
    cur.push(line);
  }
  if (cur.length) chunks.push(cur);
  return chunks.map(c => parseSms(c.join('\n'), now)).filter(r => r && (r.amount != null || r.status === '거절'))
    .map(r => (r.issuer || !roomIssuer ? r : { ...r, issuer: roomIssuer }));
}

function findMerchant(lines, r) {
  const countryKeys = Object.keys(COUNTRY).filter(k => /[가-힣]/.test(k)).join('|');
  const tail = /\s*(?:금액변경|승인\s*취소|승인|해외이용거절.*|거절.*)$/;
  // 사진 읽기가 '승인'을 £9! 같은 글자로 깨뜨린 끝 토막 빼기
  const clean = s => s.replace(tail, '').replace(/(\s+\S*[^\sA-Za-z0-9*가-힣.&'\-]\S*)+$/, '').trim();
  for (const line of lines) {
    // 신한형: … (IE)FACEBK *ABCD
    let m = line.match(/\(([A-Z]{2})\)\s*(.+)$/);
    if (m && COUNTRY[m[1]]) { r.country = COUNTRY[m[1]]; return clean(m[2]); }
    // KB형: … 아일 FACEBK *1A 승인 / 싱가 TIKTOK ADS 승인 / 미국 AMZ*Ama
    m = line.match(new RegExp(`(?:^|\\s)(${countryKeys})\\s+(.+)$`));
    if (m) { r.country = COUNTRY[m[1]]; const name = clean(m[2]); if (name) return name; }
  }
  // 나라 글자가 깨진 해외형: '== WEIXIN*Pan' 처럼 영어 대문자로 된 줄
  for (const line of lines) {
    if (NOISE.some(re => re.test(line)) || /카드|\d[\d,.]*\s*\(|\d{1,2}\/\d{1,2}|\d{2,}-\d{3,}/.test(line) || new RegExp(`(^|\\s)(${CUR})\\s*\\d`).test(line)) continue;
    const m = line.replace(/\|$/, 'I').match(/^(?:\S{1,4}\s+)?([A-Z][A-Za-z0-9*.&'\- ]{2,})$/); // 끝 'I'가 '|'로 읽히기도
    if (m && /[A-Z]{2}/.test(m[1])) return clean(m[1]);
  }
  // 국내형: 금액·날짜·카드·안내가 아닌 첫 줄
  for (const line of lines) {
    if (NOISE.some(re => re.test(line))) continue;
    if (/카드|승인$|거절|^\d|\(기업\)|[\d,]+원/.test(line)) continue;
    return clean(line) || null;
  }
  return null;
}
