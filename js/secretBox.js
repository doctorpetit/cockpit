// 광고 계정 비밀번호 잠긴 상자(12-11 사용자 '패스워드 콕핏에도 입력하게') — 브라우저 기본 암호(WebCrypto)만 씀
// 잠그기: 공개 열쇠(P-256) + 한 번 쓰는 열쇠 → 공유 비밀 → HKDF → AES-GCM(계정 id를 함께 묶어 다른 계정 상자로 못 바꿔 끼움)
// 열기: 사용자의 열람 비밀번호 → PBKDF2(SHA-256) → 잠긴 개인 열쇠를 풂 → 상자를 엶. 평문 비밀번호는 DB·기록·화면 밖으로 안 나감
const C = crypto.subtle;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const EC = { name: 'ECDH', namedCurve: 'P-256' };
export const ITERATIONS = 600000; // OWASP 2023 PBKDF2-SHA256 권장값
const INFO = enc.encode('cockpit-ad-secret-v1');

async function passKey(pass, salt, iterations) {
  const base = await C.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return C.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function boxKey(priv, pub, accountId) {
  const bits = await C.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
  const h = await C.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return C.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(String(accountId)), info: INFO }, h, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// 열람 비밀번호 정하기 → DB에 둘 것(공개 열쇠 · 잠근 개인 열쇠)
export async function makeKeyring(pass) {
  const kp = await C.generateKey(EC, true, ['deriveBits']);
  const pub = await C.exportKey('jwk', kp.publicKey);
  const pkcs8 = await C.exportKey('pkcs8', kp.privateKey);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const wrapped = await C.encrypt({ name: 'AES-GCM', iv }, await passKey(pass, salt, ITERATIONS), pkcs8);
  return { public_jwk: { kty: 'EC', crv: 'P-256', x: pub.x, y: pub.y }, wrapped_private: b64(wrapped), salt: b64(salt), iv: b64(iv), iterations: ITERATIONS };
}

// 열람 비밀번호로 개인 열쇠 풀기 — 틀리면 null(AES-GCM이 확인)
export async function unlock(pass, ring) {
  try {
    const pkcs8 = await C.decrypt({ name: 'AES-GCM', iv: unb64(ring.iv) }, await passKey(pass, unb64(ring.salt), ring.iterations), unb64(ring.wrapped_private));
    return await C.importKey('pkcs8', pkcs8, EC, false, ['deriveBits']);
  } catch { return null; }
}

// 열람 비밀번호 바꾸기 — 옛 비밀번호로 푼 개인 열쇠를 새 비밀번호로 다시 잠금(공개 열쇠·상자는 그대로) · 옛 비밀번호가 틀리면 null
export async function rewrap(oldPass, newPass, ring) {
  let pkcs8;
  try { pkcs8 = await C.decrypt({ name: 'AES-GCM', iv: unb64(ring.iv) }, await passKey(oldPass, unb64(ring.salt), ring.iterations), unb64(ring.wrapped_private)); } catch { return null; }
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const wrapped = await C.encrypt({ name: 'AES-GCM', iv }, await passKey(newPass, salt, ITERATIONS), pkcs8);
  return { wrapped_private: b64(wrapped), salt: b64(salt), iv: b64(iv), iterations: ITERATIONS };
}

// 잠그기(직원 폰) — 공개 열쇠만 있으면 됨
export async function seal(publicJwk, accountId, secret) {
  const pub = await C.importKey('jwk', { ...publicJwk, ext: true }, EC, false, []);
  const eph = await C.generateKey(EC, true, ['deriveBits']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await C.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(String(accountId)) }, await boxKey(eph.privateKey, pub, accountId), enc.encode(secret));
  return { v: 1, epk: b64(await C.exportKey('raw', eph.publicKey)), iv: b64(iv), ct: b64(ct) };
}

// 열기(사용자 폰) — 계정 id가 다르면 실패
export async function open(privateKey, accountId, box) {
  const epk = await C.importKey('raw', unb64(box.epk), EC, false, []);
  const pt = await C.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: enc.encode(String(accountId)) }, await boxKey(privateKey, epk, accountId), unb64(box.ct));
  return dec.decode(pt);
}
