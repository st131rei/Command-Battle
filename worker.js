import { FEEDBACK_KINDS, TEXT_MAX } from './src/game/feedback.js';

const reply = status => new Response(null, { status });
// 断った理由を Cloudflare のログに残す(2026-12-20: iPhone から送っても届かず、理由が見えなかった)
const refuse = (status, why) => { console.log('feedback refused', status, why); return reply(status); };

// 同じサイトからの送信か。Origin が無いブラウザもあるので、そのときは Referer で確かめる
function sameSite(request, origin) {
  const from = request.headers.get('Origin');
  if (from) return from === origin;
  const referer = request.headers.get('Referer');
  try { return !!referer && new URL(referer).origin === origin; } catch { return false; }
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
    if (url.pathname !== '/api/feedback') return env.ASSETS.fetch(request);
    if (request.method !== 'POST') return reply(405);
    if (!sameSite(request, url.origin)) return refuse(403, 'よそのサイトから');

    let data;
    try {
      data = await readPayload(request);
    } catch {
      return refuse(400, '読めない中身');
    }
    if (typeof data?.text !== 'string' || !data.text.trim() || data.text.length > TEXT_MAX) return refuse(400, '本文が無いか長すぎる');
    if (!env.DISCORD_WEBHOOK) return refuse(503, 'DISCORD_WEBHOOK が無い');

    try {
      const response = await fetch(env.DISCORD_WEBHOOK, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: format(data), allowed_mentions: { parse: [] } }),
      });
      return response.ok ? reply(204) : refuse(502, 'Discord ' + response.status);
    } catch (e) {
      return refuse(502, 'Discord につながらない ' + e);
    }
  },
};
