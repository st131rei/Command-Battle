import { CHARACTERS } from '../data/characters.js';
import { describeSkill, TARGET_LABEL, traitInfo } from './describe.js';

// 仕様のタブ(2026-12-25 ユーザー指示で並べ直し): 仕組み → 逆鱗モード(説明と技) → 特性 → 細かい決まり。
// ふだんの技はステータスのタブで見られるので出さない。逆鱗の技は逆鱗になるまで見られないので出す
export function specLines(charId) {
  const c = CHARACTERS[charId];
  const rows = skills => skills.map((sk, i) => {
    if (!sk) return null;
    const cost = i === 3 ? '必殺ゲージ ' + c.gaugeMax : 'MP ' + sk.mp;
    const p = [[TARGET_LABEL[sk.target], sk.power && '威力 ' + sk.power, cost].filter(Boolean).join(' ・ ')];
    const { also, ...main } = sk;
    p.push(describeSkill(main).replace(/(\d)倍/g, '$1 倍'));
    if (sk.first && sk.kind !== 'guard') p.push('誰よりも先に動く');
    for (const a of also ?? []) p.push('追加効果　' + describeSkill(a));
    if (sk.combo) {
      p.push('連携ボーナス　' + sk.combo.text);
      for (const a of sk.combo.also ?? []) if (a.kind !== 'lottery') p.push(describeSkill(a));
    }
    return { h: (i === 3 ? '必殺 ' : '') + sk.name, p };
  });
  const spec = (c.spec ?? []).map(({ at, ...r }) => ({ at, r }));
  const pick = at => spec.filter(x => x.at === at).map(x => x.r);
  const traits = [c.trait, c.rageTrait, c.trait2].map(traitInfo).filter(Boolean).map(t => ({ h: '特性 ' + t.name, p: [t.text] }));
  return [
    ...pick('concept'),
    ...(c.fetchSkill ? rows([null, c.fetchSkill]).slice(1) : []),
    ...(c.rageSkills ? [...pick('rage'), ...rows(c.rageSkills)] : []),
    ...traits,
    ...pick(undefined),
  ];
}
