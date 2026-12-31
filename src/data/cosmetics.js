// ショップの見た目の品目(2026-12-16)。勝敗に影響しない。設計: docs/superpowers/specs/2026-12-16-event-shop-design.md §8
// kind: title(称号)・bg(ホームの背景)・mat(バトルのプレイマット)・voice(追加ボイス)・costume(コスチューム)
// price は飴。ready: false は素材が来るまで売り場に出さない。source: 'event' は交換所でだけ手に入る
export const COSMETIC_KINDS = ['title', 'bg', 'mat', 'voice', 'costume'];
export const COSMETIC_KIND_NAMES = { title: '称号', bg: '背景', mat: 'プレイマット', voice: 'ボイス', costume: 'コスチューム' };

const title = (text, price) => ({ kind: 'title', name: text, text, price });
const look = (kind, name, price, css) => ({ kind, name, price, css });

// 値段(2026-12-16 見直し): 称号は 200〜600、背景は 500〜、プレイマットは 1000〜
const costume = (charId, name, price) => ({ kind: 'costume', name, price, charId });   // 絵は 2026-12-17 にそろった(Codex で作成)
export const COSMETICS = {
  // ---- 称号(文字だけ) ----
  't-rookie': title('駆け出し', 200),
  't-veteran': title('歴戦の勇者', 400),
  't-candy': title('飴の亡者', 320),
  't-gacha': title('ガチャ沼の住人', 400),
  't-coffee': title('コーヒー中毒', 400),
  't-bigeater': title('大食いチャンピオン', 400),
  't-scholar': title('天才の予習', 400),
  't-train': title('電車オタク', 400),
  't-gunman': title('早撃ちの名手', 400),
  't-pickles': title('ピクルス職人', 400),
  't-hattrick': title('ハットトリッカー', 400),
  't-doctor': title('名医', 400),
  't-grape': title('ブドウジュース党', 400),
  't-combo': title('連携の鬼', 600),
  't-sudden': title('サドンデスの覇者', 600),
  // ---- イベントの交換所・ミッションでだけ手に入る(source: 'event') ----
  't-w1-breaker': { ...title('鉄壁を破りし者', 500), source: 'event' },
  't-w1-entry': { ...title('ウィンターカップ参戦', 100), source: 'event' },
  't-dog1-tamer': { ...title('巨大わんこの飼い主', 500), source: 'event' },
  // ---- ホームの背景 ----
  'bg-night': look('bg', '星降る夜空', 500,
    'radial-gradient(1px 1px at 20% 30%, #fff, transparent), radial-gradient(1px 1px at 70% 20%, #fff, transparent), radial-gradient(1.5px 1.5px at 85% 55%, #cfe6ff, transparent), radial-gradient(1px 1px at 40% 75%, #fff, transparent), radial-gradient(120% 80% at 50% 120%, #1d3b7a, transparent 60%), linear-gradient(180deg, #030614, #0b1638 70%, #173064)'),
  'bg-sunset': look('bg', '夕焼けの帰り道', 500,
    'radial-gradient(40% 50% at 75% 78%, rgba(255,210,120,.9), transparent 70%), linear-gradient(180deg, #2a1550 0%, #8b2f6b 40%, #ff7a45 75%, #ffc36b 100%)'),
  'bg-snow': look('bg', '雪の原っぱ', 600,
    'radial-gradient(2px 2px at 15% 20%, #fff, transparent), radial-gradient(2px 2px at 55% 35%, #fff, transparent), radial-gradient(1.5px 1.5px at 80% 15%, #fff, transparent), radial-gradient(2px 2px at 35% 60%, #fff, transparent), linear-gradient(180deg, #5a7bb0 0%, #a9c3e6 55%, #eef4ff 56%, #d6e4f7 100%)'),
  'bg-stadium': look('bg', 'ナイターのスタジアム', 800,
    'radial-gradient(30% 25% at 15% 5%, rgba(255,255,230,.8), transparent 70%), radial-gradient(30% 25% at 85% 5%, rgba(255,255,230,.8), transparent 70%), repeating-linear-gradient(90deg, #1f6b33 0 60px, #237a3a 60px 120px), linear-gradient(180deg, #0a0f24, #0a0f24)'),
  'bg-w1': { ...look('bg', '雪のピッチ', 400,
    'radial-gradient(2px 2px at 12% 18%, #fff, transparent), radial-gradient(2px 2px at 48% 10%, #fff, transparent), radial-gradient(1.5px 1.5px at 78% 26%, #fff, transparent), radial-gradient(2px 2px at 30% 40%, #fff, transparent), linear-gradient(180deg, #24324f 0%, #53698f 45%, #e8eef8 46%, #b9d7bf 100%)'), source: 'event' },
  'bg-dog1': { ...look('bg', 'わんこの夕焼け公園', 400,
    'radial-gradient(35% 45% at 78% 72%, rgba(255,200,120,.85), transparent 70%), radial-gradient(6px 4px at 20% 88%, #f3e6cf, transparent), radial-gradient(6px 4px at 34% 92%, #f3e6cf, transparent), linear-gradient(180deg, #3a2457 0%, #a04a5c 45%, #f09a5a 68%, #5f8a3e 69%, #476d2e 100%)'), source: 'event' },
  // ---- バトルのプレイマット ----
  'mat-pitch': look('mat', '芝のピッチ', 1000,
    'radial-gradient(circle at 50% 50%, transparent 0 13%, rgba(255,255,255,.35) 13% 13.6%, transparent 13.6%), linear-gradient(90deg, transparent 49.7%, rgba(255,255,255,.35) 49.7% 50.3%, transparent 50.3%), repeating-linear-gradient(90deg, #1d6a30 0 8%, #22793a 8% 16%)'),
  'mat-dojo': look('mat', '道場', 1000,
    'linear-gradient(180deg, rgba(0,0,0,.35), transparent 30%, transparent 70%, rgba(0,0,0,.45)), repeating-linear-gradient(90deg, #b8955a 0 12.5%, #a98549 12.5% 12.8%, #c2a065 12.8% 25%)'),
  'mat-city': look('mat', '夜の街', 1200,
    'linear-gradient(0deg, #05060d 0 18%, transparent 18%), repeating-linear-gradient(90deg, #11152b 0 7%, #1a2040 7% 11%, #0d1124 11% 16%), radial-gradient(80% 60% at 50% 0%, #4b2a7a, #0a0c1c 70%)'),
  'mat-space': look('mat', '宇宙', 1500,
    'radial-gradient(1px 1px at 10% 20%, #fff, transparent), radial-gradient(1px 1px at 30% 80%, #fff, transparent), radial-gradient(1.5px 1.5px at 60% 40%, #fff, transparent), radial-gradient(1px 1px at 90% 70%, #fff, transparent), radial-gradient(35% 45% at 80% 30%, rgba(180,90,255,.35), transparent 70%), radial-gradient(40% 50% at 20% 70%, rgba(60,160,255,.3), transparent 70%), #04040e'),
  'mat-w1': { ...look('mat', '冬の決勝スタジアム', 400,
    'radial-gradient(1.5px 1.5px at 20% 20%, #fff, transparent), radial-gradient(1.5px 1.5px at 70% 35%, #fff, transparent), radial-gradient(circle at 50% 55%, transparent 0 12%, rgba(255,255,255,.4) 12% 12.6%, transparent 12.6%), linear-gradient(90deg, transparent 49.7%, rgba(255,255,255,.4) 49.7% 50.3%, transparent 50.3%), repeating-linear-gradient(90deg, #2e6b44 0 8%, #357a4d 8% 16%)'), source: 'event' },
  'mat-dog1': { ...look('mat', 'ほねの散歩道', 400,
    'radial-gradient(8px 4px at 15% 25%, #f1e4c8, transparent), radial-gradient(8px 4px at 62% 70%, #f1e4c8, transparent), radial-gradient(8px 4px at 85% 30%, #f1e4c8, transparent), linear-gradient(180deg, transparent 40%, rgba(150,110,70,.55) 40% 60%, transparent 60%), repeating-linear-gradient(90deg, #3f7a36 0 8%, #468640 8% 16%)'), source: 'event' },
  // ---- ボイス(友人ごとの追加セリフ。声は assets/voice/<friend>/home6〜10.mp3) ----
  'v-nakata': { kind: 'voice', name: 'なかたの追加ボイス', friend: 'nakata', price: 800 },
  'v-ogata': { kind: 'voice', name: 'おがたの追加ボイス', friend: 'ogata', price: 800 },
  'v-yamaguchi': { kind: 'voice', name: 'やまぐちの追加ボイス', friend: 'yamaguchi', price: 800 },
  'v-usukura': { kind: 'voice', name: 'うすくらの追加ボイス', friend: 'usukura', price: 800 },
  'v-kinpara': { kind: 'voice', name: 'きんぱらの追加ボイス', friend: 'kinpara', price: 800 },
  'v-naoto': { kind: 'voice', name: 'なおとの追加ボイス', friend: 'naoto', price: 800 },
  'v-sugai': { kind: 'voice', name: 'すがいの追加ボイス', friend: 'sugai', price: 800 },
  'v-kazuma': { kind: 'voice', name: 'かずまの追加ボイス', friend: 'kazuma', price: 800 },
  'v-matsumura': { kind: 'voice', name: 'まつむらの追加ボイス', friend: 'matsumura', price: 800 },
  // ---- コスチューム(2026-12-16): 決まった1枚のカードの別の絵(恒常すがい SSR 用は恒常すがい SSR だけ)。飴 2000〜
  // バトルの札にも出て、オンラインでは相手にも見える。絵が来たら ready を外す。まずは SSR 数枚(テーマは仮)
  'c-sugai-ssr-suit': costume('sugai-ssr', '勝負スーツ', 2000),
  'c-ogata-ssr-jockey': costume('ogata-ssr', '騎手の勝負服', 2000),
  'c-nakata-ssr-barista': costume('nakata-ssr', 'バリスタ', 2000),
  // レイド dog1 の交換所でだけ(2026-12-31)。逆鱗の絵も持つ(rage: 'assets/chars/<id>-rage.jpg'。逆鱗ではアレンはいない)
  'c-matsumura-ssr-dog-kigurumi': { ...costume('matsumura-ssr-dog', 'わんこの着ぐるみ', 2000), source: 'event', rage: true },
  'c-matsumura-ssr-dog-showdog': { ...costume('matsumura-ssr-dog', 'ドッグショーの正装', 2000), source: 'event', rage: true },
  'c-matsumura-ssr-dog-reverse': { ...costume('matsumura-ssr-dog', '今日はアレンが先生', 2000), source: 'event', rage: true },
};

// コスチュームの絵: 絵の場所は 'assets/chars/<コスチュームの id>.jpg'
for (const [id, c] of Object.entries(COSMETICS)) if (c.kind === 'costume') {
  c.img = `assets/chars/${id}.jpg`;
  c.rage = c.rage ? `assets/chars/${id}-rage.jpg` : '';
}
// そのカード用のコスチュームなら絵の場所、違えば ''(通信で来た id もこれで確かめる)
export const costumeImg = (id, charId, rage = false) => (typeof id === 'string' && Object.hasOwn(COSMETICS, id) && COSMETICS[id].kind === 'costume' && COSMETICS[id].charId === charId ? (rage ? COSMETICS[id].rage : COSMETICS[id].img) : '');
