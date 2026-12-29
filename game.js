(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("scoreValue");
  const bestEl = document.getElementById("bestValue");
  const segmentEl = document.getElementById("segmentValue");
  const levelEl = document.getElementById("levelValue");
  const healthEl = document.getElementById("healthValue");
  const progressEl = document.getElementById("progressValue");
  const portalEl = document.getElementById("portalValue");
  const phaseEl = document.getElementById("phaseValue");
  const phaseTimerEl = document.getElementById("phaseTimerValue");
  const guideTextEl = document.getElementById("guideText");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayDesc = document.getElementById("overlayDesc");
  const startBtn = document.getElementById("startBtn");
  const hudRestartBtn = document.getElementById("hudRestartBtn");
  const hudHintBtn = document.getElementById("hudHintBtn");
  const hudHelpBtn = document.getElementById("hudHelpBtn");
  const helpModal = document.getElementById("helpModal");
  const closeHelpBtn = document.getElementById("closeHelpBtn");

  const STORAGE_KEY = "hydra_lanisphere_best";
  let bestScore = 0;
  try {
    bestScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
  } catch {
    bestScore = 0;
  }
  if (bestEl) bestEl.textContent = bestScore;

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resize);
  resize();

  const keys = new Set();
  const pointer = { x: width * 0.5, y: height * 0.65, active: false };

  // Sited floodgate locks throughout the aqueduct (temporarily block side paths)
  const floodgateLocks = [
    { id: "west", xRatio: 0.24, yRatio: 0.64, w: 68, h: 18, cycle: 7.0, timer: 0.0, closed: true },
    { id: "east", xRatio: 0.70, yRatio: 0.64, w: 68, h: 18, cycle: 7.0, timer: 3.5, closed: false }
  ];

  let stunTimer = 0;
  let invulnTimer = 0;

  function damagePlayer(amount = 1) {
    if (invulnTimer > 0 || gameState !== "playing") return;
    playerHealth = Math.max(0, playerHealth - amount);
    invulnTimer = 0.85;
    stunTimer = 0.3;
    burst(player.x, player.y, "#ff4f6d", 14);
    updateHUD();
    if (playerHealth <= 0) {
      endGame();
    }
  }

  function drawFloodgateLocks(time) {
    for (const fg of floodgateLocks) {
      const x = width * fg.xRatio;
      const y = height * fg.yRatio;
      ctx.save();
      if (fg.closed) {
        const pulse = 0.7 + Math.sin(time * 6) * 0.3;
        ctx.fillStyle = "rgba(42, 8, 16, 0.9)";
        ctx.fillRect(x, y, fg.w, fg.h);
        ctx.strokeStyle = `rgba(255, 79, 109, ${pulse})`;
        ctx.lineWidth = 2;
        ctx.shadowColor = "rgba(255, 79, 109, 0.65)";
        ctx.shadowBlur = 10;
        ctx.strokeRect(x, y, fg.w, fg.h);

        // Lock bars
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "#3a1e2c";
        ctx.lineWidth = 2;
        for (let i = 1; i < 4; i++) {
          const bx = x + (fg.w / 4) * i;
          ctx.beginPath();
          ctx.moveTo(bx, y);
          ctx.lineTo(bx, y + fg.h);
          ctx.stroke();
        }
      } else {
        // Open path outline
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = "rgba(43, 230, 123, 0.35)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, y, fg.w, fg.h);
      }
      ctx.restore();
    }
  }

  // Color phase system for the three curved barriers (red, amber, cyan)
  const phaseState = {
    index: 0,
    duration: 6.0, // Manageable Level 1 duration (seconds per phase)
    timer: 6.0,
    phases: [
      { id: "red", label: "RED", color: "#ff4f6d", glow: "rgba(255, 79, 109, 0.75)" },
      { id: "amber", label: "AMBER", color: "#ffb833", glow: "rgba(255, 184, 51, 0.75)" },
      { id: "cyan", label: "CYAN", color: "#2de2e6", glow: "rgba(45, 226, 230, 0.75)" }
    ]
  };

  function getCurvedBarriers() {
    const c = getPlanisphereCenter();
    return [
      { id: "red", cx: c.x, cy: c.y, r: 108, start: Math.PI * 0.92, end: Math.PI * 1.38, thickness: 8 },
      { id: "amber", cx: c.x, cy: c.y, r: 128, start: Math.PI * 1.58, end: Math.PI * 2.04, thickness: 8 },
      { id: "cyan", cx: c.x, cy: c.y, r: 148, start: Math.PI * 0.22, end: Math.PI * 0.72, thickness: 8 }
    ];
  }

  // Central Confluent Canal Planisphere (3 concentric star wheels with rotating masks)
  const planisphere = {
    activeRing: 0,
    aligned: false,
    portalProgress: 0,
    draggingRing: -1,
    dragStartAngle: 0,
    lastSpinDir: 0,
    spinFlash: 0,
    rings: [
      { radius: 34, angle: Math.PI * 0.4, targetAngle: Math.PI * 0.4, stars: 5, maskArc: Math.PI * 1.15, lockedFlash: 0 },
      { radius: 56, angle: -Math.PI * 0.65, targetAngle: -Math.PI * 0.65, stars: 7, maskArc: Math.PI * 0.95, lockedFlash: 0 },
      { radius: 78, angle: Math.PI * 0.85, targetAngle: Math.PI * 0.85, stars: 9, maskArc: Math.PI * 0.85, lockedFlash: 0 }
    ]
  };

  function playPortalSound() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ac = new AudioCtx();
      const now = ac.currentTime;

      // Deep resonant hum rising in pitch
      const osc1 = ac.createOscillator();
      const osc2 = ac.createOscillator();
      const gain = ac.createGain();
      osc1.type = "sine";
      osc2.type = "triangle";
      osc1.frequency.setValueAtTime(110, now);
      osc1.frequency.exponentialRampToValueAtTime(440, now + 1.4);
      osc2.frequency.setValueAtTime(165, now);
      osc2.frequency.exponentialRampToValueAtTime(660, now + 1.4);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2.2);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ac.destination);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 2.25);
      osc2.stop(now + 2.25);
    } catch {
      // Ignore audio errors if blocked by browser autoplay policy
    }
  }

  function getPlanisphereCenter() {
    return { x: width * 0.5, y: height * 0.69 };
  }

  function normalizeAngle(a) {
    let res = a % (Math.PI * 2);
    if (res > Math.PI) res -= Math.PI * 2;
    if (res < -Math.PI) res += Math.PI * 2;
    return res;
  }

  function checkPlanisphereAlignment() {
    const allAligned = planisphere.rings.every((r) => Math.abs(normalizeAngle(r.targetAngle)) < 0.22);
    if (allAligned && !planisphere.aligned) {
      planisphere.aligned = true;
      const c = getPlanisphereCenter();
      burst(c.x, c.y, "#2be67b", 32);
      burst(width * 0.5, height * 0.18, "#8effbd", 36);
      playPortalSound();
    }
  }

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === "h") {
      e.preventDefault();
      useHint();
      return;
    }

    if (k === "r") {
      e.preventDefault();
      startGame(currentLevel);
      return;
    }

    if ((k === " " || e.code === "Space" || k === "enter") && gameState !== "playing") {
      e.preventDefault();
      startGame(currentLevel);
      return;
    }

    // Keyboard controls for the central planisphere star wheels
    if (k === "1" || k === "2" || k === "3") {
      planisphere.activeRing = Number(k) - 1;
    } else if (k === "tab") {
      e.preventDefault();
      planisphere.activeRing = (planisphere.activeRing + 1) % planisphere.rings.length;
    } else if (k === "c") {
      phaseState.index = (phaseState.index + 1) % phaseState.phases.length;
    } else if (k === "q" || k === "e") {
      const dir = k === "q" ? -1 : 1;
      const ring = planisphere.rings[planisphere.activeRing];
      ring.targetAngle += dir * 0.34;
      planisphere.lastSpinDir = dir;
      planisphere.spinFlash = 0.45;
      checkPlanisphereAlignment();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.key.toLowerCase());
  });

  canvas.addEventListener("pointerdown", (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const c = getPlanisphereCenter();
    const dist = Math.hypot(mx - c.x, my - c.y);

    // Find which star wheel ring was clicked
    let bestRing = -1;
    let bestDiff = 16;
    planisphere.rings.forEach((ring, idx) => {
      const diff = Math.abs(dist - ring.radius);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestRing = idx;
      }
    });

    if (bestRing !== -1) {
      planisphere.activeRing = bestRing;
      planisphere.draggingRing = bestRing;
      planisphere.dragStartAngle = Math.atan2(my - c.y, mx - c.x) - planisphere.rings[bestRing].angle;
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    const rect = canvas.getBoundingClientRect();
    pointer.x = e.clientX - rect.left;
    pointer.y = e.clientY - rect.top;
    pointer.active = true;

    if (planisphere.draggingRing !== -1) {
      const c = getPlanisphereCenter();
      const ang = Math.atan2(pointer.y - c.y, pointer.x - c.x);
      const ring = planisphere.rings[planisphere.draggingRing];
      const nextTarget = ang - planisphere.dragStartAngle;
      planisphere.lastSpinDir = nextTarget >= ring.targetAngle ? 1 : -1;
      planisphere.spinFlash = 0.35;
      ring.targetAngle = nextTarget;
      checkPlanisphereAlignment();
    }
  });

  window.addEventListener("pointerup", () => {
    planisphere.draggingRing = -1;
  });

  canvas.addEventListener("pointerleave", () => {
    pointer.active = false;
  });

  startBtn.addEventListener("click", () => startGame(currentLevel));
  if (hudRestartBtn) {
    hudRestartBtn.addEventListener("click", () => startGame(currentLevel));
  }
  if (hudHintBtn) {
    hudHintBtn.addEventListener("click", useHint);
  }
  if (hudHelpBtn && helpModal) {
    hudHelpBtn.addEventListener("click", () => helpModal.classList.remove("hidden"));
  }
  if (closeHelpBtn && helpModal) {
    closeHelpBtn.addEventListener("click", () => helpModal.classList.add("hidden"));
  }
  if (helpModal) {
    helpModal.addEventListener("click", (e) => {
      if (e.target === helpModal) helpModal.classList.add("hidden");
    });
  }

  let gameState = "menu"; // menu | playing | gameover | complete
  let currentLevel = 1;
  let playerHealth = 3;
  let hintsLeft = 10;
  let hintMessage = "";
  let hintTimer = 0;
  let score = 0;
  let elapsed = 0;
  let lastTime = performance.now();

  // Level 2: Two separate planisphere targets with distinct star wheel arrangements
  const level2Targets = [
    { id: "WEST", xRatio: 0.24, yRatio: 0.68, r: 46, stars: 5, angle: 1.6, progress: 0, active: false },
    { id: "EAST", xRatio: 0.76, yRatio: 0.68, r: 46, stars: 8, angle: -2.1, progress: 0, active: false }
  ];

  const player = {
    x: width * 0.5,
    y: height * 0.72,
    vx: 0,
    vy: 0,
    radius: 13,
    speed: 280,
    facing: 1, // 1 = right, -1 = left
    moving: false,
    walkTime: 0,
    segments: []
  };

  function getWorldObstacles() {
    const horizonY = height * 0.42;
    const walls = [
      // Left and right aqueduct boundary walls
      { x: 0, y: horizonY, w: 18, h: height - horizonY },
      { x: width - 18, y: horizonY, w: 18, h: height - horizonY },
      // Top aqueduct parapet wall
      { x: 0, y: horizonY - 12, w: width, h: 16 },
      // Bottom basin wall
      { x: 0, y: height - 14, w: width, h: 14 },
      // Solid stone barrier pillars inside the arena
      { x: width * 0.16, y: height * 0.54, w: width * 0.12, h: 30 },
      { x: width * 0.72, y: height * 0.54, w: width * 0.12, h: 30 }
    ];

    const lockedGate = {
      x: width * 0.41,
      y: height * 0.46,
      w: width * 0.18,
      h: 24,
      locked: !planisphere.aligned
    };

    const hazards = [
      { x: width * 0.08, y: height * 0.78, w: width * 0.13, h: 28 },
      { x: width * 0.79, y: height * 0.78, w: width * 0.13, h: 28 }
    ];

    return { walls, lockedGate, hazards };
  }

  function resolveCircleRect(cx, cy, r, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - closestX;
    const dy = cy - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq < r * r) {
      const dist = Math.sqrt(distSq);
      if (dist === 0) {
        // Inside rect fallback: push out nearest side
        const left = cx - rect.x;
        const right = rect.x + rect.w - cx;
        const top = cy - rect.y;
        const bottom = rect.y + rect.h - cy;
        const m = Math.min(left, right, top, bottom);
        if (m === left) return { x: rect.x - r, y: cy, hit: true };
        if (m === right) return { x: rect.x + rect.w + r, y: cy, hit: true };
        if (m === top) return { x: cx, y: rect.y - r, hit: true };
        return { x: cx, y: rect.y + rect.h + r, hit: true };
      }
      const overlap = r - dist;
      return {
        x: cx + (dx / dist) * overlap,
        y: cy + (dy / dist) * overlap,
        hit: true
      };
    }
    return { x: cx, y: cy, hit: false };
  }

  let orbs = [];
  let shards = [];
  let particles = [];
  let ripples = [];
  let orbTimer = 0;
  let shardTimer = 0;

  function initRipples() {
    ripples = [];
    for (let i = 0; i < 28; i++) {
      ripples.push({
        x: Math.random() * width,
        y: height * 0.42 + Math.random() * height * 0.58,
        w: 24 + Math.random() * 90,
        speed: 14 + Math.random() * 34,
        alpha: 0.08 + Math.random() * 0.16
      });
    }
  }
  initRipples();

  function resetPlayer() {
    player.x = width * 0.5;
    player.y = height * 0.72;
    player.vx = 0;
    player.vy = 0;
    player.segments = [];
    for (let i = 0; i < 3; i++) {
      player.segments.push({ x: player.x, y: player.y + i * 16 });
    }
  }

  function useHint() {
    if (gameState !== "playing") return;
    if (hintsLeft <= 0) {
      hintMessage = "No hints left for this level.";
      hintTimer = 2.5;
      updateHUD();
      return;
    }

    hintsLeft -= 1;
    if (planisphere.aligned) {
      hintMessage = "HINT: The sky portal is open! Walk north into the central gateway.";
    } else if (currentLevel === 1) {
      // Find the ring farthest from alignment and tell the player how to rotate it
      let targetIdx = -1;
      let maxDiff = 0;
      planisphere.rings.forEach((r, idx) => {
        const diff = normalizeAngle(r.targetAngle);
        if (Math.abs(diff) >= 0.22 && Math.abs(diff) > Math.abs(maxDiff)) {
          maxDiff = diff;
          targetIdx = idx;
        }
      });
      if (targetIdx !== -1) {
        planisphere.activeRing = targetIdx;
        const keyDir = maxDiff > 0 ? "Q (counter-clockwise)" : "E (clockwise)";
        hintMessage = `HINT: Wheel ${targetIdx + 1} selected — rotate with ${keyDir} to align to top.`;
      } else {
        hintMessage = "HINT: All wheels are nearly aligned — keep rotating slightly!";
      }
    } else {
      const nextTarget = level2Targets.find((t) => !t.active);
      if (nextTarget) {
        hintMessage = `HINT: Stand inside the ${nextTarget.id} planisphere target and watch the moving canal hazards.`;
      } else {
        hintMessage = "HINT: Both targets active! Enter the central gateway.";
      }
    }
    hintTimer = 4.5;
    updateHUD();
  }

  function startGame(level = currentLevel) {
    currentLevel = level;
    playerHealth = 3;
    hintsLeft = 10;
    hintMessage = "";
    hintTimer = 0;
    score = level === 1 ? 0 : score;
    elapsed = 0;
    orbs = [];
    shards = [];
    particles = [];
    orbTimer = 0.25;
    shardTimer = 0.8;
    stunTimer = 0;
    phaseState.index = 0;
    phaseState.duration = level === 1 ? 5.0 : 2.8;
    phaseState.timer = phaseState.duration;
    for (const fg of floodgateLocks) {
      fg.cycle = level === 1 ? 7.0 : 4.6;
      fg.timer = fg.id === "west" ? 0 : fg.cycle * 0.5;
      fg.closed = fg.id === "west";
    }
    waterHazards[0].speed = level === 1 ? 0.14 : 0.20;
    waterHazards[1].speed = level === 1 ? 0.17 : 0.24;
    planisphere.aligned = false;
    planisphere.portalProgress = 0;
    planisphere.rings[0].targetAngle = Math.PI * 0.4;
    planisphere.rings[1].targetAngle = -Math.PI * 0.65;
    planisphere.rings[2].targetAngle = Math.PI * 0.85;
    for (const t of level2Targets) {
      t.progress = 0;
      t.active = false;
    }
    resetPlayer();
    updateHUD();
    gameState = "playing";
    overlay.classList.add("hidden");
  }

  function completeLevel() {
    gameState = "complete";
    score += currentLevel === 1 ? 100 : 200;
    if (score > bestScore) {
      bestScore = score;
      localStorage.setItem(STORAGE_KEY, String(bestScore));
    }
    updateHUD();
    burst(player.x, player.y, "#8effbd", 36);
    if (currentLevel === 1) {
      overlayTitle.textContent = "LEVEL 1 COMPLETE";
      overlayDesc.textContent = `Hydra constellation revealed! Ready for the larger interconnected aqueduct in Level 2. Score: ${score}.`;
      startBtn.textContent = "Start Level 2";
      currentLevel = 2;
    } else {
      overlayTitle.textContent = "LEVEL 2 COMPLETE";
      overlayDesc.textContent = `Both planisphere targets activated and the sky portal stabilized! Final score: ${score}.`;
      startBtn.textContent = "Play Again";
      currentLevel = 1;
    }
    overlay.classList.remove("hidden");
  }

  function endGame() {
    gameState = "gameover";
    if (score > bestScore) {
      bestScore = score;
      localStorage.setItem(STORAGE_KEY, String(bestScore));
    }
    updateHUD();
    overlayTitle.textContent = "AQUEDUCT BREACHED";
    overlayDesc.textContent = `Your Hydra dissolved with a score of ${score}. Return to the dark delta to try again.`;
    startBtn.textContent = "Restart";
    overlay.classList.remove("hidden");
  }

  function updateHUD() {
    if (scoreEl) scoreEl.textContent = score;
    if (bestEl) bestEl.textContent = bestScore;
    if (segmentEl) segmentEl.textContent = player.segments.length;
    if (levelEl) levelEl.textContent = currentLevel;
    if (healthEl) healthEl.textContent = playerHealth;
    if (progressEl) {
      if (currentLevel === 1) {
        const alignedCount = planisphere.rings.filter((r) => Math.abs(normalizeAngle(r.targetAngle)) < 0.22).length;
        progressEl.textContent = `${alignedCount}/3`;
      } else {
        const activeCount = level2Targets.filter((t) => t.active).length;
        progressEl.textContent = `${activeCount}/2`;
      }
    }
    if (portalEl) {
      portalEl.textContent = `${planisphere.aligned ? 1 : 0}/1`;
    }
    const p = phaseState.phases[phaseState.index];
    if (phaseEl) {
      phaseEl.textContent = p.label;
      phaseEl.style.color = p.color;
    }
    if (phaseTimerEl) {
      phaseTimerEl.textContent = `${phaseState.timer.toFixed(1)}s`;
    }
    if (hudHintBtn) {
      hudHintBtn.textContent = `Hint (${hintsLeft})`;
      hudHintBtn.disabled = hintsLeft <= 0;
    }
    if (guideTextEl) {
      if (hintTimer > 0 && hintMessage) {
        guideTextEl.innerHTML = `<strong>${hintMessage}</strong>`;
      } else if (currentLevel === 2) {
        const count = level2Targets.filter((t) => t.active).length;
        if (count === 2) {
          guideTextEl.innerHTML = "<strong>PORTAL OPEN</strong> — Both planisphere targets activated! Enter the central gateway.";
        } else {
          guideTextEl.innerHTML = `LEVEL 2 — Stand inside the <strong>WEST & EAST planisphere targets</strong> to activate them (${count}/2)`;
        }
      } else if (planisphere.aligned) {
        guideTextEl.innerHTML = "<strong>PORTAL OPEN</strong> — Hydra constellation revealed! The central floodgate is unlocked.";
      } else {
        const ringNum = planisphere.activeRing + 1;
        guideTextEl.innerHTML = `LEVEL 1 — <strong>WASD / Arrows</strong> move • Wheel <strong>${ringNum}</strong> selected (<strong>1-3 / Tab</strong>) • <strong>Q / E</strong> or Drag to align`;
      }
    }
  }

  function spawnOrb() {
    const margin = Math.max(40, width * 0.08);
    orbs.push({
      x: margin + Math.random() * (width - margin * 2),
      y: -20,
      radius: 8 + Math.random() * 4,
      speed: 90 + Math.random() * 65 + Math.min(elapsed * 2, 120),
      pulse: Math.random() * Math.PI * 2
    });
  }

  function spawnShard() {
    const margin = Math.max(30, width * 0.06);
    const size = 12 + Math.random() * 14;
    shards.push({
      x: margin + Math.random() * (width - margin * 2),
      y: -size * 2,
      size,
      speed: 140 + Math.random() * 100 + Math.min(elapsed * 3.2, 220),
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 3.5
    });
  }

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 180;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        size: 2 + Math.random() * 3.5,
        color
      });
    }
  }

  function drawGlyph(x, y, size, seed, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = `rgba(43, 230, 123, ${alpha})`;
    ctx.fillStyle = `rgba(43, 230, 123, ${alpha * 0.25})`;
    ctx.lineWidth = 1.5;
    ctx.shadowColor = "rgba(43, 230, 123, 0.85)";
    ctx.shadowBlur = 10;

    const kind = seed % 3;
    ctx.beginPath();
    if (kind === 0) {
      // Diamond rune with vertical bar
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.7, 0);
      ctx.lineTo(0, size);
      ctx.lineTo(-size * 0.7, 0);
      ctx.closePath();
      ctx.moveTo(0, -size * 0.55);
      ctx.lineTo(0, size * 0.55);
    } else if (kind === 1) {
      // Concentric ancient circle + chevron
      ctx.arc(0, 0, size * 0.65, 0, Math.PI * 2);
      ctx.moveTo(-size * 0.45, size * 0.15);
      ctx.lineTo(0, -size * 0.4);
      ctx.lineTo(size * 0.45, size * 0.15);
    } else {
      // Trident / aqueduct glyph
      ctx.moveTo(-size * 0.5, -size * 0.5);
      ctx.lineTo(-size * 0.5, size * 0.2);
      ctx.lineTo(size * 0.5, size * 0.2);
      ctx.lineTo(size * 0.5, -size * 0.5);
      ctx.moveTo(0, -size * 0.8);
      ctx.lineTo(0, size * 0.8);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawDarkDeltaAqueduct(time) {
    const horizonY = height * 0.42;

    // 1. Deep black-to-dark-blue sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, "#020408");
    skyGrad.addColorStop(0.55, "#051120");
    skyGrad.addColorStop(1, "#082132");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, horizonY);

    // Subtle green-blue atmospheric glow above the central ancient structure
    const glowX = width * 0.5;
    const glowY = horizonY * 0.56;
    const moonGrad = ctx.createRadialGradient(glowX, glowY, 10, glowX, glowY, Math.min(width, height) * 0.4);
    moonGrad.addColorStop(0, "rgba(43, 230, 123, 0.14)");
    moonGrad.addColorStop(0.45, "rgba(10, 58, 92, 0.18)");
    moonGrad.addColorStop(1, "rgba(2, 6, 12, 0)");
    ctx.fillStyle = moonGrad;
    ctx.fillRect(0, 0, width, horizonY);

    // 2. Distant ancient structures (stepped spires & monoliths)
    ctx.fillStyle = "#040b14";
    const structures = [
      { x: width * 0.12, w: 46, h: 115 },
      { x: width * 0.26, w: 68, h: 90 },
      { x: width * 0.5 - 52, w: 104, h: 145 },
      { x: width * 0.72, w: 60, h: 100 },
      { x: width * 0.86, w: 42, h: 128 }
    ];
    for (let i = 0; i < structures.length; i++) {
      const s = structures[i];
      ctx.fillStyle = "#040c16";
      ctx.fillRect(s.x, horizonY - s.h, s.w, s.h);
      // Stepped crown
      ctx.fillRect(s.x + s.w * 0.18, horizonY - s.h - 18, s.w * 0.64, 18);
      ctx.fillRect(s.x + s.w * 0.34, horizonY - s.h - 32, s.w * 0.32, 14);
      // Dark blue stone trim
      ctx.fillStyle = "rgba(32, 84, 128, 0.25)";
      ctx.fillRect(s.x + 2, horizonY - s.h, 3, s.h);
      // Glowing symbol on tallest spires
      const pulse = 0.45 + Math.sin(time * 2 + i * 1.4) * 0.3;
      drawGlyph(s.x + s.w * 0.5, horizonY - s.h * 0.58, 10, i, pulse);
    }

    // 3. Monumental stone aqueduct bridge with arches & floodgates
    const archTop = horizonY - Math.min(118, height * 0.17);
    const archBottom = horizonY + 12;
    const archSpan = Math.max(96, Math.min(156, width / 8.5));
    const archCount = Math.ceil(width / archSpan) + 1;
    const pillarW = archSpan * 0.26;
    const openingW = archSpan - pillarW;

    ctx.fillStyle = "#050d16";
    ctx.fillRect(0, archTop, width, 20);
    ctx.fillStyle = "#0e293d";
    ctx.fillRect(0, archTop + 20, width, 4);

    for (let i = 0; i < archCount; i++) {
      const x = i * archSpan;
      // Stone pillar
      ctx.fillStyle = "#040b12";
      ctx.fillRect(x, archTop + 20, pillarW, archBottom - (archTop + 20));
      ctx.fillStyle = "rgba(38, 102, 142, 0.18)";
      ctx.fillRect(x + pillarW - 3, archTop + 20, 3, archBottom - (archTop + 20));

      // Archway
      const cx = x + pillarW + openingW * 0.5;
      const archR = openingW * 0.5;
      ctx.fillStyle = "#040b12";
      ctx.beginPath();
      ctx.moveTo(x + pillarW, archTop + 20);
      ctx.lineTo(x + archSpan, archTop + 20);
      ctx.lineTo(x + archSpan, archTop + 20 + archR);
      ctx.arc(cx, archTop + 20 + archR, archR, 0, Math.PI, true);
      ctx.closePath();
      ctx.fill();

      // Floodgates inside every other arch (metal grates + falling green-blue water)
      if (i % 2 === 1) {
        const gateX = x + pillarW + 6;
        const gateW = openingW - 12;
        const gateTop = archTop + 28;
        const gateH = archBottom - gateTop;

        ctx.fillStyle = "rgba(6, 20, 32, 0.85)";
        ctx.fillRect(gateX, gateTop, gateW, gateH);

        // Vertical iron bars
        ctx.strokeStyle = "#163344";
        ctx.lineWidth = 2;
        for (let b = 0; b <= 4; b++) {
          const bx = gateX + (gateW / 4) * b;
          ctx.beginPath();
          ctx.moveTo(bx, gateTop);
          ctx.lineTo(bx, archBottom);
          ctx.stroke();
        }
        // Horizontal crossbars
        ctx.beginPath();
        ctx.moveTo(gateX, gateTop + gateH * 0.35);
        ctx.lineTo(gateX + gateW, gateTop + gateH * 0.35);
        ctx.moveTo(gateX, gateTop + gateH * 0.7);
        ctx.lineTo(gateX + gateW, gateTop + gateH * 0.7);
        ctx.stroke();

        // Cascading runoff stream from floodgate
        const flowOffset = (time * 60 + i * 23) % 24;
        const streamGrad = ctx.createLinearGradient(0, archBottom - 6, 0, archBottom + 36);
        streamGrad.addColorStop(0, "rgba(43, 230, 123, 0.32)");
        streamGrad.addColorStop(1, "rgba(10, 48, 72, 0)");
        ctx.fillStyle = streamGrad;
        ctx.fillRect(gateX + 4, archBottom - 6, gateW - 8, 42);

        ctx.strokeStyle = "rgba(110, 255, 178, 0.25)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - 8, archBottom - 4 + flowOffset * 0.5);
        ctx.lineTo(cx - 8, archBottom + 10 + flowOffset * 0.5);
        ctx.moveTo(cx + 8, archBottom + 4 + flowOffset * 0.4);
        ctx.lineTo(cx + 8, archBottom + 18 + flowOffset * 0.4);
        ctx.stroke();
      } else {
        // Green rune emblem on solid pillars
        const lx = x + pillarW * 0.5;
        const ly = archTop + 42;
        const pulse = 0.5 + Math.sin(time * 2.4 + i) * 0.3;
        drawGlyph(lx, ly, 7, i, pulse);
      }
    }

    // 4. Lower dark blue / black water basin
    const waterGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    waterGrad.addColorStop(0, "#061a2c");
    waterGrad.addColorStop(0.45, "#04101d");
    waterGrad.addColorStop(1, "#010509");
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    // 5. Interconnected water channels (main lanes + cross-canals)
    const channelColor = "rgba(18, 92, 118, 0.28)";
    const edgeColor = "rgba(43, 230, 123, 0.14)";
    ctx.save();
    for (let i = -2; i <= 2; i++) {
      const topX = width * 0.5 + i * (width * 0.085);
      const botX = width * 0.5 + i * (width * 0.25);
      const topW = 14;
      const botW = 46;

      ctx.fillStyle = channelColor;
      ctx.beginPath();
      ctx.moveTo(topX - topW * 0.5, horizonY);
      ctx.lineTo(topX + topW * 0.5, horizonY);
      ctx.lineTo(botX + botW * 0.5, height);
      ctx.lineTo(botX - botW * 0.5, height);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = edgeColor;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Horizontal interconnected cross-channels
    const crossLevels = [0.54, 0.7, 0.86];
    for (let c = 0; c < crossLevels.length; c++) {
      const cy = height * crossLevels[c];
      const ch = 12 + c * 6;
      ctx.fillStyle = "rgba(8, 36, 54, 0.55)";
      ctx.fillRect(0, cy - ch * 0.5, width, ch);
      ctx.strokeStyle = "rgba(43, 230, 123, 0.16)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, cy - ch * 0.5);
      ctx.lineTo(width, cy - ch * 0.5);
      ctx.moveTo(0, cy + ch * 0.5);
      ctx.lineTo(width, cy + ch * 0.5);
      ctx.stroke();
    }
    ctx.restore();

    // 6. Stone platforms flanking the channels with glowing runes
    const platforms = [
      { x: width * 0.07, y: height * 0.57, w: width * 0.14, h: 36, s: 0 },
      { x: width * 0.79, y: height * 0.57, w: width * 0.14, h: 36, s: 1 },
      { x: width * 0.18, y: height * 0.74, w: width * 0.12, h: 42, s: 2 },
      { x: width * 0.7, y: height * 0.74, w: width * 0.12, h: 42, s: 0 }
    ];
    for (const p of platforms) {
      // Platform drop shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
      ctx.fillRect(p.x + 6, p.y + 8, p.w, p.h);
      // Stone slab
      ctx.fillStyle = "#081421";
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.strokeStyle = "#163a52";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(p.x, p.y, p.w, p.h);
      // Top bevel highlight
      ctx.fillStyle = "rgba(43, 230, 123, 0.14)";
      ctx.fillRect(p.x, p.y, p.w, 3);
      // Glowing symbol carved into platform
      const pulse = 0.4 + Math.sin(time * 2.1 + p.s * 2) * 0.35;
      drawGlyph(p.x + p.w * 0.5, p.y + p.h * 0.54, 9, p.s, pulse);
    }

    // 7. Flowing green-blue water ripples
    for (const r of ripples) {
      ctx.strokeStyle = `rgba(43, 230, 123, ${r.alpha})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x + r.w, r.y);
      ctx.stroke();
    }

    // 8. Low horizon mist blending aqueduct into the delta
    const mistGrad = ctx.createLinearGradient(0, horizonY - 22, 0, horizonY + 38);
    mistGrad.addColorStop(0, "rgba(4, 18, 32, 0)");
    mistGrad.addColorStop(0.5, "rgba(12, 48, 56, 0.34)");
    mistGrad.addColorStop(1, "rgba(4, 16, 28, 0)");
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, horizonY - 22, width, 60);
  }

  function drawCurvedBarriers(time) {
    const activePhase = phaseState.phases[phaseState.index];
    const barriers = getCurvedBarriers();

    for (const b of barriers) {
      const pInfo = phaseState.phases.find((p) => p.id === b.id);
      const isActive = b.id === activePhase.id;
      const pulse = 0.8 + Math.sin(time * 5) * 0.2;

      ctx.save();
      ctx.beginPath();
      ctx.arc(b.cx, b.cy, b.r, b.start, b.end);
      ctx.lineCap = "round";
      if (isActive) {
        ctx.strokeStyle = pInfo.color;
        ctx.lineWidth = b.thickness;
        ctx.shadowColor = pInfo.glow;
        ctx.shadowBlur = 16 * pulse;
      } else {
        ctx.setLineDash([7, 7]);
        ctx.strokeStyle = pInfo.glow.replace("0.75", "0.28");
        ctx.lineWidth = 3;
      }
      ctx.stroke();
      ctx.restore();
    }

    // Minimal phase indicator badge on bottom-left
    ctx.save();
    ctx.font = "600 12px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "rgba(223, 247, 235, 0.82)";
    ctx.fillText("PHASE [C]:", 26, height - 28);
    ctx.fillStyle = activePhase.color;
    ctx.shadowColor = activePhase.glow;
    ctx.shadowBlur = 10;
    ctx.fillText(activePhase.label, 98, height - 28);
    ctx.restore();
  }

  // Moving water hazards for Level 2 (patrolling horizontal canals)
  const waterHazards = [
    { yRatio: 0.54, x: 0.25, dir: 1, speed: 0.14, r: 12 },
    { yRatio: 0.82, x: 0.75, dir: -1, speed: 0.17, r: 12 }
  ];

  let distortionTimer = 0;

  function drawAtmosphereEffects(time) {
    if (currentLevel !== 2) return;

    // Moving water hazards in the interconnected canals
    for (const wh of waterHazards) {
      const wx = width * wh.x;
      const wy = height * wh.yRatio;
      ctx.save();
      ctx.fillStyle = "rgba(255, 79, 109, 0.25)";
      ctx.beginPath();
      ctx.arc(wx, wy, wh.r * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ff4f6d";
      ctx.strokeStyle = "#ffc2cc";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(wx, wy, wh.r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Flickering environment darkness vignette (fair & readable around center)
    const flicker = 0.08 * Math.sin(time * 13) * Math.sin(time * 3.7);
    const darkness = ctx.createRadialGradient(
      player.x,
      player.y,
      Math.min(width, height) * 0.18,
      player.x,
      player.y,
      Math.max(width, height) * 0.72
    );
    darkness.addColorStop(0, "rgba(2, 6, 12, 0)");
    darkness.addColorStop(1, `rgba(1, 3, 7, ${Math.min(0.68, Math.max(0.46, 0.56 + flicker))})`);
    ctx.fillStyle = darkness;
    ctx.fillRect(0, 0, width, height);

    // Occasional brief horizontal scanline distortion
    if (distortionTimer > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(43, 230, 123, ${0.06 * (distortionTimer / 0.28)})`;
      for (let y = 0; y < height; y += 14) {
        if (Math.random() < 0.35) {
          ctx.fillRect((Math.random() - 0.5) * 24, y, width, 2);
        }
      }
      ctx.restore();
    }
  }

  function drawLevel2Targets(time) {
    if (currentLevel !== 2) return;
    for (const t of level2Targets) {
      const tx = width * t.xRatio;
      const ty = height * t.yRatio;
      ctx.save();
      ctx.translate(tx, ty);

      // Outer base ring
      ctx.strokeStyle = t.active ? "#8effbd" : "rgba(45, 226, 230, 0.55)";
      ctx.lineWidth = t.active ? 3.5 : 2.2;
      ctx.shadowColor = t.active ? "rgba(43, 230, 123, 0.85)" : "rgba(45, 226, 230, 0.45)";
      ctx.shadowBlur = t.active ? 16 : 6;
      ctx.beginPath();
      ctx.arc(0, 0, t.r, 0, Math.PI * 2);
      ctx.stroke();

      // Inner rotating mini-wheel with distinct star arrangement per target
      ctx.save();
      ctx.rotate(t.active ? 0 : t.angle * (1 - t.progress));
      ctx.strokeStyle = t.active ? "#2be67b" : "rgba(142, 255, 189, 0.45)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, t.r * 0.62, 0, Math.PI * 1.65);
      ctx.stroke();

      // Distinct constellation star nodes & connecting lines
      ctx.strokeStyle = t.active ? "rgba(142, 255, 189, 0.9)" : `rgba(45, 226, 230, ${0.2 + t.progress * 0.6})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let s = 0; s < t.stars; s++) {
        const a = (s / t.stars) * Math.PI * 2 - Math.PI * 0.5;
        const sr = s % 2 === 0 ? t.r * 0.62 : t.r * 0.36;
        const sx = Math.cos(a) * sr;
        const sy = Math.sin(a) * sr;
        if (s === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.stroke();

      for (let s = 0; s < t.stars; s++) {
        const a = (s / t.stars) * Math.PI * 2 - Math.PI * 0.5;
        const sr = s % 2 === 0 ? t.r * 0.62 : t.r * 0.36;
        ctx.fillStyle = t.active ? "#8effbd" : "#2de2e6";
        ctx.beginPath();
        ctx.arc(Math.cos(a) * sr, Math.sin(a) * sr, s === 0 ? 3.5 : 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Activation progress arc
      if (!t.active && t.progress > 0) {
        ctx.strokeStyle = "#8effbd";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, t.r + 7, -Math.PI * 0.5, -Math.PI * 0.5 + t.progress * Math.PI * 2);
        ctx.stroke();
      }

      // Label
      ctx.shadowBlur = 0;
      ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = t.active ? "#8effbd" : "#dff7eb";
      ctx.fillText(t.active ? `${t.id} ACTIVE` : `${t.id} PLANISPHERE`, 0, t.r + 18);
      ctx.restore();
    }
  }

  function drawSkyPortal(time) {
    if (planisphere.portalProgress <= 0.01) return;
    const p = planisphere.portalProgress;
    const px = width * 0.5;
    const py = height * 0.18;
    const pr = Math.min(width, height) * 0.13 * p;
    const c = getPlanisphereCenter();

    ctx.save();
    // Rising light beam connecting planisphere to sky portal
    const beamGrad = ctx.createLinearGradient(0, c.y, 0, py);
    beamGrad.addColorStop(0, `rgba(43, 230, 123, ${0.28 * p})`);
    beamGrad.addColorStop(0.6, `rgba(142, 255, 189, ${0.14 * p})`);
    beamGrad.addColorStop(1, `rgba(43, 230, 123, ${0.32 * p})`);
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(c.x - 16 * p, c.y);
    ctx.lineTo(c.x + 16 * p, c.y);
    ctx.lineTo(px + pr * 0.72, py);
    ctx.lineTo(px - pr * 0.72, py);
    ctx.closePath();
    ctx.fill();

    // Outer portal halo
    const halo = ctx.createRadialGradient(px, py, pr * 0.2, px, py, pr * 2.2);
    halo.addColorStop(0, `rgba(180, 255, 220, ${0.75 * p})`);
    halo.addColorStop(0.45, `rgba(43, 230, 123, ${0.42 * p})`);
    halo.addColorStop(1, "rgba(8, 42, 62, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(px, py, pr * 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Swirling portal rings
    ctx.translate(px, py);
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate(time * (1.2 + i * 0.5) * (i % 2 === 0 ? 1 : -1));
      ctx.strokeStyle = i === 0 ? "#8effbd" : "#2be67b";
      ctx.lineWidth = 3 - i * 0.6;
      ctx.shadowColor = "#2be67b";
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(0, 0, pr * (1 - i * 0.22), 0, Math.PI * 1.45);
      ctx.stroke();
      ctx.restore();
    }

    // Bright inner core
    ctx.fillStyle = `rgba(220, 255, 240, ${0.88 * p})`;
    ctx.beginPath();
    ctx.arc(0, 0, pr * 0.38 * (0.95 + Math.sin(time * 5) * 0.08), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPlanisphere(time) {
    const c = getPlanisphereCenter();
    const outerR = planisphere.rings[planisphere.rings.length - 1].radius + 14;

    ctx.save();
    ctx.translate(c.x, c.y);

    // Confluent canal basin under the planisphere
    const basinGrad = ctx.createRadialGradient(0, 0, 12, 0, 0, outerR);
    basinGrad.addColorStop(0, planisphere.aligned ? "rgba(43, 230, 123, 0.25)" : "rgba(10, 62, 86, 0.42)");
    basinGrad.addColorStop(1, "rgba(2, 8, 16, 0.72)");
    ctx.fillStyle = basinGrad;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Hidden Hydra constellation pattern revealed as wheels align
    const constellation = [
      { x: -16, y: -22, ring: 0 },
      { x: 0, y: -32, ring: 0 },
      { x: 18, y: -14, ring: 0 },
      { x: 42, y: -28, ring: 1 },
      { x: 26, y: 36, ring: 1 },
      { x: -18, y: 46, ring: 1 },
      { x: -58, y: 28, ring: 2 },
      { x: -64, y: -16, ring: 2 },
      { x: -34, y: -62, ring: 2 }
    ];

    const ringCloseness = planisphere.rings.map((r) => {
      const diff = Math.abs(normalizeAngle(r.angle));
      return Math.max(0, 1 - diff / 0.85);
    });

    // Draw hidden constellation lines (fade in as rings align)
    for (let i = 0; i < constellation.length - 1; i++) {
      const a = constellation[i];
      const b = constellation[i + 1];
      const vis = Math.min(ringCloseness[a.ring], ringCloseness[b.ring]);
      const lineAlpha = planisphere.aligned ? 0.92 : 0.08 + vis * 0.72;
      ctx.save();
      ctx.strokeStyle = planisphere.aligned
        ? `rgba(142, 255, 189, ${lineAlpha})`
        : `rgba(43, 230, 123, ${lineAlpha})`;
      ctx.lineWidth = planisphere.aligned ? 2.2 : 1.4;
      if (planisphere.aligned || vis > 0.55) {
        ctx.shadowColor = "rgba(43, 230, 123, 0.85)";
        ctx.shadowBlur = 10;
      }
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }

    // Draw constellation glowing stars
    for (let i = 0; i < constellation.length; i++) {
      const st = constellation[i];
      const vis = planisphere.aligned ? 1 : ringCloseness[st.ring];
      const twinkle = 0.75 + Math.sin(time * 4 + i * 1.3) * 0.25;
      const r = 2 + vis * 2.5;
      ctx.save();
      ctx.fillStyle = `rgba(190, 255, 215, ${(0.18 + vis * 0.82) * twinkle})`;
      ctx.shadowColor = "rgba(43, 230, 123, 0.9)";
      ctx.shadowBlur = vis > 0.3 ? 12 : 3;
      ctx.beginPath();
      ctx.arc(st.x, st.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Top meridian alignment marker
    ctx.fillStyle = planisphere.aligned ? "#8effbd" : "#2be67b";
    ctx.beginPath();
    ctx.moveTo(0, -outerR - 6);
    ctx.lineTo(-6, -outerR + 6);
    ctx.lineTo(6, -outerR + 6);
    ctx.closePath();
    ctx.fill();

    // Draw each concentric circular star wheel
    planisphere.rings.forEach((ring, idx) => {
      const isActive = idx === planisphere.activeRing;
      const isAligned = Math.abs(normalizeAngle(ring.angle)) < 0.22;

      ctx.save();
      ctx.rotate(ring.angle);

      // Ring track
      ctx.strokeStyle = isAligned
        ? "#8effbd"
        : isActive
          ? "rgba(43, 230, 123, 0.9)"
          : "rgba(38, 130, 168, 0.55)";
      ctx.lineWidth = isActive ? 3.2 : 2;
      ctx.shadowColor = isActive || isAligned ? "rgba(43, 230, 123, 0.65)" : "transparent";
      ctx.shadowBlur = isActive || isAligned ? 12 : 0;
      ctx.beginPath();
      ctx.arc(0, 0, ring.radius, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating star wheel mask (clipped aperture window revealing glowing band)
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, ring.radius + 7, -Math.PI * 0.5 - ring.maskArc * 0.5, -Math.PI * 0.5 + ring.maskArc * 0.5);
      ctx.arc(0, 0, ring.radius - 7, -Math.PI * 0.5 + ring.maskArc * 0.5, -Math.PI * 0.5 - ring.maskArc * 0.5, true);
      ctx.closePath();
      ctx.clip();

      ctx.fillStyle = isAligned
        ? "rgba(142, 255, 189, 0.22)"
        : isActive
          ? "rgba(43, 230, 123, 0.16)"
          : "rgba(24, 96, 132, 0.16)";
      ctx.fillRect(-ring.radius - 10, -ring.radius - 10, (ring.radius + 10) * 2, (ring.radius + 10) * 2);

      // Tick marks revealed inside the rotating mask window
      ctx.strokeStyle = isActive ? "rgba(142, 255, 189, 0.7)" : "rgba(75, 185, 210, 0.45)";
      ctx.lineWidth = 1.2;
      for (let t = 0; t < 16; t++) {
        const ta = (t / 16) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ta) * (ring.radius - 5), Math.sin(ta) * (ring.radius - 5));
        ctx.lineTo(Math.cos(ta) * (ring.radius + 5), Math.sin(ta) * (ring.radius + 5));
        ctx.stroke();
      }
      ctx.restore();

      // Directional spin feedback arc on active wheel
      if (isActive && planisphere.spinFlash > 0) {
        const dir = planisphere.lastSpinDir;
        ctx.strokeStyle = `rgba(142, 255, 189, ${Math.min(1, planisphere.spinFlash * 2)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, ring.radius + 10, -Math.PI * 0.5, -Math.PI * 0.5 + dir * 0.85, dir < 0);
        ctx.stroke();
      }

      // North notch pointing toward meridian
      ctx.fillStyle = isAligned ? "#8effbd" : "#2be67b";
      ctx.beginPath();
      ctx.arc(0, -ring.radius, isActive ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fill();

      // Star nodes evenly placed around the wheel
      ctx.shadowBlur = 0;
      for (let s = 1; s < ring.stars; s++) {
        const a = (s / ring.stars) * Math.PI * 2 - Math.PI / 2;
        const sx = Math.cos(a) * ring.radius;
        const sy = Math.sin(a) * ring.radius;
        ctx.fillStyle = isActive ? "rgba(142, 255, 189, 0.85)" : "rgba(90, 195, 220, 0.6)";
        ctx.beginPath();
        ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    });

    // Center conduit core
    const pulse = 0.7 + Math.sin(time * 3) * 0.25;
    ctx.fillStyle = planisphere.aligned ? "#8effbd" : `rgba(43, 230, 123, ${0.55 * pulse})`;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();

    // Subtle control hint below the planisphere
    ctx.font = "11px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = planisphere.aligned ? "#8effbd" : "rgba(165, 225, 200, 0.72)";
    ctx.fillText(
      planisphere.aligned ? "PLANISPHERE ALIGNED — GATE UNLOCKED" : "Drag ring or [1-3 / Tab] select • [Q / E] rotate",
      0,
      outerR + 18
    );

    ctx.restore();
  }

  function drawObstacles(time) {
    const { walls, lockedGate, hazards } = getWorldObstacles();

    // Stone walls & barriers
    for (const w of walls) {
      ctx.fillStyle = "#06111c";
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeStyle = "#1a4661";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(w.x, w.y, w.w, w.h);
      ctx.fillStyle = "rgba(43, 230, 123, 0.12)";
      ctx.fillRect(w.x, w.y, w.w, 3);
    }

    // Locked floodgate
    if (lockedGate.locked) {
      ctx.save();
      ctx.fillStyle = "#091520";
      ctx.fillRect(lockedGate.x, lockedGate.y, lockedGate.w, lockedGate.h);
      ctx.strokeStyle = "#ff4f6d";
      ctx.lineWidth = 2;
      ctx.strokeRect(lockedGate.x, lockedGate.y, lockedGate.w, lockedGate.h);

      // Gate iron bars
      const bars = 6;
      ctx.strokeStyle = "#22465a";
      ctx.lineWidth = 2;
      for (let i = 1; i < bars; i++) {
        const bx = lockedGate.x + (lockedGate.w / bars) * i;
        ctx.beginPath();
        ctx.moveTo(bx, lockedGate.y);
        ctx.lineTo(bx, lockedGate.y + lockedGate.h);
        ctx.stroke();
      }

      // Glowing lock sigil
      const lx = lockedGate.x + lockedGate.w * 0.5;
      const ly = lockedGate.y + lockedGate.h * 0.5;
      const pulse = 0.7 + Math.sin(time * 4) * 0.3;
      ctx.fillStyle = `rgba(255, 79, 109, ${pulse})`;
      ctx.beginPath();
      ctx.arc(lx, ly, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#091520";
      ctx.beginPath();
      ctx.arc(lx, ly, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Spike / toxic hazards
    for (const h of hazards) {
      ctx.save();
      ctx.fillStyle = "rgba(60, 10, 22, 0.85)";
      ctx.fillRect(h.x, h.y, h.w, h.h);
      ctx.strokeStyle = "rgba(255, 79, 109, 0.75)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(h.x, h.y, h.w, h.h);

      const spikeCount = Math.max(4, Math.floor(h.w / 18));
      const sw = h.w / spikeCount;
      ctx.fillStyle = "#ff4f6d";
      for (let i = 0; i < spikeCount; i++) {
        const sx = h.x + i * sw;
        ctx.beginPath();
        ctx.moveTo(sx + 2, h.y + h.h - 3);
        ctx.lineTo(sx + sw * 0.5, h.y + 4);
        ctx.lineTo(sx + sw - 2, h.y + h.h - 3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawPlayer(time) {
    // Draw trailing Hydra energy segments
    for (let i = player.segments.length - 1; i >= 1; i--) {
      const seg = player.segments[i];
      const t = 1 - i / player.segments.length;
      const r = Math.max(4, player.radius * (0.35 + t * 0.35));
      ctx.fillStyle = `rgba(43, 230, 123, ${0.18 + t * 0.32})`;
      ctx.beginPath();
      ctx.arc(seg.x, seg.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ground contact shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(player.x, player.y + player.radius - 1, player.radius * 0.9, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Animated Hydra Knight / Explorer sprite
    const bob = player.moving ? Math.sin(player.walkTime * 14) * 2.5 : Math.sin(time * 3.5) * 1;
    const legSwing = player.moving ? Math.sin(player.walkTime * 14) * 4 : 0;

    ctx.save();
    ctx.translate(player.x, player.y + bob);
    ctx.scale(player.facing, 1);

    // Aura glow
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, player.radius * 2.1);
    glow.addColorStop(0, "rgba(142, 255, 189, 0.45)");
    glow.addColorStop(0.5, "rgba(43, 230, 123, 0.2)");
    glow.addColorStop(1, "rgba(43, 230, 123, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Legs
    ctx.strokeStyle = "#1d7a58";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-4, 5);
    ctx.lineTo(-4 - legSwing, 12);
    ctx.moveTo(4, 5);
    ctx.lineTo(4 + legSwing, 12);
    ctx.stroke();

    // Dark blue cloak / torso
    ctx.fillStyle = "#0b2a42";
    ctx.strokeStyle = "#2be67b";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-8, -4);
    ctx.lineTo(8, -4);
    ctx.lineTo(10, 8);
    ctx.lineTo(-10, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Head / helmet
    ctx.fillStyle = "#0e3b5c";
    ctx.beginPath();
    ctx.arc(0, -8, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#8effbd";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Glowing green visor eye
    ctx.fillStyle = "#8effbd";
    ctx.shadowColor = "#2be67b";
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.ellipse(3, -8, 3.2, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Small hydra crest fin
    ctx.strokeStyle = "#2be67b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-2, -16);
    ctx.lineTo(-7, -20);
    ctx.moveTo(2, -16);
    ctx.lineTo(-2, -21);
    ctx.stroke();

    ctx.restore();
  }

  function drawOrbs(time) {
    for (const o of orbs) {
      const r = o.radius + Math.sin(time * 5 + o.pulse) * 1.6;
      const g = ctx.createRadialGradient(o.x, o.y, 1, o.x, o.y, r * 2.6);
      g.addColorStop(0, "rgba(195, 255, 244, 0.95)");
      g.addColorStop(0.4, "rgba(56, 232, 212, 0.6)");
      g.addColorStop(1, "rgba(56, 232, 212, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(o.x, o.y, r * 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#e6fffb";
      ctx.beginPath();
      ctx.arc(o.x, o.y, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawShards() {
    for (const s of shards) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.fillStyle = "#ff4f6d";
      ctx.shadowColor = "rgba(255, 79, 109, 0.6)";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(0, -s.size);
      ctx.lineTo(s.size * 0.72, 0);
      ctx.lineTo(0, s.size);
      ctx.lineTo(-s.size * 0.72, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function update(dt) {
    // Animate water ripples even on menu screen
    for (const r of ripples) {
      r.x += r.speed * dt;
      if (r.x > width + 10) {
        r.x = -r.w - 10;
        r.y = height * 0.42 + Math.random() * height * 0.58;
      }
    }

    // Smooth rotation easing for each star wheel mask
    const ease = Math.min(1, dt * 10);
    for (const ring of planisphere.rings) {
      ring.angle += (ring.targetAngle - ring.angle) * ease;
    }
    if (planisphere.spinFlash > 0) {
      planisphere.spinFlash = Math.max(0, planisphere.spinFlash - dt);
    }
    if (planisphere.aligned) {
      planisphere.portalProgress = Math.min(1, planisphere.portalProgress + dt * 0.85);
      if (Math.random() < 0.35) {
        const px = width * 0.5 + (Math.random() - 0.5) * 140;
        const py = height * 0.18 + (Math.random() - 0.5) * 60;
        particles.push({
          x: px,
          y: py + 80,
          vx: (width * 0.5 - px) * 0.6,
          vy: -40 - Math.random() * 80,
          life: 0.7 + Math.random() * 0.4,
          maxLife: 1.1,
          size: 2 + Math.random() * 2.5,
          color: Math.random() < 0.5 ? "#8effbd" : "#2be67b"
        });
      }
    }

    if (gameState !== "playing") return;

    elapsed += dt;

    // Automatic Red -> Amber -> Cyan barrier phase cycling
    phaseState.timer -= dt;
    if (phaseState.timer <= 0) {
      phaseState.index = (phaseState.index + 1) % phaseState.phases.length;
      phaseState.timer = phaseState.duration;
    }

    // Cycle sited floodgate locks (open / closed)
    for (const fg of floodgateLocks) {
      fg.timer += dt;
      if (fg.timer >= fg.cycle * 0.5) {
        fg.timer = 0;
        fg.closed = !fg.closed;
      }
    }

    if (stunTimer > 0) {
      stunTimer = Math.max(0, stunTimer - dt);
    }
    if (invulnTimer > 0) {
      invulnTimer = Math.max(0, invulnTimer - dt);
    }
    if (hintTimer > 0) {
      hintTimer = Math.max(0, hintTimer - dt);
    }

    updateHUD();

    // Player movement via WASD and Arrow keys
    let ix = 0;
    let iy = 0;
    if (keys.has("arrowleft") || keys.has("a")) ix -= 1;
    if (keys.has("arrowright") || keys.has("d")) ix += 1;
    if (keys.has("arrowup") || keys.has("w")) iy -= 1;
    if (keys.has("arrowdown") || keys.has("s")) iy += 1;

    player.moving = ix !== 0 || iy !== 0;
    if (player.moving && stunTimer <= 0) {
      const len = Math.hypot(ix, iy);
      player.vx = (ix / len) * player.speed;
      player.vy = (iy / len) * player.speed;
      if (ix !== 0) player.facing = ix > 0 ? 1 : -1;
      player.walkTime += dt;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
    } else {
      player.vx = 0;
      player.vy = 0;
    }

    // Collision detection against walls, locked gate, and hazards
    const { walls, lockedGate, hazards } = getWorldObstacles();
    for (const w of walls) {
      const res = resolveCircleRect(player.x, player.y, player.radius, w);
      player.x = res.x;
      player.y = res.y;
    }

    if (lockedGate.locked) {
      const res = resolveCircleRect(player.x, player.y, player.radius, lockedGate);
      player.x = res.x;
      player.y = res.y;
    }

    for (const h of hazards) {
      const res = resolveCircleRect(player.x, player.y, player.radius, h);
      if (res.hit) {
        player.x = res.x;
        player.y = res.y;
        damagePlayer(1);
        if (gameState !== "playing") return;
      }
    }

    // Collision against closed sited floodgate locks (short stun + knockback penalty)
    for (const fg of floodgateLocks) {
      if (!fg.closed) continue;
      const rect = { x: width * fg.xRatio, y: height * fg.yRatio, w: fg.w, h: fg.h };
      const res = resolveCircleRect(player.x, player.y, player.radius, rect);
      if (res.hit) {
        player.x = res.x;
        player.y = res.y;
        damagePlayer(1);
        if (gameState !== "playing") return;
      }
    }

    // Collision against the active color phase's curved barrier
    const activePhaseId = phaseState.phases[phaseState.index].id;
    for (const b of getCurvedBarriers()) {
      if (b.id !== activePhaseId) continue;
      const dx = player.x - b.cx;
      const dy = player.y - b.cy;
      const dist = Math.hypot(dx, dy);
      let ang = Math.atan2(dy, dx);
      if (ang < 0) ang += Math.PI * 2;
      const inArc =
        (ang >= b.start && ang <= b.end) ||
        (b.end > Math.PI * 2 && ang + Math.PI * 2 >= b.start && ang + Math.PI * 2 <= b.end);
      const minGap = b.thickness * 0.5 + player.radius;
      if (inArc && Math.abs(dist - b.r) < minGap && dist > 0.001) {
        const pushR = dist < b.r ? b.r - minGap : b.r + minGap;
        player.x = b.cx + (dx / dist) * pushR;
        player.y = b.cy + (dy / dist) * pushR;
      }
    }

    // Level 2: moving water hazards & occasional brief distortion
    if (currentLevel === 2) {
      if (distortionTimer > 0) {
        distortionTimer = Math.max(0, distortionTimer - dt);
      } else if (Math.random() < dt * 0.15) {
        distortionTimer = 0.28;
      }

      for (const wh of waterHazards) {
        wh.x += wh.dir * wh.speed * dt;
        if (wh.x < 0.08) {
          wh.x = 0.08;
          wh.dir = 1;
        } else if (wh.x > 0.92) {
          wh.x = 0.92;
          wh.dir = -1;
        }
        const wx = width * wh.x;
        const wy = height * wh.yRatio;
        if (Math.hypot(player.x - wx, player.y - wy) < player.radius + wh.r * 0.85) {
          const dx = player.x - wx || 1;
          const dy = player.y - wy || 1;
          const len = Math.hypot(dx, dy);
          player.x += (dx / len) * 18;
          player.y += (dy / len) * 18;
          damagePlayer(1);
          if (gameState !== "playing") return;
        }
      }
    }

    // Level 2: charge separate West & East planisphere targets by standing inside them
    if (currentLevel === 2) {
      for (const t of level2Targets) {
        if (t.active) continue;
        const tx = width * t.xRatio;
        const ty = height * t.yRatio;
        if (Math.hypot(player.x - tx, player.y - ty) < t.r + player.radius * 0.4) {
          t.progress = Math.min(1, t.progress + dt * 0.85);
          if (t.progress >= 1) {
            t.active = true;
            burst(tx, ty, "#8effbd", 24);
          }
        }
      }
      if (!planisphere.aligned && level2Targets.every((t) => t.active)) {
        planisphere.aligned = true;
        playPortalSound();
        burst(width * 0.5, height * 0.18, "#8effbd", 36);
      }
    }

    // Level completion condition: constellation revealed AND player reaches the active portal entrance
    if (planisphere.aligned) {
      const portalGateX = width * 0.5;
      const portalGateY = height * 0.46 + 12;
      if (Math.hypot(player.x - portalGateX, player.y - portalGateY) < 48) {
        completeLevel();
        return;
      }
    }

    // Update trailing Hydra segments
    if (player.segments.length > 0) {
      player.segments[0].x = player.x;
      player.segments[0].y = player.y;
      for (let i = 1; i < player.segments.length; i++) {
        const prev = player.segments[i - 1];
        const curr = player.segments[i];
        const dx = prev.x - curr.x;
        const dy = prev.y - curr.y;
        const dist = Math.hypot(dx, dy);
        const targetDist = 14;
        if (dist > targetDist) {
          curr.x += ((dx / dist) * (dist - targetDist)) * Math.min(1, dt * 16);
          curr.y += ((dy / dist) * (dist - targetDist)) * Math.min(1, dt * 16);
        }
      }
    }

    // Spawn timers
    orbTimer -= dt;
    if (orbTimer <= 0) {
      spawnOrb();
      orbTimer = Math.max(0.45, 1.1 - elapsed * 0.01);
    }

    shardTimer -= dt;
    if (shardTimer <= 0) {
      spawnShard();
      shardTimer = Math.max(0.35, 1.0 - elapsed * 0.012);
    }

    // Update orbs & collect
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i];
      o.y += o.speed * dt;
      if (Math.hypot(o.x - player.x, o.y - player.y) < player.radius + o.radius) {
        score += 10;
        burst(o.x, o.y, "#38e8d4", 10);
        if (player.segments.length < 18) {
          const tail = player.segments[player.segments.length - 1];
          player.segments.push({ x: tail.x, y: tail.y });
        }
        updateHUD();
        orbs.splice(i, 1);
        continue;
      }
      if (o.y > height + 30) orbs.splice(i, 1);
    }

    // Update shards & collide
    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      s.y += s.speed * dt;
      s.rot += s.rotSpeed * dt;
      if (Math.hypot(s.x - player.x, s.y - player.y) < player.radius + s.size * 0.55) {
        burst(player.x, player.y, "#ff4f6d", 22);
        shards.splice(i, 1);
        endGame();
        return;
      }
      if (s.y > height + s.size * 2) shards.splice(i, 1);
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const time = now * 0.001;

    update(dt);
    drawDarkDeltaAqueduct(time);
    drawSkyPortal(time);
    drawPlanisphere(time);
    drawLevel2Targets(time);
    drawCurvedBarriers(time);
    drawFloodgateLocks(time);
    drawObstacles(time);
    drawOrbs(time);
    drawShards();
    drawPlayer(time);
    drawAtmosphereEffects(time);
    drawParticles();

    requestAnimationFrame(loop);
  }

  resetPlayer();
  requestAnimationFrame(loop);
})();
