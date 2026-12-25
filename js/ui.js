import { CANVAS_WIDTH, CANVAS_HEIGHT, ELEMENT_COLORS, PLAYER_COLORS } from './config.js';
import { state } from './state.js';
import { SCENES, getActiveScene } from './scenes/scene-manager.js';
import { SPELLS, DEFAULT_BINDINGS, getSpellById } from './spells/spell-registry.js';
import { insertDummyPlayer, clearDummyPlayers, hasDummyPlayers } from './dummy-players.js';

export const dom = {
  arenaStage: document.getElementById('arenaStage'),
  canvas: document.getElementById('gameCanvas'),
  featureExplorer: document.getElementById('featureExplorer'),
  sceneSearch: document.getElementById('sceneSearch'),
  bossesFolder: document.getElementById('bossesFolder'),
  bossesScenes: document.getElementById('bossesScenes'),
  roomsFolder: document.getElementById('roomsFolder'),
  roomsScenes: document.getElementById('roomsScenes'),
  insertDummyBtn: document.getElementById('insertDummyBtn'),
  clearDummiesBtn: document.getElementById('clearDummiesBtn'),
  bottomHud: document.getElementById('bottomHud'),
  hudHpFill: document.getElementById('hudHpFill'),
  hudHpText: document.getElementById('hudHpText'),
  scenePanelBtn: document.getElementById('scenePanelBtn'),
  menuBtn: document.getElementById('menuBtn'),
  gameMenu: document.getElementById('gameMenu'),
  closeMenuBtn: document.getElementById('closeMenuBtn'),
  tabConnectionBtn: document.getElementById('tabConnectionBtn'),
  tabSettingsBtn: document.getElementById('tabSettingsBtn'),
  panelConnection: document.getElementById('panelConnection'),
  panelSettings: document.getElementById('panelSettings'),
  playerNameInput: document.getElementById('playerNameInput'),
  playerColorPicker: document.getElementById('playerColorPicker'),
  joinInput: document.getElementById('joinInput'),
  modeP2pBtn: document.getElementById('modeP2pBtn'),
  modeTurnBtn: document.getElementById('modeTurnBtn'),
  turnUserRow: document.getElementById('turnUserRow'),
  turnPassRow: document.getElementById('turnPassRow'),
  turnUserInput: document.getElementById('turnUserInput'),
  turnPassInput: document.getElementById('turnPassInput'),
  statusText: document.getElementById('status'),
  hostJoinBtn: document.getElementById('hostOrJoinBtn'),
  resetBindingsBtn: document.getElementById('resetBindingsBtn'),
  settingsOkBtn: document.getElementById('settingsOkBtn'),
  settingsCancelBtn: document.getElementById('settingsCancelBtn'),
  spellGrimoire: document.getElementById('spellGrimoire'),
  grimoireTargetLabel: document.getElementById('grimoireTargetLabel'),
  grimoireCloseBtn: document.getElementById('grimoireCloseBtn'),
  grimoireSearchInput: document.getElementById('grimoireSearchInput'),
  grimoireCategorySelect: document.getElementById('grimoireCategorySelect'),
  grimoireExpandAllBtn: document.getElementById('grimoireExpandAllBtn'),
  grimoireCollapseAllBtn: document.getElementById('grimoireCollapseAllBtn'),
  grimoireBody: document.getElementById('grimoireBody'),
  dummyModal: document.getElementById('dummyModal'),
  dummyCloseBtn: document.getElementById('dummyCloseBtn'),
  dummyElementSelect: document.getElementById('dummyElementSelect'),
  dummySpellSelect: document.getElementById('dummySpellSelect'),
  dummyIntervalSelect: document.getElementById('dummyIntervalSelect'),
  dummyAimSelect: document.getElementById('dummyAimSelect'),
  dummyConfirmBtn: document.getElementById('dummyConfirmBtn'),
  dummyCancelBtn: document.getElementById('dummyCancelBtn')
};

const SLOT_LABELS = {
  lmb: 'LEFT CLICK (LMB)',
  mmb: 'MIDDLE CLICK / WHEEL (MMB)',
  rmb: 'RIGHT CLICK (RMB)'
};

let onSceneSelect = null;
let elementSelectionLocked = false;
let draftBindings = { ...state.spellBindings };
let activeSlot = null;
let connectionMode = localStorage.getItem('ea_conn_mode') === 'turn' ? 'turn' : 'p2p';

