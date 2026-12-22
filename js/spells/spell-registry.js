export const SPELL_CATEGORIES = [
  { id: 'Projectiles', label: 'PROJECTILES', icon: '🔮' },
  { id: 'Targeted AoE', label: 'TARGETED AOE', icon: '💥' },
  { id: 'Beams & Channeled', label: 'BEAMS & CHANNELED', icon: '🔦' }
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
    implemented: false
  },
  {
    id: 'elemental-burst',
    name: 'Elemental Burst',
    category: 'Projectiles',
    icon: '🔱',
    description: 'Fires 3 projectiles in a horizontal spread cone; can fire uniform or mixed elements.',
    tags: ['CONE', 'MULTI-HIT', 'SPREAD'],
    implemented: false
  },
  {
    id: 'bouncing-elemental-orb',
    name: 'Bouncing Elemental Orb',
    category: 'Projectiles',
    icon: '💠',
    description: 'Bounces off everything up to a set number of times.',
    tags: ['BOUNCE', 'RICOCHET', 'CROWD'],
    implemented: false
  },
  {
    id: 'returning-projectile',
    name: 'Returning Projectile',
    category: 'Projectiles',
    icon: '🪃',
    description: 'Travels outward to max range, pauses briefly, and returns to the caster, hitting twice.',
    tags: ['RETURNING', 'TWO-WAY', 'POSITIONING'],
    implemented: false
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
    implemented: false
  },
  {
    id: 'elemental-beam',
    name: 'Elemental Beam',
    category: 'Beams & Channeled',
    icon: '🔦',
    description: 'Channels a continuous elemental ray that merges when crossing allied beams.',
    tags: ['CHANNELED', 'CONTINUOUS', 'SYNERGY'],
    implemented: true
  }
];

export const SPELL_MAP = new Map(SPELLS.map((spell) => [spell.id, spell]));

export function getSpellById(id) {
  return SPELL_MAP.get(id) || SPELLS[0];
}
