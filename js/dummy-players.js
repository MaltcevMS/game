import { ELEMENT_COLORS, ELEMENT_ORDER, PLAYER_COLORS } from './config.js';
import { state, isPetrified } from './state.js';
import { createPlayer } from './physics.js';
import { getActiveScene } from './scenes/scene-manager.js';
import { spawnVolley } from './spells/elemental-ball.js';
import { spawnAoe } from './spells/elemental-aoe.js';
import { spawnStorm } from './spells/elemental-storm.js';
import { spawnArcBall, ARC_CURVE_DEFAULT } from './spells/elemental-projectile.js';
import { spawnBurst } from './spells/elemental-burst.js';
import { spawnBouncingOrb } from './spells/bouncing-elemental-orb.js';
import { spawnReturningProjectile } from './spells/returning-projectile.js';
import { spawnNova } from './spells/elemental-nova.js';
import { spawnAura } from './spells/elemental-aura.js';
import { spawnCone } from './spells/elemental-cone.js';
import { spawnWave } from './spells/elemental-wave.js';
import { releaseChargeBeam } from './spells/elemental-charge.js';
import { castBlink } from './spells/elemental-blink.js';
import { castSwap } from './spells/elemental-swap.js';
import { spawnShield } from './spells/elemental-shield.js';
import { castInfusion, castHaste } from './spells/self-buffs.js';
import { castHex, castBomb } from './spells/target-debuffs.js';
import { spawnWall, spawnGround, spawnRune } from './spells/zones-and-terrain.js';

let nextDummyNumber = 1;

function resolveAimPoint(dummy, aimMode) {
  const caster = state.players.get(state.myId);
  if (aimMode === 'cursor') {
    return { x: state.mouse.x, y: state.mouse.y };
  }
  if (aimMode === 'boss') {
    const scene = getActiveScene();
    if (scene.boss) return { x: scene.boss.x, y: scene.boss.y };
    const firstTarget = (scene.targets || [])[0];
    if (firstTarget) return { x: firstTarget.x, y: firstTarget.y };
    return { x: scene.width / 2, y: scene.height / 2 };
  }
  if (caster) return { x: caster.x, y: caster.y };
  return { x: dummy.x + 120, y: dummy.y };
}

function castDummySpell(dummy, now) {
  const { spellId, element, aimMode } = dummy.dummyConfig;
  const target = resolveAimPoint(dummy, aimMode);
  const angle = Math.atan2(target.y - dummy.y, target.x - dummy.x);
  dummy.angle = angle;
  dummy.chargeElement = element;
  dummy.beamElement = element;

  if (spellId === 'elemental-ball') return spawnVolley(dummy, [element], angle, 0.5);
  if (spellId === 'arc-elemental-ball') return spawnArcBall(dummy, element, target.x, target.y, ARC_CURVE_DEFAULT, now);
  if (spellId === 'elemental-aoe') return spawnAoe(dummy, element, target.x, target.y, now);
  if (spellId === 'elemental-storm') return spawnStorm(dummy, element, target.x, target.y, now);
  if (spellId === 'elemental-burst') return spawnBurst(dummy, element, angle, now);
  if (spellId === 'bouncing-elemental-orb') return spawnBouncingOrb(dummy, element, angle, now);
  if (spellId === 'returning-projectile') return spawnReturningProjectile(dummy, element, angle, now);
  if (spellId === 'elemental-nova') return spawnNova(dummy, element, now);
  if (spellId === 'elemental-aura') return spawnAura(dummy, element, now);
  if (spellId === 'elemental-cone') return spawnCone(dummy, element, angle, now);
  if (spellId === 'elemental-wave') return spawnWave(dummy, element, angle, now);
  if (spellId === 'elemental-charge') return releaseChargeBeam(dummy, element, angle, 0.85, now);
  if (spellId === 'elemental-blink') return castBlink(dummy, element, target.x, target.y, now);
  if (spellId === 'elemental-swap') return castSwap(dummy, element, target.x, target.y, now);
  if (spellId === 'elemental-shield') return spawnShield(dummy, element, now);
  if (spellId === 'elemental-infusion') return castInfusion(dummy, element, now);
  if (spellId === 'elemental-haste') return castHaste(dummy, element, now);
  if (spellId === 'elemental-hex') return castHex(dummy, element, target.x, target.y, now);
  if (spellId === 'elemental-bomb') return castBomb(dummy, element, target.x, target.y, now);
  if (spellId === 'elemental-wall') return spawnWall(dummy, element, target.x, target.y, now);
  if (spellId === 'elemental-ground') return spawnGround(dummy, element, target.x, target.y, now);
  if (spellId === 'elemental-rune') return spawnRune(dummy, element, target.x, target.y, now);
  return false;
}

export function insertDummyPlayer({ spellId = 'arc-elemental-ball', element = 'water', intervalMs = 1500, aimMode = 'player' } = {}) {
  if (state.hostConn) return null;
  const safeElement = Object.hasOwn(ELEMENT_COLORS, element) ? element : ELEMENT_ORDER[0];
  const index = nextDummyNumber++;
  const id = `dummy-${index}`;
  const dummy = createPlayer(id);
  dummy.isDummy = true;
  dummy.name = `Dummy ${index} (${safeElement})`;
  dummy.color = PLAYER_COLORS[index % PLAYER_COLORS.length];
  dummy.chargeElement = safeElement;
  dummy.beamElement = safeElement;
  dummy.dummyConfig = {
    spellId,
    element: safeElement,
    intervalMs: Math.max(400, Number(intervalMs) || 1500),
    aimMode,
    nextCastAt: performance.now() + 600,
    channelUntil: 0
  };
  state.players.set(id, dummy);
  return dummy;
}

export function clearDummyPlayers() {
  for (const [id, player] of state.players) {
    if (player.isDummy || id.startsWith('dummy-')) state.players.delete(id);
  }
}

export function hasDummyPlayers() {
  for (const [id, player] of state.players) {
    if (player.isDummy || id.startsWith('dummy-')) return true;
  }
  return false;
}

export function updateDummies(now) {
  if (state.hostConn) return false;
  let anyCast = false;

  for (const player of state.players.values()) {
    if (!player.isDummy || !player.dummyConfig) continue;
    if (isPetrified(player, now) || player.deadUntil > now) {
      player.isBeaming = false;
      continue;
    }

    const cfg = player.dummyConfig;
    const target = resolveAimPoint(player, cfg.aimMode);
    player.angle = Math.atan2(target.y - player.y, target.x - player.x);

    if (cfg.spellId === 'elemental-beam') {
      if (now >= cfg.nextCastAt) {
        player.isBeaming = true;
        player.beamElement = cfg.element;
        cfg.channelUntil = now + Math.min(1100, cfg.intervalMs * 0.65);
        cfg.nextCastAt = now + cfg.intervalMs;
      } else if (now >= cfg.channelUntil) {
        player.isBeaming = false;
      }
      continue;
    }

    player.isBeaming = false;
    if (now >= cfg.nextCastAt) {
      cfg.nextCastAt = now + cfg.intervalMs;
      if (castDummySpell(player, now)) anyCast = true;
    }
  }

  return anyCast;
}