function applySpellIcon(el, spell) {
  if (!el || !spell) return;
  if (spell.iconHtml) el.innerHTML = spell.iconHtml;
  else el.textContent = spell.icon;
}

export function setOnSceneSelect(handler) {
  onSceneSelect = handler;
}

export function setStatus(message) {
  if (dom.statusText) dom.statusText.textContent = message;
}

export function getConnectionMode() {
  return connectionMode;
}

export function setConnectionMode(mode) {
  connectionMode = mode === 'turn' ? 'turn' : 'p2p';
  localStorage.setItem('ea_conn_mode', connectionMode);
  const isTurn = connectionMode === 'turn';
  dom.modeP2pBtn?.setAttribute('aria-pressed', String(!isTurn));
  dom.modeTurnBtn?.setAttribute('aria-pressed', String(isTurn));
  if (dom.turnUserRow) {
    dom.turnUserRow.hidden = !isTurn;
    dom.turnUserRow.style.display = isTurn ? '' : 'none';
  }
  if (dom.turnPassRow) {
    dom.turnPassRow.hidden = !isTurn;
    dom.turnPassRow.style.display = isTurn ? '' : 'none';
  }
}

export function setNetworkUiLocked(locked) {
  if (dom.joinInput) dom.joinInput.disabled = locked;
  if (dom.modeP2pBtn) dom.modeP2pBtn.disabled = locked;
  if (dom.modeTurnBtn) dom.modeTurnBtn.disabled = locked;
  if (dom.turnUserInput) dom.turnUserInput.disabled = locked;
  if (dom.turnPassInput) dom.turnPassInput.disabled = locked;
  if (dom.hostJoinBtn) dom.hostJoinBtn.disabled = locked;
}

export function setSceneExplorerVisible(visible) {
  if (dom.featureExplorer) {
    dom.featureExplorer.hidden = !visible;
    dom.featureExplorer.style.width = visible ? '220px' : '0px';
    dom.featureExplorer.style.minWidth = visible ? '220px' : '0px';
    dom.featureExplorer.style.position = 'relative';
    dom.featureExplorer.style.zIndex = '30';
    dom.featureExplorer.style.pointerEvents = 'auto';
  }
  if (dom.scenePanelBtn) {
    dom.scenePanelBtn.hidden = false;
    dom.scenePanelBtn.setAttribute('aria-expanded', String(visible));
    dom.scenePanelBtn.textContent = visible ? 'Hide scenes' : 'Show scenes';
  }
  fitArena();
}

export function setSceneExplorerCollapsed(collapsed) {
  setSceneExplorerVisible(!collapsed);
}
export function fitArena() {
  if (!dom.canvas) return;
  const sidebarWidth = dom.featureExplorer && !dom.featureExplorer.hidden ? 236 : 24;
  const maxWidth = Math.max(240, window.innerWidth - sidebarWidth);
  const maxHeight = Math.max(135, window.innerHeight - 105);
  const scale = Math.min(maxWidth / CANVAS_WIDTH, maxHeight / CANVAS_HEIGHT);
  dom.canvas.style.width = `${Math.floor(CANVAS_WIDTH * scale)}px`;
  dom.canvas.style.height = `${Math.floor(CANVAS_HEIGHT * scale)}px`;
}

export function setMenuOpen(open) {
  state.menuOpen = Boolean(open);
  if (state.menuOpen) {
    state.keys.clear();
    draftBindings = { ...state.spellBindings };
    renderMouseSlots();
  } else {
    closeGrimoire();
  }
  if (dom.gameMenu) dom.gameMenu.hidden = !state.menuOpen;
  if (dom.menuBtn) dom.menuBtn.setAttribute('aria-expanded', String(state.menuOpen));
  if (!state.menuOpen && dom.canvas) dom.canvas.focus();
}

export function setElementSelectionLocked(locked) {
  elementSelectionLocked = locked;
}

export function selectElement(element) {
  if (elementSelectionLocked || !Object.hasOwn(ELEMENT_COLORS, element)) return;
  const changed = state.selectedElement !== element;
  state.selectedElement = element;
  if (changed) {
    state.elementFlash = { element, startTime: performance.now() };
  }
  const player = state.players.get(state.myId);
  if (player) {
    player.chargeElement = element;
    player.beamElement = element;
  }
  renderBottomHud();
}

export function setLastUsedSlot(slot) {
  if (!Object.hasOwn(SLOT_LABELS, slot)) return;
  state.lastUsedSlot = slot;
  renderBottomHud();
}

