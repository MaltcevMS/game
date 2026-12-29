import { state } from './state.js';
import { changeScene } from './network/host-session.js';

const STORAGE_KEY = 'ea_world_map_v1';

export const MAP_NODES = Array.of(
  // Blue Branch -> Gorgona Boss (Attack Speed +200%)
  { id: 'blue-1', branch: 'blue', kind: 'dungeon', label: 'Sunken Reliquary', sceneId: 'escort-relic', x: 472, y: 392, req: Array.of() },
  { id: 'blue-2', branch: 'blue', kind: 'dungeon', label: 'Twin Naves', sceneId: 'twin-naves', x: 416, y: 446, req: Array.of('blue-1') },
  { id: 'blue-3', branch: 'blue', kind: 'dungeon', label: 'Greedy Well', sceneId: 'greedy-well', x: 344, y: 468, req: Array.of('blue-2') },
  { id: 'boss-gorgona', branch: 'blue', kind: 'boss', label: 'GORGONA BOSS', sceneId: 'gorgona', buffText: 'Attack Speed +200%', x: 215, y: 422, req: Array.of('blue-3') },

  // Red Branch -> Vortex Boss (Attack x5)
  { id: 'red-1', branch: 'red', kind: 'dungeon', label: 'The Gallery', sceneId: 'gallery', x: 618, y: 368, req: Array.of() },
  { id: 'red-2', branch: 'red', kind: 'dungeon', label: 'The Fuse', sceneId: 'fuse', x: 676, y: 408, req: Array.of('red-1') },
  { id: 'red-3', branch: 'red', kind: 'dungeon', label: 'Nemesis Arena', sceneId: 'nemesis-arena', x: 742, y: 432, req: Array.of('red-2') },
  { id: 'boss-vortex', branch: 'red', kind: 'boss', label: 'VORTEX BOSS', sceneId: 'vortex', buffText: 'Attack x5', x: 856, y: 424, req: Array.of('red-3') },

  // Green Branch -> Druid Boss (Defense +150%)
  { id: 'green-1', branch: 'green', kind: 'dungeon', label: 'Three Pedestals', sceneId: 'three-pedestals', x: 562, y: 215, req: Array.of() },
  { id: 'green-2', branch: 'green', kind: 'dungeon', label: 'Pressure Plates', sceneId: 'pressure-plates', x: 632, y: 215, req: Array.of('green-1') },
  { id: 'green-3', branch: 'green', kind: 'dungeon', label: 'Beacon Room', sceneId: 'beacon-room', x: 702, y: 215, req: Array.of('green-2') },
  { id: 'boss-druid', branch: 'green', kind: 'boss', label: 'DRUID BOSS', sceneId: 'druid', buffText: 'Defense +150%', x: 822, y: 128, req: Array.of('green-3') },

  // Yellow Branch -> Final Boss
  { id: 'yellow-1', branch: 'yellow', kind: 'dungeon', label: 'Outer Sanctum', sceneId: 'dummy-room', x: 416, y: 268, req: Array.of() },
  { id: 'yellow-2', branch: 'yellow', kind: 'dungeon', label: 'Inner Ward', sceneId: 'pvp-arena', x: 344, y: 235, req: Array.of('yellow-1') },
  { id: 'yellow-3', branch: 'yellow', kind: 'dungeon', label: 'Citadel Gate', sceneId: 'escort-relic', x: 274, y: 210, req: Array.of('yellow-2') },
  { id: 'boss-final', branch: 'yellow', kind: 'final', label: 'FINAL BOSS', sceneId: 'conductor-boss', x: 145, y: 128, req: Array.of('yellow-3') }
);

const PALETTE = {
  blue: { fill: '#38bdf8', rim: '#bae6fd', dark: '#0369a1', banner: '#0c4a6e' },
  red: { fill: '#f43f5e', rim: '#fecdd3', dark: '#9f1239', banner: '#4c0519' },
  green: { fill: '#4ade80', rim: '#bbf7d0', dark: '#15803d', banner: '#14532d' },
  yellow: { fill: '#facc15', rim: '#fef08a', dark: '#a16207', banner: '#422006' }
};

function loadCompleted() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw : Array.of());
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

