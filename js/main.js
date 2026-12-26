import { MOVEMENT_KEYS, NETWORK_UPDATE_MS, WORLD_UPDATE_MS, ELEMENT_ORDER } from './config.js';
import { state, isPetrified, currentChargeRatio } from './state.js';
import { getActiveScene, applyScene, resetPlayersForScene, getInitialSceneId } from './scenes/scene-manager.js';
import { druidBoss } from './scenes/druid-scene.js';
import { triggerDruidPlayerSkill } from './bosses/druid.js';
import { stepDruidClientVisuals } from './bosses/druid-sync.js';
import { createPlayer, updatePlayer, updateFloatingDamage } from './physics.js';
import { updateLocalBeamState, updateBeams } from './spells/elemental-beam.js';
import { spawnAoe, updateAoes } from './spells/elemental-aoe.js';
import { spawnElementalProjectile, updateArcProjectiles, stepArcCurve } from './spells/elemental-projectile.js';
import { startElementalCharge, releaseElementalCharge, updateElementalCharge } from './spells/elemental-charge.js';
import { castBlink } from './spells/elemental-blink.js';
import {
  startShieldHold, stopShieldHold, updateShields, stepShieldMode, setShieldModeForPlayer
} from './spells/elemental-shield.js';
import { castElementalBuff } from './spells/self-buffs.js';
import { spawnWall, updateZonesAndTerrain, stepWallMode } from './spells/zones-and-terrain.js';
import { updateStatuses } from './spells/status-effects.js';
import { updateDummies } from './dummy-players.js';
import { renderPowerPoolsUi, computeSpellCost, spendPower } from './elemental-power.js';
import {
  dom, fitArena, setMenuOpen, selectElement, setElementSelectionLocked,
  renderSceneExplorer, setSceneExplorerVisible, setOnSceneSelect, initUiEvents,
  renderBottomHud, setLastUsedSlot, cycleLastUsedSlotSpell, updateDummyControlsUi,
  getDruidSkillSlots, renderDruidHud
} from './ui.js';
import { send, changeScene, broadcastWorldState, startHostOrJoin } from './network.js';
import { renderFrame } from './renderer.js';
import { resolveDruidWallCollisions } from './bosses/druid-abilities.js';

applyScene(getInitialSceneId());

const ctx = dom.canvas.getContext('2d');
state.players.set(state.myId, createPlayer(state.myId));

const BUTTON_TO_SLOT = { 0: 'lmb', 1: 'mmb', 2: 'rmb' };
const SLOT_TO_BUTTON_MASK = { lmb: 1, mmb: 4, rmb: 2 };
let heldChannelSlot = null;

function isLocalDruidBoss() {
  return Boolean(state.playingAsDruid && state.activeSceneId === 'druid');
}

function castLocalDruidSkill(skillId) {
  const now = performance.now();
  const tx = state.mouse.x;
  const ty = state.mouse.y;
  druidBoss.facingAngle = Math.atan2(ty - druidBoss.y, tx - druidBoss.x);
  if (state.hostConn) {
    send(state.hostConn, { type: 'druid-skill', skillId, x: tx, y: ty });
    return;
  }
  if (triggerDruidPlayerSkill(druidBoss, skillId, tx, ty, state.players, now) && state.isHost) {
    broadcastWorldState();
  }
}

function sendLocalPlayerState(now = performance.now()) {
  const player = state.players.get(state.myId);
  if (!player || !state.hostConn) return;
  if (isLocalDruidBoss()) {
    send(state.hostConn, {
      type: 'state',
      name: state.playerName,
      color: state.playerColor,
      x: druidBoss.x,
      y: druidBoss.y,
      angle: druidBoss.facingAngle
    });
    return;
  }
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
    beamStraight: Boolean(state.beamStraight),
    beamTriple: state.isBeaming && (state.keys.has('ShiftLeft') || state.keys.has('ShiftRight'))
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
  const wasActive = state.isBeaming || heldChannelSlot !== null;
  if (!wasActive) return;
  state.isBeaming = false;
  heldChannelSlot = null;
  const player = state.players.get(state.myId);
  if (player) player.isBeaming = false;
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
      spellId: 'elemental-projectile',
      element: state.selectedElement,
      x: targetX,
      y: targetY,
      curve: state.arcCurve,
      burst,
      angle
    });
    return;
  }

  const spawned = spawnElementalProjectile(player, state.selectedElement, targetX, targetY, state.arcCurve, now, burst);
  if (spawned && state.isHost) broadcastWorldState();
}

