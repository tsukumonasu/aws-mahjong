/* =====================================================================
 * yaku.js — 役判定 & 点数計算 (AWS麻雀ルール)
 *
 * PDF ルール:
 *  - 符計算なし。飜数のみで点数決定。
 *  - 東風戦・喰いタン後付けなし。
 *  - JAWS-UG 牌(風牌)はドラとして扱う。
 *  - 点数表 (子ロン/子ツモ/親ロン/親ツモ) は PDF p.3 準拠。
 * ===================================================================== */

// PDF p.3 点数表  han -> {ko_ron, ko_tsumo(相手1人分), oya_ron, oya_tsumo(全員各)}
// ツモは (子: 親から/子から) を持つが簡易的に合計/配分で扱う。
const SCORE_TABLE = {
  1:  { koRon: 1000,  koTsumoKo: 500,  koTsumoOya: 500,  oyaRon: 1500,  oyaTsumo: 1000 },
  2:  { koRon: 2000,  koTsumoKo: 1000, koTsumoOya: 1000, oyaRon: 3000,  oyaTsumo: 1500 },
  3:  { koRon: 3000,  koTsumoKo: 1000, koTsumoOya: 2000, oyaRon: 5000,  oyaTsumo: 2000 },
  4:  { koRon: 5000,  koTsumoKo: 1500, koTsumoOya: 3000, oyaRon: 8000,  oyaTsumo: 3000 },
  5:  { koRon: 8000,  koTsumoKo: 2000, koTsumoOya: 4000, oyaRon: 12000, oyaTsumo: 4000 },
  6:  { koRon: 12000, koTsumoKo: 3000, koTsumoOya: 6000, oyaRon: 18000, oyaTsumo: 6000 },
  7:  { koRon: 12000, koTsumoKo: 3000, koTsumoOya: 6000, oyaRon: 18000, oyaTsumo: 6000 },
  8:  { koRon: 16000, koTsumoKo: 4000, koTsumoOya: 8000, oyaRon: 24000, oyaTsumo: 8000 },
  9:  { koRon: 16000, koTsumoKo: 4000, koTsumoOya: 8000, oyaRon: 24000, oyaTsumo: 8000 },
  10: { koRon: 16000, koTsumoKo: 4000, koTsumoOya: 8000, oyaRon: 24000, oyaTsumo: 8000 },
  11: { koRon: 24000, koTsumoKo: 6000, koTsumoOya: 12000, oyaRon: 36000, oyaTsumo: 12000 },
  12: { koRon: 24000, koTsumoKo: 6000, koTsumoOya: 12000, oyaRon: 36000, oyaTsumo: 12000 },
  13: { koRon: 32000, koTsumoKo: 8000, koTsumoOya: 16000, oyaRon: 48000, oyaTsumo: 16000 },
};
const YAKUMAN_SCORE = SCORE_TABLE[13];

function scoreForHan(han) {
  if (han >= 13) return SCORE_TABLE[13];
  return SCORE_TABLE[Math.max(1, han)];
}

/* -------------------------------------------------------------------
 * ctx (和了コンテキスト):
 *  {
 *    concealed: [id...],   // 副露を除く手牌(和了牌含む)
 *    melds: [{type:'pon'|'chi'|'ankan'|'minkan', tiles:[id...]}],
 *    winTile: id,          // 和了牌
 *    isTsumo: bool,
 *    isRiichi: bool, isDoubleRiichi: bool, isIppatsu: bool,
 *    isMenzen: bool,       // 門前(副露なし & ロンでも門前)
 *    seatWind: 'z1'..'z4', // 自風
 *    roundWind: 'z1',      // 場風(東風戦なので東固定)
 *    isRinshan, isHaitei, isHoutei, isChankan: bool,
 *    isTenho, isChiho: bool,
 *    dora: int,            // ドラ枚数(JAWS-UG牌含む)
 *    cdp: int              // 成立CDP数(1つにつき+1飜)
 *  }
 * 返り値: { yakuman:[...], yaku:[{name,han}], han, isYakuman, score:{...} }
 * ------------------------------------------------------------------- */
