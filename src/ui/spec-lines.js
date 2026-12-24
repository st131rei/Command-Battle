import { CHARACTERS } from '../data/characters.js';
import { describeSkill, TARGET_LABEL } from './describe.js';

export function specLines(charId) {
  const c = CHARACTERS[charId];
  const rows = skills => skills.map((sk, i) => {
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
    return { h: sk.name, p };
  });
  const normal = rows(c.skills);
  if (c.rageSkills) normal.push({ h: '逆鱗モードの技', p: ['アレンが戦闘不能になると次の4つに切り替わる。'] }, ...rows(c.rageSkills));
  return normal.concat(c.spec ?? []);
}
