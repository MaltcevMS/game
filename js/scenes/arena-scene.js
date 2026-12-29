import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../config.js';
import { state } from '../state.js';
import { setWorldMapOpen, campaignState, getFinalBossModifiers } from '../world-map.js';

const ORB = { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2, radius: 42 };

window.addEventListener('pointerdown', (e) => {
  if (state.activeSceneId !== 'arena' || state.menuOpen || campaignState.mapOpen) return;
  const canvas = document.querySelector('canvas');
  if (!canvas) return;
  const r = canvas.getBoundingClientRect();
  const cx = ((e.clientX - r.left) * canvas.width) / r.width;
  const cy = ((e.clientY - r.top) * canvas.height) / r.height;
  if (Math.hypot(cx - ORB.x, cy - ORB.y) <= ORB.radius + 12) {
    e.stopImmediatePropagation();
    setWorldMapOpen(true);
  }
}, true);

export const arenaScene = {
  id: 'arena',
  name: 'City Lobby',
  folder: 'Rooms',
  width: CANVAS_WIDTH,
  height: CANVAS_HEIGHT,
  useCamera: false,
  obstacles: Array.of({ x: ORB.x, y: ORB.y, radius: ORB.radius, kind: 'orb' }),
  boss: null,
  targets: Array.of(),

  getSpawnPoint(index = 0) {
    return { x: 260 + (index % 2) * 80, y: 240 + (index % 3) * 45 };
  },

  onEnter() {},

  update() {},

  drawFloor(ctx, now = performance.now()) {
    ctx.fillStyle = '#121622';
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle stone plaza grid
    ctx.strokeStyle = '#1d2436';
    ctx.lineWidth = 1;
    for (let x = 30; x < this.width; x += 60) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.height); ctx.stroke();
    }
    for (let y = 30; y < this.height; y += 60) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.width, y); ctx.stroke();
    }

    // Decorative City Pentagon Plaza around the pulsing sphere
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (Math.PI * 2 * i) / 5;
      const px = ORB.x + Math.cos(a) * 165;
      const py = ORB.y + Math.sin(a) * 165;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(30, 41, 59, 0.45)';
    ctx.fill();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    // Pulsing World Map Sphere in the center
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
    ctx.save();
    ctx.beginPath();
    ctx.arc(ORB.x, ORB.y, ORB.radius + 10 + pulse * 14, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(250, 204, 21, ${0.12 + pulse * 0.16})`;
    ctx.fill();

    const grad = ctx.createRadialGradient(ORB.x - 10, ORB.y - 10, 6, ORB.x, ORB.y, ORB.radius);
    grad.addColorStop(0, '#fef08a');
    grad.addColorStop(0.55, '#eab308');
    grad.addColorStop(1, '#a16207');
    ctx.beginPath();
    ctx.arc(ORB.x, ORB.y, ORB.radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = '#fef9c3';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('WORLD MAP', ORB.x, ORB.y);

    ctx.fillStyle = '#fde047';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText('Click Sphere or Press [M]', ORB.x, ORB.y + ORB.radius + 22);
    ctx.restore();
  },

  drawHud(ctx) {
    const mods = getFinalBossModifiers();
    const activeBuffs = Array.of();
    if (mods.defenseBonus > 0) activeBuffs.push('Defense +150%');
    if (mods.attackMult > 1) activeBuffs.push('Attack x5');
    if (mods.attackSpeedBonus > 0) activeBuffs.push('Attack Speed +200%');

    ctx.fillStyle = '#4ade80';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const suffix = activeBuffs.length ? `Final Boss Buffs Active: ${activeBuffs.join(' • ')}` : 'All Final Boss Links Severed!';
    ctx.fillText(`CITY LOBBY  •  Cleared: ${campaignState.completed.size}/16  •  ${suffix}`, 18, 14);
  },

  serialize() { return {}; },
  sync() {}
};
