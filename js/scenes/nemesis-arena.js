import { PLAYER_HIT_RADIUS, PLAYER_SIZE, ELEMENT_COLORS } from '../config.js';
import { state } from '../state.js';
import { resolveSceneObstacleCollisions } from './scene-manager.js';
import { applyElementStatus } from '../spells/status-effects.js';
import { destroyIceWallAt } from '../spells/zones-and-terrain.js';

const ARENA_W = 960;
const ARENA_H = 540;

const BOONS = [
  {
    id: 'unstable_mana',
    title: 'Unstable Mana',
    pro: '+50% faster elemental power regeneration',
    con: '25% chance to ignite a fire trap beneath you when casting any spell'
  },
  {
    id: 'glass_cannon',
    title: 'Glass Cannon',
    pro: '2x spell damage (+100%) and +50% knockback force',
    con: 'Enemy hits, knockbacks, and pulls affect you 2x stronger'
  },
  {
    id: 'heavy_cloak',
    title: 'Heavy Cloak',
    pro: 'Immune to slows, knockbacks, and magnetic pulls',
    con: 'Movement speed reduced by 20%'
  },
  {
    id: 'blood_pact',
    title: 'Blood Pact',
    pro: 'Every spell hit restores +6 HP',
    con: 'Maximum HP reduced by 25% (75 Max HP)'
  },
  {
    id: 'elemental_core',
    title: 'Elemental Resonance',
    pro: '+50% burn, chill/slow, and Earth root durations on enemies',
    con: 'Arena fire and spike traps deal +50% damage to you'
  }
];

const CLASS_MUTS = [
  {
    id: 'tank_magnet',
    role: 'tank',
    label: '+Magnet',
    title: 'Bastion: Magnetic Grasp',
    pro: 'Dash pulls the target toward Bastion and reduces knockback taken by 60%.',
    con: 'Vulnerable to Water: takes 2x damage while chilled/slowed.'
  },
  {
    id: 'art_fan',
    role: 'artillery',
    label: '+Fan Volley',
    title: 'Sniper: Fan Volley',
    pro: 'Fires a 3-projectile spread that cuts off escape lanes around pillars.',
    con: 'Longer reload; taking any hit resets attack cooldown.'
  },
  {
    id: 'ass_mine',
    role: 'assassin',
    label: '+Trap Dash',
    title: 'Flanker: Shadow Mine',
    pro: 'Plants an active spike rune directly beneath the target after blinking.',
    con: 'Critical Fire weakness: takes 2x damage from Fire spells and burns.'
  },
  {
    id: 'tac_chain',
    role: 'tactician',
    label: '+Resonance',
    title: 'Tactician: Rune Resonance',
    pro: 'Spawning a spike rune immediately activates all nearby floor traps.',
    con: 'Loses trap immunity and takes full damage from spike traps.'
  }
];

const TEAM_MUTS = [
  {
    id: 'phalanx',
    title: 'Squad Tactic: Phalanx Cover',
    pro: 'Sniper positions directly behind Bastion for frontline protection.',
    con: 'If Bastion falls, Sniper panics and suffers severe aim scatter.'
  },
  {
    id: 'trap_dash',
    title: 'Squad Tactic: Ambush Snare',
    pro: 'When Tactician places a rune on a player, Flanker teleports onto that snare.',
    con: 'Soul-linked: elemental damage dealt to Tactician or Flanker hits both.'
  },
  {
    id: 'hive_focus',
    title: 'Squad Tactic: Hive Focus',
    pro: 'Any enemy hit forces the entire squad to focus that player for 3s.',
    con: 'Squad clumps together and takes +1 bonus damage from all hits.'
  }
];

const PILLARS = [
  { x: 275, y: 155, w: 58, h: 58, radius: 31 },
  { x: 275, y: 385, w: 58, h: 58, radius: 31 },
  { x: 685, y: 155, w: 58, h: 58, radius: 31 },
  { x: 685, y: 385, w: 58, h: 58, radius: 31 }
];

const CHASMS = [
  { x: 480, y: 112, w: 80, h: 122 },
  { x: 480, y: 428, w: 80, h: 122 }
];

const BASE_TRAPS = [
  { x: 175, y: 270, w: 62, h: 62, type: 'fire', timer: 0.4, active: false },
  { x: 365, y: 270, w: 62, h: 62, type: 'spikes', timer: 1.8, active: false },
  { x: 595, y: 270, w: 62, h: 62, type: 'spikes', timer: 3.1, active: false },
  { x: 785, y: 270, w: 62, h: 62, type: 'fire', timer: 1.1, active: false }
];

const nemesis = {
  round: 1,
  awaitingBoon: false,
  popupRendered: false,
  pendingClassMut: null,
  pendingTeamMut: null,
  classReason: '',
  teamReason: '',
  boonChoices: [],
  boons: [],
  classMuts: [],
  teamMuts: [],
  traps: [],
  projectiles: [],
  callouts: [],
  links: [],
  particles: [],
  fallingEntities: [],
  seenArcIds: new Set(),
  stats: { fireDmg: 0, waterDmg: 0, earthDmg: 0, closeHits: 0, farHits: 0, firstKillRole: null },
  lastUpdateAt: 0,
  nextId: 1
};

let modalEl = null;
function hasBoon(id) { return nemesis.boons.some((b) => b.id === id); }
function hasClassMut(id) { return nemesis.classMuts.some((m) => m.id === id); }
function hasTeamMut(id) { return nemesis.teamMuts.some((m) => m.id === id); }

function getPlayerMaxHp() {
  return hasBoon('blood_pact') ? 75 : 100;
}

function addCallout(x, y, text, color = '#93c5fd') {
  nemesis.callouts.push({ x, y, text, color, life: 1.45 });
}

function addLink(x1, y1, x2, y2, color = '#a855f7') {
  nemesis.links.push({ x1, y1, x2, y2, color, life: 0.7 });
}

function emitSparks(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 45 + Math.random() * 115;
    nemesis.particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, life: 0.42, color });
  }
}

function rectCircleHit(rx, ry, rw, rh, cx, cy, cr) {
  const hw = rw / 2;
  const hh = rh / 2;
  const dx = Math.abs(cx - rx);
  const dy = Math.abs(cy - ry);
  if (dx > hw + cr || dy > hh + cr) return false;
  if (dx <= hw || dy <= hh) return true;
  return (dx - hw) ** 2 + (dy - hh) ** 2 <= cr * cr;
}

function getChasmContainingCenter(x, y, pad = 0) {
  for (const c of CHASMS) {
    if (Math.abs(x - c.x) <= c.w / 2 + pad && Math.abs(y - c.y) <= c.h / 2 + pad) {
      return c;
    }
  }
  return null;
}

