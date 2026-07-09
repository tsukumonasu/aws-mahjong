# 🀄 AWS麻雀 — JAWS-UG Mahjong

AWSサービスを牌に見立てた、ブラウザで遊べる4人打ち麻雀ゲームです。
JAWS-UG が考案した「[AWS麻雀](https://jawsdays2017.jaws-ug.jp/wp-content/uploads/2017/01/aws_mahjong_yaku.pdf)」のルールをベースに実装しています。

**ビルド不要**・依存パッケージなし。`index.html` を開くだけで動作します。

## 🎮 遊び方

### ローカルで動かす

そのまま `index.html` をブラウザで開くだけです。

```bash
# リポジトリを取得
git clone https://github.com/<your-username>/aws-mahjong.git
cd aws-mahjong

# ブラウザで開く（macOS）
open index.html
```

または、ローカルサーバー経由でも動きます。

```bash
# Python の簡易サーバー
python3 -m http.server 8000
# → http://localhost:8000 を開く
```

### 操作方法

- 手牌の牌を**クリック → もう一度クリック**で打牌
- 和了・リーチ・カンなどが可能なときは画面下にボタンが出ます
- CPU3人と東風戦（最大4局）で対局します

## 📜 ルール概要

| 項目 | 内容 |
|---|---|
| 局数 | 東風戦のみ（最大4局・親の連荘なし） |
| 点数計算 | **符計算なし** — 飜数のみで点数決定 |
| 鳴き | ポン・チー・カンあり／**喰いタン・後付けなし** |
| 持ち点 | 25,000点持ち・30,000点返し |
| 終了条件 | 誰かの持ち点が0未満、または18回ツモで流局 |
| ドラ | **JAWS-UG牌（東南西北）は常時ドラ** |
| CDP | クラウドデザインパターンが成立するごとに **+1飜** |
| 役なし | 役がない場合は0点（役満は除く） |

## 🀇 牌とAWSサービスの対応

| 牌の種類 | AWSカテゴリ | 例 |
|---|---|---|
| 萬子（マンズ） | Compute系 | EC2, Lambda, ECS, Kinesis… |
| 筒子（ピンズ） | Storage/DB系 | S3, RDS, DynamoDB, ElastiCache… |
| 索子（ソーズ） | Analytics/Network系 | Route53, EMR, CloudFront, ELB… |
| 三元牌 | — | IAM(白)・SNS(發)・API Gateway(中) |
| 風牌 | JAWS-UGリージョン | 東京・バージニア・カリフォルニア・シンガポール |

### AWS役満

- **リファレンスWebアーキテクチャ** … Route53 + CloudFront + ELB + EC2 + RDS を揃える
- **スシロー** … 索子のみで構成する

## 🚀 GitHub Pages で公開する

静的サイトなので GitHub Pages にそのまま公開できます。

```bash
git init
git add .
git commit -m "AWS麻雀ゲーム 初版"
git remote add origin https://github.com/<your-username>/aws-mahjong.git
git branch -M main
git push -u origin main
```

その後、GitHub リポジトリの
**Settings → Pages → Build and deployment → Source を「Deploy from a branch」→ Branch を `main` / `root` に設定 → Save**

数十秒後に以下のURLで公開されます。

```
https://<your-username>.github.io/aws-mahjong/
```

パスはすべて相対参照のため、追加設定なしで動作します。

## 📁 ディレクトリ構成

```
aws-mahjong/
├── index.html          # エントリポイント
├── css/
│   └── style.css       # AWSカラーテーマのスタイル
├── js/
│   ├── tiles.js        # 牌の定義（AWSサービス対応）
│   ├── agari.js        # 和了判定・手牌分解
│   ├── yaku.js         # 役判定・点数計算
│   ├── aws.js          # AWS特殊役・CDP判定
│   ├── game.js         # ゲーム進行エンジン（配牌・ツモ・鳴き・CPU AI）
│   ├── ui.js           # 画面描画・ユーザー操作
│   └── main.js         # 初期化
└── README.md
```

## ⚠️ 実装上の注意

- ゲーム性を重視した簡易実装です。一部の役判定・CDP判定は元ルールを簡略化しています。
- 符計算は行いません（飜数のみで点数を決定）。
- CPU AI は簡易的な打牌ロジックです。

## 🙏 クレジット

- ルール元ネタ: [JAWS-UG AWS麻雀 Ver1.1](https://jawsdays2017.jaws-ug.jp/wp-content/uploads/2017/01/aws_mahjong_yaku.pdf)
- AWS および各サービス名は Amazon.com, Inc. またはその関連会社の商標です。本ゲームは非公式のファン制作物です。
