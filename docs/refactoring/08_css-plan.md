# 段4 CSS 整理計画

調査04の資料Aの行番号で読む。index.html は style.css → ui.css の順。

- style.css は土台・回転、戦闘（27〜191）、ホーム・設定・部屋、ガチャ、データ・旧強化・編成。340以降は共用の顔絵・詳細と戦闘演出、持ち物・プロフィール等の追記。
- ui.css は寸法・共通部品、80からホーム・arena・practice、メニュー・deep・upgrade・roster（cs系）・stones・news・gacha・teams、594から共通修正、shop・account・event。823以降は操作部品と各画面の再調整。
- 重複204種には条件差も含む。.cs-ic、:root、ガチャの .gs-panel は回転や短辺の条件をまたぐ。通常規則でも一括指定と個別指定、同じ強さの別クラスが間にある場合は順序を維持する。旧強化の未使用分を除き、動的な r-*、c-* は残す。
- [hidden] の強制非表示やボタンの共通最小高と例外に !important が使われる。#app.tabbed #gacha などはタブ付きの共通配置に勝つための指定。後半に競合元と対で見直す。
- 完成順は共通（変数・土台・部品）→ src/ui/screens/<id>.js と同名の画面節 → 寸法別（@media・低い画面）。前半は条件と競合する追記を元の位置に保つ。後半に用途が一致する間隔6/10px、角丸6px、通常/主要ボタン36/44px、上下帯40/34pxを --gap / --gap-l、--radius、--btn-h / --btn-h-primary、--top-h / --nav-h に寄せる。下ナビの幅62%・最小470pxとセーフエリアを維持する。

## 前半の結果

読み込み順は css/base.css（変数・土台・回転）→ css/parts.css（パネル・タブ・詳細・共通部品）→ css/screens.css（画面IDの節）→ ui.css（順序を維持する追記）。settings は共通の .panel を使用。プロフィールの .rd-bar、.rd-sec、.rd-sec-title は現役。

- .portrait .pic は .hero-pic .pic と同じ強さで、戦闘の後に置くと cover が勝つ。共通部品へ先に移すと戦闘3寸法に差が出た。ホームの --art の相対URLは参照側のCSSが基準なので ui.css をルートに残した。
- 後半は .cs-stats の列数や .gs-panel の位置など、途中の @media と末尾の通常規則の勝ち負けを確認しながら寸法別を分離する。共通ボタンと各画面の例外もまとめて検証する。
- 未使用86規則を削除。選択子リストの枝だけの削除は含めない。同一選択子24種を統合（26規則減）。別途 .a-card .a-text の直後に上書きされる display 指定をリストから外した。
- mine3b 比で css4unused、css4merge、css4order は各画像差0/81、nav.json 一致。各段階で npm test は592件合格。