function resolveRectCollisions(ent, radius, avoidChasms = false) {
  ent.x = Math.max(radius + 8, Math.min(ARENA_W - radius - 8, ent.x));
  ent.y = Math.max(radius + 8, Math.min(ARENA_H - radius - 8, ent.y));
  for (const p of PILLARS) {
    if (rectCircleHit(p.x, p.y, p.w, p.h, ent.x, ent.y, radius)) {
      const dx = ent.x - p.x;
      const dy = ent.y - p.y;
      const ox = (p.w / 2 + radius) - Math.abs(dx);
      const oy = (p.h / 2 + radius) - Math.abs(dy);
      if (ox < oy) ent.x += dx >= 0 ? ox : -ox;
      else ent.y += dy >= 0 ? oy : -oy;
    }
  }
  if (avoidChasms) {
    for (const c of CHASMS) {
      if (rectCircleHit(c.x, c.y, c.w + 10, c.h + 10, ent.x, ent.y, radius)) {
        const dx = ent.x - c.x;
        const dy = ent.y - c.y;
        const ox = ((c.w + 10) / 2 + radius) - Math.abs(dx);
        const oy = ((c.h + 10) / 2 + radius) - Math.abs(dy);
        if (ox < oy) ent.x += dx >= 0 ? ox : -ox;
        else ent.y += dy >= 0 ? oy : -oy;
      }
    }
  }
}

function spawnEnemyFireball(x, y, angle, speed, dmg, life) {
  nemesis.projectiles.push({
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    r: 6.5,
    dmg,
    life,
    element: 'fire',
    trail: [{ x, y }]
  });
}

function makeEnemy(role, baseName, x, y, hp, radius, speed, color) {
  const scale = 1 + (nemesis.round - 1) * 0.14;
  const mut = nemesis.classMuts.find((m) => m.role === role);
  const scaledHp = Math.round(hp * scale);
  return {
    id: `nemesis-${role}-${nemesis.nextId++}`,
    role,
    baseName,
    label: mut ? `${baseName} · ${mut.label}` : baseName,
    x,
    y,
    radius,
    color,
    hp: scaledHp,
    maxHp: scaledHp,
    speed,
    cd1: 1.4,
    cd2: 2.8,
    hitUntil: 0,
    focusTargetId: null,
    focusTimer: 0,
    statuses: {}
  };
}

function setupRound(scene) {
  nemesis.awaitingBoon = false;
  nemesis.popupRendered = false;
  nemesis.projectiles = [];
  nemesis.callouts = [];
  nemesis.links = [];
  nemesis.particles = [];
  nemesis.fallingEntities = [];
  nemesis.seenArcIds.clear();
  nemesis.stats = { fireDmg: 0, waterDmg: 0, earthDmg: 0, closeHits: 0, farHits: 0, firstKillRole: null };

  nemesis.traps = BASE_TRAPS.map((t) => ({ ...t }));
  scene.obstacles = PILLARS.map((p) => ({ x: p.x, y: p.y, radius: p.radius, kind: 'pillar' }));

  const maxHp = getPlayerMaxHp();
  let idx = 0;
  for (const p of state.players.values()) {
    const spawn = scene.getSpawnPoint(idx++);
    p.x = spawn.x;
    p.y = spawn.y;
    p.hp = maxHp;
    p.maxHp = maxHp;
    p.deadUntil = 0;
    p.petrifiedUntil = 0;
    p.knockbackVx = 0;
    p.knockbackVy = 0;
  }

  scene.targets = [
    makeEnemy('tank', 'Bastion', 785, 175, 22, 19, 105, '#dc2626'),
    makeEnemy('artillery', 'Sniper', 865, 115, 14, 15, 95, '#e11d48'),
    makeEnemy('assassin', 'Flanker', 805, 365, 14, 14, 155, '#db2777'),
    makeEnemy('tactician', 'Tactician', 835, 435, 15, 15, 110, '#ea580c')
  ];

  hideVictoryPopup();
}

function ensureVictoryModal() {
  if (modalEl) return modalEl;
  modalEl = document.createElement('div');
  modalEl.id = 'nemesisVictoryModal';
  modalEl.style.cssText = 'position:fixed;inset:0;z-index:60;display:none;place-items:center;padding:18px;background:rgba(8,10,15,0.84);backdrop-filter:blur(4px);';
  modalEl.hidden = true;
  document.body.appendChild(modalEl);
  return modalEl;
}

function hideVictoryPopup() {
  nemesis.popupRendered = false;
  if (modalEl) { modalEl.hidden = true; modalEl.style.display = 'none'; }
}

let codexEl = null;
let codexOpen = false;
let codexTab = 'boons';

function renderCodexBody(container) {
  if (codexTab === 'boons') {
    container.innerHTML = BOONS.map((b) => {
      const owned = hasBoon(b.id);
      return `<div style="background:#131724;border:1px solid ${owned ? '#fbbf24' : '#262f47'};border-radius:8px;padding:10px 12px;margin-bottom:8px;font-size:12.5px;">
        <strong style="color:#38bdf8;display:block;margin-bottom:4px;">${b.title} ${owned ? '<span style="color:#fbbf24;font-size:11px;">(ACTIVE)</span>' : ''}</strong>
        <div style="color:#4ade80;">+ Boon: ${b.pro}</div>
        <div style="color:#f87171;">− Trade-off: ${b.con}</div>
      </div>`;
    }).join('');
  } else if (codexTab === 'class') {
    container.innerHTML = CLASS_MUTS.map((m) => {
      const owned = hasClassMut(m.id);
      return `<div style="background:#131724;border:1px solid ${owned ? '#f43f5e' : '#262f47'};border-radius:8px;padding:10px 12px;margin-bottom:8px;font-size:12.5px;">
        <strong style="color:#38bdf8;display:block;margin-bottom:4px;">${m.title} ${owned ? '<span style="color:#f43f5e;font-size:11px;">(ACTIVE)</span>' : ''}</strong>
        <div style="color:#c084fc;margin-bottom:2px;">+ Strength: ${m.pro}</div>
        <div style="color:#4ade80;">− Weakness: ${m.con}</div>
      </div>`;
    }).join('');
  } else {
    container.innerHTML = TEAM_MUTS.map((m) => {
      const owned = hasTeamMut(m.id);
      return `<div style="background:#131724;border:1px solid ${owned ? '#a855f7' : '#262f47'};border-radius:8px;padding:10px 12px;margin-bottom:8px;font-size:12.5px;">
        <strong style="color:#38bdf8;display:block;margin-bottom:4px;">${m.title} ${owned ? '<span style="color:#c084fc;font-size:11px;">(ACTIVE)</span>' : ''}</strong>
        <div style="color:#c084fc;margin-bottom:2px;">+ Squad Synergy: ${m.pro}</div>
        <div style="color:#4ade80;">− Weakness: ${m.con}</div>
      </div>`;
    }).join('');
  }
}

