import test from 'node:test';
import assert from 'node:assert/strict';
import { revealPlan, OMEN_RATE, GOLD_RATE } from '../src/game/gacha-reveal.js';

const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length]; };
const candy = { kind: 'candy', count: 3 };
const sr = { kind: 'new', charId: 'ogata-sr' };
const ssr = { kind: 'stone', charId: 'ogata-ssr' };

test('札ごとの段: 飴・SR・SSR', () => {
  const p = revealPlan([candy, sr, ssr], seq(0.99));
  assert.deepEqual(p.cards.map(c => c.tier), ['candy', 'SR', 'SSR']);
});

test('SSR が無いときは、乱数が小さくても確定演出は出ない', () => {
  const p = revealPlan([candy, sr, candy], seq(0));
  assert.equal(p.roar, false);
  assert.ok(p.cards.every(c => !c.gold));
});

test('SSR があり乱数が確率より小さいと、咆哮と金の裏面が出る。金は SSR の札だけ', () => {
  const p = revealPlan([candy, ssr, sr], seq(0));
  assert.equal(p.roar, true);
  assert.deepEqual(p.cards.map(c => c.gold), [false, true, false]);
});

test('乱数が確率以上なら確定演出は出ない', () => {
  const p = revealPlan([ssr], seq(OMEN_RATE, GOLD_RATE));
  assert.equal(p.roar, false);
  assert.equal(p.cards[0].gold, false);
});

test('咆哮と金の裏面は別々に決まる(1つ目の乱数が咆哮、2つ目が金)', () => {
  const p = revealPlan([ssr], seq(0, 0.99));
  assert.equal(p.roar, true);
  assert.equal(p.cards[0].gold, false);
  const q = revealPlan([ssr], seq(0.99, 0));
  assert.equal(q.roar, false);
  assert.equal(q.cards[0].gold, true);
});

test('確定演出の確率は 咆哮 30%・金の裏面 50%', () => {
  assert.equal(OMEN_RATE, 0.3);
  assert.equal(GOLD_RATE, 0.5);
});

test('金の裏面は 50% 未満で出る(咆哮の確率とは別)', () => {
  assert.equal(revealPlan([ssr], seq(0.99, 0.45)).cards[0].gold, true);
  assert.equal(revealPlan([ssr], seq(0.99, 0.5)).cards[0].gold, false);
});
