/* =====================================================================
 * game.js — ゲーム進行エンジン (東風戦・4人打ち)
 *
 * プレイヤー0 = 人間(下家=手前), 1..3 = CPU
 * 席: 0=東(親), 1=南, 2=西, 3=北  (東風戦・親の連荘なし)
 * ===================================================================== */

const SEAT_WINDS = ['z1', 'z2', 'z3', 'z4']; // 東南西北

class Player {
  constructor(index, isHuman) {
    this.index = index;
    this.isHuman = isHuman;
    this.hand = [];      // 手牌(門前)
    this.melds = [];     // 副露 [{type, tiles:[id], from}]
    this.discards = [];  // 河
    this.score = 25000;
    this.riichi = false;
    this.doubleRiichi = false;
    this.ippatsu = false;
    this.seatWind = SEAT_WINDS[index];
    this.drawnTile = null; // ツモ牌
  }
  get isOya() { return this.seatWind === 'z1'; }
  get isMenzen() { return this.melds.every(m => m.type === 'ankan'); }
  fullHand() {
    return this.hand.concat(this.drawnTile ? [this.drawnTile] : []);
  }
}

class Game {
  constructor(ui) {
    this.ui = ui;
    this.players = [];
    this.wall = [];
    this.deadWall = [];
    this.doraIndicators = [];
    this.gameCount = 0;    // 何局目 (0-based)
    this.maxGames = 4;     // 東風=最大4局(親交代)
    this.turnCount = 0;    // ツモ回数 (18回で流局)
    this.current = 0;      // 手番プレイヤー
    this.phase = 'idle';
    this.lastDiscard = null;   // {tile, from}
    this.pendingCalls = null;
    this.kyotaku = 0;          // 供託リーチ棒(1000点/本)。和了者が総取り、流局で持ち越し
    this.log = [];
  }

  addLog(msg) {
    this.log.push(msg);
    if (this.ui) this.ui.appendLog(msg);
  }

  startMatch() {
    this.players = [
      new Player(0, true),
      new Player(1, false),
      new Player(2, false),
      new Player(3, false),
    ];
    this.gameCount = 0;
    this.startHand();
  }

  // 1局開始
  startHand() {
    // 席替え: 東風戦・親交代 (局ごとに風をローテート)
    this.players.forEach((p, i) => {
      const seatIdx = (i - this.gameCount + 4) % 4;
      p.seatWind = SEAT_WINDS[seatIdx];
      p.hand = [];
      p.melds = [];
      p.discards = [];
      p.riichi = false;
      p.doubleRiichi = false;
      p.ippatsu = false;
      p.drawnTile = null;
    });

    this.wall = buildWall();
    // 王牌14枚(ドラ表示+嶺上)
    this.deadWall = this.wall.splice(0, 14);
    this.doraIndicators = [this.deadWall[4]]; // 1枚めくる
    this.kanCount = 0;

    // 配牌 13枚ずつ
    for (let r = 0; r < 13; r++) {
      for (const p of this.players) p.hand.push(this.wall.shift());
    }
    this.players.forEach(p => p.hand = sortHand(p.hand));

    this.turnCount = 0;
    this.roundWind = 'z1'; // 東風
    // 親(東)から
    this.current = this.players.findIndex(p => p.seatWind === 'z1');
    this.firstGoAround = true;
    this.phase = 'play';

    this.addLog(`===== ${this.gameCount + 1}局目 開始 (親: プレイヤー${this.current === 0 ? 'あなた' : this.current}) =====`);
    if (this.ui) this.ui.render();

    this.doTurn(true);
  }

  currentDoraTiles() {
    // ドラ = 表示牌の次の牌 + JAWS-UG牌(風牌は常時ドラ)
    return this.doraIndicators.map(ind => nextDora(ind));
  }

  countDora(tiles) {
    const doraTiles = this.currentDoraTiles();
    let n = 0;
    for (const t of tiles) {
      for (const d of doraTiles) if (t === d) n++;
    }
    return n;
  }

