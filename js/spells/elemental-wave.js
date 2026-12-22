import {
  PLAYER_SIZE, WAVE_SPEED, WAVE_HALF_WIDTH, WAVE_LIFETIME, WAVE_COOLDOWN_MS, ELEMENT_COLORS
} from '../config.js';
import { state, isPetrified } from '../state.js';
import { getActiveScene } from '../scenes/scene-manager.js';

export function canCastWave(player, now = performance.now()) {
  if (!player || isPetrified(player, now)) return false;
  return now - (player.lastWaveAt ?? -Infinity) >= WAVE_COOLDOWN_MS;
}

export function spawnWave(player, element, angle, now = performance.now()) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, element) || !Number.isFinite(angle)) return false;
  if (!canCastWave(player, now)) return false;

  player.lastWaveAt = now;
  player.angle = angle;

  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const startX = player.x + dirX * (PLAYER_SIZE / 2);
  const startY = player.y + dirY * (PLAYER_SIZE / 2);
  const shotNumber = (state.shotCounters.get(player.id) ?? 0) + 1;
  state.shotCounters.set(player.id, shotNumber);
  const id = `wave:${player.id}:${shotNumber}`;

  state.waves.set(id, {
    id,
    ownerId: player.id,
    element,
    x: startX,
    y: startY,
    angle,
    vx: dirX * WAVE_SPEED,
    vy: dirY * WAVE_SPEED,
    halfWidth: WAVE_HALF_WIDTH,
    life: WAVE_LIFETIME,
    hitKeys: new Set()
  });

  return true;
}

export function updateWaves(deltaSeconds, now) {
  const scene = getActiveScene();

  for (const [id, wave] of state.waves) {
    wave.x += wave.vx * deltaSeconds;
    wave.y += wave.vy * deltaSeconds;
    wave.life -= deltaSeconds;

    if (!state.hostConn) {
      for (const target of scene.targets || []) {
        const key = `target:${target.x}:${target.y}`;
        if (!wave.hitKeys.has(key) && Math.hypot(wave.x - target.x, wave.y - target.y) <= wave.halfWidth + target.radius) {
          wave.hitKeys.add(key);
          scene.onProjectileHitTarget?.(target, { element: wave.element, x: target.x, y: target.y }, now);
          const hitId = `${wave.id}:${++state.bossHitCount}`;
          state.floatingDamage.set(hitId, {
            id: hitId, element: wave.element, x: target.x, y: target.y, startTime: now, duration: 900
          });
        }
      }

      const boss = scene.boss;
      if (boss && !wave.hitKeys.has('boss') && Math.hypot(wave.x - boss.x, wave.y - boss.y) <= wave.halfWidth + boss.radius) {
        wave.hitKeys.add('boss');
        const blocked = scene.onProjectileHitBoss?.({ element: wave.element, x: boss.x, y: boss.y }, now);
        if (!blocked) {
          const hitId = `${wave.id}:${++state.bossHitCount}`;
          state.floatingDamage.set(hitId, {
            id: hitId, element: wave.element, x: boss.x, y: boss.y, startTime: now, duration: 900
          });
        }
      }
    }

    if (wave.life <= 0 || wave.x < -wave.halfWidth || wave.x > scene.width + wave.halfWidth
      || wave.y < -wave.halfWidth || wave.y > scene.height + wave.halfWidth) {
      state.waves.delete(id);
    }
  }
}

export function drawWaves(ctx) {
  for (const wave of state.waves.values()) {
    const color = ELEMENT_COLORS[wave.element] || '#f8fafc';
    const alpha = Math.max(0, Math.min(1, wave.life / 0.3));
    ctx.save();
    ctx.translate(wave.x, wave.y);
    ctx.rotate(wave.angle);
    ctx.globalAlpha = 0.85 * alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-20, 0, wave.halfWidth, -0.85, 0.85);
    ctx.stroke();

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(-20, 0, wave.halfWidth + 3, -0.7, 0.7);
    ctx.stroke();
    ctx.restore();
  }
}
