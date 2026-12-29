const STORAGE_KEY = 'ea_unlocked_kit_v1';

export const CATEGORY_DROP_RATES = {
  Spell: 50,
  Trajectory: 20,
  Element: 30
};

export const EXTRA_ELEMENTS = {
  wind: { id: 'wind', name: 'Wind', color: '#a7f3d0', desc: 'High-velocity gale magic that slices through air and amplifies knockback.' },
  light: { id: 'light', name: 'Light', color: '#fef08a', desc: 'Radiant solar energy that pierces darkness and sears targets.' },
  darkness: { id: 'darkness', name: 'Darkness', color: '#a855f7', desc: 'Void-touched shadow magic that drains and destabilizes foes.' },
  nature: { id: 'nature', name: 'Nature', color: '#22c55e', desc: 'Living briar and spore energy that entangles and regenerates.' },
  plasma: { id: 'plasma', name: 'Plasma', color: '#f472b6', desc: 'Superheated ionized lightning that melts defenses on impact.' },
  ether: { id: 'ether', name: 'Ether', color: '#38bdf8', desc: 'Arcane astral force that bends space and resonates across spells.' }
};

export const SCROLL_CATALOG = Array.of(
  // Spells (50% category weight; individual weights sum to 100)
  { id: 'spell:elemental-aoe', category: 'Spell', weight: 20, key: 'elemental-aoe', title: 'Scroll of Elemental AOE', icon: '⭕', desc: 'Creates a persistent 3-second elemental zone at your cursor that burns, slows, or roots enemies.' },
  { id: 'spell:elemental-beam', category: 'Spell', weight: 18, key: 'elemental-beam', title: 'Scroll of Elemental Beam', icon: '⚡', desc: 'Channels a continuous elemental ray that bounces off matching shields and splits on projectiles.' },
  { id: 'spell:elemental-shield', category: 'Spell', weight: 16, key: 'elemental-shield', title: 'Scroll of Elemental Shield', icon: '🛡️', desc: 'Projects a directional or circular barrier that blocks attacks and reflects matching friendly spells.' },
  { id: 'spell:elemental-wall', category: 'Spell', weight: 14, key: 'elemental-wall', title: 'Scroll of Elemental Wall', icon: '🧱', desc: 'Raises elemental pillars in line or ring formations to block movement or ignite/chill foes.' },
  { id: 'spell:elemental-buff', category: 'Spell', weight: 12, key: 'elemental-buff', title: 'Scroll of Elemental Buff', icon: '✨', desc: 'Envelops your mage in a 4-second empowerment aura.' },
  { id: 'spell:elemental-blink', category: 'Spell', weight: 10, key: 'elemental-blink', title: 'Scroll of Elemental Blink', icon: '💫', desc: 'Instantly teleports to your cursor, triggering elemental bursts at both departure and arrival.' },
  { id: 'spell:elemental-charge', category: 'Spell', weight: 10, key: 'elemental-charge', title: 'Scroll of Elemental Charge', icon: '🌀', desc: 'Hold to absorb incoming projectiles and terrain, then release staggered radial waves.' },

  // Projectile Trajectories (20% category weight; individual weights sum to 100)
  { id: 'traj:-0.5', category: 'Trajectory', weight: 22, key: '-0.5', title: 'Trajectory: Gentle Left Arc (-0.5)', icon: '↖️', desc: 'Curves elemental projectiles in a subtle flanking arc to the left.' },
  { id: 'traj:0.5', category: 'Trajectory', weight: 22, key: '0.5', title: 'Trajectory: Gentle Right Arc (0.5)', icon: '↗️', desc: 'Curves elemental projectiles in a subtle flanking arc to the right.' },
  { id: 'traj:-1', category: 'Trajectory', weight: 16, key: '-1', title: 'Trajectory: Wide Left Arc (-1)', icon: '↪️', desc: 'Curves elemental projectiles in a wide sweeping arc to the left.' },
  { id: 'traj:1', category: 'Trajectory', weight: 16, key: '1', title: 'Trajectory: Wide Right Arc (1)', icon: '↩️', desc: 'Curves elemental projectiles in a wide sweeping arc to the right.' },
  { id: 'traj:zigzag', category: 'Trajectory', weight: 12, key: 'zigzag', title: 'Trajectory: Zigzag Bolt', icon: '⚡', desc: 'Propels projectiles in sharp angular zigzags to bypass narrow cover.' },
  { id: 'traj:wave', category: 'Trajectory', weight: 12, key: 'wave', title: 'Trajectory: Sine Wave', icon: '〰️', desc: 'Weaves projectiles in a smooth sinusoidal wave toward the target.' },

  // Elements (30% category weight; individual weights sum to 100)
  { id: 'elem:wind', category: 'Element', weight: 24, key: 'wind', title: 'Tome of Wind Element', icon: '🌪️', desc: EXTRA_ELEMENTS.wind.desc },
  { id: 'elem:nature', category: 'Element', weight: 22, key: 'nature', title: 'Tome of Nature Element', icon: '🌿', desc: EXTRA_ELEMENTS.nature.desc },
  { id: 'elem:light', category: 'Element', weight: 18, key: 'light', title: 'Tome of Light Element', icon: '☀️', desc: EXTRA_ELEMENTS.light.desc },
  { id: 'elem:darkness', category: 'Element', weight: 16, key: 'darkness', title: 'Tome of Darkness Element', icon: '🌑', desc: EXTRA_ELEMENTS.darkness.desc },
  { id: 'elem:plasma', category: 'Element', weight: 10, key: 'plasma', title: 'Tome of Plasma Element', icon: '🔮', desc: EXTRA_ELEMENTS.plasma.desc },
  { id: 'elem:ether', category: 'Element', weight: 10, key: 'ether', title: 'Tome of Ether Element', icon: '🌌', desc: EXTRA_ELEMENTS.ether.desc }
);

