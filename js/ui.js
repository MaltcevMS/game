import { PLAYER_COLORS, DEFAULT_PLAYER_COLOR } from './config.js';
import { state } from './state.js';
import { SCENES } from './scenes/scene-manager.js';
import { SPELL_CATEGORIES, SPELLS, DEFAULT_BINDINGS, getSpellById } from './spells/spell-registry.js';
import { insertDummyPlayer, clearDummyPlayers, hasDummyPlayers } from './dummy-players.js';

export const dom = {
  canvas: document.getElementById('gameCanvas'),
  arenaStage: document.getElementById('arenaStage'),
  bottomHud: document.getElementById('bottomHud'),
  hudHpBar: document.getElementById('hudHpBar'),
  hudHpFill: document.getElementById('hudHpFill'),
  hudHpText: document.getElementById('hudHpText'),
  playerNameInput: document.getElementById('playerNameInput'),
  playerColorPicker: document.getElementById('playerColorPicker'),
  hostOrJoinBtn: document.getElementById('hostOrJoinBtn'),
  joinInput: document.getElementById('joinInput'),
  turnUserInput: document.getElementById('turnUserInput'),
  turnPassInput: document.getElementById('turnPassInput'),
  statusEl: document.getElementById('status'),
  menuBtn: document.getElementById('menuBtn'),
  menuOverlay: document.getElementById('gameMenu'),
  closeMenuBtn: document.getElementById('closeMenuBtn'),
  tabConnectionBtn: document.getElementById('tabConnectionBtn'),
  tabSettingsBtn: document.getElementById('tabSettingsBtn'),
  panelConnection: document.getElementById('panelConnection'),
  panelSettings: document.getElementById('panelSettings'),
  settingsOkBtn: document.getElementById('settingsOkBtn'),
  settingsCancelBtn: document.getElementById('settingsCancelBtn'),
  resetBindingsBtn: document.getElementById('resetBindingsBtn'),
  spellGrimoire: document.getElementById('spellGrimoire'),
  grimoireTargetLabel: document.getElementById('grimoireTargetLabel'),
  grimoireSearchInput: document.getElementById('grimoireSearchInput'),
  grimoireCategorySelect: document.getElementById('grimoireCategorySelect'),
  grimoireExpandAllBtn: document.getElementById('grimoireExpandAllBtn'),
  grimoireCollapseAllBtn: document.getElementById('grimoireCollapseAllBtn'),
  grimoireCloseBtn: document.getElementById('grimoireCloseBtn'),
  grimoireBody: document.getElementById('grimoireBody'),
  featureExplorer: document.getElementById('featureExplorer'),
  sceneSearch: document.getElementById('sceneSearch'),
  bossesFolder: document.getElementById('bossesFolder'),
  bossesScenes: document.getElementById('bossesScenes'),
  roomsFolder: document.getElementById('roomsFolder'),
  roomsScenes: document.getElementById('roomsScenes'),
  scenePanelBtn: document.getElementById('scenePanelBtn'),
  dummyControls: document.getElementById('dummyControls'),
  insertDummyBtn: document.getElementById('insertDummyBtn'),
  clearDummiesBtn: document.getElementById('clearDummiesBtn'),
  dummyModal: document.getElementById('dummyModal'),
  dummyCloseBtn: document.getElementById('dummyCloseBtn'),
  dummyElementSelect: document.getElementById('dummyElementSelect'),
  dummySpellSelect: document.getElementById('dummySpellSelect'),
  dummyIntervalSelect: document.getElementById('dummyIntervalSelect'),
  dummyAimSelect: document.getElementById('dummyAimSelect'),
  dummyConfirmBtn: document.getElementById('dummyConfirmBtn'),
  dummyCancelBtn: document.getElementById('dummyCancelBtn')
};

let onSceneSelectCallback = null;
export function setOnSceneSelect(cb) {
  onSceneSelectCallback = cb;
}

export function setNetworkUiLocked(locked) {
  if (dom.hostOrJoinBtn) dom.hostOrJoinBtn.disabled = locked;
  if (dom.joinInput) dom.joinInput.disabled = locked;
  if (dom.turnUserInput) dom.turnUserInput.disabled = locked;
  if (dom.turnPassInput) dom.turnPassInput.disabled = locked;
}

