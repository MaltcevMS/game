import { PLAYER_COLORS, DEFAULT_PLAYER_COLOR } from './config.js';
import { state } from './state.js';
import { SCENES } from './scenes/scene-manager.js';
import { SPELL_CATEGORIES, SPELLS, DEFAULT_BINDINGS, getSpellById } from './spells/spell-registry.js';

export const dom = {
  canvas: document.getElementById('gameCanvas'),
  arenaStage: document.getElementById('arenaStage'),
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
  grimoireExpandAllBtn: document.getElementById('grimoireExpandAllBtn'),
  grimoireCollapseAllBtn: document.getElementById('grimoireCollapseAllBtn'),
  grimoireCloseBtn: document.getElementById('grimoireCloseBtn'),
  grimoireCategories: document.getElementById('grimoireCategories'),
  featureExplorer: document.getElementById('featureExplorer'),
  sceneSearch: document.getElementById('sceneSearch'),
  bossesFolder: document.getElementById('bossesFolder'),
  bossesScenes: document.getElementById('bossesScenes'),
  roomsFolder: document.getElementById('roomsFolder'),
  roomsScenes: document.getElementById('roomsScenes'),
  scenePanelBtn: document.getElementById('scenePanelBtn'),
  elementButtons: {
    fire: document.getElementById('fireElementBtn'),
    water: document.getElementById('waterElementBtn'),
    earth: document.getElementById('earthElementBtn')
  }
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

let draftBindings = { ...state.spellBindings };
let activeSlot = null;
const SLOT_LABELS = {
  lmb: 'Left Click (LMB)',
  mmb: 'Middle Click / Wheel',
  rmb: 'Right Click (RMB)'
};

function renderMouseSlots() {
  for (const slotBtn of document.querySelectorAll('.mouse-slot')) {
    const slot = slotBtn.dataset.slot;
    const spell = getSpellById(draftBindings[slot]);
    slotBtn.setAttribute('aria-expanded', String(activeSlot === slot));
    slotBtn.querySelector('[data-slot-icon]').textContent = spell.icon;
    slotBtn.querySelector('[data-slot-name]').textContent = spell.name;
    slotBtn.querySelector('[data-slot-cat]').textContent = spell.category;
  }
}

function renderGrimoireCategories() {
  if (!dom.grimoireCategories) return;
  const currentSpellId = activeSlot ? draftBindings[activeSlot] : null;
  dom.grimoireCategories.replaceChildren(...SPELL_CATEGORIES.map((category) => {
    const group = document.createElement('div');
    group.className = 'grimoire-cat-group';

    const header = document.createElement('button');
    header.type = 'button';
    header.className = 'grimoire-cat-header';
    header.setAttribute('aria-expanded', 'true');
    header.innerHTML = `<span>${category}</span><span>▾</span>`;

    const list = document.createElement('div');
    list.className = 'grimoire-spell-list';

    header.addEventListener('click', () => {
      const expanded = header.getAttribute('aria-expanded') !== 'true';
      header.setAttribute('aria-expanded', String(expanded));
      list.hidden = !expanded;
    });

    const spellsInCat = SPELLS.filter((s) => s.category === category);
    list.replaceChildren(...spellsInCat.map((spell) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'grimoire-spell-btn';
      btn.setAttribute('aria-selected', String(spell.id === currentSpellId));
      btn.innerHTML = `
        <span class="grimoire-spell-icon">${spell.icon}</span>
        <span class="grimoire-spell-info">
          <span class="grimoire-spell-name">${spell.name}</span>
          <span class="grimoire-spell-desc">${spell.description}</span>
        </span>
      `;
      btn.addEventListener('click', () => {
        if (!activeSlot) return;
        draftBindings[activeSlot] = spell.id;
        closeGrimoire();
        renderMouseSlots();
      });
      return btn;
    }));

    group.append(header, list);
    return group;
  }));
}

function openGrimoireForSlot(slot) {
  if (activeSlot === slot && !dom.spellGrimoire.hidden) {
    closeGrimoire();
    return;
  }
  activeSlot = slot;
  dom.grimoireTargetLabel.textContent = `Assign Ability — ${SLOT_LABELS[slot]}`;
  dom.spellGrimoire.hidden = false;
  renderMouseSlots();
  renderGrimoireCategories();
}

function closeGrimoire() {
  activeSlot = null;
  if (dom.spellGrimoire) dom.spellGrimoire.hidden = true;
  renderMouseSlots();
}

