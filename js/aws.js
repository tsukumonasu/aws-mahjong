/* =====================================================================
 * aws.js — AWS麻雀 特殊役 & CDP 判定
 *
 * PDF より:
 *  - CDP がある毎に 1飜増える。※同じ牌を再利用して CDP は作れない。
 *  - CDP 例: Snapshot / Stamp / Web Storage / Cache Distribution /
 *            Direct Hosting / Job Observer ...(多数)
 *  - AWS役満: リファレンスWebアーキテクチャ, スシロー
 *  - 特殊役: Kinesushi / Docomo / セキュリティカン / AWSロボ
 *
 * ここでは牌 id と AWSラベル(tiles.js の AWS_LABELS)を使い、
 * 代表的な CDP パターンを「特定サービス牌の組合せ」として検出する。
 * ゲーム性重視の簡易実装。
 * ===================================================================== */

// サービス名 -> 牌id 逆引き
function labelToId(label) {
  for (const [id, l] of Object.entries(AWS_LABELS)) {
    if (l === label) return id;
  }
  return null;
}

/* CDP 定義: 必要サービス(牌ラベル)の集合。
 * 手牌+副露に該当牌が存在すれば成立(簡易: 各サービス1枚以上)。 */
const CDP_PATTERNS = [
  { name: 'Snapshot',            need: ['S3', 'Snapshot'] },
  { name: 'Stampパターン',        need: ['AMI', 'EC2'] },
  { name: 'Web Storage',         need: ['S3', 'EC2'] },
  { name: 'Cache Distribution',  need: ['CloudFront', 'S3-CF'] },
  { name: 'Direct Hosting',      need: ['Route53', 'CloudFront', 'S3'] },
  { name: 'Job Observer',        need: ['SNS', 'AutoScaling', 'EC2'] },
  { name: 'State Sharing',       need: ['DynamoDB', 'ElastiCache'] },
  { name: 'Inmemory DB Cache',   need: ['ElastiCache', 'RDS'] },
  { name: 'Scheduled Autoscaling', need: ['AutoScaling', 'Lambda'] },
  { name: 'Storage Index',       need: ['DynamoDB', 'S3'] },
  { name: 'Multi Load Balancer', need: ['ELB', 'ELB'] },
  { name: 'BIパターン',           need: ['Kinesis', 'Redshift', 'QuickSight'] },
  { name: 'ディープラーニング',    need: ['Redshift', 'MachineLearning'] },
  { name: 'サーバーレスAPI',       need: ['Lambda', 'S3'] },
  { name: 'マルチリージョン',      need: ['Route53', 'EC2'] },
];

/* AWS役満: リファレンスWebアーキテクチャ
 *  Route53 + CloudFront + ELB + EC2 + RDS を全て含む */
const REF_WEB_ARCH = ['Route53', 'CloudFront', 'ELB', 'EC2', 'RDS'];

// スシロー(役満): 回転寿司=索子の一気通貫的なネタ... 簡易に索子九種+特定
// ここでは "索子のみで構成" を スシロー役満条件とする(ゲーム簡易ルール)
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

/* 厳密CDP用: 「確保した」サービス牌のラベル枚数を返す。
 * 確保 = 刻子・カン・対子(雀頭) / ポン・カン副露 の構成牌。
 * 順子(手内の順子・チー副露)の牌は CDP に使えない(除外)。
 * これにより「順子のバラ牌で偶然CDP成立」を防ぐ。 */
function securedTileLabels(concealed, melds) {
  const labels = {};
  const add = (id, n) => { const l = tileLabel(id); if (l) labels[l] = (labels[l] || 0) + n; };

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
  // リファレンスWebアーキテクチャ
  if (REF_WEB_ARCH.every(l => (labelCount[l] || 0) >= 1)) {
    result.yakuman.push('リファレンスWebアーキテクチャ');
  }
  // スシロー
  if (isSushiro(allTiles)) {
    result.yakuman.push('スシロー');
  }

  if (result.yakuman.length > 0) return result; // 役満成立時はCDP計算不要

  // ---- CDP (厳密判定: 刻子/カン/対子で確保したサービスのみ構成に使える。順子牌は不可) ----
  const remaining = securedTileLabels(concealed, melds);
  for (const cdp of CDP_PATTERNS) {
    // need の各サービスが remaining にあるか(同名複数=枚数分必要)
    const needCount = {};
    for (const n of cdp.need) needCount[n] = (needCount[n] || 0) + 1;
    let ok = true;
    for (const [n, c] of Object.entries(needCount)) {
      if ((remaining[n] || 0) < c) { ok = false; break; }
    }
    if (ok) {
      // 消費
      for (const [n, c] of Object.entries(needCount)) remaining[n] -= c;
      result.cdp++;
      result.cdpNames.push(cdp.name);
    }
  }

  // ---- 特殊役 (カン系は melds を参照) ----
  // Kinesushi / Docomo / セキュリティカン: 暗カン2飜/明カン1飜(簡易: カンがあれば1つ付与)
  for (const m of melds) {
    if (m.type === 'ankan') {
      result.yaku.push({ name: '暗槓ボーナス', han: 2 });
    } else if (m.type === 'minkan') {
      result.yaku.push({ name: '明槓ボーナス', han: 1 });
    }
  }

  return result;
}
