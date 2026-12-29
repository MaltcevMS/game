import { state } from './state.js';
import { changeScene } from './network/host-session.js';

const STORAGE_KEY = 'ea_world_map_v1';

export const MAP_NODES = [
  // Blue Branch -> Gorgona Boss (Attack Speed +200%)
  { id: 'blue-1', branch: 'blue', kind: 'dungeon', label: 'Sunken Reliquary', sceneId: 'escort-relic', x: 435, y: 395, req: [] },
  { id: 'blue-2', branch: 'blue', kind: 'dungeon', label: 'Twin Naves', sceneId: 'twin-naves', x: 375, y: 455, req: ['blue-1'] },
  { id: 'blue-3', branch: 'blue', kind: 'dungeon', label: 'Greedy Well', sceneId: 'greedy-well', x: 295, y: 455, req: ['blue-2'] },
  { id: 'boss-gorgona', branch: 'blue', kind: 'boss', label: 'GORGONA BOSS', sceneId: 'gorgona', buffText: 'Attack Speed +200%', x: 185, y: 445, req: ['blue-3'] },

  // Red Branch -> Vortex Boss (Attack x5)
  { id: 'red-1', branch: 'red', kind: 'dungeon', label: 'The Gallery', sceneId: 'gallery', x: 545, y: 355, req: [] },
  { id: 'red-2', branch: 'red', kind: 'dungeon', label: 'The Fuse', sceneId: 'fuse', x: 615, y: 395, req: ['red-1'] },
  { id: 'red-3', branch: 'red', kind: 'dungeon', label: 'Nemesis Arena', sceneId: 'nemesis-arena', x: 705, y: 425, req: ['red-2'] },
  { id: 'boss-vortex', branch: 'red', kind: 'boss', label: 'VORTEX BOSS', sceneId: 'vortex', buffText: 'Attack x5', x: 845, y: 455, req: ['red-3'] },

  // Green Branch -> Druid Boss (Defense +150%)
  { id: 'green-1', branch: 'green', kind: 'dungeon', label: 'Three Pedestals', sceneId: 'three-pedestals', x: 525, y: 215, req: [] },
  { id: 'green-2', branch: 'green', kind: 'dungeon', label: 'Pressure Plates', sceneId: 'pressure-plates', x: 575, y: 155, req: ['green-1'] },
  { id: 'green-3', branch: 'green', kind: 'dungeon', label: 'Beacon Room', sceneId: 'beacon-room', x: 635, y: 155, req: ['green-2'] },
  { id: 'boss-druid', branch: 'green', kind: 'boss', label: 'DRUID BOSS', sceneId: 'druid', buffText: 'Defense +150%', x: 755, y: 115, req: ['green-3'] },

  // Yellow Branch -> Final Boss
  { id: 'yellow-1', branch: 'yellow', kind: 'dungeon', label: 'Outer Sanctum', sceneId: 'dummy-room', x: 345, y: 205, req: [] },
  { id: 'yellow-2', branch: 'yellow', kind: 'dungeon', label: 'Inner Ward', sceneId: 'pvp-arena', x: 275, y: 175, req: ['yellow-1'] },
  { id: 'yellow-3', branch: 'yellow', kind: 'dungeon', label: 'Citadel Gate', sceneId: 'escort-relic', x: 215, y: 165, req: ['yellow-2'] },
  { id: 'boss-final', branch: 'yellow', kind: 'final', label: 'FINAL BOSS', sceneId: 'conductor-boss', x: 95, y: 105, req: ['yellow-3'] }
];

const BRANCH_COLORS = {
  blue: '#38bdf8',
  red: '#f43f5e',
  green: '#22c55e',
  yellow: '#facc15'
};

function loadCompleted() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

export const campaignState = {
  completed: loadCompleted(),
  activeNodeId: null,
  mapOpen: false
};

function saveCompleted() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(campaignState.completed)));
}

export function isNodeUnlocked(node) {
  if (!node || !Array.isArray(node.req) || node.req.length === 0) return true;
  return node.req.every((id) => campaignState.completed.has(id));
}

export function completeMapNode(nodeId) {
  if (!nodeId || campaignState.completed.has(nodeId)) return;
  campaignState.completed.add(nodeId);
  saveCompleted();
}

