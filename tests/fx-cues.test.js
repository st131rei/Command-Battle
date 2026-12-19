import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attackCues, multiCues, specialCues, coverCues, endOf, runCues } from '../src/ui/fx/cues.js';
import { resolvePreset } from '../src/ui/fx/presets.js';
import { createClock, createScope } from '../src/ui/fx/core.js';
import { BEAT_MS } from '../src/ui/timeline.js';

const P = n => resolvePreset(n);

test('台本: 通常攻撃は 踏み込み → 斬撃 → 着弾 → 終わり の順で、今の1行動(踏み込み+被弾)より短い', () => {
  const c = attackCues(P('lunge'), P('slash'), P('hit'));
  assert.deepEqual(c.map(x => x.do), ['lunge', 'slash', 'impact', 'end']);
  for (let i = 1; i < c.length; i++) assert.ok(c[i].at >= c[i - 1].at);
  assert.ok(endOf(c) < BEAT_MS.lunge + BEAT_MS.hit, `${endOf(c)}ms`);
  assert.ok(endOf(c) <= 1050);
});

test('台本: 多段攻撃は着弾が回数分あり、すべて終わりより前', () => {
  const c = multiCues(P('lunge'), P('slash'), P('hit'), P('multi'), 3);
  const hits = c.filter(x => x.do === 'impact');
  assert.equal(hits.length, 3);
  assert.ok(hits.every(h => h.at < endOf(c)));
});

test('台本: 必殺はカットインの後に着弾、かばうは滑り込みの後に着弾', () => {
  const s = specialCues(P('cutin'), P('lunge'), P('slash'), P('hit'));
  assert.equal(s[0].do, 'cutin');
  assert.ok(s.find(x => x.do === 'impact').at > s[0].at);
  const v = coverCues(P('cover'), P('lunge'), P('slash'), P('hit'));
  assert.equal(v[0].do, 'cover');
  assert.ok(v.find(x => x.do === 'impact').at > 0);
});

test('台本: 時計で流し、scope を片付けたら残りは呼ばない', () => {
  let now = 0; const timers = new Map(); let seq = 0;
  const clock = createClock({ now: () => now, setT: (f, ms) => { const id = ++seq; timers.set(id, { f, at: now + ms }); return id; }, clearT: id => timers.delete(id) });
  const step = ms => { const end = now + ms; for (;;) { const d = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!d) break; now = d[1].at; timers.delete(d[0]); d[1].f(); } now = end; };
  const scope = createScope(clock);
  const got = [];
  const cues = attackCues(P('lunge'), P('slash'), P('hit'));
  runCues(scope, cues, { lunge: () => got.push('lunge'), slash: () => got.push('slash'), impact: () => { got.push('impact'); scope.cancel(); }, end: () => got.push('end') });
  step(5000);
  assert.deepEqual(got, ['lunge', 'slash', 'impact']);
});
