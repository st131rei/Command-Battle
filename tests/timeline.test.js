import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline, badgesOf, BEAT_MS, scheduleBeat, VOICE_WAIT_MAX_MS } from '../src/ui/timeline.js';
import { battle } from './helpers.js';

// A0 = 仮A(p1-ssr, friend p1) / A1 = 仮B(p2-sr) / A2 = 仮C(p3-ssr) / B0..B2 = 仮B(p2-sr, friend p2)
const s = battle([{ charId: 'p1-ssr' }, {}, { charId: 'p3-ssr' }]);
const act = (actor, skillIndex = 1, mp = 40) => ({ type: 'action', actor, skillIndex, name: '技', mp });
const dmg = (target, amount = 30, crit = false, hp = 390) => ({ type: 'damage', actor: 'A0', target, amount, crit, elem: 1, hp });

test('BEAT_MS の値', () => {
  assert.deepEqual(BEAT_MS, { lunge: 850, cutin: 1600, hit: 950, faint: 638, info: 750, end: 850, banner: 2250 });
});

test('通常の技: 踏み込み 850ms + 被弾 950ms、声は攻撃側の attack1 だけ(被弾の声は重ねない)', () => {
  const b = buildTimeline([act('A0'), dmg('B0')], s, 'A');
  assert.deepEqual(b.map(x => x.ms), [850, 950]);
  assert.deepEqual(b[0].fx, [{ type: 'lunge', unit: 'A0' }]);
  assert.deepEqual(b[0].patch, [{ unit: 'A0', set: { mp: 40 } }]);
  assert.deepEqual(b[0].voice, { friend: 'p1', cue: 'attack1' });
  assert.equal(b[0].se, null);
  assert.equal(b[0].line.kind, 'action');
  assert.deepEqual(b[1].fx, [{ type: 'shake', unit: 'B0' }, { type: 'number', unit: 'B0', amount: 30, kind: 'damage' }]);
  assert.deepEqual(b[1].patch, [{ unit: 'B0', set: { hp: 390 } }]);
  assert.equal(b[1].se, 'se-hit');
  assert.equal(b[1].voice, null);
});

test('同じキャラの2回目は attack2、3回目は attack1 に戻る', () => {
  const b = buildTimeline([act('A0'), dmg('B0'), act('A0'), dmg('B0'), act('A0')], s, 'A');
  assert.deepEqual(b.map(x => x.voice?.cue ?? null), ['attack1', null, 'attack2', null, 'attack1']);
});

test('×2 で ms が半分', () => {
  assert.deepEqual(buildTimeline([act('A0'), dmg('B0')], s, 'A', 2).map(x => x.ms), [425, 475]);
});

test('会心は crit の数字と se-hit-strong', () => {
  const [b] = buildTimeline([dmg('B0', 50, true)], s, 'A');
  assert.equal(b.fx[1].kind, 'crit');
  assert.equal(b.se, 'se-hit-strong');
});

test('必殺はカットイン 1600ms・special の声・se-cutin、必殺中の被弾は se-hit-strong', () => {
  const b = buildTimeline([{ type: 'action', actor: 'A0', skillIndex: 3, name: '真の必殺', mp: 50 }, dmg('B0'), act('A1'), dmg('B1')], s, 'A');
  assert.equal(b[0].ms, 1600);
  assert.deepEqual(b[0].fx, [{ type: 'cutin', unit: 'A0', name: '真の必殺', variant: 'special' }]);
  assert.deepEqual(b[0].voice, { friend: 'p1', cue: 'special' });
  assert.equal(b[0].se, 'se-cutin');
  assert.equal(b[1].se, 'se-hit-strong');
  assert.equal(b[3].se, 'se-hit');
});

test('連携の直後の必殺は combo・se-combo、連携ボーナスは1行出し、combo 自体は beat にならない', () => {
  const sp = actor => ({ type: 'action', actor, skillIndex: 3, name: '必殺', mp: 0 });
  const b = buildTimeline([
    sp('A0'), { type: 'combo', side: 'A', count: 2 }, sp('A2'),
    { type: 'combo', side: 'A', count: 2 }, { type: 'comboBonus', unit: 'A1', text: '敵全体の防御 ×0.8' }, sp('A1'),
  ], s, 'A');
  assert.equal(b.length, 4);
  assert.deepEqual(b.filter(x => x.fx[0]?.type === 'cutin').map(x => x.fx[0].variant), ['special', 'combo', 'combo']);
  assert.deepEqual(b.map(x => x.se), ['se-cutin', 'se-combo', 'se-combo', 'se-combo']);
});

