import { CANVAS_WIDTH, CANVAS_HEIGHT } from './config.js';
import { state } from './state.js';
import { SCENES, getActiveScene } from './scenes/scene-manager.js';
import { hasDummyPlayers } from './dummy-players.js';

export const SLOT_LABELS = {
  lmb: 'LEFT CLICK (LMB)',
  mmb: 'MIDDLE CLICK / WHEEL (MMB)',
  rmb: 'RIGHT CLICK (RMB)'
};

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
  tabBossSettingsBtn: document.getElementById('tabBossSettingsBtn'),
  panelConnection: document.getElementById('panelConnection'),
  panelSettings: document.getElementById('panelSettings'),
  panelBossSettings: document.getElementById('panelBossSettings'),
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
  dummyCancelBtn: document.getElementById('dummyCancelBtn'),
  druidSkillList: document.getElementById('druidSkillList'),
  druidTreeWrap: document.getElementById('druidTreeWrap'),
  druidTreeCount: document.getElementById('druidTreeCount'),
  druidNodeInspector: document.getElementById('druidNodeInspector'),
  bossTreeApplyBtn: document.getElementById('bossTreeApplyBtn'),
  bossTreeResetBtn: document.getElementById('bossTreeResetBtn')
};

let onSceneSelect = null;
let elementSelectionLocked = false;
let connectionMode = localStorage.getItem('ea_conn_mode') === 'turn' ? 'turn' : 'p2p';

export function applySpellIcon(el, spell) {
  if (!el || !spell) return;
  if (spell.iconHtml) el.innerHTML = spell.iconHtml;
  else el.textContent = spell.icon;
}

export function setOnSceneSelect(handler) { onSceneSelect = handler; }
export function setStatus(message) { if (dom.statusText) dom.statusText.textContent = message; }
export function getConnectionMode() { return connectionMode; }
export function setElementSelectionLocked(locked) { elementSelectionLocked = locked; }
export function isElementSelectionLocked() { return elementSelectionLocked; }

export function setConnectionMode(mode) {
  connectionMode = mode === 'turn' ? 'turn' : 'p2p';
  localStorage.setItem('ea_conn_mode', connectionMode);
  const isTurn = connectionMode === 'turn';
  dom.modeP2pBtn?.setAttribute('aria-pressed', String(!isTurn));
  dom.modeTurnBtn?.setAttribute('aria-pressed', String(isTurn));
  if (dom.turnUserRow) { dom.turnUserRow.hidden = !isTurn; dom.turnUserRow.style.display = isTurn ? '' : 'none'; }
  if (dom.turnPassRow) { dom.turnPassRow.hidden = !isTurn; dom.turnPassRow.style.display = isTurn ? '' : 'none'; }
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
    dom.featureExplorer.style.zIndex = '10';
    dom.featureExplorer.style.pointerEvents = 'auto';
  }
  if (dom.scenePanelBtn) {
    dom.scenePanelBtn.hidden = false;
    dom.scenePanelBtn.setAttribute('aria-expanded', String(visible));
    dom.scenePanelBtn.textContent = visible ? 'Hide scenes' : 'Show scenes';
  }
  fitArena();
}

export function setSceneExplorerCollapsed(collapsed) { setSceneExplorerVisible(!collapsed); }

export function fitArena() {
  if (!dom.canvas) return;
  const sidebarWidth = dom.featureExplorer && !dom.featureExplorer.hidden ? 236 : 24;
  const maxWidth = Math.max(240, window.innerWidth - sidebarWidth);
  const maxHeight = Math.max(135, window.innerHeight - 105);
  const scale = Math.min(maxWidth / CANVAS_WIDTH, maxHeight / CANVAS_HEIGHT);
  dom.canvas.style.width = `${Math.floor(CANVAS_WIDTH * scale)}px`;
  dom.canvas.style.height = `${Math.floor(CANVAS_HEIGHT * scale)}px`;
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

export function updateDummyControlsUi() {
  if (!dom.insertDummyBtn || !dom.clearDummiesBtn) return;
  const isClient = Boolean(state.hostConn);
  dom.insertDummyBtn.hidden = isClient;
  dom.clearDummiesBtn.hidden = isClient || !hasDummyPlayers();
}
