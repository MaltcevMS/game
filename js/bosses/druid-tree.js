export const DRUID_BASE_SKILLS = [
  {
    id: 'damaging-roots',
    name: 'Damaging Roots',
    element: 'Earth',
    cooldown: '2.0s',
    description: 'Small Earth ground AoE at target position. After 0.7s delay, pulses every 0.5s for 1.5s dealing 1 damage per pulse.'
  },
  {
    id: 'thorn-line',
    name: 'Thorn Line',
    element: 'Earth',
    cooldown: '10.0s',
    description: 'Narrow line telegraph that strikes after 1.0s, dealing 2 damage and stunning hit players for 1.2s before vanishing.'
  },
  {
    id: 'rejuvenation-seed',
    name: 'Rejuvenation Seed (Tree Unlock)',
    element: 'Nature',
    cooldown: '12.0s',
    description: 'Plants a living seed onto the Druid that blooms after 2.0s, healing the boss for 10 HP.'
  }
];

export const DRUID_TREE_NODES = [
  // Top Branch
  { id: 'root_delay', tier: 1, x: 70, y: 55, r: 24, parents: [], title: 'Quickened Roots', desc: 'Decrease Damaging Roots delay by 0.1s (0.7s -> 0.6s).' },
  { id: 'root_count_1', tier: 2, x: 245, y: 55, r: 26, parents: ['root_delay'], title: 'Twin Root Volley', desc: 'Increase Damaging Roots count by +1.' },
  { id: 'ult_prison', tier: 3, isUltimate: true, x: 455, y: 26, r: 22, parents: ['root_count_1'], title: 'ULT: Earthen Arena Prison', desc: 'Pulls players in & creates a stone ring (20 hits to break, 1 smaller weak wall takes 5 hits). After 5s, deals 50 deadly damage inside.' },
  { id: 'ult_shockwave', tier: 3, isUltimate: true, x: 465, y: 86, r: 22, parents: ['root_count_1'], title: 'ULT: Tectonic Repulse', desc: 'Charges for 1.5s, pushes everyone in a large radius with heavy knockback and a 2.0s stun (20s CD).' },

  // Middle Branch
  { id: 'root_cd_1', tier: 1, x: 70, y: 170, r: 25, parents: [], title: 'Overgrowth Tempo I', desc: 'Decrease Damaging Roots cooldown by 0.5s (2.0s -> 1.5s).' },
  { id: 'root_cd_2', tier: 2, x: 245, y: 138, r: 23, parents: ['root_cd_1'], title: 'Overgrowth Tempo II', desc: 'Decrease Damaging Roots cooldown by an additional 1.0s (-> 0.5s).' },
  { id: 'ult_bullet_hell', tier: 3, isUltimate: true, x: 455, y: 138, r: 21, parents: ['root_cd_2'], title: 'ULT: Elemental Overload (<30% HP)', desc: 'Below 30% HP (150 HP), fires 6 elemental projectiles of random elements per second all around.' },
  { id: 'elem_bark', tier: 2, x: 215, y: 205, r: 22, parents: ['root_cd_1'], title: 'Elemental Bark', desc: 'Boss becomes immune to Water and Earth damage, but takes 2x damage from Fire.' },
  { id: 'ai_weakest', tier: 2, x: 345, y: 205, r: 23, parents: ['elem_bark'], title: 'Predator Instinct', desc: 'Boss prioritizes targeting the weakest (lowest-HP) player instead of the closest player.' },
  { id: 'ult_cage', tier: 3, isUltimate: true, x: 495, y: 205, r: 21, parents: ['ai_weakest'], title: 'ULT: Strangling Bramble Cage', desc: 'Locks one player in a cage blocking movement, spells, and rotation for 4s. Allies must hit it 7 times or captive takes 50 deadly damage (20s CD).' },

  // Bottom Branch
  { id: 'aim_root', tier: 1, x: 70, y: 285, r: 25, parents: [], title: 'Predictive Roots', desc: 'Damaging Roots lead moving targets using their velocity and spell delay.' },
  { id: 'aim_line', tier: 2, x: 325, y: 285, r: 30, parents: ['aim_root'], title: 'Predictive Thorn Line', desc: 'Thorn Line predicts where a moving target will be after the 1.0s cast delay.' },
  { id: 'skill_seed', tier: 3, x: 555, y: 245, r: 20, parents: ['aim_line'], title: 'Spell: Rejuvenation Seed', desc: 'Unlocks a 3rd spell: plants a seed onto the Druid to heal 10 HP after 2.0s (12s CD).' },
  { id: 'ai_evade', tier: 3, x: 595, y: 288, r: 20, parents: ['aim_line'], title: 'Nature’s Reflexes', desc: 'Boss avoids spells by moving sideways, backward, or forward.' },
  { id: 'root_count_2', tier: 3, x: 615, y: 330, r: 20, parents: ['aim_line'], title: 'Triple Root Surge', desc: 'Increase Damaging Roots count by an additional +2.' }
];

export const DRUID_NODE_MAP = new Map(DRUID_TREE_NODES.map((n) => [n.id, n]));

export function getNodeAncestors(nodeId, acc = new Set()) {
  const node = DRUID_NODE_MAP.get(nodeId);
  if (!node) return acc;
  for (const parentId of node.parents) {
    if (!acc.has(parentId)) {
      acc.add(parentId);
      getNodeAncestors(parentId, acc);
    }
  }
  return acc;
}

export function getNodeDescendants(nodeId, acc = new Set()) {
  for (const node of DRUID_TREE_NODES) {
    if (node.parents.includes(nodeId) && !acc.has(node.id)) {
      acc.add(node.id);
      getNodeDescendants(node.id, acc);
    }
  }
  return acc;
}

export function computeDruidUpgrades(selectedIds) {
  const set = new Set(selectedIds || []);
  const rootDelay = Math.max(0.15, 0.7 - (set.has('root_delay') ? 0.1 : 0));
  const rootCount = 1 + (set.has('root_count_1') ? 1 : 0) + (set.has('root_count_2') ? 2 : 0);
  const rootCooldown = Math.max(0.3, 2.0 - (set.has('root_cd_1') ? 0.5 : 0) - (set.has('root_cd_2') ? 1.0 : 0));

  return {
    selectedIds: Array.from(set),
    rootDelayMs: Math.round(rootDelay * 1000),
    rootCount,
    rootCooldownMs: Math.round(rootCooldown * 1000),
    predictRoots: set.has('aim_root'),
    predictLine: set.has('aim_line'),
    hasSeedSpell: set.has('skill_seed'),
    elementalBark: set.has('elem_bark'),
    targetWeakest: set.has('ai_weakest'),
    evadeSpells: set.has('ai_evade'),
    hasUltPrison: set.has('ult_prison'),
    hasUltShockwave: set.has('ult_shockwave'),
    hasUltBulletHell: set.has('ult_bullet_hell'),
    hasUltCage: set.has('ult_cage')
  };
}
