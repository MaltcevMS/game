import { MOVEMENT_KEYS, NETWORK_UPDATE_MS, WORLD_UPDATE_MS } from './config.js';
import { state, isPetrified, currentChargeRatio, getPlayerElements, clearPlayerCharge } from './state.js';
import { getActiveScene, applyScene, resetPlayersForScene, getInitialSceneId } from './scenes/scene-manager.js';
import { createPlayer, updatePlayer, updateFloatingDamage } from './physics.js';
import {
  updateLocalChargeState, updateElementCombinations,
  updateProjectiles, spawnVolley
} from './spells/elemental-ball.js';
import { updateLocalBeamState, updateBeams } from './spells/elemental-beam.js';
import { spawnAoe, updateAoes } from './spells/elemental-aoe.js';
import { spawnArcBall, updateArcProjectiles } from './spells/arc-elemental-ball.js';
import { spawnBurst } from './spells/elemental-burst.js';
import { spawnBouncingOrb, updateBouncingOrbs } from './spells/bouncing-elemental-orb.js';
import { spawnReturningProjectile, updateReturningProjectiles } from './spells/returning-projectile.js';
import { spawnNova } from './spells/elemental-nova.js';
import { spawnCone, updateCones } from './spells/elemental-cone.js';
import { spawnWave, updateWaves } from './spells/elemental-wave.js';
import { castBlink } from './spells/elemental-blink.js';
import { castSwap } from './spells/elemental-swap.js';
import { spawnShield, updateShields } from './spells/elemental-shield.js';
import {
  dom, fitArena, setMenuOpen, selectElement, setElementSelectionLocked,
  renderSceneExplorer, setSceneExplorerVisible, setOnSceneSelect, initUiEvents
} from './ui.js';
import { send, changeScene, broadcastWorldState, startHostOrJoin } from './network.js';
import { renderFrame } from './renderer.js';

applyScene(getInitialSceneId());

const ctx = dom.canvas.getContext('2d');
state.players.set(state.myId, createPlayer(state.myId));

const BUTTON_TO_SLOT = { 0: 'lmb', 1: 'mmb', 2: 'rmb' };
const SLOT_TO_BUTTON_MASK = { lmb: 1, mmb: 4, rmb: 2 };
let beamingSlot = null;

function sendLocalPlayerState(now = performance.now()) {
  const player = state.players.get(state.myId);
  if (!player || !state.hostConn) return;
  send(state.hostConn, {
    type: 'state',
    name: state.playerName,
    color: state.playerColor,
    x: player.x,
    y: player.y,
    angle: player.angle,
    chargeElement: state.selectedElement,
    isCharging: state.chargeStartedAt !== null,
    chargeRatio: currentChargeRatio(now),
    beamElement: state.selectedElement,
    isBeaming: state.isBeaming
  });
}

function updateMouseWorldCoords(clientX, clientY) {
  const bounds = dom.canvas.getBoundingClientRect();
  const canvasX = ((clientX - bounds.left) * dom.canvas.width) / bounds.width;
  const canvasY = ((clientY - bounds.top) * dom.canvas.height) / bounds.height;
  if (getActiveScene().useCamera) {
    state.mouse.x = canvasX - dom.canvas.width / 2 + state.camera.x;
    state.mouse.y = canvasY - dom.canvas.height / 2 + state.camera.y;
  } else {
    state.mouse.x = canvasX;
    state.mouse.y = canvasY;
  }
}

function stopBeaming() {
  if (!state.isBeaming && beamingSlot === null) return;
  state.isBeaming = false;
  beamingSlot = null;
  const player = state.players.get(state.myId);
  if (player) player.isBeaming = false;
  sendLocalPlayerState();
}

