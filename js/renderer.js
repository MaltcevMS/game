import {
  PLAYER_SIZE, PROJECTILE_RADIUS, MAX_CHARGE_RADIUS,
  BEAM_WAVE_AMPLITUDE, BEAM_WAVE_WAVELENGTH, BEAM_WAVE_SPEED,
  ELEMENT_COLORS, DEFAULT_PLAYER_COLOR
} from './config.js';
import { state, isPetrified, currentChargeRatio, getPlayerElements } from './state.js';
import { getActiveScene } from './scenes/scene-manager.js';
import { computeBeams } from './physics.js';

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

function drawBeams(ctx, now) {
  const { segments, junctions } = computeBeams(now);
  const timePhase = (now / 1000) * BEAM_WAVE_SPEED;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const seg of segments) {
    const length = Math.hypot(seg.endX - seg.startX, seg.endY - seg.startY);
    if (length < 2) continue;

    const perpX = -seg.dy;
    const perpY = seg.dx;
    const steps = Math.max(8, Math.ceil(length / 6));
    const isMerged = seg.elements.length > 1;
    const amplitude = isMerged ? BEAM_WAVE_AMPLITUDE * 1.35 : BEAM_WAVE_AMPLITUDE;

    seg.elements.forEach((element, idx) => {
      const phaseOffset = (Math.PI * 2 * idx) / seg.elements.length;
      const color = ELEMENT_COLORS[element];

      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const dist = (length * s) / steps;
        const envelope = Math.min(1, dist / 18, (length - dist) / 10);
        const wave = Math.sin((dist / BEAM_WAVE_WAVELENGTH) * Math.PI * 2 - timePhase + phaseOffset)
          * amplitude * Math.max(0, envelope);
        const px = seg.startX + seg.dx * dist + perpX * wave;
        const py = seg.startY + seg.dy * dist + perpY * wave;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }

      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = isMerged ? 11 : 9;
      ctx.stroke();

      ctx.globalAlpha = 0.95;
      ctx.lineWidth = isMerged ? 4.5 : 3.5;
      ctx.stroke();
    });

    if (seg.hitBoss || seg.hitTarget) {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = seg.elements.length > 1 ? '#f8fafc' : ELEMENT_COLORS[seg.elements[0]];
      ctx.beginPath();
      ctx.arc(seg.endX, seg.endY, 6 + Math.sin(now / 40) * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const junction of junctions) {
    const sparkCount = 8;
    const pulse = 10 + Math.sin(now / 35) * 3;
    ctx.globalAlpha = 0.9;
    for (let i = 0; i < sparkCount; i++) {
      const angle = (Math.PI * 2 * i) / sparkCount + now / 180;
      const color = ELEMENT_COLORS[junction.elements[i % junction.elements.length]];
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(junction.x + Math.cos(angle) * 4, junction.y + Math.sin(angle) * 4);
      ctx.lineTo(junction.x + Math.cos(angle) * pulse, junction.y + Math.sin(angle) * pulse);
      ctx.stroke();
    }
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(junction.x, junction.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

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

  drawBeams(ctx, now);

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
