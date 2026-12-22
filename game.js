'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#64b5f6', // J - light blue
  '#ffb74d', // L - orange
  '#f06292', // + - pink
  '#a1887f', // U - brown
  '#90a4ae', // Hueca - gris azulado
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[0,8,0],[8,8,8],[0,8,0]],                  // + (más)
  [[9,0,9],[9,9,9],[0,0,0]],                  // U
  [[10,10,10],[10,0,10],[10,10,10]],          // Hueca (3×3 con centro vacío)
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const BOMB_CHANCE = 0.1; // probabilidad de que una pieza traiga una bomba
const BOMB_POINTS = 10;  // puntos por bloque destruido (× nivel)

const LIGHTNING_CHANCE = 0.1; // probabilidad de que una pieza traiga un rayo
const LIGHTNING_POINTS = 10;  // puntos por bloque destruido (× nivel)

const COMBO_MAX = 4;        // multiplicador máximo (x4)
const COMBO_FX_MS = 1200;   // duración del efecto visual

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeToggle = document.getElementById('theme-toggle');

let gridColor = '#22222e';
let highlightColor = 'rgba(255,255,255,0.12)';

function applyTheme(light) {
  if (light) document.documentElement.dataset.theme = 'light';
  else delete document.documentElement.dataset.theme;
  const style = getComputedStyle(document.documentElement);
  gridColor = style.getPropertyValue('--grid').trim() || gridColor;
  highlightColor = style.getPropertyValue('--highlight').trim() || highlightColor;
}

let heldKeys = new Set();
let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId, startLevel, inputLocked, explosion, flash, combo, comboFx, particles, audioCtx;

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomCell(shape) {
  const cells = [];
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      if (shape[r][c]) cells.push({ r, c });
  return cells[Math.floor(Math.random() * cells.length)];
}

