// 特性テスト(ゴールデンテスト)の材料。2026-12-16 リファクタリングの安全網
// ここで計算した「今の出力」を tests/golden/*.json に保存し、tests/golden.test.js が毎回照らし合わせる。
// 期待値は「正しい値」ではなく「今の値」。挙動を変えるつもりのない変更で差が出たら、それはリファクタリングの誤り。
// 作り直し: node scripts/golden-update.mjs (挙動を変えると決めたときだけ)
import { createHash } from 'node:crypto';
import { CHARACTERS, regularIds } from '../../src/data/characters.js';
import { createBattle } from '../../src/battle/state.js';
import { resolveTurn } from '../../src/battle/turn.js';
import { cpuCommands } from '../../src/battle/ai.js';
import { makeRng, pick } from '../../src/battle/rng.js';
import { buildTimeline } from '../../src/ui/timeline.js';
import { formatEvent } from '../../src/ui/log.js';
import { describeSkill, skillSummary, traitInfo, statLines, comboText } from '../../src/ui/describe.js';
import { rulebook } from '../../src/ui/rulebook.js';
import { EVENTS } from '../../src/data/events.js';
import { statsOf, capOf, maxStatsOf, maxStatsWithDeep, levelOf, expAt, GROWTH } from '../../src/game/growth.js';
import { powerOf, powerOfStats } from '../../src/game/power.js';
import { autoOwn, buildCpuTeam, cpuLevel, cpuStoneMult, hardBand, CPU_MAX } from '../../src/game/cpu.js';
import { pull, rateTable, pickupOrder } from '../../src/game/gacha.js';
import { newSave, normalize, exportSave, importSave, loadSave, writeSave } from '../../src/game/save.js';
import { applyOutcome, outcomeText, settlePending, startMatch } from '../../src/game/outcome.js';
import { recordBattle, rankText } from '../../src/game/profile.js';
import { fightersOf, randomTeam } from '../../src/game/teams.js';
import { DEEP } from '../../src/data/deep.js';

export const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

const PLAYABLE = regularIds();   // 恒常キャラだけ(2026-12-16 限定キャラを足しても、試合の記録が変わらないように)
const DEEP_KINDS = Object.keys(DEEP.kinds);
const SIDES = ['A0', 'A1', 'A2', 'B0', 'B1', 'B2'];

// 1体: Lv・覚醒・深層解放をシードで決める(自動の振り方で育てる)
function grownFighter(rng, id) {
  const level = pick(rng, [1, 1, 10, 25, 50]);
  const own = autoOwn(id, level, Math.floor(rng() * 6));
  if (rng() < 0.3) {
    own.deep = Array.from({ length: DEEP.slots }, (_, i) => {
      if (rng() < 0.5) return null;
      const rank = pick(rng, ['R', 'SR', 'SSR']);
      return DEEP.special.includes(i) ? { rank, kind: pick(rng, DEEP_KINDS) } : { rank, stat: DEEP.STATS[i % DEEP.STATS.length] };
    });
  }
  const save = { roster: { [id]: own } };
  return fightersOf(save, [id])[0];
}

function team(rng) {
  const ids = randomTeam(rng);
  return rng() < 0.3 ? ids.map(id => ({ charId: id, stats: { ...CHARACTERS[id].base } })) : ids.map(id => grownFighter(rng, id));
}

// CPU の技選びに、アンカー・スモールの2回目・おかしなコマンドを混ぜる
function commandsFor(state, rng, smartA, smartB) {
  const c = { ...cpuCommands(state, 'A', rng, { smart: smartA }), ...cpuCommands(state, 'B', rng, { smart: smartB }) };
  for (const id of SIDES) {
    if (!c[id]) continue;
    const r = rng();
    if (r < 0.15) c[id] = { ...c[id], anchor: true };
    else if (r < 0.35) c[id] = { ...c[id], second: { skill: Math.floor(rng() * 4), target: pick(rng, SIDES) } };
    else if (r < 0.38) c[id] = { skill: 7, target: 'Z9' };
    else if (r < 0.40) delete c[id];
  }
  return c;
}

