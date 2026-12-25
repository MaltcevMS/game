import { state } from '../state.js';
import {
  createDruidBoss, resetDruidBoss, updateDruidBoss, onDruidProjectileHit
} from '../bosses/druid.js';
import { drawDruidBoss } from '../bosses/druid-render.js';
import { serializeDruidBoss, syncDruidBoss } from '../bosses/druid-sync.js';

const ARENA_SIZE = 1280;

export const druidBoss = createDruidBoss(ARENA_SIZE / 2, ARENA_SIZE / 2);

export const druidScene = {
  id: 'druid',
  name: 'Druid',
  folder: 'Bosses',
  width: ARENA_SIZE,
  height: ARENA_SIZE,
  useCamera: true,
  obstacles: [],
  boss: druidBoss,
  lastUpdateNow: performance.now(),

  getSpawnPoint(index = 0) {
    return { x: 220, y: ARENA_SIZE / 2 + ((index % 3) - 1) * 70 };
  },

  onEnter(now = performance.now()) {
    this.lastUpdateNow = now;
    resetDruidBoss(druidBoss, this.width / 2, this.height / 2, now);
  },

  update(now) {
    const dt = Math.min((now - this.lastUpdateNow) / 1000, 0.05);
    this.lastUpdateNow = now;
    updateDruidBoss(druidBoss, state.players, { width: this.width, height: this.height }, dt, now);
  },

  onProjectileHitBoss(proj, now, amount = 1) {
    return onDruidProjectileHit(druidBoss, proj, now, amount);
  },

  drawFloor(ctx, now) {
    ctx.fillStyle = '#141f18';
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 80; x < this.width; x += 80) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.height); ctx.stroke();
    }
    for (let y = 80; y < this.height; y += 80) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.width, y); ctx.stroke();
    }
    ctx.strokeStyle = '#2f6f44';
    ctx.lineWidth = 4;
    ctx.strokeRect(0, 0, this.width, this.height);
    drawDruidBoss(ctx, druidBoss, now);
  },

  drawHud(ctx) {
    const activeNodes = druidBoss.upgrades.selectedIds.length;
    ctx.fillStyle = '#86efac';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(`BOSSES / DRUID  •  HP: ${Math.ceil(druidBoss.hp)}/${druidBoss.maxHp}  •  Upgrades Active: ${activeNodes}`, 18, 14);
  },

  serialize(now) {
    return serializeDruidBoss(druidBoss, now);
  },

  sync(data, now) {
    syncDruidBoss(druidBoss, data, now);
  }
};
