import { $ } from '../dom.js';
import { buildFeedback, canSend, COOLDOWN_MS, FEEDBACK_KINDS } from '../../game/feedback.js';
import { sendFeedback } from '../../net/firebase.js';

// 送り先。GitHub Pages には受け口が無いので、Cloudflare の受け口に直接送る(2026-12-20)
export const feedbackUrl = host => (host.endsWith('github.io') ? 'https://command-battle.zhongtianrei.workers.dev/api/feedback' : '/api/feedback');

// オフラインで Firestore の書き込みが保留されたままでも画面を戻す。
async function deliver(data, save, post) {
  const requests = [post(feedbackUrl(globalThis.location?.hostname ?? ''), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  }).then(r => { if (!r.ok) throw r.status; })];
  if (data.uid) requests.push(save(data));

  let timer;
  const deadline = new Promise((_, reject) => { timer = setTimeout(reject, 10000); });
  const results = await Promise.allSettled(requests.map(p => Promise.race([p, deadline])));
  clearTimeout(timer);
  return results.some(r => r.status === 'fulfilled');
}

export function bindFeedback({ input, send, msg, kinds, details, save = sendFeedback, post = (...a) => fetch(...a) }) {
  let kind = 'bug';
  let busy = false;
  let lastSentAt = -Infinity;
  function refresh() {
    send.disabled = busy || !canSend(input.value, lastSentAt, Date.now());
  }
  for (const button of kinds) {
    button.textContent = FEEDBACK_KINDS[button.dataset.kind];
    button.onclick = () => {
      kind = button.dataset.kind;
      for (const b of kinds) {
        b.classList.toggle('primary', b === button);
        b.setAttribute('aria-pressed', String(b === button));
      }
    };
  }
  input.oninput = () => { msg.textContent = ''; refresh(); };
  send.onclick = async () => {
    if (busy || !canSend(input.value, lastSentAt, Date.now())) return;
    busy = input.readOnly = true;
    for (const b of kinds) b.disabled = true;
    refresh();
    msg.textContent = '送っています…';
    try {
      const data = buildFeedback({ ...details(), kind, text: input.value, now: Date.now() });
      if (await deliver(data, save, post)) {
        lastSentAt = Date.now();
        input.value = '';
        msg.textContent = '送りました。ありがとうございます';
        setTimeout(refresh, COOLDOWN_MS);
      } else {
        msg.textContent = '送れませんでした。電波を確かめてもう一度押してください';
      }
    } finally {
      busy = input.readOnly = false;
      for (const b of kinds) b.disabled = false;
      refresh();
    }
  };
  refresh();
  return refresh;
}

let refresh;
export default {
  id: 'feedback', title: '', tabbar: false, root: false,
  open(params, ctx) {
    refresh ??= bindFeedback({
      input: $('fb-text'), send: $('fb-send'), msg: $('fb-msg'), kinds: $('fb-kinds').children,
      details() {
        const script = document.querySelector('script[src*="main.js?v="]');
        return {
          uid: ctx.friends.myUid(), name: ctx.friends.myName(), code: ctx.friends.myCode(),
          version: new URL(script.src).searchParams.get('v') || '',
          screen: `${window.innerWidth}×${window.innerHeight}`,
          ua: navigator.userAgent, errors: ctx.errorLog.list(),
        };
      },
    });
    refresh();
  },
};
