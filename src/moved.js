// 引っ越し(2026-12-21 ユーザーの指示): 前の URL(GitHub Pages)では遊べないようにして、新しい URL へ案内する。
// main.js の最初に読み込む。前の URL なら案内だけを出して止める(あとのモジュールは動かない)
export const NEW_URL = 'https://command-battle.zhongtianrei.workers.dev/';
export const isOldSite = host => String(host ?? '').toLowerCase().endsWith('github.io');

if (typeof location !== 'undefined' && isOldSite(location.hostname)) {
  const box = document.createElement('div');
  box.id = 'moved';
  box.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;background:#0d1330;color:#fff;font:16px/1.7 system-ui,sans-serif;text-align:center;overflow:auto';
  box.innerHTML = `<div style="max-width:520px">
    <h1 style="font-size:22px;margin:0 0 12px">ゲームの URL が変わりました</h1>
    <p style="margin:0 0 16px">このページでは遊べなくなりました。新しい URL で開いてください。</p>
    <p style="margin:0 0 16px"><a href="${NEW_URL}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#ffd34d;color:#1a1a1a;font-weight:bold;text-decoration:none">新しい URL を開く</a></p>
    <p style="margin:0 0 4px;word-break:break-all;opacity:.85">${NEW_URL}</p>
    <ol style="text-align:left;margin:16px auto 0;max-width:420px;padding-left:1.4em">
      <li>上のボタンで新しい URL を Safari で開く</li>
      <li>共有ボタンから「ホーム画面に追加」</li>
      <li>新しいアイコンから開いて、前と同じ方法でログイン</li>
    </ol>
    <p style="margin:16px 0 0;opacity:.85">セーブはそのまま引きつがれます。前のアイコンは消してかまいません。</p>
  </div>`;
  const show = () => document.body.replaceChildren(box);
  if (document.body) show(); else addEventListener('DOMContentLoaded', show);
  throw new Error('moved');   // ここで止めて、ゲームを読み込まない
}