export function setNemesisCodexOpen(open) {
  codexOpen = Boolean(open);
  if (!codexEl) {
    codexEl = document.createElement('div');
    codexEl.id = 'nemesisCodexModal';
    codexEl.style.cssText = 'position:fixed;inset:0;z-index:65;display:none;place-items:center;padding:18px;background:rgba(8,10,15,0.84);backdrop-filter:blur(4px);';
    document.body.appendChild(codexEl);
  }
  if (!codexOpen || state.activeSceneId !== 'nemesis-arena') {
    codexEl.style.display = 'none';
    return;
  }
  const tabBtn = (id, label) => `<button type="button" data-codex-tab="${id}" style="padding:6px 12px;border-radius:7px;font-size:12px;font-weight:700;cursor:pointer;border:1px solid #334155;background:${codexTab === id ? '#fbbf24' : '#1e293b'};color:${codexTab === id ? '#0f172a' : '#e2e8f0'};">${label}</button>`;
  codexEl.innerHTML = `
    <div style="background:#181d2c;border:1px solid #334155;border-radius:12px;padding:20px;width:min(760px,100%);max-height:82vh;overflow-y:auto;box-shadow:0 16px 48px rgba(0,0,0,0.75);">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #283149;padding-bottom:10px;margin-bottom:12px;">
        <h2 style="font-size:18px;color:#f8fafc;">Nemesis Arena Glossary & Mutations</h2>
        <button type="button" id="nemesisCodexClose" style="padding:5px 11px;font-size:12px;">✕ Close</button>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:12px;">
        ${tabBtn('boons', 'Chaos Boons')}
        ${tabBtn('class', 'Class Mutations')}
        ${tabBtn('team', 'Squad Tactics')}
      </div>
      <div id="nemesisCodexBody"></div>
    </div>
  `;
  renderCodexBody(codexEl.querySelector('#nemesisCodexBody'));
  codexEl.style.display = 'grid';
  codexEl.querySelector('#nemesisCodexClose').onclick = () => setNemesisCodexOpen(false);
  for (const btn of codexEl.querySelectorAll('[data-codex-tab]')) {
    btn.onclick = () => { codexTab = btn.dataset.codexTab; setNemesisCodexOpen(true); };
  }
}

window.addEventListener('keydown', (e) => {
  if (state.activeSceneId === 'nemesis-arena' && !state.menuOpen && e.code === 'KeyC') {
    setNemesisCodexOpen(!codexOpen);
  }
});

window.addEventListener('pointerdown', (e) => {
  if (state.activeSceneId !== 'nemesis-arena' || codexOpen || nemesis.awaitingBoon) return;
  const canvas = document.querySelector('canvas');
  if (!canvas) return;
  const r = canvas.getBoundingClientRect();
  const cx = ((e.clientX - r.left) * canvas.width) / r.width;
  const cy = ((e.clientY - r.top) * canvas.height) / r.height;
  if (cx >= 18 && cx <= 130 && cy >= 38 && cy <= 64) {
    e.stopImmediatePropagation();
    setNemesisCodexOpen(true);
  }
}, true);

window.addEventListener('pointerdown', (e) => {
  if (state.activeSceneId !== 'nemesis-arena' || codexOpen || nemesis.awaitingBoon) return;
  const canvas = document.getElementById('arena');
  if (!canvas) return;
  const r = canvas.getBoundingClientRect();
  const cx = ((e.clientX - r.left) * canvas.width) / r.width;
  const cy = ((e.clientY - r.top) * canvas.height) / r.height;
  if (cx >= ARENA_W - 126 && cx <= ARENA_W - 14 && cy >= 10 && cy <= 36) {
    e.stopImmediatePropagation();
    setNemesisCodexOpen(true);
  }
}, true);

function pickReactiveClassMutation() {
  const free = CLASS_MUTS.filter((m) => !hasClassMut(m.id));
  if (!free.length) return { mut: null, reason: '' };

  const s = nemesis.stats;
  const totalRangedEl = s.fireDmg + s.waterDmg;
  const candidates = [];

  if (s.farHits > s.closeHits + 2) {
    candidates.push({ id: 'tank_magnet', reason: 'Adapted to your long-range kiting' });
  }
  if (totalRangedEl >= Math.max(4, s.earthDmg * 1.3)) {
    candidates.push({ id: 'art_fan', reason: 'Adapted to your ranged elemental barrage' });
  }
  if (s.earthDmg >= 3 || state.walls.size > 0 || state.shields.size > 0) {
    candidates.push({ id: 'tac_chain', reason: 'Adapted to your defensive walls & shields' });
  }
  if (s.closeHits >= s.farHits) {
    candidates.push({ id: 'ass_mine', reason: 'Adapted to your close-range aggression' });
  }

  for (const c of candidates) {
    const found = free.find((m) => m.id === c.id);
    if (found) return { mut: found, reason: c.reason };
  }
  return {
    mut: free[Math.floor(Math.random() * free.length)],
    reason: 'Adapted to your overall combat style'
  };
}

function pickReactiveTeamMutation() {
  const free = TEAM_MUTS.filter((m) => !hasTeamMut(m.id));
  if (!free.length) return { mut: null, reason: '' };

  const first = nemesis.stats.firstKillRole;
  const candidates = [];
  if (first === 'artillery') {
    candidates.push({ id: 'phalanx', reason: 'Sniper fell first — Bastion now guards him' });
  }
  if (first === 'tactician' || first === 'assassin') {
    candidates.push({ id: 'trap_dash', reason: 'Ambushers fell early — coordinating snare dives' });
  }
  candidates.push({ id: 'hive_focus', reason: 'Squad rallied to focus high-threat targets' });

  for (const c of candidates) {
    const found = free.find((m) => m.id === c.id);
    if (found) return { mut: found, reason: c.reason };
  }
  return {
    mut: free[Math.floor(Math.random() * free.length)],
    reason: 'Squad coordinated new battle tactics'
  };
}