test('倒れる: down・alive=false・faint の声', () => {
  const [b] = buildTimeline([{ type: 'faint', unit: 'B1' }], s, 'A');
  assert.equal(b.ms, 638);
  assert.deepEqual(b.fx, [{ type: 'down', unit: 'B1' }]);
  assert.deepEqual(b.patch, [{ unit: 'B1', set: { alive: false } }]);
  assert.deepEqual(b.voice, { friend: 'p2', cue: 'faint' });
  assert.equal(b.se, 'se-faint');
});

test('復活(trait に hp): revive・回復の数字・声なし・se-heal', () => {
  const b = buildTimeline([{ type: 'faint', unit: 'A0' }, { type: 'trait', unit: 'A0', trait: 'reviveOnce', hp: 120 }], s, 'A')[1];
  assert.equal(b.ms, BEAT_MS.hit);
  assert.deepEqual(b.fx, [{ type: 'revive', unit: 'A0' }, { type: 'number', unit: 'A0', amount: 120, kind: 'heal' }]);
  assert.deepEqual(b.patch, [{ unit: 'A0', set: { hp: 120, alive: true } }]);
  assert.equal(b.voice, null);
  assert.equal(b.se, 'se-heal');
});

test('継続ダメージ: 揺れと毒色の数字、声なしで se-debuff、残りの継続ダメージを反映', () => {
  const rest = [{ kind: 'burn', dmg: 12, turns: 1, from: 'A0' }];
  const [b] = buildTimeline([{ type: 'dot', unit: 'B0', kind: 'burn', amount: 12, hp: 300, dots: rest }], s, 'A');
  assert.deepEqual(b.fx, [{ type: 'shake', unit: 'B0' }, { type: 'number', unit: 'B0', amount: 12, kind: 'poison' }]);
  assert.deepEqual(b.patch, [{ unit: 'B0', set: { hp: 300, dots: rest } }]);
  assert.equal(b.voice, null);
  assert.equal(b.se, 'se-debuff');
});

test('強化・弱体は声なし。強化は赤い線が上がる(aura up)と se-buff、弱体は aura down と se-debuff、mods に積まれる', () => {
  const b = buildTimeline([
    { type: 'mod', unit: 'A1', stat: 'atk', mult: 1.2, turns: 2 },
    { type: 'mod', unit: 'A1', stat: 'def', mult: 0.7, turns: 2 },
  ], s, 'A');
  assert.deepEqual(b.map(x => x.ms), [BEAT_MS.info, BEAT_MS.info]);
  assert.equal(b[0].voice, null);
  assert.equal(b[0].se, 'se-buff');
  assert.deepEqual(b[0].fx, [{ type: 'aura', unit: 'A1', dir: 'up' }]);
  assert.deepEqual(b[1].fx, [{ type: 'aura', unit: 'A1', dir: 'down' }]);
  assert.equal(b[1].voice, null);
  assert.equal(b[1].se, 'se-debuff');
  assert.deepEqual(b[1].patch, [{ unit: 'A1', set: { mods: [{ stat: 'atk', mult: 1.2, turns: 2 }, { stat: 'def', mult: 0.7, turns: 2 }] } }]);
});

test('継続ダメージの付与: dots を設定、se-debuff。MP 回復は表示だけ更新', () => {
  const dots = [{ kind: 'poison', dmg: 30, turns: 3, from: 'A0' }];
  const [b, m] = buildTimeline([{ type: 'status', unit: 'B2', status: 'poison', turns: 3, dots }, { type: 'mp', unit: 'B2', mp: 20 }], s, 'A');
  assert.deepEqual(b.patch, [{ unit: 'B2', set: { dots } }]);
  assert.deepEqual([m.ms, m.line, m.patch], [0, null, [{ unit: 'B2', set: { mp: 20 } }]]);
  assert.equal(b.se, 'se-debuff');
});

