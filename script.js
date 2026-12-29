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

// Geothermal environment layout using normalized coordinates (0..1)
const environment = {
  pools: [
    { x: 0.24, y: 0.78, rx: 0.14, ry: 0.055, color: "#2dd4bf", glow: "rgba(45, 212, 191, 0.28)" },
    { x: 0.62, y: 0.84, rx: 0.17, ry: 0.06, color: "#38bdf8", glow: "rgba(56, 189, 248, 0.26)" },
    { x: 0.84, y: 0.75, rx: 0.09, ry: 0.038, color: "#fbbf24", glow: "rgba(251, 191, 36, 0.22)" },
  ],
  rocks: [
    { x: 0.09, y: 0.72, w: 0.11, h: 0.11, seed: 1 },
    { x: 0.38, y: 0.70, w: 0.08, h: 0.08, seed: 2 },
    { x: 0.48, y: 0.76, w: 0.065, h: 0.06, seed: 3 },
    { x: 0.73, y: 0.71, w: 0.095, h: 0.09, seed: 4 },
    { x: 0.93, y: 0.79, w: 0.09, h: 0.10, seed: 5 },
  ],
  vents: [
    { x: 0.15, y: 0.71, power: 1.0 },
    { x: 0.43, y: 0.73, power: 0.85 },
    { x: 0.78, y: 0.70, power: 1.1 },
  ],
  towers: [
    { x: 0.29, y: 0.68, w: 0.042, h: 0.24, hue: "#38bdf8" },
    { x: 0.56, y: 0.66, w: 0.052, h: 0.30, hue: "#34d399" },
    { x: 0.82, y: 0.67, w: 0.038, h: 0.21, hue: "#fbbf24" },
  ],
  steam: [],
};

function spawnSteamParticle(vent) {
  environment.steam.push({
    x: vent.x + (Math.random() - 0.5) * 0.015,
    y: vent.y,
    vx: (Math.random() - 0.35) * 0.018,
    vy: -(0.06 + Math.random() * 0.05) * vent.power,
    r: 0.012 + Math.random() * 0.012,
    growth: 0.035 + Math.random() * 0.025,
    life: 0,
    maxLife: 2.2 + Math.random() * 1.4,
  });
}

function updateSteam(dt) {
  // Periodically emit steam from each vent
  for (const vent of environment.vents) {
    if (Math.random() < dt * 7 * vent.power) {
      spawnSteamParticle(vent);
    }
  }

  for (let i = environment.steam.length - 1; i >= 0; i--) {
    const p = environment.steam[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      environment.steam.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt + Math.sin(state.time * 1.8 + i) * 0.004 * dt;
    p.y += p.vy * dt;
    p.r += p.growth * dt;
  }
}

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
  environment.steam = [];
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
  return 1 - diff;
}

function update(dt) {
  state.time += dt;

  const speed = 2.6;
  if (state.keys.up) state.desiredPhase += speed * dt;
  if (state.keys.down) state.desiredPhase -= speed * dt;

  const smoothing = 1 - Math.exp(-12 * dt);
  state.playerPhase += (state.desiredPhase - state.playerPhase) * smoothing;

  state.targetPhase += Math.sin(state.time * 0.45) * 0.4 * dt;

  const alignment = getAlignment();
  if (alignment > 0.9) {
    state.score += alignment * 40 * dt;
  }

  updateSteam(dt);
  updateHUD();
}

