// Bootstrap Saltroot canvas sizing and requestAnimationFrame loop.

import { SaltrootGame } from './game.js';

const canvas = document.getElementById('game-canvas');
const game = new SaltrootGame(canvas);

function syncViewport() {
  game.resize(window.innerWidth, window.innerHeight);
}

window.addEventListener('resize', syncViewport);
syncViewport();

let lastTimestamp = performance.now();

function tick(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTimestamp) / 1000));
  lastTimestamp = now;
  game.update(dt);
  game.render();
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
