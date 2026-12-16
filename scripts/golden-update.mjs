// 特性テスト(ゴールデンテスト)の期待値を作り直す。2026-12-16
// 使い方: node scripts/golden-update.mjs [名前...](省略で全部)
// 挙動を変えると決めたときだけ使う。リファクタリング中に使って差を消してはいけない
import { writeFileSync, mkdirSync } from 'node:fs';
import { ALL } from '../tests/golden/compute.js';

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ALL);
mkdirSync('tests/golden', { recursive: true });
for (const name of names) {
  if (!ALL[name]) throw new Error(`知らない名前: ${name}`);
  writeFileSync(`tests/golden/${name}.json`, JSON.stringify(ALL[name](), null, 1) + '\n');
  console.log('wrote', name);
}
