import { state } from './state.js';
import {
  DRUID_TREE_NODES, DRUID_NODE_MAP, getNodeAncestors, getNodeDescendants
} from './bosses/druid-tree.js';
import { druidBoss } from './scenes/druid-scene.js';
import { applyDruidTreeSelection } from './bosses/druid.js';
import { send, changeScene } from './network.js';
import { dom } from './ui-dom.js';

let draftDruidNodes = new Set();
try {
  const saved = JSON.parse(localStorage.getItem('ea_druid_nodes') || '[]');
  if (Array.isArray(saved)) draftDruidNodes = new Set(saved);
} catch {}
applyDruidTreeSelection(druidBoss, Array.from(draftDruidNodes));

let hoveredDruidNodeId = null;
const treeView = { zoom: 1, panX: 0, panY: 0, dragging: false, moved: false, lastX: 0, lastY: 0, fullscreen: false };
const clampZoom = (z) => Math.max(0.55, Math.min(2.4, z));

export function syncDraftNodesFromBoss() {
  if (state.hostConn) draftDruidNodes = new Set(druidBoss.upgrades.selectedIds);
}

export function renderDruidSkills() {
  if (!dom.druidSkillList) return;
  dom.druidSkillList.replaceChildren();
  const sel = draftDruidNodes;
  const thornDelay = (0.7 - (sel.has('root_delay') ? 0.1 : 0)).toFixed(1);
  const thornCd = Math.max(0.3, 2.0 - (sel.has('root_cd_1') ? 0.2 : 0) - (sel.has('root_cd_2') ? 0.2 : 0) - (sel.has('root_cd_bot') ? 0.2 : 0)).toFixed(1);
  const thornCount = 1 + (sel.has('root_count_1') ? 1 : 0) + (sel.has('root_count_2') ? 2 : 0);
  const rootsCount = 1 + (sel.has('line_count_top') ? 1 : 0) + (sel.has('line_count_mid') ? 1 : 0);
  const rootsCd = Math.max(3.0, 10.0 - (sel.has('line_cd_mid_1') ? 1.0 : 0) - (sel.has('line_cd_mid_2') ? 2.0 : 0) - (sel.has('line_cd_bot') ? 1.0 : 0)).toFixed(1);
  const targetText = sel.has('ai_weakest') ? 'weakest player' : 'closest player';

  const items = [
    {
      name: 'Thorn' + (thornCount > 1 ? ' (x' + thornCount + ')' : ''),
      badge: 'Earth • CD ' + thornCd + 's',
      upgraded: sel.has('root_delay') || sel.has('root_cd_1') || sel.has('root_cd_2') || sel.has('root_cd_bot') || sel.has('root_count_1') || sel.has('root_count_2') || sel.has('aim_root') || sel.has('ai_weakest'),
      desc: 'Spawns ' + thornCount + ' Earth AoE' + (thornCount > 1 ? 's' : '') + ' (' + (sel.has('aim_root') ? 'leads moving' : 'at') + ' ' + targetText + '). Delay ' + thornDelay + 's, then pulses every 0.5s for 1.5s (1 dmg/pulse).'
    },
    {
      name: 'Roots' + (rootsCount > 1 ? ' (x' + rootsCount + ')' : ''),
      badge: 'Earth • CD ' + rootsCd + 's',
      upgraded: sel.has('aim_line') || sel.has('ai_weakest') || rootsCount > 1 || rootsCd !== '10.0',
      desc: 'Fires ' + rootsCount + ' narrow line' + (rootsCount > 1 ? 's' : '') + ' (' + (sel.has('aim_line') ? 'predicts' : 'aims at') + ' ' + targetText + ') that strikes in 1.0s for 2 dmg and 1.2s stun.'
    }
  ];
  if (sel.has('skill_seed')) items.push({ name: 'Heal Seed', badge: 'Nature • CD 12.0s', upgraded: true, desc: 'Plants a seed on the Druid that heals 10 HP after 2.0s.' });
  if (sel.has('elem_bark')) items.push({ name: 'Fire Weakness', badge: 'Passive', upgraded: true, desc: 'Immune to Water & Earth damage; takes 2x Fire damage.' });
  if (sel.has('ai_evade')) items.push({ name: 'Dodge', badge: 'Passive', upgraded: true, desc: 'Boss sidesteps, advances, or retreats to dodge spells.' });
  for (const id of ['ult_prison', 'ult_shockwave', 'ult_bullet_hell', 'ult_cage']) {
    const node = sel.has(id) ? DRUID_NODE_MAP.get(id) : null;
    if (node) items.push({ name: node.title, badge: 'ULTIMATE', upgraded: true, desc: node.desc });
  }
  for (const item of items) {
    const card = document.createElement('div');
    card.className = 'druid-skill-item';
    if (item.upgraded) card.style.borderColor = '#4ade80';
    card.innerHTML = '<div class="druid-skill-top"><strong>' + item.name + '</strong><span class="spell-tag">' + item.badge + '</span></div><p>' + item.desc + '</p>';
    dom.druidSkillList.appendChild(card);
  }
}


function drawTreeCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0 && (canvas.width !== Math.round(rect.width) || canvas.height !== Math.round(rect.height))) {
    canvas.width = Math.round(rect.width);
    canvas.height = Math.round(rect.height);
  }
  const c = canvas.getContext('2d');
  c.clearRect(0, 0, canvas.width, canvas.height);

  const scale = Math.min(canvas.width / 840, canvas.height / 470) * treeView.zoom;
  const ox = (canvas.width - 840 * scale) / 2 + treeView.panX;
  const oy = (canvas.height - 470 * scale) / 2 + treeView.panY;

  c.save();
  c.translate(ox, oy);
  c.scale(scale, scale);

  for (const node of DRUID_TREE_NODES) {
    for (const parentId of node.parents) {
      const p = DRUID_NODE_MAP.get(parentId);
      if (!p) continue;
      const both = draftDruidNodes.has(node.id) && draftDruidNodes.has(p.id);
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(node.x, node.y);
      c.strokeStyle = both ? '#4ade80' : (node.tier === 3 ? '#7dd3fc' : '#94a3b8');
      c.lineWidth = both ? 4.5 : 3; c.lineCap = 'round'; c.stroke();
    }
  }
  for (const node of DRUID_TREE_NODES) {
    const selected = draftDruidNodes.has(node.id);
    const hovered = hoveredDruidNodeId === node.id;
    const stroke = node.tier === 1 ? '#94a3b8' : node.tier === 2 ? '#7dd3fc' : '#22c55e';
    const fill = node.tier === 1 ? '#1e293b' : node.tier === 2 ? '#0c4a6e' : '#14532d';

    c.beginPath(); c.arc(node.x, node.y, node.r, 0, Math.PI * 2);
    c.fillStyle = selected ? fill : (hovered ? '#1e293b' : '#0f172a'); c.fill();
    c.strokeStyle = selected ? '#facc15' : (hovered ? '#f8fafc' : stroke);
    c.lineWidth = selected || hovered ? 4 : 3; c.stroke();

    const lines = (node.shortLabel || '').split('\n');
    c.fillStyle = selected ? '#fef08a' : '#f8fafc';
    c.font = '700 10px system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (lines.length === 2) { c.fillText(lines[0], node.x, node.y - 6); c.fillText(lines[1], node.x, node.y + 6); }
    else c.fillText(lines[0] || '', node.x, node.y);
  }
  c.restore();
}
export function renderDruidTree() {
  if (!dom.druidTreeWrap) return;
  let canvas = dom.druidTreeWrap.querySelector('canvas');
  if (!canvas) {
    dom.druidTreeWrap.replaceChildren();
    const bar = document.createElement('div');
    bar.className = 'druid-tree-overlay-bar';
    bar.innerHTML = '<button type="button" class="druid-tree-tool-btn" data-act="out">−</button><span class="cat-count-badge" data-zoom>100%</span><button type="button" class="druid-tree-tool-btn" data-act="in">+</button><button type="button" class="druid-tree-tool-btn" data-act="fit">Fit</button><button type="button" class="druid-tree-tool-btn" data-act="full">⛶ Fullscreen</button>';
    canvas = document.createElement('canvas');
    canvas.className = 'druid-tree-svg';
    canvas.style.cursor = 'grab';

    const syncZoom = () => { const b = bar.querySelector('[data-zoom]'); if (b) b.textContent = Math.round(treeView.zoom * 100) + '%'; };
    const hitNode = (e) => {
      const r = canvas.getBoundingClientRect();
      const scale = Math.min(canvas.width / 840, canvas.height / 470) * treeView.zoom;
      const wx = ((e.clientX - r.left) - ((canvas.width - 840 * scale) / 2 + treeView.panX)) / scale;
      const wy = ((e.clientY - r.top) - ((canvas.height - 470 * scale) / 2 + treeView.panY)) / scale;
      return DRUID_TREE_NODES.find((n) => Math.hypot(wx - n.x, wy - n.y) <= n.r + 4) || null;
    };

    bar.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      if (act === 'in') treeView.zoom = clampZoom(treeView.zoom + 0.25);
      else if (act === 'out') treeView.zoom = clampZoom(treeView.zoom - 0.25);
      else if (act === 'fit') { treeView.zoom = 1; treeView.panX = 0; treeView.panY = 0; }
      else if (act === 'full') {
        treeView.fullscreen = !treeView.fullscreen;
        dom.druidTreeWrap.classList.toggle('is-fullscreen', treeView.fullscreen);
        e.target.textContent = treeView.fullscreen ? '✕ Exit' : '⛶ Fullscreen';
      }
      syncZoom(); drawTreeCanvas(canvas);
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const prev = treeView.zoom;
      const next = clampZoom(prev + (e.deltaY > 0 ? -0.18 : 0.18));
      if (next === prev) return;
      const r = canvas.getBoundingClientRect();
      const mx = e.clientX - r.left - canvas.width / 2;
      const my = e.clientY - r.top - canvas.height / 2;
      treeView.panX = mx - (mx - treeView.panX) * (next / prev);
      treeView.panY = my - (my - treeView.panY) * (next / prev);
      treeView.zoom = next; syncZoom(); drawTreeCanvas(canvas);
    }, { passive: false });

    canvas.addEventListener('pointerdown', (e) => { if (e.button === 0) { treeView.dragging = true; treeView.moved = false; treeView.lastX = e.clientX; treeView.lastY = e.clientY; canvas.style.cursor = 'grabbing'; canvas.setPointerCapture?.(e.pointerId); } });
    canvas.addEventListener('pointermove', (e) => {
      if (treeView.dragging) {
        const dx = e.clientX - treeView.lastX; const dy = e.clientY - treeView.lastY;
        if (Math.hypot(dx, dy) > 3) treeView.moved = true;
        treeView.panX += dx; treeView.panY += dy; treeView.lastX = e.clientX; treeView.lastY = e.clientY;
        drawTreeCanvas(canvas); return;
      }
      const hit = hitNode(e); const nextId = hit ? hit.id : null; canvas.style.cursor = hit ? 'pointer' : 'grab';
      if (nextId !== hoveredDruidNodeId) { hoveredDruidNodeId = nextId; if (hit && dom.druidNodeInspector) dom.druidNodeInspector.innerHTML = '<strong>' + hit.title + ':</strong> ' + hit.desc; drawTreeCanvas(canvas); }
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!treeView.dragging) return;
      treeView.dragging = false; canvas.style.cursor = 'grab';
      if (treeView.moved) return;
      const hit = hitNode(e); if (!hit) return;
      if (draftDruidNodes.has(hit.id)) { draftDruidNodes.delete(hit.id); for (const d of getNodeDescendants(hit.id)) draftDruidNodes.delete(d); }
      else { draftDruidNodes.add(hit.id); for (const a of getNodeAncestors(hit.id)) draftDruidNodes.add(a); }
      if (dom.druidNodeInspector) dom.druidNodeInspector.innerHTML = '<strong>' + hit.title + ':</strong> ' + hit.desc;
      if (dom.druidTreeCount) dom.druidTreeCount.textContent = draftDruidNodes.size + ' SELECTED';
      renderDruidSkills(); drawTreeCanvas(canvas);
    });
    dom.druidTreeWrap.append(bar, canvas);
  }
  if (dom.druidTreeCount) dom.druidTreeCount.textContent = draftDruidNodes.size + ' SELECTED';
  renderDruidSkills();
  requestAnimationFrame(() => drawTreeCanvas(canvas));
}

