import { test } from 'node:test';
import assert from 'node:assert/strict';
import { battle } from './helpers.js';
import { CHARACTERS } from '../src/data/characters.js';
import { describeSkill } from '../src/ui/describe.js';
import { specLines } from '../src/ui/spec-lines.js';
import { createPicker, chooseSkill, targetOptions, tapUnit } from '../src/ui/picker.js';
import { formatEvent } from '../src/ui/log.js';
import { buildTimeline } from '../src/ui/timeline.js';

const charId = 'matsumura-ssr-dog';
const state = () => battle([{}], [{}, { charId }]);
test('アレンと逆鱗の技の説明', () => {
  const c = CHARACTERS[charId];
  assert.match(describeSkill(c.skills[1]), /アレンの攻撃.*取ってこい!/);
  assert.match(describeSkill(c.skills[2]), /MP.*7/);
  assert.doesNotMatch(describeSkill(c.skills[2]), /[（(]/);
  assert.doesNotMatch(describeSkill(c.rageSkills[3]), /最大HP/);
});
test('仕様に逆鱗の4技', () => {
  for (const sk of CHARACTERS[charId].rageSkills) assert.ok(specLines(charId).some(r => r.h.replace('必殺 ', '') === sk.name));
});
test('単体攻撃で生存中のアレンを選べる', () => {
  const s = state(), p = chooseSkill(s, createPicker(s, 'A'), 0);
  assert.equal(tapUnit(s, p, 'B1:dog').picks.A0.target, 'B1:dog');
  s.units.at(-1).dog.alive = false;
  assert.ok(!targetOptions(s, p).includes('B1:dog'));
});
test('アレンのログと声', () => {
  const owner = 'B1';
  const events = [{ type: 'action', actor: owner, skillIndex: 2, name: '遠吠え' },
    { type: 'chase', owner }, { type: 'dogFaint', owner }, { type: 'rage', unit: owner },
    { type: 'action', actor: owner, skillIndex: 0, name: '怒りの掌底' }];
  assert.equal(formatEvent(events[1], state(), 'A').text, 'アレンの追撃!');
  assert.match(formatEvent(events[2], state(), 'A').text, /アレンは戦闘不能になった/);
  assert.deepEqual(buildTimeline(events, state(), 'A').map(b => b.voice?.cue),
    ['allen-howl', 'allen-chase', 'allen-faint', 'rage', 'rage-attack1']);
});
test('同時の追撃は「アレンの追撃!」を1コマにして、ダメージを全員同時に見せる', () => {
  const s = battle([{ charId: 'matsumura-ssr-dog' }], [{}, {}]);
  const events = [{ type: 'chase', owner: 'A0', target: 'B0' }, { type: 'chase', owner: 'A0', target: 'B1' },
    { type: 'damage', actor: 'A0', target: 'B0', amount: 10, hp: 90 }, { type: 'damage', actor: 'A0', target: 'B1', amount: 12, hp: 88 }];
  const beats = buildTimeline(events, s, 'A');
  assert.equal(beats.length, 2);
  assert.equal(beats[0].voice?.cue, 'allen-chase');
  assert.deepEqual(beats[1].patch.map(p => p.unit), ['B0', 'B1']);
});
test('同時のマーキングは1コマにまとめる', () => {
  const s = battle([{ charId: 'matsumura-ssr-dog' }], [{}, {}]);
  const events = [{ type: 'mark', unit: 'B0', owner: 'A0', count: 1, turns: 3 }, { type: 'mark', unit: 'B1', owner: 'A0', count: 1, turns: 3 }];
  const beats = buildTimeline(events, s, 'A');
  assert.equal(beats.length, 1);
  assert.deepEqual(beats[0].patch.map(p => [p.unit, p.set.marks.length]), [['B0', 1], ['B1', 1]]);
  assert.match(beats[0].line.text, /マーキング/);
});
test('時間指定便の発送も演出が作れる(アレンの処理に巻き込まない)', () => {
  const s = battle([{ charId: 'ogata-ssr-post' }], [{}]);
  const beats = buildTimeline([{ type: 'parcel', actor: 'A0', target: 'B0', delay: 2, due: 3 }], s, 'A');
  assert.equal(beats.at(-1).parcel.type, 'parcel');
});
test('まての声は「よし、まてだ」(heal)。攻撃の声にしない', () => {
  const events = [{ type: 'action', actor: 'B1', skillIndex: 1, name: 'まて' }];
  assert.equal(buildTimeline(events, state(), 'A')[0].voice?.cue, 'heal');
});
test('逆鱗の声: 技は交互、必殺・勝利は逆鱗用', () => {
  const s = state(); s.units.at(-1).rage = true;
  const owner = s.units.at(-1).id;
  const act = i => ({ type: 'action', actor: owner, skillIndex: i, name: '技' });
  const cues = buildTimeline([act(0), act(1), act(3), { type: 'end', winner: 'B' }], s, 'A').map(b => b.voice?.cue).filter(Boolean);
  assert.deepEqual(cues.slice(0, 3), ['rage-attack1', 'rage-attack2', 'rage-special']);
  assert.ok(cues.includes('rage-victory'));
});