export function setStatus(message) {
  if (dom.statusEl) dom.statusEl.textContent = message;
}

export function updateDummyControlsUi() {
  const isClient = Boolean(state.hostConn);
  if (dom.dummyControls) dom.dummyControls.hidden = isClient;
  if (dom.clearDummiesBtn) dom.clearDummiesBtn.hidden = isClient || !hasDummyPlayers();
}

let draftBindings = { ...state.spellBindings };
let activeSlot = null;
const collapsedCategories = new Set();

const SLOT_LABELS = {
  lmb: 'LEFT CLICK (LMB)',
  mmb: 'MIDDLE CLICK / WHEEL',
  rmb: 'RIGHT CLICK (RMB)'
};
const SVG_ZONES = {
  lmb: document.getElementById('svgZoneLmb'),
  mmb: document.getElementById('svgZoneMmb'),
  rmb: document.getElementById('svgZoneRmb')
};

function highlightMouseZone(slot) {
  for (const [key, el] of Object.entries(SVG_ZONES)) {
    if (el) el.classList.toggle('is-highlighted', key === slot);
  }
}

function renderMouseSlots() {
  for (const slotBtn of document.querySelectorAll('.mouse-slot')) {
    const slot = slotBtn.dataset.slot;
    const spell = getSpellById(draftBindings[slot]);
    slotBtn.setAttribute('aria-expanded', String(activeSlot === slot));
    slotBtn.querySelector('[data-slot-icon]').textContent = spell.icon;
    slotBtn.querySelector('[data-slot-name]').textContent = spell.name;
    slotBtn.querySelector('[data-slot-cat]').textContent = spell.category;
  }
  highlightMouseZone(activeSlot);
}

export function renderBottomHud() {
  if (dom.bottomHud) dom.bottomHud.dataset.element = state.selectedElement;

  for (const wrap of document.querySelectorAll('[data-hud-slot]')) {
    const slot = wrap.dataset.hudSlot;
    const spell = getSpellById(state.spellBindings[slot]);
    const iconEl = wrap.querySelector('[data-hud-icon]');
    if (iconEl) iconEl.textContent = spell.icon;
    const isLast = slot === state.lastUsedSlot;
    for (const btn of wrap.querySelectorAll('.hud-cycle-btn')) {
      btn.hidden = !isLast;
    }
  }

  const local = state.players.get(state.myId);
  const maxHp = 10;
  const hp = Math.max(0, Math.min(maxHp, local?.hp ?? maxHp));
  if (dom.hudHpFill) dom.hudHpFill.style.width = `${(hp / maxHp) * 100}%`;
  if (dom.hudHpText) dom.hudHpText.textContent = `${hp}/${maxHp}`;
  if (dom.hudHpBar) dom.hudHpBar.setAttribute('aria-valuenow', String(hp));
}
export function setLastUsedSlot(slot) {
  if (!slot || state.lastUsedSlot === slot) return;
  state.lastUsedSlot = slot;
  renderBottomHud();
}

export function cycleLastUsedSlotSpell(delta) {
  const slot = state.lastUsedSlot || 'lmb';
  const currentId = state.spellBindings[slot];
  const idx = SPELLS.findIndex((s) => s.id === currentId);
  const nextIdx = ((idx === -1 ? 0 : idx) + delta + SPELLS.length) % SPELLS.length;
  state.spellBindings[slot] = SPELLS[nextIdx].id;
  draftBindings = { ...state.spellBindings };
  localStorage.setItem('ea_spell_bindings', JSON.stringify(state.spellBindings));
  renderMouseSlots();
  renderBottomHud();
}