export function wireDruidTreeButtons(onSettingsSaved, setMenuOpen) {
  dom.bossTreeResetBtn?.addEventListener('click', () => {
    draftDruidNodes.clear(); renderDruidTree();
    if (dom.druidNodeInspector) dom.druidNodeInspector.textContent = 'Selection cleared. Click Apply to reset the Druid.';
  });
  dom.bossTreeApplyBtn?.addEventListener('click', () => {
    const chosen = Array.from(draftDruidNodes);
    localStorage.setItem('ea_druid_nodes', JSON.stringify(chosen));
    if (state.hostConn) send(state.hostConn, { type: 'druid-tree', selectedIds: chosen });
    else { applyDruidTreeSelection(druidBoss, chosen); if (onSettingsSaved) onSettingsSaved(); }
    setMenuOpen(false);
  });

  const playBossBtn = document.getElementById('playAsDruidBtn');
  playBossBtn?.addEventListener('click', () => {
    const chosen = Array.from(draftDruidNodes);
    localStorage.setItem('ea_druid_nodes', JSON.stringify(chosen));

    const enabling = !state.playingAsDruid;
    state.playingAsDruid = enabling;
    playBossBtn.textContent = enabling ? 'Stop Playing as Boss' : 'Play as Boss';

    if (state.hostConn) {
      send(state.hostConn, { type: 'druid-tree', selectedIds: chosen });
      send(state.hostConn, { type: 'druid-play', active: enabling });
    } else {
      if (enabling && state.activeSceneId !== 'druid') changeScene('druid');
      applyDruidTreeSelection(druidBoss, chosen);
      druidBoss.playerControllerId = enabling ? state.myId : null;
      if (onSettingsSaved) onSettingsSaved();
    }
    setMenuOpen(false);
  });
}
