// AZAKEI MARKET のオフライン対応と 高速化。
// ページ本体：保存分を すぐ 出して（2回目から 一瞬で ひらく）、うらで ネットの 新しい版を とりにいく。
//            新しい版だったら 保存しなおして、ページに「新しい版が とどいたよ」と 知らせる。
// それ以外の 自分の ファイル（PDF・画像など）：ネット優先、つながらないときは 保存分。
const CACHE = 'azakei-market-v2';
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).catch(() => {}));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const sig = res => res ? [res.headers.get('etag'), res.headers.get('last-modified'), res.headers.get('content-length')].join('|') : '';
async function page(e) {
  const c = await caches.open(CACHE), key = './index.html';
  const old = await c.match(key);
  const net = fetch(e.request, { cache: 'no-cache' }).then(async res => {
    if (res && res.ok && res.type === 'basic') {
      let changed = false;
      const prev = await c.match(key);   // 比べる 用に もう一度 とりだす（ページに わたした ほうは もう 読めないため）
      if (prev) { const a = sig(prev), b = sig(res); changed = (a !== "||" && b !== "||") ? a !== b : (await prev.text()) !== (await res.clone().text()); }
      await c.put(key, res.clone());
      if (changed) { const cl = await self.clients.matchAll({ type: 'window' }); cl.forEach(w => w.postMessage('azk-updated')); }
    }
    return res;
  }).catch(() => null);
  if (old) { e.waitUntil(net); return old; }
  return (await net) || (await c.match(key)) || Response.error();
}
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const keep = res => { if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); } return res; };
  if (u.origin === location.origin) {
    const isPage = r.mode === 'navigate' || /\/(index\.html)?$/.test(u.pathname);
    if (isPage) { e.respondWith(page(e)); return; }
    e.respondWith(fetch(r).then(keep).catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || caches.match('./index.html'))));
  } else if (/fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com|unpkg\.com/.test(u.host)) {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(keep)));
  }
});
