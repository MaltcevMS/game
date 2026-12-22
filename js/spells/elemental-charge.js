import { ELEMENT_COLORS } from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';
import { dealSpellDamage } from './status-effects.js';

const CHARGE_MAX_MS = 1100;
const CHARGE_BEAM_DURATION_MS = 380;

export function releaseChargeBeam(player, element, angle, ratio, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || isPetrified(player, now)) return false;
  const clampedRatio = Math.max(0.15, Math.min(1, ratio));
  const width = 14 + clampedRatio * 34;
  const damage = Math.max(1, Math.round(1 + clampedRatio * 3));
  const length = 1400;

  player.angle = angle;
  const castNumber = (state.shotCounters.get(player.id) ?? 0) + 1;
  state.shotCounters.set(player.id, castNumber);
  const id = `chargebeam:${player.id}:${castNumber}`;

  state.chargeBeams.set(id, {
    id, ownerId: player.id, element, x: player.x, y: player.y,
    angle, width, length, startTime: now, duration: CHARGE_BEAM_DURATION_MS
  });

  if (!state.hostConn) {
    const scene = getActiveScene();
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const hitsLine = (tx, ty, tr) => {
      const rx = tx - player.x;
      const ry = ty - player.y;
      const proj = rx * dx + ry * dy;
      if (proj < 0 || proj > length) return false;
      const perp = Math.abs(rx * dy - ry * dx);
      return perp <= width / 2 + tr;
    };

    for (const target of scene.targets || []) {
      if (hitsLine(target.x, target.y, target.radius)) {
        dealSpellDamage(id, element, target.x, target.y, now, damage);
      }
    }
    if (scene.boss && hitsLine(scene.boss.x, scene.boss.y, scene.boss.radius)) {
      dealSpellDamage(id, element, scene.boss.x, scene.boss.y, now, damage);
    }
  }
  return true;
}

export function getChargeBeamRatio(startedAt, now = performance.now()) {
  if (startedAt === null) return 0;
  return Math.min(1, (now - startedAt) / CHARGE_MAX_MS);
}

export function updateChargeBeams(now) {
  for (const [id, beam] of state.chargeBeams) {
    if (now - beam.startTime >= beam.duration) state.chargeBeams.delete(id);
  }
}

export function drawChargeBeams(ctx, now) {
  for (const beam of state.chargeBeams.values()) {
    const progress = Math.max(0, Math.min(1, (now - beam.startTime) / beam.duration));
    const alpha = 1 - progress;
    const color = ELEMENT_COLORS[beam.element] || '#f8fafc';
    const endX = beam.x + Math.cos(beam.angle) * beam.length;
    const endY = beam.y + Math.sin(beam.angle) * beam.length;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.35 * alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = beam.width * (1.25 - progress * 0.4);
    ctx.beginPath();
    ctx.moveTo(beam.x, beam.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.globalAlpha = 0.92 * alpha;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = beam.width * 0.38 * (1 - progress * 0.5);
    ctx.beginPath();
    ctx.moveTo(beam.x, beam.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.restore();
  }
}
