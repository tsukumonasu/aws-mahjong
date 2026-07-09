/* =====================================================================
 * main.js — エントリポイント
 * ===================================================================== */

let UI_INSTANCE = null;
let GAME_INSTANCE = null;

function startGame() {
  document.getElementById('start-screen').style.display = 'none';
  document.getElementById('game-screen').style.display = 'flex';

  const ui = new UI();
  const game = new Game(ui);
  ui.attach(game);
  UI_INSTANCE = ui;
  GAME_INSTANCE = game;
  game.startMatch();
}

window.addEventListener('DOMContentLoaded', () => {
  const btn = document.getElementById('startBtn');
  if (btn) btn.onclick = startGame;

  const ruleBtn = document.getElementById('ruleBtn');
  const ruleModal = document.getElementById('rule-modal');
  if (ruleBtn) ruleBtn.onclick = () => ruleModal.classList.add('show');
  const closeRule = document.getElementById('closeRule');
  if (closeRule) closeRule.onclick = () => ruleModal.classList.remove('show');
});
