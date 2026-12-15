import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// 更新のあと、古いモジュールが残って「その名前は無い」で真っ白にならないように、
// index.html の importmap で src のすべてのモジュールに main.js と同じ版の印(?v=)を付ける
const html = readFileSync('index.html', 'utf8');
const files = (dir) => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : p.endsWith('.js') ? [p.replace(/\\/g, '/')] : []; });

test('importmap: src のモジュール全部に、main.js と同じ版の印が付いている', () => {
  const v = html.match(/src="src\/main\.js\?v=(\w+)"/)[1];
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(m, 'importmap が無い');
  const map = JSON.parse(m[1]).imports;
  for (const f of files('src')) assert.equal(map['./' + f], `./${f}?v=${v}`, f);
  assert.equal(Object.keys(map).length, files('src').length, '無いファイルが入っている');
});
test('importmap は main.js より前にある', () => {
  assert.ok(html.indexOf('type="importmap"') < html.indexOf('src="src/main.js'));
});