// 1試合: ターンごとの events・state、演出の拍(表示の文と順)、ログの文をまとめてハッシュにする
export function playBattle(seed, onTurn) {
  const rng = makeRng(seed);
  const smartA = pick(rng, [0, 0.5, 1]), smartB = pick(rng, [0, 0.5, 1]);
  let state = createBattle(team(rng), team(rng));
  const start = hash(state);
  const logic = [], shows = [];
  for (let i = 0; i < 60 && !state.winner; i++) {
    const cmds = commandsFor(state, rng, smartA, smartB);
    const r = resolveTurn(state, cmds, rng);
    const mySide = i % 2 ? 'B' : 'A';
    onTurn?.(r.events, state, mySide);
    const beats = buildTimeline(r.events, state, mySide, 1).map(b => {
      const { apply, ...rest } = b;   // apply は関数なので外す(中身は再生後の state で見る)
      return rest;
    });
    const log = r.events.map(e => formatEvent(e, r.state, mySide));
    logic.push(hash({ cmds, events: r.events, state: r.state, log }));
    shows.push(hash(beats));
    state = r.state;
  }
  // logic: 戦闘の結果(コマンド・イベント・状態・ログ)、beats: 演出の手順。演出だけ変えたときに、戦闘の結果が変わっていないことを別に確かめる(2026-12-19)
  return { seed, start, turns: logic.length, winner: state.winner, logic: hash(logic), beats: hash(shows) };
}

export function battles(n = 300) {
  return Array.from({ length: n }, (_, i) => playBattle(i + 1));
}

// キャラ × Lv × 覚醒 × 振り方 のステータスと戦闘力
export function stats() {
  const out = {};
  for (const id of Object.keys(CHARACTERS)) {
    const rows = [];
    for (const level of [1, 2, 10, 25, 49, 50]) {
      for (let aw = 0; aw <= 5; aw++) {
        const auto = autoOwn(id, level, aw);
        const zero = { exp: expAt(level), awaken: aw, points: {} };
        rows.push({ level, aw, auto: auto.points, autoStats: statsOf(id, auto), autoPower: powerOf(id, auto), zeroStats: statsOf(id, zero), zeroPower: powerOf(id, zero) });
      }
    }
    // 振りすぎ(未振り扱いになる)と深層解放つき
    const over = { exp: 0, awaken: 0, points: { atk: 99 } };
    const deep = { exp: expAt(30), awaken: 2, points: {}, deep: [{ rank: 'SSR', stat: 'atk' }, { rank: 'R', stat: 'hp' }, null, { rank: 'SR', stat: 'atk' }, null, null, null, null, { rank: 'SR', kind: 'crit' }, { rank: 'R', kind: 'gauge' }] };
    out[id] = {
      rank: CHARACTERS[id].rank,
      base: CHARACTERS[id].base,
      caps: Object.fromEntries(Object.keys(CHARACTERS[id].base).map(k => [k, capOf(id, k)])),
      max: maxStatsOf(id), maxDeep: maxStatsWithDeep(id),
      rows,
      over: statsOf(id, over),
      deep: { stats: statsOf(id, deep), power: powerOf(id, deep) },
      basePower: powerOfStats(id, CHARACTERS[id].base),
    };
  }
  out._levels = Array.from({ length: GROWTH.maxLevel + 1 }, (_, l) => expAt(Math.max(1, l))).map(e => levelOf(e));
  return out;
}

// 技・特性の説明文とルールブック
export function texts() {
  const skills = {};
  for (const [id, c] of Object.entries(CHARACTERS)) {
    skills[id] = c.skills.map(sk => ({ summary: skillSummary(sk), describe: describeSkill(sk), combo: comboText(sk) }));
  }
  const traits = {};
  for (const c of Object.values(CHARACTERS)) for (const t of [c.trait, c.trait2]) if (t) traits[t] = traitInfo(t);
  const units = createBattle(PLAYABLE.slice(0, 3).map(id => ({ charId: id, stats: { ...CHARACTERS[id].base } })), PLAYABLE.slice(3, 6).map(id => ({ charId: id, stats: { ...CHARACTERS[id].base } }))).units;
  return { skills, traits, statLines: units.map(statLines), rulebook: rulebook(EVENTS[0].start) };   // イベントの章は日付で変わるので、ウィンターカップの開催中で固定
}

