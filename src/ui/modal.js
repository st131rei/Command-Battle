import { amounts } from './dom.js';
import { icon } from './icons.js';

// 共通のポップアップ(2026-12-15 UI 大改善): 上に題名の帯と ×、中身、下に横並びのボタン
// actions: [{ label, primary, onClick, disabled }]。onClick が false を返したら閉じない
// × ・背景・Esc で閉じると onClose。画面が変わって closeModals() で閉じたときも onClose(待っている処理が残らないように)
// 開いているポップアップ(開いた順。最後がいちばん上)。画面が変わったら closeModals() で全部閉じる(部屋の画面などの上に残らないように)
const open = new Set();
// 開いた直後の背景と × の押しは無視する(ポップアップを出したタップの2回目で、すぐ閉じてしまわないように)
export const OPEN_GUARD_MS = 400;
let seq = 0;
const idleListeners = new Set();
export function onModalsClosed(fn) { idleListeners.add(fn); }
export const hasModal = () => open.size > 0;
export function closeModals() { for (const m of [...open].reverse()) m.cancel(); }

// 短い知らせ(2026-12-16 レビュー): 画面の上の方に2秒ほど出して消える。「Lv 33 になりました」など
let toastTimer = null;

export function toast(text) {
  let t = document.getElementById('n-toast');
  if (!t) { t = document.createElement('div'); t.id = 'n-toast'; t.className = 'n-toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.replaceChildren(...amounts(text));
  t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

export function focusableButtons(buttons) {
  return [...buttons].filter(b => !b.disabled && !b.hidden && b.tabIndex >= 0 &&
    b.getClientRects().length && b.ownerDocument.defaultView.getComputedStyle(b).visibility === 'visible');
}

// はい・いいえの並び(2026-12-20 ユーザーの指示): いいえ側(キャンセル・やめる・閉じる など)を左、主のボタン(primary)を右の端に並べる
export const NO_LABELS = ['もどる', '戻る', 'キャンセル', 'やめる', '閉じる', 'とじる', 'いいえ'];
export const footOrder = actions => {
  const rank = a => (NO_LABELS.includes(a.label) && !a.primary ? 0 : a.primary ? 2 : 1);
  return actions.map((a, i) => i).sort((i, j) => rank(actions[i]) - rank(actions[j]) || i - j);
};

export function openModal({ title, body, actions = [], onClose = null, confirmation = false, celebration = false, hideTitle = false }) {
  const root = document.createElement('div');
  root.className = celebration ? 'n-modal celebration' : 'n-modal';
  const box = document.createElement('div');
  box.className = confirmation ? 'n-modal-box confirmation' : 'n-modal-box';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  const titleId = `n-modal-t${++seq}`;
  box.setAttribute('aria-labelledby', titleId);
  const before = document.activeElement;

  const head = document.createElement('div');
  head.className = 'n-modal-head';
  const t = document.createElement('div');
  t.className = 'n-title';
  t.id = titleId;
  t.textContent = title;
  t.hidden = hideTitle;   // 見出しを見せない(読み上げの名前には使う)
  const x = document.createElement('button');
  x.className = 'n-iconbtn';
  x.setAttribute('aria-label', '閉じる');
  x.append(celebration ? '✕' : icon('close'));
  const isNo = a => NO_LABELS.includes(a.label);
  const backIndex = actions.findIndex(a => !a.disabled && isNo(a));
  x.hidden = backIndex >= 0;
  head.append(t, x);

  const main = document.createElement('div');
  main.className = 'n-modal-body';
  main.append(...[].concat(body ?? []));

  const foot = document.createElement('div');
  foot.className = 'n-modal-foot';
  let closed = false;
  const buttons = [];
  const close = () => {
    if (closed) return;
    closed = true;
    open.delete(handle);
    if (!open.size) queueMicrotask(() => {
      if (!open.size) for (const fn of idleListeners) fn();
    });
    root.remove();
    try { before?.focus?.(); } catch { /* 無視 */ }
    document.removeEventListener('keydown', onKey);
  };
  const cancel = () => { if (closed) return; close(); onClose?.(); };
  const openedAt = Date.now();
  const tapCancel = () => { if (Date.now() - openedAt >= OPEN_GUARD_MS) cancel(); };
  const onKey = e => {
    if ([...open].at(-1) !== handle) return;   // 重なっているときは、いちばん上のポップアップだけが受ける
    if (e.key === 'Escape') cancel();
    // Tab の移動はポップアップの中だけで回す
    if (e.key === 'Tab') {
      const items = focusableButtons(box.querySelectorAll('button'));
      const i = items.indexOf(document.activeElement);
      if (i < 0 || (e.shiftKey ? i === 0 : i === items.length - 1)) { e.preventDefault(); items[e.shiftKey ? items.length - 1 : 0]?.focus(); }
    }
  };
  for (const a of actions) {
    const b = document.createElement('button');
    b.className = 'n-btn' + (a.danger ? ' danger' : a.primary ? ' primary' : '');
    b.textContent = a.label;
    b.addEventListener('click', () => {
      if (closed) return;
      if (a.onClick) {
        // 押した処理を動かしてから、このポップアップだけを閉じる(false を返したら開いたまま)
        const keep = a.onClick() === false;
        if (!keep) close();
      } else cancel();
    });
    if (a.disabled) b.disabled = true;
    buttons.push(b);
  }
  foot.append(...footOrder(actions).map(i => buttons[i]));
  if (!actions.length) foot.hidden = true;

  x.addEventListener('click', tapCancel);
  root.addEventListener('click', e => { if (e.target === root) tapCancel(); });
  document.addEventListener('keydown', onKey);
  box.append(head, main, foot);
  root.append(box);
  document.body.append(root);
  const handle = { close, cancel, buttons };   // buttons: 下のボタン(actions の順)。中身に合わせて押せる・押せないを変えるときに使う
  open.add(handle);
  (foot.querySelector('.primary:enabled') || buttons[backIndex] || x).focus();
  return handle;
}
