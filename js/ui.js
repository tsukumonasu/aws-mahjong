/* =====================================================================
 * ui.js — 画面描画 & ユーザー操作
 * ===================================================================== */

class UI {
  constructor() {
    this.game = null;
    this.selectedTile = null;
    this.el = {
      board: document.getElementById('board'),
      hand: document.getElementById('hand'),
      info: document.getElementById('info'),
      log: document.getElementById('log'),
      actions: document.getElementById('actions'),
      dora: document.getElementById('dora'),
      overlay: document.getElementById('overlay'),
    };
  }

  attach(game) { this.game = game; }

  // ---- 牌 DOM 生成 ----
  tileEl(id, opts = {}) {
    const d = document.createElement('div');
    d.className = `tile ${SUIT_THEME[id[0]].cls}`;
    if (isJawsTile(id)) d.classList.add('dora-tile');
    const face = document.createElement('div');
    face.className = 'tile-face';
    face.textContent = tileFace(id);
    const lbl = document.createElement('div');
    lbl.className = 'tile-label';
    lbl.textContent = tileLabel(id);
    d.appendChild(face);
    d.appendChild(lbl);
    if (opts.small) d.classList.add('tile-small');
    if (opts.back) { d.classList.add('tile-back'); d.innerHTML = '<div class="tile-logo">AWS</div>'; }
    return d;
  }

  render() {
    if (!this.game) return;
    this.renderInfo();
    this.renderDora();
    this.renderOpponents();
    this.renderHand();
  }

  renderInfo() {
    const g = this.game;
    const seat = ['東', '南', '西', '北'];
    const rows = g.players.map((p, i) => {
      const windIdx = SEAT_WINDS.indexOf(p.seatWind);
      const oya = p.isOya ? ' 🀫親' : '';
      const name = i === 0 ? 'あなた' : `CPU${i}`;
      const riichi = p.riichi ? ' <span class="riichi-badge">リーチ</span>' : '';
      return `<div class="score-row ${g.current===i?'is-turn':''}">
        <span class="wind">${seat[windIdx]}</span>
        <span class="pname">${name}${oya}</span>
        <span class="score">${p.score}</span>${riichi}
      </div>`;
    }).join('');
    this.el.info.innerHTML = `
      <div class="round-info">東風戦 ${g.gameCount + 1}/${g.maxGames}局　残り山:${g.wall.length}枚${g.kyotaku > 0 ? ' ・供託' + (g.kyotaku/1000) + '本' : ''}</div>
      ${rows}`;
  }

  renderDora() {
    this.el.dora.innerHTML = '<span class="dora-label">ドラ表示</span>';
    for (const ind of this.game.doraIndicators) {
      this.el.dora.appendChild(this.tileEl(ind, { small: true }));
    }
    const jaws = document.createElement('span');
    jaws.className = 'dora-note';
    jaws.textContent = '※JAWS-UG牌(東南西北)は常時ドラ';
    this.el.dora.appendChild(jaws);
  }

  renderOpponents() {
    this.el.board.innerHTML = '';
    const g = this.game;
    for (let i = 1; i < 4; i++) {
      const p = g.players[i];
      const wrap = document.createElement('div');
      wrap.className = `opponent opp-${i}`;
      // 裏向き手牌
      const handRow = document.createElement('div');
      handRow.className = 'opp-hand';
      for (let k = 0; k < p.hand.length; k++) {
        handRow.appendChild(this.tileEl('m1', { small: true, back: true }));
      }
      // 副露
      for (const m of p.melds) {
        for (const t of m.tiles) handRow.appendChild(this.tileEl(t, { small: true }));
      }
      // 河
      const river = document.createElement('div');
      river.className = 'opp-river';
      for (const t of p.discards) river.appendChild(this.tileEl(t, { small: true }));

      const label = document.createElement('div');
      label.className = 'opp-label';
      label.textContent = `CPU${i}`;
      wrap.appendChild(label);
      wrap.appendChild(handRow);
      wrap.appendChild(river);
      this.el.board.appendChild(wrap);
    }
    // 自分の河
    const me = g.players[0];
    const myRiver = document.createElement('div');
    myRiver.className = 'my-river';
    for (const t of me.discards) myRiver.appendChild(this.tileEl(t, { small: true }));
    this.el.board.appendChild(myRiver);
  }

