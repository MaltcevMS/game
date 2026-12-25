import {
  DRUID_BASE_SKILLS, DRUID_TREE_NODES, DRUID_NODE_MAP,
  getNodeAncestors, getNodeDescendants
} from './bosses/druid-tree.js';
import { druidBoss, applyDruidTreeSelection } from './bosses/druid.js';

let draftDruidNodes = new Set(JSON.parse(localStorage.getItem('ea_druid_nodes') || '[]'));
applyDruidTreeSelection(druidBoss, Array.from(draftDruidNodes));

function renderDruidSkills(listEl) {
  if (!listEl) return;
  listEl.replaceChildren();
  for (const skill of DRUID_BASE_SKILLS) {
    const card = document.createElement('div');
    card.className = 'druid-skill-item';
    card.innerHTML = `
      <div class="druid-skill-top">
        <strong>${skill.name}</strong>
        <span class="spell-tag">${skill.element} • CD ${skill.cooldown}</span>
      </div>
      <p>${skill.description}</p>
    `;
    listEl.appendChild(card);
  }
}

export function renderDruidTree(wrapEl, countEl, inspectorEl) {
  if (!wrapEl) return;
  const svgNs = 'http://w3.org';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', '0 0 680 365');
  svg.classList.add('druid-tree-svg');

  for (const node of DRUID_TREE_NODES) {
    for (const parentId of node.parents) {
      const parent = DRUID_NODE_MAP.get(parentId);
      if (!parent) continue;
      const bothSelected = draftDruidNodes.has(node.id) && draftDruidNodes.has(parent.id);
      const line = document.createElementNS(svgNs, 'line');
      line.setAttribute('x1', String(parent.x));
      line.setAttribute('y1', String(parent.y));
      line.setAttribute('x2', String(node.x));
      line.setAttribute('y2', String(node.y));
      line.setAttribute('stroke', bothSelected ? '#4ade80' : (node.tier === 3 ? '#7dd3fc' : '#94a3b8'));
      line.setAttribute('stroke-width', bothSelected ? '4.5' : '3');
      line.setAttribute('stroke-linecap', 'round');
      svg.appendChild(line);
    }
  }

  for (const node of DRUID_TREE_NODES) {
    const selected = draftDruidNodes.has(node.id);
    const tierStroke = node.tier === 1 ? '#94a3b8' : node.tier === 2 ? '#7dd3fc' : '#22c55e';
    const tierFill = node.tier === 1 ? '#1e293b' : node.tier === 2 ? '#0c4a6e' : '#14532d';

    const g = document.createElementNS(svgNs, 'g');
    g.style.cursor = 'pointer';

    const circle = document.createElementNS(svgNs, 'circle');
    circle.setAttribute('cx', String(node.x));
    circle.setAttribute('cy', String(node.y));
    circle.setAttribute('r', String(node.r));
    circle.setAttribute('fill', selected ? tierFill : '#0f172a');
    circle.setAttribute('stroke', selected ? '#facc15' : tierStroke);
    circle.setAttribute('stroke-width', selected ? '4' : '3');
    g.appendChild(circle);

    if (selected) {
      const check = document.createElementNS(svgNs, 'text');
      check.setAttribute('x', String(node.x));
      check.setAttribute('y', String(node.y + 4));
      check.setAttribute('text-anchor', 'middle');
      check.setAttribute('fill', '#fef08a');
      check.setAttribute('font-size', '13');
      check.setAttribute('font-weight', '800');
      check.textContent = '✓';
      g.appendChild(check);
    }

    const inspect = () => {
      if (inspectorEl) inspectorEl.innerHTML = `<strong>${node.title}:</strong> ${node.desc}`;
    };

    g.addEventListener('mouseenter', inspect);
    g.addEventListener('click', () => {
      if (draftDruidNodes.has(node.id)) {
        draftDruidNodes.delete(node.id);
        for (const descId of getNodeDescendants(node.id)) draftDruidNodes.delete(descId);
      } else {
        draftDruidNodes.add(node.id);
        for (const ancId of getNodeAncestors(node.id)) draftDruidNodes.add(ancId);
      }
      inspect();
      renderDruidTree(wrapEl, countEl, inspectorEl);
    });
    svg.appendChild(g);
  }

  wrapEl.replaceChildren(svg);
  if (countEl) countEl.textContent = `${draftDruidNodes.size} SELECTED`;
}

export function initDruidSettingsUi(dom, onBossUpdated, setMenuOpen) {
  renderDruidSkills(dom.druidSkillList);
  renderDruidTree(dom.druidTreeWrap, dom.druidTreeCount, dom.druidNodeInspector);

  dom.bossTreeResetBtn?.addEventListener('click', () => {
    draftDruidNodes.clear();
    renderDruidTree(dom.druidTreeWrap, dom.druidTreeCount, dom.druidNodeInspector);
    if (dom.druidNodeInspector) dom.druidNodeInspector.textContent = 'Selection cleared. Click Apply to reset the Druid.';
  });

  dom.bossTreeApplyBtn?.addEventListener('click', () => {
    const chosen = Array.from(draftDruidNodes);
    localStorage.setItem('ea_druid_nodes', JSON.stringify(chosen));
    applyDruidTreeSelection(druidBoss, chosen);
    if (onBossUpdated) onBossUpdated();
    setMenuOpen(false);
  });
}
