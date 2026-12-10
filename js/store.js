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
    async accounts() { return F.accounts || [{ login_id: 'ceo', name: '대표' }, { login_id: 'support', name: '경영지원' }, { login_id: 'admin', name: '관리자' }]; },
    async session() { return F.loggedIn === false ? null : clone(F.me); },
    async login(loginId, pin) { if (pin === '0000') { F.loggedIn = true; return { ok: true }; } return { ok: false, reason: 'wrong', remaining: 4 }; },
    async logout() { F.loggedIn = false; },
    async load() {
      return { payments: clone(F.payments), cards: clone(F.cards.map(({ last4, ...c }) => c)),
        checks: clone(F.checks), last4Set: F.cards.filter(c => c.last4).map(c => c.id) };
    },
    async findCard(issuer, last4) {
      if (!last4) return null;
      const re = new RegExp('^' + last4.replace(/\*/g, '.') + '$');
      const hit = F.cards.filter(c => c.last4 && re.test(c.last4) && (!issuer || c.issuer.startsWith(issuer)));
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
    async setLast4(cardId, last4) { const c = F.cards.find(x => x.id === cardId); c.last4 = last4 || null; log('cards', cardId, '끝 네 자리', null, { '끝 네 자리': last4 ? '넣음' : '지움' }); },
    async addCheck(rec) {
      const same = F.checks.find(c => c.paid_date === rec.paid_date && c.paid_time === rec.paid_time && c.merchant === rec.merchant && c.amount === rec.amount && c.status === rec.status);
      if (same) return same;
      const row = { ...rec, id: id(), checked_by: F.me.name, created_at: new Date().toISOString() }; F.checks.push(row); return row;
    },
    async askCheck(checkId) { const c = F.checks.find(x => x.id === checkId); if (c) c.asked_at = new Date().toISOString(); },
    async logs(rowId) { return clone(F.logs.filter(l => l.row_id === rowId)); },
    reset() { if (F.demo) { localStorage.removeItem(DEMO_KEY); } },
  };
  for (const k of ['savePayment', 'saveCard', 'setLast4', 'addCheck', 'askCheck']) { const f = api[k]; api[k] = async (...a) => { const r = await f(...a); persist(); return r; }; }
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
    async logout() { await sb.auth.signOut(); },
    async load() {
      const [payments, cards, checks, last4Set] = await Promise.all([
        sb.from('cockpit_payments').select('*').order('sort_order').order('name').then(ok),
        sb.from('cockpit_cards').select('*').order('sort_order').order('alias').then(ok),
        sb.from('cockpit_sms_checks').select('*').order('created_at', { ascending: false }).limit(300).then(ok),
        sb.rpc('cockpit_cards_with_last4').then(ok),
      ]);
      return { payments, cards, checks, last4Set: (last4Set || []).map(x => typeof x === 'string' ? x : x.cockpit_cards_with_last4) };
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
  };
}

export function makeStore() {
  if (window.COCKPIT_FAKE) return fakeStore(window.COCKPIT_FAKE);
  if (CFG.url && CFG.key && window.supabase) return dbStore();
  return demoStore();
}
