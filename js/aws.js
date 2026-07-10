/* =====================================================================
 * aws.js — AWS麻雀 特殊役 & CDP 判定 (ルールブック準拠・牌ベース)
 *
 * ルールブックの牌割り当て(tiles.js AWS_LABELS)に基づき、各CDPを
 * 「必要なサービス(牌ラベル)の集合」として定義する。
 * CDPを構成できるのは securedTileLabels() が返す「確保牌」
 * (刻子・カン・対子/雀頭・ポン/カン副露) のみ。順子のバラ牌は不可。
 * 「同じ牌を再利用してCDPは作れない」ため、成立ごとに消費する。
 *
 * 牌割り当て(ルールブック):
 *  萬子: 1EC2 2EC2 3ECS 4Beanstalk 5ELB 6AMI 7AutoScaling 8Lambda 9Kinesis
 *  筒子: 1DynamoDB 2EBS 3Snapshot 4S3 5ElastiCache 6RDS 7IoT 8MobileHub 9Redshift
 *  索子: 1CloudFront 2CloudWatch 3ENI 4EMR 5MachineLearning 6CloudFront 7QuickSight 8Route53 9WAF
 *  三元牌: 白IAM 發SNS 中API-GW
 * ===================================================================== */

/* CDP 定義(ルールブック準拠)。need は必要サービス(牌ラベル)の多重集合。
 * 同名を複数要求する場合は枚数分の確保牌が必要。 */
const CDP_PATTERNS = [
  // --- 基本CDP (牌番号→サービスは画像9〜14準拠) ---
  { name: 'Snapshot',              need: ['EC2', 'EBS', 'Snapshot'] },                 // 1/2萬 2筒 3筒
  { name: 'Stampパターン',          need: ['AMI', 'EC2'] },                            // 6萬 1/2萬
  { name: 'Web Storage',           need: ['Route53', 'S3', 'S3', 'EC2'] },            // 8索 6索 4筒 1/2萬
  { name: 'Cache Distribution',    need: ['CloudFront', 'EC2', 'S3', 'S3'] },         // 9索 1/2萬 4筒 6索
  { name: 'Direct Hosting',        need: ['Route53', 'CloudFront', 'S3', 'S3'] },     // 8索 9索 4筒 6索
  { name: 'Job Observer',          need: ['EC2', 'AutoScaling', 'API-GW'] },          // 1/2萬 7萬 SQS(中)
  { name: 'Back Net',              need: ['ENI', 'EC2'] },                            // 3索 1/2萬
  { name: 'State Sharing',         need: ['ELB', 'EC2', 'DynamoDB', 'ElastiCache'] }, // 5萬 1/2萬 1筒 5筒
  { name: 'Inmemory DB Cache',     need: ['EC2', 'ElastiCache', 'RDS'] },             // 1/2萬 5筒 6筒
  { name: 'Scheduled Autoscaling', need: ['AutoScaling', 'AMI', 'EC2'] },             // 7萬 6萬 1/2萬
  { name: 'Storage Index',         need: ['EC2', 'S3', 'S3', 'DynamoDB'] },           // 1/2萬 4筒 6索 1筒
  { name: 'Multi Load Balancer',   need: ['ELB', 'ELB', 'EC2'] },                     // 5萬 5萬 1/2萬
  // --- 追加CDP ---
  { name: 'サムライIoT辻',          need: ['Kinesis', 'Lambda', 'DynamoDB'] },          // 9萬 8萬 1筒
  { name: 'IoTスターターパック',     need: ['IoT', 'DynamoDB', 'QuickSight'] },          // 7筒 1筒 7索
  { name: 'マルチリージョン',        need: ['Route53', 'wind:東', 'wind:西'] },          // 8索 東 西
  { name: 'クラウド移行鉄板',        need: ['DirectConnect', 'EC2', 'RDS'] },            // 1索 1/2萬 6筒
  { name: 'ブルーグリーンデプロイ',   need: ['Route53', 'Beanstalk', 'RDS'] },            // 8索 4萬 6筒
  { name: 'ブルーグリーンECS',       need: ['Route53', 'ECS', 'RDS'] },                 // 8索 3萬 6筒
  { name: 'BIパターン',             need: ['Kinesis', 'Redshift', 'QuickSight'] },      // 9萬 9筒 7索
  { name: 'ディープラーニング',       need: ['MachineLearning', 'Redshift', 'QuickSight'] }, // 5索 9筒 7索
  { name: 'ガチ分析',               need: ['EMR', 'Redshift', 'MachineLearning'] },     // 4索 9筒 5索
  { name: 'クラウドネイティブ',       need: ['S3', 'S3', 'Lambda', 'DynamoDB'] },         // 4筒 6索 8萬 1筒
  { name: 'スケジュールバックアップ', need: ['Lambda', 'EC2', 'RDS', 'Snapshot'] },       // 8萬 1/2萬 6筒 3筒
  { name: '監視パターン',            need: ['IAM', 'CloudWatch', 'S3', 'Lambda'] },      // 白 2索 6索/4筒 8萬
  { name: 'サーバーレスAPI',         need: ['API-GW', 'Lambda'] },                      // 中(APIGW) 8萬
];

/* AWS役満: リファレンスWebアーキテクチャ
 *  Route53 + CloudFront + ELB + EC2 + RDS を全て含む(牌ラベル基準) */
