import { PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import { resolveSceneObstacleCollisions } from './scene-manager.js';
import { completeActiveSceneNode } from '../world-map.js';

const W = 860;
const H = 640;
const WELL = { x: 430, y: 260, radius: 52 };
const REWARD = { x: 430, y: 170, radius: 24 };
const EXIT_DOOR = { x: 430, y: 600, w: 110, h: 36 };

const wellState = {
  sips: 0,
  rewardsOnRim: 0,
  claimed: 0,
  sipCd: 0,
  bullets: Array.of(),
  callouts: Array.of(),
  escaped: false,
  lastAt: 0
};

function addCallout(x, y, text, color = '#fde047') {
  wellState.callouts.push({ x, y, text, color, life: 1.6 });
}

export function drinkFromGreedyWell() {
  if (state.activeSceneId !== 'greedy-well' || wellState.sips >= 3 || wellState.sipCd > 0) return false;
  if (state.hostConn) {
    if (state.hostConn.open) state.hostConn.send({ type: 'greedy-well-sip' });
    return true;
  }

  wellState.sips += 1;
  wellState.rewardsOnRim += 1;
  wellState.sipCd = 0.9;

  for (const p of state.players.values()) {
    if (!(p.deadUntil > performance.now())) p.hp = Math.min(10, (p.hp ?? 10) + 4);
  }

  if (wellState.sips === 1) {
    greedyWellScene.targets.push({ id: 'gw-hound', role: 'hound', x: 430, y: 530, radius: 16, hp: 7, maxHp: 7, cd: 0, statuses: {} });
    addCallout(WELL.x, WELL.y - 68, 'Sip 1/3: +4 HP • Hound at Exit!', '#fbbf24');
  } else if (wellState.sips === 2) {
    greedyWellScene.targets.push({ id: 'gw-shooter', role: 'shooter', x: 430, y: 545, radius: 16, hp: 7, maxHp: 7, cd: 1.0, statuses: {} });
    addCallout(WELL.x, WELL.y - 68, 'Sip 2/3: +4 HP • Blocker at Exit!', '#fb923c');
  } else if (wellState.sips === 3) {
    greedyWellScene.targets.push({ id: 'gw-sniper', role: 'sniper', x: 430, y: 205, radius: 16, hp: 8, maxHp: 8, cd: 1.2, hidden: false, statuses: {} });
    addCallout(WELL.x, WELL.y - 68, 'Sip 3/3: +4 HP • Rim Sniper Awakened!', '#f43f5e');
  }
  return true;
}

window.addEventListener('keydown', (e) => {
  if (state.activeSceneId === 'greedy-well' && !state.menuOpen && e.code === 'KeyF') {
    const local = state.players.get(state.myId);
    if (local && Math.hypot(local.x - WELL.x, local.y - WELL.y) <= WELL.radius + 55) drinkFromGreedyWell();
  }
});

window.addEventListener('pointerdown', (e) => {
  if (state.activeSceneId !== 'greedy-well' || state.menuOpen) return;
  const local = state.players.get(state.myId);
  if (!local || Math.hypot(local.x - WELL.x, local.y - WELL.y) > WELL.radius + 55) return;
  const canvas = document.querySelector('canvas');
  if (!canvas) return;
  const r = canvas.getBoundingClientRect();
  const wx = ((e.clientX - r.left) * canvas.width) / r.width + state.camera.x - canvas.width / 2;
  const wy = ((e.clientY - r.top) * canvas.height) / r.height + state.camera.y - canvas.height / 2;
  if (Math.hypot(wx - WELL.x, wy - WELL.y) <= WELL.radius + 10) {
    e.stopImmediatePropagation();
    drinkFromGreedyWell();
  }
}, true);

export const greedyWellScene = {
  id: 'greedy-well',
  name: 'Greedy Well',
  folder: 'Rooms',
  width: W,
  height: H,
  useCamera: true,
  boss: null,
  targets: Array.of(),
  obstacles: Array.of({ x: WELL.x, y: WELL.y, radius: WELL.radius, kind: 'well' }),

  getSpawnPoint(index = 0) {
    return { x: 405 + (index % 2) * 50, y: 510 };
  },

  onEnter(now = performance.now()) {
    wellState.sips = 0;
    wellState.rewardsOnRim = 0;
    wellState.claimed = 0;
    wellState.sipCd = 0;
    wellState.bullets = Array.of();
    wellState.callouts = Array.of();
    wellState.escaped = false;
    wellState.lastAt = now;
    this.targets = Array.of();
  },

  onProjectileHitTarget(target, proj, now) {
    if (!target) return { blocked: true };
    if (target.role === 'sniper' && target.hidden) return { blocked: true };
    target.hp = Math.max(0, target.hp - 1);
    target.hitUntil = now + 180;
    if (proj?.element === 'earth') target.petrifiedUntil = now + 2200;
    if (target.hp <= 0) this.targets = this.targets.filter((t) => t.id !== target.id);
    return { dealt: 1 };
  },
  update(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - (wellState.lastAt || now)) / 1000));
    wellState.lastAt = now;
    wellState.sipCd = Math.max(0, wellState.sipCd - dt);

    for (let i = wellState.callouts.length - 1; i >= 0; i--) {
      wellState.callouts[i].y -= 14 * dt;
      wellState.callouts[i].life -= dt;
      if (wellState.callouts[i].life <= 0) wellState.callouts.splice(i, 1);
    }

    let idx = 0;
    for (const p of state.players.values()) {
      if (p.deadUntil > 0 && now >= p.deadUntil) {
        const sp = this.getSpawnPoint(idx);
        p.x = sp.x; p.y = sp.y; p.hp = 10; p.deadUntil = 0;
      }
      const halfW = p.y > 460 ? 85 : 320;
      p.x = Math.max(W / 2 - halfW + PLAYER_HIT_RADIUS, Math.min(W / 2 + halfW - PLAYER_HIT_RADIUS, p.x));
      p.y = Math.max(60, Math.min(H - 25, p.y));
      idx++;
    }
    if (wellState.escaped) return;

    const alive = Array.from(state.players.values()).filter((p) => !(p.deadUntil > now));

    if (wellState.rewardsOnRim > 0 && alive.some((p) => Math.hypot(p.x - REWARD.x, p.y - REWARD.y) <= REWARD.radius + PLAYER_HIT_RADIUS)) {
      addCallout(REWARD.x, REWARD.y - 24, `Claimed +${wellState.rewardsOnRim} Reward!`, '#4ade80');
      wellState.claimed += wellState.rewardsOnRim;
      wellState.rewardsOnRim = 0;
    }

    if (alive.some((p) => Math.abs(p.x - EXIT_DOOR.x) <= EXIT_DOOR.w / 2 && p.y >= EXIT_DOOR.y - 24)) {
      wellState.escaped = true;
      completeActiveSceneNode('greedy-well');
      return;
    }

    for (const e of this.targets) {
      if (e.petrifiedUntil > now || alive.length === 0) continue;
      e.cd -= dt;
      const near = alive.reduce((a, b) => (Math.hypot(a.x - e.x, a.y - e.y) < Math.hypot(b.x - e.x, b.y - e.y) ? a : b));
      const d = Math.hypot(near.x - e.x, near.y - e.y);

      if (e.role === 'hound') {
        if (d > 24) { e.x += ((near.x - e.x) / d) * 145 * dt; e.y += ((near.y - e.y) / d) * 145 * dt; }
        if (d <= 34 && e.cd <= 0 && !state.shields.has(near.id)) { e.cd = 1.4; near.hp = Math.max(0, near.hp - 2); if (near.hp <= 0) near.deadUntil = now + 2500; }
      } else if (e.role === 'shooter') {
        const gx = EXIT_DOOR.x, gy = Math.min(EXIT_DOOR.y - 40, e.y + (d < 220 ? 95 * dt : 0));
        e.x += (gx - e.x) * 2 * dt; e.y = gy;
        if (e.cd <= 0 && d < 420) {
          e.cd = 1.8;
          const a = Math.atan2(near.y - e.y, near.x - e.x);
          wellState.bullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 370, vy: Math.sin(a) * 370, r: 6, life: 1.5 });
        }
      } else if (e.role === 'sniper') {
        const reaching = alive.find((p) => p.y < 330);
        e.hidden = !reaching;
        if (reaching && e.cd <= 0) {
          e.cd = 1.5;
          const a = Math.atan2(reaching.y - e.y, reaching.x - e.x);
          wellState.bullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, r: 6, life: 1.4 });
        }
      }
      resolveSceneObstacleCollisions(e, e.radius);
    }

    for (let i = wellState.bullets.length - 1; i >= 0; i--) {
      const b = wellState.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      const hitWall = Array.from(state.walls.values()).some((w) => !w.passable && Math.hypot(b.x - w.x, b.y - w.y) <= w.radius + b.r);
      const hitP = alive.find((p) => Math.hypot(b.x - p.x, b.y - p.y) <= PLAYER_HIT_RADIUS + b.r);
      if (hitP && !state.shields.has(hitP.id)) { hitP.hp = Math.max(0, hitP.hp - 2); if (hitP.hp <= 0) hitP.deadUntil = now + 2500; }
      if (b.life <= 0 || hitWall || hitP) wellState.bullets.splice(i, 1);
    }
  },

  drawFloor(ctx) {
    ctx.fillStyle = '#12151e'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1b2234';
    ctx.fillRect(110, 60, 640, 400);
    ctx.fillRect(345, 460, 170, 155);

    ctx.beginPath(); ctx.arc(WELL.x, WELL.y, WELL.radius, 0, Math.PI * 2);
    ctx.fillStyle = '#0284c7'; ctx.fill(); ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = '#e0f2fe'; ctx.font = '800 11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('WELL', WELL.x, WELL.y + 4);

    const local = state.players.get(state.myId);
    if (local && wellState.sips < 3 && Math.hypot(local.x - WELL.x, local.y - WELL.y) <= WELL.radius + 55) {
      ctx.fillStyle = '#fde047';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.fillText('Press [F] or Click Well to Drink', WELL.x, WELL.y - WELL.radius - 38);
    }

    if (wellState.rewardsOnRim > 0) {
      ctx.beginPath(); ctx.arc(REWARD.x, REWARD.y, REWARD.radius, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24'; ctx.fill(); ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#0f172a'; ctx.font = '800 12px system-ui, sans-serif';
      ctx.fillText(`+${wellState.rewardsOnRim}`, REWARD.x, REWARD.y + 4);
      ctx.fillStyle = '#fde047'; ctx.font = '700 10px system-ui, sans-serif';
      ctx.fillText('REWARD', REWARD.x, REWARD.y - REWARD.radius - 6);
    }

    ctx.fillStyle = '#22c55e';
    ctx.fillRect(EXIT_DOOR.x - EXIT_DOOR.w / 2, EXIT_DOOR.y - EXIT_DOOR.h / 2, EXIT_DOOR.w, EXIT_DOOR.h);
    ctx.fillStyle = '#052e16'; ctx.font = '800 11px system-ui, sans-serif';
    ctx.fillText('EXIT DOOR', EXIT_DOOR.x, EXIT_DOOR.y + 4);

    for (const e of this.targets) {
      if (e.role === 'sniper' && e.hidden) continue;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fillStyle = e.role === 'hound' ? '#d97706' : e.role === 'shooter' ? '#e11d48' : '#a855f7'; ctx.fill();
    }
    for (const b of wellState.bullets) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fillStyle = '#fca5a5'; ctx.fill(); }
    for (const c of wellState.callouts) { ctx.fillStyle = c.color; ctx.font = '700 12px system-ui, sans-serif'; ctx.fillText(c.text, c.x, c.y); }
  },

  drawHud(ctx) {
    ctx.fillStyle = wellState.escaped ? '#4ade80' : '#38bdf8';
    ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(
      wellState.escaped
        ? `ESCAPED GREEDY WELL — CLAIMED ${wellState.claimed} REWARDS!`
        : `ROOMS / GREEDY WELL  •  Sips: ${wellState.sips}/3 ([F] or Click Well)  •  Claimed: ${wellState.claimed}`,
      18,
      14
    );
  },

  serialize() {
    return { sips: wellState.sips, rewardsOnRim: wellState.rewardsOnRim, claimed: wellState.claimed, escaped: wellState.escaped, bullets: wellState.bullets, targets: this.targets };
  },

  sync(d) {
    if (!d) return;
    wellState.sips = d.sips ?? 0;
    wellState.rewardsOnRim = d.rewardsOnRim ?? 0;
    wellState.claimed = d.claimed ?? 0;
    wellState.escaped = Boolean(d.escaped);
    if (Array.isArray(d.bullets)) wellState.bullets = d.bullets;
    if (Array.isArray(d.targets)) this.targets = d.targets;
  }
};
