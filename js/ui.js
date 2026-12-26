import { ELEMENT_COLORS } from './config.js';
import { state } from './state.js';
import { SPELLS, getSpellById } from './spells/spell-registry.js';
import { insertDummyPlayer, clearDummyPlayers } from './dummy-players.js';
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
    const hp = Math.max(0, Math.min(10, Math.round(localPlayer.hp ?? 10)));
    dom.hudHpFill.style.width = ((hp / 10) * 100) + '%';
    dom.hudHpText.textContent = hp + '/10';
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