function renderVictoryPopup() {
  const modal = ensureVictoryModal();
  if (!nemesis.awaitingBoon || state.activeSceneId !== 'nemesis-arena') { hideVictoryPopup(); return; }
  if (nemesis.popupRendered && !modal.hidden) return;
  nemesis.popupRendered = true;

  const mutHtml = [
    nemesis.pendingClassMut
      ? `<div style="background:rgba(88,28,135,0.24);border:1px solid #7e22ce;border-radius:8px;padding:10px 12px;margin-bottom:8px;font-size:12.5px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;">
            <div><span style="background:#7e22ce;color:#fff;font-size:10px;font-weight:800;padding:2px 6px;border-radius:4px;margin-right:6px;">CLASS MUTATION</span><strong>${nemesis.pendingClassMut.title}</strong></div>
            <span style="color:#facc15;font-size:11px;font-weight:600;">⚡ ${nemesis.classReason}</span>
          </div>
          <div style="color:#d8b4fe;">+ ${nemesis.pendingClassMut.pro}</div>
          <div style="color:#4ade80;">− Weakness: ${nemesis.pendingClassMut.con}</div>
        </div>`
      : '',
    nemesis.pendingTeamMut
      ? `<div style="background:rgba(88,28,135,0.24);border:1px solid #7e22ce;border-radius:8px;padding:10px 12px;margin-bottom:8px;font-size:12.5px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;">
            <div><span style="background:#7e22ce;color:#fff;font-size:10px;font-weight:800;padding:2px 6px;border-radius:4px;margin-right:6px;">SQUAD TACTIC</span><strong>${nemesis.pendingTeamMut.title}</strong></div>
            <span style="color:#facc15;font-size:11px;font-weight:600;">⚡ ${nemesis.teamReason}</span>
          </div>
          <div style="color:#d8b4fe;">+ ${nemesis.pendingTeamMut.pro}</div>
          <div style="color:#4ade80;">− Weakness: ${nemesis.pendingTeamMut.con}</div>
        </div>`
      : ''
  ].join('') || '<div style="background:rgba(88,28,135,0.2);border:1px solid #7e22ce;border-radius:8px;padding:10px;margin-bottom:8px;font-size:12.5px;">Enemy squad scales +14% HP for the next round!</div>';

  const boonsHtml = nemesis.boonChoices.map((b) => `
    <div style="background:#1e2436;border:1px solid #334155;border-radius:8px;padding:12px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
      <div>
        <div style="color:#fbbf24;font-weight:700;font-size:14px;margin-bottom:6px;">${b.title}</div>
        <div style="color:#4ade80;font-size:12px;margin-bottom:4px;">+ Boon: ${b.pro}</div>
        <div style="color:#f87171;font-size:12px;">− Trade-off: ${b.con}</div>
      </div>
      <button type="button" data-boon-id="${b.id}" style="width:100%;padding:7px;font-size:12px;">Select Boon</button>
    </div>
  `).join('');

  modal.innerHTML = `
    <div style="background:#181d2c;border:1px solid #334155;border-radius:12px;padding:20px;width:min(780px,100%);box-shadow:0 16px 48px rgba(0,0,0,0.75);">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #283149;padding-bottom:10px;margin-bottom:12px;">
        <h2 style="font-size:18px;color:#f8fafc;">Round ${nemesis.round} Cleared!</h2>
        <span style="font-size:12px;color:#94a3b8;">Nemesis System analyzed your tactics</span>
      </div>
      ${mutHtml}
      <div style="font-size:13px;font-weight:700;margin:10px 0 8px;color:#e2e8f0;">Choose a Chaos Boon (Buff + Trade-off):</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;">${boonsHtml}</div>
    </div>
  `;

  modal.hidden = false;
  modal.style.display = 'grid';
  for (const btn of modal.querySelectorAll('[data-boon-id]')) {
    btn.addEventListener('click', () => selectNemesisBoon(btn.dataset.boonId));
  }
}

function triggerVictoryState() {
  nemesis.awaitingBoon = true;
  nemesis.popupRendered = false;

  const classPick = pickReactiveClassMutation();
  nemesis.pendingClassMut = classPick.mut;
  nemesis.classReason = classPick.reason;
  if (classPick.mut) nemesis.classMuts.push(classPick.mut);

  const teamPick = pickReactiveTeamMutation();
  nemesis.pendingTeamMut = teamPick.mut;
  nemesis.teamReason = teamPick.reason;
  if (teamPick.mut) nemesis.teamMuts.push(teamPick.mut);

  const pool = BOONS.filter((b) => !hasBoon(b.id));
  const source = pool.length >= 3 ? pool : BOONS;
  nemesis.boonChoices = [...source].sort(() => Math.random() - 0.5).slice(0, 3);
  renderVictoryPopup();
}


export function selectNemesisBoon(boonId) {
  if (!nemesis.awaitingBoon) return false;
  if (state.hostConn) {
    if (state.hostConn.open) state.hostConn.send({ type: 'nemesis-boon', boonId });
    return true;
  }
  const chosen = nemesis.boonChoices.find((b) => b.id === boonId) || BOONS.find((b) => b.id === boonId);
  if (chosen && !hasBoon(chosen.id)) nemesis.boons.push(chosen);
  nemesis.round += 1;
  setupRound(nemesisArenaScene);
  return true;
}

function damagePlayer(player, amount, now, label = null) {
  if (!player || player.deadUntil > now || state.shields.has(player.id)) return;
  const incoming = hasBoon('glass_cannon') ? Math.round(amount * 1.5) : amount;
  player.hp = Math.max(0, (player.hp ?? getPlayerMaxHp()) - incoming);
  player.hitUntil = now + 200;
  if (label) addCallout(player.x, player.y - 24, label, '#fca5a5');
  if (player.hp <= 0) player.deadUntil = now + 3500;
}

function startChasmFall(ent, chasm, isPlayer, now) {
  const spawn = nemesisArenaScene.getSpawnPoint(0);
  const safeX = isPlayer ? spawn.x : (ent.x < chasm.x ? chasm.x - chasm.w / 2 - 34 : chasm.x + chasm.w / 2 + 34);
  const safeY = isPlayer ? spawn.y : ent.y;
  nemesis.fallingEntities.push({ id: ent.id, isPlayer, startX: ent.x, startY: ent.y, chasmX: chasm.x, chasmY: chasm.y, safeX, safeY, color: ent.color || '#38bdf8', startTime: now, duration: 900 });
  ent.x = safeX; ent.y = safeY; ent.knockbackVx = 0; ent.knockbackVy = 0;
  emitSparks(chasm.x, chasm.y, '#38bdf8', 16);
  if (isPlayer) { ent.deadUntil = now + 900; ent.hp = getPlayerMaxHp(); addCallout(chasm.x, chasm.y - 28, 'Fell into Chasm!', '#38bdf8'); }
  else { ent.hp = 0; addCallout(chasm.x, chasm.y - 28, 'Chasm Fall! Defeated', '#38bdf8'); }
}

function applyChasmCheck(ent, isPlayer, now) {
  if (nemesis.fallingEntities.some((f) => f.id === ent.id)) return;
  const chasm = getChasmContainingCenter(ent.x, ent.y, 0);
  if (chasm) startChasmFall(ent, chasm, isPlayer, now);
}

function computeSteerAngle(bot, tx, ty) {
  let ang = Math.atan2(ty - bot.y, tx - bot.x);
  const probeX = bot.x + Math.cos(ang) * 58;
  const probeY = bot.y + Math.sin(ang) * 58;
  let blocked = false;
  for (const p of PILLARS) if (rectCircleHit(p.x, p.y, p.w + 22, p.h + 22, probeX, probeY, bot.radius)) blocked = true;
  for (const w of state.walls.values()) if (!w.passable && Math.hypot(probeX - w.x, probeY - w.y) <= w.radius + bot.radius + 16) blocked = true;
  for (const c of CHASMS) if (rectCircleHit(c.x, c.y, c.w + 34, c.h + 34, probeX, probeY, bot.radius)) blocked = true;
  if (blocked) ang += (bot.y < ARENA_H / 2 ? 1 : -1) * 1.35;
  return ang;
}