  renderHand() {
    const g = this.game;
    const me = g.players[0];
    this.el.hand.innerHTML = '';
    // 副露表示
    for (const m of me.melds) {
      const mw = document.createElement('div');
      mw.className = 'my-meld';
      for (const t of m.tiles) mw.appendChild(this.tileEl(t));
      this.el.hand.appendChild(mw);
    }
    const handWrap = document.createElement('div');
    handWrap.className = 'my-hand-tiles';
    const inRiichiMode = this.riichiMode && this.riichiTiles;
    const sorted = sortHand(me.hand);
    for (const t of sorted) {
      const te = this.tileEl(t);
      te.classList.add('clickable');
      if (inRiichiMode) {
        if (this.riichiTiles.includes(t)) te.classList.add('riichi-selectable');
        else te.classList.add('riichi-disabled');
      }
      te.onclick = () => this.onTileClick(t, te);
      handWrap.appendChild(te);
    }
    // ツモ牌は少し離して表示
    if (me.drawnTile) {
      const te = this.tileEl(me.drawnTile);
      te.classList.add('clickable', 'drawn');
      if (inRiichiMode) {
        if (this.riichiTiles.includes(me.drawnTile)) te.classList.add('riichi-selectable');
        else te.classList.add('riichi-disabled');
      }
      te.onclick = () => this.onTileClick(me.drawnTile, te);
      handWrap.appendChild(te);
    }
    this.el.hand.appendChild(handWrap);
  }

  onTileClick(tile, elem) {
    if (this.game.phase !== 'human-turn') return;

    // リーチ宣言モード: テンパイを保てる牌のみ切れる。切ると同時にリーチ成立
    if (this.riichiMode) {
      if (!this.riichiTiles.includes(tile)) return; // 不可牌は無視
      this.game.humanRiichi();      // リーチ宣言(点棒・フラグ処理)
      this.riichiMode = false;
      this.riichiTiles = null;
      this.selectedTile = null;
      this.clearActions();
      this.game.humanDiscard(tile); // 宣言牌を打牌
      return;
    }

    // 通常: 選択 -> 再クリックで打牌
    if (this.selectedTile === tile && this._lastElem === elem) {
      this.game.humanDiscard(tile);
      this.selectedTile = null;
      this.clearActions();
    } else {
      document.querySelectorAll('.tile.selected').forEach(e => e.classList.remove('selected'));
      elem.classList.add('selected');
      this.selectedTile = tile;
      this._lastElem = elem;
    }
  }

  onHumanTurn() {
    this.render();
    this.clearActions();
    const me = this.game.players[0];
    const btns = [];
    // ツモ和了
    if (me.drawnTile && this.game.canTsumo(me)) {
      btns.push(this.actionBtn('ツモ', 'win-btn', () => {
        const ctx = this.game.buildCtx(me, me.drawnTile, true);
        const res = judgeYaku(ctx);
        this.game.declareWin(0, me.drawnTile, true, res);
      }));
    }
    // リーチ (14枚から1枚切ってテンパイになる打牌があれば宣言可能)
    if (this.game.canDeclareRiichi(me)) {
      btns.push(this.actionBtn('リーチ', 'riichi-btn', () => {
        // 宣言モードに入る。テンパイを保てる牌だけ選択可能にする
        this.riichiMode = true;
        this.riichiTiles = this.game.riichiDiscardTiles(me);
        this.render();
        this.clearActions();
        const hint = document.createElement('span');
        hint.className = 'turn-hint';
        hint.textContent = 'リーチ宣言牌を選んでください(光っている牌のみ)';
        this.el.actions.appendChild(hint);
        // 宣言取り消しボタン
        this.el.actions.appendChild(this.actionBtn('キャンセル', 'skip-btn', () => {
          this.riichiMode = false;
          this.riichiTiles = null;
          this.onHumanTurn();
        }));
      }));
    }
    // 暗槓
    const kanTile = this.canAnkan(me);
    if (kanTile) {
      btns.push(this.actionBtn('カン', 'kan-btn', () => this.doAnkan(kanTile)));
    }
    const hint = document.createElement('span');
    hint.className = 'turn-hint';
    hint.textContent = '牌をクリック→もう一度クリックで打牌';
    btns.forEach(b => this.el.actions.appendChild(b));
    this.el.actions.appendChild(hint);
  }

