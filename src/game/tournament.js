import { TOUR } from '../data/tournament.js';
import { CHARACTERS, playableIds } from '../data/characters.js';
import { makeRng } from '../battle/rng.js';
import { autoOwn } from './cpu.js';
import { statsOf } from './growth.js';
import { isObj, isNum } from '../data/is.js';

// 大会モード(2027-01-02)の純粋なロジック。対戦表は groups と結果から全員の端末で同じように計算する
// tour = { seed, groups: uid の配列の配列 }、results = { [mid]: result }
// result = { winner: uid|'', teams: { uid: [3体] }, kills: { uid: n }, hp: { uid: n }, forfeit?: true }

// 選べるキャラ: 隠しキャラ・ボス・犬を除く全部(持っていなくてよい)
export const tourChars = () => playableIds()
  .filter(id => CHARACTERS[id].rank === 'SSR' || CHARACTERS[id].rank === 'SR')
  .map(id => ({ id, rank: CHARACTERS[id].rank }));

const rankOf = id => (typeof id === 'string' && Object.hasOwn(CHARACTERS, id) && !CHARACTERS[id].hidden ? CHARACTERS[id].rank : null);

// チームの問題(SSR2体 + SR1体・重複なし・使用済みでない)。問題が無ければ ''
export function teamProblem(ids, used = []) {
  if (!Array.isArray(ids) || ids.length !== 3) return '3体選んでください';
  if (!ids.every(id => rankOf(id) === 'SSR' || rankOf(id) === 'SR')) return '選べないキャラがいます';
  if (new Set(ids).size !== 3) return '同じキャラは選べません';
  const u = Array.isArray(used) ? used : [];
  if (ids.some(id => u.includes(id))) return '使用済みのキャラがいます';
  if (ids.filter(id => rankOf(id) === 'SSR').length !== 2) return 'SSR2体とSR1体を選んでください';
  return '';
}

// 強さは全員同じ: Lv50・覚醒0・おまかせ振り。深層解放・コスチュームなし
export const tourFighter = id => ({ charId: id, stats: statsOf(id, autoOwn(id, TOUR.level, 0)), level: TOUR.level });

// 文字列のハッシュ(FNV-1a)。くじと種に使う
function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
const seedNum = seed => (isNum(seed) ? seed >>> 0 : hash(String(seed ?? '')));

// 組分け: 2〜5人は1組。6人以上は g = floor(N/3) 組、3人組を基本に余りの人数だけ4人組(後ろの組)
export function makeGroups(uids, seed) {
  const list = [...new Set(uids)].sort();   // 入力の並びに左右されないように
  const rng = makeRng(seedNum(seed));
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  const n = list.length;
  if (n <= 5) return [list];
  const g = Math.floor(n / 3), extra = n - 3 * g;
  const out = [];
  let at = 0;
  for (let k = 0; k < g; k++) {
    const size = k >= g - extra ? 4 : 3;
    out.push(list.slice(at, at + size));
    at += size;
  }
  return out;
}

// 総当たり(円の方式)。members の並びで先の人が a
function roundRobin(stage, members, seed, results) {
  const arr = members.length % 2 ? [...members, null] : [...members];
  const n = arr.length, out = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const x = arr[i], y = arr[n - 1 - i];
      if (x === null || y === null) continue;
      const [a, b] = members.indexOf(x) < members.indexOf(y) ? [x, y] : [y, x];
      const mid = `${stage}-${a}-${b}`;
      out.push({ mid, a, b, stage, round: r, seed, result: isObj(results?.[mid]) ? results[mid] : null });
    }
    arr.splice(1, 0, arr.pop());   // 先頭を固定して回す
  }
  return out;
}

const num = x => (isNum(x) ? x : 0);

// 1試合の、ある人の数字 { win, kills, killed, hp }
function scoreOf(m, uid) {
  const r = m.result, opp = m.a === uid ? m.b : m.a;
  const winner = r.winner === m.a || r.winner === m.b ? r.winner : '';
  if (r.forfeit) {   // 不戦勝: チームなし・倒した数3・HP0
    if (!winner) return { win: 0, kills: 0, killed: 0, hp: 0 };
    return winner === uid ? { win: 1, kills: 3, killed: 0, hp: 0 } : { win: 0, kills: 0, killed: 3, hp: 0 };
  }
  const kills = isObj(r.kills) ? r.kills : {}, hp = isObj(r.hp) ? r.hp : {};
  return { win: winner === uid ? 1 : 0, kills: num(kills[uid]), killed: num(kills[opp]), hp: num(hp[uid]) };
}