function finishWallAim() {
  if (!state.isAimingWall) return;
  state.isAimingWall = false;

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
      spellId: 'elemental-wall',
      element: state.selectedElement,
      x: targetX,
      y: targetY,
      angle,
      wallMode: state.wallMode
    });
    return;
  }

  const spawned = spawnWall(player, state.selectedElement, targetX, targetY, now, angle, state.wallMode);
  if (spawned && state.isHost) broadcastWorldState();
}

function finishElementalCharge() {
  if (!state.isChargingCircle) return;
  state.isChargingCircle = false;
  setElementSelectionLocked(false);

  const now = performance.now();
  const player = state.players.get(state.myId);
  if (!player) return;

  if (state.hostConn) {
    player.activeCharge = null;
    send(state.hostConn, {
      type: 'cast-spell',
      spellId: 'elemental-charge-release',
      element: state.selectedElement
    });
    return;
  }

  const released = releaseElementalCharge(player, now);
  if (released && state.isHost) broadcastWorldState();
}

function finishShieldHold() {
  if (!state.isShielding) return;
  state.isShielding = false;
  setElementSelectionLocked(false);

  const player = state.players.get(state.myId);
  if (state.hostConn) {
    if (player) state.shields.delete(player.id);
    send(state.hostConn, {
      type: 'cast-spell',
      spellId: 'elemental-shield-stop',
      element: state.selectedElement
    });
    return;
  }

  if (stopShieldHold(player) && state.isHost) broadcastWorldState();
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
  else if (spellId === 'elemental-blink') spawned = castBlink(player, state.selectedElement, targetX, targetY, now);
  else if (spellId === 'elemental-buff') spawned = castElementalBuff(player, state.selectedElement, now);

  if (spawned && state.isHost) broadcastWorldState();
}
window.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('wheel', (event) => {
  if (state.menuOpen || event.deltaY === 0 || isLocalDruidBoss()) return;
  event.preventDefault();
  if (state.isAimingArc) {
    state.arcCurve = stepArcCurve(state.arcCurve, event.deltaY);
    localStorage.setItem('ea_arc_curve', String(state.arcCurve));
    const player = state.players.get(state.myId);
    if (player) player.arcCurve = state.arcCurve;
    sendLocalPlayerState();
    return;
  }
  if (state.isAimingWall) {
    state.wallMode = stepWallMode(state.wallMode, event.deltaY);
    return;
  }
  if (state.isShielding) {
    state.shieldMode = stepShieldMode(state.shieldMode, event.deltaY);
    const player = state.players.get(state.myId);
    setShieldModeForPlayer(player, state.shieldMode);
    if (state.hostConn) {
      send(state.hostConn, {
        type: 'cast-spell',
        spellId: 'elemental-shield-mode',
        element: state.selectedElement,
        shieldMode: state.shieldMode
      });
    } else if (state.isHost) {
      broadcastWorldState();
    }
    return;
  }
  if (state.isBeaming) {
    state.beamStraight = !state.beamStraight;
    const player = state.players.get(state.myId);
    if (player) player.beamStraight = state.beamStraight;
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
    state.isAimingWall = false;
    finishElementalCharge();
    finishShieldHold();
    setMenuOpen(!state.menuOpen);
    return;
  }
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;

  if (!state.menuOpen && isLocalDruidBoss() && event.code.startsWith('Digit')) {
    const num = event.code.slice(5);
    const slot = getDruidSkillSlots().find((s) => s.key === num);
    if (slot) {
      event.preventDefault();
      castLocalDruidSkill(slot.skillId);
      return;
    }
  }

  const element = { Digit1: 'fire', Digit2: 'water', Digit3: 'earth' }[event.code];
  if (element && !isLocalDruidBoss()) selectElement(element);
  if (state.menuOpen) return;
  if (event.code === 'KeyQ' && !isLocalDruidBoss()) { cycleLastUsedSlotSpell(-1); return; }
  if (event.code === 'KeyE' && !isLocalDruidBoss()) { cycleLastUsedSlotSpell(1); return; }
  if (MOVEMENT_KEYS.has(event.code)) event.preventDefault();
  state.keys.add(event.code);
});