  canAnkan(p) {
    const full = p.fullHand();
    const counts = {};
    for (const t of full) counts[t] = (counts[t] || 0) + 1;
    for (const [t, c] of Object.entries(counts)) if (c === 4) return t;
    return null;
  }

  doAnkan(tile) {
    const g = this.game, p = g.players[0];
    if (p.drawnTile) { p.hand.push(p.drawnTile); p.drawnTile = null; }
    for (let k = 0; k < 4; k++) p.hand.splice(p.hand.indexOf(tile), 1);
    p.melds.push({ type: 'ankan', tiles: [tile, tile, tile, tile], from: 0 });
    g.revealNewDora();
    p.drawnTile = g.deadWall.pop();
    g.rinshanFlag = true;
    p.hand = sortHand(p.hand);
    g.addLog(`あなた 暗槓 ${g.tileName(tile)}`);
    this.onHumanTurn();
  }

  onCallOpportunity(opps) {
    this.clearActions();
    const g = this.game;
    for (const o of opps) {
      if (o.type === 'ron') {
        this.el.actions.appendChild(this.actionBtn('ロン', 'win-btn', () => {
          g.declareWin(0, o.tile, false, o.res);
        }));
      } else if (o.type === 'pon') {
        this.el.actions.appendChild(this.actionBtn('ポン', 'call-btn', () => {
          g.executeCall(0, 'pon', o.tile, g.pendingCalls.fromIdx);
        }));
      } else if (o.type === 'minkan') {
        this.el.actions.appendChild(this.actionBtn('カン', 'call-btn', () => {
          g.executeCall(0, 'minkan', o.tile, g.pendingCalls.fromIdx);
        }));
      } else if (o.type === 'chi') {
        o.patterns.forEach((pat, i) => {
          this.el.actions.appendChild(this.actionBtn(`チー${o.patterns.length>1?(i+1):''}`, 'call-btn', () => {
            g.executeChi(0, o.tile, pat, g.pendingCalls.fromIdx);
          }));
        });
      }
    }
    this.el.actions.appendChild(this.actionBtn('スキップ', 'skip-btn', () => {
      this.clearActions();
      this.resolveSkip();
    }));
  }

  resolveSkip() {
    const g = this.game;
    const opps = g.pendingCalls.opportunities.filter(o => o.player !== 0);
    const cpuRon = opps.find(o => o.type === 'ron');
    if (cpuRon) return g.declareWin(cpuRon.player, cpuRon.tile, false, cpuRon.res);
    const cpuPon = opps.find(o => (o.type === 'pon' || o.type === 'minkan'));
    if (cpuPon && g.cpuShouldCall(cpuPon)) return g.executeCall(cpuPon.player, cpuPon.type, cpuPon.tile, g.pendingCalls.fromIdx);
    g.advanceTurn();
  }

  actionBtn(text, cls, fn) {
    const b = document.createElement('button');
    b.className = `action-btn ${cls}`;
    b.textContent = text;
    b.onclick = fn;
    return b;
  }

  clearActions() { this.el.actions.innerHTML = ''; }

  appendLog(msg) {
    const d = document.createElement('div');
    d.className = 'log-line';
    d.textContent = msg;
    this.el.log.appendChild(d);
    this.el.log.scrollTop = this.el.log.scrollHeight;
  }