function buildLowPolyBackdropSvg(gorgonaBroken, vortexBroken, druidBroken) {
  return `
    <svg viewBox="0 0 960 540" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;">
      <defs>
        <filter id="wmShadow" x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#000" flood-opacity="0.55" />
        </filter>
        <marker id="arrGreen" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#4ade80" />
        </marker>
        <marker id="arrRed" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />
        </marker>
        <marker id="arrBlue" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
        </marker>
      </defs>

      <!-- Base Grass Plains -->
      <rect width="960" height="540" fill="#5b8e3e" />
      <polygon points="0,190 360,150 560,240 480,410 210,330" fill="#6ca149" />
      <polygon points="360,150 670,120 750,310 560,240" fill="#77ad52" />
      <polygon points="480,410 750,310 680,540 360,540" fill="#4f7e35" />

      <!-- Top-Left Golden Desert & Mountains -->
      <polygon points="0,0 490,0 410,125 270,250 110,275 0,245" fill="#d9a84e" />
      <polygon points="0,0 260,0 190,115 70,145 0,110" fill="#b88435" />
      <polygon points="260,0 490,0 410,125 320,80" fill="#c79540" />
      <polygon points="270,250 410,125 460,195 340,295" fill="#b49a52" />

      <!-- Top-Right Emerald Forest -->
      <polygon points="490,0 960,0 960,330 780,310 640,180 460,195" fill="#3c7333" />
      <polygon points="680,0 960,0 960,210 810,190" fill="#2f5e28" />
      <!-- Low-poly pine trees -->
      <g fill="#254e20" stroke="#1b3a17" stroke-width="1">
        <polygon points="540,35 524,72 556,72" /><polygon points="590,25 572,66 608,66" />
        <polygon points="645,45 628,84 662,84" /><polygon points="710,30 692,74 728,74" />
        <polygon points="905,55 886,98 924,98" /><polygon points="925,130 906,174 944,174" />
        <polygon points="885,205 868,246 902,246" /><polygon points="935,245 916,288 954,288" />
      </g>

      <!-- Bottom-Left Icy Ocean & Coastline -->
      <polygon points="0,245 140,270 305,360 390,485 450,540 0,540" fill="#2374a8" />
      <polygon points="0,265 120,288 275,375 355,492 405,540 0,540" fill="#2e8bc0" />
      <polygon points="0,330 165,375 280,540 0,540" fill="#1b5c87" />
      <!-- Floating Ice Crystals -->
      <g filter="url(#wmShadow)">
        <polygon points="72,330 95,355 72,395 48,355" fill="#7dd3fc" stroke="#e0f2fe" stroke-width="1.5" />
        <polygon points="108,355 124,375 108,402 92,375" fill="#38bdf8" stroke="#bae6fd" stroke-width="1.5" />
        <polygon points="105,475 120,492 105,512 90,492" fill="#7dd3fc" />
      </g>

      <!-- Bottom-Right Volcanic Badlands & Lava -->
      <polygon points="565,540 620,455 750,345 960,265 960,540" fill="#59352c" />
      <polygon points="645,540 715,435 840,340 960,315 960,540" fill="#42241d" />
      <polyline points="960,355 885,385 835,455 775,495 720,540" fill="none" stroke="#f97316" stroke-width="6" />
      <polyline points="960,355 885,385 835,455 775,495 720,540" fill="none" stroke="#fde047" stroke-width="2.2" />

      <!-- FINAL BOSS: Golden Citadel (Top-Left) -->
      <g filter="url(#wmShadow)" transform="translate(145,128)">
        <ellipse cx="0" cy="36" rx="74" ry="26" fill="#c28d38" stroke="#fef08a" stroke-width="1.5" />
        <rect x="-48" y="-14" width="96" height="44" fill="#eab308" stroke="#713f12" stroke-width="1.5" />
        <polygon points="-54,-14 -38,-44 -22,-14" fill="#fde047" stroke="#713f12" stroke-width="1.5" />
        <polygon points="22,-14 38,-44 54,-14" fill="#fde047" stroke="#713f12" stroke-width="1.5" />
        <rect x="-18" y="-42" width="36" height="72" fill="#facc15" stroke="#713f12" stroke-width="1.5" />
        <polygon points="-24,-42 0,-78 24,-42" fill="#fef08a" stroke="#713f12" stroke-width="1.5" />
        <rect x="-8" y="8" width="16" height="22" rx="8" fill="#422006" />
      </g>

      <!-- DRUID BOSS: Stonehenge Forest Grove (Top-Right) -->
      <g filter="url(#wmShadow)" transform="translate(822,128)">
        <ellipse cx="0" cy="24" rx="78" ry="34" fill="#4d8b3b" stroke="#bbf7d0" stroke-width="2" />
        <rect x="-42" y="-12" width="12" height="30" rx="2" fill="#94a3b8" stroke="#334155" />
        <rect x="30" y="-12" width="12" height="30" rx="2" fill="#94a3b8" stroke="#334155" />
        <rect x="-16" y="-22" width="11" height="28" rx="2" fill="#cbd5e1" stroke="#334155" />
        <rect x="6" y="-22" width="11" height="28" rx="2" fill="#cbd5e1" stroke="#334155" />
        <rect x="-20" y="-28" width="42" height="8" rx="2" fill="#e2e8f0" stroke="#334155" />
        <circle cx="-46" cy="-24" r="18" fill="#22c55e" stroke="#14532d" stroke-width="1.5" />
        <circle cx="46" cy="-22" r="18" fill="#16a34a" stroke="#14532d" stroke-width="1.5" />
      </g>

      <!-- GORGONA BOSS: Ice Fortress (Bottom-Left) -->
      <g filter="url(#wmShadow)" transform="translate(215,422)">
        <ellipse cx="0" cy="28" rx="72" ry="26" fill="#bae6fd" stroke="#f0f9ff" stroke-width="2" />
        <rect x="-44" y="-10" width="88" height="36" fill="#38bdf8" stroke="#0c4a6e" stroke-width="1.5" />
        <polygon points="-48,-10 -34,-38 -20,-10" fill="#7dd3fc" stroke="#0c4a6e" stroke-width="1.5" />
        <polygon points="20,-10 34,-38 48,-10" fill="#7dd3fc" stroke="#0c4a6e" stroke-width="1.5" />
        <polygon points="-16,-10 0,-64 16,-10" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.5" />
        <rect x="-8" y="8" width="16" height="18" rx="7" fill="#082f49" />
      </g>

      <!-- VORTEX BOSS: Erupting Volcano (Bottom-Right) -->
      <g filter="url(#wmShadow)" transform="translate(856,424)">
        <polygon points="-78,34 -24,-34 24,-34 78,34" fill="#451a13" stroke="#1c0a07" stroke-width="2" />
        <polygon points="-48,34 -16,-34 10,-34 32,34" fill="#5c241b" />
        <ellipse cx="0" cy="-34" rx="24" ry="8" fill="#f97316" stroke="#fef08a" stroke-width="2" />
        <path d="M -8,-30 L -18,12 L -8,32 M 6,-30 L 22,18 L 14,34" fill="none" stroke="#fb923c" stroke-width="4" />
      </g>

      <!-- CENTER CITY: Pentagon Walled Citadel -->
      <g filter="url(#wmShadow)" transform="translate(495,305)">
        <polygon points="0,-68 68,-22 44,54 -44,54 -68,-22" fill="#94a3b8" stroke="#334155" stroke-width="3" />
        <polygon points="0,-56 56,-18 36,44 -36,44 -56,-18" fill="#cbd5e1" />
        <rect x="-26" y="-16" width="22" height="18" fill="#f8fafc" stroke="#475569" />
        <polygon points="-28,-16 -15,-28 -2,-16" fill="#ef4444" />
        <rect x="6" y="-12" width="22" height="18" fill="#f8fafc" stroke="#475569" />
        <polygon points="4,-12 17,-24 30,-12" fill="#3b82f6" />
        <rect x="-12" y="10" width="24" height="20" fill="#f8fafc" stroke="#475569" />
        <polygon points="-14,10 0,-4 14,10" fill="#22c55e" />
        <rect x="-56" y="42" width="112" height="22" rx="6" fill="#1e293b" stroke="#94a3b8" stroke-width="1.5" />
        <text x="0" y="57" fill="#f8fafc" font-size="12" font-weight="800" text-anchor="middle" letter-spacing="1">CITY</text>
      </g>

      <!-- BUFF LINK ARROWS TO FINAL BOSS -->
      <!-- Green: Druid -> Final Boss -->
      <line x1="735" y1="88" x2="238" y2="88" stroke="#22c55e" stroke-width="6" stroke-linecap="round"
        stroke-dasharray="${druidBroken ? '8,10' : '0'}" opacity="${druidBroken ? 0.35 : 0.95}" marker-end="url(#arrGreen)" />
      <text x="486" y="75" fill="#f8fafc" stroke="#0f172a" stroke-width="3" paint-order="stroke" font-size="14" font-weight="800" text-anchor="middle"
        text-decoration="${druidBroken ? 'line-through' : 'none'}">Defense +150% ${druidBroken ? '(SEVERED)' : ''}</text>

      <!-- Red: Vortex -> Final Boss -->
      <path d="M 812 365 Q 640 165 235 138" fill="none" stroke="#f43f5e" stroke-width="6" stroke-linecap="round"
        stroke-dasharray="${vortexBroken ? '8,10' : '0'}" opacity="${vortexBroken ? 0.35 : 0.95}" marker-end="url(#arrRed)" />
      <g transform="translate(715,275) rotate(36)">
        <text x="0" y="0" fill="#f8fafc" stroke="#0f172a" stroke-width="3" paint-order="stroke" font-size="14" font-weight="800" text-anchor="middle"
          text-decoration="${vortexBroken ? 'line-through' : 'none'}">Attack x5 ${vortexBroken ? '(SEVERED)' : ''}</text>
      </g>

      <!-- Blue: Gorgona -> Final Boss -->
      <line x1="186" y1="360" x2="154" y2="195" stroke="#38bdf8" stroke-width="6" stroke-linecap="round"
        stroke-dasharray="${gorgonaBroken ? '8,10' : '0'}" opacity="${gorgonaBroken ? 0.35 : 0.95}" marker-end="url(#arrBlue)" />
      <text x="235" y="282" fill="#f8fafc" stroke="#0f172a" stroke-width="3" paint-order="stroke" font-size="14" font-weight="800" text-anchor="middle"
        text-decoration="${gorgonaBroken ? 'line-through' : 'none'}">Attack Speed +200% ${gorgonaBroken ? '(SEVERED)' : ''}</text>
    </svg>
  `;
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
    const pal = PALETTE[n.branch];
    const leftPct = (n.x / 960) * 100;
    const topPct = (n.y / 540) * 100;

    if (n.kind === 'dungeon') {
      // Beveled octagonal stone pad matching the illustrated map
      const padBg = done ? pal.fill : unlocked ? '#cbd5e1' : '#64748b';
      const innerBg = done ? pal.rim : unlocked ? pal.fill : '#475569';
      return `<button type="button" data-map-node="${n.id}"
        title="${n.label}${done ? ' (Cleared)' : unlocked ? ' (Click to Enter)' : ' (Locked)'}"
        style="position:absolute;left:${leftPct}%;top:${topPct}%;transform:translate(-50%,-50%);
        width:44px;height:34px;clip-path:polygon(25% 0%,75% 0%,100% 35%,100% 65%,75% 100%,25% 100%,0% 65%,0% 35%);
        background:${padBg};border:none;padding:4px;cursor:${unlocked || done ? 'pointer' : 'not-allowed'};
        opacity:${unlocked || done ? 1 : 0.68};filter:drop-shadow(0 4px 3px rgba(0,0,0,0.65));">
        <span style="display:block;width:100%;height:100%;clip-path:polygon(25% 0%,75% 0%,100% 35%,100% 65%,75% 100%,25% 100%,0% 65%,0% 35%);
        background:${innerBg};"></span>
      </button>`;
    }

    // Boss banner plaque below each illustrated landmark
    const bannerTopPct = ((n.y + 46) / 540) * 100;
    return `<button type="button" data-map-node="${n.id}"
      title="${n.label}${done ? ' (Defeated)' : unlocked ? ' (Click to Challenge)' : ' (Clear Path First)'}"
      style="position:absolute;left:${leftPct}%;top:${bannerTopPct}%;transform:translate(-50%,-50%);
      padding:4px 12px;border-radius:6px;border:2px solid ${pal.rim};
      background:${done ? '#14532d' : pal.banner};color:#f8fafc;font:800 11.5px system-ui,sans-serif;
      letter-spacing:0.4px;white-space:nowrap;cursor:${unlocked || done ? 'pointer' : 'not-allowed'};
      opacity:${unlocked || done ? 1 : 0.72};box-shadow:0 4px 10px rgba(0,0,0,0.75);">
      ${n.label}${done ? ' ✓' : ''}
    </button>`;
  }).join('');

  modal.innerHTML = `
    <div style="background:#0f1420;border:1px solid #334155;border-radius:14px;padding:16px;width:min(980px,100%);box-shadow:0 20px 60px rgba(0,0,0,0.85);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <div>
          <h2 style="font-size:18px;color:#f8fafc;">Realm Expedition Map</h2>
          <div style="font-size:12px;color:#94a3b8;">Clear dungeons along each path to unlock the Bosses and sever their buffs to the Final Boss</div>
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" id="worldMapResetBtn" style="padding:6px 10px;font-size:11.5px;background:#1e293b;border:1px solid #475569;color:#cbd5e1;border-radius:7px;cursor:pointer;">Reset Progress</button>
          <button type="button" id="worldMapCloseBtn" style="padding:6px 12px;font-size:12px;background:#1e293b;border:1px solid #475569;color:#f8fafc;border-radius:7px;cursor:pointer;">✕ Close [M]</button>
        </div>
      </div>

      <div style="position:relative;width:100%;aspect-ratio:16/9;border:2px solid #334155;border-radius:10px;overflow:hidden;">
        ${buildLowPolyBackdropSvg(gorgonaBroken, vortexBroken, druidBroken)}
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
