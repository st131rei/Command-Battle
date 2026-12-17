const VERSION = '20261218i';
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
  await cache.addAll(urls);
  await self.skipWaiting();
}

self.addEventListener('activate', event => {
  event.waitUntil(activate());
});

async function activate() {
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith('cb-shell-') && name !== SHELL)
    .map(name => caches.delete(name)));
  await self.clients.claim();
}

function save(event, cache, key, response) {
  if (response.ok && response.status === 200) {
    event.waitUntil(cache.put(key, response.clone()).catch(() => {}));
  }
}

// ページはネットを4秒まで待つ。
async function page(event) {
  const cache = await caches.open(SHELL);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  let response;
  try {
    response = await fetch(event.request, { signal: controller.signal });
    if (response.ok) {
      save(event, cache, './', response);
      return response;
    }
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
  const update = fetch(request).then(response => {
    save(event, runtime, request, response);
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
  const local = url.origin === self.location.origin;
  if (!local && !url.href.startsWith('https://www.gstatic.com/firebasejs/')
      && url.origin !== 'https://cdnjs.cloudflare.com') return;
  if (local && (request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html')) {
    event.respondWith(page(event));
  } else {
    event.respondWith(asset(event, !local || url.searchParams.has('v')));
  }
});