function castInstantSpell(spellId) {
  const now = performance.now();
  const player = state.players.get(state.myId);
  if (!player || isPetrified(player, now)) return;

  const targetX = state.mouse.x;
  const targetY = state.mouse.y;
  const angle = Math.atan2(targetY - player.y, targetX - player.x);
  player.angle = angle;

  if (state.hostConn) {
    send(state.hostConn, {
      type: 'cast-spell',
      spellId,
      element: state.selectedElement,
      x: targetX,
      y: targetY,
      angle
    });
    if (spellId === 'elemental-aoe') spawnAoe(player, state.selectedElement, targetX, targetY, now);
    else if (spellId === 'arc-elemental-ball') spawnArcBall(player, state.selectedElement, targetX, targetY, now);
    else if (spellId === 'elemental-nova') spawnNova(player, state.selectedElement, now);
    else if (spellId === 'elemental-cone') spawnCone(player, state.selectedElement, angle, now);
    else if (spellId === 'elemental-blink') castBlink(player, state.selectedElement, targetX, targetY, now);
    else if (spellId === 'elemental-swap') castSwap(player, state.selectedElement, targetX, targetY, now);
    else if (spellId === 'elemental-shield') spawnShield(player, state.selectedElement, now);
    return;
  }

  let spawned = false;
  if (spellId === 'elemental-aoe') spawned = spawnAoe(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'arc-elemental-ball') spawned = spawnArcBall(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'elemental-burst') spawned = spawnBurst(player, state.selectedElement, angle, now);
  else if (spellId === 'bouncing-elemental-orb') spawned = spawnBouncingOrb(player, state.selectedElement, angle, now);
  else if (spellId === 'returning-projectile') spawned = spawnReturningProjectile(player, state.selectedElement, angle, now);
  else if (spellId === 'elemental-nova') spawned = spawnNova(player, state.selectedElement, now);
  else if (spellId === 'elemental-cone') spawned = spawnCone(player, state.selectedElement, angle, now);
  else if (spellId === 'elemental-wave') spawned = spawnWave(player, state.selectedElement, angle, now);
  else if (spellId === 'elemental-blink') spawned = castBlink(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'elemental-swap') spawned = castSwap(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'elemental-shield') spawned = spawnShield(player, state.selectedElement, now);

  if (spawned && state.isHost) broadcastWorldState();
}

function finishCharge() {
  if (state.chargeStartedAt === null) return;
  const chargeRatio = currentChargeRatio();
  state.chargeStartedAt = null;
  setElementSelectionLocked(false);

  const player = state.players.get(state.myId);
  if (!player) return;
  if (isPetrified(player, performance.now())) {
    player.isCharging = false;
    player.chargeRatio = 0;
    return;
  }

  player.chargeElement = state.selectedElement;
  player.isCharging = true;
  player.chargeRatio = chargeRatio;
  player.angle = Math.atan2(state.mouse.y - player.y, state.mouse.x - player.x);

  if (state.isHost) {
    updateElementCombinations();
    const spawned = spawnVolley(player, getPlayerElements(player), player.angle, chargeRatio);
    clearPlayerCharge(player);
    if (spawned) broadcastWorldState();
    return;
  }

  if (state.hostConn) {
    send(state.hostConn, { type: 'fire', element: state.selectedElement, angle: player.angle, charge: chargeRatio });
    player.isCharging = false;
    player.chargeRatio = 0;
    return;
  }

  spawnVolley(player, getPlayerElements(player), player.angle, chargeRatio);
  clearPlayerCharge(player);
}
window.addEventListener('contextmenu', (event) => {
  event.preventDefault();
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Escape') {
    event.preventDefault();
    stopBeaming();
    setMenuOpen(!state.menuOpen);
    return;
  }
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
  const element = { Digit1: 'fire', Digit2: 'water', Digit3: 'earth' }[event.code];
  if (element) selectElement(element);
  if (state.menuOpen) return;
  if (MOVEMENT_KEYS.has(event.code)) event.preventDefault();
  state.keys.add(event.code);
});

window.addEventListener('keyup', (event) => state.keys.delete(event.code));
window.addEventListener('blur', () => {
  state.keys.clear();
  finishCharge();
  stopBeaming();
});