  // 手番処理
  doTurn(isDraw) {
    if (this.phase !== 'play') return;
    const p = this.players[this.current];

    if (isDraw) {
      if (this.wall.length === 0 || this.turnCount >= 18 * 4) {
        return this.ryuukyoku();
      }
      const tile = this.wall.shift();
      p.drawnTile = tile;
      this.turnCount++;
      this.addLog(`${this.pname(this.current)} ツモ`);
    }

    if (p.isHuman) {
      this.phase = 'human-turn';
      if (this.ui) this.ui.onHumanTurn();
    } else {
      // CPU 思考
      setTimeout(() => this.cpuTurn(), 350);
    }
  }

  pname(i) { return i === 0 ? 'あなた' : `CPU${i}`; }

  // 人間: ツモ和了チェック用
  canTsumo(p) {
    const ctx = this.buildCtx(p, p.drawnTile, true);
    const res = judgeYaku(ctx);
    return res && res.win !== false && !res.noYaku;
  }

  // 人間: 打牌
  humanDiscard(tile) {
    const p = this.players[0];
    this.discardTile(p, tile);
  }

  discardTile(p, tile) {
    // drawnTile を手牌に統合してから捨てる
    if (p.drawnTile) {
      p.hand.push(p.drawnTile);
      p.drawnTile = null;
    }
    const idx = p.hand.indexOf(tile);
    if (idx >= 0) p.hand.splice(idx, 1);
    p.hand = sortHand(p.hand);
    p.discards.push(tile);
    p.ippatsu = false;
    this.lastDiscard = { tile, from: p.index };
    this.addLog(`${this.pname(p.index)} 打 ${this.tileName(tile)}`);
    if (this.ui) this.ui.render();

    // 他家のロン/ポン/カン/チェックへ
    this.phase = 'call-check';
    this.checkCalls(tile, p.index);
  }

  tileName(id) {
    const f = tileFace(id);
    const lbl = tileLabel(id);
    return `${SUIT_THEME[id[0]].name.slice(0,0)}${f}(${lbl})`;
  }

  // 鳴き・ロンの可能性をチェック
  checkCalls(tile, fromIdx) {
    const opportunities = [];
    for (let i = 0; i < 4; i++) {
      if (i === fromIdx) continue;
      const p = this.players[i];
      // ロン
      const testHand = p.hand.concat([tile]);
      const ctx = this.buildCtx(p, tile, false, testHand);
      const res = judgeYaku(ctx);
      if (res && res.noYaku !== true && res.win !== false) {
        // フリテン簡易チェック(自分の河に待ち牌があるか)
        if (!this.isFuriten(p, tile)) {
          opportunities.push({ type: 'ron', player: i, tile, res });
        }
      }
      // ポン・カン(人間のみUI, CPUは思考で)
      const cnt = p.hand.filter(t => t === tile).length;
      if (cnt >= 2 && !p.riichi) opportunities.push({ type: 'pon', player: i, tile });
      if (cnt >= 3 && !p.riichi) opportunities.push({ type: 'minkan', player: i, tile });
      // チー(下家のみ)
      if (i === (fromIdx + 1) % 4 && !p.riichi && tile[0] !== 'z') {
        const chis = this.chiPatterns(p.hand, tile);
        if (chis.length) opportunities.push({ type: 'chi', player: i, tile, patterns: chis });
      }
    }

    // 人間のロン/鳴き機会があればUIへ
    const humanOpp = opportunities.filter(o => o.player === 0);
    if (humanOpp.length > 0) {
      this.pendingCalls = { tile, fromIdx, opportunities };
      if (this.ui) this.ui.onCallOpportunity(humanOpp);
      return;
    }

    // CPUのロン優先処理
    const cpuRon = opportunities.find(o => o.type === 'ron');
    if (cpuRon) {
      return this.declareWin(cpuRon.player, tile, false, cpuRon.res);
    }
    // CPUのポン/カン(簡易: たまに鳴く)
    const cpuPon = opportunities.find(o => (o.type === 'pon' || o.type === 'minkan'));
    if (cpuPon && this.cpuShouldCall(cpuPon)) {
      return this.executeCall(cpuPon.player, cpuPon.type, tile, fromIdx);
    }

    this.advanceTurn();
  }

