import { ELEMENT_COLORS } from './config.js';
import { state } from './state.js';
import { SPELLS, getSpellById } from './spells/spell-registry.js';
import { insertDummyPlayer, clearDummyPlayers } from './dummy-players.js';
import { druidBoss } from './scenes/druid-scene.js';
import {
  dom, SLOT_LABELS, applySpellIcon, setOnSceneSelect, setStatus,
  getConnectionMode, setConnectionMode, setNetworkUiLocked,
  setSceneExplorerVisible, setSceneExplorerCollapsed, fitArena,
  setElementSelectionLocked, isElementSelectionLocked,
  renderSceneExplorer, updateDummyControlsUi
} from './ui-dom.js';
import {
  draftBindings, resetDraftBindings, setDraftBindingSlot,
  renderColorSwatches, renderMouseSlots, openGrimoireForSlot,
  closeGrimoire, renderGrimoireBody, openDummyModal, closeDummyModal
} from './ui-grimoire.js';
import {
  syncDraftNodesFromBoss, renderDruidSkills, renderDruidTree, wireDruidTreeButtons
} from './ui-tree.js';

export {
  dom, setOnSceneSelect, setStatus, getConnectionMode, setConnectionMode,
  setNetworkUiLocked, setSceneExplorerVisible, setSceneExplorerCollapsed,
  fitArena, setElementSelectionLocked, renderSceneExplorer, updateDummyControlsUi
};

let lastDruidHudHtml = '';
let cachedNormalHudHtml = '';

export function getDruidSkillSlots() {
  const upg = druidBoss.upgrades;
  const slots = [
    { key: '1', mouse: 'LMB', skillId: 'thorn', icon: '🌿', name: 'Thorn', cd: upg.rootCooldownMs, last: druidBoss.lastRootTime },
    { key: '2', mouse: 'RMB', skillId: 'roots', icon: '🪵', name: 'Roots', cd: upg.lineCooldownMs, last: druidBoss.lastLineTime }
  ];
  let nextKey = 3;
  if (upg.hasSeedSpell) slots.push({ key: String(nextKey++), skillId: 'seed', icon: '🌱', name: 'Heal Seed', cd: 12000, last: druidBoss.lastSeedTime });
  if (upg.hasUltShockwave) slots.push({ key: String(nextKey++), skillId: 'shockwave', icon: '💥', name: 'ULT Push', cd: 20000, last: druidBoss.lastShockwaveTime });
  if (upg.hasUltCage) slots.push({ key: String(nextKey++), skillId: 'cage', icon: '🕸️', name: 'ULT Cage', cd: 20000, last: druidBoss.lastCageTime });
  if (upg.hasUltPrison) slots.push({ key: String(nextKey++), skillId: 'prison', icon: '🪨', name: 'ULT Prison', cd: 24000, last: druidBoss.lastPrisonTime });
  return slots;
}

export function renderDruidHud(now = performance.now()) {
  const row = document.getElementById('hudSpellRow');
  const powerCols = document.getElementById('elementalPowerColumns');
  if (!row) return;
  if (!cachedNormalHudHtml) cachedNormalHudHtml = row.innerHTML;
  if (powerCols) powerCols.style.display = 'none';

  if (dom.hudHpFill && dom.hudHpText) {
    const hp = Math.max(0, Math.ceil(druidBoss.hp));
    dom.hudHpFill.style.width = ((hp / druidBoss.maxHp) * 100) + '%';
    dom.hudHpFill.style.backgroundColor = '#22c55e';
    dom.hudHpText.textContent = hp + ' / ' + druidBoss.maxHp + ' HP (DRUID)';
  }

  const slots = getDruidSkillSlots();
  const html = slots.map((s) => {
    const rem = Math.max(0, (s.last + s.cd - now) / 1000);
    const label = s.mouse ? s.key + '/' + s.mouse : s.key;
    return `<div class="hud-slot-wrap" title="${s.name} (${label})"><div class="hud-spell-box" style="position:relative;border-color:#4ade80;background:#14532d44;opacity:${rem > 0 ? 0.55 : 1}"><span class="hud-spell-icon" style="color:#4ade80">${s.icon}</span><span style="position:absolute;top:2px;left:4px;font:800 9px system-ui;color:#fef08a">${label}</span>${rem > 0 ? `<span style="position:absolute;inset:0;display:grid;place-items:center;background:rgba(0,0,0,0.68);font:800 12px system-ui;color:#fff">${rem.toFixed(1)}s</span>` : ''}</div></div>`;
  }).join('');
  if (html !== lastDruidHudHtml) { row.innerHTML = html; lastDruidHudHtml = html; }
}

