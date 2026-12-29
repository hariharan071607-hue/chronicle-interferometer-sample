const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("score");
const phaseEl = document.getElementById("phase");
const overlayEl = document.getElementById("overlay");
const startBtn = document.getElementById("startBtn");
const resetBtn = document.getElementById("resetBtn");

// Logical canvas size (CSS pixels), updated dynamically on resize
const view = {
  width: 800,
  height: 500,
  dpr: 1,
};

const state = {
  running: false,
  score: 0,
  playerPhase: 0,
  desiredPhase: 0,
  targetPhase: 0.8,
  time: 0,
  keys: {
    up: false,
    down: false,
  },
  lastTimestamp: 0,
  rafId: null,
};

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  view.dpr = Math.min(window.devicePixelRatio || 1, 2);
  view.width = rect.width;
  view.height = rect.height;

  canvas.width = Math.round(view.width * view.dpr);
  canvas.height = Math.round(view.height * view.dpr);

  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  draw();
}

function updateHUD() {
  scoreEl.textContent = Math.floor(state.score);
  const degrees = Math.round(
    ((((state.playerPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) * 180) / Math.PI
  );
  phaseEl.textContent = `${degrees}°`;
}

function resetGame() {
  state.score = 0;
  state.playerPhase = 0;
  state.desiredPhase = 0;
  state.targetPhase = Math.random() * Math.PI * 2;
  state.time = 0;
  updateHUD();
  draw();
}

function startGame() {
  if (state.running) return;
  state.running = true;
  overlayEl.classList.add("hidden");
  state.lastTimestamp = performance.now();
  state.rafId = requestAnimationFrame(gameLoop);
}

function getAlignment() {
  const diff = Math.abs(Math.sin((state.playerPhase - state.targetPhase) / 2));
  return 1 - diff; // 1 = exact match, 0 = opposite phase
}

function update(dt) {
  state.time += dt;

  const speed = 2.6;
  if (state.keys.up) state.desiredPhase += speed * dt;
  if (state.keys.down) state.desiredPhase -= speed * dt;

  // Frame-rate independent smooth damping toward desired phase
  const smoothing = 1 - Math.exp(-12 * dt);
  state.playerPhase += (state.desiredPhase - state.playerPhase) * smoothing;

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
  const step = Math.max(32, Math.round(view.width / 20));

  for (let x = step; x < view.width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, view.height);
    ctx.stroke();
  }

  for (let y = step; y < view.height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(view.width, y);
    ctx.stroke();
  }
}

function drawWave(phase, color, amplitude, lineWidth) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();

  const centerY = view.height / 2;
  const frequency = (Math.PI * 2 * 2.5) / view.width;
  const step = Math.max(2, view.width / 320);

  for (let x = 0; x <= view.width; x += step) {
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
  ctx.clearRect(0, 0, view.width, view.height);

  drawGrid();

  const alignment = getAlignment();
  const matched = alignment > 0.9;
  const amplitude = Math.min(view.height * 0.16, 85);

  // Target reference wave
  drawWave(state.targetPhase + state.time * 2, "rgba(142, 160, 201, 0.55)", amplitude, 2.5);

  // Player wave
  drawWave(
    state.playerPhase + state.time * 2,
    matched ? "#34d399" : "#38bdf8",
    amplitude,
    matched ? 4 : 3
  );

  // Alignment bar
  const barWidth = Math.min(260, view.width * 0.35);
  const barHeight = Math.max(8, view.height * 0.02);
  const barX = (view.width - barWidth) / 2;
  const barY = view.height - Math.max(24, view.height * 0.07);

  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fillRect(barX, barY, barWidth, barHeight);

  ctx.fillStyle = matched ? "#34d399" : "#38bdf8";
  ctx.fillRect(barX, barY, barWidth * alignment, barHeight);
}

function gameLoop(timestamp) {
  if (!state.running) return;

  // Clamp dt to avoid large jumps after tab switches
  const dt = Math.min((timestamp - state.lastTimestamp) / 1000, 0.05);
  state.lastTimestamp = timestamp;

  update(dt);
  draw();

  state.rafId = requestAnimationFrame(gameLoop);
}

function handlePointerMove(event) {
  if (!state.running) return;
  const rect = canvas.getBoundingClientRect();
  const normalizedY = (event.clientY - rect.top) / rect.height;
  state.desiredPhase = (normalizedY - 0.5) * Math.PI * 4;
}

// Input listeners
startBtn.addEventListener("click", startGame);
resetBtn.addEventListener("click", resetGame);

canvas.addEventListener("pointermove", handlePointerMove);
canvas.addEventListener("pointerdown", handlePointerMove);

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

// Keep canvas crisp and sized to its container
const resizeObserver = new ResizeObserver(() => resizeCanvas());
resizeObserver.observe(canvas);
window.addEventListener("resize", resizeCanvas);

// Initial setup
resizeCanvas();
resetGame();
