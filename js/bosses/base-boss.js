import { PLAYER_HIT_RADIUS } from '../config.js';

export function angleDiff(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

export function getBossEyePosition(boss) {
  const offset = boss.radius - 12;
  return {
    x: boss.x + Math.cos(boss.facingAngle) * offset,
    y: boss.y + Math.sin(boss.facingAngle) * offset
  };
}

export function getBossLaserLength(boss, rangeFromCenter) {
  return Math.max(0, rangeFromCenter - (boss.radius - 12));
}

export function getClippedBeamLength(startX, startY, angle, maxLength, obstacles = []) {
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  let bestLen = maxLength;

  for (const obs of obstacles) {
    const ocX = obs.x - startX;
    const ocY = obs.y - startY;
    const proj = ocX * dirX + ocY * dirY;
    if (proj <= 0) continue;

    const perpSq = ocX * ocX + ocY * ocY - proj * proj;
    const rSq = obs.radius * obs.radius;
    if (perpSq >= rSq) continue;

    const hitDist = proj - Math.sqrt(rSq - perpSq);
    if (hitDist >= 0 && hitDist < bestLen) {
      bestLen = hitDist;
    }
  }
  return bestLen;
}

export function applyLaserHits(players, startX, startY, angle, length, beamWidth, now) {
  const endX = startX + Math.cos(angle) * length;
  const endY = startY + Math.sin(angle) * length;
  const segX = endX - startX;
  const segY = endY - startY;
  const segLenSq = segX * segX + segY * segY;

  for (const player of players.values()) {
    const t = segLenSq > 0
      ? Math.max(0, Math.min(1, ((player.x - startX) * segX + (player.y - startY) * segY) / segLenSq))
      : 0;
    const closestX = startX + segX * t;
    const closestY = startY + segY * t;
    if (Math.hypot(player.x - closestX, player.y - closestY) <= PLAYER_HIT_RADIUS + beamWidth / 2) {
      player.hitUntil = Math.max(player.hitUntil, now + 220);
    }
  }
}

export function findClosestPlayer(players, x, y) {
  let closest = null;
  let minDistance = Infinity;
  for (const player of players.values()) {
    const distance = Math.hypot(player.x - x, player.y - y);
    if (distance < minDistance) {
      minDistance = distance;
      closest = player;
    }
  }
  return closest;
}

export function drawLaserBeam(ctx, startX, startY, angle, length, color, width, glow) {
  const endX = startX + Math.cos(angle) * length;
  const endY = startY + Math.sin(angle) * length;
  ctx.save();
  ctx.lineCap = 'round';
  for (const [strokeStyle, lineWidth] of [
    [glow, width + 12],
    [color, width],
    ['#fff3b0', Math.max(4, width * 0.3)]
  ]) {
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawBossBody(ctx, boss, pupilColor = '#1b1b20', cooldownRatio = 1) {
  ctx.beginPath();
  ctx.arc(boss.x, boss.y, boss.radius + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cooldownRatio);
  ctx.strokeStyle = cooldownRatio >= 1 ? '#d9ed92' : '#adb5bd';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(boss.x, boss.y, boss.radius, 0, Math.PI * 2);
  ctx.fillStyle = boss.color;
  ctx.fill();

  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.rotate(boss.facingAngle);
  const eyeX = boss.radius - 16;
  ctx.beginPath();
  ctx.ellipse(eyeX, 0, 10, 13, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#f8f9fa';
  ctx.fill();
  ctx.strokeStyle = '#1b1b20';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(eyeX + 4, 0, 4.5, 6.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = pupilColor;
  ctx.fill();
  ctx.restore();
}
