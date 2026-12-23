import {
  ELEMENT_COLORS, ELEMENT_ORDER, PLAYER_COLORS, DEFAULT_PLAYER_COLOR,
  PROJECTILE_RADIUS, AOE_DURATION_MS, CONE_DURATION_MS, SHIELD_DURATION_MS
} from '../config.js';
import { state, getPlayerElements } from '../state.js';
import { getActiveScene, applyScene } from '../scenes/scene-manager.js';
import { ARC_CURVE_DEFAULT, normalizeArcCurve } from '../spells/arc-elemental-ball.js';
import { renderSceneExplorer, setElementSelectionLocked } from '../ui.js';

export function getWorldState() {
  const now = performance.now();
  const scene = getActiveScene();
  return {
    type: 'world',
    sceneId: state.activeSceneId,
    players: Array.from(state.players.values(), (p) => ({
      id: p.id, name: p.name, color: p.color, x: p.x, y: p.y, angle: p.angle, hp: p.hp,
      petrifiedFor: Math.max(0, p.petrifiedUntil - now),
      hitFor: Math.max(0, p.hitUntil - now),
      chargeElement: p.chargeElement, isCharging: p.isCharging, chargeRatio: p.chargeRatio,
      isAimingArc: p.id === state.myId ? state.isAimingArc : p.isAimingArc === true,
      arcTargetX: p.id === state.myId ? state.mouse.x : p.arcTargetX,
      arcTargetY: p.id === state.myId ? state.mouse.y : p.arcTargetY,
      arcCurve: p.id === state.myId ? state.arcCurve : (p.arcCurve ?? ARC_CURVE_DEFAULT),
      comboElements: getPlayerElements(p), isBeaming: p.isBeaming, beamElement: p.beamElement
    })),
    projectiles: Array.from(state.projectiles.values(), (proj) => ({ ...proj })),
    aoes: Array.from(state.aoes.values(), (aoe) => ({
      id: aoe.id, ownerId: aoe.ownerId, element: aoe.element, x: aoe.x, y: aoe.y,
      radius: aoe.radius, age: Math.max(0, now - aoe.startTime), duration: aoe.duration
    })),
    arcProjectiles: Array.from(state.arcProjectiles.values(), (arc) => ({
      id: arc.id, ownerId: arc.ownerId, element: arc.element,
      startX: arc.startX, startY: arc.startY, targetX: arc.targetX, targetY: arc.targetY,
      curve: arc.curve, x: arc.x, y: arc.y, elapsed: arc.elapsed, duration: arc.duration,
      canSplit: arc.canSplit === true
    })),
    bouncingOrbs: Array.from(state.bouncingOrbs.values(), (orb) => ({
      id: orb.id, ownerId: orb.ownerId, element: orb.element, x: orb.x, y: orb.y,
      vx: orb.vx, vy: orb.vy, radius: orb.radius, bouncesLeft: orb.bouncesLeft, life: orb.life
    })),
    returningProjectiles: Array.from(state.returningProjectiles.values(), (ret) => ({
      id: ret.id, ownerId: ret.ownerId, element: ret.element, x: ret.x, y: ret.y,
      angle: ret.angle, phase: ret.phase, traveled: ret.traveled, pauseRemaining: ret.pauseRemaining, radius: ret.radius
    })),
    cones: Array.from(state.cones.values(), (c) => ({
      id: c.id, ownerId: c.ownerId, element: c.element, x: c.x, y: c.y,
      angle: c.angle, range: c.range, halfAngle: c.halfAngle, age: Math.max(0, now - c.startTime), duration: c.duration
    })),
    waves: Array.from(state.waves.values(), (w) => ({
      id: w.id, ownerId: w.ownerId, element: w.element, x: w.x, y: w.y,
      angle: w.angle, vx: w.vx, vy: w.vy, halfWidth: w.halfWidth, life: w.life
    })),
    shields: Array.from(state.shields.values(), (s) => ({
      ownerId: s.ownerId, element: s.element, age: Math.max(0, now - s.startTime), duration: s.duration
    })),
    bossHits: Array.from(state.floatingDamage.values(), (hit) => ({
      id: hit.id, element: hit.element, x: hit.x, y: hit.y, age: Math.max(0, now - hit.startTime)
    })),
    sceneState: scene.serialize(now)
  };
}