function drawBackdrop() {
  const { width: w, height: h } = view;

  // Sky gradient with subtle geothermal horizon warmth
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#070c1a");
  sky.addColorStop(0.5, "#111c36");
  sky.addColorStop(0.72, "#24223d");
  sky.addColorStop(1, "#12151f");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizon glow
  const glow = ctx.createRadialGradient(w * 0.52, h * 0.68, 10, w * 0.52, h * 0.68, w * 0.45);
  glow.addColorStop(0, "rgba(251, 146, 60, 0.16)");
  glow.addColorStop(0.5, "rgba(45, 212, 191, 0.08)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Distant volcanic ridges
  ctx.fillStyle = "#141a2e";
  ctx.beginPath();
  ctx.moveTo(0, h * 0.66);
  ctx.lineTo(w * 0.14, h * 0.52);
  ctx.lineTo(w * 0.28, h * 0.60);
  ctx.lineTo(w * 0.46, h * 0.44);
  ctx.lineTo(w * 0.62, h * 0.58);
  ctx.lineTo(w * 0.80, h * 0.47);
  ctx.lineTo(w, h * 0.61);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Ground terrain shelf
  const ground = ctx.createLinearGradient(0, h * 0.64, 0, h);
  ground.addColorStop(0, "#1d2230");
  ground.addColorStop(1, "#0f131c");
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.68);
  ctx.quadraticCurveTo(w * 0.25, h * 0.64, w * 0.5, h * 0.67);
  ctx.quadraticCurveTo(w * 0.78, h * 0.70, w, h * 0.65);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
}

function drawPools() {
  const { width: w, height: h } = view;

  for (let i = 0; i < environment.pools.length; i++) {
    const pool = environment.pools[i];
    const cx = pool.x * w;
    const cy = pool.y * h;
    const rx = pool.rx * w;
    const ry = pool.ry * h;

    // Outer ambient glow
    const grad = ctx.createRadialGradient(cx, cy, rx * 0.1, cx, cy, rx * 1.25);
    grad.addColorStop(0, pool.glow);
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 1.25, ry * 1.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mineral rim
    ctx.fillStyle = "#2b3242";
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 1.08, ry * 1.18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Water surface
    const water = ctx.createRadialGradient(cx, cy - ry * 0.2, rx * 0.05, cx, cy, rx);
    water.addColorStop(0, pool.color);
    water.addColorStop(1, "#0f2933");
    ctx.fillStyle = water;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Animated concentric ripple
    const ripple = (state.time * 0.35 + i * 0.4) % 1;
    ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - ripple) * 0.35})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * (0.2 + ripple * 0.72), ry * (0.2 + ripple * 0.72), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawRock(rock) {
  const { width: w, height: h } = view;
  const cx = rock.x * w;
  const cy = rock.y * h;
  const rw = rock.w * w;
  const rh = rock.h * h;

  // Ground shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + rh * 0.12, rw * 0.62, rh * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main basalt body
  ctx.fillStyle = "#2a2f3d";
  ctx.beginPath();
  ctx.moveTo(cx - rw * 0.52, cy + rh * 0.08);
  ctx.lineTo(cx - rw * 0.34, cy - rh * 0.55);
  ctx.lineTo(cx - rw * 0.04, cy - rh * 0.85);
  ctx.lineTo(cx + rw * 0.28, cy - rh * 0.48);
  ctx.lineTo(cx + rw * 0.52, cy + rh * 0.10);
  ctx.closePath();
  ctx.fill();

  // Highlight facet
  ctx.fillStyle = "#3f4659";
  ctx.beginPath();
  ctx.moveTo(cx - rw * 0.34, cy - rh * 0.55);
  ctx.lineTo(cx - rw * 0.04, cy - rh * 0.85);
  ctx.lineTo(cx + rw * 0.04, cy - rh * 0.18);
  ctx.lineTo(cx - rw * 0.22, cy + rh * 0.08);
  ctx.closePath();
  ctx.fill();
}

