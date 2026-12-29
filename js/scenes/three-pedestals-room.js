import { ELEMENT_COLORS, PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import { resolveSceneObstacleCollisions } from './scene-manager.js';
import { applyElementStatus } from '../spells/status-effects.js';

const ROOM_W = 1100;
const ROOM_H = 760;
const CENTER = { x: 550, y: 390, radius: 112 };

const CHANNEL_DURATION = 3.0;
const UNLOCK_WINDOW_SEC = 12.0;
const KILL_WINDOW_SEC = 14.0;
const PEDESTAL_MAX_HP = 10;

// Triangle layout: from Plate i, Wall i blocks direct line-of-sight to Pedestal i,
// while leaving clean sightlines to the other two pedestals.
const NODES = [
  {
    index: 0,
    element: 'fire',
    label: 'FIRE',
    pedestal: { x: 550, y: 120, radius: 28 },
    shooter: { x: 612, y: 132, radius: 16 },
    plate: { x: 550, y: 245, radius: 34 },
    wall: { x: 495, y: 175, w: 110, h: 18 }
  },
  {
    index: 1,
    element: 'water',
    label: 'WATER',
    pedestal: { x: 240, y: 585, radius: 28 },
    shooter: { x: 215, y: 522, radius: 16 },
    plate: { x: 375, y: 505, radius: 34 },
    wall: { x: 292, y: 515, w: 18, h: 105 }
  },
  {
    index: 2,
    element: 'earth',
    label: 'EARTH',
    pedestal: { x: 860, y: 585, radius: 28 },
    shooter: { x: 885, y: 522, radius: 16 },
    plate: { x: 725, y: 505, radius: 34 },
    wall: { x: 790, y: 515, w: 18, h: 105 }
  }
];

const HOUND_WAYPOINTS = [
  { x: 550, y: 245 },
  { x: 725, y: 505 },
  { x: 375, y: 505 }
];

const ritual = {
  pedestals: [],
  shooters: [],
  hound: null,
  bullets: [],
  callouts: [],
  centerTimer: 0,
  centerCooldown: 4.5,
  killWindowTimer: 0,
  outcome: null, // null | 'win'
  lastUpdateAt: 0
};

function addCallout(x, y, text, color = '#f8fafc') {
  ritual.callouts.push({ x, y, text, color, life: 1.35 });
}

function rectCircleHit(rx, ry, rw, rh, cx, cy, cr) {
  const hw = rw / 2;
  const hh = rh / 2;
  const dx = Math.abs(cx - rx);
  const dy = Math.abs(cy - ry);
  if (dx > hw + cr || dy > hh + cr) return false;
  if (dx <= hw || dy <= hh) return true;
  return (dx - hw) ** 2 + (dy - hh) ** 2 <= cr * cr;
}

function resolveLowWallCollision(ent, radius) {
  ent.x = Math.max(radius + 14, Math.min(ROOM_W - radius - 14, ent.x));
  ent.y = Math.max(radius + 14, Math.min(ROOM_H - radius - 14, ent.y));
  for (const n of NODES) {
    const w = n.wall;
    if (rectCircleHit(w.x, w.y, w.w, w.h, ent.x, ent.y, radius)) {
      const dx = ent.x - w.x;
      const dy = ent.y - w.y;
      const ox = (w.w / 2 + radius) - Math.abs(dx);
      const oy = (w.h / 2 + radius) - Math.abs(dy);
      if (ox < oy) ent.x += dx >= 0 ? ox : -ox;
      else ent.y += dy >= 0 ? oy : -oy;
    }
  }
}

function segmentIntersectsRect(x1, y1, x2, y2, rx, ry, rw, rh) {
  const left = rx - rw / 2;
  const right = rx + rw / 2;
  const top = ry - rh / 2;
  const bottom = ry + rh / 2;
  const edges = [
    [left, top, right, top],
    [right, top, right, bottom],
    [right, bottom, left, bottom],
    [left, bottom, left, top]
  ];
  for (const [x3, y3, x4, y4] of edges) {
    const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
    if (denom === 0) continue;
    const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
    const ub = ((x2 - x1) * (y1 - y3) - (y2 - y1) * (x1 - x3)) / denom;
    if (ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1) return true;
  }
  return false;
}

function isLineBlockedByLowWall(x1, y1, x2, y2) {
  return NODES.some((n) => segmentIntersectsRect(x1, y1, x2, y2, n.wall.x, n.wall.y, n.wall.w, n.wall.h));
}
function initRitualState(scene) {
  ritual.pedestals = NODES.map((n) => ({
    id: `pedestal-${n.index}`,
    kind: 'pedestal',
    index: n.index,
    element: n.element,
    label: n.label,
    x: n.pedestal.x,
    y: n.pedestal.y,
    radius: n.pedestal.radius,
    hp: PEDESTAL_MAX_HP,
    maxHp: PEDESTAL_MAX_HP,
    channelProgress: 0,
    unlockedTimer: 0,
    broken: false,
    hitUntil: 0,
    statuses: {}
  }));

  ritual.shooters = NODES.map((n) => ({
    id: `shooter-${n.index}`,
    kind: 'shooter',
    index: n.index,
    element: n.element,
    x: n.shooter.x,
    y: n.shooter.y,
    anchorX: n.shooter.x,
    anchorY: n.shooter.y,
    radius: n.shooter.radius,
    hp: 999,
    maxHp: 999,
    cd: 0.9,
    hitUntil: 0,
    petrifiedUntil: 0,
    statuses: {}
  }));

  ritual.hound = {
    id: 'ritual-hound',
    kind: 'hound',
    x: HOUND_WAYPOINTS[0].x,
    y: HOUND_WAYPOINTS[0].y,
    radius: 17,
    speed: 148,
    wpIndex: 1,
    biteCd: 0,
    hp: 999,
    maxHp: 999,
    hitUntil: 0,
    petrifiedUntil: 0,
    statuses: {}
  };

  ritual.bullets = [];
  ritual.callouts = [];
  ritual.centerTimer = 0;
  ritual.killWindowTimer = 0;
  ritual.outcome = null;

  scene.obstacles = NODES.map((n) => ({
    x: n.pedestal.x,
    y: n.pedestal.y,
    radius: n.pedestal.radius,
    kind: 'pedestal'
  }));
  scene.targets = [...ritual.pedestals, ...ritual.shooters, ritual.hound];
}

function damagePlayer(player, amount, now, label = null) {
  if (!player || player.deadUntil > now || state.shields.has(player.id)) return;
  player.hp = Math.max(0, (player.hp ?? 10) - amount);
  player.hitUntil = now + 200;
  if (label) addCallout(player.x, player.y - 24, label, '#fca5a5');
  if (player.hp <= 0) {
    player.deadUntil = now + 2500;
  }
}

export const threePedestalsScene = {
  id: 'three-pedestals',
  name: 'Three Pedestals',
  folder: 'Rooms',
  width: ROOM_W,
  height: ROOM_H,
  useCamera: true,
  boss: null,
  targets: [],
  obstacles: [],

  getSpawnPoint(index = 0) {
    return { x: 470 + (index % 3) * 80, y: 675 };
  },

  onEnter(now = performance.now()) {
    ritual.lastUpdateAt = now;
    initRitualState(this);
  },

  onProjectileHitTarget(target, proj, now) {
    if (!target) return { blocked: true };
    const el = proj?.element || 'fire';

    if (target.kind === 'pedestal') {
      if (target.broken) return { blocked: true };
      if (target.unlockedTimer <= 0) {
        if (now - (target.lastLockMsgAt || 0) > 650) {
          target.lastLockMsgAt = now;
          addCallout(target.x, target.y - 34, 'Sealed! Channel Plate First', '#94a3b8');
        }
        return { blocked: true };
      }
      if (el !== target.element) {
        if (now - (target.lastWrongMsgAt || 0) > 650) {
          target.lastWrongMsgAt = now;
          addCallout(target.x, target.y - 34, `Needs ${target.label}!`, ELEMENT_COLORS[target.element]);
        }
        return { blocked: true };
      }

      target.hp = Math.max(0, target.hp - 1);
      target.hitUntil = now + 180;
      if (target.hp <= 0) {
        target.broken = true;
        target.unlockedTimer = 0;
        if (ritual.killWindowTimer <= 0) {
          ritual.killWindowTimer = KILL_WINDOW_SEC;
          addCallout(target.x, target.y - 36, '14s RITUAL WINDOW STARTED!', '#fbbf24');
        } else {
          addCallout(target.x, target.y - 36, `${target.label} SHATTERED!`, '#4ade80');
        }
        if (ritual.pedestals.every((p) => p.broken)) {
          ritual.outcome = 'win';
          ritual.killWindowTimer = 0;
        }
      }
      return { dealt: 1 };
    }

    if (target.kind === 'shooter') {
      target.hitUntil = now + 160;
      if (el === 'earth') {
        target.petrifiedUntil = Math.max(target.petrifiedUntil || 0, now + 2600);
        addCallout(target.x, target.y - 26, 'Silenced! 2.6s', '#4ade80');
      }
      return { blocked: true };
    }

    if (target.kind === 'hound') {
      target.hitUntil = now + 160;
      if (el === 'water') {
        applyElementStatus(target, 'water', now, { slowMs: 3600 });
        addCallout(target.x, target.y - 26, 'Chilled! Window Extended', '#38bdf8');
      } else if (el === 'earth') {
        target.petrifiedUntil = Math.max(target.petrifiedUntil || 0, now + 1800);
        addCallout(target.x, target.y - 26, 'Rooted!', '#4ade80');
      }
      return { blocked: true };
    }

    return { blocked: true };
  },
  update(now) {
    if (!ritual.hound) this.onEnter(now);
    const dt = Math.min(0.05, Math.max(0.001, (now - (ritual.lastUpdateAt || now)) / 1000));
    ritual.lastUpdateAt = now;

    // Respawn fallen players & resolve low walls
    let idx = 0;
    for (const p of state.players.values()) {
      if (p.deadUntil > 0 && now >= p.deadUntil) {
        const sp = this.getSpawnPoint(idx);
        p.x = sp.x;
        p.y = sp.y;
        p.hp = 10;
        p.deadUntil = 0;
        p.petrifiedUntil = 0;
      }
      resolveLowWallCollision(p, PLAYER_HIT_RADIUS);
      idx++;
    }

    for (let i = ritual.callouts.length - 1; i >= 0; i--) {
      ritual.callouts[i].y -= 15 * dt;
      ritual.callouts[i].life -= dt;
      if (ritual.callouts[i].life <= 0) ritual.callouts.splice(i, 1);
    }

    if (ritual.outcome === 'win') return;

    const alivePlayers = Array.from(state.players.values()).filter((p) => !(p.deadUntil > now));

    // Shared destruction window countdown
    if (ritual.killWindowTimer > 0) {
      ritual.killWindowTimer -= dt;
      if (ritual.killWindowTimer <= 0 && !ritual.pedestals.every((p) => p.broken)) {
        ritual.killWindowTimer = 0;
        for (const ped of ritual.pedestals) {
          ped.broken = false;
          ped.hp = ped.maxHp;
          ped.unlockedTimer = 0;
          ped.channelProgress = 0;
        }
        addCallout(CENTER.x, CENTER.y - 20, 'RITUAL WINDOW EXPIRED! PEDESTALS RESTORED', '#f87171');
      }
    }

    // Channel plates & stationary shooters
    for (let i = 0; i < NODES.length; i++) {
      const node = NODES[i];
      const ped = ritual.pedestals[i];
      const shooter = ritual.shooters[i];

      // Keep shooter anchored at its post
      shooter.x = shooter.anchorX;
      shooter.y = shooter.anchorY;
      shooter.knockbackVx = 0;
      shooter.knockbackVy = 0;

      if (ped.unlockedTimer > 0 && !ped.broken) {
        ped.unlockedTimer = Math.max(0, ped.unlockedTimer - dt);
      }

      const channeler = alivePlayers.find(
        (p) => Math.hypot(p.x - node.plate.x, p.y - node.plate.y) <= node.plate.radius
      );

      if (channeler && !ped.broken) {
        if (ped.unlockedTimer <= 0) {
          ped.channelProgress = Math.min(CHANNEL_DURATION, ped.channelProgress + dt);
          if (ped.channelProgress >= CHANNEL_DURATION) {
            ped.channelProgress = 0;
            ped.unlockedTimer = UNLOCK_WINDOW_SEC;
            addCallout(ped.x, ped.y - 34, `${ped.label} UNLOCKED (12s)!`, ELEMENT_COLORS[ped.element]);
          }
        }
      } else {
        ped.channelProgress = Math.max(0, ped.channelProgress - dt * 1.6);
      }

      // Stationary shooter only attacks the player occupying its paired plate
      shooter.cd = Math.max(0, shooter.cd - dt);
      if (channeler && !(shooter.petrifiedUntil > now) && shooter.cd <= 0) {
        shooter.cd = 1.05;
        const ang = Math.atan2(channeler.y - shooter.y, channeler.x - shooter.x);
        ritual.bullets.push({
          x: shooter.x + Math.cos(ang) * 18,
          y: shooter.y + Math.sin(ang) * 18,
          vx: Math.cos(ang) * 390,
          vy: Math.sin(ang) * 390,
          r: 6,
          element: shooter.element,
          life: 1.5
        });
      }
    }

    // Central zone periodic pulse while any pedestal stands
    if (ritual.pedestals.some((p) => !p.broken)) {
      ritual.centerTimer += dt;
      if (ritual.centerTimer >= ritual.centerCooldown) {
        ritual.centerTimer = 0;
        for (const p of alivePlayers) {
          const dx = p.x - CENTER.x;
          const dy = p.y - CENTER.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= CENTER.radius + PLAYER_HIT_RADIUS) {
            const ang = dist > 0.1 ? Math.atan2(dy, dx) : 0;
            p.knockbackVx = Math.cos(ang) * 380;
            p.knockbackVy = Math.sin(ang) * 380;
            p.pushedUntil = now + 260;
            damagePlayer(p, 2, now, 'Center Pulse! -2');
          }
        }
      }
    }

    // Patrol Hound circuiting the 3 plates to interrupt channels
    const h = ritual.hound;
    if (h) {
      h.biteCd = Math.max(0, h.biteCd - dt);
      h.knockbackVx = 0;
      h.knockbackVy = 0;
      if (!(h.petrifiedUntil > now)) {
        const wp = HOUND_WAYPOINTS[h.wpIndex];
        const dx = wp.x - h.x;
        const dy = wp.y - h.y;
        const dist = Math.hypot(dx, dy);
        const slowMult = (h.statuses?.slowUntil || 0) > now ? 0.42 : 1;
        if (dist < 14) {
          h.wpIndex = (h.wpIndex + 1) % HOUND_WAYPOINTS.length;
        } else {
          h.x += (dx / dist) * h.speed * slowMult * dt;
          h.y += (dy / dist) * h.speed * slowMult * dt;
        }
        resolveLowWallCollision(h, h.radius);
        resolveSceneObstacleCollisions(h, h.radius);

        if (h.biteCd <= 0) {
          const victim = alivePlayers.find((p) => Math.hypot(p.x - h.x, p.y - h.y) <= h.radius + PLAYER_HIT_RADIUS + 8);
          if (victim) {
            h.biteCd = 1.6;
            const ang = Math.atan2(victim.y - h.y, victim.x - h.x);
            victim.knockbackVx = Math.cos(ang) * 420;
            victim.knockbackVy = Math.sin(ang) * 420;
            victim.pushedUntil = now + 280;
            damagePlayer(victim, 2, now, 'Channel Broken! -2');
            for (let i = 0; i < NODES.length; i++) {
              if (Math.hypot(victim.x - NODES[i].plate.x, victim.y - NODES[i].plate.y) <= NODES[i].plate.radius + 18) {
                ritual.pedestals[i].channelProgress = 0;
              }
            }
          }
        }
      }
    }

    // Update shooter projectiles
    for (let i = ritual.bullets.length - 1; i >= 0; i--) {
      const b = ritual.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      let hit = b.life <= 0 || isLineBlockedByLowWall(b.x - b.vx * dt, b.y - b.vy * dt, b.x, b.y);
      if (!hit) {
        hit = Array.from(state.walls.values()).some((w) => !w.passable && Math.hypot(b.x - w.x, b.y - w.y) <= w.radius + b.r);
      }
      if (!hit) {
        const hitP = alivePlayers.find((p) => Math.hypot(b.x - p.x, b.y - p.y) <= PLAYER_HIT_RADIUS + b.r);
        if (hitP) {
          hit = true;
          damagePlayer(hitP, 2, now);
        }
      }
      if (hit) ritual.bullets.splice(i, 1);
    }
  },
  drawFloor(ctx, now) {
    ctx.fillStyle = '#121621';
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.strokeStyle = '#1c2333';
    ctx.lineWidth = 1;
    for (let x = 0; x < this.width; x += 50) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.height); ctx.stroke(); }
    for (let y = 0; y < this.height; y += 50) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.width, y); ctx.stroke(); }

    // Hound patrol circuit guide
    ctx.save();
    ctx.setLineDash([6, 8]);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    HOUND_WAYPOINTS.forEach((wp, i) => (i === 0 ? ctx.moveTo(wp.x, wp.y) : ctx.lineTo(wp.x, wp.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Central pulsing hazard zone
    const anyPedestalAlive = ritual.pedestals.some((p) => !p.broken);
    if (anyPedestalAlive) {
      const charge = Math.min(1, ritual.centerTimer / ritual.centerCooldown);
      ctx.save();
      ctx.beginPath();
      ctx.arc(CENTER.x, CENTER.y, CENTER.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(239, 68, 68, ${0.08 + charge * 0.22})`;
      ctx.fill();
      ctx.strokeStyle = charge > 0.8 ? '#f87171' : '#7f1d1d';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(CENTER.x, CENTER.y, CENTER.radius * charge, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(252, 165, 165, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#fca5a5';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PULSE ZONE', CENTER.x, CENTER.y + 4);
      ctx.restore();
    }

    // Channel plates, sight-blocking low walls, pedestals & shooters
    for (let i = 0; i < NODES.length; i++) {
      const node = NODES[i];
      const ped = ritual.pedestals[i];
      const shooter = ritual.shooters[i];
      const col = ELEMENT_COLORS[node.element];

      // Tether line showing which plate unlocks which pedestal
      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = col + '55';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(node.plate.x, node.plate.y);
      ctx.lineTo(node.pedestal.x, node.pedestal.y);
      ctx.stroke();
      ctx.restore();

      // Channel Plate
      ctx.save();
      ctx.beginPath();
      ctx.arc(node.plate.x, node.plate.y, node.plate.radius, 0, Math.PI * 2);
      ctx.fillStyle = ped.unlockedTimer > 0 ? col + '44' : 'rgba(30, 41, 59, 0.85)';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      if (ped.channelProgress > 0 && !ped.broken) {
        ctx.beginPath();
        ctx.arc(node.plate.x, node.plate.y, node.plate.radius + 5, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * (ped.channelProgress / CHANNEL_DURATION)));
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${node.label} PLATE`, node.plate.x, node.plate.y + 3);
      ctx.restore();

      // Low sight-blocking wall
      ctx.save();
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.fillRect(node.wall.x - node.wall.w / 2, node.wall.y - node.wall.h / 2, node.wall.w, node.wall.h);
      ctx.strokeRect(node.wall.x - node.wall.w / 2, node.wall.y - node.wall.h / 2, node.wall.w, node.wall.h);
      ctx.restore();

      // Pedestal
      ctx.save();
      ctx.beginPath();
      ctx.arc(ped.x, ped.y, ped.radius, 0, Math.PI * 2);
      ctx.fillStyle = ped.broken ? '#1e293b' : (ped.hitUntil > now ? '#fef08a' : col);
      ctx.globalAlpha = ped.broken ? 0.35 : (ped.unlockedTimer > 0 ? 1 : 0.45);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = ped.unlockedTimer > 0 ? '#fef08a' : '#475569';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#fff';
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(ped.broken ? 'BROKEN' : ped.label, ped.x, ped.y + 4);
      if (!ped.broken) {
        const sub = ped.unlockedTimer > 0 ? `OPEN ${ped.unlockedTimer.toFixed(1)}s (${ped.hp}/${ped.maxHp})` : 'SEALED';
        ctx.fillStyle = ped.unlockedTimer > 0 ? '#fde047' : '#94a3b8';
        ctx.fillText(sub, ped.x, ped.y - ped.radius - 8);
      }
      ctx.restore();

      // Stationary Turret Shooter
      ctx.save();
      ctx.beginPath();
      ctx.arc(shooter.x, shooter.y, shooter.radius, 0, Math.PI * 2);
      ctx.fillStyle = (shooter.petrifiedUntil || 0) > now ? '#64748b' : '#991b1b';
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '700 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText((shooter.petrifiedUntil || 0) > now ? 'ZZZ' : 'TURRET', shooter.x, shooter.y + 3);
      ctx.restore();
    }

    // Patrol Hound
    if (ritual.hound) {
      const h = ritual.hound;
      ctx.save();
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
      ctx.fillStyle = (h.statuses?.slowUntil || 0) > now ? '#0284c7' : '#d97706';
      ctx.fill();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('HOUND', h.x, h.y + 3);
      ctx.restore();
    }

    // Bullets & Callouts
    for (const b of ritual.bullets) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = ELEMENT_COLORS[b.element] || '#f87171';
      ctx.fill();
    }
    for (const c of ritual.callouts) {
      ctx.fillStyle = c.color;
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(c.text, c.x, c.y);
    }

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, this.width, this.height);
  },

  drawHud(ctx) {
    const broken = ritual.pedestals.filter((p) => p.broken).length;
    ctx.fillStyle = ritual.outcome === 'win' ? '#4ade80' : '#fbbf24';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '700 15px system-ui, sans-serif';
    const status = ritual.outcome === 'win'
      ? 'THREE PEDESTALS SHATTERED — RITUAL COMPLETE!'
      : ritual.killWindowTimer > 0
        ? `THREE PEDESTALS  •  Broken: ${broken}/3  •  DESTROY REMAINING IN: ${ritual.killWindowTimer.toFixed(1)}s!`
        : `THREE PEDESTALS  •  Broken: ${broken}/3  •  Channel Plates -> Break Matched Pedestals`;
    ctx.fillText(status, 18, 14);
  },

  serialize() {
    return {
      pedestals: ritual.pedestals.map((p) => ({
        id: p.id, hp: p.hp, broken: p.broken, channelProgress: p.channelProgress, unlockedTimer: p.unlockedTimer
      })),
      hound: ritual.hound ? { x: ritual.hound.x, y: ritual.hound.y } : null,
      bullets: ritual.bullets,
      centerTimer: ritual.centerTimer,
      killWindowTimer: ritual.killWindowTimer,
      outcome: ritual.outcome
    };
  },

  sync(data) {
    if (!data || typeof data !== 'object') return;
    if (Array.isArray(data.pedestals)) {
      for (const item of data.pedestals) {
        const ped = ritual.pedestals.find((p) => p.id === item?.id);
        if (ped) Object.assign(ped, item);
      }
    }
    if (data.hound && ritual.hound) Object.assign(ritual.hound, data.hound);
    if (Array.isArray(data.bullets)) ritual.bullets = data.bullets;
    if (typeof data.centerTimer === 'number') ritual.centerTimer = data.centerTimer;
    if (typeof data.killWindowTimer === 'number') ritual.killWindowTimer = data.killWindowTimer;
    if ('outcome' in data) ritual.outcome = data.outcome;
  }
};