const REF_WEB_ARCH = ['Route53', 'CloudFront', 'ELB', 'EC2', 'RDS'];

// スシロー(役満): 索子のみで構成(ゲーム簡易ルール)
function isSushiro(allTiles) {
  return allTiles.length >= 14 && allTiles.every(t => t[0] === 's');
}

function idsToLabelMultiset(tiles) {
  const m = {};
  for (const t of tiles) {
    const l = tileLabel(t);
    if (l) m[l] = (m[l] || 0) + 1;
  }
  return m;
}

/* CDP用: 「確保した」サービス牌のラベル枚数を返す。
 * 確保 = 刻子・カン・対子(雀頭) / ポン・カン副露 の構成牌。
 * 順子(手内の順子・チー副露)の牌は CDP に使えない(除外)。 */
function securedTileLabels(concealed, melds) {
  const labels = {};
  const add = (id, n) => {
    const l = tileLabel(id);
    if (l) labels[l] = (labels[l] || 0) + n;
    // 風牌は方角キー(wind:東 等)でも記録し、CDPが方角で参照できるようにする
    if (isJawsTile(id)) {
      const wk = 'wind:' + tileFace(id);
      labels[wk] = (labels[wk] || 0) + n;
    }
  };

  // 副露: ポン(3)・明カン/暗カン(4)は確保。チー(順子)は除外。
  for (const m of melds) {
    if (m.type === 'pon' || m.type === 'minkan' || m.type === 'ankan') {
      add(m.tiles[0], m.tiles.length);
    }
  }

  // 手牌(門前)の和了分解から、刻子と雀頭のみ確保として集計
  const win = checkWin(concealed, melds);
  if (win.special === 'chiitoitsu') {
    const counts = toCounts(concealed);
    for (let i = 0; i < 34; i++) if (counts[i] === 2) add(indexToId(i), 2);
  } else if (win.forms && win.forms.length) {
    const form = win.forms[0];
    for (const set of form.sets) {
      if (set.type === 'kotsu') add(indexToId(set.tiles[0]), 3);
      // 順子(shuntsu)は CDP 構成に使わない
    }
    add(indexToId(form.pair), 2); // 雀頭(対子)
  }
  return labels;
}

/* メイン: 手牌+副露から AWS 特殊役/CDP を検出
 * 返り値: { cdp:int, cdpNames:[...], yakuman:[...], yaku:[{name,han}] } */
function detectAwsYaku(concealed, melds) {
  const allTiles = concealed.concat(melds.flatMap(m => m.tiles));
  const labelCount = idsToLabelMultiset(allTiles);
  const result = { cdp: 0, cdpNames: [], yakuman: [], yaku: [] };

  // ---- AWS役満 ----
  if (REF_WEB_ARCH.every(l => (labelCount[l] || 0) >= 1)) {
    result.yakuman.push('リファレンスWebアーキテクチャ');
  }
  if (isSushiro(allTiles)) {
    result.yakuman.push('スシロー');
  }
  if (result.yakuman.length > 0) return result; // 役満成立時はCDP計算不要

  // ---- CDP (確保牌のみで構成。成立ごとに消費して再利用不可) ----
  const remaining = securedTileLabels(concealed, melds);
  for (const cdp of CDP_PATTERNS) {
    const needCount = {};
    for (const n of cdp.need) needCount[n] = (needCount[n] || 0) + 1;
    let ok = true;
    for (const [n, c] of Object.entries(needCount)) {
      if ((remaining[n] || 0) < c) { ok = false; break; }
    }
    if (ok) {
      for (const [n, c] of Object.entries(needCount)) remaining[n] -= c;
      result.cdp++;
      result.cdpNames.push(cdp.name);
    }
  }

  // ---- 特殊役 (ルールブック準拠) ----
  // Kinesushi   = 9萬(Kinesis)のカン : 暗カン2飜 / 明カン1飜
  // Docomo      = 9筒(Redshift)のカン: 暗カン2飜 / 明カン1飜
  // セキュリティカン = 三元牌(白/發/中)のカン : 暗カン2飜 / 明カン1飜
  for (const m of melds) {
    if (m.type !== 'ankan' && m.type !== 'minkan') continue;
    const t = m.tiles[0];
    const han = (m.type === 'ankan') ? 2 : 1;
    if (t === 'm9') {
      result.yaku.push({ name: 'Kinesushi', han });
    } else if (t === 'p9') {
      result.yaku.push({ name: 'Docomo', han });
    } else if (isDragon(t)) {
      result.yaku.push({ name: 'セキュリティカン', han });
    }
    // それ以外のカンは特殊役なし(通常の面子扱い)
  }

  // AWSロボ = 面前のみ2飜。API Gateway(中/z7) + Route53(8索) + S3(4筒) + DynamoDB(1筒) を
  //           確保牌として全て含む(サーバーレス+ストレージ構成のロボ)。
  const menzen = melds.every(m => m.type === 'ankan');
  if (menzen) {
    const secured = securedTileLabels(concealed, melds);
    const roboNeed = ['API-GW', 'Route53', 'S3', 'DynamoDB'];
    if (roboNeed.every(l => (secured[l] || 0) >= 1)) {
      result.yaku.push({ name: 'AWSロボ', han: 2 });
    }
  }

  return result;
}