function renderGrimoireBody() {
  if (!dom.grimoireBody) return;
  const currentSpellId = activeSlot ? draftBindings[activeSlot] : null;
  const query = (dom.grimoireSearchInput?.value || '').trim().toLowerCase();
  const selectedCat = dom.grimoireCategorySelect?.value || 'all';
  const sections = [];

  for (const cat of SPELL_CATEGORIES) {
    if (selectedCat !== 'all' && selectedCat !== cat.id) continue;

    const matchingSpells = SPELLS.filter((spell) => {
      if (spell.category !== cat.id) return false;
      if (!query) return true;
      const haystack = `${spell.name} ${spell.description} ${spell.tags.join(' ')}`.toLowerCase();
      return haystack.includes(query);
    });

    if (matchingSpells.length === 0) continue;

    const section = document.createElement('div');
    section.className = 'grimoire-cat-section';

    const isExpanded = !collapsedCategories.has(cat.id);
    const header = document.createElement('button');
    header.type = 'button';
    header.className = 'grimoire-cat-header';
    header.setAttribute('aria-expanded', String(isExpanded));
    header.innerHTML = `
      <span class="cat-header-left">
        <span>${cat.icon}</span>
        <span>${cat.label}</span>
        <span class="cat-count-badge">${matchingSpells.length}</span>
      </span>
      <span class="cat-chevron">${isExpanded ? '▼' : '▶'}</span>
    `;

    const table = document.createElement('table');
    table.className = 'grimoire-table';
    table.hidden = !isExpanded;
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
            <span class="ability-icon-box">${spell.icon}</span>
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

    header.addEventListener('click', () => {
      if (collapsedCategories.has(cat.id)) collapsedCategories.delete(cat.id);
      else collapsedCategories.add(cat.id);
      renderGrimoireBody();
    });

    table.appendChild(tbody);
    section.append(header, table);
    sections.push(section);
  }

  dom.grimoireBody.replaceChildren(...sections);
}

function openGrimoireForSlot(slot) {
  activeSlot = slot;
  dom.grimoireTargetLabel.textContent = `ASSIGN ABILITY — ${SLOT_LABELS[slot]}`;
  if (dom.grimoireSearchInput) dom.grimoireSearchInput.value = '';
  if (dom.grimoireCategorySelect) dom.grimoireCategorySelect.value = 'all';
  dom.spellGrimoire.hidden = false;
  renderMouseSlots();
  renderGrimoireBody();
  dom.grimoireSearchInput?.focus();
}

function closeGrimoire() {
  activeSlot = null;
  if (dom.spellGrimoire) dom.spellGrimoire.hidden = true;
  renderMouseSlots();
}

export function setActiveMenuTab(tabName) {
  const isSettings = tabName === 'settings';
  dom.tabConnectionBtn.setAttribute('aria-selected', String(!isSettings));
  dom.tabSettingsBtn.setAttribute('aria-selected', String(isSettings));
  dom.panelConnection.hidden = isSettings;
  dom.panelSettings.hidden = !isSettings;
  if (isSettings) {
    draftBindings = { ...state.spellBindings };
    closeGrimoire();
  }
}
export function fitArena() {
  const aspectRatio = dom.canvas.width / dom.canvas.height;
  const width = Math.min(dom.arenaStage.clientWidth, dom.arenaStage.clientHeight * aspectRatio);
  dom.canvas.style.width = `${width}px`;
  dom.canvas.style.height = `${width / aspectRatio}px`;
}

export function setSceneExplorerVisible(visible) {
  dom.featureExplorer.hidden = !visible;
  dom.scenePanelBtn.hidden = !visible;
  document.body.classList.toggle('feature-explorer-visible', visible);
  if (!visible) document.body.classList.remove('feature-explorer-collapsed');
  requestAnimationFrame(fitArena);
}

export function setSceneExplorerCollapsed(collapsed) {
  document.body.classList.toggle('feature-explorer-collapsed', collapsed);
  dom.scenePanelBtn.setAttribute('aria-expanded', String(!collapsed));
  dom.scenePanelBtn.textContent = collapsed ? 'Scenes' : 'Hide scenes';
  requestAnimationFrame(fitArena);
}

export function renderSceneExplorer() {
  const query = dom.sceneSearch.value.trim().toLocaleLowerCase();
  for (const [folder, folderButton, sceneList] of [
    ['Bosses', dom.bossesFolder, dom.bossesScenes],
    ['Rooms', dom.roomsFolder, dom.roomsScenes]
  ]) {
    const filtered = SCENES.filter(
      (scene) => scene.folder === folder && scene.name.toLocaleLowerCase().includes(query)
    );
    sceneList.replaceChildren(...filtered.map((scene) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scene-button';
      btn.textContent = scene.name;
      btn.setAttribute('aria-current', String(scene.id === state.activeSceneId));
      btn.addEventListener('click', () => onSceneSelectCallback && onSceneSelectCallback(scene.id));
      return btn;
    }));
    folderButton.hidden = filtered.length === 0;
    sceneList.hidden = filtered.length === 0 || folderButton.getAttribute('aria-expanded') !== 'true';
  }
  updateDummyControlsUi();
}