  isFuriten(p, tile) {
    const waits = waitingTiles(p.hand, p.melds);
    return p.discards.some(d => waits.includes(d));
  }

  chiPatterns(hand, tile) {
    if (tile[0] === 'z') return [];
    const { suit, num } = parseTile(tile);
    const has = n => hand.includes(suit + n);
    const pats = [];
    if (num >= 3 && has(num - 2) && has(num - 1)) pats.push([suit + (num - 2), suit + (num - 1)]);
    if (num >= 2 && num <= 8 && has(num - 1) && has(num + 1)) pats.push([suit + (num - 1), suit + (num + 1)]);
    if (num <= 7 && has(num + 1) && has(num + 2)) pats.push([suit + (num + 1), suit + (num + 2)]);
    return pats;
  }

  cpuShouldCall(opp) {
    // 簡易AI: 役牌ポンは高確率, それ以外は低確率
    const tile = opp.tile;
    if (isDragon(tile)) return Math.random() < 0.85;
    if (isJawsTile(tile)) return Math.random() < 0.3;
    return Math.random() < 0.15;
  }

  executeCall(playerIdx, type, tile, fromIdx) {
    const p = this.players[playerIdx];
    // 一発消し
    this.players.forEach(pp => pp.ippatsu = false);
    if (type === 'pon') {
      for (let k = 0; k < 2; k++) p.hand.splice(p.hand.indexOf(tile), 1);
      p.melds.push({ type: 'pon', tiles: [tile, tile, tile], from: fromIdx });
      this.addLog(`${this.pname(playerIdx)} ポン ${this.tileName(tile)}`);
    } else if (type === 'minkan') {
      for (let k = 0; k < 3; k++) p.hand.splice(p.hand.indexOf(tile), 1);
      p.melds.push({ type: 'minkan', tiles: [tile, tile, tile, tile], from: fromIdx });
      this.addLog(`${this.pname(playerIdx)} カン ${this.tileName(tile)}`);
      this.revealNewDora();
      // 嶺上ツモ
      p.drawnTile = this.deadWall.pop();
      this.current = playerIdx;
      p.hand = sortHand(p.hand);
      if (this.ui) this.ui.render();
      this.rinshanFlag = true;
      return this.afterCallTurn(playerIdx);
    }
    // 河から取り除く
    const fromP = this.players[fromIdx];
    // (視覚的にはそのまま、簡易実装では河に残す)
    p.hand = sortHand(p.hand);
    this.current = playerIdx;
    if (this.ui) this.ui.render();
    this.afterCallTurn(playerIdx);
  }

  executeChi(playerIdx, tile, pattern, fromIdx) {
    const p = this.players[playerIdx];
    this.players.forEach(pp => pp.ippatsu = false);
    for (const t of pattern) p.hand.splice(p.hand.indexOf(t), 1);
    p.melds.push({ type: 'chi', tiles: sortHand([tile, ...pattern]), from: fromIdx });
    this.addLog(`${this.pname(playerIdx)} チー ${this.tileName(tile)}`);
    p.hand = sortHand(p.hand);
    this.current = playerIdx;
    if (this.ui) this.ui.render();
    this.afterCallTurn(playerIdx);
  }

  // 鳴いた後は打牌フェーズ(ツモなし)
  afterCallTurn(playerIdx) {
    this.phase = 'play';
    const p = this.players[playerIdx];
    if (p.isHuman) {
      this.phase = 'human-turn';
      if (this.ui) this.ui.onHumanTurn();
    } else {
      setTimeout(() => this.cpuDiscardOnly(), 350);
    }
  }