function judgeYaku(ctx) {
  const counts = toCounts(ctx.concealed);
  const win = checkWin(ctx.concealed, ctx.melds);
  if (!win.win) return null;

  const yakuman = [];
  const yaku = [];

  // ---- 役満判定 ----
  const allTiles = ctx.concealed.concat(ctx.melds.flatMap(m => m.tiles));
  const allCounts = toCounts(allTiles);

  // 国士無双
  if (win.special === 'kokushi') {
    // 十三面待ち判定: 和了牌を除いた13種が1枚ずつ
    const c2 = allCounts.slice();
    c2[tileIndex(ctx.winTile)]--;
    let single = true;
    for (const idx of KOKUSHI_IDX) if (c2[idx] !== 1) single = false;
    yakuman.push({ name: single ? '国士無双十三面待ち' : '国士無双', han: single ? 26 : 13 });
  }

  // 字一色
  if (allTiles.every(isHonor)) yakuman.push({ name: '字一色', han: 13 });

  // 清老頭 (1,9のみ)
  if (allTiles.every(isTerminal)) yakuman.push({ name: '清老頭', han: 13 });

  // 大三元 / 小三元
  const dragons = [4, 5, 6].map(i => allCounts[27 + i]); // z5,z6,z7 -> idx31,32,33? 実際: z5=31? 修正下
  // 三元牌 index: z5->31, z6->32, z7->33
  const dCounts = [allCounts[31], allCounts[32], allCounts[33]];
  const dTriplets = dCounts.filter(x => x >= 3).length;
  const dPairs = dCounts.filter(x => x === 2).length;
  if (dTriplets === 3) yakuman.push({ name: '大三元', han: 13 });

  // 四喜和 (風牌) 東南西北 index 27,28,29,30
  const wCounts = [allCounts[27], allCounts[28], allCounts[29], allCounts[30]];
  const wTriplets = wCounts.filter(x => x >= 3).length;
  const wPairs = wCounts.filter(x => x === 2).length;
  if (wTriplets === 4) yakuman.push({ name: '大四喜', han: 26 });
  else if (wTriplets === 3 && wPairs === 1) yakuman.push({ name: '小四喜', han: 13 });

  // 四暗刻 (門前, 刻子4つが全て暗刻)
  if (win.special === null && ctx.isMenzen) {
    for (const form of win.forms) {
      const kotsu = form.sets.filter(s => s.type === 'kotsu');
      const ankans = ctx.melds.filter(m => m.type === 'ankan').length;
      // ツモ和了 or ロンでも和了牌が刻子構成要素でなければ暗刻
      if (kotsu.length + ankans === 4) {
        // 単騎待ちか (雀頭が和了牌)
        const tanki = (form.pair === tileIndex(ctx.winTile));
        if (ctx.isTsumo || tanki) {
          yakuman.push({ name: tanki ? '四暗刻単騎' : '四暗刻', han: tanki ? 26 : 13 });
          break;
        }
      }
    }
  }

  // 四槓子
  const kanCount = ctx.melds.filter(m => m.type === 'ankan' || m.type === 'minkan').length;
  if (kanCount === 4) yakuman.push({ name: '四槓子', han: 13 });

  // 天和・地和
  if (ctx.isTenho) yakuman.push({ name: '天和', han: 13 });
  if (ctx.isChiho) yakuman.push({ name: '地和', han: 13 });

  // AWS役満: リファレンスWebアーキテクチャ / スシロー は特殊構成なので別途 aws.js で判定
  if (ctx.awsYakuman && ctx.awsYakuman.length) {
    for (const n of ctx.awsYakuman) yakuman.push({ name: n, han: 13 });
  }

  if (yakuman.length > 0) {
    const totalHan = yakuman.reduce((a, y) => a + y.han, 0);
    return {
      isYakuman: true,
      yakuman,
      yaku: [],
      han: totalHan,
      score: computeScore(Math.min(totalHan, 26) >= 26 ? 26 : 13, ctx, totalHan >= 26 ? 2 : 1),
      yakumanMultiplier: totalHan >= 26 ? 2 : 1,
    };
  }

  // =================== 通常役 ===================
  const bestForm = win.forms[0]; // 簡易: 最初の分解を使用
  const isChiitoi = win.special === 'chiitoitsu';

  // 立直
  if (ctx.isDoubleRiichi) yaku.push({ name: 'ダブル立直', han: 2 });
  else if (ctx.isRiichi) yaku.push({ name: '立直', han: 1 });
  if (ctx.isIppatsu) yaku.push({ name: '一発', han: 1 });

  // 門前清自摸和
  if (ctx.isMenzen && ctx.isTsumo) yaku.push({ name: '門前清模和', han: 1 });

  // 海底・河底・嶺上・槍槓
  if (ctx.isHaitei) yaku.push({ name: '海底撈月', han: 1 });
  if (ctx.isHoutei) yaku.push({ name: '河底撈魚', han: 1 });
  if (ctx.isRinshan) yaku.push({ name: '嶺上開花', han: 1 });
  if (ctx.isChankan) yaku.push({ name: '槍槓', han: 1 });

  // 断ヤオ九 (喰いタンなし → 門前のみ有効)
  if (allTiles.every(t => !isTerminalOrHonor(t))) {
    if (ctx.isMenzen) yaku.push({ name: '断ヤオ', han: 1 });
  }

  // 役牌 (三元牌 & 自風 & 場風)
  if (allCounts[31] >= 3) yaku.push({ name: '役牌 白', han: 1 });
  if (allCounts[32] >= 3) yaku.push({ name: '役牌 發', han: 1 });
  if (allCounts[33] >= 3) yaku.push({ name: '役牌 中', han: 1 });
  const seatIdx = tileIndex(ctx.seatWind);
  const roundIdx = tileIndex(ctx.roundWind);
  if (allCounts[seatIdx] >= 3) yaku.push({ name: '門風牌', han: 1 });
  if (allCounts[roundIdx] >= 3 && roundIdx !== seatIdx) yaku.push({ name: '荘風牌', han: 1 });
  else if (allCounts[roundIdx] >= 3 && roundIdx === seatIdx) yaku.push({ name: '荘風牌', han: 1 });

  if (!isChiitoi && bestForm) {
    analyzeStandardYaku(bestForm, ctx, allCounts, allTiles, yaku);
  }

  // 七対子
  if (isChiitoi) yaku.push({ name: '七対子', han: 2 });

  // 混一色・清一色 (字牌含むか)
  const suitsUsed = new Set(allTiles.map(t => t[0]));
  const numSuits = [...suitsUsed].filter(s => s !== 'z');
  const hasHonor = suitsUsed.has('z');
  if (numSuits.length === 1) {
    if (!hasHonor) yaku.push({ name: '清一色', han: ctx.isMenzen ? 6 : 5 });
    else yaku.push({ name: '混一色', han: ctx.isMenzen ? 3 : 2 });
  }

  // 混老頭 (ヤオチュウのみ, 順子なし)
  if (allTiles.every(isTerminalOrHonor) && !isChiitoi) {
    yaku.push({ name: '混老頭', han: 2 });
  }

  // ---- ドラ (JAWS-UG牌含む) ----
  let doraHan = 0;
  for (const t of allTiles) if (isJawsTile(t)) doraHan++;
  doraHan += (ctx.dora || 0);

  // AWS特殊役 (Kinesushi/Docomo/セキュリティカン/AWSロボ) を通常役に加える
  if (ctx.awsYaku && ctx.awsYaku.length) {
    for (const ay of ctx.awsYaku) yaku.push({ name: ay.name, han: ay.han, isAws: true });
  }

  // 役があるか (ドラ・CDPのみでは和了不可 = PDF「CDPがない場合は0点、役満除く」)
  const hasRealYaku = yaku.length > 0;

  // CDP飜 (1CDPにつき+1飜)  ※PDF「CDPがある毎に1飜増える」
  const cdpHan = ctx.cdp || 0;

  let totalHan = yaku.reduce((a, y) => a + y.han, 0) + doraHan + cdpHan;

  if (doraHan > 0) yaku.push({ name: `ドラ${doraHan}`, han: doraHan, isDora: true });
  if (cdpHan > 0) {
    const cdpNames = ctx.cdpNames && ctx.cdpNames.length ? ctx.cdpNames : null;
    if (cdpNames) {
      for (const nm of cdpNames) yaku.push({ name: `CDP: ${nm}`, han: 1, isCdp: true });
    } else {
      yaku.push({ name: `CDP×${cdpHan}`, han: cdpHan, isCdp: true });
    }
  }

  // 役なし判定: PDF「CDPがない場合は点数は0点」→ 役(ドラ・CDP除く)が無ければ和了だが0点
  const noYaku = !hasRealYaku;

  return {
    isYakuman: false,
    yakuman: [],
    yaku,
    han: totalHan,
    noYaku,
    score: noYaku ? zeroScore() : computeScore(totalHan, ctx, 1),
  };
}