function syncBossHits(hits, now) {
  if (!Array.isArray(hits)) return;
  const activeIds = new Set();
  for (const hit of hits) {
    if (!hit || typeof hit.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, hit.element)
      || ![hit.x, hit.y, hit.age].every(Number.isFinite)) continue;
    const age = Math.max(0, Math.min(900, hit.age));
    activeIds.add(hit.id);
    if (!state.floatingDamage.has(hit.id)) {
      state.floatingDamage.set(hit.id, {
        id: hit.id, element: hit.element, x: hit.x, y: hit.y, startTime: now - age, duration: 900
      });
    }
  }
  for (const id of state.floatingDamage.keys()) {
    if (!activeIds.has(id)) state.floatingDamage.delete(id);
  }
}
export function applyWorldState(message) {
  if (!message || message.type !== 'world' || !Array.isArray(message.players)) return;
  const sceneChanged = typeof message.sceneId === 'string'
    && message.sceneId !== state.activeSceneId && applyScene(message.sceneId);
  if (sceneChanged) {
    renderSceneExplorer();
    state.chargeStartedAt = null;
    state.isAimingArc = false;
    state.isBeaming = false;
    setElementSelectionLocked(false);
  }
  const now = performance.now();
  for (const remote of message.players) {
    if (!remote || typeof remote.id !== 'string') continue;
    if (![remote.x, remote.y, remote.angle, remote.hp].every(Number.isFinite)) continue;
    const petrifiedFor = Number.isFinite(remote.petrifiedFor) ? Math.max(0, remote.petrifiedFor) : 0;
    const hitFor = Number.isFinite(remote.hitFor) ? Math.max(0, remote.hitFor) : 0;
    const comboElements = Array.isArray(remote.comboElements)
      ? ELEMENT_ORDER.filter((el) => remote.comboElements.includes(el)) : [];

    if (remote.id === state.myId) {
      const local = state.players.get(state.myId);
      if (local) {
        if (!state.hasAuthoritativePlayerState || sceneChanged) {
          local.x = remote.x;
          local.y = remote.y;
          local.angle = remote.angle;
          state.hasAuthoritativePlayerState = true;
        }
        local.petrifiedUntil = now + petrifiedFor;
        local.hitUntil = now + hitFor;
        local.comboElements = comboElements;
        if (petrifiedFor > 50) {
          state.chargeStartedAt = null;
          state.isAimingArc = false;
          state.isBeaming = false;
          local.isCharging = false;
          local.chargeRatio = 0;
          local.isAimingArc = false;
          local.isBeaming = false;
          setElementSelectionLocked(false);
        }
      }
      continue;
    }

    state.players.set(remote.id, {
      id: remote.id,
      name: typeof remote.name === 'string' ? remote.name.trim().slice(0, 16) : '',
      color: PLAYER_COLORS.includes(remote.color) ? remote.color : DEFAULT_PLAYER_COLOR,
      x: remote.x, y: remote.y, angle: remote.angle, hp: remote.hp,
      petrifiedUntil: now + petrifiedFor, hitUntil: now + hitFor,
      chargeElement: Object.hasOwn(ELEMENT_COLORS, remote.chargeElement) ? remote.chargeElement : 'fire',
      isCharging: remote.isCharging === true,
      chargeRatio: Number.isFinite(remote.chargeRatio) ? Math.max(0, Math.min(1, remote.chargeRatio)) : 0,
      isAimingArc: remote.isAimingArc === true,
      arcTargetX: Number.isFinite(remote.arcTargetX) ? remote.arcTargetX : remote.x,
      arcTargetY: Number.isFinite(remote.arcTargetY) ? remote.arcTargetY : remote.y,
      arcCurve: Number.isFinite(remote.arcCurve) ? normalizeArcCurve(remote.arcCurve) : ARC_CURVE_DEFAULT,
      comboElements,
      isBeaming: remote.isBeaming === true,
      beamElement: Object.hasOwn(ELEMENT_COLORS, remote.beamElement) ? remote.beamElement : 'fire'
    });
  }

  for (const id of state.players.keys()) {
    if (id !== state.myId && !message.players.some((p) => p && p.id === id)) state.players.delete(id);
  }

  getActiveScene().sync(message.sceneState, now);
  syncBossHits(message.bossHits, now);

  if (Array.isArray(message.projectiles)) {
    state.projectiles.clear();
    for (const proj of message.projectiles) {
      if (!proj || typeof proj.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, proj.element)
        || proj.radius !== PROJECTILE_RADIUS) continue;
      state.projectiles.set(proj.id, proj);
    }
  }

  if (Array.isArray(message.aoes)) {
    const activeIds = new Set();
    for (const aoe of message.aoes) {
      if (!aoe || typeof aoe.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, aoe.element)) continue;
      activeIds.add(aoe.id);
      if (!state.aoes.has(aoe.id)) {
        state.aoes.set(aoe.id, {
          ...aoe, startTime: now - Math.max(0, Math.min(AOE_DURATION_MS, aoe.age || 0)),
          duration: aoe.duration || AOE_DURATION_MS
        });
      }
    }
    for (const [id, existing] of state.aoes) {
      if (!activeIds.has(id) && existing.ownerId !== state.myId) state.aoes.delete(id);
    }
  }

  if (Array.isArray(message.arcProjectiles)) {
    const activeIds = new Set();
    const hasSplitChildren = message.arcProjectiles.some((a) => a && a.canSplit === false);
    for (const arc of message.arcProjectiles) {
      if (!arc || typeof arc.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, arc.element)) continue;
      activeIds.add(arc.id);
      if (!state.arcProjectiles.has(arc.id)) {
        state.arcProjectiles.set(arc.id, { ...arc, trail: [{ x: arc.x, y: arc.y }] });
      }
    }
    for (const [id, existing] of state.arcProjectiles) {
      if (!activeIds.has(id) && (existing.ownerId !== state.myId || hasSplitChildren)) {
        state.arcProjectiles.delete(id);
      }
    }
  }

  if (Array.isArray(message.bouncingOrbs)) {
    state.bouncingOrbs.clear();
    for (const orb of message.bouncingOrbs) {
      if (orb && typeof orb.id === 'string' && Object.hasOwn(ELEMENT_COLORS, orb.element)) {
        state.bouncingOrbs.set(orb.id, { ...orb, lastHitEntity: null, lastHitCooldown: 0 });
      }
    }
  }

  if (Array.isArray(message.returningProjectiles)) {
    state.returningProjectiles.clear();
    for (const ret of message.returningProjectiles) {
      if (ret && typeof ret.id === 'string' && Object.hasOwn(ELEMENT_COLORS, ret.element)) {
        state.returningProjectiles.set(ret.id, { ...ret, hitKeysOut: new Set(), hitKeysBack: new Set() });
      }
    }
  }

  if (Array.isArray(message.cones)) {
    const activeIds = new Set();
    for (const c of message.cones) {
      if (!c || typeof c.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, c.element)) continue;
      activeIds.add(c.id);
      if (!state.cones.has(c.id)) {
        state.cones.set(c.id, { ...c, startTime: now - Math.max(0, c.age || 0), duration: c.duration || CONE_DURATION_MS });
      }
    }
    for (const [id, existing] of state.cones) {
      if (!activeIds.has(id) && existing.ownerId !== state.myId) state.cones.delete(id);
    }
  }

  if (Array.isArray(message.waves)) {
    state.waves.clear();
    for (const w of message.waves) {
      if (w && typeof w.id === 'string' && Object.hasOwn(ELEMENT_COLORS, w.element)) {
        state.waves.set(w.id, { ...w, hitKeys: new Set() });
      }
    }
  }

  if (Array.isArray(message.shields)) {
    const activeOwners = new Set();
    for (const s of message.shields) {
      if (!s || typeof s.ownerId !== 'string' || !Object.hasOwn(ELEMENT_COLORS, s.element)) continue;
      activeOwners.add(s.ownerId);
      if (!state.shields.has(s.ownerId)) {
        state.shields.set(s.ownerId, {
          ownerId: s.ownerId, element: s.element,
          startTime: now - Math.max(0, s.age || 0), duration: s.duration || SHIELD_DURATION_MS
        });
      }
    }
    for (const [ownerId] of state.shields) {
      if (!activeOwners.has(ownerId) && ownerId !== state.myId) state.shields.delete(ownerId);
    }
  }
}
