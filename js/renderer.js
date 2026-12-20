import { PLAYER_SIZE, PROJECTILE_RADIUS, MAX_CHARGE_RADIUS, ELEMENT_COLORS } from './config.js';
import { state, isPetrified, currentChargeRatio, getPlayerElements } from './state.js';
import { getActiveScene } from './scenes/scene-manager.js';

function drawPlayer(ctx, player, now) {
  const petrified = isPetrified(player, now);
  const hit = player.hitUntil > now;

  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.rotate(player.angle);
  ctx.fillStyle = petrified ? '#6c757d' : hit ? '#ff4d6d' : player.id === state.myId ? '#22c55e' : '#f97316';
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

  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'center';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(player.hp), player.x, player.y);
  if (player.id !== state.myId) {
    ctx.font = '12px system-ui, sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(player.id.slice(0, 12), player.x, player.y + PLAYER_SIZE / 2 + 16);
  }
}

function drawChargeArea(ctx, player, chargeRatio) {
  const elements = getPlayerElements(player);
  const radius = PROJECTILE_RADIUS + (MAX_CHARGE_RADIUS - PROJECTILE_RADIUS) * chargeRatio;
  const sliceSize = (Math.PI * 2) / elements.length;

  ctx.save();
  for (let i = 0; i < elements.length; i++) {
    const startAngle = -Math.PI / 2 + sliceSize * i;
    const endAngle = startAngle + sliceSize;
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = ELEMENT_COLORS[elements[i]];
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.arc(player.x, player.y, radius, startAngle, endAngle);
    ctx.closePath();
    ctx.fill();

    if (elements.length > 1) {
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = ELEMENT_COLORS[elements[i]];
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = elements.length > 1 ? '#f8fafc' : ELEMENT_COLORS[elements[0]];
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(player.x, player.y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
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

  for (const player of state.players.values()) {
    const chargeRatio = player.id === state.myId
      ? currentChargeRatio(now)
      : player.isCharging ? player.chargeRatio : 0;
    if (chargeRatio > 0) drawChargeArea(ctx, player, chargeRatio);
  }

  for (const proj of state.projectiles.values()) {
    ctx.fillStyle = ELEMENT_COLORS[proj.element];
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const player of state.players.values()) drawPlayer(ctx, player, now);
  drawFloatingDamage(ctx, now);
  ctx.restore();

  scene.drawHud(ctx, now);
}

