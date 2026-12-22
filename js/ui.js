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

