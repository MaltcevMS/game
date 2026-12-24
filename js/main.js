import { MOVEMENT_KEYS, NETWORK_UPDATE_MS, WORLD_UPDATE_MS, ELEMENT_ORDER } from './config.js';
import { state, isPetrified, currentChargeRatio, getPlayerElements, clearPlayerCharge } from './state.js';
import { getActiveScene, applyScene, resetPlayersForScene, getInitialSceneId } from './scenes/scene-manager.js';
import { createPlayer, updatePlayer, updateFloatingDamage } from './physics.js';
import {
  updateLocalChargeState, updateElementCombinations,
  updateProjectiles, spawnVolley
} from './spells/elemental-ball.js';
import { updateLocalBeamState, updateBeams } from './spells/elemental-beam.js';
import { spawnAoe, updateAoes } from './spells/elemental-aoe.js';
import { spawnStorm, updateStorms } from './spells/elemental-storm.js';
import { spawnArcBall, updateArcProjectiles, stepArcCurve } from './spells/elemental-projectile.js';
import { spawnBurst } from './spells/elemental-burst.js';
import { spawnBouncingOrb, updateBouncingOrbs } from './spells/bouncing-elemental-orb.js';
import { spawnReturningProjectile, updateReturningProjectiles } from './spells/returning-projectile.js';
import { spawnNova } from './spells/elemental-nova.js';
import { spawnAura, updateAuras } from './spells/elemental-aura.js';
import { spawnCone, updateCones } from './spells/elemental-cone.js';
import { spawnWave, updateWaves } from './spells/elemental-wave.js';
import { releaseChargeBeam, getChargeBeamRatio, updateChargeBeams } from './spells/elemental-charge.js';
import { updateDrain } from './spells/elemental-drain.js';
import { castBlink } from './spells/elemental-blink.js';
import { castSwap, updatePendingSwaps } from './spells/elemental-swap.js';
import { spawnShield, updateShields } from './spells/elemental-shield.js';
import { castInfusion, castHaste, updateReflections } from './spells/self-buffs.js';
import { castHex, castBomb } from './spells/target-debuffs.js';
import { spawnWall, spawnGround, spawnRune, updateZonesAndTerrain } from './spells/zones-and-terrain.js';
import { updateStatuses } from './spells/status-effects.js';
import { updateDummies } from './dummy-players.js';
import {
  dom, fitArena, setMenuOpen, selectElement, setElementSelectionLocked,
  renderSceneExplorer, setSceneExplorerVisible, setOnSceneSelect, initUiEvents,
  renderBottomHud, setLastUsedSlot, cycleLastUsedSlotSpell, updateDummyControlsUi
} from './ui.js';
import { send, changeScene, broadcastWorldState, startHostOrJoin } from './network.js';
import { renderFrame } from './renderer.js';

applyScene(getInitialSceneId());

const ctx = dom.canvas.getContext('2d');
state.players.set(state.myId, createPlayer(state.myId));

const BUTTON_TO_SLOT = { 0: 'lmb', 1: 'mmb', 2: 'rmb' };
const SLOT_TO_BUTTON_MASK = { lmb: 1, mmb: 4, rmb: 2 };
let heldChannelSlot = null;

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
    isAimingArc: state.isAimingArc,
    arcTargetX: state.mouse.x,
    arcTargetY: state.mouse.y,
    arcCurve: state.arcCurve,
    beamElement: state.selectedElement,
    isBeaming: state.isBeaming,
    isDraining: state.isDraining,
    drainElement: state.selectedElement,
    drainX: state.mouse.x,
    drainY: state.mouse.y,
    isReflecting: state.isReflecting,
    reflectElement: state.selectedElement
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

function stopHeldChannels() {
  const wasActive = state.isBeaming || state.isDraining || state.isReflecting || heldChannelSlot !== null;
  if (!wasActive) return;
  state.isBeaming = false;
  state.isDraining = false;
  state.isReflecting = false;
  heldChannelSlot = null;
  const player = state.players.get(state.myId);
  if (player) {
    player.isBeaming = false;
    player.isDraining = false;
    player.isReflecting = false;
  }
  sendLocalPlayerState();
}
function finishArcAim() {
  if (!state.isAimingArc) return;
  state.isAimingArc = false;
  const player = state.players.get(state.myId);
  if (player) player.isAimingArc = false;
  sendLocalPlayerState();

  const now = performance.now();
  if (!player || isPetrified(player, now) || player.deadUntil > now) return;

  const targetX = state.mouse.x;
  const targetY = state.mouse.y;
  const angle = Math.atan2(targetY - player.y, targetX - player.x);
  const burst = state.keys.has('ShiftLeft') || state.keys.has('ShiftRight');
  player.angle = angle;

  if (state.hostConn) {
    send(state.hostConn, {
      type: 'cast-spell',
      spellId: 'arc-elemental-ball',
      element: state.selectedElement,
      x: targetX,
      y: targetY,
      curve: state.arcCurve,
      burst,
      angle
    });
    return;
  }

  const spawned = spawnArcBall(player, state.selectedElement, targetX, targetY, state.arcCurve, now, burst);
  if (spawned && state.isHost) broadcastWorldState();
}

