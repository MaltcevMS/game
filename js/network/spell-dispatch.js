import { ELEMENT_COLORS } from '../config.js';
import { spawnAoe } from '../spells/elemental-aoe.js';
import { spawnStorm } from '../spells/elemental-storm.js';
import { spawnArcBall } from '../spells/arc-elemental-ball.js';
import { spawnBurst } from '../spells/elemental-burst.js';
import { spawnBouncingOrb } from '../spells/bouncing-elemental-orb.js';
import { spawnReturningProjectile } from '../spells/returning-projectile.js';
import { spawnNova } from '../spells/elemental-nova.js';
import { spawnAura } from '../spells/elemental-aura.js';
import { spawnCone } from '../spells/elemental-cone.js';
import { spawnWave } from '../spells/elemental-wave.js';
import { releaseChargeBeam } from '../spells/elemental-charge.js';
import { castBlink } from '../spells/elemental-blink.js';
import { castSwap } from '../spells/elemental-swap.js';
import { castGrapple } from '../spells/grapple-tether.js';
import { spawnShield } from '../spells/elemental-shield.js';
import { castInfusion, castHaste } from '../spells/self-buffs.js';
import { castHex, castBomb } from '../spells/target-debuffs.js';
import { spawnWall, spawnGround, spawnRune } from '../spells/zones-and-terrain.js';

export function castSpellOnHost(player, message) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, message.element)) return false;
  switch (message.spellId) {
    case 'elemental-aoe': return spawnAoe(player, message.element, message.x, message.y);
    case 'elemental-storm': return spawnStorm(player, message.element, message.x, message.y);
    case 'arc-elemental-ball': return spawnArcBall(player, message.element, message.x, message.y);
    case 'elemental-burst': return spawnBurst(player, message.element, message.angle);
    case 'bouncing-elemental-orb': return spawnBouncingOrb(player, message.element, message.angle);
    case 'returning-projectile': return spawnReturningProjectile(player, message.element, message.angle);
    case 'elemental-nova': return spawnNova(player, message.element);
    case 'elemental-aura': return spawnAura(player, message.element);
    case 'elemental-cone': return spawnCone(player, message.element, message.angle);
    case 'elemental-wave': return spawnWave(player, message.element, message.angle);
    case 'elemental-charge': return releaseChargeBeam(player, message.element, message.angle, message.ratio ?? 1);
    case 'elemental-blink': return castBlink(player, message.element, message.x, message.y);
    case 'elemental-swap': return castSwap(player, message.element, message.x, message.y);
    case 'grapple-tether': return castGrapple(player, message.element, message.angle);
    case 'elemental-shield': return spawnShield(player, message.element);
    case 'elemental-infusion': return castInfusion(player, message.element);
    case 'elemental-haste': return castHaste(player, message.element);
    case 'elemental-hex': return castHex(player, message.element, message.x, message.y);
    case 'elemental-bomb': return castBomb(player, message.element, message.x, message.y);
    case 'elemental-wall': return spawnWall(player, message.element, message.x, message.y);
    case 'elemental-ground': return spawnGround(player, message.element, message.x, message.y);
    case 'elemental-rune': return spawnRune(player, message.element, message.x, message.y);
    default: return false;
  }
}
