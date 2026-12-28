const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const W = canvas.width;
const H = canvas.height;
const GROUND_Y = 460;
const GRAVITY = 2100;
const ROUND_TIME = 60;

// Game state
let gameState = "title"; // "title" | "fighting" | "roundOver" | "matchOver"
let roundTimer = ROUND_TIME;
let stateTimer = 0;
let roundNumber = 1;
let bannerText = "";
let bannerSub = "";

// Juice
let hitstop = 0;
let shakeTime = 0;
let shakeIntensity = 0;
let projectiles = [];
let particles = [];

// Input
const keys = {};
const justPressed = {};

window.addEventListener("keydown", (e) => {
  const code = e.code;
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
    e.preventDefault();
  }
  if (!keys[code]) justPressed[code] = true;
  keys[code] = true;

  if (gameState === "title" && (code === "Enter" || code === "Space")) {
    startMatch();
  } else if (code === "KeyR") {
    startMatch();
  }
});

window.addEventListener("keyup", (e) => {
  keys[e.code] = false;
});

function clearJustPressed() {
  for (const k in justPressed) delete justPressed[k];
}

// Fighters
function createFighter({ name, x, facing, color, accent, isCPU }) {
  return {
    name,
    x,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    w: 54,
    h: 112,
    facing, // 1 = right, -1 = left
    color,
    accent,
    isCPU,
    hp: 100,
    maxHp: 100,
    meter: 30,
    maxMeter: 100,
    wins: 0,
    state: "idle", // idle | walk | jump | block | attack | hitstun | ko
    stateTime: 0,
    attackType: null, // "light" | "heavy" | "special"
    attackHasHit: false,
    onGround: true,
    aiCooldown: 0.35,
  };
}

let p1 = createFighter({
  name: "PLAYER 1",
  x: 240,
  facing: 1,
  color: "#7aa2f7",
  accent: "#7dcfff",
  isCPU: false,
});

let cpu = createFighter({
  name: "CPU",
  x: 720,
  facing: -1,
  color: "#f7768e",
  accent: "#ff9e64",
  isCPU: true,
});

const ATTACKS = {
  light: {
    duration: 0.24,
    activeStart: 0.06,
    activeEnd: 0.14,
    range: 78,
    yOffset: 28,
    boxH: 26,
    damage: 8,
    chip: 2,
    hitstun: 0.18,
    knockback: 220,
    meterGain: 10,
    hitstop: 0.04,
    shake: 4,
  },
  heavy: {
    duration: 0.42,
    activeStart: 0.13,
    activeEnd: 0.25,
    range: 98,
    yOffset: 42,
    boxH: 30,
    damage: 16,
    chip: 4,
    hitstun: 0.3,
    knockback: 420,
    meterGain: 18,
    hitstop: 0.085,
    shake: 10,
  },
  special: {
    duration: 0.38,
    spawnAt: 0.16,
    cost: 50,
    damage: 18,
    chip: 5,
    hitstun: 0.28,
    knockback: 360,
    hitstop: 0.075,
    shake: 9,
  },
};

function startMatch() {
  p1.wins = 0;
  cpu.wins = 0;
  roundNumber = 1;
  startRound();
}

function startRound() {
  projectiles = [];
  particles = [];
  hitstop = 0;
  shakeTime = 0;
  roundTimer = ROUND_TIME;
  gameState = "fighting";
  bannerText = `ROUND ${roundNumber}`;
  bannerSub = "FIGHT!";
  stateTimer = 1.0;

  Object.assign(p1, {
    x: 240, y: GROUND_Y, vx: 0, vy: 0, facing: 1,
    hp: 100, meter: Math.max(p1.meter, 30),
    state: "idle", stateTime: 0, attackType: null, attackHasHit: false, onGround: true,
  });

  Object.assign(cpu, {
    x: 720, y: GROUND_Y, vx: 0, vy: 0, facing: -1,
    hp: 100, meter: Math.max(cpu.meter, 30),
    state: "idle", stateTime: 0, attackType: null, attackHasHit: false, onGround: true,
    aiCooldown: 0.3,
  });
}

function triggerShake(intensity, duration = 0.18) {
  shakeIntensity = Math.max(shakeIntensity, intensity);
  shakeTime = Math.max(shakeTime, duration);
}

