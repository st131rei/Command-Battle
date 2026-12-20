import { FEEDBACK_KINDS, TEXT_MAX } from './src/game/feedback.js';

const reply = status => new Response(null, { status });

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
    if (request.headers.get('Origin') !== url.origin) return reply(403);

    let data;
    try {
      data = await readPayload(request);
    } catch {
      return reply(400);
    }
    if (typeof data?.text !== 'string' || !data.text.trim() || data.text.length > TEXT_MAX) return reply(400);
    if (!env.DISCORD_WEBHOOK) return reply(503);

    try {
      const response = await fetch(env.DISCORD_WEBHOOK, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: format(data), allowed_mentions: { parse: [] } }),
      });
      return reply(response.ok ? 204 : 502);
    } catch {
      return reply(502);
    }
  },
};
