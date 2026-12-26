import { PLAYER_COLORS } from './config.js';
import { state } from './state.js';
import { SPELLS, DEFAULT_BINDINGS, getSpellById } from './spells/spell-registry.js';
import { dom, SLOT_LABELS, applySpellIcon } from './ui-dom.js';

export let draftBindings = { ...state.spellBindings };
let activeSlot = null;

export function resetDraftBindings(toDefaults = false) {
  draftBindings = toDefaults ? { ...DEFAULT_BINDINGS } : { ...state.spellBindings };
  renderMouseSlots();
}

export function setDraftBindingSlot(slot, spellId) {
  draftBindings[slot] = spellId;
}

export function renderColorSwatches() {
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

export function renderMouseSlots() {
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

export function openGrimoireForSlot(slot) {
  activeSlot = slot;
  if (dom.grimoireTargetLabel) dom.grimoireTargetLabel.textContent = `ASSIGN ABILITY — ${SLOT_LABELS[slot] || slot.toUpperCase()}`;
  if (dom.grimoireSearchInput) dom.grimoireSearchInput.value = '';
  renderGrimoireBody();
  if (dom.spellGrimoire) dom.spellGrimoire.hidden = false;
  dom.grimoireSearchInput?.focus();
}

export function closeGrimoire() {
  activeSlot = null;
  if (dom.spellGrimoire) dom.spellGrimoire.hidden = true;
}

export function renderGrimoireBody() {
  if (!dom.grimoireBody) return;
  if (dom.grimoireCategorySelect) dom.grimoireCategorySelect.hidden = true;
  if (dom.grimoireExpandAllBtn) dom.grimoireExpandAllBtn.hidden = true;
  if (dom.grimoireCollapseAllBtn) dom.grimoireCollapseAllBtn.hidden = true;

  const currentSpellId = activeSlot ? draftBindings[activeSlot] : null;
  const query = (dom.grimoireSearchInput?.value || '').trim().toLowerCase();
  const matchingSpells = SPELLS.filter((spell) => !query || `${spell.name} ${spell.description} ${spell.tags.join(' ')}`.toLowerCase().includes(query));

  const table = document.createElement('table');
  table.className = 'grimoire-table';
  table.innerHTML = `<thead><tr><th>ABILITY</th><th>COMBAT BEHAVIOR</th><th>TAGS</th><th>ACTION</th></tr></thead>`;
  const tbody = document.createElement('tbody');

  for (const spell of matchingSpells) {
    const isBound = spell.id === currentSpellId;
    const tr = document.createElement('tr');
    tr.className = 'grimoire-spell-row';
    tr.setAttribute('aria-selected', String(isBound));
    const tagsHtml = spell.tags.map((t) => `<span class="spell-tag">${t}</span>`).join('');
    tr.innerHTML = `<td><div class="cell-ability"><span class="ability-icon-box" style="color:#ef4444">${spell.iconHtml || spell.icon}</span><span class="ability-name">${spell.name}</span></div></td><td class="cell-behavior">${spell.description}</td><td><div class="cell-tags">${tagsHtml}</div></td><td><button type="button" class="bind-action-btn ${isBound ? 'is-bound' : ''}">${isBound ? 'BOUND' : 'BIND'}</button></td>`;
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

export function openDummyModal() {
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

export function closeDummyModal() {
  if (dom.dummyModal) dom.dummyModal.hidden = true;
}