// 標準形の面子系役
function analyzeStandardYaku(form, ctx, allCounts, allTiles, yaku) {
  const sets = form.sets;
  const shuntsu = sets.filter(s => s.type === 'shuntsu');
  const kotsu = sets.filter(s => s.type === 'kotsu');
  const meldShuntsu = ctx.melds.filter(m => m.type === 'chi');
  const meldKotsu = ctx.melds.filter(m => m.type === 'pon' || m.type === 'ankan' || m.type === 'minkan');
  const allShuntsu = shuntsu.concat(meldShuntsu.map(m => ({ tiles: m.tiles.map(tileIndex) })));
  const totalKotsu = kotsu.length + meldKotsu.length;

  // 平和 (門前, 全順子, 雀頭が役牌でない) 簡易
  if (ctx.isMenzen && shuntsu.length === 4 && ctx.melds.length === 0) {
    const pairIsYakuhai = form.pair >= 31 || form.pair === tileIndex(ctx.seatWind) || form.pair === tileIndex(ctx.roundWind);
    if (!pairIsYakuhai) yaku.push({ name: '平和', han: 1 });
  }

  // 一盃口 / 二盃口 (門前, 同じ順子)
  if (ctx.isMenzen) {
    const seq = allShuntsu.map(s => s.tiles[0]).sort((a, b) => a - b);
    let iipeikou = 0;
    for (let i = 0; i < seq.length - 1; i++) {
      if (seq[i] === seq[i + 1]) { iipeikou++; i++; }
    }
    if (iipeikou === 2) yaku.push({ name: '二盃口', han: 3 });
    else if (iipeikou === 1) yaku.push({ name: '一盃口', han: 1 });
  }

  // 対々和
  if (totalKotsu === 4) yaku.push({ name: '対々和', han: 2 });

  // 三暗刻 (暗刻3つ)
  const ankou = kotsu.length + ctx.melds.filter(m => m.type === 'ankan').length;
  if (ankou === 3) yaku.push({ name: '三暗刻', han: 2 });

  // 三槓子
  const kanCount = ctx.melds.filter(m => m.type === 'ankan' || m.type === 'minkan').length;
  if (kanCount === 3) yaku.push({ name: '三槓子', han: 2 });

  // 三色同順
  const shuntsuStarts = allShuntsu.map(s => s.tiles[0]);
  for (const st of shuntsuStarts) {
    const nm = st % 9;
    if (st < 27) {
      const hasM = shuntsuStarts.some(x => x < 9 && x % 9 === nm);
      const hasP = shuntsuStarts.some(x => x >= 9 && x < 18 && x % 9 === nm);
      const hasS = shuntsuStarts.some(x => x >= 18 && x < 27 && x % 9 === nm);
      if (hasM && hasP && hasS) {
        yaku.push({ name: '三色同順', han: ctx.isMenzen ? 2 : 1 });
        break;
      }
    }
  }

  // 三色同刻
  const kotsuIdx = kotsu.map(s => s.tiles[0]).concat(meldKotsu.map(m => tileIndex(m.tiles[0])));
  for (const k of kotsuIdx) {
    if (k < 27) {
      const nm = k % 9;
      const hasM = kotsuIdx.some(x => x < 9 && x % 9 === nm);
      const hasP = kotsuIdx.some(x => x >= 9 && x < 18 && x % 9 === nm);
      const hasS = kotsuIdx.some(x => x >= 18 && x < 27 && x % 9 === nm);
      if (hasM && hasP && hasS) { yaku.push({ name: '三色同刻', han: 2 }); break; }
    }
  }

  // 一気通貫 (同スート 123 456 789)
  for (const base of [0, 9, 18]) {
    const has123 = shuntsuStarts.includes(base);
    const has456 = shuntsuStarts.includes(base + 3);
    const has789 = shuntsuStarts.includes(base + 6);
    if (has123 && has456 && has789) {
      yaku.push({ name: '一気通貫', han: ctx.isMenzen ? 2 : 1 });
      break;
    }
  }

  // 全帯么九 / 純全帯么九
  const allSetsHaveTerminal = sets.concat(
    ctx.melds.map(m => ({ type: m.type === 'chi' ? 'shuntsu' : 'kotsu', tiles: m.tiles.map(tileIndex) }))
  ).every(s => s.tiles.some(t => {
    const id = indexToId(t);
    return isTerminalOrHonor(id);
  }));
  const pairTerminal = isTerminalOrHonor(indexToId(form.pair));
  if (allSetsHaveTerminal && pairTerminal) {
    const hasHonorInHand = allTiles.some(isHonor);
    if (hasHonorInHand) yaku.push({ name: '混全帯么九', han: ctx.isMenzen ? 2 : 1 });
    else yaku.push({ name: '純全帯么九', han: ctx.isMenzen ? 3 : 2 });
  }

  // 小三元
  const dCounts = [allCounts[31], allCounts[32], allCounts[33]];
  if (dCounts.filter(x => x >= 3).length === 2 && dCounts.filter(x => x === 2).length === 1) {
    yaku.push({ name: '小三元', han: 2 });
  }
}