export function cycleLastUsedSlotSpell(dir = 1) {
  const slot = Object.hasOwn(SLOT_LABELS, state.lastUsedSlot) ? state.lastUsedSlot : 'lmb';
  const currentId = state.spellBindings[slot];
  const currentIndex = SPELLS.findIndex((s) => s.id === currentId);
  const nextIndex = ((currentIndex === -1 ? 0 : currentIndex) + dir + SPELLS.length) % SPELLS.length;
  const nextSpell = SPELLS[nextIndex];
  if (!nextSpell) return;
  state.spellBindings[slot] = nextSpell.id;
  draftBindings[slot] = nextSpell.id;
  localStorage.setItem('ea_spell_bindings', JSON.stringify(state.spellBindings));
  renderMouseSlots();
  renderBottomHud();
}

export function renderBottomHud() {
  const color = ELEMENT_COLORS[state.selectedElement] || '#ef4444';
  for (const wrap of document.querySelectorAll('.hud-slot-wrap')) {
    const slot = wrap.dataset.hudSlot;
    const spell = getSpellById(state.spellBindings[slot]);
    const isActive = state.lastUsedSlot === slot;
    wrap.classList.toggle('is-active', isActive);

    const box = wrap.querySelector('.hud-spell-box');
    if (box) {
      box.style.borderColor = color;
      box.style.color = color;
      box.style.backgroundColor = `${color}22`;
      box.style.boxShadow = isActive ? `0 0 12px ${color}66` : `0 0 6px ${color}33`;
    }

    const iconEl = wrap.querySelector('[data-hud-icon]');
    if (iconEl) {
      iconEl.style.color = color;
      applySpellIcon(iconEl, spell);
    }

    for (const btn of wrap.querySelectorAll('.hud-cycle-btn')) btn.hidden = !isActive;
  }

  const localPlayer = state.players.get(state.myId);
  if (localPlayer && dom.hudHpFill && dom.hudHpText) {
    const hp = Math.max(0, Math.min(10, Math.round(localPlayer.hp ?? 10)));
    dom.hudHpFill.style.width = `${(hp / 10) * 100}%`;
    dom.hudHpText.textContent = `${hp}/10`;
  }
}

export function renderSceneExplorer() {
  if (!dom.bossesScenes || !dom.roomsScenes) return;
  const active = getActiveScene();
  const query = (dom.sceneSearch?.value || '').trim().toLowerCase();

  dom.bossesScenes.replaceChildren();
  dom.roomsScenes.replaceChildren();

  for (const scene of SCENES) {
    if (query && !scene.name.toLowerCase().includes(query)) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scene-btn';
    btn.textContent = scene.name;
    btn.setAttribute('aria-current', String(scene.id === active.id));
    btn.addEventListener('click', () => onSceneSelect?.(scene.id));
    if (scene.folder === 'Rooms') dom.roomsScenes.appendChild(btn);
    else dom.bossesScenes.appendChild(btn);
  }
}

function renderColorSwatches() {
  if (!dom.playerColorPicker) return;
  dom.playerColorPicker.replaceChildren();
  for (const color of PLAYER_COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-swatch';
    btn.style.background = color;
    btn.setAttribute('aria-label', `Color ${color}`);
    btn.setAttribute('aria-checked', String(state.playerColor === color));
    btn.addEventListener('click', () => {
      state.playerColor = color;
      localStorage.setItem('ea_player_color', color);
      const localPlayer = state.players.get(state.myId);
      if (localPlayer) localPlayer.color = color;
      renderColorSwatches();
    });
    dom.playerColorPicker.appendChild(btn);
  }
}

function renderMouseSlots() {
  for (const slotBtn of document.querySelectorAll('.mouse-slot')) {
    const slot = slotBtn.dataset.slot;
    const spell = getSpellById(draftBindings[slot]);
    const iconEl = slotBtn.querySelector('[data-slot-icon]');
    if (iconEl) iconEl.style.color = '#ef4444';
    applySpellIcon(iconEl, spell);
    const nameEl = slotBtn.querySelector('[data-slot-name]');
    const catEl = slotBtn.querySelector('[data-slot-cat]');
    if (nameEl) nameEl.textContent = spell.name;
    if (catEl) catEl.textContent = spell.category;
  }
}
function openGrimoireForSlot(slot) {
  activeSlot = slot;
  if (dom.grimoireTargetLabel) {
    dom.grimoireTargetLabel.textContent = `ASSIGN ABILITY — ${SLOT_LABELS[slot] || slot.toUpperCase()}`;
  }
  if (dom.grimoireSearchInput) dom.grimoireSearchInput.value = '';
  renderGrimoireBody();
  if (dom.spellGrimoire) dom.spellGrimoire.hidden = false;
  dom.grimoireSearchInput?.focus();
}

