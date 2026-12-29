import { PLAYER_HIT_RADIUS } from '../config.js';
import { state } from '../state.js';
import {
  SCROLL_CATALOG, CATEGORY_DROP_RATES, getOverallDropPercent,
  rollWeightedScrollDrops, isScrollLearned, learnScrollItem
} from '../unlocks.js';
import { completeActiveSceneNode } from '../world-map.js';

const W = 960;
const H = 540;
const CHEST = { x: W / 2, y: H / 2 - 15, w: 68, h: 48 };
const OPEN_HOLD_SEC = 1.0;

const TIERS = {
  gold: { id: 'gold', name: 'Gold Chest', drops: 3, body: '#eab308', trim: '#fef08a', glow: 'rgba(250,204,21,0.32)' },
  silver: { id: 'silver', name: 'Silver Chest', drops: 2, body: '#94a3b8', trim: '#f1f5f9', glow: 'rgba(203,213,225,0.28)' },
  bronze: { id: 'bronze', name: 'Bronze Chest', drops: 1, body: '#b45309', trim: '#fdba74', glow: 'rgba(217,119,6,0.28)' }
};

const tr = {
  tier: TIERS.gold,
  opened: false,
  openAnim: 0,
  holdProgress: 0,
  fDownAt: 0,
  scrolls: Array.of(),
  activeScroll: null,
  lootListOpen: false,
  lastAt: 0
};

let modalEl = null;

function ensureModal() {
  if (modalEl) return modalEl;
  modalEl = document.createElement('div');
  modalEl.id = 'treasureRoomModal';
  modalEl.style.cssText = 'position:fixed;inset:0;z-index:72;display:none;place-items:center;padding:18px;background:rgba(6,9,16,0.85);backdrop-filter:blur(4px);';
  document.body.appendChild(modalEl);
  return modalEl;
}

export function closeTreasurePopups() {
  tr.activeScroll = null;
  tr.lootListOpen = false;
  if (modalEl) modalEl.style.display = 'none';
}

function openChestLootTablePopup() {
  tr.lootListOpen = true;
  tr.activeScroll = null;
  const modal = ensureModal();
  const groups = Array.of('Spell', 'Trajectory', 'Element');
  const sectionsHtml = groups.map((cat) => {
    const catPct = CATEGORY_DROP_RATES[cat];
    const items = SCROLL_CATALOG.filter((s) => s.category === cat);
    const rows = items.map((s) => {
      const learned = isScrollLearned(s);
      const overallPct = getOverallDropPercent(s);
      return `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 10px;background:#131826;border:1px solid ${learned ? '#22c55e55' : '#263047'};border-radius:7px;font-size:12px;">
        <span>${s.icon} <strong style="color:#f8fafc;">${s.title}</strong></span>
        <span style="display:flex;align-items:center;gap:10px;">
          <span style="color:#fbbf24;font-weight:700;">${overallPct}%</span>
          <span style="font-size:11px;font-weight:700;color:${learned ? '#4ade80' : '#94a3b8'};">${learned ? 'LEARNED ✓' : 'UNLEARNED'}</span>
        </span>
      </div>`;
    }).join('');
    return `<div style="margin-bottom:12px;">
      <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:800;color:#fbbf24;margin-bottom:5px;text-transform:uppercase;">
        <span>${cat}s</span>
        <span>Category Drop Chance: ${catPct}%</span>
      </div>
      <div style="display:grid;gap:5px;">${rows}</div>
    </div>`;
  }).join('');

  modal.innerHTML = `
    <div style="background:#181d2c;border:1px solid #334155;border-radius:12px;padding:18px;width:min(650px,100%);max-height:82vh;overflow-y:auto;box-shadow:0 18px 50px rgba(0,0,0,0.8);">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #283149;padding-bottom:10px;margin-bottom:12px;">
        <div>
          <h2 style="font-size:17px;color:${tr.tier.trim};">${tr.tier.name} — Loot Table (${tr.tier.drops} Scroll${tr.tier.drops > 1 ? 's' : ''})</h2>
          <div style="font-size:12px;color:#94a3b8;">Hold <b>[F]</b> for 1 second near the chest to open it</div>
        </div>
        <button type="button" id="trCloseLootBtn" style="padding:6px 12px;font-size:12px;">Close</button>
      </div>
      ${sectionsHtml}
    </div>
  `;
  modal.style.display = 'grid';
  modal.querySelector('#trCloseLootBtn').onclick = closeTreasurePopups;
}
function openScrollLearnPopup(dropObj) {
  tr.activeScroll = dropObj;
  tr.lootListOpen = false;
  const item = dropObj.item;
  const already = isScrollLearned(item);
  const modal = ensureModal();

  modal.innerHTML = `
    <div style="background:#181d2c;border:2px solid #eab308;border-radius:14px;padding:22px;width:min(460px,100%);box-shadow:0 20px 55px rgba(0,0,0,0.85);text-align:center;">
      <div style="font-size:38px;margin-bottom:8px;">${item.icon}</div>
      <div style="font-size:11px;font-weight:800;letter-spacing:1px;color:#fbbf24;text-transform:uppercase;margin-bottom:4px;">${item.category} Scroll</div>
      <h2 style="font-size:19px;color:#f8fafc;margin-bottom:10px;">${item.title}</h2>
      <p style="font-size:13px;color:#cbd5e1;line-height:1.5;margin-bottom:18px;">${item.desc}</p>
      <div style="display:flex;gap:10px;justify-content:center;">
        <button type="button" id="trLearnBtn" style="flex:1;padding:9px 14px;font-size:13px;font-weight:700;background:#16a34a;border-color:#4ade80;">
          ${already ? 'Already Learned (Consume)' : 'Learn'}
        </button>
        <button type="button" id="trCancelScrollBtn" style="flex:1;padding:9px 14px;font-size:13px;background:#1e293b;border-color:#475569;">
          Close
        </button>
      </div>
    </div>
  `;
  modal.style.display = 'grid';
  modal.querySelector('#trLearnBtn').onclick = () => {
    learnScrollItem(item);
    tr.scrolls = tr.scrolls.filter((s) => s.uid !== dropObj.uid);
    closeTreasurePopups();
  };
  modal.querySelector('#trCancelScrollBtn').onclick = closeTreasurePopups;
}

