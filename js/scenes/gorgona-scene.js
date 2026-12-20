import { state } from '../state.js';
import {
  SWEEP_LASER_LENGTH, createGorgonaBoss, resetGorgonaBoss,
  updateGorgonaBoss, drawGorgonaBoss,
  serializeGorgonaBoss, syncGorgonaBoss
} from '../bosses/gorgona.js';

const ARENA_SIZE = SWEEP_LASER_LENGTH * 2 * 1.5; // 1200x1200
const OBSTACLE_DIST = 520;
const OBSTACLE_RADIUS = 38;
const OBSTACLES = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75].map((angle) => ({
  x: ARENA_SIZE / 2 + Math.cos(angle) * OBSTACLE_DIST,
  y: ARENA_SIZE / 2 + Math.sin(angle) * OBSTACLE_DIST,
  radius: OBSTACLE_RADIUS
}));

const boss = createGorgonaBoss(
  ARENA_SIZE / 2,
  ARENA_SIZE / 2,
  Math.hypot(ARENA_SIZE, ARENA_SIZE),
  true
);

export const gorgonaScene = {
  id: 'gorgona',
  name: 'Gorgona',
  folder: 'Bosses',
  width: ARENA_SIZE,
  height: ARENA_SIZE,
  useCamera: true,
  obstacles: OBSTACLES,
  boss,

  onEnter(now) {
    resetGorgonaBoss(boss, this.width / 2, this.height / 2, Math.hypot(this.width, this.height), now);
  },

  update(now, onLocalPetrified) {
    updateGorgonaBoss(boss, state.players, this.obstacles, now, onLocalPetrified);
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

    drawGorgonaBoss(ctx, boss, this.obstacles, now);

    for (const obs of this.obstacles) {
      ctx.beginPath();
      ctx.arc(obs.x, obs.y, obs.radius, 0, Math.PI * 2);
      ctx.fillStyle = '#3a3f4b';
      ctx.fill();
      ctx.strokeStyle = '#7f8694';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  },

  drawHud(ctx, now) {
    const petrifyLeft = Math.max(0, (boss.petrifyCooldown - (now - boss.lastPetrifyTime)) / 1000).toFixed(1);
    ctx.fillStyle = '#fda4af';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText(`BOSSES / GORGONA  •  Petrify CD: ${petrifyLeft}s`, 18, 14);
  },

  serialize(now) {
    return serializeGorgonaBoss(boss, now);
  },

  sync(data, now) {
    syncGorgonaBoss(boss, data, now);
  }
};
