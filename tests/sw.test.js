import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const version = read('index.html').match(/src="src\/main\.js\?v=(\w+)"/)[1];
const urls = JSON.parse(read('precache.json'));

function files(dir) {
  return readdirSync(new URL('../' + dir, import.meta.url), { withFileTypes: true }).flatMap(entry => {
    const path = dir + '/' + entry.name;
    return entry.isDirectory() ? files(path) : [path];
  });
}

test('sw.js と index.html の版が同じ', () => {
  assert.equal(read('sw.js').match(/const VERSION = '([^']+)';/)[1], version);
});

test('先に置く一覧に今の版の全 JS と絵が入り、声と音は入らない', () => {
  const expected = ['./', 'index.html', 'manifest.webmanifest', ...[...files('css'), 'ui.css'].filter(path => path.endsWith('.css')).map(path => `${path}?v=${version}`)];
  for (const path of files('src')) {
    if (path.endsWith('.js')) expected.push(`./${path}?v=${version}`);
  }
  for (const dir of ['assets/chars', 'assets/ui', 'assets/icons']) {
    expected.push(...files(dir).filter(path => !path.endsWith('/credits.txt')));
  }
  assert.deepEqual(urls, expected.sort());
});

test('先に置くファイルがすべてある', () => {
  for (const url of urls) {
    if (url === './') continue;
    const path = url.split('?')[0];
    assert.ok(statSync(new URL('../' + path, import.meta.url)).isFile(), path);
  }
});