  advanceTurn() {
    this.pendingCalls = null;
    this.firstGoAround = this.firstGoAround && (this.current !== this.players.findIndex(p=>p.seatWind==='z4'));
    this.current = (this.current + 1) % 4;
    this.phase = 'play';
    this.doTurn(true);
  }

  // ------------- CPU AI -------------
  cpuTurn() {
    if (this.phase !== 'play' && this.phase !== 'human-turn') { /* continue */ }
    const p = this.players[this.current];
    // ツモ和了?
    if (p.drawnTile) {
      const ctx = this.buildCtx(p, p.drawnTile, true);
      const res = judgeYaku(ctx);
      if (res && res.noYaku !== true && res.win !== false) {
        // リーチ済み or 役ありならツモ
        if (p.riichi || res.han >= 1) {
          return this.declareWin(this.current, p.drawnTile, true, res);
        }
      }
    }
    // リーチ済みなら手変えしない(ツモ切り)
    if (p.riichi) {
      return this.discardTile(p, p.drawnTile);
    }
    // 門前でリーチ可能(ツモ牌込みでテンパイになる打牌がある)なら宣言
    if (this.canDeclareRiichi(p)) {
      const okTiles = this.riichiDiscardTiles(p);
      // 宣言牌: テンパイを保てる牌のうち不要牌を選ぶ(簡易: 最後の候補)
      const discard = this.cpuChooseRiichiDiscard(p, okTiles);
      p.riichi = true;
      if (this.firstGoAround) p.doubleRiichi = true;
      p.ippatsu = true;
      p.score -= 1000;
      this.kyotaku += 1000;
      this.addLog(`${this.pname(this.current)} リーチ!`);
      if (this.ui) this.ui.render();
      return this.discardTile(p, discard);
    }
    // カン(暗槓)可能なら簡易スキップ
    this.cpuDiscardOnly();
  }

  // CPUのリーチ宣言牌選択: テンパイ維持牌の中から最も不要な牌を選ぶ
  cpuChooseRiichiDiscard(p, okTiles) {
    let best = okTiles[0], bestScore = -Infinity;
    const full = p.fullHand();
    for (const t of okTiles) {
      let score = 0;
      if (isHonor(t) && full.filter(x => x === t).length === 1 && !isJawsTile(t)) score += 5;
      if (isTerminal(t)) score += 1;
      if (isJawsTile(t)) score -= 3;
      score += Math.random() * 0.5;
      if (score > bestScore) { bestScore = score; best = t; }
    }
    return best;
  }

  cpuDiscardOnly() {
    const p = this.players[this.current];
    const discard = this.cpuChooseDiscard(p);
    this.discardTile(p, discard);
  }

  cpuChooseDiscard(p) {
    const full = p.fullHand();
    // 効率簡易: 孤立字牌 > 端牌 > 中張牌 の順に切る。テンパイ維持を優先。
    // 各牌を切ったときにテンパイ or シャンテン数が最小になるものを残す
    let best = null, bestScore = -Infinity;
    for (const t of new Set(full)) {
      const rest = full.slice();
      rest.splice(rest.indexOf(t), 1);
      const sh = this.shantenApprox(rest, p.melds);
      // 危険度(相手リーチ)無視の簡易評価
      let score = -sh * 10;
      // 孤立字牌は切りやすく
      if (isHonor(t) && full.filter(x => x === t).length === 1 && !isJawsTile(t)) score += 5;
      if (isTerminal(t)) score += 1;
      if (isJawsTile(t)) score -= 3; // ドラは残す
      if (isDragon(t) && full.filter(x=>x===t).length>=2) score -= 3;
      score += Math.random() * 0.5;
      if (score > bestScore) { bestScore = score; best = t; }
    }
    return best || full[full.length - 1];
  }

