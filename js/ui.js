import { PLAYER_COLORS, DEFAULT_PLAYER_COLOR } from './config.js';
import { state } from './state.js';
import { SCENES } from './scenes/scene-manager.js';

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

export function setActiveMenuTab(tabName) {
  const isSettings = tabName === 'settings';
  dom.tabConnectionBtn.setAttribute('aria-selected', String(!isSettings));
  dom.tabSettingsBtn.setAttribute('aria-selected', String(isSettings));
  dom.panelConnection.hidden = isSettings;
  dom.panelSettings.hidden = !isSettings;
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

  dom.tabConnectionBtn.addEventListener('click', () => setActiveMenuTab('connection'));
  dom.tabSettingsBtn.addEventListener('click', () => setActiveMenuTab('settings'));
  dom.settingsOkBtn.addEventListener('click', () => setMenuOpen(false));
  dom.settingsCancelBtn.addEventListener('click', () => setMenuOpen(false));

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
