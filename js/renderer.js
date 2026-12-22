import { PLAYER_SIZE, ELEMENT_COLORS, DEFAULT_PLAYER_COLOR } from './config.js';
import { state, isPetrified, currentChargeRatio } from './state.js';
import { getActiveScene } from './scenes/scene-manager.js';
import { drawChargeArea, drawProjectiles } from './spells/elemental-ball.js';
import { drawBeams } from './spells/elemental-beam.js';
import { drawAoes } from './spells/elemental-aoe.js';
import { drawArcProjectiles } from './spells/arc-elemental-ball.js';
import { drawBouncingOrbs } from './spells/bouncing-elemental-orb.js';
import { drawReturningProjectiles } from './spells/returning-projectile.js';
import { drawCones } from './spells/elemental-cone.js';
import { drawWaves } from './spells/elemental-wave.js';
import { drawShields } from './spells/elemental-shield.js';
import { drawStorms } from './spells/elemental-storm.js';
import { drawAuras } from './spells/elemental-aura.js';
import { drawChargeBeams } from './spells/elemental-charge.js';
import { drawDrains } from './spells/elemental-drain.js';
import { drawSelfBuffs } from './spells/self-buffs.js';
import { drawPendingSwaps } from './spells/elemental-swap.js';
import { drawGrapples } from './spells/grapple-tether.js';
import { drawZonesAndTerrain } from './spells/zones-and-terrain.js';
import { drawStatusOverlays } from './spells/status-effects.js';

function isMouseOverPlayer(player) {
  const half = PLAYER_SIZE / 2 + 6;
  return Math.abs(state.mouse.x - player.x) <= half && Math.abs(state.mouse.y - player.y) <= half;
}

function drawHoverNameplate(ctx, player) {
  const label = (player.name || '').trim() || (player.id === state.myId ? 'You' : player.id.slice(0, 12));
  ctx.save();
  ctx.font = '600 13px system-ui, sans-serif';
  const paddingX = 10;
  const boxWidth = ctx.measureText(label).width + paddingX * 2;
  const boxHeight = 24;
  const boxX = player.x - boxWidth / 2;
  const boxY = player.y + PLAYER_SIZE / 2 + 10;

  ctx.fillStyle = 'rgba(15, 17, 23, 0.88)';
  ctx.strokeStyle = player.color || DEFAULT_PLAYER_COLOR;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, player.x, boxY + boxHeight / 2);
  ctx.restore();
}

function drawPlayer(ctx, player, now) {
  const petrified = isPetrified(player, now);
  const hit = player.hitUntil > now;
  const baseColor = player.color || DEFAULT_PLAYER_COLOR;

  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.rotate(player.angle);
  ctx.fillStyle = petrified ? '#6c757d' : hit ? '#ff4d6d' : baseColor;
  ctx.fillRect(-PLAYER_SIZE / 2, -PLAYER_SIZE / 2, PLAYER_SIZE, PLAYER_SIZE);
  ctx.restore();

  if (petrified) {
    ctx.strokeStyle = '#dee2e6';
    ctx.lineWidth = 3;
    ctx.strokeRect(player.x - PLAYER_SIZE / 2, player.y - PLAYER_SIZE / 2, PLAYER_SIZE, PLAYER_SIZE);
    ctx.font = '12px system-ui, sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.max(0, (player.petrifiedUntil - now) / 1000).toFixed(1)}s`, player.x, player.y - PLAYER_SIZE / 2 - 8);
  } else if (hit) {
    ctx.fillStyle = '#ffd166';
    ctx.textAlign = 'center';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText('HIT!', player.x, player.y - PLAYER_SIZE / 2 - 8);
  }

  ctx.fillStyle = '#0f1117';
  ctx.textAlign = 'center';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(player.hp), player.x, player.y);

  if (isMouseOverPlayer(player)) drawHoverNameplate(ctx, player);
}

function drawFloatingDamage(ctx, now) {
  for (const hit of state.floatingDamage.values()) {
    const progress = Math.max(0, Math.min(1, (now - hit.startTime) / hit.duration));
    ctx.save();
    ctx.globalAlpha = 1 - progress;
    ctx.fillStyle = ELEMENT_COLORS[hit.element];
    ctx.strokeStyle = '#0f1117';
    ctx.lineWidth = 3;
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const y = hit.y - 20 - progress * 28;
    ctx.strokeText('1', hit.x, y);
    ctx.fillText('1', hit.x, y);
    ctx.restore();
  }
}

export function renderFrame(ctx, canvas, now) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const scene = getActiveScene();

  ctx.save();
  if (scene.useCamera) {
    ctx.translate(canvas.width / 2 - state.camera.x, canvas.height / 2 - state.camera.y);
  }

  scene.drawFloor(ctx, now);
  drawAoes(ctx, now);
  drawCones(ctx, now);
  drawZonesAndTerrain(ctx, now);
  drawStorms(ctx, now);
  drawAuras(ctx, now);
  drawSelfBuffs(ctx, now);
  drawChargeBeams(ctx, now);
  drawDrains(ctx, now);
  drawPendingSwaps(ctx);
  drawGrapples(ctx);
  drawStatusOverlays(ctx, now);

  for (const player of state.players.values()) {
    const chargeRatio = player.id === state.myId
      ? currentChargeRatio(now)
      : player.isCharging ? player.chargeRatio : 0;
    if (chargeRatio > 0) drawChargeArea(ctx, player, chargeRatio);
  }

  drawBeams(ctx, now);
  drawProjectiles(ctx);
  drawBouncingOrbs(ctx);
  drawReturningProjectiles(ctx, now);
  drawWaves(ctx);

  for (const player of state.players.values()) drawPlayer(ctx, player, now);
  drawShields(ctx, now);
  drawArcProjectiles(ctx);
  drawFloatingDamage(ctx, now);
  ctx.restore();

  scene.drawHud(ctx, now);
}