function closeGrimoire() {
  activeSlot = null;
  if (dom.spellGrimoire) dom.spellGrimoire.hidden = true;
}

function renderGrimoireBody() {
  if (!dom.grimoireBody) return;
  if (dom.grimoireCategorySelect) dom.grimoireCategorySelect.hidden = true;
  if (dom.grimoireExpandAllBtn) dom.grimoireExpandAllBtn.hidden = true;
  if (dom.grimoireCollapseAllBtn) dom.grimoireCollapseAllBtn.hidden = true;

  const currentSpellId = activeSlot ? draftBindings[activeSlot] : null;
  const query = (dom.grimoireSearchInput?.value || '').trim().toLowerCase();

  const matchingSpells = SPELLS.filter((spell) => {
    if (!query) return true;
    const haystack = `${spell.name} ${spell.description} ${spell.tags.join(' ')}`.toLowerCase();
    return haystack.includes(query);
  });

  const table = document.createElement('table');
  table.className = 'grimoire-table';
  table.innerHTML = `
    <thead>
      <tr>
        <th>ABILITY</th>
        <th>COMBAT BEHAVIOR</th>
        <th>TAGS</th>
        <th>ACTION</th>
      </tr>
    </thead>
  `;

  const tbody = document.createElement('tbody');
  for (const spell of matchingSpells) {
    const isBound = spell.id === currentSpellId;
    const tr = document.createElement('tr');
    tr.className = 'grimoire-spell-row';
    tr.setAttribute('aria-selected', String(isBound));

    const tagsHtml = spell.tags.map((t) => `<span class="spell-tag">${t}</span>`).join('');
    tr.innerHTML = `
      <td>
        <div class="cell-ability">
          <span class="ability-icon-box" style="color:#ef4444">${spell.iconHtml || spell.icon}</span>
          <span class="ability-name">${spell.name}</span>
        </div>
      </td>
      <td class="cell-behavior">${spell.description}</td>
      <td><div class="cell-tags">${tagsHtml}</div></td>
      <td>
        <button type="button" class="bind-action-btn ${isBound ? 'is-bound' : ''}">
          ${isBound ? 'BOUND' : 'BIND'}
        </button>
      </td>
    `;

    tr.querySelector('.bind-action-btn').addEventListener('click', () => {
      if (!activeSlot) return;
      draftBindings[activeSlot] = spell.id;
      closeGrimoire();
      renderMouseSlots();
    });

    tbody.appendChild(tr);
  }

  table.appendChild(tbody);
  dom.grimoireBody.replaceChildren(table);
}

export function updateDummyControlsUi() {
  if (!dom.insertDummyBtn || !dom.clearDummiesBtn) return;
  const isClient = Boolean(state.hostConn);
  dom.insertDummyBtn.hidden = isClient;
  dom.clearDummiesBtn.hidden = isClient || !hasDummyPlayers();
}

function openDummyModal() {
  if (state.hostConn || !dom.dummyModal) return;
  if (dom.dummySpellSelect && dom.dummySpellSelect.options.length === 0) {
    for (const spell of SPELLS) {
      const opt = document.createElement('option');
      opt.value = spell.id;
      opt.textContent = `${spell.icon} ${spell.name}`;
      if (spell.id === 'elemental-projectile') opt.selected = true;
      dom.dummySpellSelect.appendChild(opt);
    }
  }
  dom.dummyModal.hidden = false;
}