test('決着: 勝者側で生き残っているキャラの victory。先に倒れたキャラは選ばれない', () => {
  const b = buildTimeline([{ type: 'faint', unit: 'A0' }, { type: 'end', winner: 'A' }], s, 'A');
  assert.equal(b[1].ms, 850);
  assert.deepEqual(b[1].voice, { friend: 'p2', cue: 'victory' });
  assert.equal(b[1].line.kind, 'end');
});

test('引き分けの end は声なし', () => {
  assert.equal(buildTimeline([{ type: 'end', winner: 'draw' }], s, 'A')[0].voice, null);
});

test('反撃は踏み込み、かばう・外れ・構えは情報だけ', () => {
  const b = buildTimeline([
    { type: 'counter', unit: 'B0', target: 'A0' },
    { type: 'cover', guard: 'B1', for: 'B0' },
    { type: 'miss', actor: 'A0', target: 'B0' },
    { type: 'stance', unit: 'B2', stance: 'guard' },
  ], s, 'A');
  assert.deepEqual(b.map(x => x.ms), [750, 750, 750, 750]);
  assert.deepEqual(b[0].fx, [{ type: 'lunge', unit: 'B0' }]);
  assert.deepEqual(b[1].fx, []);
});

test('gauge は 0ms で patch だけ、retarget と未知のイベントは beat にならない', () => {
  const b = buildTimeline([
    { type: 'gauge', unit: 'A0', value: 40 },
    { type: 'retarget', actor: 'A0', from: 'B0', to: 'B1' },
    { type: 'whatever' },
  ], s, 'A');
  assert.equal(b.length, 1);
  assert.equal(b[0].ms, 0);
  assert.deepEqual(b[0].patch, [{ unit: 'A0', set: { gauge: 40 } }]);
  assert.equal(b[0].line, null);
});

test('相手側の視点では行の文章に「相手の」が付く', () => {
  assert.match(buildTimeline([act('A0')], s, 'B')[0].line.text, /^相手の/);
});

test('入力の state を書き換えない', () => {
  const before = JSON.stringify(s);
  buildTimeline([act('A0'), dmg('B0'), { type: 'faint', unit: 'B0' }, { type: 'mod', unit: 'A1', stat: 'atk', mult: 1.2, turns: 2 }], s, 'A');
  assert.equal(JSON.stringify(s), before);
});

test('badgesOf: 攻↑・防↓に残りターン、継続ダメージは種類ごとに重なった数', () => {
  const d = kind => ({ kind, dmg: 10, turns: 2, from: 'A0' });
  assert.deepEqual(badgesOf({ mods: [{ stat: 'atk', mult: 1.2, turns: 2 }, { stat: 'def', mult: 0.7, turns: 1 }], dots: [d('poison'), d('poison'), d('burn')] }), ['攻↑2', '防↓1', '毒×2', 'やけど']);
  assert.deepEqual(badgesOf({ mods: [{ stat: 'spd', mult: 1.1, turns: 2 }, { stat: 'foc', mult: 0.8, turns: 2 }], dots: [] }), ['速↑2', '集↓2']);
  assert.deepEqual(badgesOf({ mods: [], dots: [] }), []);
});

test('回復: 緑の数字・HP 更新・声なし・効果音 se-heal、毒治しは毒を 0 に', () => {
  const b = buildTimeline([{ type: 'heal', unit: 'A1', amount: 40, hp: 300 }, { type: 'cure', unit: 'A1' }], s, 'A');
  assert.deepEqual(b.map(x => x.ms), [BEAT_MS.hit, BEAT_MS.info]);
  assert.deepEqual(b[0].fx, [{ type: 'number', unit: 'A1', amount: 40, kind: 'heal' }]);
  assert.deepEqual(b[0].patch, [{ unit: 'A1', set: { hp: 300 } }]);
  assert.equal(b[0].voice, null);
  assert.equal(b[0].se, 'se-heal');
  assert.equal(b[0].line.text, '仮Bの HP が 40 回復');
  assert.deepEqual(b[1].patch[0].set.dots, []);
  assert.equal(b[1].line.text, '仮Bの継続ダメージが治った');
});