function spawnSparks(x, y, color, count = 12, speed = 280) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = (0.35 + Math.random() * 0.65) * speed;
    particles.push({
      x, y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd - 60,
      life: 0.25 + Math.random() * 0.2,
      maxLife: 0.45,
      size: 3 + Math.random() * 4,
      color,
    });
  }
}

function getHurtbox(f) {
  return { x: f.x - f.w / 2, y: f.y - f.h, w: f.w, h: f.h };
}

function getAttackHitbox(f) {
  if (f.state !== "attack" || f.attackType === "special") return null;
  const atk = ATTACKS[f.attackType];
  if (f.stateTime < atk.activeStart || f.stateTime > atk.activeEnd) return null;
  const x = f.facing === 1 ? f.x + f.w * 0.25 : f.x - f.w * 0.25 - atk.range;
  return { x, y: f.y - f.h + atk.yOffset, w: atk.range, h: atk.boxH };
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function startAttack(f, type) {
  if (f.state === "attack" || f.state === "hitstun" || f.state === "ko") return;
  if (type === "special") {
    if (f.meter < ATTACKS.special.cost) return;
    f.meter -= ATTACKS.special.cost;
  }
  f.state = "attack";
  f.stateTime = 0;
  f.attackType = type;
  f.attackHasHit = false;
  if (f.onGround) f.vx *= 0.25;
}

function applyHit(attacker, defender, cfg, impactX, impactY) {
  const blocking = defender.state === "block" && defender.facing !== attacker.facing;
  const dmg = blocking ? cfg.chip : cfg.damage;

  defender.hp = Math.max(0, defender.hp - dmg);
  defender.vx = attacker.facing * (blocking ? cfg.knockback * 0.45 : cfg.knockback);

  if (blocking) {
    spawnSparks(impactX, impactY, "#e0af68", 8, 200);
    hitstop = Math.max(hitstop, 0.035);
    triggerShake(3, 0.1);
  } else {
    defender.state = defender.hp <= 0 ? "ko" : "hitstun";
    defender.stateTime = 0;
    defender.attackType = null;
    spawnSparks(impactX, impactY, attacker.accent, 16, 360);
    hitstop = Math.max(hitstop, cfg.hitstop);
    triggerShake(cfg.shake, 0.2);
  }

  attacker.meter = Math.min(attacker.maxMeter, attacker.meter + (cfg.meterGain || 0));
  defender.meter = Math.min(defender.maxMeter, defender.meter + 8);

  if (defender.hp <= 0 && gameState === "fighting") {
    finishRound(attacker);
  }
}

function finishRound(winner) {
  winner.wins += 1;
  gameState = winner.wins >= 2 ? "matchOver" : "roundOver";
  stateTimer = 2.4;
  bannerText = "K.O.!";
  bannerSub =
    gameState === "matchOver"
      ? `${winner.name} WINS THE MATCH! Press R to Rematch`
      : `${winner.name} TAKES ROUND ${roundNumber}`;
  triggerShake(14, 0.35);
}

function updatePlayerInput(f, dt) {
  if (f.state === "hitstun" || f.state === "ko" || f.state === "attack") return;

  if (justPressed["KeyF"]) return startAttack(f, "light");
  if (justPressed["KeyG"]) return startAttack(f, "heavy");
  if (justPressed["KeyH"]) return startAttack(f, "special");

  const blocking = keys["KeyS"] && f.onGround;
  if (blocking) {
    f.state = "block";
    f.vx = 0;
    return;
  }

  const move = (keys["KeyD"] ? 1 : 0) - (keys["KeyA"] ? 1 : 0);
  f.vx = move * 320;

  if (keys["KeyW"] && f.onGround) {
    f.vy = -820;
    f.onGround = false;
    f.state = "jump";
  } else if (f.onGround) {
    f.state = move !== 0 ? "walk" : "idle";
  }
}

function updateCPU(f, opp, dt) {
  if (f.state === "hitstun" || f.state === "ko" || f.state === "attack") return;

  const dist = Math.abs(opp.x - f.x);
  const incomingProj = projectiles.find(
    (p) => p.owner !== f && Math.abs(p.x - f.x) < 160 && Math.sign(p.vx) !== Math.sign(p.x - f.x)
  );

  // React to incoming projectile or close attack
  if (incomingProj && Math.random() < 0.7) {
    f.state = "block";
    f.vx = 0;
    return;
  }
  if (opp.state === "attack" && dist < 115 && Math.random() < 0.45 && f.onGround) {
    f.state = "block";
    f.vx = 0;
    return;
  }

  f.aiCooldown -= dt;
  if (dist > 140) {
    // Move closer or toss a special
    if (f.aiCooldown <= 0 && f.meter >= ATTACKS.special.cost && Math.random() < 0.35) {
      startAttack(f, "special");
      f.aiCooldown = 0.9;
      return;
    }
    f.vx = f.facing * 260;
    f.state = f.onGround ? "walk" : "jump";
  } else {
    f.vx = 0;
    f.state = f.onGround ? "idle" : "jump";
    if (f.aiCooldown <= 0) {
      const r = Math.random();
      if (r < 0.45) {
        startAttack(f, "light");
        f.aiCooldown = 0.45;
      } else if (r < 0.78) {
        startAttack(f, "heavy");
        f.aiCooldown = 0.75;
      } else if (f.meter >= ATTACKS.special.cost) {
        startAttack(f, "special");
        f.aiCooldown = 0.8;
      } else {
        f.aiCooldown = 0.35;
      }
    }
  }
}

function updateFighter(f, opp, dt) {
  f.stateTime += dt;

  // Keep facing opponent when not attacking/stunned
  if (f.state === "idle" || f.state === "walk" || f.state === "block") {
    f.facing = opp.x >= f.x ? 1 : -1;
  }

  if (f.state === "attack") {
    const atk = ATTACKS[f.attackType];
    if (f.attackType === "special" && !f.attackHasHit && f.stateTime >= atk.spawnAt) {
      f.attackHasHit = true;
      projectiles.push({
        owner: f,
        x: f.x + f.facing * 42,
        y: f.y - f.h * 0.58,
        vx: f.facing * 600,
        r: 18,
        color: f.accent,
        cfg: atk,
      });
      triggerShake(4, 0.1);
    }
    if (f.stateTime >= atk.duration) {
      f.state = f.onGround ? "idle" : "jump";
      f.stateTime = 0;
      f.attackType = null;
    }
  } else if (f.state === "hitstun") {
    f.vx *= Math.pow(0.08, dt);
    if (f.stateTime >= 0.24) {
      f.state = f.onGround ? "idle" : "jump";
      f.stateTime = 0;
    }
  } else if (f.state === "ko") {
    f.vx *= Math.pow(0.1, dt);
  }

  // Physics
  f.x += f.vx * dt;
  f.vy += GRAVITY * dt;
  f.y += f.vy * dt;

  if (f.y >= GROUND_Y) {
    f.y = GROUND_Y;
    f.vy = 0;
    f.onGround = true;
    if (f.state === "jump") f.state = "idle";
  }

  // Arena bounds
  f.x = Math.max(46, Math.min(W - 46, f.x));
}

function resolvePushbox() {
  const minDist = 56;
  const dx = cpu.x - p1.x;
  const overlap = minDist - Math.abs(dx);
  if (overlap > 0 && Math.abs(p1.y - cpu.y) < 85) {
    const dir = dx >= 0 ? 1 : -1;
    p1.x = Math.max(46, p1.x - dir * (overlap / 2));
    cpu.x = Math.min(W - 46, cpu.x + dir * (overlap / 2));
  }
}

function update(dt) {
  if (shakeTime > 0) {
    shakeTime = Math.max(0, shakeTime - dt);
    if (shakeTime === 0) shakeIntensity = 0;
  }

  if (hitstop > 0) {
    hitstop = Math.max(0, hitstop - dt);
    return;
  }

  // Particles always update
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 600 * dt;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }

  if (gameState === "fighting") {
    if (stateTimer > 0) {
      stateTimer -= dt;
    } else {
      roundTimer = Math.max(0, roundTimer - dt);
      if (roundTimer === 0) {
        finishRound(p1.hp >= cpu.hp ? p1 : cpu);
      }
    }

    updatePlayerInput(p1, dt);
    updateCPU(cpu, p1, dt);
  } else if (gameState === "roundOver") {
    stateTimer -= dt;
    if (stateTimer <= 0) {
      roundNumber += 1;
      startRound();
    }
  }

  updateFighter(p1, cpu, dt);
  updateFighter(cpu, p1, dt);
  resolvePushbox();

  // Melee hit checks
  if (gameState === "fighting") {
    const p1Hit = getAttackHitbox(p1);
    if (p1Hit && !p1.attackHasHit && rectsOverlap(p1Hit, getHurtbox(cpu))) {
      p1.attackHasHit = true;
      applyHit(p1, cpu, ATTACKS[p1.attackType], p1Hit.x + p1Hit.w / 2, p1Hit.y + p1Hit.h / 2);
    }
    const cpuHit = getAttackHitbox(cpu);
    if (cpuHit && !cpu.attackHasHit && rectsOverlap(cpuHit, getHurtbox(p1))) {
      cpu.attackHasHit = true;
      applyHit(cpu, p1, ATTACKS[cpu.attackType], cpuHit.x + cpuHit.w / 2, cpuHit.y + cpuHit.h / 2);
    }
  }

  // Projectiles
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const pr = projectiles[i];
    pr.x += pr.vx * dt;
    if (Math.random() < 0.7) {
      particles.push({
        x: pr.x - Math.sign(pr.vx) * 12,
        y: pr.y + (Math.random() - 0.5) * 16,
        vx: -pr.vx * 0.12,
        vy: (Math.random() - 0.5) * 40,
        life: 0.18,
        maxLife: 0.18,
        size: 5,
        color: pr.color,
      });
    }

    const target = pr.owner === p1 ? cpu : p1;
    const hb = getHurtbox(target);
    const prBox = { x: pr.x - pr.r, y: pr.y - pr.r, w: pr.r * 2, h: pr.r * 2 };

    if (gameState === "fighting" && rectsOverlap(prBox, hb)) {
      applyHit(pr.owner, target, pr.cfg, pr.x, pr.y);
      projectiles.splice(i, 1);
      continue;
    }

    if (pr.x < -40 || pr.x > W + 40) projectiles.splice(i, 1);
  }

  clearJustPressed();
}