window.addEventListener('keyup', (event) => state.keys.delete(event.code));
window.addEventListener('blur', () => {
  state.keys.clear();
  finishArcAim();
  finishWallAim();
  finishElementalCharge();
  finishShieldHold();
  stopHeldChannels();
});
dom.canvas.addEventListener('pointerdown', (event) => {
  dom.canvas.focus();
  const now = performance.now();

  if (isLocalDruidBoss()) {
    event.preventDefault();
    updateMouseWorldCoords(event.clientX, event.clientY);
    if (event.button === 0) castLocalDruidSkill('thorn');
    else if (event.button === 2) castLocalDruidSkill('roots');
    return;
  }

  const player = state.players.get(state.myId);
  if (player && (isPetrified(player, now) || player.deadUntil > now)) return;

  const slot = BUTTON_TO_SLOT[event.button];
  if (!slot) return;
  event.preventDefault();
  setLastUsedSlot(slot);

  const spellId = state.spellBindings[slot];
  const isBusy = heldChannelSlot !== null || state.isAimingArc || state.isAimingWall || state.isChargingCircle || state.isShielding;

  if (spellId === 'elemental-projectile') {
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
  } else if (spellId === 'elemental-wall') {
    if (isBusy) return;
    updateMouseWorldCoords(event.clientX, event.clientY);
    state.isAimingWall = true;
    if (dom.canvas.setPointerCapture) dom.canvas.setPointerCapture(event.pointerId);
  } else if (spellId === 'elemental-charge') {
    if (isBusy) return;
    updateMouseWorldCoords(event.clientX, event.clientY);
    if (startElementalCharge(player, state.selectedElement, now)) {
      state.isChargingCircle = true;
      setElementSelectionLocked(true);
      if (state.hostConn) send(state.hostConn, { type: 'cast-spell', spellId: 'elemental-charge-start', element: state.selectedElement });
      if (dom.canvas.setPointerCapture) dom.canvas.setPointerCapture(event.pointerId);
    }
  } else if (spellId === 'elemental-shield') {
    if (isBusy) return;
    updateMouseWorldCoords(event.clientX, event.clientY);
    if (startShieldHold(player, state.selectedElement, state.shieldMode, now)) {
      state.isShielding = true;
      setElementSelectionLocked(true);
      if (state.hostConn) {
        send(state.hostConn, { type: 'cast-spell', spellId: 'elemental-shield-start', element: state.selectedElement, shieldMode: state.shieldMode });
      } else if (state.isHost) {
        broadcastWorldState();
      }
      if (dom.canvas.setPointerCapture) dom.canvas.setPointerCapture(event.pointerId);
    }
  } else if (spellId === 'elemental-beam') {
    if (isBusy) return;
    updateMouseWorldCoords(event.clientX, event.clientY);
    heldChannelSlot = slot;
    state.isBeaming = true;
    if (player) { player.isBeaming = true; player.beamElement = state.selectedElement; }
    sendLocalPlayerState();
    if (dom.canvas.setPointerCapture) dom.canvas.setPointerCapture(event.pointerId);
  } else {
    updateMouseWorldCoords(event.clientX, event.clientY);
    castInstantSpell(spellId);
  }
});

