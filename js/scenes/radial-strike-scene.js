import { state } from '../state.js';
import { resolveSceneObstacleCollisions } from './scene-manager.js';
import {
  createRadialStrikeBoss, resetRadialStrikeBoss,
  updateRadialStrikeBoss, drawRadialStrikeBoss,
  onRadialStrikeProjectileHit, serializeRadialStrikeBoss, syncRadialStrikeBoss
} from '../bosses/radial-strike.js';

const ARENA_SIZE = 1200;
const ARENA_RADIUS = Math.hypot(ARENA_SIZE / 2, ARENA_SIZE / 2);

const boss = createRadialStrikeBoss(ARENA_SIZE / 2, ARENA_SIZE / 2, ARENA_RADIUS);

export const radialStrikeScene = {
  id: 'radial-strike',
  name: 'Radial Strike',
  folder: 'Bosses',
  width: ARENA_SIZE,
  height: ARENA_SIZE,
  useCamera: true,
  boss,
  lastUpdateNow: performance.now(),

  get obstacles() {
    return boss.pillars;
  },

  onEnter(now) {
    this.lastUpdateNow = now;
    resetRadialStrikeBoss(boss, this.width / 2, this.height / 2, ARENA_RADIUS, now);
  },

  update(now) {
    const dt = Math.min((now - this.lastUpdateNow) / 1000, 0.05);
    this.lastUpdateNow = now;
    updateRadialStrikeBoss(boss, state.players, state.projectiles, resolveSceneObstacleCollisions, dt, now);
  },

  onProjectileHitBoss(proj, now) {
    return onRadialStrikeProjectileHit(boss, proj, now);
  },

  drawFloor(ctx, now) {
    ctx.fillStyle = '#1e1e24';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let x = 80; x < this.width; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
      ctx.stroke();
    }
    for (let y = 80; y < this.height; y += 80) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#5c6370';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, this.width, this.height);

    drawRadialStrikeBoss(ctx, boss, now);
  },

  drawHud(ctx, now) {
    const superLeft = boss.phase === 'chase'
      ? Math.max(0, (boss.superCooldown - (now - boss.lastSuperTime)) / 1000).toFixed(1)
      : 'ACTIVE';
    const shieldText = boss.shieldUntil > now ? `Shield: ${boss.shieldElement.toUpperCase()}` : 'Shield: Ready';
    ctx.fillStyle = '#fda4af';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText(`BOSSES / RADIAL STRIKE  •  Radial CD: ${superLeft}s  •  ${shieldText}`, 18, 14);
  },

  serialize(now) {
    return serializeRadialStrikeBoss(boss, now);
  },

  sync(data, now) {
    syncRadialStrikeBoss(boss, data, now);
  }
};
