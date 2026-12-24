export const SPELL_CATEGORIES = [
  { id: 'Projectiles', label: 'PROJECTILES', icon: '🔮' },
  { id: 'Targeted AoE', label: 'TARGETED AOE', icon: '💥' },
  { id: 'Beams & Channeled', label: 'BEAMS & CHANNELED', icon: '⚡' },
  { id: 'Self Buffs & Stances', label: 'SELF BUFFS & STANCES', icon: '🛡️' },
  { id: 'Mobility & Displacement', label: 'MOBILITY & DISPLACEMENT', icon: '💨' },
  { id: 'Zones, Traps & Terrain', label: 'ZONES, TRAPS & TERRAIN', icon: '🧱' }
];

export const DEFAULT_BINDINGS = {
  lmb: 'elemental-projectile',
  mmb: 'elemental-aoe',
  rmb: 'elemental-beam'
};

const ELEMENTAL_PROJECTILE_ICON_SVG = `<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true" style="display:block">
  <defs>
    <linearGradient id="epTailGrad" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ef4444" stop-opacity="0" />
      <stop offset="100%" stop-color="#ef4444" stop-opacity="0.95" />
    </linearGradient>
  </defs>
  <polygon points="4,32 19,12 24,17" fill="url(#epTailGrad)" />
  <circle cx="24" cy="12" r="7.5" fill="#ef4444" stroke="#f8fafc" stroke-width="2.4" />
</svg>`;

const ELEMENTAL_AOE_ICON_SVG = `<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true" style="display:block">
  <circle cx="18" cy="18" r="14" fill="rgba(239, 68, 68, 0.25)" stroke="#ef4444" stroke-width="2.2" />
  <circle cx="18" cy="18" r="7.5" fill="none" stroke="rgba(248, 250, 252, 0.45)" stroke-width="1.3" />
</svg>`;

const ELEMENTAL_BEAM_ICON_SVG = `<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true" style="display:block">
  <path d="M 6 30 C 10 14, 26 22, 30 6" fill="none" stroke="rgba(239, 68, 68, 0.35)" stroke-width="8" stroke-linecap="round" />
  <path d="M 6 30 C 10 14, 26 22, 30 6" fill="none" stroke="#ef4444" stroke-width="3.6" stroke-linecap="round" />
</svg>`;

const ELEMENTAL_WALL_ICON_SVG = `<svg viewBox="0 0 36 36" width="24" height="24" aria-hidden="true" style="display:block">
  <circle cx="9" cy="18" r="4.6" fill="#ef4444" />
  <circle cx="18" cy="18" r="4.6" fill="#ef4444" />
  <circle cx="27" cy="18" r="4.6" fill="#ef4444" />
</svg>`;

export const SPELLS = [
  {
    id: 'elemental-projectile',
    name: 'Elemental Projectile',
    category: 'Projectiles',
    icon: '🔴',
    iconHtml: ELEMENTAL_PROJECTILE_ICON_SVG,
    description: 'Aim trajectory with mouse wheel (-half, -full, straight, +half, +full, zig-zag, wave). Hold Shift to fire a 3-shot burst.',
    tags: ['CURVE', 'ZIG-ZAG', 'WAVE', 'SHIFT-BURST'],
    implemented: true
  },
  {
    id: 'elemental-aoe',
    name: 'Elemental AOE',
    category: 'Targeted AoE',
    icon: '⭕',
    iconHtml: ELEMENTAL_AOE_ICON_SVG,
    description: 'Fire: DoT flame area (3s). Water: slowing pool (3s). Earth: roots enemies on entry (1s), lasts 3s.',
    tags: ['AREA', 'PERSISTENT', 'ELEMENTAL'],
    implemented: true
  },
  {
    id: 'elemental-beam',
    name: 'Elemental Beam',
    category: 'Beams & Channeled',
    icon: '〰️',
    iconHtml: ELEMENTAL_BEAM_ICON_SVG,
    description: 'Channels a beam (mouse wheel switches wave/straight; hold Shift for 3-beam spread).',
    tags: ['CHANNELED', 'WAVE/STRAIGHT', 'SHIFT-3X'],
    implemented: true
  },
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
    id: 'elemental-buff',
    name: 'Elemental Buff',
    category: 'Self Buffs & Stances',
    icon: '✨',
    description: 'Empowers caster for 4s (Fire: faster cooldowns; Water: +35% move speed; Earth: +1 armor/resist).',
    tags: ['SELF-BUFF', '4S', 'ELEMENTAL'],
    implemented: true
  },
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
    id: 'elemental-wall',
    name: 'Elemental Wall',
    category: 'Zones, Traps & Terrain',
    icon: '🧱',
    iconHtml: ELEMENTAL_WALL_ICON_SVG,
    description: 'Hold to aim wall formation; scroll mouse wheel for 3, 4, 5, 6 pillars or a full ring. Fire ignites, Ice slows & melts to Fire, Stone blocks.',
    tags: ['HOLD-AIM', '3-6 / RING', 'ELEMENTAL'],
    implemented: true
  }
];

export const SPELL_MAP = new Map(SPELLS.map((spell) => [spell.id, spell]));

export function getSpellById(id) {
  return SPELL_MAP.get(id) || SPELLS[0];
}