function randomPiece() {
  const type = Math.floor(Math.random() * (PIECES.length - 1)) + 1;
  const shape = PIECES[type].map(row => [...row]);
  let bomb = null;
  let lightning = null;
  const roll = Math.random();
  if (roll < BOMB_CHANCE) {
    bomb = randomCell(shape);
  } else if (roll < BOMB_CHANCE + LIGHTNING_CHANCE) {
    lightning = { ...randomCell(shape), dir: Math.random() < 0.5 ? 'row' : 'col' };
  }
  return { type, shape, bomb, lightning, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      if (current.bomb) {
        const rows = current.shape.length;
        current.bomb = { r: current.bomb.c, c: rows - 1 - current.bomb.r };
      }
      if (current.lightning) {
        const rows = current.shape.length;
        const l = current.lightning;
        current.lightning = { r: l.c, c: rows - 1 - l.r, dir: l.dir === 'row' ? 'col' : 'row' };
      }
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function getAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function playTone(freq, start, dur, type, vol) {
  const a = getAudio();
  if (!a) return;
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain);
  gain.connect(a.destination);
  osc.start(t);
  osc.stop(t + dur);
}

// arpegio ascendente: más notas y más agudo cuanto mayor el combo
function playComboSound(mult) {
  const base = 440 * Math.pow(2, (mult - 2) * 3 / 12);
  const ratios = [1, 5 / 4, 3 / 2, 2];
  for (let i = 0; i < mult; i++)
    playTone(base * ratios[i], i * 0.07, 0.25, 'square', 0.08);
}

function playClearSound() {
  playTone(330, 0, 0.15, 'triangle', 0.1);
}

function spawnParticles(rows, mult) {
  const colors = ['#ffd54f', '#ff8a65', '#f06292', '#4dd0e1'];
  const n = 14 * mult;
  for (const row of rows) {
    for (let i = 0; i < n; i++) {
      particles.push({
        x: Math.random() * COLS * BLOCK,
        y: row * BLOCK + BLOCK / 2,
        vx: (Math.random() - 0.5) * 240,
        vy: -Math.random() * 200 - 40,
        color: colors[Math.floor(Math.random() * colors.length)],
        until: performance.now() + 600 + Math.random() * 400,
      });
    }
  }
}

function clearLines() {
  let cleared = 0;
  const clearedRows = [];
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      clearedRows.push(r);
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    combo++;
    const mult = Math.min(combo, COMBO_MAX);
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level * mult;
    if (mult >= 2) {
      comboFx = { mult, start: performance.now(), until: performance.now() + COMBO_FX_MS };
      spawnParticles(clearedRows, mult);
      playComboSound(mult);
    } else {
      playClearSound();
    }
    level = Math.max(startLevel, Math.floor(lines / 10) + 1);
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  } else {
    combo = 0;
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function explode(cx, cy) {
  let destroyed = 0;
  for (let r = cy - 1; r <= cy + 1; r++) {
    for (let c = cx - 1; c <= cx + 1; c++) {
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
      if (board[r][c]) {
        board[r][c] = 0;
        destroyed++;
      }
    }
  }
  score += destroyed * BOMB_POINTS * level;
  explosion = { x: cx, y: cy, until: performance.now() + 250 };
  updateHUD();
}

function strike(cx, cy, dir) {
  let destroyed = 0;
  if (dir === 'row') {
    for (let c = 0; c < COLS; c++)
      if (board[cy][c]) { board[cy][c] = 0; destroyed++; }
  } else {
    for (let r = 0; r < ROWS; r++)
      if (board[r][cx]) { board[r][cx] = 0; destroyed++; }
  }
  score += destroyed * LIGHTNING_POINTS * level;
  flash = { dir, x: cx, y: cy, until: performance.now() + 250 };
  updateHUD();
}

function lockPiece() {
  merge();
  if (current.bomb) explode(current.x + current.bomb.c, current.y + current.bomb.r);
  if (current.lightning)
    strike(current.x + current.lightning.c, current.y + current.lightning.r, current.lightning.dir);
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = highlightColor;
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawBombMark(context, x, y, size, alpha) {
  const cx = x * size + size / 2;
  const cy = y * size + size / 2 + 1;
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = '#1a1a1a';
  context.beginPath();
  context.arc(cx, cy, size * 0.3, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = '#f5f5f5';
  context.lineWidth = 1.5;
  context.stroke();
  // mecha
  context.strokeStyle = '#ffb300';
  context.beginPath();
  context.moveTo(cx + size * 0.18, cy - size * 0.22);
  context.lineTo(cx + size * 0.3, cy - size * 0.36);
  context.stroke();
  context.globalAlpha = 1;
}

function drawLightningMark(context, x, y, size, dir, alpha) {
  context.save();
  context.globalAlpha = alpha ?? 1;
  context.translate(x * size + size / 2, y * size + size / 2 + 1);
  if (dir === 'row') context.rotate(Math.PI / 2);
  const s = size / 30;
  context.beginPath();
  context.moveTo(3 * s, -12 * s);
  context.lineTo(-6 * s, 2 * s);
  context.lineTo(-1 * s, 2 * s);
  context.lineTo(-3 * s, 12 * s);
  context.lineTo(6 * s, -3 * s);
  context.lineTo(1 * s, -3 * s);
  context.closePath();
  context.fillStyle = '#ffeb3b';
  context.fill();
  context.strokeStyle = '#1a1a1a';
  context.lineWidth = 1.5;
  context.stroke();
  context.restore();
}

function drawGrid() {
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);
  if (current.bomb)
    drawBombMark(ctx, current.x + current.bomb.c, gy + current.bomb.r, BLOCK, 0.3);
  if (current.lightning)
    drawLightningMark(ctx, current.x + current.lightning.c, gy + current.lightning.r, BLOCK, current.lightning.dir, 0.3);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
  if (current.bomb)
    drawBombMark(ctx, current.x + current.bomb.c, current.y + current.bomb.r, BLOCK);
  if (current.lightning)
    drawLightningMark(ctx, current.x + current.lightning.c, current.y + current.lightning.r, BLOCK, current.lightning.dir);

  // destello del rayo
  if (flash) {
    if (performance.now() < flash.until) {
      ctx.fillStyle = 'rgba(255,235,59,0.55)';
      if (flash.dir === 'row') ctx.fillRect(0, flash.y * BLOCK, COLS * BLOCK, BLOCK);
      else ctx.fillRect(flash.x * BLOCK, 0, BLOCK, ROWS * BLOCK);
    } else {
      flash = null;
    }
  }

  drawComboFx();

  // explosión
  if (explosion) {
    if (performance.now() < explosion.until) {
      const x0 = Math.max(0, explosion.x - 1), x1 = Math.min(COLS - 1, explosion.x + 1);
      const y0 = Math.max(0, explosion.y - 1), y1 = Math.min(ROWS - 1, explosion.y + 1);
      ctx.fillStyle = 'rgba(255,170,40,0.55)';
      ctx.fillRect(x0 * BLOCK, y0 * BLOCK, (x1 - x0 + 1) * BLOCK, (y1 - y0 + 1) * BLOCK);
    } else {
      explosion = null;
    }
  }
}

function drawComboFx() {
  const now = performance.now();

  // partículas
  particles = particles.filter(p => p.until > now);
  for (const p of particles) {
    p.x += p.vx / 60;
    p.y += p.vy / 60;
    p.vy += 6;
    ctx.globalAlpha = Math.min(1, (p.until - now) / 300);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, 4, 4);
  }
  ctx.globalAlpha = 1;

  if (!comboFx) return;
  if (now >= comboFx.until) { comboFx = null; return; }
  const t = (now - comboFx.start) / COMBO_FX_MS; // 0..1
  const fade = 1 - t;
  const hue = (comboFx.mult - 2) * 40 + 40; // amarillo → naranja → rojo

  // borde brillante
  ctx.strokeStyle = `hsla(${hue},100%,60%,${fade})`;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);

  // texto con efecto "pop"
  const scale = 1 + 0.5 * Math.max(0, 1 - t * 6);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 3 - t * 40);
  ctx.scale(scale, scale);
  ctx.globalAlpha = Math.min(1, fade * 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 44px sans-serif';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#1a1a1a';
  ctx.fillStyle = `hsl(${hue},100%,60%)`;
  const label = `COMBO x${comboFx.mult}`;
  ctx.strokeText(label, 0, 0);
  ctx.fillText(label, 0, 0);
  ctx.restore();
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
  if (next.bomb) drawBombMark(nextCtx, offX + next.bomb.c, offY + next.bomb.r, NB);
  if (next.lightning)
    drawLightningMark(nextCtx, offX + next.lightning.c, offY + next.lightning.r, NB, next.lightning.dir);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
}

// ---- Menú de pausa ----
const pauseMenu = document.getElementById('pause-menu');
const resumeBtn = document.getElementById('resume-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const controlsBtn = document.getElementById('controls-btn');
const pauseControls = document.getElementById('pause-controls');
const startLevelSelect = document.getElementById('start-level');
const START_LEVEL_MAX = 10;

let savedLevel = 1; // respaldo si localStorage falla

function loadStartLevel() {
  try {
    const v = parseInt(localStorage.getItem('tetris.startLevel'), 10);
    if (v >= 1 && v <= START_LEVEL_MAX) savedLevel = v;
  } catch (e) { /* localStorage no disponible */ }
  return savedLevel;
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    pauseMenu.classList.add('hidden');
    document.activeElement && document.activeElement.blur();
    // ignorar las teclas que siguen pulsadas hasta que se suelten
    inputLocked = new Set(heldKeys);
    dropAccum = 0;
    lastTime = performance.now();
    animId = requestAnimationFrame(loop);
  } else {
    cancelAnimationFrame(animId);
    pauseControls.classList.add('hidden');
    controlsBtn.setAttribute('aria-expanded', 'false');
    pauseMenu.classList.remove('hidden');
    resumeBtn.focus();
  }
}

function loop(ts) {
  if (gameOver) return;
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  if (gameOver) return; // endGame() canceló el frame: no reprogramar el bucle
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  startLevel = loadStartLevel();
  level = startLevel;
  inputLocked = new Set();
  paused = false;
  gameOver = false;
  dropInterval = Math.max(100, 1000 - (level - 1) * 90);
  dropAccum = 0;
  explosion = null;
  flash = null;
  combo = 0;
  comboFx = null;
  particles = [];
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  pauseMenu.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  heldKeys.add(e.code);
  if (e.code === 'KeyP' || e.code === 'Escape') {
    // Esc dentro del selector solo cierra su desplegable
    if (!e.repeat && !(e.code === 'Escape' && document.activeElement === startLevelSelect)) togglePause();
    return;
  }
  if (paused || gameOver) return;
  if (inputLocked.has(e.code)) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);

document.addEventListener('keyup', e => { heldKeys.delete(e.code); inputLocked.delete(e.code); });
resumeBtn.addEventListener('click', togglePause);
pauseRestartBtn.addEventListener('click', () => {
  document.activeElement && document.activeElement.blur();
  init();
});
controlsBtn.addEventListener('click', () => {
  const open = pauseControls.classList.toggle('hidden') === false;
  controlsBtn.setAttribute('aria-expanded', String(open));
});
for (let i = 1; i <= START_LEVEL_MAX; i++) {
  const opt = document.createElement('option');
  opt.value = opt.textContent = i;
  startLevelSelect.appendChild(opt);
}
startLevelSelect.value = loadStartLevel();
startLevelSelect.addEventListener('change', () => {
  savedLevel = parseInt(startLevelSelect.value, 10);
  try { localStorage.setItem('tetris.startLevel', startLevelSelect.value); } catch (e) { /* ignorar */ }
});

themeToggle.addEventListener('change', () => {
  applyTheme(themeToggle.checked);
  themeToggle.blur(); // evita que Espacio vuelva a activar el interruptor
  if (current) draw(); // refresca el canvas aunque esté en pausa o terminado
  if (next) drawNext();
});

themeToggle.checked = false; // el tema oscuro es el predeterminado
applyTheme(false);

init();
