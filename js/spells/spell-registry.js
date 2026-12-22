export const SPELL_CATEGORIES = [
  { id: 'Projectiles', label: 'PROJECTILES', icon: '🔮' },
  { id: 'Targeted AoE', label: 'TARGETED AOE', icon: '💥' },
  { id: 'Beams & Channeled', label: 'BEAMS & CHANNELED', icon: '🔦' },
  { id: 'Cones & Waves', label: 'CONES & WAVES', icon: '🌊' },
  { id: 'Mobility & Dash', label: 'MOBILITY & TELEPORT', icon: '⚡' },
  { id: 'Barriers & Wards', label: 'BARRIERS & WARDS', icon: '🛡️' }
];

export const DEFAULT_BINDINGS = {
  lmb: 'elemental-ball',
  mmb: 'elemental-aoe',
  rmb: 'elemental-beam'
};

export const SPELLS = [
  {
    id: 'elemental-ball',
    name: 'Elemental Ball',
    category: 'Projectiles',
    icon: '🔮',
    description: 'Single straight-line projectile with medium speed and standard hit detection.',
    tags: ['LINEAR', 'SINGLE-TARGET', 'BASIC'],
    implemented: true
  },
  {
    id: 'arc-elemental-ball',
    name: 'Arc Elemental Ball',
    category: 'Projectiles',
    icon: '☄️',
    description: 'Follows a parabolic gravity arc, bypassing low cover and exploding on ground impact.',
    tags: ['PARABOLIC', 'GRAVITY', 'COVER-BYPASS'],
    implemented: true
  },
  {
    id: 'elemental-burst',
    name: 'Elemental Burst',
    category: 'Projectiles',
    icon: '🔱',
    description: 'Fires 3 projectiles in a horizontal spread cone; can fire uniform or mixed elements.',
    tags: ['CONE', 'MULTI-HIT', 'SPREAD'],
    implemented: true
  },
  {
    id: 'bouncing-elemental-orb',
    name: 'Bouncing Elemental Orb',
    category: 'Projectiles',
    icon: '💠',
    description: 'Bounces off everything up to a set number of times.',
    tags: ['BOUNCE', 'RICOCHET', 'CROWD'],
    implemented: true
  },
  {
    id: 'returning-projectile',
    name: 'Returning Projectile',
    category: 'Projectiles',
    icon: '🪃',
    description: 'Travels outward to max range, pauses briefly, and returns to the caster, hitting twice.',
    tags: ['RETURNING', 'TWO-WAY', 'POSITIONING'],
    implemented: true
  },
  {
    id: 'elemental-aoe',
    name: 'Elemental AOE',
    category: 'Targeted AoE',
    icon: '🌠',
    description: 'Detonates an instant elemental blast at the target cursor location.',
    tags: ['GROUND-TARGET', 'INSTANT', 'AREA'],
    implemented: true
  },
  {
    id: 'elemental-nova',
    name: 'Elemental Nova',
    category: 'Targeted AoE',
    icon: '💥',
    description: 'Releases an expanding elemental shockwave centered around the caster.',
    tags: ['NOVA', 'SELF-CENTERED', 'CROWD'],
    implemented: true
  },
  {
    id: 'elemental-beam',
    name: 'Elemental Beam',
    category: 'Beams & Channeled',
    icon: '🔦',
    description: 'Channels a continuous elemental ray that merges when crossing allied beams.',
    tags: ['CHANNELED', 'CONTINUOUS', 'SYNERGY'],
    implemented: true
  },
  {
    id: 'elemental-cone',
    name: 'Elemental Cone',
    category: 'Cones & Waves',
    icon: '🌬️',
    description: 'Blasts a wide short-range elemental fan in front of the caster, hitting all targets inside.',
    tags: ['CONE', 'CLOSE-RANGE', 'CLEAVE'],
    implemented: true
  },
  {
    id: 'elemental-wave',
    name: 'Elemental Wave',
    category: 'Cones & Waves',
    icon: '🌊',
    description: 'Sends a wide, piercing crescent shockwave surging forward across the arena.',
    tags: ['PIERCING', 'WAVE', 'CROWD'],
    implemented: true
  },
  {
    id: 'elemental-blink',
    name: 'Elemental Blink',
    category: 'Mobility & Dash',
    icon: '✨',
    description: 'Instantly teleports toward the cursor, bypassing obstacles with an elemental flash.',
    tags: ['TELEPORT', 'INSTANT', 'EVASION'],
    implemented: true
  },
  {
    id: 'elemental-swap',
    name: 'Elemental Swap',
    category: 'Mobility & Dash',
    icon: '🔄',
    description: 'Swaps positions instantly with a targeted player, dummy, or boss within range.',
    tags: ['SWAP', 'TELEPORT', 'REPOSITION'],
    implemented: true
  },
  {
    id: 'elemental-shield',
    name: 'Elemental Shield',
    category: 'Barriers & Wards',
    icon: '🛡️',
    description: 'Projects a directional elemental arc barrier that blocks incoming projectiles.',
    tags: ['DEFENSE', 'BLOCK', 'BARRIER'],
    implemented: true
  }
];

export const SPELL_MAP = new Map(SPELLS.map((spell) => [spell.id, spell]));

export function getSpellById(id) {
  return SPELL_MAP.get(id) || SPELLS[0];
}
