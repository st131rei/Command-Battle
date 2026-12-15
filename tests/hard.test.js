import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HARD_RULES, hardRule } from '../src/game/hard.js';
import { newSave, newOwned } from '../src/game/save.js';

const saveWith = ids => ({ ...newSave(), roster: Object.fromEntries(ids.map(id => [id, newOwned()])) });
const check = (rule, ids) => hardRule(rule).check(saveWith(ids), ids);

test('裏モードの縛り: 5種類。合っていれば空、合っていなければ理由', () => {
  assert.equal(HARD_RULES.length, 5);
  assert.equal(check('sr-only', ['nakata-sr', 'ogata-sr', 'sugai-sr']), '');
  assert.notEqual(check('sr-only', ['nakata-ssr', 'ogata-sr', 'sugai-sr']), '');
  assert.equal(check('one-ssr', ['nakata-ssr', 'ogata-sr', 'sugai-sr']), '');
  assert.notEqual(check('one-ssr', ['nakata-ssr', 'ogata-ssr', 'sugai-sr']), '');
  assert.match(check('no-heal', ['kazuma-sr', 'ogata-sr', 'sugai-sr']), /かずま/);
  assert.equal(check('no-heal', ['usukura-sr', 'sugai-sr', 'naoto-sr']), '');
  assert.match(check('no-guard', ['naoto-sr', 'sugai-sr', 'ogata-sr']), /おがた/);   // おがたはかばうを持つ
  assert.equal(check('no-guard', ['naoto-sr', 'sugai-sr', 'kinpara-sr']), '');
  assert.equal(check('low-power', ['sugai-sr', 'kinpara-sr', 'yamaguchi-sr']), '');
  assert.notEqual(check('low-power', ['kazuma-ssr', 'naoto-ssr', 'usukura-ssr']), '');
  assert.equal(hardRule('???').id, 'sr-only');
});

test('裏モード: 前の版で選んでいた縛り「友情技なし」(no-pair)は、置き換えた「かばうなし」になる', () => {
  assert.equal(hardRule('no-pair').id, 'no-guard');
  assert.equal(hardRule('unknown').id, HARD_RULES[0].id);
});