export function setMenuOpen(open) {
  state.menuOpen = open;
  dom.menuOverlay.hidden = !open;
  dom.menuBtn.setAttribute('aria-expanded', String(open));
  if (open) {
    state.keys.clear();
    const isConnected = state.isHost || Boolean(state.hostConn && state.hostConn.open);
    setActiveMenuTab(isConnected ? 'settings' : 'connection');
    dom.closeMenuBtn.focus();
  } else {
    closeGrimoire();
    dom.canvas.focus();
  }
}

export function selectElement(element) {
  if (state.chargeStartedAt !== null || state.chargeBeamStartedAt !== null) return;
  if (state.selectedElement === element) return;
  state.selectedElement = element;
  state.elementFlash = { element, startTime: performance.now() };
  renderBottomHud();
}

export function setElementSelectionLocked() {}

function initPlayerProfileUi() {
  if (!PLAYER_COLORS.includes(state.playerColor)) state.playerColor = DEFAULT_PLAYER_COLOR;
  if (dom.playerNameInput) {
    dom.playerNameInput.value = state.playerName;
    dom.playerNameInput.addEventListener('input', () => {
      state.playerName = dom.playerNameInput.value.trim().slice(0, 16);
      localStorage.setItem('ea_player_name', state.playerName);
      const local = state.players.get(state.myId);
      if (local) local.name = state.playerName;
    });
  }
  if (dom.playerColorPicker) {
    const updateSwatches = () => {
      for (const btn of dom.playerColorPicker.children) {
        btn.setAttribute('aria-checked', String(btn.dataset.color === state.playerColor));
      }
    };
    dom.playerColorPicker.replaceChildren(...PLAYER_COLORS.map((color) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch';
      btn.dataset.color = color;
      btn.style.background = color;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-label', `Color ${color}`);
      btn.addEventListener('click', () => {
        state.playerColor = color;
        localStorage.setItem('ea_player_color', color);
        const local = state.players.get(state.myId);
        if (local) local.color = color;
        updateSwatches();
      });
      return btn;
    }));
    updateSwatches();
  }
}

function initDummyModalUi(onDummyChanged) {
  if (dom.dummySpellSelect) {
    const castableSpells = SPELLS.filter((s) => !['elemental-drain', 'elemental-reflection'].includes(s.id));
    for (const spell of castableSpells) {
      const opt = document.createElement('option');
      opt.value = spell.id;
      opt.textContent = `${spell.icon} ${spell.name}`;
      if (spell.id === 'arc-elemental-ball') opt.selected = true;
      dom.dummySpellSelect.appendChild(opt);
    }
  }

  const closeDummyModal = () => {
    if (dom.dummyModal) dom.dummyModal.hidden = true;
    dom.canvas.focus();
  };

  dom.insertDummyBtn?.addEventListener('click', () => {
    if (state.hostConn || !dom.dummyModal) return;
    dom.dummyModal.hidden = false;
    dom.dummySpellSelect?.focus();
  });

  dom.dummyConfirmBtn?.addEventListener('click', () => {
    insertDummyPlayer({
      element: dom.dummyElementSelect?.value || 'water',
      spellId: dom.dummySpellSelect?.value || 'arc-elemental-ball',
      intervalMs: Number(dom.dummyIntervalSelect?.value) || 1500,
      aimMode: dom.dummyAimSelect?.value || 'player'
    });
    updateDummyControlsUi();
    closeDummyModal();
    onDummyChanged?.();
  });

  dom.clearDummiesBtn?.addEventListener('click', () => {
    clearDummyPlayers();
    updateDummyControlsUi();
    onDummyChanged?.();
  });

  dom.dummyCloseBtn?.addEventListener('click', closeDummyModal);
  dom.dummyCancelBtn?.addEventListener('click', closeDummyModal);
  dom.dummyModal?.addEventListener('click', (e) => {
    if (e.target === dom.dummyModal) closeDummyModal();
  });
}

