/* =====================================================================
 * tiles.js  — 牌の定義 (AWS麻雀テーマ)
 *
 * 牌は 34 種類。内部表現は文字列 id を使う:
 *   萬子(マンズ): 'm1'..'m9'   … Compute 系
 *   筒子(ピンズ): 'p1'..'p9'   … Storage/DB 系
 *   索子(ソーズ): 's1'..'s9'   … Analytics/Network 系
 *   風牌:  'z1'(東) 'z2'(南) 'z3'(西) 'z4'(北)  … JAWS-UG リージョン
 *   三元牌:'z5'(白) 'z6'(發) 'z7'(中)          … サンゲンハイ
 *
 * JAWS-UG 牌(風牌)はドラ扱い。
 * ===================================================================== */

const SUITS = ['m', 'p', 's', 'z'];

// AWS サービス名ラベル (PDF の牌説明に準拠しつつ 1..9 を割り当て)
const AWS_LABELS = {
  // 萬子 = Compute
  m1: 'EC2', m2: 'AutoScaling', m3: 'Lambda', m4: 'Kinesis', m5: 'AMI',
  m6: 'ECS', m7: 'Beanstalk', m8: 'Batch', m9: 'Fargate',
  // 筒子 = Storage / DB
  p1: 'S3', p2: 'EBS', p3: 'DynamoDB', p4: 'RDS', p5: 'ElastiCache',
  p6: 'Redshift', p7: 'MobileHub', p8: 'IoT', p9: 'Snapshot',
  // 索子 = Analytics / Network
  s1: 'S3-CF', s2: 'Route53', s3: 'EMR', s4: 'DirectConnect', s5: 'QuickSight',
  s6: 'MachineLearning', s7: 'CloudFront', s8: 'VPC', s9: 'ELB',
  // 風牌 = JAWS-UG リージョン (ドラ)
  z1: '東京', z2: 'バージニア', z3: 'カリフォルニア', z4: 'シンガポール',
  // 三元牌 = サンゲンハイ
  z5: 'IAM',   // 白
  z6: 'SNS',   // 發
  z7: 'WAF',   // 中
};

// 表示名(数字/漢字)
const TILE_FACE = {
  z1: '東', z2: '南', z3: '西', z4: '北',
  z5: '白', z6: '發', z7: '中',
};

// スーツごとの色テーマ
const SUIT_THEME = {
  m: { name: '萬子', cls: 'suit-m', aws: 'Compute' },
  p: { name: '筒子', cls: 'suit-p', aws: 'Storage/DB' },
  s: { name: '索子', cls: 'suit-s', aws: 'Analytics' },
  z: { name: '字牌', cls: 'suit-z', aws: 'Honor' },
};

// 全 34 種の id 一覧
function allTileKinds() {
  const kinds = [];
  for (const s of ['m', 'p', 's']) {
    for (let n = 1; n <= 9; n++) kinds.push(s + n);
  }
  for (let n = 1; n <= 7; n++) kinds.push('z' + n);
  return kinds;
}

// 牌 id をパース -> {suit, num}
function parseTile(id) {
  return { suit: id[0], num: parseInt(id.slice(1), 10) };
}

// 牌の表示テキスト(牌面)
function tileFace(id) {
  if (id[0] === 'z') return TILE_FACE[id];
  return String(parseTile(id).num);
}

// AWS ラベル
function tileLabel(id) {
  return AWS_LABELS[id] || '';
}

// JAWS-UG 牌(=風牌)か? ドラ扱い
function isJawsTile(id) {
  return id[0] === 'z' && parseTile(id).num <= 4;
}

// 三元牌か
function isDragon(id) {
  return id[0] === 'z' && parseTile(id).num >= 5;
}

// 字牌か
function isHonor(id) {
  return id[0] === 'z';
}

// ヤオチュウ牌 (1,9,字)
function isTerminalOrHonor(id) {
  if (isHonor(id)) return true;
  const n = parseTile(id).num;
  return n === 1 || n === 9;
}

// 老頭牌 (1,9 のみ)
function isTerminal(id) {
  if (isHonor(id)) return false;
  const n = parseTile(id).num;
  return n === 1 || n === 9;
}

// 山を作る (136 枚, シャッフル済み)
function buildWall() {
  const wall = [];
  for (const k of allTileKinds()) {
    for (let i = 0; i < 4; i++) wall.push(k);
  }
  // Fisher-Yates
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [wall[i], wall[j]] = [wall[j], wall[i]];
  }
  return wall;
}

// 手牌ソート順
function tileSortKey(id) {
  const order = { m: 0, p: 1, s: 2, z: 3 };
  const { suit, num } = parseTile(id);
  return order[suit] * 10 + num;
}

function sortHand(hand) {
  return [...hand].sort((a, b) => tileSortKey(a) - tileSortKey(b));
}