function handleEnemyFireballWallInteractions(pr, now) {
  // Check Ice Walls (Water) & Green Walls (Earth)
  for (const [wallId, w] of state.walls) {
    if (Math.hypot(pr.x - w.x, pr.y - w.y) > w.radius + pr.r) continue;
    if (w.element === 'water') {
      destroyIceWallAt(w.x, w.y, pr.r + 4);
      emitSparks(w.x, w.y, '#38bdf8', 10);
      return true;
    }
    if (w.element === 'earth') {
      w.ignitedUntil = now + 2600;
      w.fireHits = (w.fireHits || 0) + 1;
      emitSparks(w.x, w.y, '#f97316', 10);
      if (w.fireHits >= 2) {
        const idx = nemesisArenaScene.obstacles.indexOf(w.obstacleRef);
        if (idx !== -1) nemesisArenaScene.obstacles.splice(idx, 1);
        state.walls.delete(wallId);
        addCallout(w.x, w.y - 18, 'Wall Burned!', '#fb923c');
      }
      return true;
    }
  }

  // Check Player Shields (especially Fire Shield blocking enemy fire)
  for (const [ownerId, shield] of state.shields) {
    const owner = state.players.get(ownerId);
    if (!owner || owner.deadUntil > now) continue;
    if (Math.hypot(pr.x - owner.x, pr.y - owner.y) <= 56 + pr.r) {
      emitSparks(pr.x, pr.y, ELEMENT_COLORS[shield.element] || '#f97316', 10);
      if (shield.element === 'fire') {
        addCallout(owner.x, owner.y - 28, 'Fire Absorbed!', '#fb923c');
      }
      return true;
    }
  }

  return false;
}