export function completeActiveSceneNode(sceneId) {
  if (campaignState.activeNodeId) {
    const active = MAP_NODES.find((n) => n.id === campaignState.activeNodeId);
    if (active && active.sceneId === sceneId) {
      completeMapNode(active.id);
      return;
    }
  }
  const fallback = MAP_NODES.find((n) => n.sceneId === sceneId && isNodeUnlocked(n) && !campaignState.completed.has(n.id));
  if (fallback) completeMapNode(fallback.id);
}

export function getFinalBossModifiers() {
  return {
    attackSpeedBonus: campaignState.completed.has('boss-gorgona') ? 0 : 2.0,
    attackMult: campaignState.completed.has('boss-vortex') ? 1 : 5,
    defenseBonus: campaignState.completed.has('boss-druid') ? 0 : 1.5
  };
}

export function resetCampaignProgress() {
  campaignState.completed.clear();
  campaignState.activeNodeId = null;
  saveCompleted();
}
let mapModalEl = null;

function ensureMapModal() {
  if (mapModalEl) return mapModalEl;
  mapModalEl = document.createElement('div');
  mapModalEl.id = 'worldMapModal';
  mapModalEl.style.cssText = 'position:fixed;inset:0;z-index:70;display:none;place-items:center;padding:16px;background:rgba(6,9,16,0.88);backdrop-filter:blur(5px);';
  document.body.appendChild(mapModalEl);
  return mapModalEl;
}