function finishChargeBeam() {
  if (state.chargeBeamStartedAt === null) return;
  const ratio = getChargeBeamRatio(state.chargeBeamStartedAt);
  state.chargeBeamStartedAt = null;
  setElementSelectionLocked(false);

  const now = performance.now();
  const player = state.players.get(state.myId);
  if (!player || isPetrified(player, now) || player.deadUntil > now) return;
  const angle = Math.atan2(state.mouse.y - player.y, state.mouse.x - player.x);
  player.angle = angle;

  if (state.hostConn) {
    send(state.hostConn, {
      type: 'cast-spell',
      spellId: 'elemental-charge',
      element: state.selectedElement,
      angle,
      ratio
    });
  }
  const spawned = releaseChargeBeam(player, state.selectedElement, angle, ratio);
  if (spawned && state.isHost) broadcastWorldState();
}

function castInstantSpell(spellId) {
  const now = performance.now();
  const player = state.players.get(state.myId);
  if (!player || isPetrified(player, now) || player.deadUntil > now) return;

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
  }

  let spawned = false;
  if (spellId === 'elemental-aoe') spawned = spawnAoe(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'elemental-storm') spawned = spawnStorm(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'elemental-burst') spawned = spawnBurst(player, state.selectedElement, angle, now);
  else if (spellId === 'bouncing-elemental-orb') spawned = spawnBouncingOrb(player, state.selectedElement, angle, now);
  else if (spellId === 'returning-projectile') spawned = spawnReturningProjectile(player, state.selectedElement, angle, now);
  else if (spellId === 'elemental-nova') spawned = spawnNova(player, state.selectedElement, now);
  else if (spellId === 'elemental-aura') spawned = spawnAura(player, state.selectedElement, now);
  else if (spellId === 'elemental-cone') spawned = spawnCone(player, state.selectedElement, angle, now);
  else if (spellId === 'elemental-wave') spawned = spawnWave(player, state.selectedElement, angle, now);
  else if (spellId === 'elemental-blink') spawned = castBlink(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'elemental-swap') spawned = castSwap(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'elemental-shield') spawned = spawnShield(player, state.selectedElement, now);
  else if (spellId === 'elemental-infusion') spawned = castInfusion(player, state.selectedElement, now);
  else if (spellId === 'elemental-haste') spawned = castHaste(player, state.selectedElement, now);
  else if (spellId === 'elemental-hex') spawned = castHex(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'elemental-bomb') spawned = castBomb(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'elemental-wall') spawned = spawnWall(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'elemental-ground') spawned = spawnGround(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'elemental-rune') spawned = spawnRune(player, state.selectedElement, targetX, targetY, now);

  if (spawned && state.isHost) broadcastWorldState();
}

