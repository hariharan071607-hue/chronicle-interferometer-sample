const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("score");
const phaseEl = document.getElementById("phase");
const overlayEl = document.getElementById("overlay");
const startBtn = document.getElementById("startBtn");
const resetBtn = document.getElementById("resetBtn");

const state = {
  running: false,
  score: 0,
  playerPhase: 0,
  targetPhase: 0.8,
  time: 0,
  keys: {
    up: false,
    down: false,
  },
  lastTimestamp: 0,
};

function updateHUD() {
  scoreEl.textContent = Math.floor(state.score);
  const degrees = Math.round(((state.playerPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) * (180 / Math.PI));
  phaseEl.textContent = `${degrees}°`;
}

function resetGame() {
  state.score = 0;
  state.playerPhase = 0;
  state.targetPhase = Math.random() * Math.PI * 2;
  state.time = 0;
  updateHUD();
  draw();
}

function startGame() {
  state.running = true;
  overlayEl.classList.add("hidden");
  state.lastTimestamp = performance.now();
  requestAnimationFrame(gameLoop);
}

function getAlignment() {
  const diff = Math.abs(Math.sin((state.playerPhase - state.targetPhase) / 2));
  return 1 - diff; // 1 = exact match, 0 = opposite phase
}

function update(dt) {
  state.time += dt;

  const speed = 2.6;
  if (state.keys.up) state.playerPhase += speed * dt;
  if (state.keys.down) state.playerPhase -= speed * dt;

  // Slowly drift target phase over time
  state.targetPhase += Math.sin(state.time * 0.45) * 0.4 * dt;

  const alignment = getAlignment();
  if (alignment > 0.9) {
    state.score += alignment * 40 * dt;
  }

  updateHUD();
}

function drawGrid() {
  ctx.strokeStyle = "rgba(38, 49, 84, 0.45)";
  ctx.lineWidth = 1;
  const step = 40;

  for (let x = step; x < canvas.width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }

  for (let y = step; y < canvas.height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }
}

function drawWave(phase, color, amplitude, lineWidth) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();

  const centerY = canvas.height / 2;
  const frequency = 0.02;

  for (let x = 0; x <= canvas.width; x += 2) {
    const y = centerY + Math.sin(x * frequency + phase) * amplitude;
    if (x === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  drawGrid();

  const alignment = getAlignment();
  const matched = alignment > 0.9;

  // Target reference wave
  drawWave(state.targetPhase + state.time * 2, "rgba(142, 160, 201, 0.55)", 70, 2.5);

  // Player wave
  drawWave(
    state.playerPhase + state.time * 2,
    matched ? "#34d399" : "#38bdf8",
    70,
    matched ? 4 : 3
  );

  // Alignment bar
  const barWidth = 220;
  const barHeight = 10;
  const barX = (canvas.width - barWidth) / 2;
  const barY = canvas.height - 32;

  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fillRect(barX, barY, barWidth, barHeight);

  ctx.fillStyle = matched ? "#34d399" : "#38bdf8";
  ctx.fillRect(barX, barY, barWidth * alignment, barHeight);
}

function gameLoop(timestamp) {
  if (!state.running) return;

  const dt = Math.min((timestamp - state.lastTimestamp) / 1000, 0.05);
  state.lastTimestamp = timestamp;

  update(dt);
  draw();

  requestAnimationFrame(gameLoop);
}

// Input listeners
startBtn.addEventListener("click", () => {
  if (!state.running) {
    startGame();
  }
});

resetBtn.addEventListener("click", () => {
  resetGame();
});

canvas.addEventListener("mousemove", (event) => {
  if (!state.running) return;
  const rect = canvas.getBoundingClientRect();
  const normalizedY = (event.clientY - rect.top) / rect.height;
  state.playerPhase = (normalizedY - 0.5) * Math.PI * 4;
});

window.addEventListener("keydown", (event) => {
  if (event.key === "ArrowUp" || event.key === "w" || event.key === "W") {
    state.keys.up = true;
  }
  if (event.key === "ArrowDown" || event.key === "s" || event.key === "S") {
    state.keys.down = true;
  }
});

window.addEventListener("keyup", (event) => {
  if (event.key === "ArrowUp" || event.key === "w" || event.key === "W") {
    state.keys.up = false;
  }
  if (event.key === "ArrowDown" || event.key === "s" || event.key === "S") {
    state.keys.down = false;
  }
});

// Initial render
resetGame();
