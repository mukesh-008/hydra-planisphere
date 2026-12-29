(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("scoreValue");
  const bestEl = document.getElementById("bestValue");
  const segmentEl = document.getElementById("segmentValue");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayDesc = document.getElementById("overlayDesc");
  const startBtn = document.getElementById("startBtn");

  const STORAGE_KEY = "hydra_lanisphere_best";
  let bestScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
  bestEl.textContent = bestScore;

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

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if ((k === " " || k === "enter") && gameState !== "playing") {
      e.preventDefault();
      startGame();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.key.toLowerCase());
  });

  canvas.addEventListener("pointermove", (e) => {
    const rect = canvas.getBoundingClientRect();
    pointer.x = e.clientX - rect.left;
    pointer.y = e.clientY - rect.top;
    pointer.active = true;
  });

  canvas.addEventListener("pointerleave", () => {
    pointer.active = false;
  });

  startBtn.addEventListener("click", startGame);

  let gameState = "menu"; // menu | playing | gameover
  let score = 0;
  let elapsed = 0;
  let lastTime = performance.now();

  const player = {
    x: width * 0.5,
    y: height * 0.7,
    vx: 0,
    vy: 0,
    radius: 13,
    speed: 360,
    segments: []
  };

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

  function startGame() {
    score = 0;
    elapsed = 0;
    orbs = [];
    shards = [];
    particles = [];
    orbTimer = 0.25;
    shardTimer = 0.8;
    resetPlayer();
    updateHUD();
    gameState = "playing";
    overlay.classList.add("hidden");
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
    scoreEl.textContent = score;
    bestEl.textContent = bestScore;
    segmentEl.textContent = player.segments.length;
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

  function drawDarkDeltaAqueduct(time) {
    const horizonY = height * 0.42;

    // 1. Deep night sky over the delta
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, "#04080c");
    skyGrad.addColorStop(0.55, "#0a1721");
    skyGrad.addColorStop(1, "#102833");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, horizonY);

    // 2. Subtle misty moon glow behind the aqueduct
    const moonX = width * 0.5;
    const moonY = horizonY * 0.58;
    const moonGrad = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, Math.min(width, height) * 0.38);
    moonGrad.addColorStop(0, "rgba(110, 210, 218, 0.2)");
    moonGrad.addColorStop(0.4, "rgba(25, 95, 112, 0.12)");
    moonGrad.addColorStop(1, "rgba(10, 24, 34, 0)");
    ctx.fillStyle = moonGrad;
    ctx.fillRect(0, 0, width, horizonY);

    // 3. Far delta silhouette ridges
    ctx.fillStyle = "#08131a";
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    for (let x = 0; x <= width; x += 60) {
      const ridge = Math.sin(x * 0.008) * 18 + Math.cos(x * 0.021) * 10;
      ctx.lineTo(x, horizonY - 26 + ridge);
    }
    ctx.lineTo(width, horizonY);
    ctx.closePath();
    ctx.fill();

    // 4. Monumental dark stone aqueduct spanning the horizon
    const archTop = horizonY - Math.min(130, height * 0.19);
    const archBottom = horizonY + 8;
    const archSpan = Math.max(92, Math.min(150, width / 9));
    const archCount = Math.ceil(width / archSpan) + 1;
    const pillarW = archSpan * 0.26;
    const openingW = archSpan - pillarW;

    ctx.fillStyle = "#0b161d";
    ctx.fillRect(0, archTop, width, 20);
    ctx.fillStyle = "#162c38";
    ctx.fillRect(0, archTop + 20, width, 4);

    // Aqueduct pillars and arches
    for (let i = 0; i < archCount; i++) {
      const x = i * archSpan;
      // Pillar
      ctx.fillStyle = "#091218";
      ctx.fillRect(x, archTop + 20, pillarW, archBottom - (archTop + 20));
      // Subtle highlight edge
      ctx.fillStyle = "rgba(68, 168, 184, 0.09)";
      ctx.fillRect(x + pillarW - 3, archTop + 20, 3, archBottom - (archTop + 20));

      // Arch curve
      const cx = x + pillarW + openingW * 0.5;
      const archR = openingW * 0.5;
      ctx.fillStyle = "#091218";
      ctx.beginPath();
      ctx.moveTo(x + pillarW, archTop + 20);
      ctx.lineTo(x + archSpan, archTop + 20);
      ctx.lineTo(x + archSpan, archTop + 20 + archR);
      ctx.arc(cx, archTop + 20 + archR, archR, 0, Math.PI, true);
      ctx.closePath();
      ctx.fill();

      // Tiny faint aqua lantern glow on alternate pillars
      if (i % 2 === 0) {
        const lx = x + pillarW * 0.5;
        const ly = archTop + 34;
        const pulse = 0.65 + Math.sin(time * 2.2 + i) * 0.2;
        const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, 18);
        lg.addColorStop(0, `rgba(56, 232, 212, ${0.42 * pulse})`);
        lg.addColorStop(1, "rgba(56, 232, 212, 0)");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, ly, 18, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. Lower dark delta water basin
    const waterGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    waterGrad.addColorStop(0, "#0b1f29");
    waterGrad.addColorStop(0.35, "#07141c");
    waterGrad.addColorStop(1, "#03090e");
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    // 6. Branching aqueduct delta channels (perspective lanes)
    ctx.save();
    ctx.strokeStyle = "rgba(42, 168, 180, 0.14)";
    ctx.lineWidth = 2;
    const laneCount = 5;
    for (let i = -Math.floor(laneCount / 2); i <= Math.floor(laneCount / 2); i++) {
      const topX = width * 0.5 + i * (width * 0.08);
      const botX = width * 0.5 + i * (width * 0.26);
      ctx.beginPath();
      ctx.moveTo(topX, horizonY);
      ctx.lineTo(botX, height);
      ctx.stroke();
    }
    ctx.restore();

    // 7. Flowing bioluminescent water ripples
    for (const r of ripples) {
      ctx.strokeStyle = `rgba(56, 232, 212, ${r.alpha})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x + r.w, r.y);
      ctx.stroke();
    }

    // 8. Soft horizon mist band
    const mistGrad = ctx.createLinearGradient(0, horizonY - 24, 0, horizonY + 42);
    mistGrad.addColorStop(0, "rgba(18, 48, 58, 0)");
    mistGrad.addColorStop(0.5, "rgba(22, 62, 74, 0.26)");
    mistGrad.addColorStop(1, "rgba(8, 22, 30, 0)");
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, horizonY - 24, width, 66);
  }

  function drawPlayer(time) {
    // Draw trailing Hydra body segments
    for (let i = player.segments.length - 1; i >= 1; i--) {
      const seg = player.segments[i];
      const t = 1 - i / player.segments.length;
      const r = Math.max(5, player.radius * (0.45 + t * 0.45));
      ctx.fillStyle = `rgba(25, 185, 192, ${0.28 + t * 0.45})`;
      ctx.beginPath();
      ctx.arc(seg.x, seg.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hydra head core
    const glow = ctx.createRadialGradient(player.x, player.y, 2, player.x, player.y, player.radius * 2.4);
    glow.addColorStop(0, "rgba(158, 247, 232, 0.95)");
    glow.addColorStop(0.45, "rgba(56, 232, 212, 0.55)");
    glow.addColorStop(1, "rgba(56, 232, 212, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius * 2.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#c8fff6";
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius * (0.95 + Math.sin(time * 6) * 0.06), 0, Math.PI * 2);
    ctx.fill();

    // Small lateral hydra fins
    ctx.strokeStyle = "rgba(56, 232, 212, 0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(player.x - player.radius - 6, player.y + 4);
    ctx.quadraticCurveTo(player.x, player.y - player.radius - 6, player.x + player.radius + 6, player.y + 4);
    ctx.stroke();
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

    if (gameState !== "playing") return;

    elapsed += dt;

    // Player movement (keyboard overrides pointer when held)
    let ix = 0;
    let iy = 0;
    if (keys.has("arrowleft") || keys.has("a")) ix -= 1;
    if (keys.has("arrowright") || keys.has("d")) ix += 1;
    if (keys.has("arrowup") || keys.has("w")) iy -= 1;
    if (keys.has("arrowdown") || keys.has("s")) iy += 1;

    if (ix !== 0 || iy !== 0) {
      const len = Math.hypot(ix, iy);
      player.vx = (ix / len) * player.speed;
      player.vy = (iy / len) * player.speed;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
    } else if (pointer.active) {
      const dx = pointer.x - player.x;
      const dy = pointer.y - player.y;
      player.x += dx * Math.min(1, dt * 8);
      player.y += dy * Math.min(1, dt * 8);
    }

    // Clamp to aqueduct basin bounds
    const pad = player.radius + 10;
    const minY = height * 0.32;
    player.x = Math.max(pad, Math.min(width - pad, player.x));
    player.y = Math.max(minY, Math.min(height - pad, player.y));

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
    drawOrbs(time);
    drawShards();
    drawPlayer(time);
    drawParticles();

    requestAnimationFrame(loop);
  }

  resetPlayer();
  requestAnimationFrame(loop);
})();
