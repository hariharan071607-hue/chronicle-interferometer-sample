const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("score");
const phaseEl = document.getElementById("phase");
const steamPressureEl = document.getElementById("steamPressure");
const windSpeedEl = document.getElementById("windSpeed");
const targetSpeedEl = document.getElementById("targetSpeed");
const levelEl = document.getElementById("level");
const levelNameEl = document.getElementById("levelName");
const integrityTextEl = document.getElementById("integrityText");
const timerTextEl = document.getElementById("timerText");
const batteryBar1El = document.getElementById("batteryBar1");
const batteryBar2El = document.getElementById("batteryBar2");
const batteryTextEl = document.getElementById("batteryText");
const progressBarEl = document.getElementById("progressBar");
const progressTextEl = document.getElementById("progressText");
const overlayEl = document.getElementById("overlay");
const overlayTitleEl = overlayEl.querySelector("h2");
const overlayDescEl = overlayEl.querySelector("p");
const startBtn = document.getElementById("startBtn");
const pauseBtn = document.getElementById("pauseBtn");
const muteBtn = document.getElementById("muteBtn");
const resetBtn = document.getElementById("resetBtn");

// Zero-dependency Web Audio API engine (background ambient music + SFX)
const audio = {
  ctx: null,
  muted: false,
  musicTimer: null,
  chordStep: 0,
};

function ensureAudio() {
  if (!audio.ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    audio.ctx = new AudioCtx();
  }
  if (audio.ctx.state === "suspended") {
    audio.ctx.resume().catch(() => {});
  }
  return audio.ctx;
}

function playTone(freq, duration = 0.14, type = "sine", volume = 0.08, slideTo = null) {
  if (audio.muted) return;
  const ac = ensureAudio();
  if (!ac) return;
  const now = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
  }
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(now);
  osc.stop(now + duration);
}

const sfx = {
  jump: () => playTone(260, 0.16, "triangle", 0.07, 520),
  dash: () => playTone(520, 0.18, "sawtooth", 0.05, 160),
  interact: () => playTone(440, 0.1, "sine", 0.06, 660),
  calibrated: () => {
    playTone(523.25, 0.18, "sine", 0.07);
    setTimeout(() => playTone(659.25, 0.22, "sine", 0.07), 90);
  },
  hazard: () => playTone(180, 0.28, "sawtooth", 0.08, 70),
  victory: () => {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
      setTimeout(() => playTone(n, 0.35, "triangle", 0.08), i * 110);
    });
  },
  gameover: () => {
    [330, 261.63, 196].forEach((n, i) => {
      setTimeout(() => playTone(n, 0.32, "sawtooth", 0.06), i * 160);
    });
  },
};

function startMusicLoop() {
  if (audio.musicTimer) return;
  const chords = [
    [146.83, 220.0, 261.63], // Dm
    [130.81, 196.0, 246.94], // C
    [116.54, 174.61, 220.0], // Bb
    [130.81, 196.0, 261.63], // C
  ];
  audio.musicTimer = setInterval(() => {
    if (audio.muted || !state.running) return;
    const ac = ensureAudio();
    if (!ac) return;
    const chord = chords[audio.chordStep % chords.length];
    audio.chordStep++;
    chord.forEach((freq) => playTone(freq, 2.2, "sine", 0.022));
  }, 2400);
}

// Logical canvas size (CSS pixels), updated dynamically on resize
const view = {
  width: 800,
  height: 500,
  dpr: 1,
};

const state = {
  mode: "menu", // "menu" | "playing" | "paused" | "victory" | "gameover"
  running: false,
  score: 0,
  integrity: 3,
  timeRemaining: 90,
  playerPhase: 0,
  desiredPhase: 0,
  targetPhase: 0.8,
  time: 0,
  keys: {
    left: false,
    right: false,
    run: false,
    jump: false,
    dash: false,
    rotateCCW: false,
    rotateCW: false,
  },
  activeTower: null,
  dragTower: null,
  lastDragX: 0,
  dragMoved: false,
  steamPressure: 65, // kPa
  windSpeed: 0, // m/s
  batteries: [100, 100], // two independent battery cells (0..100 each)
  battery: 100, // synced helper (total % / 2)
  calibratedCount: 0,
  levelIndex: 0,
  lockProgress: 0, // 0..1 when all towers are calibrated
  levelCleared: false,
  level2Unlocked: false,
  victoryTimer: 0,
  victoryParticles: [],
  tutorial: {
    moved: false,
    jumpedOrDashed: false,
    interacted: false,
  },
  lastTimestamp: 0,
  rafId: null,
};

const LEVEL_TOWERS = [
  // Level 1: Easy single-lane layout (3 towers)
  [
    { x: 0.29, y: 0.68, w: 0.042, h: 0.24, hue: "#38bdf8", angle: 0, speed: 2.2, baseSpeed: 2.2, pulse: 0 },
    { x: 0.56, y: 0.66, w: 0.052, h: 0.30, hue: "#34d399", angle: 1.4, speed: 2.8, baseSpeed: 2.8, pulse: 0 },
    { x: 0.82, y: 0.67, w: 0.038, h: 0.21, hue: "#fbbf24", angle: 2.6, speed: 2.0, baseSpeed: 2.0, pulse: 0 },
  ],
  // Level 2: Challenging split-lane layout (6 towers: 3 lower + 3 upper)
  [
    // Lower lane
    { x: 0.18, y: 0.74, w: 0.036, h: 0.20, hue: "#38bdf8", angle: 0.2, speed: 2.4, baseSpeed: 2.4, pulse: 0 },
    { x: 0.50, y: 0.74, w: 0.040, h: 0.22, hue: "#34d399", angle: 1.5, speed: 2.9, baseSpeed: 2.9, pulse: 0 },
    { x: 0.82, y: 0.74, w: 0.036, h: 0.20, hue: "#fbbf24", angle: 2.7, speed: 2.2, baseSpeed: 2.2, pulse: 0 },
    // Upper lane (on elevated platforms)
    { x: 0.26, y: 0.52, w: 0.032, h: 0.16, hue: "#a78bfa", angle: 0.9, speed: 3.0, baseSpeed: 3.0, pulse: 0 },
    { x: 0.52, y: 0.49, w: 0.035, h: 0.17, hue: "#f472b6", angle: 2.1, speed: 2.5, baseSpeed: 2.5, pulse: 0 },
    { x: 0.76, y: 0.52, w: 0.032, h: 0.16, hue: "#fb923c", angle: 3.3, speed: 3.2, baseSpeed: 3.2, pulse: 0 },
  ],
];

const LEVEL_PLATFORMS = [
  // Level 1 ledges
  [
    { x: 0.21, y: 0.62, w: 0.12, h: 0.028 },
    { x: 0.49, y: 0.57, w: 0.14, h: 0.028 },
    { x: 0.76, y: 0.61, w: 0.12, h: 0.028 },
  ],
  // Level 2 split-lane upper catwalk ledges
  [
    { x: 0.26, y: 0.52, w: 0.20, h: 0.028 },
    { x: 0.52, y: 0.49, w: 0.20, h: 0.028 },
    { x: 0.76, y: 0.52, w: 0.20, h: 0.028 },
  ],
];