  // ---- 結果表示 ----
  onWin(playerIdx, tile, isTsumo, res, payments) {
    this.render();
    const name = playerIdx === 0 ? 'あなた' : `CPU${playerIdx}`;
    let yakuHtml = '';
    if (res.isYakuman) {
      yakuHtml = res.yakuman.map(y => `<li class="yakuman">${y.name}</li>`).join('');
    } else {
      yakuHtml = res.yaku.map(y => `<li class="${y.isDora?'dora':''}${y.isCdp?'cdp':''}">${y.name} <b>${y.han}飜</b></li>`).join('');
    }
    const payHtml = payments.map(p =>
      `<div>${p.from===0?'あなた':'CPU'+p.from} → -${p.amount}点</div>`).join('');

    // 和了者の手牌を表示(和了牌をハイライト)
    const winner = this.game.players[playerIdx];
    const handHtml = this.winningHandHtml(winner, tile, isTsumo);

    this.showOverlay(`
      <div class="result-card ${res.isYakuman?'yakuman-card':''}">
        <h2>${res.isYakuman ? '🀄 役満! 🀄' : '🎉 和了'}</h2>
        <div class="winner">${name} の ${isTsumo ? 'ツモ' : 'ロン'}</div>
        <div class="win-hand">${handHtml}</div>
        <ul class="yaku-list">${yakuHtml || '<li>役なし(0点)</li>'}</ul>
        <div class="total-score">${res.han}飜 / ${res.score.total}点</div>
        <div class="payments">${payHtml}</div>
        <button class="action-btn next-btn" id="nextBtn">次の局へ ▶</button>
      </div>`);
    document.getElementById('nextBtn').onclick = () => { this.hideOverlay(); this.game.nextHand(); };
  }

  // 和了手牌のHTML(手牌+副露、和了牌をハイライト)
  winningHandHtml(player, winTile, isTsumo) {
    const wrap = document.createElement('div');
    wrap.className = 'win-hand-tiles';

    // 門前手牌(和了牌を除いてソート表示)
    const hand = sortHand(player.hand);
    let winMarked = false;
    for (const t of hand) {
      const te = this.tileEl(t, { small: true });
      // 和了牌を1枚だけハイライト
      if (!winMarked && t === winTile) {
        te.classList.add('win-tile');
        winMarked = true;
      }
      wrap.appendChild(te);
    }

    // 副露(鳴き)を右側に表示
    for (const m of player.melds) {
      const meldWrap = document.createElement('div');
      meldWrap.className = 'win-meld';
      for (const mt of m.tiles) meldWrap.appendChild(this.tileEl(mt, { small: true }));
      wrap.appendChild(meldWrap);
    }

    return wrap.outerHTML;
  }

  onRyuukyoku(tenpaiPlayers) {
    this.render();
    const names = tenpaiPlayers.map(i => i === 0 ? 'あなた' : `CPU${i}`).join(', ') || 'なし';
    this.showOverlay(`
      <div class="result-card">
        <h2>🌊 流局</h2>
        <div>テンパイ: ${names}</div>
        <button class="action-btn next-btn" id="nextBtn">次の局へ ▶</button>
      </div>`);
    document.getElementById('nextBtn').onclick = () => { this.hideOverlay(); this.game.nextHand(); };
  }

  onMatchEnd(ranking, reason) {
    const medals = ['🥇', '🥈', '🥉', '4️⃣'];
    const rows = ranking.map((r, i) =>
      `<div class="rank-row">${medals[i]} ${r.idx===0?'あなた':'CPU'+r.idx} <span>${r.score}点</span></div>`).join('');
    this.showOverlay(`
      <div class="result-card final-card">
        <h2>🏁 ${reason}</h2>
        <div class="ranking">${rows}</div>
        <button class="action-btn next-btn" id="restartBtn">もう一度遊ぶ 🔄</button>
      </div>`);
    document.getElementById('restartBtn').onclick = () => { this.hideOverlay(); this.game.startMatch(); };
  }

  showOverlay(html) {
    this.el.overlay.innerHTML = html;
    this.el.overlay.classList.add('show');
  }
  hideOverlay() {
    this.el.overlay.classList.remove('show');
    this.el.overlay.innerHTML = '';
  }
}
