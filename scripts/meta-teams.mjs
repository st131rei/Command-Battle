// 強い組み合わせ(環境のパーティ)を測って src/data/meta-teams.js に書き出す: node scripts/meta-teams.mjs [1組あたりの試合数]
// 同じ友人を含まない3人の組み合わせすべてを、全員 Lv1・振りなしで、賢く動かしてランダムな相手と戦わせる。勝率の高い順に保存
import { writeFileSync } from 'node:fs';
const R = new URL('../src/', import.meta.url).href;
const { CHARACTERS } = await import(R + 'data/characters.js');
const { createBattle } = await import(R + 'battle/state.js');
const { resolveTurn } = await import(R + 'battle/turn.js');
const { makeRng } = await import(R + 'battle/rng.js');
const { cpuCommands } = await import(R + 'battle/ai.js');

const G = +process.argv[2] || 150;
const ids = Object.keys(CHARACTERS).filter(k => !CHARACTERS[k].hidden);
const rng = makeRng(31);
const teams = [];
for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) for (let c = b + 1; c < ids.length; c++) {
  const t = [ids[a], ids[b], ids[c]];
  if (new Set(t.map(id => CHARACTERS[id].friend)).size === 3) teams.push(t);
}
const f = id => ({ charId: id, stats: { ...CHARACTERS[id].base } });
const out = [];
for (const [n, t] of teams.entries()) {
  let w = 0;
  for (let g = 0; g < G; g++) {
    const foe = teams[Math.floor(rng() * teams.length)];
    let s = createBattle(t.map(f), foe.map(f)), turn = 0;
    while (!s.winner && turn < 60) { s = resolveTurn(s, { ...cpuCommands(s, 'A', rng, { smart: 1 }), ...cpuCommands(s, 'B', rng, { smart: 1 }) }, rng).state; turn++; }
    w += s.winner === 'A' ? 1 : s.winner === 'B' ? 0 : 0.5;
  }
  out.push({ team: t, win: Math.round(1000 * w / G) / 1000 });
  if (n % 100 === 0) console.error(`${n}/${teams.length}`);
}
// 強さは「戦闘力から見込まれるより勝っている分」(edge)で並べる。CPU は戦闘力を合わせて組むので、
// 同じ戦闘力なら強い組み合わせ(相性・友情技・役割のかみ合い)を選びたい。
// logit(勝率) を チームのキャラの強さの合計(CHAR_RATING)で直線に当てはめ、その残りを edge とする
const { CHAR_RATING } = await import(R + 'data/power.js');
const logit = p => Math.log(Math.min(0.995, Math.max(0.005, p)) / (1 - Math.min(0.995, Math.max(0.005, p))));
const xs = out.map(o => o.team.reduce((a, id) => a + CHAR_RATING[id], 0)), ys = out.map(o => logit(o.win));
const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
const k = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0);
out.forEach((o, i) => { o.edge = Math.round((ys[i] - my - k * (xs[i] - mx)) / (Math.log(10) / 400)); });
out.sort((x, y) => y.edge - x.edge);
writeFileSync(new URL('../src/data/meta-teams.js', import.meta.url), `// 強い組み合わせの順位(scripts/meta-teams.mjs が自動対戦で測って書き出す。手で直さない)
// 測った日: ${new Date().toISOString().slice(0, 10)} / 1組 ${G} 試合(全員 Lv1・振りなし、両方とも賢く動かす)。win はランダムな組み合わせへの勝率。\n// edge は戦闘力から見込まれるより強い分(レーティングの点)。edge の大きい順
export const META_TEAMS = [
${out.map(o => `  { team: ${JSON.stringify(o.team)}, win: ${o.win}, edge: ${o.edge} },`).join('\n')}
];
`);
console.error('written', out.length, 'top', JSON.stringify(out.slice(0, 5)));
