export const SPELL_CATEGORIES = [
  { id: 'Projectiles', label: 'PROJECTILES', icon: '🔮' },
  { id: 'Targeted AoE', label: 'TARGETED AOE', icon: '💥' },
  { id: 'Self AoE', label: 'SELF AOE', icon: '🌀' },
  { id: 'Beams & Channeled', label: 'BEAMS & CHANNELED', icon: '⚡' },
  { id: 'Self Buffs & Stances', label: 'SELF BUFFS & STANCES', icon: '🛡️' },
  { id: 'Target Debuffs & Curses', label: 'TARGET DEBUFFS & CURSES', icon: '💀' },
  { id: 'Mobility & Displacement', label: 'MOBILITY & DISPLACEMENT', icon: '💨' },
  { id: 'Zones, Traps & Terrain', label: 'ZONES, TRAPS & TERRAIN', icon: '🧱' }
];

export const DEFAULT_BINDINGS = {
  lmb: 'elemental-ball',
  mmb: 'elemental-aoe',
  rmb: 'elemental-beam'
};

export const SPELLS = [
  // 1. Projectiles (5)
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

  // 2. Targeted AoE (2)
  {
    id: 'elemental-aoe',
    name: 'Elemental AOE',
    category: 'Targeted AoE',
    icon: '🌠',
    description: 'Fire: DoT flame area (3s). Water: slowing pool (3s). Earth: roots enemies on entry (1s), lasts 3s.',
    tags: ['AREA', 'PERSISTENT', 'ELEMENTAL'],
    implemented: true
  },
  {
    id: 'elemental-storm',
    name: 'Elemental Storm',
    category: 'Targeted AoE',
    icon: '🌧️',
    description: 'Rains down multiple elemental projectiles over duration inside a target radius.',
    tags: ['MULTI-WAVE', 'ZONE', 'SUSTAINED'],
    implemented: true
  },

  // 3. Self AoE (2)
  {
    id: 'elemental-nova',
    name: 'Elemental Nova',
    category: 'Self AoE',
    icon: '🔆',
    description: 'Expanding shockwave around caster (Fire: ignites; Water: slows; Earth: stuns 0.5s).',
    tags: ['RADIAL', 'SELF-CENTERED', 'ELEMENTAL'],
    implemented: true
  },
  {
    id: 'elemental-aura',
    name: 'Elemental Aura',
    category: 'Self AoE',
    icon: '⭕',
    description: 'Surrounds caster with an aura (Fire: DoT; Water: slow; Earth: 0.1s stun every 2s).',
    tags: ['AURA', 'PERSISTENT', 'MELEE-RANGE'],
    implemented: true
  },

  // 4. Beams & Channeled (4)
  {
    id: 'elemental-beam',
    name: 'Elemental Beam',
    category: 'Beams & Channeled',
    icon: '🔦',
    description: 'Channels a wave-like beam of the selected element, dealing DoT on contact.',
    tags: ['CHANNELED', 'CONTINUOUS', 'DOT'],
    implemented: true
  },
  {
    id: 'elemental-charge',
    name: 'Elemental Charge',
    category: 'Beams & Channeled',
    icon: '⚡',
    description: 'Hold to charge width and damage; release to fire a massive piercing beam across the screen.',
    tags: ['CHARGE-UP', 'PIERCING', 'HIGH-DAMAGE'],
    implemented: true
  },
  {
    id: 'elemental-drain',
    name: 'Elemental Drain',
    category: 'Beams & Channeled',
    icon: '🧬',
    description: 'Attaches a beam to closest target to cursor (Earth: drains HP; Fire: DoT; Water: slows).',
    tags: ['TETHER', 'CHANNELED', 'ELEMENTAL'],
    implemented: true
  },
  {
    id: 'elemental-cone',
    name: 'Elemental Cone',
    category: 'Beams & Channeled',
    icon: '🌬️',
    description: 'Continuously sprays elemental energy in a short cone in front of caster while rotating.',
    tags: ['CONE', 'CHANNELED', 'CLOSE-RANGE'],
    implemented: true
  },

  // 5. Self Buffs & Stances (4)
  {
    id: 'elemental-shield',
    name: 'Elemental Shield',
    category: 'Self Buffs & Stances',
    icon: '💠',
    description: 'Blocks a portion of incoming damage from the selected element.',
    tags: ['SHIELD', 'MITIGATION', 'ELEMENTAL'],
    implemented: true
  },
  {
    id: 'elemental-infusion',
    name: 'Elemental Infusion',
    category: 'Self Buffs & Stances',
    icon: '🗡️',
    description: 'Enchants the next spell with bonus elemental damage and status effects.',
    tags: ['NEXT-SPELL', 'ENHANCEMENT', 'BUFF'],
    implemented: true
  },
  {
    id: 'elemental-haste',
    name: 'Elemental Haste',
    category: 'Self Buffs & Stances',
    icon: '⏩',
    description: 'Temporary speed bonus (Water: move speed; Fire: cooldown recovery; Earth: cast speed).',
    tags: ['BUFF', 'SPEED', 'ELEMENTAL'],
    implemented: true
  },
  {
    id: 'elemental-reflection',
    name: 'Elemental Reflection',
    category: 'Self Buffs & Stances',
    icon: '🪞',
    description: 'Hold for up to 2 seconds to reflect the selected element back (beams and projectiles).',
    tags: ['HOLD', 'REFLECT', 'DEFENSIVE'],
    implemented: true
  },

  // 6. Target Debuffs & Curses (2)
  {
    id: 'elemental-hex',
    name: 'Elemental Hex',
    category: 'Target Debuffs & Curses',
    icon: '💔',
    description: 'Lowers target elemental resistance, amplifying subsequent hits of that element.',
    tags: ['AMPLIFY', 'DEBUFF', 'COMBO-SETUP'],
    implemented: true
  },
  {
    id: 'elemental-bomb',
    name: 'Elemental Bomb',
    category: 'Target Debuffs & Curses',
    icon: '⏱️',
    description: 'Places a mark storing 30% of damage taken of that element, detonating after 3 seconds.',
    tags: ['DELAYED-BURST', 'COMBO', 'SINGLE-TARGET'],
    implemented: true
  },

  // 7. Mobility & Displacement (3)
  {
    id: 'elemental-blink',
    name: 'Blink',
    category: 'Mobility & Displacement',
    icon: '🌀',
    description: 'Instantly teleports the caster to the cursor location, bypassing walls and projectiles.',
    tags: ['TELEPORT', 'INSTANT', 'WALL-SKIP'],
    implemented: true
  },
  {
    id: 'elemental-swap',
    name: 'Swap',
    category: 'Mobility & Displacement',
    icon: '🔄',
    description: 'Selects a target (including bosses and friends) and after 0.3s swaps position.',
    tags: ['SWAP', 'TACTICAL', '0.3S-DELAY'],
    implemented: true
  },
  {
    id: 'grapple-tether',
    name: 'Grapple Tether',
    category: 'Mobility & Displacement',
    icon: '🪝',
    description: 'Launches a chain; pulls light enemies to caster, or pulls caster toward terrain/bosses.',
    tags: ['HOOK', 'GAP-CLOSER', 'PHYSICS'],
    implemented: true
  },

  // 8. Zones, Traps & Terrain (3)
  {
    id: 'elemental-wall',
    name: 'Elemental Wall',
    category: 'Zones, Traps & Terrain',
    icon: '🧱',
    description: 'Raises a destructible wall (fire, ice, or stone wall) blocking movement and projectiles.',
    tags: ['TERRAIN', 'BLOCKER', 'CONTROL'],
    implemented: true
  },
  {
    id: 'elemental-ground',
    name: 'Elemental Ground',
    category: 'Zones, Traps & Terrain',
    icon: '〰️',
    description: 'Applies a lingering elemental effect on the ground across a target path or area.',
    tags: ['HAZARD', 'ZONE-CONTROL', 'PERSISTENT'],
    implemented: true
  },
  {
    id: 'elemental-rune',
    name: 'Elemental Rune',
    category: 'Zones, Traps & Terrain',
    icon: '💣',
    description: 'Places an invisible rune on the floor that arms after 1s and detonates when stepped on.',
    tags: ['TRAP', 'TRIGGER', 'AMBUSH'],
    implemented: true
  }
];

export const SPELL_MAP = new Map(SPELLS.map((spell) => [spell.id, spell]));

export function getSpellById(id) {
  return SPELL_MAP.get(id) || SPELLS[0];
}