dom.canvas.addEventListener('mousemove', (event) => updateMouseWorldCoords(event.clientX, event.clientY));
window.addEventListener('pointermove', (event) => {
  if (event.target === dom.canvas || heldChannelSlot !== null || state.isAimingArc || state.isAimingWall || state.isShielding || state.isChargingCircle) {
    updateMouseWorldCoords(event.clientX, event.clientY);
  }
  if (heldChannelSlot && (event.buttons & SLOT_TO_BUTTON_MASK[heldChannelSlot]) === 0) stopHeldChannels();
});
window.addEventListener('pointerup', (event) => {
  const slot = BUTTON_TO_SLOT[event.button];
  if (!slot) return;
  const spellId = state.spellBindings[slot];
  if (spellId === 'elemental-projectile') finishArcAim();
  if (spellId === 'elemental-wall') finishWallAim();
  if (spellId === 'elemental-charge') finishElementalCharge();
  if (spellId === 'elemental-shield') finishShieldHold();
  if (slot === heldChannelSlot) stopHeldChannels();
});
window.addEventListener('pointercancel', (event) => {
  if (heldChannelSlot && (event.buttons & SLOT_TO_BUTTON_MASK[heldChannelSlot]) !== 0) return;
  finishArcAim(); finishWallAim(); finishElementalCharge(); finishShieldHold(); stopHeldChannels();
});
window.addEventListener('resize', fitArena);
window.addEventListener('popstate', () => changeScene(getInitialSceneId()));
setOnSceneSelect(changeScene);
initUiEvents(startHostOrJoin, () => { if (state.isHost) broadcastWorldState(); });
resetPlayersForScene(() => {
  state.isAimingArc = false; state.isAimingWall = false; state.isChargingCircle = false; state.isShielding = false;
  stopHeldChannels(); setElementSelectionLocked(false);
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

  if (isLocalDruidBoss()) {
    const localPlayer = state.players.get(state.myId);
    if (localPlayer) { localPlayer.x = -9999; localPlayer.y = -9999; }
    if (druidBoss.hp > 0 && !(druidBoss.cage && druidBoss.cage.hp > 0)) {
      const hx = Number(state.keys.has('KeyD') || state.keys.has('ArrowRight'))
        - Number(state.keys.has('KeyA') || state.keys.has('ArrowLeft'));
      const vy = Number(state.keys.has('KeyS') || state.keys.has('ArrowDown'))
        - Number(state.keys.has('KeyW') || state.keys.has('ArrowUp'));
      const len = Math.hypot(hx, vy);
      if (len > 0) {
        const scene = getActiveScene();
        const pad = druidBoss.radius + 24;
        druidBoss.x = Math.max(pad, Math.min(scene.width - pad, druidBoss.x + (hx / len) * druidBoss.moveSpeed * deltaSeconds));
        druidBoss.y = Math.max(pad, Math.min(scene.height - pad, druidBoss.y + (vy / len) * druidBoss.moveSpeed * deltaSeconds));
      }
      druidBoss.facingAngle = Math.atan2(state.mouse.y - druidBoss.y, state.mouse.x - druidBoss.x);
    }
    resolveDruidWallCollisions(druidBoss, now);
    state.camera.x = druidBoss.x;
    state.camera.y = druidBoss.y;
  }

  if (!state.hostConn) {
    getActiveScene().update(now, () => {
      state.isAimingArc = false; state.isAimingWall = false; state.isChargingCircle = false; state.isShielding = false;
      stopHeldChannels(); setElementSelectionLocked(false);
    });
  } else if (state.activeSceneId === 'druid') {
    stepDruidClientVisuals(druidBoss, deltaSeconds, now);
  }

  if (!isLocalDruidBoss()) {
    updatePlayer(deltaSeconds, now);
  }
  const dummyCast = updateDummies(now);
  if (dummyCast && state.isHost) broadcastWorldState();
  updateDummyControlsUi();

  updateArcProjectiles(deltaSeconds, now);
  updateElementalCharge(deltaSeconds, now);
  updateShields(now, deltaSeconds);
  updateAoes(now);
  updateZonesAndTerrain(now);
  updateStatuses(now);
  updateFloatingDamage(now);
  updateLocalBeamState(now);
  updateBeams(now);

  if (state.isBeaming) {
    const localPlayer = state.players.get(state.myId);
    const triple = state.keys.has('ShiftLeft') || state.keys.has('ShiftRight');
    const drain = computeSpellCost('elemental-beam', { triple }) * deltaSeconds;
    if (localPlayer && !spendPower(localPlayer, state.selectedElement, drain)) stopHeldChannels();
  }

  if (isLocalDruidBoss()) {
    renderDruidHud(now);
  } else {
    const powerCols = document.getElementById('elementalPowerColumns');
    if (powerCols) powerCols.style.display = '';
    renderPowerPoolsUi();
    renderBottomHud();
  }
  renderFrame(ctx, dom.canvas, now);

  if (now - lastNetworkUpdate >= NETWORK_UPDATE_MS) { sendLocalPlayerState(now); lastNetworkUpdate = now; }
  if (state.isHost && now - lastWorldUpdate >= WORLD_UPDATE_MS) { broadcastWorldState(); lastWorldUpdate = now; }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
