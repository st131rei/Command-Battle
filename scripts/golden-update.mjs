// 特性テスト(ゴールデンテスト)の期待値を作り直す。2026-12-16
// 使い方: node scripts/golden-update.mjs [名前...](省略で全部)
// 挙動を変えると決めたときだけ使う。リファクタリング中に使って差を消してはいけない
// battles: 戦闘の結果(logic)が変わるときは --logic を付けたときだけ書く(演出の変更に紛れて戦闘が変わらないように。2026-12-19)
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { ALL } from '../tests/golden/compute.js';

const args = process.argv.slice(2);
const allowLogic = args.includes('--logic');
const named = args.filter(a => !a.startsWith('--'));
const names = named.length ? named : Object.keys(ALL);
mkdirSync('tests/golden', { recursive: true });
for (const name of names) {
  if (!ALL[name]) throw new Error(`知らない名前: ${name}`);
  const data = ALL[name]();
  const file = `tests/golden/${name}.json`;
  if (name === 'battles' && !allowLogic && existsSync(file)) {
    const old = JSON.parse(readFileSync(file, 'utf8'));
    const changed = data.filter((b, i) => { const o = old[i] || {}; return b.logic !== o.logic || b.start !== o.start || b.turns !== o.turns || b.winner !== o.winner; });
    if (changed.length) { console.error(`戦闘の結果が ${changed.length} 試合で変わっています(seed ${changed.slice(0, 5).map(b => b.seed).join(', ')}…)。変えると決めたときだけ --logic を付けてください`); process.exit(1); }
  }
  writeFileSync(file, JSON.stringify(data, null, 1) + '\n');
  console.log('wrote', name);
}
