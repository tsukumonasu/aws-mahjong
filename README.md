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

全牌の割り当て（ルールブック準拠）:

| 数 | 萬子（Compute） | 筒子（Storage/DB） | 索子（Analytics/NW） |
|---|---|---|---|
| 1 | EC2 | DynamoDB | Direct Connect |
| 2 | EC2 (Instances) | EBS | CloudWatch |
| 3 | ECS | Snapshot | ENI (Elastic Network Instance) |
| 4 | Beanstalk | S3 (bucket) | EMR |
| 5 | ELB | ElastiCache | Machine Learning |
| 6 | AMI | RDS | S3 |
| 7 | Auto Scaling | AWS IoT | QuickSight |
| 8 | Lambda | Mobile Hub | Route53 |
| 9 | Kinesis | Redshift | CloudFront |

**三元牌（サンゲンハイ）** — 各色グループの代表牌:
- **白** ＝ IAM（緑グループ：WAF / CloudTrail / Inspector / IAM）
- **發** ＝ SNS（紫グループ：Cognito / Device Farm / MobileAnalytics / SNS）
- **中** ＝ API Gateway（金グループ：CloudSearch / SES / SQS / API Gateway）

**風牌（ファンパイ）** ＝ JAWS-UGリージョン（**ドラ**）:
- 東 ＝ バージニア (US-EAST)
- 南 ＝ シンガポール (ap-SOUTHeast)
- 西 ＝ カリフォルニア (US-WEST)
- 北 ＝ 東京 (ap-NORTHeast)

### AWS役満

- **リファレンスWebアーキテクチャ** … Route53 + CloudFront + ELB + EC2 + RDS を揃える
- **スシロー** … 索子のみで構成する

## 🧩 CDP（クラウドデザインパターン）

CDPが1つ成立するごとに **+1飜**。

**成立条件：**
- 下表の各サービス牌を、それぞれ **刻子（同じ牌3枚）・カン・対子（雀頭の2枚）** のいずれかで手の中に確保していること。
- **順子（連番）に含まれる牌はCDPに使えません**（例：3筒4筒5筒の中の4筒はカウント外）。
- 各サービスは刻子でも対子でもOK（面子/雀頭として1組あれば成立）。
- 同じ牌を再利用して複数のCDPを同時成立させることはできません（成立ごとに消費）。

| CDP名 | 必要なAWSサービス（牌） |
|---|---|
| Snapshot | EC2(1・2萬) + EBS(2筒) + Snapshot(3筒) |
| Stampパターン | AMI(6萬) + EC2(1・2萬) |
| Web Storage | Route53(8索) + S3(4筒/6索) × 2 + EC2(1・2萬) |
| Cache Distribution | CloudFront(9索) + EC2(1・2萬) + S3(4筒/6索) × 2 |
| Direct Hosting | Route53(8索) + CloudFront(9索) + S3(4筒/6索) × 2 |
| Job Observer | EC2(1・2萬) + AutoScaling(7萬) + API Gateway(中) |
| Back Net | ENI(3索) + EC2(1・2萬) |
| State Sharing | ELB(5萬) + EC2(1・2萬) + DynamoDB(1筒) + ElastiCache(5筒) |
| Inmemory DB Cache | EC2(1・2萬) + ElastiCache(5筒) + RDS(6筒) |
| Scheduled Autoscaling | AutoScaling(7萬) + AMI(6萬) + EC2(1・2萬) |
| Storage Index | EC2(1・2萬) + S3(4筒/6索) × 2 + DynamoDB(1筒) |
| Multi Load Balancer | ELB(5萬) × 2 + EC2(1・2萬) |
| サムライIoT辻 | Kinesis(9萬) + Lambda(8萬) + DynamoDB(1筒) |
| IoTスターターパック | IoT(7筒) + DynamoDB(1筒) + QuickSight(7索) |
| マルチリージョン | Route53(8索) + 東(US-EAST) + 西(US-WEST) |
| クラウド移行鉄板 | Direct Connect(1索) + EC2(1・2萬) + RDS(6筒) |
| ブルーグリーンデプロイ | Route53(8索) + Beanstalk(4萬) + RDS(6筒) |
| ブルーグリーンECS | Route53(8索) + ECS(3萬) + RDS(6筒) |
| BIパターン | Kinesis(9萬) + Redshift(9筒) + QuickSight(7索) |
| ディープラーニング | MachineLearning(5索) + Redshift(9筒) + QuickSight(7索) |
| ガチ分析 | EMR(4索) + Redshift(9筒) + MachineLearning(5索) |
| クラウドネイティブ | S3(4筒/6索) × 2 + Lambda(8萬) + DynamoDB(1筒) |
| スケジュールバックアップ | Lambda(8萬) + EC2(1・2萬) + RDS(6筒) + Snapshot(3筒) |
| 監視パターン | IAM(白(緑)) + CloudWatch(2索) + S3(4筒/6索) + Lambda(8萬) |
| サーバーレスAPI | API Gateway(中) + Lambda(8萬) |

## 🃏 特殊役

| 特殊役 | 成立条件 | 飜 |
|---|---|---|
| Kinesushi | 9萬（Kinesis）のカン | 暗槓2飜／明槓1飜 |
| Docomo | 9筒（Redshift）のカン | 暗槓2飜／明槓1飜 |
| セキュリティカン | 三元牌（白/發/中）のカン | 暗槓2飜／明槓1飜 |
| AWSロボ | 面前で API Gateway + Route53 + S3 + DynamoDB を確保 | 2飜 |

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
