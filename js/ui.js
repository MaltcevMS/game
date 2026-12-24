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