test('サドンデスの知らせと判定は、画面の真ん中に大きく出る(banner)', () => {
  const b = buildTimeline([{ type: 'late', mult: 1.5, first: true }, { type: 'judge', by: 'down', winner: 'A', a: 1, b: 0 }], s, 'A');
  assert.deepEqual(b.map(x => x.ms), [BEAT_MS.banner, BEAT_MS.banner]);
  assert.equal(b[0].line.text, 'サドンデス！ダメージ量が1.5倍になる！');
  assert.deepEqual(b[0].fx, [{ type: 'banner', text: 'サドンデス！', sub: 'ダメージ量が1.5倍になる！' }]);
  assert.equal(b[1].fx[0].type, 'banner');
});

test('喋るのは行動したキャラだけ: 被弾は声なし、反撃は反撃したキャラの attack の声', () => {
  const b = buildTimeline([dmg('B0'), act('A0'), dmg('B0'), { type: 'counter', unit: 'B0', target: 'A0' }, dmg('A0')], s, 'A');
  assert.deepEqual(b.map(x => x.voice?.cue ?? null), [null, 'attack1', null, 'attack1', null]);
  assert.equal(b[3].voice.friend, 'p2');
});

test('全体攻撃: 3人への被弾は1コマで同時(揺れ・数字が3人ぶん、声なし)。倒れるはその後ろ', () => {
  const ev = [act('A0'), dmg('B0', 30), { type: 'gauge', unit: 'B0', value: 10 }, dmg('B1', 40), { type: 'faint', unit: 'B1' }, dmg('B2', 50, true)];
  const b = buildTimeline(ev, s, 'A');
  assert.equal(b.length, 4);   // 行動・まとめた被弾・ゲージ・倒れる
  const g = b[1];
  assert.equal(g.ms, BEAT_MS.hit);
  assert.deepEqual(g.fx.filter(f => f.type === 'shake').map(f => f.unit), ['B0', 'B1', 'B2']);
  assert.deepEqual(g.fx.filter(f => f.type === 'number').map(f => f.amount), [30, 40, 50]);
  assert.equal(g.voice, null);
  assert.equal(g.se, 'se-hit-strong');   // 会心が1人でもいれば強い音
  assert.equal(g.line.text, '会心! 相手の3人に 30・40・50 ダメージ');
  assert.equal(g.history.length, 3);
  assert.deepEqual([b[2].ms, b[3].fx[0].type], [0, 'down']);
});

test('全体回復・全体強化も1コマにまとめる。種類が違う・同じ人に2回はまとめない', () => {
  const heal = (unit, amount) => ({ type: 'heal', unit, amount, hp: 300 });
  const mod = (unit, stat = 'atk', mult = 1.2) => ({ type: 'mod', unit, stat, mult, turns: 2 });
  let b = buildTimeline([heal('A0', 10), heal('A1', 20), heal('A2', 30), mod('A0'), mod('A1'), mod('A2')], s, 'A');
  assert.equal(b.length, 2);
  assert.equal(b[0].line.text, '味方3人の HP が回復');
  assert.equal(b[0].se, 'se-heal');
  assert.equal(b[1].line.text, '味方3人の攻撃力が上がった');
  assert.deepEqual(b[1].fx, ['A0', 'A1', 'A2'].map(unit => ({ type: 'aura', unit, dir: 'up' })));
  // 同じ向きの強化は能力が違ってもまとめる(2026-12-26)。上がる・下がるは別、同じ人の同じ能力も別
  b = buildTimeline([mod('A0'), mod('A0', 'def'), mod('A1', 'atk', 0.8), mod('A1', 'atk', 0.8), dmg('B0'), dmg('B0')], s, 'A');
  assert.equal(b.length, 5);
  assert.match(b[0].line.text, /攻撃力・防御力が上がった$/);
  b = buildTimeline(['atk', 'def', 'spd', 'foc'].flatMap(st => ['A0', 'A1', 'A2'].map(u => mod(u, st))), s, 'A');
  assert.deepEqual(b.map(x => x.line.text), ['味方3人の攻撃力・防御力・素早さ・集中力が上がった']);
});

test('×1・×2 とも勝利の声だけ待つ', () => {
  const ev = [act('A0', 3), dmg('B0'), { type: 'faint', unit: 'B0' }, act('A1'), dmg('B1'), { type: 'end', winner: 'A' }];
  assert.deepEqual(buildTimeline(ev, s, 'A').map(x => x.waitVoice), [false, false, false, false, false, true]);
  assert.deepEqual(buildTimeline(ev, s, 'A', 2).map(x => x.waitVoice), [false, false, false, false, false, true]);
  assert.equal(buildTimeline([{ type: 'end', winner: 'draw' }], s, 'A')[0].waitVoice, false);
});