// 順位表: 勝ち数 → (倒した − 倒された) → 残ったHPの合計 → くじ(種と uid)
// seed を渡さなければ、試合に入っている種(tourPlan が入れる)を使う
export function standings(members, matches, seed = matches.find(m => m.seed !== undefined)?.seed ?? 0) {
  const rows = members.map(uid => ({ uid, wins: 0, diff: 0, hp: 0 }));
  const by = Object.fromEntries(rows.map(r => [r.uid, r]));
  for (const m of matches) {
    if (!m.result || !by[m.a] || !by[m.b]) continue;
    for (const uid of [m.a, m.b]) {
      const s = scoreOf(m, uid);
      by[uid].wins += s.win; by[uid].diff += s.kills - s.killed; by[uid].hp += s.hp;
    }
  }
  const lot = uid => hash(`${seedNum(seed)}:${uid}`);
  return rows.sort((x, y) => y.wins - x.wins || y.diff - x.diff || y.hp - x.hp || lot(x.uid) - lot(y.uid) || (x.uid < y.uid ? -1 : 1));
}

const groupsOf = tour => (Array.isArray(tour?.groups) ? tour.groups.filter(g => Array.isArray(g) && g.length) : []);
const done = ms => ms.every(m => m.result);

// 予選のあとのリーグ: 'f' = 各組1位、'p2','p3','p4' = 各組の k 位。members が1人だけの順位はリーグなし
function laterLeagues(tour, prelim) {
  const groups = groupsOf(tour);
  const tables = groups.map((g, i) => standings(g, prelim.filter(m => m.stage === 'g' + i), tour.seed));
  const most = Math.max(...groups.map(g => g.length));
  const out = [];
  for (let k = 0; k < most; k++) {
    out.push({ stage: k === 0 ? 'f' : 'p' + (k + 1), members: tables.filter(t => t[k]).map(t => t[k].uid) });
  }
  return out;
}

// 対戦表: 予選の全試合。予選が全部終わったら決勝と順位決定の試合も
export function tourPlan(tour, results = {}) {
  const groups = groupsOf(tour), seed = tour?.seed;
  const prelim = groups.flatMap((g, i) => roundRobin('g' + i, g, seed, results));
  if (groups.length < 2 || !done(prelim)) return prelim;
  const later = laterLeagues(tour, prelim).flatMap(l => (l.members.length >= 2 ? roundRobin(l.stage, l.members, seed, results) : []));
  return [...prelim, ...later];
}

// 今すぐ始められる試合: 両方とも、同じ段の前のラウンドの試合が全部終わっている
export function readyMatches(plan) {
  const ready = (who, m) => plan.every(x => x.stage !== m.stage || x.round >= m.round || (x.a !== who && x.b !== who) || x.result);
  return plan.filter(m => !m.result && ready(m.a, m) && ready(m.b, m));
}
// 今すぐ戦える自分の試合
export const myNext = (plan, uid) => readyMatches(plan).filter(m => m.a === uid || m.b === uid);

// 組に入っているか(締め切りに間に合わなかった人・外された人は false)
export const inGroups = (tour, uid) => groupsOf(tour).some(g => g.includes(uid));

// 使用済みキャラ: 出場した試合で選んだ3体(勝ち負け・引き分けとも)
export function usedChars(plan, uid) {
  const out = new Set();
  for (const m of plan) {
    if (!m.result || (m.a !== uid && m.b !== uid)) continue;
    const t = isObj(m.result.teams) ? m.result.teams[uid] : null;
    if (Array.isArray(t)) for (const id of t) if (typeof id === 'string') out.add(id);
  }
  return [...out];
}

export function tourDone(tour, results = {}) {
  const groups = groupsOf(tour);
  if (!groups.length) return false;
  const plan = tourPlan(tour, results);
  if (!done(plan)) return false;
  return groups.length < 2 || plan.some(m => m.stage === 'f');
}