export function initUiEvents(onHostOrJoin, onDummyChanged) {
  initPlayerProfileUi();
  initDummyModalUi(onDummyChanged);
  renderMouseSlots();
  renderBottomHud();
  updateDummyControlsUi();

  for (const btn of document.querySelectorAll('.hud-cycle-btn')) {
    btn.addEventListener('click', () => cycleLastUsedSlotSpell(Number(btn.dataset.cycleDir) || 1));
  }
  if (dom.grimoireCategorySelect) {
    for (const cat of SPELL_CATEGORIES) {
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = cat.label;
      dom.grimoireCategorySelect.appendChild(opt);
    }
    dom.grimoireCategorySelect.addEventListener('change', renderGrimoireBody);
  }
  dom.grimoireSearchInput?.addEventListener('input', renderGrimoireBody);
  for (const slotBtn of document.querySelectorAll('.mouse-slot')) {
    const slot = slotBtn.dataset.slot;
    slotBtn.addEventListener('click', () => openGrimoireForSlot(slot));
    slotBtn.addEventListener('mouseenter', () => highlightMouseZone(slot));
    slotBtn.addEventListener('mouseleave', () => highlightMouseZone(activeSlot));
  }
  dom.grimoireCloseBtn?.addEventListener('click', closeGrimoire);
  dom.spellGrimoire?.addEventListener('click', (e) => { if (e.target === dom.spellGrimoire) closeGrimoire(); });
  dom.grimoireExpandAllBtn?.addEventListener('click', () => { collapsedCategories.clear(); renderGrimoireBody(); });
  dom.grimoireCollapseAllBtn?.addEventListener('click', () => {
    for (const cat of SPELL_CATEGORIES) collapsedCategories.add(cat.id);
    renderGrimoireBody();
  });
  dom.resetBindingsBtn?.addEventListener('click', () => { draftBindings = { ...DEFAULT_BINDINGS }; closeGrimoire(); });

  dom.tabConnectionBtn.addEventListener('click', () => setActiveMenuTab('connection'));
  dom.tabSettingsBtn.addEventListener('click', () => setActiveMenuTab('settings'));
  dom.settingsOkBtn.addEventListener('click', () => {
    state.spellBindings = { ...draftBindings };
    localStorage.setItem('ea_spell_bindings', JSON.stringify(state.spellBindings));
    renderBottomHud();
    setMenuOpen(false);
  });
  dom.settingsCancelBtn.addEventListener('click', () => { draftBindings = { ...state.spellBindings }; setMenuOpen(false); });
  dom.hostOrJoinBtn.addEventListener('click', onHostOrJoin);
  dom.menuBtn.addEventListener('click', () => setMenuOpen(!state.menuOpen));
  dom.closeMenuBtn.addEventListener('click', () => setMenuOpen(false));
  dom.sceneSearch.addEventListener('input', renderSceneExplorer);

  const savedCode = localStorage.getItem('ea_room_code');
  dom.joinInput.value = savedCode && savedCode.trim() ? savedCode.trim() : 'Arena1';
  dom.joinInput.addEventListener('input', () => localStorage.setItem('ea_room_code', dom.joinInput.value.trim()));
  if (dom.turnUserInput && dom.turnPassInput) {
    dom.turnUserInput.value = localStorage.getItem('ea_turn_user') || '';
    dom.turnPassInput.value = localStorage.getItem('ea_turn_pass') || '';
    dom.turnUserInput.addEventListener('input', () => localStorage.setItem('ea_turn_user', dom.turnUserInput.value.trim()));
    dom.turnPassInput.addEventListener('input', () => localStorage.setItem('ea_turn_pass', dom.turnPassInput.value.trim()));
  }
  for (const [folderBtn, listEl] of [[dom.bossesFolder, dom.bossesScenes], [dom.roomsFolder, dom.roomsScenes]]) {
    folderBtn.addEventListener('click', () => {
      const expanded = folderBtn.getAttribute('aria-expanded') !== 'true';
      folderBtn.setAttribute('aria-expanded', String(expanded));
      listEl.hidden = !expanded;
    });
  }
  dom.scenePanelBtn.addEventListener('click', () => {
    setSceneExplorerCollapsed(!document.body.classList.contains('feature-explorer-collapsed'));
  });
  dom.menuOverlay.addEventListener('click', (e) => { if (e.target === dom.menuOverlay) setMenuOpen(false); });
  dom.joinInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !dom.hostOrJoinBtn.disabled) onHostOrJoin();
  });
}
