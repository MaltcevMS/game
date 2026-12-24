import { ELEMENT_COLORS, PLAYER_COLORS, DEFAULT_PLAYER_COLOR } from './config.js';
import { state } from './state.js';
import { SCENES, getActiveScene } from './scenes/scene-manager.js';
import { SPELLS, DEFAULT_BINDINGS, getSpellById } from './spells/spell-registry.js';
import { insertDummyPlayer, clearDummyPlayers, hasDummyPlayers } from './dummy-players.js';

export const dom = {
  arenaShell: document.getElementById('arenaShell'),
  canvas: document.getElementById('arena'),
  menuBackdrop: document.getElementById('menuBackdrop'),
  menuToggleBtn: document.getElementById('menuToggleBtn'),
  menuCloseBtn: document.getElementById('menuCloseBtn'),
  tabButtons: Array.from(document.querySelectorAll('.menu-tab')),
  tabPanels: Array.from(document.querySelectorAll('.tab-panel')),
  playerNameInput: document.getElementById('playerNameInput'),
  colorSwatches: document.getElementById('colorSwatches'),
  mouseSlotGrid: document.getElementById('mouseSlotGrid'),
  grimoireOverlay: document.getElementById('grimoireOverlay'),
  grimoireTitle: document.getElementById('grimoireTitle'),
  grimoireCloseBtn: document.getElementById('grimoireCloseBtn'),
  grimoireSearchInput: document.getElementById('grimoireSearchInput'),
  grimoireCategorySelect: document.getElementById('grimoireCategorySelect'),
  grimoireExpandAllBtn: document.getElementById('grimoireExpandAllBtn'),
  grimoireCollapseAllBtn: document.getElementById('grimoireCollapseAllBtn'),
  grimoireBody: document.getElementById('grimoireBody'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn'),
  resetSettingsBtn: document.getElementById('resetSettingsBtn'),
  settingsStatus: document.getElementById('settingsStatus'),
  joinInput: document.getElementById('joinInput'),
  hostJoinBtn: document.getElementById('hostJoinBtn'),
  statusText: document.getElementById('statusText'),
  sceneExplorer: document.getElementById('sceneExplorer'),
  sceneExplorerToggle: document.getElementById('sceneExplorerToggle'),
  sceneTree: document.getElementById('sceneTree'),
  elementHud: document.getElementById('elementHud'),
  elementPills: Array.from(document.querySelectorAll('.element-pill')),
  hudSlotLmb: document.getElementById('hudSlotLmb'),
  hudSlotMmb: document.getElementById('hudSlotMmb'),
  hudSlotRmb: document.getElementById('hudSlotRmb'),
  insertDummyBtn: document.getElementById('insertDummyBtn'),
  removeDummyBtn: document.getElementById('removeDummyBtn'),
  dummyModalBackdrop: document.getElementById('dummyModalBackdrop'),
  dummyModalCloseBtn: document.getElementById('dummyModalCloseBtn'),
  dummySpellSelect: document.getElementById('dummySpellSelect'),
  dummyElementSelect: document.getElementById('dummyElementSelect'),
  dummyIntervalInput: document.getElementById('dummyIntervalInput'),
  dummyAimSelect: document.getElementById('dummyAimSelect'),
  dummyCancelBtn: document.getElementById('dummyCancelBtn'),
  dummySpawnConfirmBtn: document.getElementById('dummySpawnConfirmBtn')
};

const SLOT_LABELS = {
  lmb: 'LEFT CLICK (LMB)',
  mmb: 'MIDDLE CLICK (MMB)',
  rmb: 'RIGHT CLICK (RMB)'
};

let onSceneSelect = null;
let elementSelectionLocked = false;
let draftName = state.playerName;
let draftColor = state.playerColor;
let draftBindings = { ...state.spellBindings };
let activeSlot = null;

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

export function setNetworkUiLocked(locked) {
  if (dom.joinInput) dom.joinInput.disabled = locked;
  if (dom.hostJoinBtn) dom.hostJoinBtn.disabled = locked;
}

export function setSceneExplorerVisible(visible) {
  if (dom.sceneExplorer) dom.sceneExplorer.hidden = !visible;
}

export function setSceneExplorerCollapsed(collapsed) {
  if (!dom.sceneExplorer || !dom.sceneExplorerToggle) return;
  dom.sceneExplorer.classList.toggle('is-collapsed', collapsed);
  dom.sceneExplorerToggle.setAttribute('aria-expanded', String(!collapsed));
}

export function fitArena() {
  if (!dom.arenaShell || !dom.canvas) return;
  const maxWidth = Math.max(240, window.innerWidth - 32);
  const maxHeight = Math.max(135, window.innerHeight - 32);
  const scale = Math.min(maxWidth / dom.canvas.width, maxHeight / dom.canvas.height);
  dom.arenaShell.style.width = `${Math.floor(dom.canvas.width * scale)}px`;
  dom.arenaShell.style.height = `${Math.floor(dom.canvas.height * scale)}px`;
}

export function setMenuOpen(open) {
  state.menuOpen = Boolean(open);
  if (state.menuOpen) {
    state.keys.clear();
    syncDraftsFromState();
  } else {
    closeGrimoire();
  }
  if (dom.menuBackdrop) dom.menuBackdrop.classList.toggle('is-open', state.menuOpen);
  if (dom.menuToggleBtn) dom.menuToggleBtn.setAttribute('aria-expanded', String(state.menuOpen));
  if (!state.menuOpen && dom.canvas) dom.canvas.focus();
}

export function setElementSelectionLocked(locked) {
  elementSelectionLocked = locked;
  dom.elementHud?.classList.toggle('is-locked', locked);
  for (const pill of dom.elementPills) pill.disabled = locked;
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
  for (const pill of dom.elementPills) {
    pill.setAttribute('aria-pressed', String(pill.dataset.element === element));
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
  const slots = [
    { key: 'lmb', el: dom.hudSlotLmb },
    { key: 'mmb', el: dom.hudSlotMmb },
    { key: 'rmb', el: dom.hudSlotRmb }
  ];
  const color = ELEMENT_COLORS[state.selectedElement] || '#f8fafc';
  for (const { key, el } of slots) {
    if (!el) continue;
    const spell = getSpellById(state.spellBindings[key]);
    el.classList.toggle('is-active-slot', state.lastUsedSlot === key);
    el.style.setProperty('--active-el-color', color);
    applySpellIcon(el.querySelector('[data-hud-icon]'), spell);
    const nameEl = el.querySelector('[data-hud-name]');
    if (nameEl) nameEl.textContent = spell.name;
  }
}

export function renderSceneExplorer() {
  if (!dom.sceneTree) return;
  const active = getActiveScene();
  const folders = new Map();
  for (const scene of SCENES) {
    if (!folders.has(scene.folder)) folders.set(scene.folder, []);
    folders.get(scene.folder).push(scene);
  }

  dom.sceneTree.replaceChildren();
  for (const [folderName, scenes] of folders) {
    const group = document.createElement('div');
    group.className = 'scene-folder';

    const label = document.createElement('div');
    label.className = 'scene-folder-label';
    label.textContent = folderName;
    group.appendChild(label);

    for (const scene of scenes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scene-item';
      btn.textContent = scene.name;
      btn.setAttribute('aria-current', String(scene.id === active.id));
      btn.addEventListener('click', () => onSceneSelect?.(scene.id));
      group.appendChild(btn);
    }
    dom.sceneTree.appendChild(group);
  }
}

function renderColorSwatches() {
  if (!dom.colorSwatches) return;
  dom.colorSwatches.replaceChildren();
  for (const color of PLAYER_COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-swatch';
    btn.style.background = color;
    btn.setAttribute('aria-label', `Color ${color}`);
    btn.setAttribute('aria-pressed', String(draftColor === color));
    btn.addEventListener('click', () => {
      draftColor = color;
      renderColorSwatches();
    });
    dom.colorSwatches.appendChild(btn);
  }
}

function renderMouseSlots() {
  if (!dom.mouseSlotGrid) return;
  for (const slotBtn of dom.mouseSlotGrid.querySelectorAll('.mouse-slot-card')) {
    const slot = slotBtn.dataset.slot;
    const spell = getSpellById(draftBindings[slot]);
    applySpellIcon(slotBtn.querySelector('[data-slot-icon]'), spell);
    const nameEl = slotBtn.querySelector('[data-slot-name]');
    if (nameEl) nameEl.textContent = spell.name;
  }
}

function openGrimoireForSlot(slot) {
  activeSlot = slot;
  if (dom.grimoireTitle) dom.grimoireTitle.textContent = `ASSIGN ABILITY — ${SLOT_LABELS[slot] || slot.toUpperCase()}`;
  if (dom.grimoireSearchInput) dom.grimoireSearchInput.value = '';
  renderGrimoireBody();
  dom.grimoireOverlay?.classList.add('is-open');
  dom.grimoireSearchInput?.focus();
}

function closeGrimoire() {
  activeSlot = null;
  dom.grimoireOverlay?.classList.remove('is-open');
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
          <span class="ability-icon-box">${spell.iconHtml || spell.icon}</span>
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

function syncDraftsFromState() {
  draftName = state.playerName;
  draftColor = state.playerColor;
  draftBindings = { ...state.spellBindings };
  if (dom.playerNameInput) dom.playerNameInput.value = draftName;
  if (dom.settingsStatus) dom.settingsStatus.textContent = '';
  renderColorSwatches();
  renderMouseSlots();
}

function saveSettings(onSettingsSaved) {
  const cleanName = (dom.playerNameInput?.value || '').trim().slice(0, 16);
  state.playerName = cleanName;
  state.playerColor = draftColor;
  state.spellBindings = { ...draftBindings };

  localStorage.setItem('ea_player_name', state.playerName);
  localStorage.setItem('ea_player_color', state.playerColor);
  localStorage.setItem('ea_spell_bindings', JSON.stringify(state.spellBindings));

  const localPlayer = state.players.get(state.myId);
  if (localPlayer) {
    localPlayer.name = state.playerName;
    localPlayer.color = state.playerColor;
  }

  renderBottomHud();
  if (dom.settingsStatus) dom.settingsStatus.textContent = 'Settings saved!';
  if (onSettingsSaved) onSettingsSaved();
}

function resetSettings(onSettingsSaved) {
  draftName = '';
  draftColor = DEFAULT_PLAYER_COLOR;
  draftBindings = { ...DEFAULT_BINDINGS };
  if (dom.playerNameInput) dom.playerNameInput.value = '';
  renderColorSwatches();
  renderMouseSlots();
  saveSettings(onSettingsSaved);
  if (dom.settingsStatus) dom.settingsStatus.textContent = 'Reset to defaults.';
}

export function updateDummyControlsUi() {
  if (!dom.insertDummyBtn || !dom.removeDummyBtn) return;
  const isClient = Boolean(state.hostConn);
  dom.insertDummyBtn.hidden = isClient;
  dom.removeDummyBtn.hidden = isClient || !hasDummyPlayers();
}

function openDummyModal() {
  if (state.hostConn || !dom.dummyModalBackdrop) return;
  if (dom.dummySpellSelect && dom.dummySpellSelect.options.length === 0) {
    for (const spell of SPELLS) {
      const opt = document.createElement('option');
      opt.value = spell.id;
      opt.textContent = `${spell.icon} ${spell.name}`;
      if (spell.id === 'elemental-projectile') opt.selected = true;
      dom.dummySpellSelect.appendChild(opt);
    }
  }
  dom.dummyModalBackdrop.classList.add('is-open');
}

function closeDummyModal() {
  dom.dummyModalBackdrop?.classList.remove('is-open');
}

export function initUiEvents(onHostOrJoin, onSettingsSaved) {
  dom.menuToggleBtn?.addEventListener('click', () => setMenuOpen(!state.menuOpen));
  dom.menuCloseBtn?.addEventListener('click', () => setMenuOpen(false));
  dom.menuBackdrop?.addEventListener('click', (e) => {
    if (e.target === dom.menuBackdrop) setMenuOpen(false);
  });

  for (const tabBtn of dom.tabButtons) {
    tabBtn.addEventListener('click', () => {
      const targetTab = tabBtn.dataset.tab;
      for (const b of dom.tabButtons) b.setAttribute('aria-selected', String(b === tabBtn));
      for (const p of dom.tabPanels) p.classList.toggle('is-active', p.dataset.panel === targetTab);
    });
  }

  for (const slotBtn of dom.mouseSlotGrid?.querySelectorAll('.mouse-slot-card') || []) {
    slotBtn.addEventListener('click', () => openGrimoireForSlot(slotBtn.dataset.slot));
  }

  dom.grimoireCloseBtn?.addEventListener('click', closeGrimoire);
  dom.grimoireSearchInput?.addEventListener('input', renderGrimoireBody);
  dom.saveSettingsBtn?.addEventListener('click', () => saveSettings(onSettingsSaved));
  dom.resetSettingsBtn?.addEventListener('click', () => resetSettings(onSettingsSaved));

  if (dom.joinInput) dom.joinInput.value = localStorage.getItem('ea_room_code') || 'Arena1';
  dom.hostJoinBtn?.addEventListener('click', onHostOrJoin);
  dom.joinInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') onHostOrJoin(); });

  dom.sceneExplorerToggle?.addEventListener('click', () => {
    setSceneExplorerCollapsed(!dom.sceneExplorer?.classList.contains('is-collapsed'));
  });

  for (const pill of dom.elementPills) {
    pill.addEventListener('click', () => selectElement(pill.dataset.element));
  }

  dom.insertDummyBtn?.addEventListener('click', openDummyModal);
  dom.removeDummyBtn?.addEventListener('click', () => {
    clearDummyPlayers();
    updateDummyControlsUi();
  });
  dom.dummyModalCloseBtn?.addEventListener('click', closeDummyModal);
  dom.dummyCancelBtn?.addEventListener('click', closeDummyModal);
  dom.dummyModalBackdrop?.addEventListener('click', (e) => {
    if (e.target === dom.dummyModalBackdrop) closeDummyModal();
  });
  dom.dummySpawnConfirmBtn?.addEventListener('click', () => {
    insertDummyPlayer({
      spellId: dom.dummySpellSelect?.value || 'elemental-projectile',
      element: dom.dummyElementSelect?.value || 'water',
      intervalMs: Number(dom.dummyIntervalInput?.value) || 1500,
      aimMode: dom.dummyAimSelect?.value || 'player'
    });
    closeDummyModal();
    updateDummyControlsUi();
  });

  selectElement(state.selectedElement);
  renderBottomHud();
  updateDummyControlsUi();
}