function finishCharge() {
  if (state.chargeStartedAt === null) return;
  const chargeRatio = currentChargeRatio();
  state.chargeStartedAt = null;
  setElementSelectionLocked(false);

  const now = performance.now();
  const player = state.players.get(state.myId);
  if (!player) return;
  if (isPetrified(player, now) || player.deadUntil > now) {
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

window.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('wheel', (event) => {
  if (state.menuOpen || event.deltaY === 0) return;
  event.preventDefault();
  if (state.isAimingArc) {
    state.arcCurve = stepArcCurve(state.arcCurve, event.deltaY);
    localStorage.setItem('ea_arc_curve', String(state.arcCurve));
    const player = state.players.get(state.myId);
    if (player) player.arcCurve = state.arcCurve;
    sendLocalPlayerState();
    return;
  }
  const dir = event.deltaY > 0 ? 1 : -1;
  const idx = ELEMENT_ORDER.indexOf(state.selectedElement);
  const next = ELEMENT_ORDER[(idx + dir + ELEMENT_ORDER.length) % ELEMENT_ORDER.length];
  selectElement(next);
}, { passive: false });

window.addEventListener('keydown', (event) => {
  if (event.code === 'Escape') {
    event.preventDefault();
    stopHeldChannels();
    state.isAimingArc = false;
    setMenuOpen(!state.menuOpen);
    return;
  }
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
  const element = { Digit1: 'fire', Digit2: 'water', Digit3: 'earth' }[event.code];
  if (element) selectElement(element);
  if (state.menuOpen) return;
  if (event.code === 'KeyQ') { cycleLastUsedSlotSpell(-1); return; }
  if (event.code === 'KeyE') { cycleLastUsedSlotSpell(1); return; }
  if (MOVEMENT_KEYS.has(event.code)) event.preventDefault();
  state.keys.add(event.code);
});

window.addEventListener('keyup', (event) => state.keys.delete(event.code));
window.addEventListener('blur', () => {
  state.keys.clear();
  finishCharge();
  finishChargeBeam();
  finishArcAim();
  stopHeldChannels();
});

dom.canvas.addEventListener('pointerdown', (event) => {
  dom.canvas.focus();
  const now = performance.now();
  const player = state.players.get(state.myId);
  if (player && (isPetrified(player, now) || player.deadUntil > now)) return;

  const slot = BUTTON_TO_SLOT[event.button];
  if (!slot) return;
  event.preventDefault();
  setLastUsedSlot(slot);

  const spellId = state.spellBindings[slot];
  const isBusy = state.chargeStartedAt !== null || state.chargeBeamStartedAt !== null || heldChannelSlot !== null || state.isAimingArc;

  if (spellId === 'arc-elemental-ball') {
    if (isBusy) return;
    updateMouseWorldCoords(event.clientX, event.clientY);
    state.isAimingArc = true;
    if (player) {
      player.isAimingArc = true;
      player.arcTargetX = state.mouse.x;
      player.arcTargetY = state.mouse.y;
      player.arcCurve = state.arcCurve;
    }
    sendLocalPlayerState();
    if (dom.canvas.setPointerCapture) dom.canvas.setPointerCapture(event.pointerId);
  } else if (spellId === 'elemental-ball') {
    if (isBusy) return;
    updateMouseWorldCoords(event.clientX, event.clientY);
    state.chargeStartedAt = now;
    setElementSelectionLocked(true);
    if (dom.canvas.setPointerCapture) dom.canvas.setPointerCapture(event.pointerId);
  } else if (spellId === 'elemental-charge') {
    if (isBusy) return;
    updateMouseWorldCoords(event.clientX, event.clientY);
    state.chargeBeamStartedAt = now;
    setElementSelectionLocked(true);
    if (dom.canvas.setPointerCapture) dom.canvas.setPointerCapture(event.pointerId);
  } else if (spellId === 'elemental-beam' || spellId === 'elemental-drain' || spellId === 'elemental-reflection') {
    if (isBusy) return;
    updateMouseWorldCoords(event.clientX, event.clientY);
    heldChannelSlot = slot;
    if (spellId === 'elemental-beam') {
      state.isBeaming = true;
      if (player) { player.isBeaming = true; player.beamElement = state.selectedElement; }
    } else if (spellId === 'elemental-drain') {
      state.isDraining = true;
      if (player) { player.isDraining = true; player.drainElement = state.selectedElement; }
    } else if (spellId === 'elemental-reflection') {
      state.isReflecting = true;
      if (player) { player.isReflecting = true; player.reflectElement = state.selectedElement; }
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
  if (state.chargeStartedAt !== null || state.chargeBeamStartedAt !== null || heldChannelSlot !== null || state.isAimingArc) {
    updateMouseWorldCoords(event.clientX, event.clientY);
    if (heldChannelSlot && (event.buttons & SLOT_TO_BUTTON_MASK[heldChannelSlot]) === 0) stopHeldChannels();
  }
});
window.addEventListener('pointerup', (event) => {
  const slot = BUTTON_TO_SLOT[event.button];
  if (!slot) return;
  const spellId = state.spellBindings[slot];
  if (spellId === 'arc-elemental-ball') finishArcAim();
  if (spellId === 'elemental-ball') finishCharge();
  if (spellId === 'elemental-charge') finishChargeBeam();
  if (slot === heldChannelSlot) stopHeldChannels();
});
window.addEventListener('pointercancel', (event) => {
  if (heldChannelSlot && (event.buttons & SLOT_TO_BUTTON_MASK[heldChannelSlot]) !== 0) return;
  finishArcAim();
  finishCharge();
  finishChargeBeam();
  stopHeldChannels();
});
window.addEventListener('resize', fitArena);
window.addEventListener('popstate', () => changeScene(getInitialSceneId()));

setOnSceneSelect(changeScene);
initUiEvents(startHostOrJoin, () => {
  if (state.isHost) broadcastWorldState();
});
resetPlayersForScene(() => {
  state.isAimingArc = false;
  stopHeldChannels();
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
      state.chargeBeamStartedAt = null;
      state.isAimingArc = false;
      stopHeldChannels();
      setElementSelectionLocked(false);
    });
  }

  updatePlayer(deltaSeconds, now);
  const dummyCast = updateDummies(now);
  if (dummyCast && state.isHost) broadcastWorldState();
  updateDummyControlsUi();

  updateProjectiles(deltaSeconds, now);
  updateArcProjectiles(deltaSeconds, now);
  updateBouncingOrbs(deltaSeconds, now);
  updateReturningProjectiles(deltaSeconds, now);
  updateWaves(deltaSeconds, now);
  updateCones(now);
  updateShields(now);
  updateAoes(now);
  updateStorms(now);
  updateAuras(now);
  updateChargeBeams(now);
  updateDrain(now);
  updateReflections(now);
  updatePendingSwaps(now);
  updateZonesAndTerrain(now);
  updateStatuses(now);
  updateFloatingDamage(now);
  updateLocalChargeState(now);
  updateLocalBeamState(now);
  if (state.isHost) updateElementCombinations();
  updateBeams(now);
  renderBottomHud();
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
