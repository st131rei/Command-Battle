import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, posix } from 'node:path';

// 画面のモジュールは DOM が無いと読み込めずテストも無いので、import の行き先と名前だけは静的に確かめる(2026-12-16)
const files = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : p.endsWith('.js') ? [p.replace(/\\/g, '/')] : []; });
const SRC = files('src');
const text = f => readFileSync(f, 'utf8');

function exportsOf(f) {
  const s = text(f), names = new Set();
  for (const m of s.matchAll(/export\s+(?:async\s+)?(?:const|let|function\*?|class)\s+([\w$]+)/g)) names.add(m[1]);
  for (const m of s.matchAll(/export\s*\{([^}]*)\}/g)) for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/).pop(); if (n) names.add(n); }
  return names;
}

test('src の import はどれも、あるファイルの、出している名前を指す', () => {
  for (const f of SRC) {
    for (const m of text(f).matchAll(/import\s*\{([^}]*)\}\s*from\s*'(\.[^']+)'/g)) {
      const target = posix.normalize(posix.join(dirname(f), m[2]));
      assert.ok(existsSync(target), `${f}: ${m[2]} が無い`);
      const ex = exportsOf(target);
      for (const part of m[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0];
        if (name) assert.ok(ex.has(name), `${f}: ${target} は ${name} を出していない`);
      }
    }
  }
});

// 層の依存の向き(docs/adr/0001-layer-dependencies.md): data ← battle ← game ← net ← ui ← main.js
const FORBIDDEN = { data: ['battle', 'game', 'net', 'ui'], battle: ['game', 'net', 'ui'], game: ['net', 'ui'], net: ['ui'] };
test('層の依存の向きを守る(下の層は上の層を import しない)', () => {
  for (const f of SRC) {
    const layer = f.split('/')[1];
    for (const m of text(f).matchAll(/from\s*'(\.[^']+)'/g)) {
      const to = posix.normalize(posix.join(dirname(f), m[1])).split('/')[1];
      assert.ok(!(FORBIDDEN[layer] || []).includes(to), `${f} → ${m[1]}(${layer} は ${to} を読まない)`);
    }
  }
});
