import { CANVAS_WIDTH, CANVAS_HEIGHT, ELEMENT_COLORS } from '../config.js';

const ROOM_WIDTH = 1200;
const ROOM_HEIGHT = 800;
const DUMMY_RADIUS = 28;

const DUMMY_POSITIONS = [
  { id: 'dummy-1', label: 'D1', x: 350, y: 240 },
  { id: 'dummy-2', label: 'D2', x: 850, y: 240 },
  { id: 'dummy-3', label: 'D3', x: 600, y: 400 },
  { id: 'dummy-4', label: 'D4', x: 350, y: 560 },
  { id: 'dummy-5', label: 'D5', x: 850, y: 560 }
];

function createDummies() {
  return DUMMY_POSITIONS.map((pos) => ({
    ...pos,
    radius: DUMMY_RADIUS,
    totalDamage: 0,
    hitUntil: 0,
    lastElement: 'fire'
  }));
}

const dummies = createDummies();

export const dummyRoomScene = {
  id: 'dummy-room',
  name: 'Training Room',
  folder: 'Rooms',
  width: ROOM_WIDTH,
  height: ROOM_HEIGHT,
  useCamera: true,
  boss: null,
  targets: dummies,
  obstacles: [],

  onEnter() {
    dummies.forEach((dummy, idx) => {
      dummy.x = DUMMY_POSITIONS[idx].x;
      dummy.y = DUMMY_POSITIONS[idx].y;
      dummy.totalDamage = 0;
      dummy.hitUntil = 0;
      dummy.lastElement = 'fire';
    });
  },

  update() {},

  onProjectileHitTarget(target, proj, now) {
    target.totalDamage += 1;
    target.hitUntil = now + 180;
    target.lastElement = proj.element || 'fire';
    return false;
  },

  drawFloor(ctx, now) {
    ctx.fillStyle = '#181b24';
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

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, this.width, this.height);

    for (const dummy of dummies) {
      const isHit = dummy.hitUntil > now;
      ctx.save();
      ctx.fillStyle = isHit ? ELEMENT_COLORS[dummy.lastElement] : '#334155';
      ctx.strokeStyle = isHit ? '#f8fafc' : '#94a3b8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(dummy.x, dummy.y, dummy.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillText(dummy.label, dummy.x, dummy.y - 6);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 12px monospace';
      ctx.fillText(`DMG: ${dummy.totalDamage}`, dummy.x, dummy.y + 10);
      ctx.restore();
    }
  },

  drawHud(ctx) {
    const total = dummies.reduce((sum, d) => sum + d.totalDamage, 0);
    ctx.fillStyle = '#93c5fd';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText(`ROOMS / DUMMY RANGE  •  5 Targets  •  Total Damage: ${total}`, 18, 14);
  },

  serialize(now) {
    return dummies.map((d) => ({
      id: d.id,
      totalDamage: d.totalDamage,
      hitFor: Math.max(0, d.hitUntil - now),
      lastElement: d.lastElement
    }));
  },

  sync(data, now) {
    if (!Array.isArray(data)) return;
    for (const item of data) {
      const dummy = dummies.find((d) => d.id === item?.id);
      if (!dummy) continue;
      if (Number.isFinite(item.totalDamage)) dummy.totalDamage = item.totalDamage;
      if (Number.isFinite(item.hitFor)) dummy.hitUntil = now + Math.max(0, item.hitFor);
      if (Object.hasOwn(ELEMENT_COLORS, item.lastElement)) dummy.lastElement = item.lastElement;
    }
  }
};
