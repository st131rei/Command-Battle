// バトル画面の長押しの詳細(キャラクター状況)と、再生中の荷物の表示の計算。2026-12-25 battle-screen.js から分けた
// 文の組み立て(stateLines・allenStats・applyParcelBeat)は DOM を使わないので Node でテストできる
import { powerOfStats } from '../game/power.js';
import { skillsOf } from '../battle/state.js';
import { CHARACTERS } from '../data/characters.js';
import { portrait } from './portrait.js';
import { BALANCE } from '../data/balance.js';
import { describeSkill, comboText, traitInfo, statLines } from './describe.js';
import { el } from './dom.js';

// 「状態」の欄の行(継続ダメージ・強化と弱体・回復無効・マーキングなど)
// state を渡すと、このキャラ宛ての荷物も出す(2026-12-27 ユーザー指示: 索敵・BAN・荷物も詳細で見られるように)
export function stateLines(u, state = null) {
  const states = [];
  for (const d of u.dots || []) states.push(`${BALANCE.dots[d.kind]?.name ?? d.kind} あと${d.turns}ターン(ターンの終わりに ${d.dmg} ダメージ${d.kind === 'devour' ? '・かけた相手が回復' : ''})`);
  for (const m of u.mods || []) {
    const label = statLines(u).find(l => l.key === m.stat)?.label ?? (m.stat === 'gauge' ? '必殺ゲージの上昇量' : m.stat);
    states.push(`${m.exhausted ? '息切れ・' : ''}${label}×${m.mult} あと${m.turns}ターン`);
  }
  if (u.healBlock > 0) states.push(`回復無効 あと${u.healBlock}ターン`);
  const timed = (u.marks || []).filter(m => !m.keep), kept = (u.marks || []).length - timed.length;
  if (timed.length) states.push(`マーキング ×${timed.length} あと${Math.max(...timed.map(m => m.turns))}ターン`);
  if (kept) states.push(`残り香 ×${kept}`);
  if (u.spots?.length) {
    const counts = new Map();
    for (const { turns } of u.spots) counts.set(turns, (counts.get(turns) ?? 0) + 1);
    const durations = [...counts].sort(([a], [b]) => b - a).map(([turns, count]) =>
      `あと${turns}ターン${counts.size > 1 && count > 1 ? '×' + count : ''}`);
    states.push(`索敵 ×${u.spots.length} ${durations.join('・')}`);
  }
  if (u.ban) states.push(`BAN「${u.ban.skill}」を使えない あと${u.ban.turns}ターン`);
  if (u.alive) for (const p of (state?.parcels ?? []).filter(p => p.to === u.id)) {
    const from = state.units.find(x => x.id === p.from)?.name ?? '';
    const n = p.due - state.turn;
    states.push(`${from}の荷物 ${n > 0 ? `あと${n}ターンで届く` : 'このターンに届く'}`);
  }
  if (skillsOf(u).some(sk => sk.caffeine)) states.push(u.addicted && u.healBlock > 0 ? 'カフェイン中毒' : `カフェイン ${u.caffeine || 0}/${BALANCE.caffeineLimit}`);
  if (u.guarding) states.push('かばう構え(このターン)');
  if (u.countering) states.push('反撃の構え(このターン)');
  if (u.rage && u.alive) states.push('逆鱗モード');
  if (u.stuns && u.alive) states.push('気絶 次の行動を休む');
  if (u.anger && u.alive) states.push(`キレ 攻撃×${Number((BALANCE.raid.anger ** u.anger).toFixed(2))}`);
  if (u.charging && u.alive) states.push(`ため 次のターンに${CHARACTERS[u.charId].raidStrike.name}`);
  if (u.exposed && u.alive) states.push(`無防備 受けるダメージ×${u.exposedTake}`);
  if (!u.alive) states.push('戦闘不能');
  return states;
}

// アレンの攻撃(持ち主の今の攻撃 × まての倍率)と状態
export function allenStats(u) {
  const mult = Math.round(BALANCE.dog.stayMult ** (u.stay || 0) * 100) / 100;
  const own = statLines({ ...u, spots: undefined });   // 持ち主の索敵はアレンに効かない
  const atk = Math.round(own.find(l => l.key === 'atk').now * mult);
  // ステータスを全部出す(2026-12-26 ユーザー指示)。攻めるときは持ち主の今の攻撃・集中(索敵は除く)で戦う。
  // 受けるときは持ち主の強化・弱体・索敵・逆鱗が効かず、もとの防御で受ける(エンジンの hitDog と同じ。2026-12-26)
  const lines = own.map(l => ({ key: l.key, label: l.label, now: l.key === 'atk' ? atk : l.key === 'def' ? l.base : l.now }));
  return { atk, mult, lines, states: [u.dog.alive ? `まて ${u.stay || 0}/${BALANCE.dog.stayMax}` : '戦闘不能'] };
}

// 再生中の荷物の表示(エンジンと同じ動き)。届けた荷物を消し、宛先が倒れたらその宛先の荷物も消す
export function applyParcelBeat(shown, beat) {
  if (beat.parcel) {
    const { type, actor, target, due } = beat.parcel;
    const list = shown.parcels ??= [];
    if (type === 'parcel') list.push({ from: actor, to: target, due });
    else {
      // 再配達ではターンの途中で届くので、期日が今のターンのものがなければ同じ宛先の一番早い荷物を消す
      let i = list.findIndex(p => p.from === actor && p.to === target && p.due === shown.turn);
      if (i < 0) i = list.findIndex(p => p.from === actor && p.to === target);
      if (i >= 0) list.splice(i, 1);
    }
  }
  // あとで蘇っても戻らない
  for (const p of beat.patch) if (p.set.alive === false && shown.parcels?.length) shown.parcels = shown.parcels.filter(x => x.to !== p.unit);
}