export const nemesisArenaScene = {
  id: 'nemesis-arena',
  name: 'Nemesis Arena',
  folder: 'Rooms',
  width: ARENA_W,
  height: ARENA_H,
  useCamera: false,
  boss: null,
  targets: [],
  obstacles: PILLARS.map((p) => ({ x: p.x, y: p.y, radius: p.radius, kind: 'pillar' })),

  getSpawnPoint(index = 0) {
    return { x: 145, y: 185 + (index % 3) * 85 };
  },

  getSpeedMultiplier(player) {
    if (!player) return 1;
    let mult = hasBoon('heavy_cloak') ? 0.8 : 1;
    if ((player.statuses?.slowUntil || 0) > performance.now() && !hasBoon('heavy_cloak')) {
      mult *= 0.6;
    }
    return mult;
  },

  onEnter(now = performance.now()) {
    nemesis.round = 1;
    nemesis.boons = [];
    nemesis.classMuts = [];
    nemesis.teamMuts = [];
    nemesis.lastUpdateAt = now;
    setupRound(this);
  },

  onProjectileHitTarget(target, proj, now) {
    if (!target || target.hp <= 0) return { blocked: true };
    const el = proj?.element || 'fire';
    const statusScale = hasBoon('elemental_core') ? 1.5 : 1;

    if (target.role === 'artillery' && hasClassMut('art_fan')) {
      target.cd1 = Math.max(target.cd1, 1.8);
    }

    let dmg = hasBoon('glass_cannon') ? 2 : 1;
    if (el === 'fire' && target.role === 'assassin' && hasClassMut('ass_mine')) dmg *= 2;
    if (el === 'water' && target.role === 'tank' && hasClassMut('tank_magnet') && (target.statuses?.slowUntil || 0) > now) dmg *= 2;
    if (hasTeamMut('hive_focus')) dmg += 1;

    const dealt = Math.max(1, Math.round(dmg));
     if (el === 'fire') nemesis.stats.fireDmg += dealt;
      else if (el === 'water') nemesis.stats.waterDmg += dealt;
      else if (el === 'earth') nemesis.stats.earthDmg += dealt;

      const attacker = proj?.ownerId ? state.players.get(proj.ownerId) : Array.from(state.players.values())[0];
      if (attacker) {
        const hitDist = Math.hypot(target.x - attacker.x, target.y - attacker.y);
        if (hitDist <= 190) nemesis.stats.closeHits += 1;
        else nemesis.stats.farHits += 1;
      }
    target.hp = Math.max(0, target.hp - dealt);
    target.hitUntil = now + 180;

    if (el === 'fire') applyElementStatus(target, 'fire', now, { burnMs: 2400 * statusScale });
    else if (el === 'water') applyElementStatus(target, 'water', now, { slowMs: 2200 * statusScale });
    else if (el === 'earth') applyElementStatus(target, 'earth', now, { stunMs: 550 * statusScale });

    if (hasTeamMut('trap_dash') && (target.role === 'tactician' || target.role === 'assassin')) {
      const partner = this.targets.find((t) => t !== target && (t.role === 'tactician' || t.role === 'assassin') && t.hp > 0);
      if (partner) {
        partner.hp = Math.max(0, partner.hp - dealt);
        partner.hitUntil = now + 180;
        addLink(target.x, target.y, partner.x, partner.y, '#c084fc');
      }
    }

    if (hasBoon('blood_pact')) {
      const maxHp = getPlayerMaxHp();
      for (const p of state.players.values()) {
        if (!(p.deadUntil > now) && (p.hp ?? maxHp) < maxHp) {
          p.hp = Math.min(maxHp, (p.hp ?? maxHp) + 6);
          addCallout(p.x, p.y - 26, '+6 HP', '#4ade80');
        }
      }
    }

    emitSparks(target.x, target.y, el === 'fire' ? '#fb923c' : el === 'water' ? '#38bdf8' : '#4ade80', 7);
    return { dealt };
  },

    update(now) {
    if (nemesis.traps.length === 0 && !nemesis.awaitingBoon && this.targets.length === 0) this.onEnter(now);
    if (state.activeSceneId !== 'nemesis-arena') { hideVictoryPopup(); return; }

    const dt = Math.min(0.05, Math.max(0.001, (now - (nemesis.lastUpdateAt || now)) / 1000));
    nemesis.lastUpdateAt = now;

    if (nemesis.awaitingBoon) { renderVictoryPopup(); return; }
    hideVictoryPopup();

    for (let i = nemesis.fallingEntities.length - 1; i >= 0; i--) {
      if (now >= nemesis.fallingEntities[i].startTime + nemesis.fallingEntities[i].duration) {
        nemesis.fallingEntities.splice(i, 1);
      }
    }

    const maxHp = getPlayerMaxHp();
    let pIdx = 0;
    for (const p of state.players.values()) {
      if (p.deadUntil > 0 && now >= p.deadUntil) {
        const sp = this.getSpawnPoint(pIdx);
        p.x = sp.x; p.y = sp.y; p.hp = maxHp; p.deadUntil = 0; p.petrifiedUntil = 0;
      }
      pIdx++;
      if (p.hp > maxHp) p.hp = maxHp;
      if (hasBoon('unstable_mana') && p.power) {
        p.power.fire = Math.min(100, p.power.fire + 6 * dt);
        p.power.water = Math.min(100, p.power.water + 6 * dt);
        p.power.earth = Math.min(100, p.power.earth + 6 * dt);

        let castTriggered = false;
        const latestCast = Math.max(p.lastAoeAt || 0, p.lastWallAt || 0, p.lastBlinkAt || 0, p.lastBuffAt || 0);
        if ((p.lastSpellTrapCheckAt || 0) < latestCast) { p.lastSpellTrapCheckAt = now; castTriggered = true; }
        for (const arc of state.arcProjectiles.values()) {
          if (arc.ownerId === p.id && !nemesis.seenArcIds.has(arc.id)) { nemesis.seenArcIds.add(arc.id); castTriggered = true; }
        }
        if ((p.isBeaming || p.activeCharge) && now - (p.lastChannelTrapAt || 0) > 1200) { p.lastChannelTrapAt = now; castTriggered = true; }
        if (castTriggered && Math.random() < 0.25) nemesis.traps.push({ x: p.x, y: p.y, w: 46, h: 46, type: 'fire', timer: 0, active: true, temp: 3.2 });
      }
      if (hasBoon('heavy_cloak')) { p.knockbackVx = 0; p.knockbackVy = 0; }
      resolveRectCollisions(p, PLAYER_HIT_RADIUS, false);
      applyChasmCheck(p, true, now);
    }

    const alivePlayers = Array.from(state.players.values()).filter((p) => !(p.deadUntil > now));
    if (alivePlayers.length === 0 && state.players.size > 0 && nemesis.fallingEntities.length === 0) {
      nemesis.round = 1; nemesis.boons = []; nemesis.classMuts = []; nemesis.teamMuts = [];
      setupRound(this);
      return;
    }

    for (let i = nemesis.traps.length - 1; i >= 0; i--) {
      const t = nemesis.traps[i];
      if (t.temp !== undefined) { t.temp -= dt; if (t.temp <= 0) { nemesis.traps.splice(i, 1); continue; } }
      else { t.timer = (t.timer + dt) % 4.0; t.active = t.timer > 2.5; }
      if (t.active) {
        const trapMult = hasBoon('elemental_core') ? 1.5 : 1;
        for (const p of alivePlayers) if (rectCircleHit(t.x, t.y, t.w, t.h, p.x, p.y, PLAYER_HIT_RADIUS)) damagePlayer(p, 16 * trapMult * dt, now);
      }
    }

    for (let i = nemesis.callouts.length - 1; i >= 0; i--) { nemesis.callouts[i].y -= 14 * dt; nemesis.callouts[i].life -= dt; if (nemesis.callouts[i].life <= 0) nemesis.callouts.splice(i, 1); }
    for (let i = nemesis.links.length - 1; i >= 0; i--) { nemesis.links[i].life -= dt; if (nemesis.links[i].life <= 0) nemesis.links.splice(i, 1); }

    const tankAlive = this.targets.some((e) => e.role === 'tank' && e.hp > 0);
    for (const e of this.targets) {
      const beingKnockedBack = Math.hypot(e.knockbackVx || 0, e.knockbackVy || 0) > 120;
      if (beingKnockedBack) {
        for (const w of state.walls.values()) {
          if (w.element === 'water' && Math.hypot(e.x - w.x, e.y - w.y) <= e.radius + w.radius + 10) {
            e.hp = Math.max(0, e.hp - 5); e.knockbackVx = 0; e.knockbackVy = 0;
            addCallout(e.x, e.y - 24, 'Wall Shatter! -5', '#38bdf8');
            break;
          }
        }
      }
      if (e.petrifiedUntil > now || alivePlayers.length === 0) continue;
      e.cd1 -= dt; e.cd2 -= dt;

      let target = alivePlayers.reduce((a, b) => (Math.hypot(a.x - e.x, a.y - e.y) < Math.hypot(b.x - e.x, b.y - e.y) ? a : b));
      if (e.focusTimer > 0 && e.focusTargetId) { e.focusTimer -= dt; const focused = alivePlayers.find((p) => p.id === e.focusTargetId); if (focused) target = focused; }
      const dist = Math.hypot(target.x - e.x, target.y - e.y);
      const spd = e.speed * ((e.statuses?.slowUntil || 0) > now ? 0.5 : 1);

      if (e.role === 'tank') {
        const ang = computeSteerAngle(e, target.x, target.y);
        e.x += Math.cos(ang) * spd * dt; e.y += Math.sin(ang) * spd * dt;
        if (e.cd1 <= 0 && dist < 185) {
          e.cd1 = 3.2;
          const dashX = e.x + Math.cos(ang) * 52, dashY = e.y + Math.sin(ang) * 52;
          if (!getChasmContainingCenter(dashX, dashY, 18)) { e.x = dashX; e.y = dashY; }
          if (hasClassMut('tank_magnet') && !hasBoon('heavy_cloak')) {
            const pull = hasBoon('glass_cannon') ? 92 : 52;
            target.x -= Math.cos(ang) * pull; target.y -= Math.sin(ang) * pull;
            addCallout(e.x, e.y - 28, 'Magnetic Grasp!', '#93c5fd'); addLink(e.x, e.y, target.x, target.y, '#60a5fa');
          } else if (dist < 75) {
            if (!hasBoon('heavy_cloak')) { const kb = hasBoon('glass_cannon') ? 95 : 48; target.x += Math.cos(ang) * kb; target.y += Math.sin(ang) * kb; }
            damagePlayer(target, 12, now, 'Shield Bash! -12');
          }
        }
      } else if (e.role === 'artillery') {
        const tank = this.targets.find((a) => a.role === 'tank' && a.hp > 0);
        const gx = (hasTeamMut('phalanx') && tank) ? tank.x + 52 : (dist < 290 ? e.x + 85 : target.x);
        const gy = (hasTeamMut('phalanx') && tank) ? tank.y : target.y;
        const ang = computeSteerAngle(e, gx, gy);
        e.x += Math.cos(ang) * spd * dt; e.y += Math.sin(ang) * spd * dt;
        if (e.cd1 <= 0) {
          e.cd1 = hasClassMut('art_fan') ? 3.1 : 2.3;
          const baseA = Math.atan2(target.y - e.y, target.x - e.x);
          const panic = (!tankAlive && hasTeamMut('phalanx')) ? (Math.random() - 0.5) * 0.45 : 0;
          const angles = hasClassMut('art_fan') ? [baseA - 0.22, baseA, baseA + 0.22] : [baseA + panic];
          if (hasClassMut('art_fan')) addCallout(e.x, e.y - 28, 'Fan Volley!', '#fda4af');
          for (const a of angles) spawnEnemyFireball(e.x, e.y, a, 335, 14, 2.3);
        }
        } else if (e.role === 'assassin') {
        if (!e.flankSide) e.flankSide = Math.random() < 0.5 ? -1 : 1;
        const flankAngle = Math.atan2(e.y - target.y, e.x - target.x) + e.flankSide * 0.65;
        const goalX = dist > 56 ? target.x + Math.cos(flankAngle) * 42 : target.x;
        const goalY = dist > 56 ? target.y + Math.sin(flankAngle) * 42 : target.y;
        const ang = computeSteerAngle(e, goalX, goalY);
        e.x += Math.cos(ang) * spd * dt;
        e.y += Math.sin(ang) * spd * dt;

        // Close-range melee slash
        if (e.cd2 <= 0 && dist <= e.radius + PLAYER_HIT_RADIUS + 14) {
          e.cd2 = 1.1;
          damagePlayer(target, 8, now, 'Slash! -8');
          emitSparks(target.x, target.y, '#db2777', 7);
        }

        // Shadow Strike blink + optional Shadow Mine
        if (e.cd1 <= 0 && dist < 245) {
          e.cd1 = 4.0;
          const bx = target.x + (Math.random() > 0.5 ? 38 : -38);
          const by = target.y + (Math.random() > 0.5 ? 38 : -38);
          if (!getChasmContainingCenter(bx, by, 14)) { e.x = bx; e.y = by; }
          damagePlayer(target, 14, now, hasClassMut('ass_mine') ? 'Shadow Mine! -14' : 'Shadow Strike! -14');
          emitSparks(e.x, e.y, '#f472b6', 10);
          if (hasClassMut('ass_mine')) {
            nemesis.traps.push({ x: target.x, y: target.y, w: 48, h: 48, type: 'spikes', timer: 0, active: true, temp: 3.2 });
          }
        }

      } else if (e.role === 'tactician') {
        const solo = this.targets.length === 1;
        const gx = dist < 250 ? e.x + (e.x - target.x) : target.x;
        const gy = dist < 250 ? e.y + (e.y - target.y) : target.y;
        const ang = computeSteerAngle(e, gx, gy);
        e.x += Math.cos(ang) * spd * dt; e.y += Math.sin(ang) * spd * dt;
        if (e.cd1 <= 0) { e.cd1 = solo ? 1.55 : 2.5; spawnEnemyFireball(e.x, e.y, Math.atan2(target.y - e.y, target.x - e.x), 370, 13, 1.9); }
        if (e.cd2 <= 0) {
          e.cd2 = 4.2;
          nemesis.traps.push({ x: target.x, y: target.y, w: 50, h: 50, type: 'spikes', timer: 0, active: true, temp: 3.4 });
          addCallout(e.x, e.y - 28, 'Spike Rune!', '#a78bfa'); addLink(e.x, e.y, target.x, target.y, '#8b5cf6');
          if (hasClassMut('tac_chain')) {
            e.cd2 = 5.7;
            for (const tr of nemesis.traps) if (Math.hypot(tr.x - target.x, tr.y - target.y) < 260) { tr.timer = 2.6; tr.active = true; }
          }
          if (hasTeamMut('trap_dash')) { const ass = this.targets.find((a) => a.role === 'assassin' && a.hp > 0); if (ass && !getChasmContainingCenter(target.x + 32, target.y, 14)) { ass.x = target.x + 32; ass.y = target.y; } }
        }
      }

      resolveRectCollisions(e, e.radius, !beingKnockedBack);
      resolveSceneObstacleCollisions(e, e.radius);
      applyChasmCheck(e, false, now);
    }

    for (let i = nemesis.projectiles.length - 1; i >= 0; i--) {
      const pr = nemesis.projectiles[i];
      pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.life -= dt;
      if (!Array.isArray(pr.trail)) pr.trail = [];
      pr.trail.push({ x: pr.x, y: pr.y });
      if (pr.trail.length > 14) pr.trail.shift();

      let hit = pr.life <= 0 || pr.x < 0 || pr.x > ARENA_W || pr.y < 0 || pr.y > ARENA_H;
      if (!hit) hit = PILLARS.some((p) => rectCircleHit(p.x, p.y, p.w, p.h, pr.x, pr.y, pr.r));
      if (!hit) hit = handleEnemyFireballWallInteractions(pr, now);
      if (!hit) {
        const hitP = alivePlayers.find((p) => Math.hypot(p.x - pr.x, p.y - pr.y) <= PLAYER_HIT_RADIUS + pr.r);
        if (hitP) {
          hit = true; damagePlayer(hitP, pr.dmg, now); applyElementStatus(hitP, 'fire', now, { burnMs: 1800 });
          if (hasTeamMut('hive_focus')) for (const en of this.targets) { en.focusTargetId = hitP.id; en.focusTimer = 3.0; }
          emitSparks(pr.x, pr.y, '#f97316', 8);
        }
      }
      if (hit) nemesis.projectiles.splice(i, 1);
    }

 for (let i = this.targets.length - 1; i >= 0; i--) {
   if (this.targets[i].hp <= 0) {
     if (!nemesis.stats.firstKillRole) nemesis.stats.firstKillRole = this.targets[i].role;
     emitSparks(this.targets[i].x, this.targets[i].y, this.targets[i].color, 16);
     this.targets.splice(i, 1);
   }
 }
    if (this.targets.length === 0 && !nemesis.awaitingBoon) triggerVictoryState();
  },


  drawFloor(ctx, now) {
    ctx.fillStyle = '#131722'; ctx.fillRect(0, 0, this.width, this.height);
    ctx.strokeStyle = '#1b2030'; ctx.lineWidth = 1;
    for (let x = 0; x < this.width; x += 45) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.height); ctx.stroke(); }
    for (let y = 0; y < this.height; y += 45) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.width, y); ctx.stroke(); }

    const roundBox = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, r); };

    for (const c of CHASMS) {
      roundBox(c.x, c.y, c.w, c.h, 10);
      ctx.fillStyle = '#07090e'; ctx.fill(); ctx.strokeStyle = '#334155'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#64748b'; ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('CHASM', c.x, c.y);
    }

    for (const f of nemesis.fallingEntities) {
      const t = Math.max(0, Math.min(1, (now - f.startTime) / f.duration));
      const fx = f.startX + (f.chasmX - f.startX) * t, fy = f.startY + (f.chasmY - f.startY) * t;
      const scale = Math.max(0.1, 1 - t);
      ctx.save(); ctx.translate(fx, fy); ctx.rotate(t * Math.PI * 3); ctx.scale(scale, scale); ctx.fillStyle = f.color;
      if (f.isPlayer) ctx.fillRect(-PLAYER_SIZE / 2, -PLAYER_SIZE / 2, PLAYER_SIZE, PLAYER_SIZE);
      else { ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
      const rem = Math.max(0, (f.startTime + f.duration - now) / 1000).toFixed(1);
      ctx.fillStyle = '#38bdf8'; ctx.font = '800 12px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`RESPAWN ${rem}s`, f.safeX, f.safeY - 22);
    }

    for (const t of nemesis.traps) {
      roundBox(t.x, t.y, t.w, t.h, 10);
      if (t.type === 'fire') {
        ctx.fillStyle = t.active ? 'rgba(234,88,12,0.45)' : 'rgba(154,52,18,0.28)'; ctx.fill();
        ctx.strokeStyle = '#ea580c'; ctx.lineWidth = 2; ctx.stroke();
        ctx.beginPath(); ctx.arc(t.x, t.y, 14, 0, Math.PI * 2);
        ctx.fillStyle = t.active ? '#f97316' : '#c2410c'; ctx.fill();
      } else {
        ctx.fillStyle = t.active ? 'rgba(126,34,206,0.45)' : 'rgba(88,28,135,0.25)'; ctx.fill();
        ctx.strokeStyle = '#9333ea'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = t.active ? '#e9d5ff' : '#a855f7';
        for (const dx of [-11, 11]) for (const dy of [-11, 11]) { ctx.beginPath(); ctx.arc(t.x + dx, t.y + dy, 3.5, 0, Math.PI * 2); ctx.fill(); }
      }
    }

    for (const p of PILLARS) {
      roundBox(p.x, p.y, p.w, p.h, 10);
      ctx.fillStyle = '#262f42'; ctx.fill();
      ctx.strokeStyle = '#475569'; ctx.lineWidth = 2; ctx.stroke();
    }

    for (const w of state.walls.values()) {
      if (w.element === 'earth' && (w.ignitedUntil || 0) > now) {
        ctx.save();
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 3;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    for (const ln of nemesis.links) {
      ctx.save(); ctx.setLineDash([4, 5]); ctx.strokeStyle = ln.color; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(ln.x1, ln.y1); ctx.lineTo(ln.x2, ln.y2); ctx.stroke(); ctx.restore();
    }

    for (const e of this.targets) {
      if (nemesis.classMuts.some((m) => m.role === e.role)) {
        ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(e.x, e.y, e.radius + 7, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
      ctx.beginPath(); ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fillStyle = e.hitUntil > now ? '#fde047' : e.color; ctx.fill();
      ctx.strokeStyle = '#fda4af'; ctx.lineWidth = 2; ctx.stroke();

      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const glyph = e.role === 'artillery' ? '+' : e.role === 'assassin' ? '<' : e.role === 'tactician' ? '□' : '';
      if (glyph) ctx.fillText(glyph, e.x, e.y);

      ctx.fillStyle = '#0f172a'; ctx.fillRect(e.x - 18, e.y - e.radius - 14, 36, 4);
      ctx.fillStyle = '#f43f5e'; ctx.fillRect(e.x - 18, e.y - e.radius - 14, 36 * Math.max(0, e.hp / e.maxHp), 4);
      ctx.fillStyle = '#f8fafc'; ctx.font = '600 11px system-ui, sans-serif'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(e.label, e.x, e.y + e.radius + 15);
    }

    for (const pr of nemesis.projectiles) {
      const trail = pr.trail || [];
      if (trail.length > 1) {
        for (let i = 1; i < trail.length; i++) {
          const ratio = i / trail.length;
          ctx.save();
          ctx.globalAlpha = ratio * 0.55;
          ctx.strokeStyle = ELEMENT_COLORS.fire;
          ctx.lineWidth = 10 * ratio;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
          ctx.lineTo(trail[i].x, trail[i].y);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.save();
      ctx.fillStyle = ELEMENT_COLORS.fire;
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (const c of nemesis.callouts) {
      ctx.fillStyle = c.color; ctx.font = 'bold 11.5px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(c.text, c.x, c.y);
    }
    for (let i = nemesis.particles.length - 1; i >= 0; i--) {
      const pt = nemesis.particles[i];
      pt.x += pt.vx * 0.016; pt.y += pt.vy * 0.016; pt.life -= 0.016;
      if (pt.life <= 0) { nemesis.particles.splice(i, 1); continue; }
      ctx.fillStyle = pt.color; ctx.fillRect(pt.x, pt.y, 3, 3);
    }

    ctx.strokeStyle = '#475569'; ctx.lineWidth = 4; ctx.strokeRect(0, 0, this.width, this.height);
  },

  drawHud(ctx) {
    const mutCount = nemesis.classMuts.length + nemesis.teamMuts.length;
    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText(`ROOMS / NEMESIS ARENA  •  Round ${nemesis.round}  •  Enemy Mutations: ${mutCount}  •  Boons: ${nemesis.boons.length}`, 18, 14);

    // Clickable Codex button (top-left, under HUD text)
    ctx.save();
    ctx.fillStyle = 'rgba(24, 30, 46, 0.92)';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(18, 38, 112, 26, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('📖 Codex [C]', 74, 51);
    ctx.restore();
  },


  serialize(now = performance.now()) {
    return {
      round: nemesis.round, awaitingBoon: nemesis.awaitingBoon, pendingClassMut: nemesis.pendingClassMut,
      pendingTeamMut: nemesis.pendingTeamMut, boonChoices: nemesis.boonChoices, boons: nemesis.boons,
      classMuts: nemesis.classMuts, teamMuts: nemesis.teamMuts, traps: nemesis.traps, projectiles: nemesis.projectiles,
      fallingEntities: nemesis.fallingEntities.map((f) => ({ ...f, age: Math.max(0, now - f.startTime) })),
      targets: this.targets.map((e) => ({ id: e.id, role: e.role, label: e.label, x: e.x, y: e.y, radius: e.radius, color: e.color, hp: e.hp, maxHp: e.maxHp }))
    };
  },

  sync(data, now = performance.now()) {
    if (!data || typeof data !== 'object') return;
    if (typeof data.round === 'number') nemesis.round = data.round;
    const wasAwaiting = nemesis.awaitingBoon;
    nemesis.awaitingBoon = Boolean(data.awaitingBoon);
    if (nemesis.awaitingBoon && !wasAwaiting) nemesis.popupRendered = false;
    nemesis.pendingClassMut = data.pendingClassMut || null;
    nemesis.pendingTeamMut = data.pendingTeamMut || null;
    if (Array.isArray(data.boonChoices)) nemesis.boonChoices = data.boonChoices;
    if (Array.isArray(data.boons)) nemesis.boons = data.boons;
    if (Array.isArray(data.classMuts)) nemesis.classMuts = data.classMuts;
    if (Array.isArray(data.teamMuts)) nemesis.teamMuts = data.teamMuts;
    if (Array.isArray(data.traps)) nemesis.traps = data.traps;
    if (Array.isArray(data.projectiles)) nemesis.projectiles = data.projectiles;
    if (Array.isArray(data.fallingEntities)) {
      nemesis.fallingEntities = data.fallingEntities.map((f) => ({ ...f, startTime: now - (f.age || 0) }));
    }
    if (Array.isArray(data.targets)) this.targets = data.targets.map((item) => ({ ...item }));
    if (nemesis.awaitingBoon) {
      state.activeSceneId = 'nemesis-arena';
      renderVictoryPopup();
    } else {
      hideVictoryPopup();
    }
  }
};