const LEVEL_VENTS = [
  // Level 1: Relaxed eruption timings
  [
    { x: 0.15, y: 0.71, power: 1.0, timer: 1.5, cycle: 7.5, warnDuration: 1.6, eruptDuration: 1.4, phase: "calm" },
    { x: 0.43, y: 0.73, power: 0.85, timer: 4.0, cycle: 8.5, warnDuration: 1.6, eruptDuration: 1.3, phase: "calm" },
    { x: 0.78, y: 0.70, power: 1.1, timer: 6.2, cycle: 9.0, warnDuration: 1.8, eruptDuration: 1.5, phase: "calm" },
  ],
  // Level 2: Tighter, faster geyser eruption timings
  [
    { x: 0.15, y: 0.71, power: 1.15, timer: 0.8, cycle: 4.4, warnDuration: 0.9, eruptDuration: 1.6, phase: "calm" },
    { x: 0.36, y: 0.73, power: 1.05, timer: 2.3, cycle: 4.8, warnDuration: 0.9, eruptDuration: 1.5, phase: "calm" },
    { x: 0.64, y: 0.72, power: 1.15, timer: 3.7, cycle: 4.6, warnDuration: 0.9, eruptDuration: 1.6, phase: "calm" },
    { x: 0.85, y: 0.70, power: 1.2, timer: 1.4, cycle: 5.0, warnDuration: 0.95, eruptDuration: 1.6, phase: "calm" },
  ],
];

// Two distinct wind calibration puzzle levels
const LEVELS = [
  {
    name: "Level 1: Easy Tutorial",
    description: "Follow the on-screen tutorial to move, jump, and calibrate all three anemometer towers (±3.5 m/s).",
    targets: [8.5, 10.0, 9.0],
    tolerance: 3.5,
    steamBase: 60,
    steamAmp: 10,
    steamFreq: 0.35,
    lockDuration: 1.0,
    timeLimit: 90,
    showTutorial: true,
  },
  {
    name: "Level 2: Split-Lane Surge",
    description: "High-difficulty challenge! Tighter ±1.4 m/s tolerance, heavy steam surges, and rapid geyser eruptions.",
    targets: [14.5, 10.0, 16.0, 12.5, 17.0, 11.0],
    tolerance: 1.4,
    steamBase: 92,
    steamAmp: 28,
    steamFreq: 1.05,
    lockDuration: 2.0,
    timeLimit: 75,
    showTutorial: false,
  },
];

function getCurrentLevel() {
  return LEVELS[state.levelIndex];
}