export function getOverallDropPercent(item) {
  if (!item) return 0;
  const catPct = CATEGORY_DROP_RATES[item.category] || 0;
  const catTotal = SCROLL_CATALOG
    .filter((s) => s.category === item.category)
    .reduce((acc, s) => acc + (s.weight || 0), 0) || 100;
  return Number(((catPct * (item.weight || 0)) / catTotal).toFixed(1));
}
const DEFAULT_SPELLS = Array.of('elemental-projectile');
const DEFAULT_TRAJECTORIES = Array.of('0');
const DEFAULT_ELEMENTS = Array.of('fire', 'water', 'earth');

function loadUnlocks() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        spells: new Set(Array.isArray(raw.spells) ? raw.spells : DEFAULT_SPELLS),
        trajectories: new Set(Array.isArray(raw.trajectories) ? raw.trajectories : DEFAULT_TRAJECTORIES),
        elements: new Set(Array.isArray(raw.elements) ? raw.elements : DEFAULT_ELEMENTS)
      };
    }
  } catch { /* ignore */ }
  return {
    spells: new Set(DEFAULT_SPELLS),
    trajectories: new Set(DEFAULT_TRAJECTORIES),
    elements: new Set(DEFAULT_ELEMENTS)
  };
}

export const playerUnlocks = loadUnlocks();

function saveUnlocks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    spells: Array.from(playerUnlocks.spells),
    trajectories: Array.from(playerUnlocks.trajectories),
    elements: Array.from(playerUnlocks.elements)
  }));
}

export function isScrollLearned(item) {
  if (!item) return false;
  if (item.category === 'Spell') return playerUnlocks.spells.has(item.key);
  if (item.category === 'Trajectory') return playerUnlocks.trajectories.has(item.key);
  if (item.category === 'Element') return playerUnlocks.elements.has(item.key);
  return false;
}

export function learnScrollItem(item) {
  if (!item) return false;
  if (item.category === 'Spell') playerUnlocks.spells.add(item.key);
  else if (item.category === 'Trajectory') playerUnlocks.trajectories.add(item.key);
  else if (item.category === 'Element') playerUnlocks.elements.add(item.key);
  saveUnlocks();
  return true;
}

export function rollWeightedScrollDrops(count) {
  const picked = Array.of();
  const usedIds = new Set();

  for (let i = 0; i < count; i++) {
    // 1. Roll category by 50% Spell / 20% Trajectory / 30% Element
    const catRoll = Math.random() * 100;
    const category = catRoll < CATEGORY_DROP_RATES.Spell
      ? 'Spell'
      : catRoll < CATEGORY_DROP_RATES.Spell + CATEGORY_DROP_RATES.Trajectory
        ? 'Trajectory'
        : 'Element';

    // 2. Prefer unlearned items in that category; fall back to full category if all learned
    const allInCat = SCROLL_CATALOG.filter((s) => s.category === category && !usedIds.has(s.id));
    const unlearnedInCat = allInCat.filter((s) => !isScrollLearned(s));
    const pool = unlearnedInCat.length > 0 ? unlearnedInCat : (allInCat.length > 0 ? allInCat : SCROLL_CATALOG.filter((s) => !usedIds.has(s.id)));

    const totalWeight = pool.reduce((sum, s) => sum + (s.weight || 1), 0);
    let r = Math.random() * totalWeight;
    let chosen = pool[pool.length - 1];
    for (const candidate of pool) {
      r -= candidate.weight || 1;
      if (r <= 0) {
        chosen = candidate;
        break;
      }
    }
    if (chosen) {
      usedIds.add(chosen.id);
      picked.push(chosen);
    }
  }
  return picked;
}

export function isSpellUnlocked(spellId) {
  return playerUnlocks.spells.has(spellId);
}

export function isTrajectoryUnlocked(curveKey) {
  return playerUnlocks.trajectories.has(String(curveKey));
}

export function isElementUnlocked(el) {
  return playerUnlocks.elements.has(el);
}

export function resetAllUnlocks() {
  playerUnlocks.spells = new Set(DEFAULT_SPELLS);
  playerUnlocks.trajectories = new Set(DEFAULT_TRAJECTORIES);
  playerUnlocks.elements = new Set(DEFAULT_ELEMENTS);
  saveUnlocks();
}
