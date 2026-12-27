import { workerProject } from './src/net/firebase-config.js';

import { FEEDBACK_KINDS, TEXT_MAX } from './src/game/feedback.js';

// 同じゲームを出しているほかのサイト(GitHub Pages)。そこから開いた人の報告もここで受ける(2026-12-20)
export const OTHER_SITES = ['https://st131rei.github.io'];
// ほかのサイトから送られたときは、ブラウザが結果を読めるように CORS の印を付ける
const cors = request => {
  const o = request.headers.get('Origin');
  return o && OTHER_SITES.includes(o)
    ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
    : {};
};
// request: 答えるリクエスト(cors の印のため)。Workers は同時に複数のリクエストを処理するので、毎回引数で渡す
const reply = (request, status) => new Response(null, { status, headers: cors(request) });
// 断った理由を Cloudflare のログに残す(2026-12-20: iPhone から送っても届かず、理由が見えなかった)
const refuse = (request, status, why) => { console.log('feedback refused', status, why); return reply(request, status); };

// 同じサイトからの送信か。よそのサイトからブラウザで送ると Origin か Referer が必ず付くので、付いていればそれで確かめる。
// iPhone のホーム画面のアプリは、どちらも付けないことがある(2026-12-20)。そのときは Sec-Fetch-Site、それも無ければ通す
function sameSite(request, origin) {
  const h = name => request.headers.get(name);
  const ok = o => o === origin || OTHER_SITES.includes(o);
  if (h('Origin')) return ok(h('Origin'));
  if (h('Referer')) { try { return ok(new URL(h('Referer')).origin); } catch { return false; } }
  if (h('Sec-Fetch-Site')) return h('Sec-Fetch-Site') === 'same-origin';
  console.log('feedback: Origin・Referer・Sec-Fetch-Site なしで受けた', h('User-Agent'));
  return true;
}


async function readPayload(request) {
  const bytes = new Uint8Array(8192);
  let size = 0;
  for await (const chunk of request.body) {
    if (size + chunk.length > bytes.length) throw new Error('大きすぎるデータ');
    bytes.set(chunk, size);
    size += chunk.length;
  }
  return JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)));
}

function format(data) {
  const kind = Object.hasOwn(FEEDBACK_KINDS, data.kind) ? data.kind : 'other';
  const field = value => typeof value === 'string' ? value : '';
  const code = field(data.code).slice(0, 20);
  const errors = Array.isArray(data.errors) ? data.errors.slice(-5).map(field) : [];
  return [
    `【${FEEDBACK_KINDS[kind]}】${field(data.name).slice(0, 40)}${code ? '(' + code + ')' : ''}`,
    data.text,
    `版：${field(data.version)}　画面：${field(data.screen)}`,
    `UA：${field(data.ua)}`,
    ...errors.map(e => 'エラー：' + e),
  ].join('\n').slice(0, 1990);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/__/auth/')) {
      url.host = workerProject(url.hostname).authDomain;
      url.protocol = 'https:';
      url.port = '';
      const upstream = new Request(url, request);
      upstream.headers.delete('host');
      return fetch(upstream, { redirect: 'manual' });
    }
    if (url.pathname !== '/api/feedback') return env.ASSETS.fetch(request);
    if (request.method === 'OPTIONS') return reply(request, Object.keys(cors(request)).length ? 204 : 405);
    if (request.method !== 'POST') return reply(request, 405);
    if (!sameSite(request, url.origin)) return refuse(request, 403, 'よそのサイトから');

    let data;
    try {
      data = await readPayload(request);
    } catch {
      return refuse(request, 400, '読めない中身');
    }
    if (typeof data?.text !== 'string' || !data.text.trim() || data.text.length > TEXT_MAX) return refuse(request, 400, '本文が無いか長すぎる');
    if (!env.DISCORD_WEBHOOK) return refuse(request, 503, 'DISCORD_WEBHOOK が無い');

    try {
      const response = await fetch(env.DISCORD_WEBHOOK, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: format(data), allowed_mentions: { parse: [] } }),
      });
      return response.ok ? reply(request, 204) : refuse(request, 502, 'Discord ' + response.status);
    } catch (e) {
      return refuse(request, 502, 'Discord につながらない ' + e);
    }
  },
};