// ガチャ・CPU の編成
export function gacha() {
  const out = { rates: rateTable(null), ratesPickup: pickupOrder().map(id => [id, rateTable(id)]), pulls: [], cpu: [] };
  for (let seed = 1; seed <= 40; seed++) {
    const rng = makeRng(seed);
    let save = newSave();
    const results = [];
    for (let i = 0; i < 12; i++) {
      const r = pull(save, i % 3 ? 10 : 1, rng, { pickup: seed % 2 ? pick(rng, pickupOrder()) : null });
      save = r.save;
      results.push(r.results ?? r.error);
    }
    out.pulls.push(hash({ results, save }));
  }
  for (let lv = 1; lv <= CPU_MAX; lv++) {
    const l = cpuLevel(lv);
    for (let seed = 1; seed <= 4; seed++) {
      for (const hard of [false, true]) {
        const opts = hard ? { ...l, smart: 1, band: hardBand(l.band) } : l;
        const team = buildCpuTeam(l.power + (seed - 1) * 200, makeRng(seed * 100 + lv), opts);
        out.cpu.push({ lv, seed, hard, team, mult: cpuStoneMult(lv) });
      }
    }
  }
  return out;
}

// セーブ: 形を整える・書き出し/読み込み・試合の精算
export function saves() {
  const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
  const fixtures = {
    empty: {},
    fresh: newSave(),
    old: { v: 1, stones: 50, candy: 3, roster: { 'nakata-sr': { awaken: 2, exp: 900, points: { mp: 4, atk: 3 }, affection: 9 }, 'p1-sr': {} }, awakenStones: { 'nakata-sr': 1, x: -1 } },
    broken: { v: 1, stones: 'a', candy: -5, roster: { 'kinpara-ssr': { awaken: 9, exp: -1, points: { hp: 1.5 } }, __proto__x: 1 }, teams: 'x', mpRefunded: true, defFocRefunded: true, awakenRefunded: true },
    future: { v: 3, stones: 10, newThing: { a: 1 }, roster: { 'unknown-ssr': { awaken: 1, exp: 0, points: {}, extra: true } }, mpRefunded: true, defFocRefunded: true, awakenRefunded: true },
    deep: { v: 1, stones: 0, mpRefunded: true, defFocRefunded: true, awakenRefunded: true, roster: { 'yamaguchi-ssr': { awaken: 5, exp: 999999, points: {}, deep: [{ rank: 'SSR' }, { rank: 'X' }, null, null, null, null, null, null, { rank: 'R', kind: 'dmgUp' }, { rank: 'R', kind: 'nope' }] } } },
  };
  const out = {};
  for (const [k, raw] of Object.entries(fixtures)) {
    const n = normalize(structuredClone(raw));
    const exported = n && exportSave(n);
    out[k] = { normalized: n, exported, imported: exported && importSave(exported) };
  }
  out.importErrors = ['', 'CB1:', 'xyz', 'CB1:@@@', 'CB1:' + btoa('{"v":2}'), 'CB1:' + btoa('[1]')].map(t => importSave(t));
  const s1 = store();
  out.loadEmpty = loadSave(s1);
  s1.setItem('cb-save2', '{oops');
  out.loadBroken = loadSave(s1);
  out.loadBrokenStore = [...s1.m.entries()];
  const s2 = store();
  writeSave(s2, normalize(fixtures.old));
  out.writeThenLoad = loadSave(s2);
  // 試合の精算(勝ち・負け・引き分け × 残り人数 × 石の倍率)
  const base = normalize(fixtures.old);
  out.outcomes = [];
  for (const winner of ['A', 'B', 'draw']) {
    for (const alive of [0, 1, 2, 3]) {
      for (const stoneMult of [1, 0.5, 1.5]) {
        const r = applyOutcome(base, { ids: ['nakata-sr'], winner, mySide: 'A', alive, stoneMult });
        const k = recordBattle(r.save, 'cpu', winner === 'A' ? 'win' : winner === 'draw' ? 'draw' : 'lose', { surrendered: alive === 0 });
        out.outcomes.push({ winner, alive, stoneMult, text: outcomeText(r), rank: rankText(k), save: hash(k.save) });
      }
    }
  }
  out.pending = settlePending(startMatch(base, ['nakata-sr'], 'cpu', 'abc'));
  return out;
}

export const ALL = { battles, stats, texts, gacha, saves };
