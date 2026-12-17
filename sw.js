// 온닥터 콕핏 서비스 워커 — ① 공유로 받은 문자(글자·캡처)를 잠깐 맡겨 두고 앱으로 넘김 ② 화면 파일 저장(빠르게 열기)
// 공유는 POST(주소 뒤에 문자가 붙어 방문 기록에 남지 않게). 맡긴 것은 앱이 읽자마자 지움. 데이터(DB)는 저장하지 않음
const VERSION = 'cockpit-v12';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/parse.js', 'js/ask.js', 'js/match.js', 'js/adMatch.js', 'js/secretBox.js', 'js/store.js', 'js/ocr.js', 'js/config.js', 'vendor/supabase/supabase.js', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== 'cockpit-share' && !k.startsWith('cockpit-ocr')).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/share')) { e.respondWith(takeShare(e.request)); return; }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // DB 요청은 손대지 않음
  // 글자 읽기 자료(크고 잘 안 바뀜) = 한 번 받으면 폰에 저장
  if (url.pathname.includes('/vendor/tess')) {
    e.respondWith(caches.open('cockpit-ocr-7.0.0').then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
    return;
  }
  // 화면 파일 = 새 판 먼저, 안 되면 저장된 판
  e.respondWith(fetch(e.request).then(r => { if (r.ok) caches.open(VERSION).then(c => c.put(e.request, r.clone())); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

async function takeShare(req) {
  const form = await req.formData();
  const cache = await caches.open('cockpit-share');
  const img = form.get('image');
  const text = [form.get('title'), form.get('text')].filter(Boolean).join('\n');
  if (img && img.size) await cache.put('shared-image', new Response(img));
  else if (text) await cache.put('shared-text', new Response(text));
  return Response.redirect(new URL('./?shared=1#/', self.registration.scope).href, 303);
}
