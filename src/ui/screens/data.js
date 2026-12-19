import { exportSave, importSave, ownedIds } from '../../game/save.js';
import { openModal } from '../modal.js';
import { $, amounts } from '../dom.js';

export function bindData({ nav, getSave, canEdit, setSave }) {
  $('btn-data').addEventListener('click', () => nav.go('data'));
  $('data-export').addEventListener('click', async () => {
    const box = $('data-text');
    box.value = exportSave(getSave());
    box.select();
    try { await navigator.clipboard.writeText(box.value); $('data-status').textContent = 'コピーしました'; }
    catch { $('data-status').textContent = '表示された文字をすべてコピーして保存してください'; }
  });
  const summary = s => `星片 ${s.stones}・手持ち ${ownedIds(s).length} 体・飴 ${s.candy} 個`;
  // 置き換えは取り返しがつかないので、今と読み込む後の中身を並べたポップアップで確かめる(2026-12-16 レビュー)
  // 名前は今のまま(名前とパスワードのログイン名と食い違わないように。2026-12-18 レビュー)
  $('data-import').addEventListener('click', () => {
    if (!canEdit()) return;
    const r = importSave($('data-text').value);
    if (!r.ok) { $('data-status').textContent = '読み込めませんでした: ' + r.error; return; }
    const p = document.createElement('p');
    p.replaceChildren(...amounts(`今のデータ(${summary(getSave())})を、読み込むデータ(${summary(r.save)})に置き換えます。今のデータは消えます。`));
    openModal({ title: 'データを置き換える', body: p, actions: [
      { label: '置き換える', primary: true, onClick: () => {
        if (!setSave({ ...r.save, profile: { ...r.save.profile, name: getSave().profile.name || r.save.profile.name } }, true).ok) return;
        $('data-status').replaceChildren(...amounts(`読み込みました(${summary(r.save)})`));
      } },
      { label: 'キャンセル' },
    ] });
  });
}

export default {
  id: 'data', title: '', tabbar: false, root: false,
  open(params, ctx) {
    $('data-text').value = '';
    $('data-status').textContent = '';
    return { refresh() {} };
  },
};