function setAllGrimoireCategories(expanded) {
  if (!dom.grimoireCategories) return;
  for (const group of dom.grimoireCategories.children) {
    const header = group.querySelector('.grimoire-cat-header');
    const list = group.querySelector('.grimoire-spell-list');
    if (header && list) {
      header.setAttribute('aria-expanded', String(expanded));
      list.hidden = !expanded;
    }
  }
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
  if (state.chargeStartedAt !== null) return;
  state.selectedElement = element;
  for (const [name, button] of Object.entries(dom.elementButtons)) {
    button.setAttribute('aria-pressed', String(name === state.selectedElement));
  }
}

export function setElementSelectionLocked(locked) {
  for (const button of Object.values(dom.elementButtons)) button.disabled = locked;
}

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

export function initUiEvents(onHostOrJoin) {
  initPlayerProfileUi();
  renderMouseSlots();

  for (const slotBtn of document.querySelectorAll('.mouse-slot')) {
    slotBtn.addEventListener('click', () => openGrimoireForSlot(slotBtn.dataset.slot));
  }
  dom.grimoireCloseBtn?.addEventListener('click', closeGrimoire);
  dom.grimoireExpandAllBtn?.addEventListener('click', () => setAllGrimoireCategories(true));
  dom.grimoireCollapseAllBtn?.addEventListener('click', () => setAllGrimoireCategories(false));
  dom.resetBindingsBtn?.addEventListener('click', () => {
    draftBindings = { ...DEFAULT_BINDINGS };
    closeGrimoire();
  });

  dom.tabConnectionBtn.addEventListener('click', () => setActiveMenuTab('connection'));
  dom.tabSettingsBtn.addEventListener('click', () => setActiveMenuTab('settings'));
  dom.settingsOkBtn.addEventListener('click', () => {
    state.spellBindings = { ...draftBindings };
    localStorage.setItem('ea_spell_bindings', JSON.stringify(state.spellBindings));
    setMenuOpen(false);
  });
  dom.settingsCancelBtn.addEventListener('click', () => {
    draftBindings = { ...state.spellBindings };
    setMenuOpen(false);
  });

  dom.hostOrJoinBtn.addEventListener('click', onHostOrJoin);
  dom.menuBtn.addEventListener('click', () => setMenuOpen(!state.menuOpen));
  dom.closeMenuBtn.addEventListener('click', () => setMenuOpen(false));
  dom.sceneSearch.addEventListener('input', renderSceneExplorer);

  const savedCode = localStorage.getItem('ea_room_code');
  dom.joinInput.value = savedCode && savedCode.trim() ? savedCode.trim() : 'Arena1';
  dom.joinInput.addEventListener('input', () => {
    localStorage.setItem('ea_room_code', dom.joinInput.value.trim());
  });

  if (dom.turnUserInput && dom.turnPassInput) {
    dom.turnUserInput.value = localStorage.getItem('ea_turn_user') || '';
    dom.turnPassInput.value = localStorage.getItem('ea_turn_pass') || '';
    dom.turnUserInput.addEventListener('input', () => {
      localStorage.setItem('ea_turn_user', dom.turnUserInput.value.trim());
    });
    dom.turnPassInput.addEventListener('input', () => {
      localStorage.setItem('ea_turn_pass', dom.turnPassInput.value.trim());
    });
  }

  for (const [folderBtn, listEl] of [
    [dom.bossesFolder, dom.bossesScenes],
    [dom.roomsFolder, dom.roomsScenes]
  ]) {
    folderBtn.addEventListener('click', () => {
      const expanded = folderBtn.getAttribute('aria-expanded') !== 'true';
      folderBtn.setAttribute('aria-expanded', String(expanded));
      listEl.hidden = !expanded;
    });
  }

  dom.scenePanelBtn.addEventListener('click', () => {
    setSceneExplorerCollapsed(!document.body.classList.contains('feature-explorer-collapsed'));
  });
  dom.menuOverlay.addEventListener('click', (e) => {
    if (e.target === dom.menuOverlay) setMenuOpen(false);
  });
  for (const [el, btn] of Object.entries(dom.elementButtons)) {
    btn.addEventListener('click', () => selectElement(el));
  }
  dom.joinInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !dom.hostOrJoinBtn.disabled) onHostOrJoin();
  });
}