function zeroScore() {
  return { total: 0, payments: {}, note: '役なし(0点)' };
}

// 点数計算 (符計算なし, han から表引き)
function computeScore(han, ctx, yakumanMult = 1) {
  const isOya = (ctx.seatWind === 'z1'); // 東=親
  let base;
  if (yakumanMult >= 1 && han >= 13) {
    base = { ...YAKUMAN_SCORE };
    // 役満倍数
    if (yakumanMult > 1) {
      base = {
        koRon: YAKUMAN_SCORE.koRon * yakumanMult,
        koTsumoKo: YAKUMAN_SCORE.koTsumoKo * yakumanMult,
        koTsumoOya: YAKUMAN_SCORE.koTsumoOya * yakumanMult,
        oyaRon: YAKUMAN_SCORE.oyaRon * yakumanMult,
        oyaTsumo: YAKUMAN_SCORE.oyaTsumo * yakumanMult,
      };
    }
  } else {
    base = scoreForHan(han);
  }

  if (ctx.isTsumo) {
    if (isOya) {
      return { total: base.oyaTsumo * 3, each: base.oyaTsumo, isOya, isTsumo: true };
    } else {
      return { total: base.koTsumoOya + base.koTsumoKo * 2, fromOya: base.koTsumoOya, fromKo: base.koTsumoKo, isOya, isTsumo: true };
    }
  } else {
    const val = isOya ? base.oyaRon : base.koRon;
    return { total: val, ron: val, isOya, isTsumo: false };
  }
}
