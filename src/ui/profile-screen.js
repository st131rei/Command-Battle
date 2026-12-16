import { CHARACTERS } from '../data/characters.js';
import { ownedIds } from '../game/save.js';
import { rankOf, RANK, MODES, MODE_LABEL, winRate, COMMENT_MAX, PROFILE_NAME_MAX } from '../game/profile.js';
import { recordText, formatCode } from '../game/friends.js';
import { portrait } from './portrait.js';
import { titleText } from '../game/shop.js';
import { $, el } from './dom.js';

// プロフィール画面(2026-12-14): 名前・ID・プレイヤーランク・勝率(種類ごと)・アイコン(好きなキャラ)・一言
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// 名前とアイコンの小さな札(ホーム・フレンド一覧で使う)
// title: 使っている称号の文字(無ければ出さない)
export function profileBadge(p, rank, title = '') {
  const b = el('div', 'pf-badge');
  const ic = el('div', 'pf-ic');
  if (p.icon && Object.hasOwn(CHARACTERS, p.icon)) ic.append(portrait({ ...CHARACTERS[p.icon], charId: p.icon }, 'face'));
  else ic.textContent = '?';
  const t = el('div', 'pf-bt');
  t.append(el('b', null, p.name || '名前なし'), el('span', null, `ランク ${rank}`));
  if (title) t.append(el('small', 'pf-title', title));
  b.append(ic, t);
  return b;
}

export function openProfile({ show, getSave, setSave, audio, code = () => '', nameLocked = () => false }) {
  let msg = '';
  function render() {
    const s = getSave(), p = s.profile, r = rankOf(s.playerExp);
    // 左: 自分の札
    const card = $('pf-card');
    const pic = el('div', 'pf-pic');
    if (p.icon && Object.hasOwn(CHARACTERS, p.icon)) pic.append(portrait({ ...CHARACTERS[p.icon], charId: p.icon }, 'bust'));
    else pic.append(el('div', 'pf-noicon', 'アイコン未設定'));
    const info = el('div', 'pf-info');
    const bar = el('div', 'rd-bar'), fill = el('i');
    fill.style.width = r.need ? `${Math.max(2, (100 * r.into) / r.need)}%` : '100%';
    bar.append(fill);
    const id = code();
    info.append(
      el('div', 'pf-name', p.name || '名前なし'),
      ...(titleText(s) ? [el('div', 'pf-title', titleText(s))] : []),
      el('div', 'pf-id', `ID ${id ? formatCode(id) : '—(フレンド機能で発行)'}`),
      el('div', 'pf-rank', `プレイヤーランク ${r.rank}${r.need ? '' : '(最大)'}`),
      bar,
      el('div', 'pf-next', r.need ? `次のランクまで ${r.need - r.into}(上がると星片 +${RANK.stones})` : `最大ランク ${RANK.max}`),
      el('div', 'pf-comment', p.comment ? `「${p.comment}」` : '一言は未設定'),
    );
    card.replaceChildren(pic, info);

    // 右: 戦績・名前と一言・アイコン
    const rec = el('div', 'pf-recs');
    for (const m of MODES) {
      const x = s.records[m], row = el('div', 'pf-rec');
      row.append(el('span', null, MODE_LABEL[m]), el('span', null, recordText(x)), el('b', null, `勝率 ${winRate(x)}`));
      rec.append(row);
    }
    const nameIn = el('input'); nameIn.maxLength = PROFILE_NAME_MAX; nameIn.value = p.name; nameIn.placeholder = `${PROFILE_NAME_MAX}文字まで`;
    // 名前+パスワードを設定した人は、名前を変えられない(ログインの ID が名前で決まるため。2026-12-16)
    const locked = nameLocked();
    if (locked) { nameIn.disabled = true; nameIn.title = '名前とパスワードを設定したので、名前は変えられません'; }
    const comIn = el('input'); comIn.maxLength = COMMENT_MAX; comIn.value = p.comment; comIn.placeholder = `${COMMENT_MAX}文字まで`;
    const saveBtn = el('button', 'n-btn primary', '保存');
    saveBtn.onclick = () => {
      const s2 = getSave();
      setSave({ ...s2, profile: { ...s2.profile, name: locked ? s2.profile.name : clean(nameIn.value, PROFILE_NAME_MAX), comment: clean(comIn.value, COMMENT_MAX) } });
      audio?.playSe('se-tap'); msg = '保存しました'; render();
    };
    const form = el('div', 'pf-form');
    const row = (label, input) => { const d = el('label', 'pf-row'); d.append(el('span', null, label), input); return d; };
    form.append(row('名前', nameIn), row('一言', comIn), saveBtn, el('span', 'pf-msg', msg));
    const icons = el('div', 'pf-icons');
    const ids = ownedIds(s).filter(x => !CHARACTERS[x].hidden);
    icons.append(...(ids.length ? ids.map(x => {
      const b = el('button', 'pf-icbtn' + (x === p.icon ? ' on' : ''));
      b.append(portrait({ ...CHARACTERS[x], charId: x }, 'face'), el('span', null, `${CHARACTERS[x].rank} ${CHARACTERS[x].name}`));
      b.onclick = () => { const s2 = getSave(); setSave({ ...s2, profile: { ...s2.profile, icon: x } }); audio?.playSe('se-tap'); msg = ''; render(); };
      return b;
    }) : [el('p', 'empty', 'キャラを持っていません。ガチャで仲間を集めましょう')]));
    const sec = (t, ...b) => { const d = el('section', 'rd-sec'); d.append(el('div', 'rd-sec-title', t), ...b); return d; };
    $('pf-edit').replaceChildren(sec('戦績', rec), sec('名前と一言', form), sec('アイコン(持っているキャラから選ぶ)', icons));
  }
  render();
  show('profile');
}