export function setMenuOpen(open) {
  state.menuOpen = Boolean(open);
  if (state.menuOpen) { state.keys.clear(); resetDraftBindings(false); }
  else closeGrimoire();
  if (dom.gameMenu) dom.gameMenu.hidden = !state.menuOpen;
  if (dom.menuBtn) dom.menuBtn.setAttribute('aria-expanded', String(state.menuOpen));
  if (!state.menuOpen && dom.canvas) dom.canvas.focus();
}

export function selectElement(element) {
  if (isElementSelectionLocked() || !Object.hasOwn(ELEMENT_COLORS, element)) return;
  const changed = state.selectedElement !== element;
  state.selectedElement = element;
  if (changed) state.elementFlash = { element, startTime: performance.now() };
  const player = state.players.get(state.myId);
  if (player) { player.chargeElement = element; player.beamElement = element; }
  renderBottomHud();
}

export function setLastUsedSlot(slot) {
  if (!Object.hasOwn(SLOT_LABELS, slot)) return;
  state.lastUsedSlot = slot;
  renderBottomHud();
}

export function cycleLastUsedSlotSpell(dir = 1) {
  const slot = Object.hasOwn(SLOT_LABELS, state.lastUsedSlot) ? state.lastUsedSlot : 'lmb';
  const idx = SPELLS.findIndex((s) => s.id === state.spellBindings[slot]);
  const nextSpell = SPELLS[((idx === -1 ? 0 : idx) + dir + SPELLS.length) % SPELLS.length];
  if (!nextSpell) return;
  state.spellBindings[slot] = nextSpell.id;
  setDraftBindingSlot(slot, nextSpell.id);
  localStorage.setItem('ea_spell_bindings', JSON.stringify(state.spellBindings));
  renderMouseSlots(); renderBottomHud();
}

export function renderBottomHud() {
  if (state.playingAsDruid && state.activeSceneId === 'druid') { renderDruidHud(); return; }
  const row = document.getElementById('hudSpellRow');
  if (row && lastDruidHudHtml && cachedNormalHudHtml) {
    row.innerHTML = cachedNormalHudHtml;
    lastDruidHudHtml = '';
  }
  const color = ELEMENT_COLORS[state.selectedElement] || '#ef4444';
  for (const wrap of document.querySelectorAll('.hud-slot-wrap')) {
    const slot = wrap.dataset.hudSlot;
    const spell = getSpellById(state.spellBindings[slot]);
    const isActive = state.lastUsedSlot === slot;
    wrap.classList.toggle('is-active', isActive);
    const box = wrap.querySelector('.hud-spell-box');
    if (box) { box.style.borderColor = color; box.style.color = color; box.style.backgroundColor = color + '22'; box.style.boxShadow = isActive ? '0 0 12px ' + color + '66' : '0 0 6px ' + color + '33'; }
    const iconEl = wrap.querySelector('[data-hud-icon]');
    if (iconEl) { iconEl.style.color = color; applySpellIcon(iconEl, spell); }
    for (const btn of wrap.querySelectorAll('.hud-cycle-btn')) btn.hidden = !isActive;
  }
  const localPlayer = state.players.get(state.myId);
  if (localPlayer && dom.hudHpFill && dom.hudHpText) {
    const maxHp = localPlayer.maxHp || 100;
    const hp = Math.max(0, Math.min(maxHp, Math.round(localPlayer.hp ?? maxHp)));
    dom.hudHpFill.style.width = ((hp / maxHp) * 100) + '%';
    dom.hudHpFill.style.backgroundColor = '';
    dom.hudHpText.textContent = hp + '/' + maxHp;
  }
}

function selectMenuTab(tabName) {
  for (const t of [
    { id: 'connection', btn: dom.tabConnectionBtn, panel: dom.panelConnection },
    { id: 'settings', btn: dom.tabSettingsBtn, panel: dom.panelSettings },
    { id: 'boss', btn: dom.tabBossSettingsBtn, panel: dom.panelBossSettings }
  ]) {
    const active = t.id === tabName;
    t.btn?.setAttribute('aria-selected', String(active));
    if (t.panel) t.panel.hidden = !active;
  }
}

function wireFolderToggle(folderBtn, listEl) {
  folderBtn?.addEventListener('click', () => {
    const expanded = folderBtn.getAttribute('aria-expanded') !== 'false';
    folderBtn.setAttribute('aria-expanded', String(!expanded));
    if (listEl) listEl.hidden = expanded;
  });
}

