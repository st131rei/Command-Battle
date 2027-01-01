const VERSION = '20270102a';
const SHELL = `cb-shell-${VERSION}`;
const RUNTIME = 'cb-runtime';

self.addEventListener('install', event => {
  event.waitUntil(install());
});

async function install() {
  const response = await fetch(`precache.json?v=${VERSION}`);
  if (!response.ok) throw new Error('precache.json ' + response.status);
  const urls = await response.json();
  const cache = await caches.open(SHELL);
  // ブラウザの HTTP キャッシュに残った古いもの(版の印の無い ./ や絵)を入れないように、取り直す
  await cache.addAll(urls.map(u => new Request(u, { cache: 'reload' })));
  await self.skipWaiting();
}

self.addEventListener('activate', event => {
  event.waitUntil(activate());
});

async function activate() {
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith('cb-shell-') && name !== SHELL)
    .map(name => caches.delete(name)));
  // 版の印つきの画面の部品は SHELL に入っている。前の版の残り(古い sw が入れたもの)を消す
  const runtime = await caches.open(RUNTIME);
  for (const req of await runtime.keys()) {
    const u = new URL(req.url);
    if (u.origin === self.location.origin && u.searchParams.has('v')) await runtime.delete(req);
  }
  await self.clients.claim();
}

function save(event, cache, key, response) {
  if (response.ok && response.status === 200) {
    event.waitUntil(cache.put(key, response.clone()).catch(() => {}));
  }
}

// ページはネットを4秒まで待つ。取れたページは置かない(置いてある部品と版がずれないよう、
// 圏外のときは、この sw を入れたときに置いたページを返す)
async function page(event) {
  const cache = await caches.open(SHELL);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  let response;
  try {
    response = await fetch(event.request, { signal: controller.signal });
    if (response.ok) return response;
  } catch {
    // 圏外か時間切れ
  } finally {
    clearTimeout(timer);
  }
  return await cache.match('./') || await cache.match('index.html') || response || Response.error();
}

async function asset(event, fixed) {
  const { request } = event;
  const [shell, runtime] = await Promise.all([caches.open(SHELL), caches.open(RUNTIME)]);
  const [first, second] = fixed ? [shell, runtime] : [runtime, shell];
  const hit = await first.match(request) || await second.match(request);
  if (hit && fixed) return hit;

  // 版のない絵や音は、手元のものを返して裏で更新する。
  // 自分のサイトの版の印つき(画面の部品)は SHELL にあるはず。無いのは新しい版の取り込み中なので置かない
  const keep = !(new URL(request.url).origin === self.location.origin && new URL(request.url).searchParams.has('v'));
  const update = fetch(request).then(response => {
    if (keep) save(event, runtime, request, response);
    return response;
  });
  if (!hit) return update;
  event.waitUntil(update.catch(() => {}));
  return hit;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('Range')) return;
  const url = new URL(request.url);
  if (url.pathname.startsWith('/__/')) return;
  const local = url.origin === self.location.origin;
  if (!local && !url.href.startsWith('https://www.gstatic.com/firebasejs/')
      && url.origin !== 'https://cdnjs.cloudflare.com') return;
  // 遊びの入口(この sw の置き場所と index.html)だけを扱う。キャラ絵などを直接開いたときはそのまま
  const scope = new URL('./', self.registration.scope).pathname;
  const entry = local && (url.pathname === scope || url.pathname === scope + 'index.html');
  if (entry) {
    event.respondWith(page(event));
  } else if (request.mode === 'navigate') {
    return;
  } else {
    event.respondWith(asset(event, !local || url.searchParams.has('v')));
  }
});