// Player character state (normalized x/y, velocities in normalized units/sec)
const player = {
  x: 0.18,
  y: 0.78, // ground baseline
  groundY: 0.78,
  vx: 0,
  vy: 0,
  facing: 1, // 1 = right, -1 = left
  onGround: true,
  animTime: 0,
  squash: 1,
  state: "idle", // "idle" | "walk" | "run" | "jump" | "dash"
  jumpQueued: false,
  dashQueued: false,
  dashTimer: 0,
  dashCooldown: 0,
  dashDir: 1,
  afterimages: [],
  dashParticles: [],
  hazardCooldown: 0,
  hitFlash: 0,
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
  platforms: [
    { x: 0.21, y: 0.62, w: 0.12, h: 0.028 },
    { x: 0.49, y: 0.57, w: 0.14, h: 0.028 },
    { x: 0.76, y: 0.61, w: 0.12, h: 0.028 },
  ],
  vents: [
    { x: 0.15, y: 0.71, power: 1.0, timer: 1.5, cycle: 7.5, warnDuration: 1.6, eruptDuration: 1.4, phase: "calm" },
    { x: 0.43, y: 0.73, power: 0.85, timer: 4.0, cycle: 8.5, warnDuration: 1.6, eruptDuration: 1.3, phase: "calm" },
    { x: 0.78, y: 0.70, power: 1.1, timer: 6.2, cycle: 9.0, warnDuration: 1.8, eruptDuration: 1.5, phase: "calm" },
  ],
  towers: [
    { x: 0.29, y: 0.68, w: 0.042, h: 0.24, hue: "#38bdf8", angle: 0, speed: 2.2, baseSpeed: 2.2, pulse: 0 },
    { x: 0.56, y: 0.66, w: 0.052, h: 0.30, hue: "#34d399", angle: 1.4, speed: 2.8, baseSpeed: 2.8, pulse: 0 },
    { x: 0.82, y: 0.67, w: 0.038, h: 0.21, hue: "#fbbf24", angle: 2.6, speed: 2.0, baseSpeed: 2.0, pulse: 0 },
  ],
  steam: [],
  streams: Array.from({ length: 7 }, (_, i) => ({
    x: (i / 7) * 1.1 - 0.1,
    y: 0.18 + (i % 4) * 0.16,
    len: 0.12 + (i % 3) * 0.05,
    speed: 0.09 + (i % 3) * 0.045,
    amp: 0.012 + (i % 2) * 0.006,
  })),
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

function updateStreams(dt) {
  const windFactor = 0.7 + state.windSpeed * 0.08;
  for (const s of environment.streams) {
    s.x += s.speed * windFactor * dt;
    if (s.x - s.len > 1.05) {
      s.x = -0.15;
    }
  }
}

function updateSteam(dt) {
  // Update timed geyser eruption cycles and emit steam accordingly
  for (const vent of environment.vents) {
    vent.timer = (vent.timer + dt) % vent.cycle;
    const warnStart = vent.cycle - vent.warnDuration - vent.eruptDuration;
    const eruptStart = vent.cycle - vent.eruptDuration;

    if (vent.timer >= eruptStart) {
      vent.phase = "erupting";
      // Dense pressurized eruption steam particles
      if (Math.random() < dt * 28 * vent.power) {
        environment.steam.push({
          x: vent.x + (Math.random() - 0.5) * 0.022,
          y: vent.y - 0.01,
          vx: (Math.random() - 0.5) * 0.035,
          vy: -(0.34 + Math.random() * 0.22) * vent.power,
          r: 0.016 + Math.random() * 0.016,
          growth: 0.055 + Math.random() * 0.035,
          life: 0,
          maxLife: 0.9 + Math.random() * 0.6,
        });
      }
      // Updraft launches player upward if standing over an erupting geyser
      if (Math.abs(player.x - vent.x) < 0.045 && player.y >= vent.y - 0.25 && player.dashTimer <= 0) {
        player.vy = Math.min(player.vy, -0.78);
        player.onGround = false;
        player.squash = 1.2;
      }
    } else if (vent.timer >= warnStart) {
      vent.phase = "warning";
      // Faster warning steam puffs
      if (Math.random() < dt * 14 * vent.power) {
        spawnSteamParticle(vent);
      }
    } else {
      vent.phase = "calm";
      if (Math.random() < dt * 6 * vent.power) {
        spawnSteamParticle(vent);
      }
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
  const level = getCurrentLevel();
  scoreEl.textContent = Math.floor(state.score);
  const degrees = Math.round(
    ((((state.playerPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) * 180) / Math.PI
  );
  phaseEl.textContent = `${degrees}°`;
  steamPressureEl.textContent = `${Math.round(state.steamPressure)} kPa`;
  windSpeedEl.textContent = `${state.windSpeed.toFixed(1)} m/s`;

  const activeTarget = state.activeTower && state.activeTower.targetWind
    ? state.activeTower.targetWind
    : level.targets[0];
  targetSpeedEl.textContent = `${activeTarget.toFixed(1)} m/s`;

  levelEl.textContent = `${state.levelIndex + 1} / ${LEVELS.length}`;
  levelNameEl.textContent = level.name;

  integrityTextEl.textContent = "♥".repeat(state.integrity) + "♡".repeat(Math.max(0, 3 - state.integrity));
  integrityTextEl.style.color = state.integrity === 1 ? "#f97316" : "#34d399";

  const secs = Math.max(0, Math.ceil(state.timeRemaining));
  timerTextEl.textContent = `${secs}s`;
  timerTextEl.style.color = secs <= 15 ? "#f97316" : "#e6ecff";

  const b1 = Math.max(0, Math.min(100, state.batteries[0]));
  const b2 = Math.max(0, Math.min(100, state.batteries[1]));
  batteryBar1El.style.width = `${b1}%`;
  batteryBar2El.style.width = `${b2}%`;
  const readyCells = (b1 >= 100 ? 1 : 0) + (b2 >= 100 ? 1 : 0);
  batteryTextEl.textContent = `${readyCells}/2`;

  const progressPct = Math.round(
    Math.min(100, (state.calibratedCount / environment.towers.length) * 70 + state.lockProgress * 30)
  );
  progressBarEl.style.width = `${progressPct}%`;
  progressTextEl.textContent = `${state.calibratedCount}/${environment.towers.length}`;
}

function showOverlay(title, desc, buttonText) {
  overlayTitleEl.textContent = title;
  overlayDescEl.textContent = desc;
  startBtn.textContent = buttonText;
  overlayEl.classList.remove("hidden");
}

function resetGame(levelIdx = 0) {
  state.mode = "menu";
  state.running = false;
  state.integrity = 3;
  state.levelIndex = levelIdx;
  state.timeRemaining = LEVELS[levelIdx].timeLimit;
  state.lockProgress = 0;
  state.levelCleared = false;
  state.victoryTimer = 0;
  state.victoryParticles = [];
  state.batteries = [100, 100];
  state.battery = 100;
  state.calibratedCount = 0;
  if (levelIdx === 0) {
    state.score = 0;
    state.tutorial = { moved: false, jumpedOrDashed: false, interacted: false };
  }
  state.playerPhase = 0;
  state.desiredPhase = 0;
  state.targetPhase = Math.random() * Math.PI * 2;
  state.time = 0;
  environment.steam = [];
  player.x = 0.18;
  player.y = player.groundY;
  player.vx = 0;
  player.vy = 0;
  player.facing = 1;
  player.onGround = true;
  player.animTime = 0;
  player.squash = 1;
  player.state = "idle";
  player.jumpQueued = false;
  player.dashQueued = false;
  player.dashTimer = 0;
  player.dashCooldown = 0;
  player.afterimages = [];
  player.dashParticles = [];

  const level = getCurrentLevel();
  environment.towers = LEVEL_TOWERS[levelIdx].map((t) => ({ ...t }));
  environment.platforms = LEVEL_PLATFORMS[levelIdx].map((p) => ({ ...p }));
  environment.vents = LEVEL_VENTS[levelIdx].map((v) => ({ ...v }));
  environment.towers.forEach((tower, i) => {
    tower.speed = tower.baseSpeed;
    tower.pulse = 0;
    tower.targetWind = level.targets[i];
    tower.calibrated = false;
  });

  updateHUD();
  draw();
}

function startGame() {
  if (state.mode === "paused") {
    state.mode = "playing";
    state.running = true;
    pauseBtn.textContent = "Pause";
    overlayEl.classList.add("hidden");
    state.lastTimestamp = performance.now();
    state.rafId = requestAnimationFrame(gameLoop);
    return;
  }
  if (state.mode === "victory") {
    const nextIdx = state.levelIndex + 1 < LEVELS.length ? state.levelIndex + 1 : 0;
    resetGame(nextIdx);
  } else if (state.mode === "gameover") {
    resetGame(state.levelIndex);
  }
  if (state.running) return;
  state.mode = "playing";
  state.running = true;
  pauseBtn.textContent = "Pause";
  overlayEl.classList.add("hidden");
  ensureAudio();
  startMusicLoop();
  state.lastTimestamp = performance.now();
  state.rafId = requestAnimationFrame(gameLoop);
}

function togglePause() {
  if (state.mode === "playing") {
    state.mode = "paused";
    state.running = false;
    pauseBtn.textContent = "Resume";
    showOverlay(
      "Paused",
      "Take a breath—the geothermal field is on hold. Press P / Esc or click Resume to continue.",
      "Resume"
    );
  } else if (state.mode === "paused") {
    startGame();
  }
}

function triggerGameOver(reason = "Suit integrity reached 0 in the boiling geothermal pools. Try again!") {
  state.mode = "gameover";
  state.running = false;
  pauseBtn.textContent = "Pause";
  sfx.gameover();
  showOverlay("Game Over", reason, "Restart Level");
}

function getAlignment() {
  const diff = Math.abs(Math.sin((state.playerPhase - state.targetPhase) / 2));
  return 1 - diff;
}

function updatePlayer(dt) {
  const moveDir = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
  const walkSpeed = 0.22;
  const runSpeed = 0.39;
  const dashSpeed = 0.98;

  // Dash cooldown
  player.dashCooldown = Math.max(0, player.dashCooldown - dt);

  if (moveDir !== 0) {
    state.tutorial.moved = true;
  }
  if (player.dashTimer > 0) {
    state.tutorial.jumpedOrDashed = true;
  }

  // Trigger high-speed dash if queued, off cooldown, and at least one battery cell is full
  const hasFullCell = state.batteries[1] >= 100 || state.batteries[0] >= 100;
  if (player.dashQueued && player.dashCooldown <= 0 && hasFullCell) {
    player.dashDir = moveDir !== 0 ? moveDir : player.facing;
    player.facing = player.dashDir;
    player.dashTimer = 0.18;
    player.dashCooldown = 0.45;
    player.vx = player.dashDir * dashSpeed;
    player.vy = 0;
    player.squash = 0.8;
    // Drain the highest full battery cell during the dash
    if (state.batteries[1] >= 100) {
      state.batteries[1] = 0;
    } else {
      state.batteries[0] = 0;
    }
    state.battery = (state.batteries[0] + state.batteries[1]) / 2;
    // Burst of wind sparks on dash start
    sfx.dash();
    for (let i = 0; i < 10; i++) {
      player.dashParticles.push({
        x: player.x,
        y: player.y - 0.02 - Math.random() * 0.055,
        vx: -player.dashDir * (0.25 + Math.random() * 0.4),
        vy: (Math.random() - 0.5) * 0.12,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.2,
        len: 8 + Math.random() * 14,
      });
    }
  }
  player.dashQueued = false;

  if (player.dashTimer > 0) {
    player.dashTimer = Math.max(0, player.dashTimer - dt);
    player.vx = player.dashDir * dashSpeed;
    player.vy = 0; // brief anti-gravity feel during dash
    // Record afterimage ghost trail
    player.afterimages.push({
      x: player.x,
      y: player.y,
      facing: player.facing,
      life: 0,
      maxLife: 0.22,
    });
  } else {
    const targetSpeed = moveDir * (state.keys.run ? runSpeed : walkSpeed);

    // Smooth acceleration / deceleration
    const accel = player.onGround ? 14 : 7;
    const blend = 1 - Math.exp(-accel * dt);
    player.vx += (targetSpeed - player.vx) * blend;

    if (moveDir !== 0) {
      player.facing = moveDir;
    }

    // Jump
    const jumpVelocity = -0.62;
    if (player.jumpQueued && player.onGround) {
      player.vy = jumpVelocity;
      player.onGround = false;
      player.squash = 1.22; // stretch on takeoff
      state.tutorial.jumpedOrDashed = true;
      sfx.jump();
    }
    player.jumpQueued = false;

    // Gravity
    const gravity = 1.65;
    player.vy += gravity * dt;
  }

  // Update dash afterimages & particles
  for (let i = player.afterimages.length - 1; i >= 0; i--) {
    player.afterimages[i].life += dt;
    if (player.afterimages[i].life >= player.afterimages[i].maxLife) {
      player.afterimages.splice(i, 1);
    }
  }
  for (let i = player.dashParticles.length - 1; i >= 0; i--) {
    const p = player.dashParticles[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      player.dashParticles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }

  // Integrate position (save previous y for one-way platform landing)
  const prevY = player.y;
  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // Update hazard timers
  player.hazardCooldown = Math.max(0, player.hazardCooldown - dt);
  player.hitFlash = Math.max(0, player.hitFlash - dt * 2.5);

  // Wall collisions (left & right canyon walls)
  const wallLeft = 0.032;
  const wallRight = 0.968;
  const halfW = 0.016;
  if (player.x - halfW < wallLeft) {
    player.x = wallLeft + halfW;
    player.vx = 0;
  } else if (player.x + halfW > wallRight) {
    player.x = wallRight - halfW;
    player.vx = 0;
  }

  // Track whether player landed on a surface this frame
  let landed = false;

  // Platform collisions (one-way ledges from above)
  for (const plat of environment.platforms) {
    const withinX = player.x + halfW > plat.x - plat.w / 2 && player.x - halfW < plat.x + plat.w / 2;
    if (withinX && player.vy >= 0 && prevY <= plat.y + 0.015 && player.y >= plat.y) {
      if (!player.onGround && player.vy > 0.12) {
        player.squash = 0.78;
      }
      player.y = plat.y;
      player.vy = 0;
      player.onGround = true;
      landed = true;
    }
  }

  // Tower base collisions (stand on top or bump softly off the pedestal)
  for (const tower of environment.towers) {
    const towerHalfW = tower.w * 0.45;
    const towerTop = tower.y - tower.h * 0.12;
    const withinX = player.x + halfW > tower.x - towerHalfW && player.x - halfW < tower.x + towerHalfW;

    if (withinX && player.vy >= 0 && prevY <= towerTop + 0.015 && player.y >= towerTop) {
      player.y = towerTop;
      player.vy = 0;
      player.onGround = true;
      landed = true;
    } else if (withinX && player.y > towerTop + 0.02 && player.y <= tower.y + 0.04) {
      if (player.x < tower.x) {
        player.x = tower.x - towerHalfW - halfW;
      } else {
        player.x = tower.x + towerHalfW + halfW;
      }
      player.vx *= -0.25;
    }
  }

  // Ground collision
  if (player.y >= player.groundY) {
    if (!player.onGround && player.vy > 0.12) {
      player.squash = 0.78; // squash on landing
    }
    player.y = player.groundY;
    player.vy = 0;
    player.onGround = true;
    landed = true;
  }

  if (!landed && player.y < player.groundY) {
    player.onGround = false;
  }

  // Environmental hazard collisions: boiling geothermal pools
  if (player.hazardCooldown <= 0 && player.y >= player.groundY - 0.01) {
    for (const pool of environment.pools) {
      const dx = (player.x - pool.x) / (pool.rx * 0.85);
      if (Math.abs(dx) < 1) {
        player.vy = -0.48; // bounce up out of the hot pool
        player.onGround = false;
        player.hazardCooldown = 0.9;
        player.hitFlash = 1;
        state.integrity = Math.max(0, state.integrity - 1);
        sfx.hazard();
        // Drain a bit of active battery cell on hazard hit
        if (state.batteries[1] > 0) {
          state.batteries[1] = Math.max(0, state.batteries[1] - 25);
        } else {
          state.batteries[0] = Math.max(0, state.batteries[0] - 25);
        }
        state.battery = (state.batteries[0] + state.batteries[1]) / 2;
        if (state.integrity <= 0) {
          triggerGameOver();
        }
        break;
      }
    }
  }

  // Smoothly recover squash/stretch back to 1
  player.squash += (1 - player.squash) * (1 - Math.exp(-14 * dt));

  // Animation state & cycle
  const absSpeed = Math.abs(player.vx);
  if (player.dashTimer > 0) {
    player.state = "dash";
    player.animTime += dt * 20;
  } else if (!player.onGround) {
    player.state = "jump";
    player.animTime += dt * 4;
  } else if (absSpeed > 0.28) {
    player.state = "run";
    player.animTime += dt * 15;
  } else if (absSpeed > 0.025) {
    player.state = "walk";
    player.animTime += dt * 9;
  } else {
    player.state = "idle";
    player.animTime += dt * 2.5;
  }
}

const INTERACT_RADIUS = 0.13;

function getNearbyTowers() {
  return environment.towers.filter((tower) => {
    const dx = Math.abs(player.x - tower.x);
    const dy = Math.abs(player.y - tower.y);
    return dx <= INTERACT_RADIUS && dy <= 0.19;
  });
}

function getNearestTower() {
  const nearby = getNearbyTowers();
  if (nearby.length === 0) return null;
  let nearest = nearby[0];
  let bestDist = Math.hypot(player.x - nearest.x, player.y - nearest.y);
  for (const tower of nearby) {
    const d = Math.hypot(player.x - tower.x, player.y - tower.y);
    if (d < bestDist) {
      bestDist = d;
      nearest = tower;
    }
  }
  return nearest;
}

function interactWithTower(tower) {
  if (!tower || !state.running) return;
  const diff = (tower.targetWind || 10) - (tower.windSpeed || 0);
  // Nudge rotor speed toward the tower's target wind speed
  const nudge = Math.max(-5, Math.min(5, diff * 0.65));
  tower.speed = Math.max(-20, Math.min(20, tower.speed + nudge));
  tower.pulse = 1;
  state.battery = Math.max(0, state.battery - 4);
  state.score += 15;
  state.tutorial.interacted = true;
  sfx.interact();
}

function calculateTowerWindSpeed(tower) {
  // Steam pressure contribution from nearby geothermal vents (weighted by distance)
  let localSteam = 0;
  for (const vent of environment.vents) {
    const dist = Math.abs(tower.x - vent.x);
    const influence = Math.max(0, 1 - dist / 0.45);
    const ventPulse = 0.78 + 0.22 * Math.sin(state.time * 1.4 + vent.x * 12);
    localSteam += influence * vent.power * ventPulse;
  }
  const pressureFactor = (state.steamPressure / 100) * (0.65 + localSteam * 0.45);

  // Rotor angle factor: cup alignment catching the crosswind (3-fold symmetry)
  const angleFactor = 0.55 + 0.45 * Math.abs(Math.sin(tower.angle * 1.5));

  // Combine rotor angular speed, rotor angle, and steam pressure into m/s
  const spinContribution = Math.abs(tower.speed) * 1.15;
  return spinContribution * angleFactor + pressureFactor * 6.5;
}

function spawnVictoryBurst() {
  state.victoryParticles = [];
  for (const tower of environment.towers) {
    const hubY = tower.y - tower.h * 1.14;
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 * i) / 16 + Math.random() * 0.2;
      const spd = 0.14 + Math.random() * 0.22;
      state.victoryParticles.push({
        x: tower.x,
        y: hubY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 0.1,
        life: 0,
        maxLife: 1.1 + Math.random() * 0.6,
        color: i % 2 === 0 ? "#34d399" : tower.hue,
        size: 3 + Math.random() * 3,
      });
    }
  }
}

function updateVictory(dt) {
  if (state.victoryTimer <= 0) return false;
  state.victoryTimer = Math.max(0, state.victoryTimer - dt);

  for (let i = state.victoryParticles.length - 1; i >= 0; i--) {
    const p = state.victoryParticles[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      state.victoryParticles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 0.32 * dt; // gentle gravity
  }

  if (state.victoryTimer <= 0) {
    state.mode = "victory";
    state.running = false;
    pauseBtn.textContent = "Pause";
    const level = getCurrentLevel();
    if (state.levelIndex + 1 < LEVELS.length) {
      const nextLevel = LEVELS[state.levelIndex + 1];
      showOverlay(
        `🔓 Level 2 Unlocked!`,
        `${level.name} Complete! ${nextLevel.description}`,
        "Start Level 2"
      );
    } else {
      showOverlay(
        "All Puzzles Calibrated!",
        `You stabilized the geothermal interferometer field with a score of ${Math.floor(state.score)}.`,
        "Play Again"
      );
    }
  }
  return true;
}

function updateTowers(dt) {
  const level = getCurrentLevel();
  const nearest = getNearestTower();
  if (!state.dragTower) {
    state.activeTower = nearest;
  }

  // Dynamic geothermal steam pressure based on current level
  state.steamPressure =
    level.steamBase +
    Math.sin(state.time * level.steamFreq) * level.steamAmp +
    Math.sin(state.time * level.steamFreq * 2.1) * (level.steamAmp * 0.4);

  let totalWind = 0;
  let allCalibrated = true;
  let calibratedCount = 0;
  let draining = false;

  for (let i = 0; i < environment.towers.length; i++) {
    const tower = environment.towers[i];
    tower.targetWind = level.targets[i];

    // Direct keyboard rotation on the active (nearest) tower
    if (tower === state.activeTower && !state.dragTower) {
      const rotInput = (state.keys.rotateCW ? 1 : 0) - (state.keys.rotateCCW ? 1 : 0);
      if (rotInput !== 0 && state.battery > 0) {
        const manualSpeed = 12;
        tower.speed += (rotInput * manualSpeed - tower.speed) * (1 - Math.exp(-10 * dt));
        tower.pulse = Math.min(1, tower.pulse + dt * 2.5);
        state.score += 18 * dt;
        draining = true;
      }
    }

    // Player draft boosts rotor when passing near the tower
    const dist = Math.abs(player.x - tower.x);
    if (dist < 0.075 && Math.abs(player.vx) > 0.05 && tower !== state.dragTower) {
      tower.speed = Math.min(18, tower.speed + Math.abs(player.vx) * 28 * dt);
      tower.pulse = Math.min(1, tower.pulse + dt * 3);
    }

    // Skip ambient breeze decay while player is dragging this rotor directly
    if (tower !== state.dragTower) {
      const pressureBoost = (state.steamPressure / 100) * 1.1;
      const breeze = tower.baseSpeed + pressureBoost + Math.sin(state.time * 0.7 + tower.x * 5) * 0.6;
      tower.speed += (breeze - tower.speed) * (1 - Math.exp(-1.4 * dt));
      tower.angle += tower.speed * dt;
    }

    const prevCalibrated = tower.calibrated;
    tower.windSpeed = calculateTowerWindSpeed(tower);
    tower.calibrated = Math.abs(tower.windSpeed - tower.targetWind) <= level.tolerance;
    if (tower.calibrated && !prevCalibrated) {
      sfx.calibrated();
    }
    if (tower.calibrated) {
      calibratedCount++;
    } else {
      allCalibrated = false;
    }

    totalWind += tower.windSpeed;
    tower.pulse = Math.max(0, tower.pulse - dt * 1.6);
  }

  state.calibratedCount = calibratedCount;
  state.windSpeed = totalWind / environment.towers.length;

  // Recharge the two battery cells sequentially over time (faster with calibrated towers)
  if (draining || state.dragTower) {
    const drain = 12 * dt;
    if (state.batteries[1] > 0) {
      state.batteries[1] = Math.max(0, state.batteries[1] - drain);
    } else {
      state.batteries[0] = Math.max(0, state.batteries[0] - drain);
    }
  } else {
    const recharge = (26 + calibratedCount * 8) * dt;
    if (state.batteries[0] < 100) {
      state.batteries[0] = Math.min(100, state.batteries[0] + recharge);
    } else if (state.batteries[1] < 100) {
      state.batteries[1] = Math.min(100, state.batteries[1] + recharge);
    }
  }
  state.battery = (state.batteries[0] + state.batteries[1]) / 2;

  // Fill calibration lock progress when all towers are within target tolerance
  if (allCalibrated && !state.levelCleared) {
    state.lockProgress = Math.min(1, state.lockProgress + dt / level.lockDuration);
    if (state.lockProgress >= 1) {
      state.levelCleared = true;
      state.score += 250 * (state.levelIndex + 1);
      if (state.levelIndex === 0) {
        state.level2Unlocked = true;
      }
      state.victoryTimer = 1.65;
      spawnVictoryBurst();
      sfx.victory();
      updateHUD();
    }
  } else if (!state.levelCleared) {
    state.lockProgress = Math.max(0, state.lockProgress - dt * 0.6);
  }
}

function boostTower(tower, amount = 9) {
  tower.speed = Math.min(20, tower.speed + amount);
  tower.pulse = 1;
  state.score += 10;
}

function getTowerAtPoint(normX, normY) {
  for (const tower of environment.towers) {
    const dx = Math.abs(normX - tower.x);
    const topY = tower.y - tower.h - 0.07;
    if (dx <= Math.max(0.045, tower.w * 1.1) && normY >= topY && normY <= tower.y + 0.02) {
      return tower;
    }
  }
  return null;
}

function update(dt) {
  state.time += dt;

  // Level countdown timer (failure condition if time expires before victory)
  if (state.mode === "playing" && !state.levelCleared) {
    state.timeRemaining = Math.max(0, state.timeRemaining - dt);
    if (state.timeRemaining <= 0) {
      triggerGameOver(
        `Time expired on ${getCurrentLevel().name}! Calibrate all towers before the countdown hits 0s.`
      );
      updateHUD();
      return;
    }
  }

  const smoothing = 1 - Math.exp(-12 * dt);
  state.playerPhase += (state.desiredPhase - state.playerPhase) * smoothing;

  state.targetPhase += Math.sin(state.time * 0.45) * 0.4 * dt;

  const alignment = getAlignment();
  if (alignment > 0.9) {
    state.score += alignment * 40 * dt;
  }

  updatePlayer(dt);
  updateTowers(dt);
  updateStreams(dt);
  updateSteam(dt);
  updateVictory(dt);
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

    // Warning ground ring & icon before eruption
    if (vent.phase === "warning") {
      const flash = 0.5 + 0.5 * Math.sin(state.time * 18);
      ctx.strokeStyle = `rgba(251, 146, 60, ${0.45 + flash * 0.5})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2, r * (1.8 + flash * 0.7), r * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Floating warning badge
      const wy = cy - r * 2.8 - flash * 4;
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.moveTo(cx, wy - 8);
      ctx.lineTo(cx + 8, wy + 6);
      ctx.lineTo(cx - 8, wy + 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 9px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("!", cx, wy + 4);
    }

    // Pressurized geyser column during eruption
    if (vent.phase === "erupting") {
      const colH = h * (0.34 + 0.05 * Math.sin(state.time * 28)) * vent.power;
      const grad = ctx.createLinearGradient(cx, cy, cx, cy - colH);
      grad.addColorStop(0, "rgba(255, 255, 255, 0.78)");
      grad.addColorStop(0.35, "rgba(186, 230, 253, 0.52)");
      grad.addColorStop(1, "rgba(226, 232, 240, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.65, cy - r * 0.45);
      ctx.lineTo(cx - r * 1.45, cy - colH);
      ctx.lineTo(cx + r * 1.45, cy - colH);
      ctx.lineTo(cx + r * 0.65, cy - r * 0.45);
      ctx.closePath();
      ctx.fill();
    }

    // Fissure cone
    ctx.fillStyle = "#1f2430";
    ctx.beginPath();
    ctx.moveTo(cx - r * 1.4, cy + r * 0.35);
    ctx.lineTo(cx - r * 0.65, cy - r * 0.55);
    ctx.lineTo(cx + r * 0.65, cy - r * 0.55);
    ctx.lineTo(cx + r * 1.4, cy + r * 0.35);
    ctx.closePath();
    ctx.fill();

    // Glowing vent opening (intensifies during warning & eruption)
    const pulse =
      vent.phase === "erupting"
        ? 1.0
        : vent.phase === "warning"
        ? 0.75 + Math.sin(state.time * 18) * 0.25
        : 0.75 + Math.sin(state.time * 4 + cx) * 0.25;
    const ventColor =
      vent.phase === "erupting"
        ? `rgba(186, 230, 253, ${0.9 * pulse})`
        : vent.phase === "warning"
        ? `rgba(249, 115, 22, ${0.95 * pulse})`
        : `rgba(251, 146, 60, ${0.55 * pulse})`;
    ctx.fillStyle = ventColor;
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

  // Anemometer rotor mast above the tower
  const mastTopY = topY - th * 0.14;
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = Math.max(2, tw * 0.1);
  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.lineTo(cx, mastTopY);
  ctx.stroke();

  // Subtle dashed halo indicating the active/selectable rotor for keyboard/mouse rotation
  if (tower === state.activeTower || tower === state.dragTower) {
    ctx.save();
    ctx.strokeStyle = tower.hue;
    ctx.globalAlpha = tower === state.dragTower ? 0.75 : 0.35;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(cx, mastTopY, tw * 1.15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Interactive energy ring pulse
  if (tower.pulse > 0.02) {
    const ringR = tw * (0.45 + (1 - tower.pulse) * 1.6);
    ctx.strokeStyle = tower.hue;
    ctx.globalAlpha = tower.pulse * 0.65;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, mastTopY, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Rotating 3-cup anemometer rotor (pseudo-3D depth sorting)
  const armSpan = tw * 0.95;
  const cupRadius = Math.max(4, tw * 0.2);

  // Spinning rotor motion-blur arc when turning quickly
  const absSpin = Math.abs(tower.speed);
  if (absSpin > 4.2) {
    const blurAlpha = Math.min(0.55, (absSpin - 4.2) * 0.05);
    ctx.strokeStyle = tower.hue;
    ctx.globalAlpha = blurAlpha;
    ctx.lineWidth = Math.max(2, tw * 0.09);
    ctx.beginPath();
    ctx.ellipse(cx, mastTopY, armSpan * 0.96, tw * 0.2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const cups = [];
  for (let i = 0; i < 3; i++) {
    const a = tower.angle + (i * Math.PI * 2) / 3;
    const xOffset = Math.cos(a) * armSpan;
    const depth = Math.sin(a); // -1 back, +1 front
    cups.push({ xOffset, depth, angle: a });
  }
  cups.sort((a, b) => a.depth - b.depth);

  // Back cups, hub, then front cups
  for (const cup of cups) {
    if (cup.depth >= 0) continue;
    drawAnemometerCup(cx, mastTopY, cup, cupRadius, tower.hue);
  }

  // Glowing center hub
  const energyGlow = 0.55 + Math.min(0.45, (tower.speed - tower.baseSpeed) * 0.06);
  const glow = ctx.createRadialGradient(cx, mastTopY, 1, cx, mastTopY, tw * 0.7);
  glow.addColorStop(0, tower.hue);
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.globalAlpha = energyGlow;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, mastTopY, tw * 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = tower.hue;
  ctx.beginPath();
  ctx.arc(cx, mastTopY, Math.max(3, tw * 0.14), 0, Math.PI * 2);
  ctx.fill();

  for (const cup of cups) {
    if (cup.depth < 0) continue;
    drawAnemometerCup(cx, mastTopY, cup, cupRadius, tower.hue);
  }

  // Calibration readout above every tower (current / target m/s)
  const labelY = mastTopY - tw * 1.45;
  ctx.font = `600 ${Math.max(10, Math.round(view.width * 0.0135))}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillStyle = tower.calibrated ? "#34d399" : tower.hue;
  const cur = (tower.windSpeed || 0).toFixed(1);
  const tgt = (tower.targetWind || 0).toFixed(1);
  ctx.fillText(tower.calibrated ? `✓ ${cur} / ${tgt}` : `${cur} / ${tgt}`, cx, labelY);

  // Floating proximity prompt when player approaches and selects this tower
  const isNearby = Math.abs(player.x - tower.x) <= INTERACT_RADIUS;
  if (isNearby && tower === state.activeTower && state.running) {
    const promptY = labelY - Math.max(16, view.height * 0.042);
    const promptText = tower.calibrated ? "[F] Re-tune" : "[F] Interact • Q/E";
    ctx.font = `600 ${Math.max(9, Math.round(view.width * 0.012))}px system-ui, sans-serif`;
    const textW = ctx.measureText(promptText).width + 12;
    const pillH = Math.max(16, view.height * 0.036);

    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    ctx.strokeStyle = tower.calibrated ? "#34d399" : tower.hue;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx - textW / 2, promptY - pillH / 2, textW, pillH, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.fillText(promptText, cx, promptY + 4);
  }
}

function drawAnemometerCup(cx, hubY, cup, cupRadius, hue) {
  const cupX = cx + cup.xOffset;
  const cupY = hubY + cup.depth * 3;
  const depthScale = 0.78 + (cup.depth + 1) * 0.16;
  const r = cupRadius * depthScale;

  // Horizontal arm
  ctx.strokeStyle = cup.depth < 0 ? "#64748b" : "#cbd5e1";
  ctx.lineWidth = Math.max(1.5, r * 0.32);
  ctx.beginPath();
  ctx.moveTo(cx, hubY);
  ctx.lineTo(cupX, cupY);
  ctx.stroke();

  // Hemispherical wind cup
  ctx.fillStyle = cup.depth < 0 ? "#334155" : "#e2e8f0";
  ctx.beginPath();
  ctx.arc(cupX, cupY, r, 0, Math.PI * 2);
  ctx.fill();

  // Inner colored rim showing cup orientation
  ctx.strokeStyle = hue;
  ctx.lineWidth = Math.max(1.2, r * 0.28);
  ctx.beginPath();
  ctx.arc(cupX, cupY, r * 0.78, cup.angle - 1.1, cup.angle + 1.1);
  ctx.stroke();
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

function drawPlayer() {
  const { width: w, height: h } = view;
  const px = player.x * w;
  const py = player.y * h;
  const groundPy = player.groundY * h;
  const scale = Math.max(0.7, Math.min(1.25, h / 460));

  // Dash speed lines / wind sparks
  for (const p of player.dashParticles) {
    const alpha = 1 - p.life / p.maxLife;
    const x = p.x * w;
    const y = p.y * h;
    ctx.strokeStyle = `rgba(125, 211, 252, ${alpha * 0.9})`;
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.sign(p.vx) * p.len * scale, y);
    ctx.stroke();
  }

  // Dash afterimage ghost trail
  for (const img of player.afterimages) {
    const alpha = (1 - img.life / img.maxLife) * 0.38;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(img.x * w, img.y * h);
    ctx.scale(img.facing * 1.15, 0.92);
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.roundRect(-8 * scale, -39 * scale, 16 * scale, 26 * scale, 6 * scale);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -47 * scale, 8 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Ground shadow shrinks as player jumps higher
  const heightAboveGround = Math.max(0, groundPy - py);
  const shadowFactor = Math.max(0.35, 1 - heightAboveGround / (h * 0.35));
  ctx.fillStyle = `rgba(0, 0, 0, ${0.42 * shadowFactor})`;
  ctx.beginPath();
  ctx.ellipse(px, groundPy + 2, 16 * scale * shadowFactor, 5 * scale * shadowFactor, 0, 0, Math.PI * 2);
  ctx.fill();

  const swing =
    player.state === "run"
      ? Math.sin(player.animTime) * 0.72
      : player.state === "walk"
      ? Math.sin(player.animTime) * 0.42
      : player.state === "jump"
      ? 0.48
      : Math.sin(player.animTime) * 0.04;

  const bob =
    player.state === "run"
      ? Math.abs(Math.cos(player.animTime)) * -4 * scale
      : player.state === "walk"
      ? Math.abs(Math.cos(player.animTime)) * -2 * scale
      : player.state === "idle"
      ? Math.sin(player.animTime) * 1.2 * scale
      : 0;

  const lean = player.state === "run" ? 0.18 : player.state === "walk" ? 0.06 : 0;

  ctx.save();
  ctx.translate(px, py + bob);
  ctx.scale(player.facing * (1 / Math.sqrt(player.squash)), player.squash);
  ctx.rotate(lean);

  const legLen = 17 * scale;
  const armLen = 14 * scale;

  // Back leg
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 5 * scale;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, -legLen);
  ctx.lineTo(Math.sin(-swing) * legLen, 0);
  ctx.stroke();

  // Back arm
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 4.2 * scale;
  ctx.beginPath();
  ctx.moveTo(0, -legLen - 16 * scale);
  ctx.lineTo(Math.sin(swing) * armLen, -legLen - 16 * scale + Math.cos(swing) * armLen);
  ctx.stroke();

  // Backpack / interferometer pack
  ctx.fillStyle = "#475569";
  ctx.beginPath();
  ctx.roundRect(-14 * scale, -legLen - 20 * scale, 9 * scale, 16 * scale, 3 * scale);
  ctx.fill();
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(-12 * scale, -legLen - 16 * scale, 4 * scale, 6 * scale);

  // Torso / jacket
  ctx.fillStyle = "#0ea5e9";
  ctx.beginPath();
  ctx.roundRect(-7 * scale, -legLen - 22 * scale, 14 * scale, 22 * scale, 5 * scale);
  ctx.fill();

  // Front leg
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 5.2 * scale;
  ctx.beginPath();
  ctx.moveTo(0, -legLen);
  ctx.lineTo(Math.sin(swing) * legLen, 0);
  ctx.stroke();

  // Front arm
  ctx.strokeStyle = "#7dd3fc";
  ctx.lineWidth = 4.2 * scale;
  ctx.beginPath();
  ctx.moveTo(0, -legLen - 16 * scale);
  ctx.lineTo(Math.sin(-swing) * armLen, -legLen - 16 * scale + Math.cos(-swing) * armLen);
  ctx.stroke();

  // Head
  const headY = -legLen - 30 * scale;
  ctx.fillStyle = "#e2e8f0";
  ctx.beginPath();
  ctx.arc(0, headY, 8.5 * scale, 0, Math.PI * 2);
  ctx.fill();

  // Visor
  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.roundRect(1 * scale, headY - 3.5 * scale, 8 * scale, 5.5 * scale, 2.5 * scale);
  ctx.fill();

  // Visor glint
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(3 * scale, headY - 2.2 * scale, 4 * scale, 2 * scale);

  ctx.restore();
}

function drawPlatformsAndWalls() {
  const { width: w, height: h } = view;

  // Left & right canyon boundary walls
  ctx.fillStyle = "#181d2a";
  ctx.fillRect(0, h * 0.35, w * 0.032, h * 0.65);
  ctx.fillRect(w * 0.968, h * 0.35, w * 0.032, h * 0.65);
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.032, h * 0.35);
  ctx.lineTo(w * 0.032, h);
  ctx.moveTo(w * 0.968, h * 0.35);
  ctx.lineTo(w * 0.968, h);
  ctx.stroke();

  // Elevated rocky ledges / platforms
  for (const plat of environment.platforms) {
    const px = (plat.x - plat.w / 2) * w;
    const py = plat.y * h;
    const pw = plat.w * w;
    const ph = plat.h * h;

    ctx.fillStyle = "#2b3347";
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 5);
    ctx.fill();

    // Lit top edge so platforms read clearly as standable surfaces
    ctx.fillStyle = "#475569";
    ctx.fillRect(px + 3, py, pw - 6, 3);
  }
}

function drawObjectivesAndVictory() {
  const { width: w, height: h } = view;
  const level = getCurrentLevel();

  // Compact calibration objectives checklist (top-left)
  if (state.running && !state.levelCleared) {
    const boxX = 12;
    const boxY = level.showTutorial ? 48 : 12;
    const boxW = Math.min(185, w * 0.28);
    const rowH = 17;
    const boxH = 26 + environment.towers.length * rowH + (state.lockProgress > 0 ? 12 : 0);

    ctx.fillStyle = "rgba(11, 16, 32, 0.72)";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#94a3b8";
    ctx.font = "700 10px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("OBJECTIVES", boxX + 10, boxY + 14);

    ctx.font = "600 11px system-ui, sans-serif";
    environment.towers.forEach((tower, i) => {
      const y = boxY + 30 + i * rowH;
      ctx.fillStyle = tower.calibrated ? "#34d399" : "#e2e8f0";
      const mark = tower.calibrated ? "✓" : "○";
      const tgt = (tower.targetWind || 0).toFixed(1);
      ctx.fillText(`${mark} Tower ${i + 1}: ${tgt} m/s`, boxX + 10, y);
    });

    if (state.lockProgress > 0) {
      const barY = boxY + boxH - 10;
      ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
      ctx.fillRect(boxX + 10, barY, boxW - 20, 5);
      ctx.fillStyle = "#34d399";
      ctx.fillRect(boxX + 10, barY, (boxW - 20) * state.lockProgress, 5);
    }
  }

  // Victory celebration animation (expanding rings + spark burst + banner)
  if (state.victoryTimer > 0) {
    const progress = 1 - state.victoryTimer / 1.65;

    // Soft emerald sky pulse
    ctx.fillStyle = `rgba(52, 211, 153, ${(1 - progress) * 0.22})`;
    ctx.fillRect(0, 0, w, h);

    // Expanding shockwaves from every tower
    for (const tower of environment.towers) {
      const cx = tower.x * w;
      const cy = (tower.y - tower.h * 1.14) * h;
      const r = 14 + progress * Math.min(w, h) * 0.45;
      ctx.strokeStyle = `rgba(52, 211, 153, ${(1 - progress) * 0.85})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Celebratory spark particles
    for (const p of state.victoryParticles) {
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Victory headline
    const bannerText =
      state.levelIndex === 0 ? "LEVEL 1 CLEARED! LEVEL 2 UNLOCKED" : "FIELD STABILIZED!";
    ctx.font = `800 ${Math.max(16, Math.round(w * 0.032))}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = "#34d399";
    ctx.fillText(bannerText, w / 2, h * 0.26);
  }
}

function drawTutorialBanner() {
  const level = getCurrentLevel();
  if (!level.showTutorial || !state.running) return;

  let text = "";
  if (!state.tutorial.moved) {
    text = "Tutorial 1/4: Press A / D (or ← / →) to walk to the first tower";
  } else if (!state.tutorial.jumpedOrDashed) {
    text = "Tutorial 2/4: Press Space / W to jump or C / X to dash";
  } else if (!state.tutorial.interacted) {
    text = "Tutorial 3/4: Walk up to a tower & press F (or Q/E / Drag) to tune its rotor";
  } else {
    text = `Tutorial 4/4: Match all 3 towers to their target wind speeds (${state.calibratedCount}/3)`;
  }

  const fontSize = Math.max(11, Math.round(view.width * 0.0155));
  ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
  const padX = 16;
  const pillW = Math.min(view.width - 28, ctx.measureText(text).width + padX * 2);
  const pillH = Math.max(26, view.height * 0.062);
  const x = (view.width - pillW) / 2;
  const y = 14;

  ctx.fillStyle = "rgba(11, 16, 32, 0.82)";
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, 999);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#e6ecff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, view.width / 2, y + pillH / 2 + 0.5);
  ctx.textBaseline = "alphabetic";
}

function drawStreams() {
  const { width: w, height: h } = view;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";

  for (const s of environment.streams) {
    const startX = s.x * w;
    const endX = (s.x + s.len) * w;
    const baseY = s.y * h;
    const amp = s.amp * h;

    const grad = ctx.createLinearGradient(startX, baseY, endX, baseY);
    grad.addColorStop(0, "rgba(186, 230, 253, 0)");
    grad.addColorStop(0.5, "rgba(186, 230, 253, 0.22)");
    grad.addColorStop(1, "rgba(186, 230, 253, 0)");

    ctx.strokeStyle = grad;
    ctx.beginPath();
    const steps = 12;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = startX + (endX - startX) * t;
      const y = baseY + Math.sin(t * Math.PI * 2 + state.time * 2.5 + s.y * 10) * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, view.width, view.height);

  drawBackdrop();
  drawStreams();
  drawPools();
  drawPlatformsAndWalls();

  // Draw towers behind foreground rocks/steam for depth
  for (const tower of environment.towers) {
    drawTower(tower);
  }

  drawVents();
  drawSteam();

  for (const rock of environment.rocks) {
    drawRock(rock);
  }

  drawPlayer();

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

  // Brief orange heat flash when hitting a boiling pool hazard
  if (player.hitFlash > 0.02) {
    ctx.fillStyle = `rgba(249, 115, 22, ${player.hitFlash * 0.22})`;
    ctx.fillRect(0, 0, view.width, view.height);
  }

  drawTutorialBanner();
  drawObjectivesAndVictory();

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
  const rect = canvas.getBoundingClientRect();
  const normX = (event.clientX - rect.left) / rect.width;
  const normY = (event.clientY - rect.top) / rect.height;

  if (state.dragTower) {
    const dx = event.clientX - state.lastDragX;
    state.lastDragX = event.clientX;
    if (Math.abs(dx) > 0.5) {
      state.dragMoved = true;
      const deltaAngle = dx * 0.045;
      state.dragTower.angle += deltaAngle;
      state.dragTower.speed = Math.max(-22, Math.min(22, deltaAngle * 42));
      state.dragTower.pulse = 0.85;
      if (state.running) {
        state.score += Math.abs(deltaAngle) * 2;
      }
    }
    canvas.style.cursor = "grabbing";
    return;
  }

  canvas.style.cursor = getTowerAtPoint(normX, normY) ? "grab" : "ns-resize";

  if (!state.running) return;
  state.desiredPhase = (normY - 0.5) * Math.PI * 4;
}

function handlePointerDown(event) {
  const rect = canvas.getBoundingClientRect();
  const normX = (event.clientX - rect.left) / rect.width;
  const normY = (event.clientY - rect.top) / rect.height;

  const hitTower = getTowerAtPoint(normX, normY);
  if (hitTower) {
    state.dragTower = hitTower;
    state.activeTower = hitTower;
    state.lastDragX = event.clientX;
    state.dragMoved = false;
    canvas.style.cursor = "grabbing";
    canvas.setPointerCapture(event.pointerId);
    return;
  }

  if (!state.running) return;
  state.desiredPhase = (normY - 0.5) * Math.PI * 4;
}

function handlePointerUp(event) {
  if (!state.dragTower) return;
  if (!state.dragMoved && state.running) {
    boostTower(state.dragTower);
  }
  state.dragTower = null;
  if (canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }
  canvas.style.cursor = "grab";
}

startBtn.addEventListener("click", startGame);
pauseBtn.addEventListener("click", togglePause);
muteBtn.addEventListener("click", () => {
  audio.muted = !audio.muted;
  muteBtn.textContent = audio.muted ? "Audio: Off" : "Audio: On";
});
resetBtn.addEventListener("click", () => {
  resetGame(0);
  showOverlay(
    "Chronicle Interferometer",
    "Move with A/D, jump with Space/W, dash with C/X, and calibrate all towers to advance.",
    "Start Game"
  );
});

canvas.addEventListener("pointermove", handlePointerMove);
canvas.addEventListener("pointerdown", handlePointerDown);
canvas.addEventListener("pointerup", handlePointerUp);
canvas.addEventListener("pointercancel", handlePointerUp);

window.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
    state.keys.left = true;
  }
  if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
    state.keys.right = true;
  }
  if (event.key === "Shift") {
    state.keys.run = true;
  }
  if (event.key === "p" || event.key === "P" || event.key === "Escape") {
    togglePause();
  }
  if (event.key === "c" || event.key === "C" || event.key === "x" || event.key === "X") {
    if (!state.keys.dash) {
      player.dashQueued = true;
    }
    state.keys.dash = true;
  }
  if (event.key === "q" || event.key === "Q" || event.key === "j" || event.key === "J") {
    state.keys.rotateCCW = true;
  }
  if (event.key === "e" || event.key === "E" || event.key === "l" || event.key === "L") {
    state.keys.rotateCW = true;
  }
  if (event.key === "f" || event.key === "F" || event.key === "Enter") {
    if (state.activeTower) {
      interactWithTower(state.activeTower);
    }
  }
  if (event.key === "Tab") {
    event.preventDefault();
    const nearby = getNearbyTowers();
    if (nearby.length > 0) {
      const idx = nearby.indexOf(state.activeTower);
      state.activeTower = nearby[(idx + 1) % nearby.length];
    }
  }
  if (
    event.key === " " ||
    event.key === "ArrowUp" ||
    event.key === "w" ||
    event.key === "W"
  ) {
    if ([" ", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
    }
    if (!state.keys.jump) {
      player.jumpQueued = true;
    }
    state.keys.jump = true;
  }
});

window.addEventListener("keyup", (event) => {
  if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
    state.keys.left = false;
  }
  if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
    state.keys.right = false;
  }
  if (event.key === "Shift") {
    state.keys.run = false;
  }
  if (event.key === "c" || event.key === "C" || event.key === "x" || event.key === "X") {
    state.keys.dash = false;
  }
  if (event.key === "q" || event.key === "Q" || event.key === "j" || event.key === "J") {
    state.keys.rotateCCW = false;
  }
  if (event.key === "e" || event.key === "E" || event.key === "l" || event.key === "L") {
    state.keys.rotateCW = false;
  }
  if (
    event.key === " " ||
    event.key === "ArrowUp" ||
    event.key === "w" ||
    event.key === "W"
  ) {
    state.keys.jump = false;
  }
});

const resizeObserver = new ResizeObserver(() => resizeCanvas());
resizeObserver.observe(canvas);
window.addEventListener("resize", resizeCanvas);

resizeCanvas();
resetGame();