// 詳細の中身の札一式。flip はアレンのページとの切り替えボタン(アレンの持ち主だけ)
export function detailNodes(u, { mySide, dogView = false, flip = null, state = null }) {
  return u.dog && dogView ? allenNodes(u, mySide, flip) : unitNodes(u, mySide, flip, state);
}

const bar = (label, cls, v, max) => {
  const row = el('div', 'd-bar');
  if (cls === 'hp' && max >= 100000) row.classList.add('long-hp');
  const b = el('div', 'bar ' + cls); const i = el('i'); i.style.width = `${Math.max(0, Math.min(100, (100 * v) / max))}%`; b.append(i);
  row.append(el('span', 'k', label), b, el('span', 'v', `${v}/${max}`));
  return row;
};
const sec = (title, ...rows) => { const d = el('div', 'd-sec'); d.append(el('div', 'd-title', title), ...rows); return d; };
const rows = list => (list.length ? list.map(t => el('div', 'd-row', t)) : [el('div', 'd-row', 'なし')]);
function nameBox(u, mySide, name) {
  const nm = el('div', 'd-name');
  if (u.side !== mySide) nm.append(el('em', null, '相手'));
  nm.append(el('span', null, name));
  return nm;
}

function unitNodes(u, mySide, flip, state) {
  const head = el('div', 'd-head'), who = el('div', 'd-who');
  const nm = nameBox(u, mySide, u.name);
  nm.append(el('small', null, `${u.rank}  Lv${u.level ?? 1}  戦闘力 ${powerOfStats(u.charId, u.stats, u.deep)}`));
  who.append(nm, bar('HP', 'hp', u.hp, u.stats.hp), bar('MP', 'mp', u.mp, u.stats.mp), bar('必殺', 'gauge' + (u.gauge >= u.gaugeMax ? ' full' : ''), u.gauge, u.gaugeMax));
  head.append(portrait(u, 'face'), who);
  if (flip) head.append(flip);

  const stats = el('div', 'd-stats');
  for (const l of statLines(u)) {
    const row = el('div', 'd-stat' + (l.now > l.base ? ' up' : l.now < l.base ? ' down' : ''));
    const note = l.mods.length ? `(元${l.base} ${l.mods.map(m => m.count ? `${m.name}${m.count}個×${m.mult}` : m.name ? `${m.name}×${m.mult}` : `×${m.mult} あと${m.turns}T`).join(' ')})` : '';
    row.append(el('span', 'k', l.label), el('b', null, String(l.now)), el('small', null, note));
    stats.append(row);
  }
  const traits = [u.rage ? CHARACTERS[u.charId]?.rageTrait ?? u.trait : u.trait, u.trait2].map(traitInfo).filter(Boolean)
    .map(tr => `${tr.name}: ${tr.text}${tr.name === '一度だけ復活' && u.traitUsed ? '(使用済み)' : ''}`);
  const skillRow = (sk, i) => {
    const row = el('div', 'd-skill' + (i === 3 ? ' sp' : ''));
    const cost = i === 3 ? 'ゲージMAXで使える' : sk.mp ? `MP ${sk.mp}` : 'MP 0';
    const top = el('div', 'd-sk-top');
    top.append(el('b', null, (i === 3 ? '必殺 ' : '') + sk.name), el('span', 'cost', cost));
    row.append(top, el('div', 'd-sk-text', describeSkill(sk)));
    // 必殺技の連携ボーナス(仲間と同じターンに必殺技を撃つと付く。2026-12-18)
    if (i === 3 && comboText(sk)) row.append(el('div', 'd-sk-combo', comboText(sk)));
    return row;
  };
  // 逆鱗モードに入る前は、逆鱗の技も見られるように出す(2026-12-25)
  const rageSkills = !u.rage && CHARACTERS[u.charId]?.rageSkills;
  const rage = rageSkills ? [sec('逆鱗モードの技', ...rageSkills.map(skillRow))] : [];
  return [head, sec('ステータス', stats), sec('特性', ...rows(traits)), sec('技', ...skillsOf(u).map(skillRow)), ...rage, sec('状態', ...rows(stateLines(u, state)))];
}

// アレンのページ: HP・追撃の強さ・状態
function allenNodes(u, mySide, flip) {
  const head = el('div', 'd-head'), who = el('div', 'd-who');
  who.append(nameBox(u, mySide, 'アレン'), bar('HP', 'hp', u.dog.hp, u.dog.max));
  head.append(portrait(u, 'face', { face: 'allen', src: `assets/chars/${u.charId}.jpg` }), who, flip);
  const { mult, lines, states } = allenStats(u);
  const stats = el('div', 'd-stats');
  for (const l of lines) {
    const up = l.key === 'atk' && mult > 1;
    const r = el('div', 'd-stat' + (up ? ' up' : ''));
    r.append(el('span', 'k', l.label), el('b', null, String(l.now)), el('small', null, up ? `(まて ×${mult})` : ''));
    stats.append(r);
  }
  return [head, sec('ステータス', stats), sec('状態', ...rows(states))];
}