export function initUiEvents(onHostOrJoin, onSettingsSaved) {
  dom.menuBtn?.addEventListener('click', () => setMenuOpen(!state.menuOpen));
  dom.closeMenuBtn?.addEventListener('click', () => setMenuOpen(false));
  dom.gameMenu?.addEventListener('click', (e) => { if (e.target === dom.gameMenu) setMenuOpen(false); });
  dom.tabConnectionBtn?.addEventListener('click', () => selectMenuTab('connection'));
  dom.tabSettingsBtn?.addEventListener('click', () => { selectMenuTab('settings'); resetDraftBindings(false); });
  dom.tabBossSettingsBtn?.addEventListener('click', () => { selectMenuTab('boss'); syncDraftNodesFromBoss(); renderDruidTree(); });
  for (const slotBtn of document.querySelectorAll('.mouse-slot')) slotBtn.addEventListener('click', () => openGrimoireForSlot(slotBtn.dataset.slot));
  for (const cycleBtn of document.querySelectorAll('.hud-cycle-btn')) cycleBtn.addEventListener('click', () => cycleLastUsedSlotSpell(Number(cycleBtn.dataset.cycleDir) || 1));
  dom.grimoireCloseBtn?.addEventListener('click', closeGrimoire);
  dom.grimoireSearchInput?.addEventListener('input', renderGrimoireBody);
  dom.resetBindingsBtn?.addEventListener('click', () => resetDraftBindings(true));
  dom.settingsOkBtn?.addEventListener('click', () => { state.spellBindings = { ...draftBindings }; localStorage.setItem('ea_spell_bindings', JSON.stringify(state.spellBindings)); renderBottomHud(); if (onSettingsSaved) onSettingsSaved(); setMenuOpen(false); });
  dom.settingsCancelBtn?.addEventListener('click', () => { resetDraftBindings(false); setMenuOpen(false); });
  wireDruidTreeButtons(onSettingsSaved, setMenuOpen);

  if (dom.playerNameInput) { dom.playerNameInput.value = state.playerName; dom.playerNameInput.addEventListener('input', () => { state.playerName = dom.playerNameInput.value.trim().slice(0, 16); localStorage.setItem('ea_player_name', state.playerName); const localPlayer = state.players.get(state.myId); if (localPlayer) localPlayer.name = state.playerName; }); }
  dom.modeP2pBtn?.addEventListener('click', () => setConnectionMode('p2p'));
  dom.modeTurnBtn?.addEventListener('click', () => setConnectionMode('turn'));
  setConnectionMode(getConnectionMode());
  if (dom.joinInput) dom.joinInput.value = localStorage.getItem('ea_room_code') || 'Arena1';
if (dom.turnUserInput) { dom.turnUserInput.value = localStorage.getItem('ea_turn_user') || ''; dom.turnUserInput.addEventListener('input', () => localStorage.setItem('ea_turn_user', dom.turnUserInput.value.trim())); }
if (dom.turnPassInput) { dom.turnPassInput.value = localStorage.getItem('ea_turn_pass') || ''; dom.turnPassInput.addEventListener('input', () => localStorage.setItem('ea_turn_pass', dom.turnPassInput.value.trim())); }
dom.hostJoinBtn?.addEventListener('click', onHostOrJoin);
dom.joinInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') onHostOrJoin(); });
wireFolderToggle(dom.bossesFolder, dom.bossesScenes);
wireFolderToggle(dom.roomsFolder, dom.roomsScenes);
dom.sceneSearch?.addEventListener('input', renderSceneExplorer);
dom.scenePanelBtn?.addEventListener('click', () => setSceneExplorerVisible(Boolean(dom.featureExplorer?.hidden)));
dom.insertDummyBtn?.addEventListener('click', openDummyModal);
dom.clearDummiesBtn?.addEventListener('click', () => { clearDummyPlayers(); updateDummyControlsUi(); });
dom.dummyCloseBtn?.addEventListener('click', closeDummyModal);
dom.dummyCancelBtn?.addEventListener('click', closeDummyModal);
dom.dummyConfirmBtn?.addEventListener('click', () => { insertDummyPlayer({ spellId: dom.dummySpellSelect?.value || 'elemental-projectile', element: dom.dummyElementSelect?.value || 'water', intervalMs: Number(dom.dummyIntervalSelect?.value) || 1500, aimMode: dom.dummyAimSelect?.value || 'player' }); closeDummyModal(); updateDummyControlsUi(); });
renderDruidSkills(); renderDruidTree(); renderColorSwatches(); renderMouseSlots(); selectElement(state.selectedElement); renderBottomHud(); updateDummyControlsUi();
}