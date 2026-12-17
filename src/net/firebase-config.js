// Firebase の設定: 本番(PROD)と開発用(DEV)。開いている URL で選ぶ(2026-12-17)。DOM・SDK に触れない
// 設定の値はブラウザに公開する前提のもの。データはサーバーのルール(firestore.rules)で守る
export const PROD = Object.freeze({
  apiKey: 'AIzaSyCm-sTahGKLh0ITEmNRkd1sd5DVDNUgkWA',
  authDomain: 'ursula-fight.firebaseapp.com',
  projectId: 'ursula-fight',
  storageBucket: 'ursula-fight.firebasestorage.app',
  messagingSenderId: '798688555167',
  appId: '1:798688555167:web:e787f2d754b27ec3c832aa',
});
// 開発用プロジェクト。ここに入れる: Firebase コンソールの「プロジェクトの設定 → マイアプリ」の値(まだもらっていないので仮の値)
export const DEV = Object.freeze({
  apiKey: 'DEV-API-KEY',
  authDomain: 'command-battle-dev.firebaseapp.com',
  projectId: 'command-battle-dev',
  storageBucket: 'command-battle-dev.firebasestorage.app',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:0000000000000000',
});

// dev. で始まるホスト(Cloudflare Pages の dev ブランチ)・localhost・127.0.0.1 は DEV、それ以外はすべて PROD
export function pickConfig(hostname) {
  const h = String(hostname ?? '').toLowerCase();
  return h.startsWith('dev.') || h === 'localhost' || h === '127.0.0.1' ? DEV : PROD;
}
