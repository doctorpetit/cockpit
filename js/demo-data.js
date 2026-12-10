// 시험판 예시 데이터 — 진짜 결제·카드 정보 아님(사용자 12-10 '일단 로그인 없이' → 로그인 붙이기 전엔 예시만)
// 이 폰 안에만 저장(localStorage). 날짜는 오늘 기준으로 셈
export function demoData() {
  const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  return {
    demo: true,
    me: { login_id: 'demo', name: '시험 사용자', role: 'admin' },
    cards: [
      { id: 'dc1', issuer: 'KB국민', business: '확인 전', alias: '예시 기업카드 가', purpose: '광고', active: true },
      { id: 'dc2', issuer: 'KB국민', business: '온닥터', alias: '예시 고정지출', purpose: '구독', active: true },
      { id: 'dc3', issuer: '신한', business: '확인 전', alias: '예시 법인 해외', purpose: '해외 광고', active: true },
    ],
    payments: [
      { id: 'dp1', name: '메타 광고(예시)', aliases: ['FACEBK'], explain: '페이스북·인스타 광고비예요. 광고비가 일정 금액 찰 때마다 결제돼요.', team: '광고', business: '확인 전', card_ids: ['dc1', 'dc3'], cycle: 'usage', currency: 'KRW', usual_min: 30000, usual_max: 200000, needs_check: true, active: true },
      { id: 'dp2', name: '틱톡 광고(예시)', aliases: ['TIKTOK ADS', 'TIKTOK'], explain: '틱톡 광고비예요. 달러로 결제돼요.', team: '광고', business: '확인 전', card_ids: ['dc2'], cycle: 'usage', currency: 'USD', usual_min: 20, usual_max: 150, active: true },
      { id: 'dp3', name: '메신저 구독(예시)', aliases: ['SLACK'], explain: '직원 메신저 요금이에요.', team: '전체', business: '온닥터', card_ids: ['dc2'], cycle: '1m', pay_day: 3, amount: 150000, approx: true, currency: 'KRW', active: true },
      { id: 'dp4', name: '디자인 도구(예시)', aliases: ['FIGMA'], explain: '디자인 도구 요금이에요.', team: '디자인', business: '온닥터', card_ids: ['dc2'], cycle: '1m', pay_day: 7, amount: 100000, approx: true, currency: 'KRW', active: true },
      { id: 'dp5', name: 'AI 도구(예시)', aliases: ['OPENAI', 'CHATGPT'], explain: 'AI 도구 요금이에요.', team: '마케팅', business: '확인 전', card_ids: [], cycle: '1m', pay_day: 26, amount: 29000, currency: 'KRW', active: true },
      { id: 'dp6', name: '영상 편집 도구(예시)', aliases: ['ADOBE PREMIERE', 'PREMIERE'], explain: '영상 편집 프로그램 구독이에요.', team: '', business: '온닥터', card_ids: ['dc2'], cycle: '1m', pay_day: 29, amount: 49000, currency: 'KRW', needs_check: true, active: true },
      { id: 'dp7', name: '보험료(예시)', aliases: [], team: '병원', business: '확인 전', card_ids: [], cycle: '1m', pay_day: null, amount: null, currency: 'KRW', needs_check: true, active: true },
      { id: 'dp8', name: '디자인 프로그램 1년(예시)', aliases: ['ADOBE'], explain: '디자인 프로그램 1년 요금이에요.', team: '디자인', business: '온닥터', card_ids: ['dc2'], cycle: '1y', next_date: d(9), amount: 2000000, currency: 'KRW', active: true },
      { id: 'dp9', name: '오피스 6개월(예시)', aliases: ['MICROSOFT', 'MSFT'], team: '', business: '온닥터', card_ids: ['dc2'], cycle: '6m', next_date: d(40), amount: 20.99, currency: 'USD', active: true },
      { id: 'dp10', name: '회사 메일 1년(예시)', aliases: [], explain: '회사 메일 1년 요금이에요(계좌 이체).', team: '전체', business: '온닥터', card_ids: [], cycle: '1y', next_date: d(200), amount: 1000000, currency: 'KRW', active: true },
      { id: 'dp11', name: '끝난 구독(예시)', aliases: [], team: '', business: '온닥터', card_ids: [], cycle: '1m', pay_day: 5, amount: 30000, currency: 'KRW', active: false, ended_on: d(-13) },
    ],
    checks: [],
    logs: [],
  };
}