  // シャンテン数の粗い近似(標準形のみ)
  shantenApprox(tiles, melds) {
    const counts = toCounts(tiles);
    let best = 8;
    const meldCount = melds.length;
    // 全雀頭候補で面子最大化を貪欲評価
    const rec = (c, sets, pair, start) => {
      let i = start;
      while (i < 34 && c[i] === 0) i++;
      if (i >= 34) {
        const needed = 4 - meldCount;
        const shanten = (needed - sets) * 2 - (pair ? 1 : 0) - partials(c);
        best = Math.min(best, Math.max(-1, shanten));
        return;
      }
      // 刻子
      if (c[i] >= 3) { c[i]-=3; rec(c, sets+1, pair, i); c[i]+=3; }
      // 順子
      if (i < 27 && i%9<=6 && c[i+1]>0 && c[i+2]>0) { c[i]--;c[i+1]--;c[i+2]--; rec(c, sets+1, pair, i); c[i]++;c[i+1]++;c[i+2]++; }
      // 雀頭
      if (!pair && c[i] >= 2) { c[i]-=2; rec(c, sets, true, i); c[i]+=2; }
      // スキップ
      c[i]--; rec(c, sets, pair, i); c[i]++;
    };
    const partials = (c) => 0;
    try { rec(counts.slice(), 0, false, 0); } catch(e) {}
    return Math.max(0, best);
  }

  // ------------- 和了 -------------
  buildCtx(p, winTile, isTsumo, overrideHand) {
    const concealed = overrideHand ? overrideHand.slice() : p.fullHand().slice();
    const dora = this.countDora(concealed.concat(p.melds.flatMap(m => m.tiles)));
    const aws = detectAwsYaku(concealed, p.melds); // aws.js
    return {
      concealed,
      melds: p.melds,
      winTile,
      isTsumo,
      isRiichi: p.riichi && !p.doubleRiichi,
      isDoubleRiichi: p.doubleRiichi,
      isIppatsu: p.ippatsu,
      isMenzen: p.isMenzen,
      seatWind: p.seatWind,
      roundWind: this.roundWind,
      isRinshan: !!this.rinshanFlag && isTsumo,
      isHaitei: isTsumo && this.wall.length === 0,
      isHoutei: !isTsumo && this.wall.length === 0,
      isChankan: false,
      isTenho: false,
      isChiho: false,
      dora,
      cdp: aws.cdp || 0,
      cdpNames: aws.cdpNames || [],
      awsYakuman: aws.yakuman || [],
      awsYaku: aws.yaku || [],
    };
  }

  declareWin(playerIdx, tile, isTsumo, res) {
    this.phase = 'result';
    const p = this.players[playerIdx];
    if (isTsumo && p.drawnTile) { p.hand.push(p.drawnTile); p.drawnTile = null; }
    else if (!isTsumo) { p.hand.push(tile); }
    p.hand = sortHand(p.hand);

    // 点数移動
    const score = res.score;
    const payments = this.applyScore(playerIdx, isTsumo, score);
    this.rinshanFlag = false;

    // 供託リーチ棒を和了者が総取り
    if (this.kyotaku > 0 && score.total > 0) {
      p.score += this.kyotaku;
      this.addLog(`供託 ${this.kyotaku}点 を ${this.pname(playerIdx)} が回収`);
      this.kyotaku = 0;
    }

    this.addLog(`🎉 ${this.pname(playerIdx)} ${isTsumo ? 'ツモ' : 'ロン'}和了! ${res.han}飜 ${score.total}点`);
    if (this.ui) this.ui.onWin(playerIdx, tile, isTsumo, res, payments);
  }

  applyScore(winnerIdx, isTsumo, score) {
    const winner = this.players[winnerIdx];
    const payments = [];
    if (score.total === 0) return payments;
    if (isTsumo) {
      for (let i = 0; i < 4; i++) {
        if (i === winnerIdx) continue;
        const pay = winner.isOya ? score.each : (this.players[i].isOya ? score.fromOya : score.fromKo);
        this.players[i].score -= pay;
        winner.score += pay;
        payments.push({ from: i, amount: pay });
      }
    } else {
      const loser = this.lastDiscard.from;
      this.players[loser].score -= score.total;
      winner.score += score.total;
      payments.push({ from: loser, amount: score.total });
    }
    return payments;
  }

