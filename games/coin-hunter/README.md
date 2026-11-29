# 巧みなネコ COIN HUNTER — 青空ステージ（BGM 120 BPM・魔王魂SE追加版）

青空と古代遺跡のドット絵背景を使う60秒間のブラウザゲームです。
HTML/CSS/JavaScriptで動作し、PCとスマートフォンに対応します。

## すぐに遊ぶ方法

1. ZIPを展開して `coin-hunter-blue-sky-audio-complete` フォルダを開きます。
2. `index.html` をChrome/Edgeで開きます（VS CodeのLive ServerでもOK）。
3. **GAME START** を押すと、ゲームと8bit BGMが始まります。
4. ゲーム開始時には効果音を鳴らしません。

## 操作

- 左右移動：PCは ← → / A・D、スマホは左右ボタンを長押し
- ジャンプ：PCはスペース / ↑ / W、スマホは JUMP
- 右上の `Ⅱ`：一時停止（BGMも一時停止、SEも停止）
- `♪ ON/OFF`：BGMをON/OFF。OFF中でも再生位置は進みます
- `SE ON/OFF`：効果音のON/OFF

## BGM・効果音

| 場面 | 使用音源 | 再生 |
|---|---|---|
| ゲーム中BGM | `assets/coin-hunter-bgm-120bpm.mp3` | オリジナル8bit・120 BPM・約60秒、ループなし |
| コイン取得 | `assets/maou_se_8bit16.mp3` | レトロ16 |
| 魚取得 | `assets/maou_se_8bit16.mp3` | レトロ16（共通） |
| ネコの缶詰取得 | `assets/maou_se_8bit16.mp3` | レトロ16（共通） |
| ジャンプ開始 | `assets/maou_se_8bit08.mp3` | レトロ08・ジャンプ1回ごと |
| 着地 | なし | 無音 |
| ゲーム開始 | なし | 無音（BGMのみ） |
| タイムアップ・通常終了 | `assets/maou_se_onepoint04.mp3` | ワンポイント04 |
| ハイスコア更新して終了 | `assets/maou_se_jingle06.mp3` | ジングル06（通常終了音の代わりに鳴ります） |

**補足：** 「新記録」はゲーム開始時点で保存されていた最高得点を超え、今回の得点が1点以上になった場合です。
BGM終了はゲーム60秒のタイマーと連動しています。ブラウザの音声読み込みによる微小なズレは起こり得ます。

### 初期音量（game.jsで調整可）
- BGM：28%（`ui.bgm.volume`）
- アイテム取得：30%（`SOUND_VOLUMES.pickup`）
- ジャンプ：30%（`SOUND_VOLUMES.jump`）
- 通常終了：40%（`SOUND_VOLUMES.timeup`）
- 新記録：45%（`SOUND_VOLUMES.record`）

## アイテムの得点

コイン10P、魚20P、ネコの缶詰50P。
出現率は内部のみ **コイン60％、魚30％、ネコ缶10％**。ゲーム画面には表示しません。

## ファイル構成

```
coin-hunter-blue-sky-audio-complete/
├── index.html
├── style.css
├── game.js
└── assets/
    ├── blue-sky-ruins.png
    ├── platform.png
    ├── coin.png / fish.png / cat-can.png
    ├── coin-hunter-bgm-120bpm.mp3
    ├── maou_se_8bit16.mp3
    ├── maou_se_8bit08.mp3
    ├── maou_se_onepoint04.mp3
    ├── maou_se_jingle06.mp3
    └── sprites/（巧みなネコの30コマ分の画像）
```

## ホームページに掲載する

GitHub Pagesのホームページの公開フォルダ内に `game/` フォルダを作り、
ここに `index.html`、`style.css`、`game.js`、`assets/` を入れます。
トップページにリンクを追加します。

```html
<a href="game/index.html">コインハンターで遊ぶ</a>
```

## 音源について

- BGMはユーザー提供の「青空コイン散歩 — 120 BPM版」です。
- 効果音はユーザー提供の魔王魂素材です。**効果音：魔王魂**と記載しています。
- 音源だけを抜き出して別用途で再配布しないなど、配布元の利用規約を確認してください。
- ブラウザの自動再生制限により、開始ボタンを押すまでBGM・SEは再生されません。