function closeDummyModal() {
  if (dom.dummyModal) dom.dummyModal.hidden = true;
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
  dom.gameMenu?.addEventListener('click', (e) => {
    if (e.target === dom.gameMenu) setMenuOpen(false);
  });

  dom.tabConnectionBtn?.addEventListener('click', () => {
    dom.tabConnectionBtn.setAttribute('aria-selected', 'true');
    dom.tabSettingsBtn?.setAttribute('aria-selected', 'false');
    if (dom.panelConnection) dom.panelConnection.hidden = false;
    if (dom.panelSettings) dom.panelSettings.hidden = true;
  });

  dom.tabSettingsBtn?.addEventListener('click', () => {
    dom.tabSettingsBtn.setAttribute('aria-selected', 'true');
    dom.tabConnectionBtn?.setAttribute('aria-selected', 'false');
    if (dom.panelSettings) dom.panelSettings.hidden = false;
    if (dom.panelConnection) dom.panelConnection.hidden = true;
    draftBindings = { ...state.spellBindings };
    renderMouseSlots();
  });

  for (const slotBtn of document.querySelectorAll('.mouse-slot')) {
    slotBtn.addEventListener('click', () => openGrimoireForSlot(slotBtn.dataset.slot));
  }

  for (const cycleBtn of document.querySelectorAll('.hud-cycle-btn')) {
    cycleBtn.addEventListener('click', () => cycleLastUsedSlotSpell(Number(cycleBtn.dataset.cycleDir) || 1));
  }

  dom.grimoireCloseBtn?.addEventListener('click', closeGrimoire);
  dom.grimoireSearchInput?.addEventListener('input', renderGrimoireBody);

  dom.resetBindingsBtn?.addEventListener('click', () => {
    draftBindings = { ...DEFAULT_BINDINGS };
    renderMouseSlots();
  });

  dom.settingsOkBtn?.addEventListener('click', () => {
    state.spellBindings = { ...draftBindings };
    localStorage.setItem('ea_spell_bindings', JSON.stringify(state.spellBindings));
    renderBottomHud();
    if (onSettingsSaved) onSettingsSaved();
    setMenuOpen(false);
  });

  dom.settingsCancelBtn?.addEventListener('click', () => {
    draftBindings = { ...state.spellBindings };
    setMenuOpen(false);
  });

  if (dom.playerNameInput) {
    dom.playerNameInput.value = state.playerName;
    dom.playerNameInput.addEventListener('input', () => {
      state.playerName = dom.playerNameInput.value.trim().slice(0, 16);
      localStorage.setItem('ea_player_name', state.playerName);
      const localPlayer = state.players.get(state.myId);
      if (localPlayer) localPlayer.name = state.playerName;
    });
  }

  dom.modeP2pBtn?.addEventListener('click', () => setConnectionMode('p2p'));
  dom.modeTurnBtn?.addEventListener('click', () => setConnectionMode('turn'));
  setConnectionMode(connectionMode);

  if (dom.joinInput) dom.joinInput.value = localStorage.getItem('ea_room_code') || 'Arena1';
  if (dom.turnUserInput) {
    dom.turnUserInput.value = localStorage.getItem('ea_turn_user') || '';
    dom.turnUserInput.addEventListener('input', () => {
      localStorage.setItem('ea_turn_user', dom.turnUserInput.value.trim());
    });
  }
  if (dom.turnPassInput) {
    dom.turnPassInput.value = localStorage.getItem('ea_turn_pass') || '';
    dom.turnPassInput.addEventListener('input', () => {
      localStorage.setItem('ea_turn_pass', dom.turnPassInput.value.trim());
    });
  }

  dom.hostJoinBtn?.addEventListener('click', onHostOrJoin);
  dom.joinInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') onHostOrJoin(); });

  wireFolderToggle(dom.bossesFolder, dom.bossesScenes);
  wireFolderToggle(dom.roomsFolder, dom.roomsScenes);
  dom.sceneSearch?.addEventListener('input', renderSceneExplorer);
  dom.scenePanelBtn?.addEventListener('click', () => {
    setSceneExplorerVisible(Boolean(dom.featureExplorer?.hidden));
  });

  dom.insertDummyBtn?.addEventListener('click', openDummyModal);
  dom.clearDummiesBtn?.addEventListener('click', () => {
    clearDummyPlayers();
    updateDummyControlsUi();
  });
  dom.dummyCloseBtn?.addEventListener('click', closeDummyModal);
  dom.dummyCancelBtn?.addEventListener('click', closeDummyModal);
  dom.dummyConfirmBtn?.addEventListener('click', () => {
    insertDummyPlayer({
      spellId: dom.dummySpellSelect?.value || 'elemental-projectile',
      element: dom.dummyElementSelect?.value || 'water',
      intervalMs: Number(dom.dummyIntervalSelect?.value) || 1500,
      aimMode: dom.dummyAimSelect?.value || 'player'
    });
    closeDummyModal();
    updateDummyControlsUi();
  });

  renderColorSwatches();
  renderMouseSlots();
  selectElement(state.selectedElement);
  renderBottomHud();
  updateDummyControlsUi();
}
