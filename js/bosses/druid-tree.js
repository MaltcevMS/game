export const DRUID_BASE_SKILLS = [
  {
    id: 'thorn',
    name: 'Thorn',
    element: 'Earth',
    cooldown: '2.0s',
    description: 'Small Earth ground AoE at target position. After 0.7s delay, pulses every 0.5s for 1.5s dealing 1 damage per pulse.'
  },
  {
    id: 'roots',
    name: 'Roots',
    element: 'Earth',
    cooldown: '10.0s',
    description: 'Narrow line telegraph that strikes after 1.0s, dealing 2 damage and stunning hit players for 1.2s before vanishing.'
  }
];

export const DRUID_TREE_NODES = [
  // Top Branch
  { id: 'root_delay', tier: 1, x: 75, y: 85, r: 27, shortLabel: '-0.1s\nThorn', parents: [], title: 'Quickened Thorn', desc: 'Decrease Thorn delay by 0.1s (0.7s -> 0.6s).' },
  { id: 'root_count_1', tier: 2, x: 245, y: 34, r: 26, shortLabel: '+1\nThorn', parents: ['root_delay'], title: 'Twin Thorn Volley', desc: 'Increase Thorn count by +1.' },
  { id: 'line_count_top', tier: 2, x: 245, y: 92, r: 26, shortLabel: '+1\nRoots', parents: ['root_delay'], title: 'Forked Roots', desc: 'Increase Roots line count by +1.' },
  { id: 'ult_shockwave', tier: 3, isUltimate: true, x: 430, y: 92, r: 27, shortLabel: 'ULT\nPush', parents: ['line_count_top'], title: 'ULT: Tectonic Repulse', desc: 'Charges for 1.5s, pushes everyone in a large radius with heavy knockback and a 2.0s stun (20s CD).' },
  { id: 'root_count_2', tier: 2, x: 245, y: 150, r: 26, shortLabel: '+2\nThorns', parents: ['root_delay'], title: 'Triple Thorn Surge', desc: 'Increase Thorn count by +2.' },

  // Middle Branch (Upper Sub-track: Fire Weakness -> Smart Focus -> +1 Roots)
  { id: 'root_cd_1', tier: 1, x: 75, y: 235, r: 27, shortLabel: '-0.5s\nThorn CD', parents: [], title: 'Overgrowth Tempo I', desc: 'Decrease Thorn cooldown by 0.5s (2.0s -> 1.5s).' },
  { id: 'root_cd_2', tier: 2, x: 220, y: 235, r: 27, shortLabel: '-1s\nThorn CD', parents: ['root_cd_1'], title: 'Overgrowth Tempo II', desc: 'Decrease Thorn cooldown by an additional 1.0s (-> 0.5s).' },
  { id: 'elem_bark', tier: 2, x: 365, y: 200, r: 26, shortLabel: 'Fire\nWeakness', parents: ['root_cd_2'], title: 'Fire Weakness', desc: 'Boss becomes immune to Water and Earth damage, but takes 2x damage from Fire.' },
  { id: 'ai_weakest', tier: 2, x: 490, y: 200, r: 26, shortLabel: 'Smart\nFocus', parents: ['elem_bark'], title: 'Smart Focus', desc: 'Boss prioritizes targeting the weakest (lowest-HP) player instead of the closest player.' },
  { id: 'line_count_mid', tier: 2, x: 615, y: 215, r: 26, shortLabel: '+1\nRoots', parents: ['ai_weakest'], title: 'Twin Roots', desc: 'Increase Roots line count by +1.' },

  // Shared Upper Ultimate (receives +2 Thorns from top and Smart Focus from middle cleanly)
  { id: 'ult_cage', tier: 3, isUltimate: true, x: 765, y: 150, r: 27, shortLabel: 'ULT\nCage', parents: ['root_count_2', 'ai_weakest'], title: 'ULT: Strangling Bramble Cage', desc: 'Locks one player in a cage blocking movement, spells, and rotation for 4s. Allies must hit it 7 times or captive takes 50 deadly damage (20s CD).' },

  // Middle Branch (Lower Sub-track: -1s Roots CD -> -2s Roots CD -> ULT <30%)
  { id: 'line_cd_mid_1', tier: 2, x: 365, y: 275, r: 26, shortLabel: '-1s\nRoots CD', parents: ['root_cd_2'], title: 'Creeping Roots I', desc: 'Decrease Roots cooldown by 1.0s (10.0s -> 9.0s).' },
  { id: 'line_cd_mid_2', tier: 2, x: 505, y: 275, r: 26, shortLabel: '-2s\nRoots CD', parents: ['line_cd_mid_1'], title: 'Creeping Roots II', desc: 'Decrease Roots cooldown by an additional 2.0s (-> 7.0s).' },
  { id: 'ult_bullet_hell', tier: 3, isUltimate: true, x: 645, y: 315, r: 28, shortLabel: 'ULT\n<30%', parents: ['line_cd_mid_2', 'root_cd_bot'], title: 'ULT: Elemental Overload (<30% HP)', desc: 'Below 30% HP (150 HP), fires 6 elemental projectiles of random elements per second all around.' },

  // Bottom Branch
  { id: 'aim_root', tier: 1, x: 75, y: 385, r: 27, shortLabel: 'Lead\nThorn', parents: [], title: 'Predictive Thorn', desc: 'Thorn leads moving targets using their velocity and spell delay.' },
  { id: 'aim_line', tier: 2, x: 215, y: 385, r: 27, shortLabel: 'Lead\nRoots', parents: ['aim_root'], title: 'Predictive Roots', desc: 'Roots predicts where a moving target will be after the 1.0s cast delay.' },
  { id: 'skill_seed', tier: 2, x: 355, y: 385, r: 27, shortLabel: 'Heal\nSeed', parents: ['aim_line'], title: 'Spell: Heal Seed', desc: 'Unlocks a 3rd spell: plants a seed onto the Druid to heal 10 HP after 2.0s (12s CD).' },
  { id: 'root_cd_bot', tier: 2, x: 495, y: 350, r: 26, shortLabel: '-0.5s\nThorn CD', parents: ['skill_seed'], title: 'Overgrowth Tempo (Bottom)', desc: 'Decrease Thorn cooldown by 0.5s.' },
  { id: 'line_cd_bot', tier: 2, x: 495, y: 425, r: 26, shortLabel: '-1s\nRoots CD', parents: ['skill_seed'], title: 'Creeping Roots (Bottom)', desc: 'Decrease Roots cooldown by 1.0s.' },
  { id: 'ai_evade', tier: 3, x: 645, y: 425, r: 26, shortLabel: 'Dodge', parents: ['line_cd_bot'], title: 'Nature’s Reflexes', desc: 'Boss avoids spells by moving sideways, backward, or forward.' },

  // Shared Lower-Right Ultimate (receives +1 Roots from middle and Dodge from bottom cleanly)
  { id: 'ult_prison', tier: 3, isUltimate: true, x: 775, y: 315, r: 28, shortLabel: 'ULT\nPrison', parents: ['line_count_mid', 'ai_evade'], title: 'ULT: Earthen Arena Prison', desc: 'Pulls players in & creates a stone ring (20 hits to break, 1 smaller weak wall takes 5 hits). After 5s, deals 50 deadly damage inside.' }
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
  const rootCooldown = Math.max(
    0.3,
    2.0 - (set.has('root_cd_1') ? 0.5 : 0) - (set.has('root_cd_2') ? 1.0 : 0) - (set.has('root_cd_bot') ? 0.5 : 0)
  );
  const lineCount = 1 + (set.has('line_count_top') ? 1 : 0) + (set.has('line_count_mid') ? 1 : 0);
  const lineCooldown = Math.max(
    3.0,
    10.0 - (set.has('line_cd_mid_1') ? 1.0 : 0) - (set.has('line_cd_mid_2') ? 2.0 : 0) - (set.has('line_cd_bot') ? 1.0 : 0)
  );

  return {
    selectedIds: Array.from(set),
    rootDelayMs: Math.round(rootDelay * 1000),
    rootCount,
    rootCooldownMs: Math.round(rootCooldown * 1000),
    lineCount,
    lineCooldownMs: Math.round(lineCooldown * 1000),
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
