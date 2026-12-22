export const SPELL_CATEGORIES = [
  'Projectiles',
  'Targeted AoE',
  'Beams & Channeled'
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
    description: 'Hold to charge size and speed; release to fire an elemental volley.'
  },
  {
    id: 'elemental-aoe',
    name: 'Elemental AOE',
    category: 'Targeted AoE',
    icon: '🌠',
    description: 'Detonate an elemental blast at the target cursor location.'
  },
  {
    id: 'elemental-beam',
    name: 'Elemental Beam',
    category: 'Beams & Channeled',
    icon: '🔦',
    description: 'Channel a continuous elemental ray that merges when crossing allied beams.'
  }
];

export const SPELL_MAP = new Map(SPELLS.map((spell) => [spell.id, spell]));

export function getSpellById(id) {
  return SPELL_MAP.get(id) || SPELLS[0];
}