// 偽のタイマー: run() で予約を時刻順に進める
function fakeTimers() {
  let now = 0, id = 0;
  const q = new Map();
  return {
    set(f, ms) { q.set(++id, { f, at: now + ms }); return id; },
    clear(i) { q.delete(i); },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const next = [...q.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        q.delete(next[0]); now = next[1].at; next[1].f();
      }
      now = end;
    },
    get now() { return now; },
  };
}
const fakeVoice = () => { const ends = []; return { onEnd: f => ends.push(f), end: () => ends.forEach(f => f()) }; };

test('scheduleBeat: 声なしなら ms 後に次へ', () => {
  const t = fakeTimers(); let n = 0;
  scheduleBeat(800, null, () => n++, t);
  t.advance(799); assert.equal(n, 0);
  t.advance(1); assert.equal(n, 1);
});

test('scheduleBeat: 声が ms より長ければ声の終わりで次へ、短ければ ms で次へ', () => {
  const t = fakeTimers(); let n = 0;
  const v = fakeVoice();
  scheduleBeat(1500, v, () => n++, t);
  t.advance(3000); assert.equal(n, 0);
  v.end(); assert.equal(n, 1);
  const t2 = fakeTimers(); let m = 0; const v2 = fakeVoice();
  scheduleBeat(1500, v2, () => m++, t2);
  v2.end(); t2.advance(1499); assert.equal(m, 0);
  t2.advance(1); assert.equal(m, 1);
});

test('scheduleBeat: 声が終わらなくても上限で次へ、取り消せば呼ばない', () => {
  const t = fakeTimers(); let n = 0;
  scheduleBeat(1500, fakeVoice(), () => n++, t);
  t.advance(VOICE_WAIT_MAX_MS - 1); assert.equal(n, 0);
  t.advance(1); assert.equal(n, 1);
  const t2 = fakeTimers(); let m = 0; const v = fakeVoice();
  const cancel = scheduleBeat(800, v, () => m++, t2);
  cancel(); t2.advance(10000); v.end(); assert.equal(m, 0);
});

test('特性の知らせは1行ずつ beat になる', () => {
  const b = buildTimeline([
    { type: 'trait', unit: 'A0', trait: 'anchor' },
    { type: 'trait', unit: 'B0', trait: 'poisonImmune' },
    { type: 'trait', unit: 'B0', trait: 'counterChance' },
  ], s, 'A');
  assert.equal(b.length, 3);
});

test('決着: 勝利の声は最後に行動したキャラ(勝った側で生きていれば)', () => {
  const b = buildTimeline([act('A2'), dmg('B0'), { type: 'faint', unit: 'B0' }, { type: 'end', winner: 'A' }], s, 'A');
  assert.deepEqual(b.at(-1).voice, { friend: 'p3', cue: 'victory' });
  // 最後の行動が負けた側なら(継続ダメージで決着など)、勝った側で生き残っている先頭
  const c = buildTimeline([act('B0'), dmg('A0'), { type: 'end', winner: 'A' }], s, 'A');
  assert.deepEqual(c.at(-1).voice, { friend: 'p1', cue: 'victory' });
});

const spAct = actor => ({ type: 'action', actor, skillIndex: 3, name: '必殺', mp: 0 });

test('head: 行動の始まり(連携・特性の知らせが前にあればそこ)・ターン終わりの継続ダメージ・決着に付く', () => {
  const b = buildTimeline([
    act('A0'), dmg('B0'),
    { type: 'trait', unit: 'A1', trait: 'anchor' }, act('A1'), dmg('B0'),
    { type: 'trait', unit: 'A1', trait: 'holyLight' }, dmg('B0'),
    { type: 'combo', side: 'A', count: 2 }, spAct('A2'), dmg('B0'),
    { type: 'dot', unit: 'B0', kind: 'poison', amount: 5, hp: 10, dots: [] },
    { type: 'dot', unit: 'B1', kind: 'poison', amount: 5, hp: 10, dots: [] },
    { type: 'end', winner: 'A' },
  ], s, 'A');
  assert.deepEqual(b.map(x => !!x.head), [true, false, true, false, false, false, false, true, false, true, false, true]);
});
