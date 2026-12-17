// 데이터 창구 하나 — ① 시험판(지금, 로그인 없음): 예시 데이터를 이 폰 안(localStorage)에만 저장, DB 안 씀
// ② 실제(로그인 붙인 뒤): Supabase(로그인 + 권한) ③ 헤드리스 시험: window.COCKPIT_FAKE
// 사이트 파일엔 진짜 데이터가 없음
import { demoData } from './demo-data.js';
const DEMO_KEY = 'cockpit-demo-v1';

const CFG = window.COCKPIT_CONFIG || {};

function fakeStore(F, persist = () => {}) {
  const clone = o => JSON.parse(JSON.stringify(o));
  const id = () => 'f' + Math.random().toString(36).slice(2, 10);
  const log = (tbl, row_id, action, before, after) => F.logs.unshift({ id: F.logs.length + 1, at: new Date().toISOString(), who: F.me.name, tbl, row_id, action, before, after });
  const api = {
    mode: F.demo ? 'demo' : 'fake',
    async accounts() { return F.accounts || [{ login_id: 'admin', name: '사용자' }]; },
    async session() { return F.loggedIn === false ? null : clone(F.me); },
    async login(loginId, pin) { if (pin === '0000') { F.loggedIn = true; return { ok: true }; } return { ok: false, reason: 'wrong', remaining: 4 }; },
    async logout() { F.loggedIn = false; },
    async setPin(loginId, pin) { if (F.me.role !== 'admin') throw new Error('관리자만 번호를 바꿀 수 있어요'); F.pins = { ...(F.pins || {}) }; if (Object.entries(F.pins).some(([k, v]) => k !== loginId && v === pin)) throw new Error('다른 계정과 같은 번호예요'); F.pins[loginId] = pin; log('profiles', null, '번호 바꿈', null, null); },
    async load() {
      return { payments: clone(F.payments), cards: clone(F.cards.map(c => ({ ...c, last4: c.last4 || null }))), checks: clone(F.checks),
        adAccounts: clone(F.adAccounts || []), adCharges: clone(F.adCharges || []), syncRuns: clone(F.syncRuns || []) };
    },
    async findCard(issuer, last4) {
      if (!last4) return null;
      const same = (a, b) => { const n = Math.min(a.length, b.length); return new RegExp('^' + b.slice(-n).replace(/\*/g, '.') + '$').test(a.slice(-n)); }; // 3·4자리 섞여도 뒤에서부터(SQL 05와 같음)
      const hit = F.cards.filter(c => c.last4 && same(c.last4, last4) && (!issuer || c.issuer.startsWith(issuer)));
      return hit.length === 1 ? hit[0].id : null;
    },
    async savePayment(p) {
      if (p.id) { const i = F.payments.findIndex(x => x.id === p.id); const before = F.payments[i]; F.payments[i] = { ...before, ...p, updated_by: F.me.name, updated_at: new Date().toISOString() }; log('payments', p.id, '고치기', before, F.payments[i]); return F.payments[i]; }
      const row = { ...p, id: id(), updated_by: F.me.name, updated_at: new Date().toISOString() }; F.payments.push(row); log('payments', row.id, '넣기', null, row); return row;
    },
    async saveCard(c) {
      if (c.id) { const i = F.cards.findIndex(x => x.id === c.id); const before = { ...F.cards[i] }; delete before.last4; F.cards[i] = { ...F.cards[i], ...c }; log('cards', c.id, '고치기', before, c); return c; }
      const row = { ...c, id: id() }; F.cards.push(row); log('cards', row.id, '넣기', null, row); return row;
    },
    async saveAdAccount(a) {
      F.adAccounts = F.adAccounts || [];
      if (a.id) { const i = F.adAccounts.findIndex(x => x.id === a.id); const before = F.adAccounts[i]; F.adAccounts[i] = { ...before, ...a, updated_by: F.me.name, updated_at: new Date().toISOString() }; log('ad_accounts', a.id, '고치기', before, F.adAccounts[i]); return F.adAccounts[i]; }
      if (a.account_id && F.adAccounts.some(x => x.platform === a.platform && x.account_id === a.account_id)) throw new Error('이미 등록한 광고 계정이에요');
      const row = { ...a, id: id(), updated_by: F.me.name, updated_at: new Date().toISOString() }; F.adAccounts.push(row); log('ad_accounts', row.id, '넣기', null, row); return row;
    },
    async setLast4(cardId, last4) { const c = F.cards.find(x => x.id === cardId); c.last4 = last4 || null; log('cards', cardId, '끝자리', null, { '끝자리': last4 ? '넣음' : '지움' }); },
    async addCheck(rec) {
      const same = F.checks.find(c => c.paid_date === rec.paid_date && c.paid_time === rec.paid_time && c.merchant === rec.merchant && c.amount === rec.amount && c.status === rec.status);
      if (same) return same;
      const row = { ...rec, id: id(), checked_by: F.me.name, created_at: new Date().toISOString() }; F.checks.push(row); return row;
    },
    async askCheck(checkId) { const c = F.checks.find(x => x.id === checkId); if (c) c.asked_at = new Date().toISOString(); },
    async logs(rowId) { return clone(F.logs.filter(l => l.row_id === rowId)); },
    // 비밀번호 잠긴 상자(SQL 06과 같은 권한: 넣기 = 경영지원·관리자 · 보기 = 관리자 · 볼 때마다 기록)
    async secretStatus() { const V = F.vault || {}; return { public_jwk: V.ring ? V.ring.public_jwk : null, kid: V.ring ? V.ring.kid : null, set_by: V.ring ? V.ring.set_by : null, set_at: V.ring ? V.ring.set_at : null, saved: Object.keys(V.boxes || {}) }; },
    async secretSetup(ring, reset) {
      if (F.me.role !== 'admin') throw new Error('관리자만 정할 수 있어요');
      F.vault = F.vault || {}; if (F.vault.ring && !reset) throw new Error('열람 비밀번호가 이미 있어요');
      F.vault = { ring: { ...clone(ring), kid: id(), set_by: F.me.name, set_at: new Date().toISOString() }, boxes: {}, views: F.vault.views || [] }; log('secret_keyring', null, reset ? '열람 비밀번호 다시 정하기(저장된 비밀번호 지움)' : '열람 비밀번호 정하기', null, null);
    },
    async secretRewrap(kid, w) {
      if (F.me.role !== 'admin') throw new Error('관리자만 바꿀 수 있어요');
      const V = F.vault || {}; if (!V.ring || V.ring.kid !== kid) throw new Error('열쇠가 바뀌었어요 — 다시 열어 주세요');
      Object.assign(V.ring, clone(w)); log('secret_keyring', null, '열람 비밀번호 바꾸기', null, null);
    },
    async secretPut(accountId, box, kid) {
      if (!['support', 'admin'].includes(F.me.role)) throw new Error('넣을 수 없는 계정이에요');
      if (!box && F.me.role !== 'admin') throw new Error('지우기는 관리자만 돼요');
      F.vault = F.vault || {}; if (box && !F.vault.ring) throw new Error('열람 비밀번호를 먼저 정해야 해요');
      if (box && F.vault.ring.kid !== kid) throw new Error('열쇠가 바뀌었어요 — 화면을 다시 열고 넣어 주세요');
      F.vault.boxes = F.vault.boxes || {}; if (box) F.vault.boxes[accountId] = clone(box); else delete F.vault.boxes[accountId];
      log('ad_secrets', accountId, box ? '비밀번호 넣기·바꾸기' : '비밀번호 지우기', null, null);
    },
    async secretGet(accountId) {
      if (F.me.role !== 'admin') throw new Error('볼 수 없는 계정이에요');
      const V = F.vault || {}; const box = (V.boxes || {})[accountId]; if (!box) throw new Error('저장된 비밀번호가 없어요');
      V.views = V.views || []; V.views.unshift({ id: V.views.length + 1, at: new Date().toISOString(), who: F.me.name, ad_account_id: accountId });
      return { box: clone(box), ...clone(V.ring) };
    },
    async secretKeyring() { if (F.me.role !== 'admin') throw new Error('볼 수 없는 계정이에요'); return clone((F.vault || {}).ring || null); },
    async secretViews() { return F.me.role === 'admin' ? clone(((F.vault || {}).views || []).slice(0, 20)) : []; },
    reset() { if (F.demo) { localStorage.removeItem(DEMO_KEY); } },
  };
  for (const k of ['savePayment', 'saveCard', 'saveAdAccount', 'setLast4', 'addCheck', 'askCheck', 'secretSetup', 'secretRewrap', 'secretPut']) { const f = api[k]; api[k] = async (...a) => { const r = await f(...a); persist(); return r; }; }
  return api;
}