dom.canvas.addEventListener('pointerdown', (event) => {
  dom.canvas.focus();
  const player = state.players.get(state.myId);
  if (player && isPetrified(player, performance.now())) return;

  const slot = BUTTON_TO_SLOT[event.button];
  if (!slot) return;
  event.preventDefault();
  const spellId = state.spellBindings[slot];

  if (spellId === 'elemental-ball') {
    if (state.chargeStartedAt !== null || state.isBeaming) return;
    updateMouseWorldCoords(event.clientX, event.clientY);
    state.chargeStartedAt = performance.now();
    setElementSelectionLocked(true);
    if (dom.canvas.setPointerCapture) dom.canvas.setPointerCapture(event.pointerId);
  } else if (spellId === 'elemental-beam') {
    if (state.isBeaming || state.chargeStartedAt !== null) return;
    updateMouseWorldCoords(event.clientX, event.clientY);
    state.isBeaming = true;
    beamingSlot = slot;
    if (player) {
      player.isBeaming = true;
      player.beamElement = state.selectedElement;
    }
    sendLocalPlayerState();
    if (dom.canvas.setPointerCapture) dom.canvas.setPointerCapture(event.pointerId);
  } else {
    updateMouseWorldCoords(event.clientX, event.clientY);
    castInstantSpell(spellId);
  }
});

dom.canvas.addEventListener('mousemove', (event) => updateMouseWorldCoords(event.clientX, event.clientY));
window.addEventListener('pointermove', (event) => {
  if (state.chargeStartedAt !== null || state.isBeaming) {
    updateMouseWorldCoords(event.clientX, event.clientY);
    if (state.isBeaming && beamingSlot && (event.buttons & SLOT_TO_BUTTON_MASK[beamingSlot]) === 0) {
      stopBeaming();
    }
  }
});
window.addEventListener('pointerup', (event) => {
  const slot = BUTTON_TO_SLOT[event.button];
  if (!slot) return;
  const spellId = state.spellBindings[slot];
  if (spellId === 'elemental-ball') finishCharge();
  if (spellId === 'elemental-beam') stopBeaming();
});
window.addEventListener('pointercancel', (event) => {
  if (state.isBeaming && beamingSlot && (event.buttons & SLOT_TO_BUTTON_MASK[beamingSlot]) !== 0) {
    return;
  }
  finishCharge();
  stopBeaming();
});
window.addEventListener('resize', fitArena);
window.addEventListener('popstate', () => changeScene(getInitialSceneId()));

setOnSceneSelect(changeScene);
initUiEvents(startHostOrJoin);
resetPlayersForScene(() => {
  stopBeaming();
  setElementSelectionLocked(false);
});
renderSceneExplorer();
setSceneExplorerVisible(true);
fitArena();
setMenuOpen(true);

let lastNetworkUpdate = 0;
let lastWorldUpdate = 0;
let previousFrame = performance.now();

function frame(now) {
  const deltaSeconds = Math.min((now - previousFrame) / 1000, 0.05);
  previousFrame = now;

  if (!state.hostConn) {
    getActiveScene().update(now, () => {
      state.chargeStartedAt = null;
      stopBeaming();
      setElementSelectionLocked(false);
    });
  }

  updatePlayer(deltaSeconds, now);
  updateProjectiles(deltaSeconds, now);
  updateArcProjectiles(deltaSeconds, now);
  updateBouncingOrbs(deltaSeconds, now);
  updateReturningProjectiles(deltaSeconds, now);
  updateWaves(deltaSeconds, now);
  updateCones(now);
  updateShields(now);
  updateAoes(now);
  updateFloatingDamage(now);
  updateLocalChargeState(now);
  updateLocalBeamState(now);
  if (state.isHost) updateElementCombinations();
  updateBeams(now);
  renderFrame(ctx, dom.canvas, now);

  if (now - lastNetworkUpdate >= NETWORK_UPDATE_MS) {
    sendLocalPlayerState(now);
    lastNetworkUpdate = now;
  }

  if (state.isHost && now - lastWorldUpdate >= WORLD_UPDATE_MS) {
    broadcastWorldState();
    lastWorldUpdate = now;
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