// Rendering
function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, "#0d1117");
  sky.addColorStop(1, "#1a1b26");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, GROUND_Y);

  // Subtle retro grid horizon
  ctx.strokeStyle = "rgba(122, 162, 247, 0.12)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, GROUND_Y - 120);
    ctx.lineTo(x, GROUND_Y);
    ctx.stroke();
  }
  for (let y = GROUND_Y - 120; y <= GROUND_Y; y += 30) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Floor
  ctx.fillStyle = "#161b22";
  ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
  ctx.fillStyle = "#7aa2f7";
  ctx.fillRect(0, GROUND_Y, W, 3);
}

function drawFighter(f) {
  ctx.save();
  ctx.translate(f.x, f.y);

  // Ground shadow
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.ellipse(0, 2, 34, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(f.facing, 1);

  if (f.state === "ko") {
    ctx.translate(0, -18);
    ctx.rotate(-Math.PI / 2);
  }

  // Body glow on attack
  if (f.state === "attack" && f.attackType === "special") {
    ctx.shadowColor = f.accent;
    ctx.shadowBlur = 24;
  }

  const bodyColor = f.state === "hitstun" ? "#ffffff" : f.color;

  // Torso
  ctx.fillStyle = bodyColor;
  ctx.fillRect(-20, -84, 40, 56);

  // Legs
  const walkSwing = f.state === "walk" ? Math.sin(f.stateTime * 16) * 8 : 0;
  ctx.fillStyle = "#24283b";
  ctx.fillRect(-16 + walkSwing, -28, 12, 28);
  ctx.fillRect(4 - walkSwing, -28, 12, 28);

  // Head
  ctx.fillStyle = "#e6edf3";
  ctx.beginPath();
  ctx.arc(0, -98, 16, 0, Math.PI * 2);
  ctx.fill();

  // Headband
  ctx.fillStyle = f.accent;
  ctx.fillRect(-16, -106, 32, 6);
  ctx.fillRect(-28, -104, 14, 4);

  // Block shield
  if (f.state === "block") {
    ctx.strokeStyle = "#e0af68";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(28, -105);
    ctx.lineTo(28, -10);
    ctx.stroke();
  }

  // Active attack limb visual
  const hb = getAttackHitbox(f);
  if (hb) {
    ctx.fillStyle = f.accent;
    ctx.fillRect(14, -f.h + ATTACKS[f.attackType].yOffset, ATTACKS[f.attackType].range - 12, 16);
  }

  ctx.restore();
}

function drawHUD() {
  const barW = 360;
  const barH = 22;
  const topY = 26;

  // P1 HP bar (drains toward center)
  ctx.fillStyle = "#21262d";
  ctx.fillRect(40, topY, barW, barH);
  const p1W = (p1.hp / p1.maxHp) * barW;
  ctx.fillStyle = "#7aa2f7";
  ctx.fillRect(40 + (barW - p1W), topY, p1W, barH);
  ctx.strokeStyle = "#c9d1d9";
  ctx.lineWidth = 2;
  ctx.strokeRect(40, topY, barW, barH);

  // CPU HP bar
  ctx.fillStyle = "#21262d";
  ctx.fillRect(W - 40 - barW, topY, barW, barH);
  const cpuW = (cpu.hp / cpu.maxHp) * barW;
  ctx.fillStyle = "#f7768e";
  ctx.fillRect(W - 40 - barW, topY, cpuW, barH);
  ctx.strokeRect(W - 40 - barW, topY, barW, barH);

  // Meter bars
  const mW = 200;
  const mH = 8;
  ctx.fillStyle = "#161b22";
  ctx.fillRect(40, topY + barH + 8, mW, mH);
  ctx.fillStyle = p1.meter >= ATTACKS.special.cost ? "#7dcfff" : "#3d59a1";
  ctx.fillRect(40, topY + barH + 8, (p1.meter / p1.maxMeter) * mW, mH);

  ctx.fillStyle = "#161b22";
  ctx.fillRect(W - 40 - mW, topY + barH + 8, mW, mH);
  ctx.fillStyle = cpu.meter >= ATTACKS.special.cost ? "#ff9e64" : "#894256";
  ctx.fillRect(W - 40 - mW + (mW - (cpu.meter / cpu.maxMeter) * mW), topY + barH + 8, (cpu.meter / cpu.maxMeter) * mW, mH);

  // Names & round pips
  ctx.font = "bold 14px 'Fira Code', monospace";
  ctx.fillStyle = "#e6edf3";
  ctx.textAlign = "left";
  ctx.fillText(p1.name, 40, topY - 8);
  ctx.textAlign = "right";
  ctx.fillText(cpu.name, W - 40, topY - 8);

  // Win pips
  for (let i = 0; i < 2; i++) {
    ctx.fillStyle = i < p1.wins ? "#e0af68" : "#30363d";
    ctx.beginPath();
    ctx.arc(40 + barW - 14 - i * 20, topY + barH + 13, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = i < cpu.wins ? "#e0af68" : "#30363d";
    ctx.beginPath();
    ctx.arc(W - 40 - barW + 14 + i * 20, topY + barH + 13, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Timer
  ctx.textAlign = "center";
  ctx.font = "bold 30px 'Fira Code', monospace";
  ctx.fillStyle = roundTimer <= 10 ? "#f7768e" : "#e6edf3";
  ctx.fillText(String(Math.ceil(roundTimer)).padStart(2, "0"), W / 2, topY + 24);
}

function drawOverlays() {
  if (gameState === "title") {
    ctx.fillStyle = "rgba(13, 17, 23, 0.72)";
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = "center";
    ctx.fillStyle = "#7aa2f7";
    ctx.font = "bold 54px 'Fira Code', monospace";
    ctx.fillText("ARCADE FIGHTER", W / 2, H / 2 - 20);
    ctx.fillStyle = "#e6edf3";
    ctx.font = "bold 20px 'Fira Code', monospace";
    ctx.fillText("PRESS ENTER OR SPACE TO START", W / 2, H / 2 + 34);
  } else if (gameState === "roundOver" || gameState === "matchOver" || (gameState === "fighting" && stateTimer > 0)) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#e0af68";
    ctx.font = "bold 52px 'Fira Code', monospace";
    ctx.fillText(bannerText, W / 2, H / 2 - 20);
    ctx.fillStyle = "#e6edf3";
    ctx.font = "bold 20px 'Fira Code', monospace";
    ctx.fillText(bannerSub, W / 2, H / 2 + 24);
  }
}

function render() {
  ctx.save();
  if (shakeTime > 0) {
    const sx = (Math.random() - 0.5) * 2 * shakeIntensity;
    const sy = (Math.random() - 0.5) * 2 * shakeIntensity;
    ctx.translate(sx, sy);
  }

  drawBackground();
  drawFighter(p1);
  drawFighter(cpu);

  // Projectiles
  for (const pr of projectiles) {
    ctx.save();
    ctx.shadowColor = pr.color;
    ctx.shadowBlur = 20;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, pr.r * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pr.color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, pr.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Particles
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  drawHUD();
  drawOverlays();
  ctx.restore();
}

let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  update(dt);
  render();
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);