function demoStore() {
  let F = null;
  try { F = JSON.parse(localStorage.getItem(DEMO_KEY)); } catch { F = null; }
  if (!F || !F.demo) { F = demoData(); localStorage.setItem(DEMO_KEY, JSON.stringify(F)); }
  return fakeStore(F, () => localStorage.setItem(DEMO_KEY, JSON.stringify(F)));
}

function dbStore() {
  const sb = window.supabase.createClient(CFG.url, CFG.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'cockpit-auth' }, // 이 폰에서 계속 로그인
  });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  let me = null;
  return {
    mode: 'db',
    async accounts() { return ok(await sb.rpc('cockpit_login_accounts')); },
    async session() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      me = ok(await sb.from('cockpit_profiles').select('login_id,name,role').eq('id', data.session.user.id).single());
      return me;
    },
    async login(loginId, pin) {
      const r = ok(await sb.rpc('cockpit_pin_login', { p_login: loginId, p_pin: pin }));
      if (!r.ok) return r;
      ok(await sb.auth.signInWithPassword({ email: r.email, password: r.password }));
      return { ok: true };
    },
    async logout() { await sb.auth.signOut({ scope: 'local' }); }, // 이 기기만 — 기본값(global)이면 같은 계정을 쓰는 다른 폰도 같이 로그아웃됨
    async setPin(loginId, pin) { ok(await sb.rpc('cockpit_admin_set_pin', { p_login: loginId, p_pin: pin })); },
    async load() {
      const since = new Date(Date.now() - 90 * 864e5).toISOString();
      const opt = q => q.then(r => r.error ? [] : r.data); // 06 SQL 실행 전엔 표가 없음 → 광고 계정 없이 그대로
      const [payments, cards, checks, l4, adAccounts, adCharges, syncRuns] = await Promise.all([
        sb.from('cockpit_payments').select('*').order('sort_order').order('name').then(ok),
        sb.from('cockpit_cards').select('*').order('sort_order').order('alias').then(ok),
        sb.from('cockpit_sms_checks').select('*').order('created_at', { ascending: false }).limit(300).then(ok),
        sb.rpc('cockpit_card_last4s').then(r => r.error ? [] : r.data), // 05 SQL 실행 전엔 함수가 없음 → 끝자리 없이 그대로
        opt(sb.from('cockpit_ad_accounts').select('*').order('platform').order('sort_order').order('login_name')),
        opt(sb.from('cockpit_ad_charges').select('*').gte('charged_at', since).order('charged_at', { ascending: false }).limit(2000)),
        opt(sb.from('cockpit_sync_runs').select('platform,at,ok,inserted,error,seen').order('at', { ascending: false }).limit(20)),
      ]);
      const m = new Map((l4 || []).map(x => [x.card_id, x.last4]));
      return { payments, cards: cards.map(c => ({ ...c, last4: m.get(c.id) || null })), checks, adAccounts, adCharges, syncRuns };
    },
    async findCard(issuer, last4) { if (!last4) return null; return ok(await sb.rpc('cockpit_find_card', { p_issuer: issuer, p_last4: last4 })); },
    async savePayment(p) {
      const { id, updated_at, updated_by, ...row } = p;
      if (id) return ok(await sb.from('cockpit_payments').update(row).eq('id', id).select().single());
      return ok(await sb.from('cockpit_payments').insert(row).select().single());
    },
    async saveCard(c) {
      const { id, updated_at, updated_by, ...row } = c;
      if (id) return ok(await sb.from('cockpit_cards').update(row).eq('id', id).select().single());
      return ok(await sb.from('cockpit_cards').insert(row).select().single());
    },
    async saveAdAccount(a) {
      const { id, updated_at, updated_by, ...row } = a;
      const r = id ? await sb.from('cockpit_ad_accounts').update(row).eq('id', id).select().single() : await sb.from('cockpit_ad_accounts').insert(row).select().single();
      if (r.error && r.error.code === '23505') throw new Error('이미 등록한 광고 계정이에요');
      return ok(r);
    },
    async setLast4(cardId, last4) { ok(await sb.rpc('cockpit_set_card_last4', { p_card: cardId, p_last4: last4 || '' })); },
    async addCheck(rec) {
      const { data, error } = await sb.from('cockpit_sms_checks').insert({ ...rec, checked_by: me && me.name }).select().single();
      if (!error) return data;
      if (error.code === '23505') { // 같은 문자를 또 넣음 → 있던 줄
        let q = sb.from('cockpit_sms_checks').select('*');  // 겹침 기준(cockpit_sms_checks_once)과 같은 칸 · 빈칸은 is null
        for (const k of ['paid_date', 'paid_time', 'merchant', 'amount', 'currency', 'status']) q = rec[k] == null ? q.is(k, null) : q.eq(k, rec[k]);
        return ok(await q.limit(1).single());
      }
      throw new Error(error.message);
    },
    async askCheck(checkId) { ok(await sb.from('cockpit_sms_checks').update({ asked_at: new Date().toISOString() }).eq('id', checkId)); },
    async logs(rowId) { return ok(await sb.from('cockpit_change_logs').select('*').eq('row_id', rowId).order('at', { ascending: false }).limit(30)); },
    // 비밀번호 잠긴 상자 — 함수로만(표는 화면이 못 읽음) · 06 실행 전이면 '없음'
    async secretStatus() { const r = await sb.rpc('cockpit_secret_status'); return r.error ? { public_jwk: null, saved: [], off: true } : r.data; },
    async secretSetup(ring, reset) { ok(await sb.rpc('cockpit_secret_setup', { p_public: ring.public_jwk, p_wrapped: ring.wrapped_private, p_salt: ring.salt, p_iv: ring.iv, p_iterations: ring.iterations, p_reset: !!reset })); },
    async secretRewrap(kid, w) { ok(await sb.rpc('cockpit_secret_rewrap', { p_kid: kid, p_wrapped: w.wrapped_private, p_salt: w.salt, p_iv: w.iv, p_iterations: w.iterations })); },
    async secretPut(accountId, box, kid) { ok(await sb.rpc('cockpit_secret_put', { p_account: accountId, p_box: box, p_kid: kid || null })); },
    async secretGet(accountId) { return ok(await sb.rpc('cockpit_secret_get', { p_account: accountId })); },
    async secretKeyring() { return ok(await sb.rpc('cockpit_secret_keyring')); },
    async secretViews() { const r = await sb.from('cockpit_secret_views').select('at,who,ad_account_id').order('at', { ascending: false }).limit(20); return r.error ? [] : r.data; },
  };
}

export function makeStore() {
  if (window.COCKPIT_FAKE) return fakeStore(window.COCKPIT_FAKE);
  if (CFG.url && CFG.key && window.supabase) return dbStore();
  return demoStore();
}