function drawVents() {
  const { width: w, height: h } = view;

  for (const vent of environment.vents) {
    const cx = vent.x * w;
    const cy = vent.y * h;
    const r = Math.max(8, w * 0.018);

    // Fissure cone
    ctx.fillStyle = "#1f2430";
    ctx.beginPath();
    ctx.moveTo(cx - r * 1.4, cy + r * 0.35);
    ctx.lineTo(cx - r * 0.65, cy - r * 0.55);
    ctx.lineTo(cx + r * 0.65, cy - r * 0.55);
    ctx.lineTo(cx + r * 1.4, cy + r * 0.35);
    ctx.closePath();
    ctx.fill();

    // Glowing vent opening
    const pulse = 0.75 + Math.sin(state.time * 4 + cx) * 0.25;
    ctx.fillStyle = `rgba(251, 146, 60, ${0.55 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.52, r * 0.52, r * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSteam() {
  const { width: w, height: h } = view;

  for (const p of environment.steam) {
    const progress = p.life / p.maxLife;
    const alpha = Math.sin(progress * Math.PI) * 0.28;
    const x = p.x * w;
    const y = p.y * h;
    const radius = p.r * w;

    const grad = ctx.createRadialGradient(x, y, radius * 0.1, x, y, radius);
    grad.addColorStop(0, `rgba(226, 232, 240, ${alpha})`);
    grad.addColorStop(1, "rgba(226, 232, 240, 0)");

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTower(tower) {
  const { width: w, height: h } = view;
  const cx = tower.x * w;
  const baseY = tower.y * h;
  const tw = tower.w * w;
  const th = tower.h * h;
  const topY = baseY - th;

  // Base shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.beginPath();
  ctx.ellipse(cx, baseY + 3, tw * 0.85, tw * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer tapered truss silhouette
  ctx.fillStyle = "#1f293b";
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - tw * 0.55, baseY);
  ctx.lineTo(cx - tw * 0.22, topY);
  ctx.lineTo(cx + tw * 0.22, topY);
  ctx.lineTo(cx + tw * 0.55, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cross-bracing struts
  ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
  ctx.lineWidth = 1;
  const levels = 4;
  for (let i = 1; i < levels; i++) {
    const t = i / levels;
    const y = baseY - th * t;
    const halfW = tw * (0.55 - 0.33 * t);
    ctx.beginPath();
    ctx.moveTo(cx - halfW, y);
    ctx.lineTo(cx + halfW, y);
    ctx.stroke();
  }

  // Glowing resonance ring / beacon
  const pulse = 0.75 + Math.sin(state.time * 3 + tower.x * 10) * 0.25;
  const beaconY = topY - tw * 0.16;
  const beaconR = tw * 0.26;

  const glow = ctx.createRadialGradient(cx, beaconY, 1, cx, beaconY, beaconR * 2.8);
  glow.addColorStop(0, tower.hue);
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.globalAlpha = 0.55 * pulse;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, beaconY, beaconR * 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = tower.hue;
  ctx.beginPath();
  ctx.arc(cx, beaconY, beaconR * 0.55, 0, Math.PI * 2);
  ctx.fill();
}

function drawWave(phase, color, amplitude, lineWidth) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();

  const centerY = view.height * 0.36;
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

  drawBackdrop();
  drawPools();

  // Draw towers behind foreground rocks/steam for depth
  for (const tower of environment.towers) {
    drawTower(tower);
  }

  drawVents();
  drawSteam();

  for (const rock of environment.rocks) {
    drawRock(rock);
  }

  const alignment = getAlignment();
  const matched = alignment > 0.9;
  const amplitude = Math.min(view.height * 0.11, 58);

  // Target reference wave
  drawWave(state.targetPhase + state.time * 2, "rgba(226, 232, 240, 0.5)", amplitude, 2.2);

  // Player wave
  drawWave(
    state.playerPhase + state.time * 2,
    matched ? "#34d399" : "#38bdf8",
    amplitude,
    matched ? 4 : 3
  );

  // Alignment bar
  const barWidth = Math.min(260, view.width * 0.35);
  const barHeight = Math.max(8, view.height * 0.018);
  const barX = (view.width - barWidth) / 2;
  const barY = view.height - Math.max(18, view.height * 0.055);

  ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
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

  state.rafId = requestAnimationFrame(gameLoop);
}

function handlePointerMove(event) {
  if (!state.running) return;
  const rect = canvas.getBoundingClientRect();
  const normalizedY = (event.clientY - rect.top) / rect.height;
  state.desiredPhase = (normalizedY - 0.5) * Math.PI * 4;
}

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

const resizeObserver = new ResizeObserver(() => resizeCanvas());
resizeObserver.observe(canvas);
window.addEventListener("resize", resizeCanvas);

resizeCanvas();
resetGame();