// 最終順位(1位から)。終わっていなければ []
// 2〜5人は予選の順位がそのまま。6人以上は 決勝 → 2位のリーグ → 3位のリーグ … の順
export function finalRanks(tour, results = {}) {
  if (!tourDone(tour, results)) return [];
  const groups = groupsOf(tour), plan = tourPlan(tour, results);
  if (groups.length < 2) return standings(groups[0], plan, tour.seed).map(r => r.uid);
  const prelim = plan.filter(m => m.stage.startsWith('g'));
  return laterLeagues(tour, prelim).flatMap(l => standings(l.members, plan.filter(m => m.stage === l.stage), tour.seed).map(r => r.uid));
}

// 報酬: 4人以上の大会だけ。rank は1から
export function rewardFor(rank, n) {
  if (!Number.isInteger(rank) || !Number.isInteger(n) || n < TOUR.rewardMin || rank < 1 || rank > n) return null;
  const r = TOUR.rewards[rank - 1] || TOUR.rewardRest;
  return { stones: r.stones || 0, drops: r.drops || 0 };
}

// 報酬を受け取る。受け取った大会コードは save.tourClaimed に残し、同じコードは2回目は reward null
export function claimReward(save, code, rank, n) {
  const claimed = Array.isArray(save.tourClaimed) ? save.tourClaimed : [];
  const reward = rewardFor(rank, n);
  if (!reward || typeof code !== 'string' || !code || claimed.includes(code)) return { save, reward: null };
  return {
    save: { ...save, stones: (save.stones || 0) + reward.stones, drops: (save.drops || 0) + reward.drops, tourClaimed: [...claimed, code] },
    reward,
  };
}

// ---- 対戦の結果と、対戦表の段 ----
// 試合の結果: { winner: uid|'', teams: { uid: [3体] }, kills: { uid: 倒した数 }, hp: { uid: 残りHPの%の合計 } }
export function matchResult(state, { a, b }, idsA, idsB) {
  const side = s => state.units.filter(u => u.side === s);
  const down = s => side(s).filter(u => !u.alive).length;
  const hp = s => side(s).reduce((t, u) => t + (u.alive ? Math.round(Math.max(0, u.hp) / u.stats.hp * 100) : 0), 0);
  const winner = state.winner === 'A' ? a : state.winner === 'B' ? b : '';
  return { winner, teams: { [a]: [...idsA], [b]: [...idsB] }, kills: { [a]: down('B'), [b]: down('A') }, hp: { [a]: hp('A'), [b]: hp('B') } };
}
// b の端末で結果を作る(a の3体は対戦の state から取る)
export function guestResult(state, m, idsB) {
  return matchResult(state, m, state.units.filter(u => u.side === 'A').map(u => u.charId), idsB);
}
// 2つの結果が同じ決着か(勝った人と、不戦勝かどうか)。a と b の両方が書く・送り直すときに、先の記録と比べる
export const sameOutcome = (x, y) => isObj(x) && isObj(y) && (x.winner ?? '') === (y.winner ?? '') && !!x.forfeit === !!y.forfeit;
// 試合の記録({ [mid]: { result, room, ... } })から結果だけを取り出す
export const resultsOf = matches => Object.fromEntries(Object.entries(matches || {}).filter(([, m]) => m?.result).map(([mid, m]) => [mid, m.result]));

const GROUP_LETTERS = 'ABCDEFGHIJ';
const stageOrder = s => (s === 'f' ? 100 : s[0] === 'p' ? 100 + Number(s.slice(1)) : Number(s.slice(1)));
export function stageName(stage, groupCount, size) {
  if (stage === 'f') return size === 2 ? '決勝戦' : '決勝リーグ';
  if (stage[0] === 'p') return `各組${stage.slice(1)}位リーグ`;
  return groupCount > 1 ? `予選 ${GROUP_LETTERS[Number(stage.slice(1))] ?? stage}組` : 'リーグ戦';
}
// 段ごとの試合と参加者: [{ stage, members, matches }](予選 → 決勝 → 順位決定の順)
export function stagesOf(plan) {
  const by = new Map();
  for (const m of plan) {
    if (!by.has(m.stage)) by.set(m.stage, { stage: m.stage, members: [], matches: [] });
    const s = by.get(m.stage);
    s.matches.push(m);
    for (const u of [m.a, m.b]) if (!s.members.includes(u)) s.members.push(u);
  }
  return [...by.values()].sort((x, y) => stageOrder(x.stage) - stageOrder(y.stage));
}