  ryuukyoku() {
    this.phase = 'result';
    this.rinshanFlag = false;
    // テンパイ者判定・ノーテン罰符(簡易: 3000点山分け)
    const tenpaiPlayers = [];
    for (const p of this.players) {
      if (isTenpai(p.hand.concat(p.drawnTile ? [p.drawnTile] : []).slice(0, 13 - p.melds.length * 0), p.melds) ||
          isTenpai(p.hand, p.melds)) {
        tenpaiPlayers.push(p.index);
      }
    }
    const nt = 4 - tenpaiPlayers.length;
    if (tenpaiPlayers.length > 0 && nt > 0) {
      const gain = Math.floor(3000 / tenpaiPlayers.length);
      const loss = Math.floor(3000 / nt);
      this.players.forEach(p => {
        if (tenpaiPlayers.includes(p.index)) p.score += gain;
        else p.score -= loss;
      });
    }
    this.addLog(`--- 流局 (テンパイ: ${tenpaiPlayers.map(i=>this.pname(i)).join(', ') || 'なし'}) ---`);
    if (this.ui) this.ui.onRyuukyoku(tenpaiPlayers);
  }

  // 次局へ or 終了
  nextHand() {
    // 誰か飛んだら終了
    if (this.players.some(p => p.score < 0)) {
      return this.endMatch('トビ終了');
    }
    this.gameCount++;
    if (this.gameCount >= this.maxGames) {
      return this.endMatch('東風戦終了');
    }
    this.startHand();
  }

  endMatch(reason) {
    this.phase = 'ended';
    const ranking = this.players
      .map(p => ({ idx: p.index, score: p.score }))
      .sort((a, b) => b.score - a.score);
    this.addLog(`===== ${reason} =====`);
    if (this.ui) this.ui.onMatchEnd(ranking, reason);
  }

  revealNewDora() {
    this.kanCount = (this.kanCount || 0) + 1;
    const ind = this.deadWall[4 + this.kanCount];
    if (ind) { this.doraIndicators.push(ind); }
  }

  // リーチ可能か: 14枚(手牌+ツモ)から1枚切ってテンパイになる打牌が存在するか
  canDeclareRiichi(p) {
    if (!p.isMenzen || p.riichi || p.score < 1000) return false;
    return this.riichiDiscardTiles(p).length > 0;
  }

  // リーチ宣言時に「切れる牌」= 切った後にテンパイが保たれる牌の一覧
  riichiDiscardTiles(p) {
    const full = p.fullHand();
    const okTiles = [];
    for (const t of new Set(full)) {
      const rest = full.slice();
      rest.splice(rest.indexOf(t), 1);
      if (isTenpai(rest, p.melds)) okTiles.push(t);
    }
    return okTiles;
  }

  // 人間リーチ宣言(宣言のみ。実際の打牌は discardTile 側で確定)
  humanRiichi() {
    const p = this.players[0];
    if (this.canDeclareRiichi(p)) {
      p.riichi = true;
      if (this.firstGoAround) p.doubleRiichi = true;
      p.ippatsu = true;
      p.score -= 1000;
      this.kyotaku += 1000;
      this.addLog('あなた リーチ!');
      return true;
    }
    return false;
  }
}

// ドラ表示牌 -> ドラ本体
function nextDora(indicator) {
  const { suit, num } = parseTile(indicator);
  if (suit === 'z') {
    if (num <= 4) return 'z' + (num % 4 + 1);      // 東南西北 -> 東
    return 'z' + (num === 7 ? 5 : num + 1);         // 白發中 -> 白
  }
  return suit + (num === 9 ? 1 : num + 1);
}
