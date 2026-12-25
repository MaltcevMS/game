import { ELEMENT_COLORS } from '../config.js';
import { spawnAoe } from '../spells/elemental-aoe.js';
import { spawnElementalProjectile } from '../spells/elemental-projectile.js';
import { startElementalCharge, releaseElementalCharge } from '../spells/elemental-charge.js';
import { castBlink } from '../spells/elemental-blink.js';
import { spawnShield } from '../spells/elemental-shield.js';
import { castElementalBuff } from '../spells/self-buffs.js';
import { spawnWall } from '../spells/zones-and-terrain.js';

export function castSpellOnHost(player, message) {
  if (!player || !Object.hasOwn(ELEMENT_COLORS, message.element)) return false;
  switch (message.spellId) {
    case 'elemental-aoe': return spawnAoe(player, message.element, message.x, message.y);
    case 'elemental-projectile': return spawnElementalProjectile(player, message.element, message.x, message.y, message.curve, performance.now(), message.burst === true);
    case 'elemental-charge-start': return startElementalCharge(player, message.element);
    case 'elemental-charge-release': return releaseElementalCharge(player);
    case 'elemental-blink': return castBlink(player, message.element, message.x, message.y);
    case 'elemental-shield': return spawnShield(player, message.element);
    case 'elemental-buff': return castElementalBuff(player, message.element);
    case 'elemental-wall': return spawnWall(player, message.element, message.x, message.y, performance.now(), message.angle, message.wallMode);
    default: return false;
  }
}
