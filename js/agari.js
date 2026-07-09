/* =====================================================================
 * agari.js — 和了判定 & 手牌分解
 *
 * 手牌を「面子(刻子/順子) x4 + 雀頭 x1」に分解できるか判定する。
 * 例外形: 七対子, 国士無双 にも対応。
 *
 * 内部では牌 id を 34 種のインデックス配列(カウント)に変換して処理する。
 * ===================================================================== */

// id -> 0..33 index
function tileIndex(id) {
  const { suit, num } = parseTile(id);
  const base = { m: 0, p: 9, s: 18, z: 27 };
  return base[suit] + (num - 1);
}

// index -> id
function indexToId(idx) {
  if (idx < 9) return 'm' + (idx + 1);
  if (idx < 18) return 'p' + (idx - 9 + 1);
  if (idx < 27) return 's' + (idx - 18 + 1);
  return 'z' + (idx - 27 + 1);
}

// 手牌(id配列) -> length34 カウント配列
function toCounts(tiles) {
  const c = new Array(34).fill(0);
  for (const t of tiles) c[tileIndex(t)]++;
  return c;
}

/* -------------------------------------------------------------------
 * 標準形の分解: 4面子+1雀頭
 * 返り値: 分解結果(複数通り)の配列。各要素:
 *   { pair: idx, sets: [{type:'kotsu'|'shuntsu', tiles:[idx,...]}] }
 * concealedCounts は「手牌(門前部分)」のカウント。副露面子は melds で別途渡す。
 * ------------------------------------------------------------------- */
function decomposeStandard(counts) {
  const results = [];
  const c = counts.slice();

  // 雀頭候補を総当り
  for (let p = 0; p < 34; p++) {
    if (c[p] >= 2) {
      c[p] -= 2;
      const sets = [];
      if (extractSets(c, 0, sets)) {
        results.push({
          pair: p,
          sets: sets.map(s => ({ ...s })),
        });
      }
      c[p] += 2;
    }
  }
  return results;
}

// 再帰的に面子を抜き出す
function extractSets(c, start, sets) {
  // 次に牌が残っている位置を探す
  let i = start;
  while (i < 34 && c[i] === 0) i++;
  if (i >= 34) return true; // 全部抜けた

  // 刻子
  if (c[i] >= 3) {
    c[i] -= 3;
    sets.push({ type: 'kotsu', tiles: [i, i, i] });
    if (extractSets(c, i, sets)) return true;
    sets.pop();
    c[i] += 3;
  }

  // 順子 (字牌不可, 数牌で i,i+1,i+2 が同スート内)
  if (i < 27) {
    const numInSuit = i % 9;
    if (numInSuit <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
      c[i]--; c[i + 1]--; c[i + 2]--;
      sets.push({ type: 'shuntsu', tiles: [i, i + 1, i + 2] });
      if (extractSets(c, i, sets)) return true;
      sets.pop();
      c[i]++; c[i + 1]++; c[i + 2]++;
    }
  }
  return false;
}

// 七対子判定
function isChiitoitsu(counts) {
  let pairs = 0;
  for (let i = 0; i < 34; i++) {
    if (counts[i] === 2) pairs++;
    else if (counts[i] !== 0) return false;
  }
  return pairs === 7;
}

// 国士無双判定 (13種+1)
const KOKUSHI_IDX = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
function isKokushi(counts) {
  let kinds = 0, hasPair = false;
  for (let i = 0; i < 34; i++) {
    if (counts[i] > 0) {
      if (!KOKUSHI_IDX.includes(i)) return false;
      kinds++;
      if (counts[i] >= 2) hasPair = true;
    }
  }
  return kinds === 13 && hasPair;
}

/* -------------------------------------------------------------------
 * winnable: 手牌(門前13or14相当) + 副露を含めて和了形か
 * concealed: id配列(和了牌含む, 副露を除いた手の内)
 * melds: [{type, tiles:[id...]}] 副露
 * 返り値: { win:bool, forms:[...], special:'chiitoitsu'|'kokushi'|null }
 * ------------------------------------------------------------------- */
function checkWin(concealed, melds) {
  const counts = toCounts(concealed);
  const meldCount = melds.length;
  const forms = [];

  // 特殊形は門前(副露0)のみ
  if (meldCount === 0) {
    if (isKokushi(counts)) return { win: true, forms: [], special: 'kokushi' };
    if (isChiitoitsu(counts)) return { win: true, forms: [], special: 'chiitoitsu' };
  }

  const decomps = decomposeStandard(counts);
  if (decomps.length > 0) {
    return { win: true, forms: decomps, special: null };
  }
  return { win: false, forms: [], special: null };
}

/* -------------------------------------------------------------------
 * テンパイ判定 & 待ち牌列挙
 * concealed: 副露を除いた手牌(13枚相当 = 3n+1)
 * ------------------------------------------------------------------- */
function waitingTiles(concealed, melds) {
  const waits = [];
  for (let i = 0; i < 34; i++) {
    const id = indexToId(i);
    // 4枚使い切りは無視(簡易)
    const test = concealed.concat([id]);
    if (checkWin(test, melds).win) waits.push(id);
  }
  return waits;
}

function isTenpai(concealed, melds) {
  return waitingTiles(concealed, melds).length > 0;
}