function spawnChestScrolls() {
  const chosen = rollWeightedScrollDrops(tr.tier.drops);
  const offsets = tr.tier.drops === 1
    ? Array.of({ dx: 0, dy: 68 })
    : tr.tier.drops === 2
      ? Array.of({ dx: -56, dy: 66 }, { dx: 56, dy: 66 })
      : Array.of({ dx: -72, dy: 62 }, { dx: 0, dy: 78 }, { dx: 72, dy: 62 });

  tr.scrolls = chosen.map((item, i) => ({
    uid: `scroll-${Date.now()}-${i}`,
    item,
    startX: CHEST.x,
    startY: CHEST.y,
    x: CHEST.x + offsets[i].dx,
    y: CHEST.y + offsets[i].dy,
    spawnAt: performance.now()
  }));
  completeActiveSceneNode('treasure-room');
}

window.addEventListener('keydown', (e) => {
  if (state.activeSceneId !== 'treasure-room' || state.menuOpen) return;
  if (e.code === 'Escape' && (tr.activeScroll || tr.lootListOpen)) {
    closeTreasurePopups();
    return;
  }
  if (e.code === 'KeyF' && !e.repeat) {
    if (tr.activeScroll || tr.lootListOpen) {
      closeTreasurePopups();
      return;
    }
    const local = state.players.get(state.myId);
    if (!local) return;

    // Check nearby dropped scroll first
    const nearScroll = tr.scrolls.find((s) => Math.hypot(local.x - s.x, local.y - s.y) <= 44);
    if (nearScroll) {
      openScrollLearnPopup(nearScroll);
      return;
    }

    // Near closed chest: start 1s hold timer (quick tap opens loot table popup)
    if (!tr.opened && Math.hypot(local.x - CHEST.x, local.y - CHEST.y) <= 78) {
      tr.fDownAt = performance.now();
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code !== 'KeyF' || tr.fDownAt <= 0) return;
  const heldMs = performance.now() - tr.fDownAt;
  tr.fDownAt = 0;
  tr.holdProgress = 0;
  if (state.activeSceneId === 'treasure-room' && !tr.opened && heldMs < 260) {
    openChestLootTablePopup();
  }
});
export const treasureRoomScene = {
  id: 'treasure-room',
  name: 'Treasure Room',
  folder: 'Rooms',
  width: W,
  height: H,
  useCamera: false,
  boss: null,
  targets: Array.of(),
  obstacles: Array.of({ x: CHEST.x, y: CHEST.y, radius: 34, kind: 'chest' }),

  getSpawnPoint(index = 0) {
    return { x: W / 2 - 40 + (index % 2) * 80, y: H - 105 };
  },

  onEnter(now = performance.now()) {
    const roll = Math.random();
    tr.tier = roll < 0.15 ? TIERS.gold : roll < 0.50 ? TIERS.silver : TIERS.bronze;
    tr.opened = false;
    tr.openAnim = 0;
    tr.holdProgress = 0;
    tr.fDownAt = 0;
    tr.scrolls = Array.of();
    tr.lastAt = now;
    closeTreasurePopups();
  },

  update(now) {
    if (state.activeSceneId !== 'treasure-room') {
      closeTreasurePopups();
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - (tr.lastAt || now)) / 1000));
    tr.lastAt = now;

    if (tr.opened && tr.openAnim < 1) {
      tr.openAnim = Math.min(1, tr.openAnim + dt * 3.2);
    }

    if (!tr.opened && tr.fDownAt > 0) {
      const local = state.players.get(state.myId);
      if (local && Math.hypot(local.x - CHEST.x, local.y - CHEST.y) <= 84) {
        tr.holdProgress = Math.min(1, (now - tr.fDownAt) / (OPEN_HOLD_SEC * 1000));
        if (tr.holdProgress >= 1) {
          tr.opened = true;
          tr.fDownAt = 0;
          spawnChestScrolls();
        }
      } else {
        tr.fDownAt = 0;
        tr.holdProgress = 0;
      }
    }
  },

  drawFloor(ctx, now = performance.now()) {
    ctx.fillStyle = '#14131c';
    ctx.fillRect(0, 0, W, H);

    // Ornate golden carpet
    ctx.fillStyle = '#2a1824';
    ctx.fillRect(190, 95, W - 380, H - 190);
    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = 3;
    ctx.strokeRect(190, 95, W - 380, H - 190);

    // Chest aura & base
    ctx.save();
    ctx.beginPath();
    ctx.arc(CHEST.x, CHEST.y, 58, 0, Math.PI * 2);
    ctx.fillStyle = tr.tier.glow;
    ctx.fill();

    ctx.fillStyle = tr.tier.body;
    ctx.strokeStyle = tr.tier.trim;
    ctx.lineWidth = 3;
    ctx.fillRect(CHEST.x - CHEST.w / 2, CHEST.y - CHEST.h / 2 + 8, CHEST.w, CHEST.h - 8);
    ctx.strokeRect(CHEST.x - CHEST.w / 2, CHEST.y - CHEST.h / 2 + 8, CHEST.w, CHEST.h - 8);

    // Animated chest lid
    const lidLift = tr.openAnim * 18;
    ctx.fillStyle = tr.tier.trim;
    ctx.fillRect(CHEST.x - CHEST.w / 2 - 2, CHEST.y - CHEST.h / 2 - lidLift, CHEST.w + 4, 14);
    ctx.strokeRect(CHEST.x - CHEST.w / 2 - 2, CHEST.y - CHEST.h / 2 - lidLift, CHEST.w + 4, 14);

    // Hold [F] progress ring
    if (!tr.opened && tr.holdProgress > 0) {
      ctx.beginPath();
      ctx.arc(CHEST.x, CHEST.y, 46, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * tr.holdProgress);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    const local = state.players.get(state.myId);
    if (!tr.opened && local && Math.hypot(local.x - CHEST.x, local.y - CHEST.y) <= 84) {
      ctx.fillStyle = '#fef08a';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Hold [F] 1s to Open  •  Tap [F] for Loot List', CHEST.x, CHEST.y - 46);
    }
    ctx.restore();

    // Dropped scrolls on the ground
    for (const s of tr.scrolls) {
      const t = Math.min(1, (now - s.spawnAt) / 320);
      const sx = s.startX + (s.x - s.startX) * t;
      const sy = s.startY + (s.y - s.startY) * t - Math.sin(t * Math.PI) * 26;

      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, 20, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
      ctx.fill();

      ctx.fillStyle = '#fef3c7';
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2;
      ctx.fillRect(sx - 13, sy - 9, 26, 18);
      ctx.strokeRect(sx - 13, sy - 9, 26, 18);

      ctx.fillStyle = '#fef08a';
      ctx.font = '700 10.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(s.item.title, sx, sy + 24);

      if (local && Math.hypot(local.x - sx, local.y - sy) <= 44) {
        ctx.fillStyle = '#4ade80';
        ctx.fillText('Press [F] to Inspect', sx, sy - 16);
      }
      ctx.restore();
    }
  },

  drawHud(ctx) {
    ctx.fillStyle = tr.tier.trim;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`ROOMS / TREASURE ROOM  •  ${tr.tier.name} (${tr.tier.drops} Scroll${tr.tier.drops > 1 ? 's' : ''})`, 18, 14);
  },

  serialize() { return {}; },
  sync() {}
};