export function setWorldMapOpen(open) {
  campaignState.mapOpen = Boolean(open);
  const modal = ensureMapModal();
  if (!campaignState.mapOpen) {
    modal.style.display = 'none';
    return;
  }

  const gorgonaBroken = campaignState.completed.has('boss-gorgona');
  const vortexBroken = campaignState.completed.has('boss-vortex');
  const druidBroken = campaignState.completed.has('boss-druid');

  const nodeButtons = MAP_NODES.map((n) => {
    const done = campaignState.completed.has(n.id);
    const unlocked = isNodeUnlocked(n);
    const col = BRANCH_COLORS[n.branch];
    const leftPct = (n.x / 960) * 100;
    const topPct = (n.y / 540) * 100;

    if (n.kind === 'dungeon') {
      return `<button type="button" data-map-node="${n.id}" title="${n.label}${done ? ' (Cleared)' : unlocked ? ' (Click to Enter)' : ' (Locked)'}"
        style="position:absolute;left:${leftPct}%;top:${topPct}%;transform:translate(-50%,-50%);width:34px;height:34px;border-radius:50%;
        border:3px solid ${col};background:${done ? col : unlocked ? '#0f172a' : '#1e293b'};opacity:${unlocked || done ? 1 : 0.42};
        cursor:${unlocked || done ? 'pointer' : 'not-allowed'};box-shadow:${unlocked && !done ? `0 0 12px ${col}` : 'none'};"></button>`;
    }

    const shapeCss = n.id === 'boss-gorgona'
      ? 'clip-path:polygon(25% 5%,75% 5%,100% 50%,75% 95%,25% 95%,0% 50%);width:108px;height:86px;'
      : n.id === 'boss-vortex'
        ? 'clip-path:polygon(50% 4%,4% 96%,96% 96%);width:124px;height:96px;padding-top:26px;'
        : n.id === 'boss-druid'
          ? 'border-radius:14px;width:118px;height:78px;'
          : 'width:118px;height:82px;';

    return `<button type="button" data-map-node="${n.id}"
      style="position:absolute;left:${leftPct}%;top:${topPct}%;transform:translate(-50%,-50%);${shapeCss}
      border:3px solid ${col};background:${done ? col + '44' : '#0f172a'};color:${col};font:800 11px system-ui,sans-serif;
      display:grid;place-items:center;text-align:center;cursor:${unlocked || done ? 'pointer' : 'not-allowed'};opacity:${unlocked || done ? 1 : 0.5};">
      <span>${n.label}${done ? '<br><small style="color:#4ade80">DEFEATED</small>' : ''}</span>
    </button>`;
  }).join('');

  modal.innerHTML = `
    <div style="background:#0f1420;border:1px solid #334155;border-radius:14px;padding:18px;width:min(960px,100%);box-shadow:0 20px 60px rgba(0,0,0,0.85);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <div>
          <h2 style="font-size:18px;color:#f8fafc;">Realm Expedition Map</h2>
          <div style="font-size:12px;color:#94a3b8;">Clear dungeons to reach each Boss and sever their power links to the Final Boss</div>
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" id="worldMapResetBtn" style="padding:6px 10px;font-size:11.5px;background:#1e293b;border:1px solid #475569;color:#cbd5e1;border-radius:7px;cursor:pointer;">Reset Progress</button>
          <button type="button" id="worldMapCloseBtn" style="padding:6px 12px;font-size:12px;background:#1e293b;border:1px solid #475569;color:#f8fafc;border-radius:7px;cursor:pointer;">✕ Close [M]</button>
        </div>
      </div>

      <div style="position:relative;width:100%;aspect-ratio:16/9;background:#090d16;border:1px solid #1e293b;border-radius:10px;overflow:hidden;">
        <svg viewBox="0 0 960 540" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;">
          <!-- Green Link: Druid -> Final Boss -->
          <line x1="700" y1="105" x2="165" y2="105" stroke="#22c55e" stroke-width="3" stroke-dasharray="${druidBroken ? '6,8' : '0'}" opacity="${druidBroken ? 0.35 : 0.95}" />
          <text x="410" y="92" fill="#22c55e" font-size="13" font-weight="700" text-decoration="${druidBroken ? 'line-through' : 'none'}">Defense +150% ${druidBroken ? '(SEVERED)' : ''}</text>

          <!-- Red Link: Vortex -> Final Boss -->
          <path d="M 810 420 Q 560 125 165 118" fill="none" stroke="#f43f5e" stroke-width="3" stroke-dasharray="${vortexBroken ? '6,8' : '0'}" opacity="${vortexBroken ? 0.35 : 0.95}" />
          <text x="615" y="295" fill="#f43f5e" font-size="13" font-weight="700" text-decoration="${vortexBroken ? 'line-through' : 'none'}">Attack x5 ${vortexBroken ? '(SEVERED)' : ''}</text>

          <!-- Blue Link: Gorgona -> Final Boss -->
          <line x1="165" y1="395" x2="115" y2="155" stroke="#38bdf8" stroke-width="3" stroke-dasharray="${gorgonaBroken ? '6,8' : '0'}" opacity="${gorgonaBroken ? 0.35 : 0.95}" />
          <text x="155" y="275" fill="#38bdf8" font-size="13" font-weight="700" text-decoration="${gorgonaBroken ? 'line-through' : 'none'}">Attack Speed +200% ${gorgonaBroken ? '(SEVERED)' : ''}</text>

          <!-- Center City Pentagon -->
          <polygon points="480,225 538,268 516,336 444,336 422,268" fill="#0f172a" stroke="#22c55e" stroke-width="3" />
          <text x="480" y="288" fill="#4ade80" font-size="14" font-weight="800" text-anchor="middle">City</text>
        </svg>
        ${nodeButtons}
      </div>
    </div>
  `;

  modal.style.display = 'grid';
  modal.querySelector('#worldMapCloseBtn').onclick = () => setWorldMapOpen(false);
  modal.querySelector('#worldMapResetBtn').onclick = () => { resetCampaignProgress(); setWorldMapOpen(true); };

  for (const btn of modal.querySelectorAll('[data-map-node]')) {
    btn.onclick = () => {
      const node = MAP_NODES.find((n) => n.id === btn.dataset.mapNode);
      if (!node) return;
      if (!isNodeUnlocked(node) && !campaignState.completed.has(node.id)) return;
      campaignState.activeNodeId = node.id;
      setWorldMapOpen(false);
      changeScene(node.sceneId);
    };
  }
}

window.addEventListener('keydown', (e) => {
  if (!state.menuOpen && e.code === 'KeyM') {
    setWorldMapOpen(!campaignState.mapOpen);
  }
});

// Top-left "Return to City" button when inside any non-lobby room
window.addEventListener('pointerdown', (e) => {
  if (state.activeSceneId === 'arena' || campaignState.mapOpen) return;
  const canvas = document.querySelector('canvas');
  if (!canvas) return;
  const r = canvas.getBoundingClientRect();
  const cx = ((e.clientX - r.left) * canvas.width) / r.width;
  const cy = ((e.clientY - r.top) * canvas.height) / r.height;
  if (cx >= 18 && cx <= 148 && cy >= 42 && cy <= 68) {
    e.stopImmediatePropagation();
    changeScene('arena');
  }
}, true);
