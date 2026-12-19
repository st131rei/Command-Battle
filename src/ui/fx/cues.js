// 演出の台本(2026-12-19): 「いつ(論理時間 ms)・何を」の並び。作る所は純粋関数(テスト用)、流す所は scope の時計で
// 設計: docs/fx/2026-12-18-fx-design.md 4.8(1行動を重ねて短くする)

// 1回の攻撃: 踏み込み → 斬撃 → 着弾(揺れ・火花・数字・HP)。impact: 着弾の時刻、end: 次の行動へ進める時刻
export function attackCues(lunge, slash, hit) {
  const impact = Math.round(slash.delay + slash.ms * 0.9);
  return [
    { at: 0, do: 'lunge', ms: lunge.ms },
    { at: slash.delay, do: 'slash', ms: slash.ms },
    { at: impact, do: 'impact', ms: hit.ms },
    { at: impact + hit.ms + 150, do: 'end' },
  ];
}
// 多段攻撃: 2発目以降は gap ごとに着弾だけ
export function multiCues(lunge, slash, hit, multi, hits, gap = 160) {
  const base = attackCues(lunge, slash, hit).filter(c => c.do !== 'end');
  const first = base.find(c => c.do === 'impact').at;
  const more = Array.from({ length: Math.max(0, hits - 1) }, (_, i) => ({ at: first + gap * (i + 1), do: 'impact', ms: multi.ms, n: i + 1 }));
  const last = more.length ? more[more.length - 1].at + multi.ms : first + hit.ms;
  return [...base, ...more, { at: last + 150, do: 'end' }];
}
// 必殺: カットインの後に攻撃(全体なら全員に同時に着弾)
export function specialCues(cutin, lunge, slash, hit) {
  const after = Math.round(cutin.ms * 0.85);
  return [{ at: 0, do: 'cutin', ms: cutin.ms }, ...attackCues(lunge, slash, hit).map(c => ({ ...c, at: c.at + after }))];
}
// かばう: かばう札が先に滑り込み、着弾はかばった札に
export function coverCues(cover, lunge, slash, hit) {
  return [{ at: 0, do: 'cover', ms: cover.ms }, ...attackCues(lunge, slash, hit).map(c => ({ ...c, at: c.at + Math.round(cover.dash.ms * 0.6) }))];
}
export const endOf = cues => (cues.find(c => c.do === 'end')?.at ?? Math.max(0, ...cues.map(c => c.at + (c.ms || 0))));

// 台本を流す: 時刻が来たら handlers[do](cue) を呼ぶ。返り値は終わりの時刻(ms)
export function runCues(scope, cues, handlers) {
  for (const c of cues) scope.after(c.at, () => handlers[c.do]?.(c));
  return endOf(cues);
}
