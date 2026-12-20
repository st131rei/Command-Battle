export const FEEDBACK_KINDS = { bug: '不具合', idea: '要望', other: 'その他' };
export const TEXT_MAX = 1000;
export const COOLDOWN_MS = 30000;
export const ERRORS_MAX = 5;

export function buildFeedback({ kind, text, name = '', code = '', uid = '', version = '',
  screen = '', ua = '', errors = [], now }) {
  return {
    kind: Object.hasOwn(FEEDBACK_KINDS, kind) ? kind : 'other',
    text: text.trim().slice(0, TEXT_MAX),
    name: name.slice(0, 40), code: code.slice(0, 20), uid,
    version: version.slice(0, 20), screen: screen.slice(0, 40), ua: ua.slice(0, 400),
    errors: errors.slice(-ERRORS_MAX).map(e => e.slice(0, 300)), at: now,
  };
}

export function canSend(text, lastSentAt, now) {
  return !!text.trim() && now - lastSentAt >= COOLDOWN_MS;
}

export function createErrorLog() {
  const messages = [];
  return {
    push(message) {
      messages.push(message.slice(0, 300));
      if (messages.length > ERRORS_MAX) messages.shift();
    },
    list: () => messages.slice(),
  };
}
