import {
  ELEMENT_COLORS, ELEMENT_ORDER, PLAYER_COLORS, DEFAULT_PLAYER_COLOR,
  AOE_DURATION_MS
} from '../config.js';
import { state } from '../state.js';
import { getActiveScene, applyScene } from '../scenes/scene-manager.js';
import { ARC_CURVE_DEFAULT, normalizeArcCurve } from '../spells/elemental-projectile.js';
import { renderSceneExplorer, setElementSelectionLocked } from '../ui.js';

export function getWorldState() {
  const now = performance.now();
  const scene = getActiveScene();
  return {
    type: 'world',
    sceneId: state.activeSceneId,
    players: Array.from(state.players.values(), (p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      x: p.x,
      y: p.y,
      angle: p.angle,
      hp: p.hp,
      maxHp: p.maxHp || 100,
      power: p.power ? {
        fire: Math.round(p.power.fire * 10) / 10,
        water: Math.round(p.power.water * 10) / 10,
        earth: Math.round(p.power.earth * 10) / 10
      } : null,
      deadFor: Math.max(0, (p.deadUntil || 0) - now),
      pushedFor: Math.max(0, (p.pushedUntil || 0) - now),
      kbVx: Math.round(p.knockbackVx || 0),
      kbVy: Math.round(p.knockbackVy || 0),
      petrifiedFor: Math.max(0, p.petrifiedUntil - now),
      hitFor: Math.max(0, p.hitUntil - now),
      isAimingArc: p.id === state.myId ? state.isAimingArc : p.isAimingArc === true,
      arcTargetX: p.id === state.myId ? state.mouse.x : p.arcTargetX,
      arcTargetY: p.id === state.myId ? state.mouse.y : p.arcTargetY,
      arcCurve: p.id === state.myId ? state.arcCurve : (p.arcCurve ?? ARC_CURVE_DEFAULT),
      isBeaming: p.isBeaming,
      beamElement: p.beamElement,
      beamStraight: Boolean(p.beamStraight),
      beamTriple: Boolean(p.beamTriple),
      buffElement: p.activeBuff && p.activeBuff.until > now ? p.activeBuff.element : null,
      buffFor: p.activeBuff && p.activeBuff.until > now ? p.activeBuff.until - now : 0,
      activeCharge: p.activeCharge ? {
        primaryElement: p.activeCharge.primaryElement,
        radius: p.activeCharge.radius,
        elapsed: p.activeCharge.elapsed,
        charges: { ...p.activeCharge.charges }
      } : null
    })),
    aoes: Array.from(state.aoes.values(), (aoe) => ({
      id: aoe.id, ownerId: aoe.ownerId, element: aoe.element, x: aoe.x, y: aoe.y,
      radius: aoe.radius, age: Math.max(0, now - aoe.startTime), duration: aoe.duration,
      persistent: aoe.persistent !== false
    })),
    arcProjectiles: Array.from(state.arcProjectiles.values(), (arc) => ({
      id: arc.id, ownerId: arc.ownerId, element: arc.element,
      startX: arc.startX, startY: arc.startY, targetX: arc.targetX, targetY: arc.targetY,
      curve: arc.curve, x: arc.x, y: arc.y, elapsed: arc.elapsed, duration: arc.duration
    })),
    chargeWaves: Array.from(state.chargeWaves.values(), (w) => ({
      id: w.id, ownerId: w.ownerId, element: w.element, x: w.x, y: w.y,
      age: now - w.startTime, duration: w.duration,
      startRadius: w.startRadius, maxRadius: w.maxRadius
    })),
    shields: Array.from(state.shields.values(), (s) => ({
      ownerId: s.ownerId, element: s.element, mode: s.mode || 'third', age: Math.max(0, now - s.startTime)
    })),
    walls: Array.from(state.walls.values(), (w) => ({
      id: w.id, ownerId: w.ownerId, element: w.element, x: w.x, y: w.y,
      radius: w.radius, passable: w.passable, age: Math.max(0, now - w.startTime), duration: w.duration
    })),
    bossHits: Array.from(state.floatingDamage.values(), (hit) => ({
      id: hit.id, element: hit.element, amount: hit.amount || 1, x: hit.x, y: hit.y, age: Math.max(0, now - hit.startTime)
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
        id: hit.id, element: hit.element, amount: hit.amount || 1, x: hit.x, y: hit.y, startTime: now - age, duration: 900
      });
    }
  }
  for (const id of state.floatingDamage.keys()) {
    if (!activeIds.has(id)) state.floatingDamage.delete(id);
  }
}

function hydrateActiveCharge(ownerId, raw) {
  if (!raw || typeof raw !== 'object' || !Object.hasOwn(ELEMENT_COLORS, raw.primaryElement)) return null;
  const charges = {};
  for (const el of ELEMENT_ORDER) {
    if (Number.isFinite(raw.charges?.[el]) && (el === raw.primaryElement || raw.charges[el] > 0)) {
      charges[el] = Math.max(0, Math.min(100, raw.charges[el]));
    }
  }
  return {
    ownerId,
    primaryElement: raw.primaryElement,
    radius: Number.isFinite(raw.radius) ? raw.radius : 33,
    elapsed: Number.isFinite(raw.elapsed) ? raw.elapsed : 0,
    speedMult: 1,
    charges
  };
}
export function applyWorldState(message) {
  if (!message || message.type !== 'world' || !Array.isArray(message.players)) return;
  const sceneChanged = typeof message.sceneId === 'string'
    && message.sceneId !== state.activeSceneId && applyScene(message.sceneId);
  if (sceneChanged) {
    renderSceneExplorer();
    state.isAimingArc = false;
    state.isAimingWall = false;
    state.isChargingCircle = false;
    state.isShielding = false;
    state.isBeaming = false;
    setElementSelectionLocked(false);
  }
  const now = performance.now();
  for (const remote of message.players) {
    if (!remote || typeof remote.id !== 'string') continue;
    if (![remote.x, remote.y, remote.angle, remote.hp].every(Number.isFinite)) continue;
    const deadFor = Number.isFinite(remote.deadFor) ? Math.max(0, remote.deadFor) : 0;
    const pushedFor = Number.isFinite(remote.pushedFor) ? Math.max(0, remote.pushedFor) : 0;
    const petrifiedFor = Number.isFinite(remote.petrifiedFor) ? Math.max(0, remote.petrifiedFor) : 0;
    const hitFor = Number.isFinite(remote.hitFor) ? Math.max(0, remote.hitFor) : 0;
    const activeBuff = Object.hasOwn(ELEMENT_COLORS, remote.buffElement) && remote.buffFor > 0
      ? { element: remote.buffElement, until: now + remote.buffFor }
      : null;
    const activeCharge = hydrateActiveCharge(remote.id, remote.activeCharge);

    if (remote.id === state.myId) {
      const local = state.players.get(state.myId);
      if (local) {
        const pullSnap = Math.hypot(remote.x - local.x, remote.y - local.y) > 130;
        if (!state.hasAuthoritativePlayerState || sceneChanged || deadFor > 0 || pullSnap) {
          local.x = remote.x;
          local.y = remote.y;
          local.angle = remote.angle;
          state.camera.x = local.x;
          state.camera.y = local.y;
          state.hasAuthoritativePlayerState = true;
        } else if (pushedFor > 0 && !(local.pushedUntil > now)) {
          local.knockbackVx = Number.isFinite(remote.kbVx) ? remote.kbVx : 0;
          local.knockbackVy = Number.isFinite(remote.kbVy) ? remote.kbVy : 0;
          local.pushedUntil = now + pushedFor;
        }
        local.hp = remote.hp;
        local.maxHp = Number.isFinite(remote.maxHp) ? remote.maxHp : 100;
        if (remote.power && typeof remote.power === 'object') {
          if (!local.power) local.power = { fire: 60, water: 60, earth: 60 };
          for (const el of ELEMENT_ORDER) {
            if (Number.isFinite(remote.power[el])) local.power[el] = remote.power[el];
          }
        }
        local.deadUntil = deadFor > 0 ? now + deadFor : 0;
        local.pushedUntil = pushedFor > 0 ? now + pushedFor : 0;
        local.petrifiedUntil = now + petrifiedFor;
        local.hitUntil = now + hitFor;
        local.activeBuff = activeBuff;
        if (activeCharge) {
          local.activeCharge = activeCharge;
        } else if (!state.isChargingCircle) {
          local.activeCharge = null;
        }
        if (petrifiedFor > 50 || deadFor > 0) {
          state.isAimingArc = false;
          state.isAimingWall = false;
          state.isChargingCircle = false;
          state.isShielding = false;
          state.isBeaming = false;
          local.isAimingArc = false;
          local.isBeaming = false;
          local.activeCharge = null;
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
      maxHp: Number.isFinite(remote.maxHp) ? remote.maxHp : 100,
      deadUntil: deadFor > 0 ? now + deadFor : 0,
      pushedUntil: pushedFor > 0 ? now + pushedFor : 0,
      knockbackVx: Number.isFinite(remote.kbVx) ? remote.kbVx : 0,
      knockbackVy: Number.isFinite(remote.kbVy) ? remote.kbVy : 0,
      petrifiedUntil: now + petrifiedFor, hitUntil: now + hitFor,
      activeBuff,
      activeCharge,
      isAimingArc: remote.isAimingArc === true,
      arcTargetX: Number.isFinite(remote.arcTargetX) ? remote.arcTargetX : remote.x,
      arcTargetY: Number.isFinite(remote.arcTargetY) ? remote.arcTargetY : remote.y,
      arcCurve: remote.arcCurve !== undefined ? normalizeArcCurve(remote.arcCurve) : ARC_CURVE_DEFAULT,
      isBeaming: remote.isBeaming === true,
      beamElement: Object.hasOwn(ELEMENT_COLORS, remote.beamElement) ? remote.beamElement : 'fire',
      beamStraight: remote.beamStraight === true,
      beamTriple: remote.beamTriple === true
    });
  }
  for (const id of state.players.keys()) {
    if (id !== state.myId && !message.players.some((p) => p && p.id === id)) state.players.delete(id);
  }

  getActiveScene().sync(message.sceneState, now);
  syncBossHits(message.bossHits, now);

  if (Array.isArray(message.aoes)) {
    const activeIds = new Set();
    for (const aoe of message.aoes) {
      if (!aoe || typeof aoe.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, aoe.element)) continue;
      activeIds.add(aoe.id);
      if (!state.aoes.has(aoe.id)) {
        state.aoes.set(aoe.id, {
          ...aoe,
          startTime: now - Math.max(0, Math.min(AOE_DURATION_MS, aoe.age || 0)),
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
    for (const arc of message.arcProjectiles) {
      if (!arc || typeof arc.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, arc.element)) continue;
      activeIds.add(arc.id);
      if (!state.arcProjectiles.has(arc.id)) {
        state.arcProjectiles.set(arc.id, { ...arc, trail: [{ x: arc.x, y: arc.y }] });
      }
    }
    for (const id of state.arcProjectiles.keys()) {
      if (!activeIds.has(id)) state.arcProjectiles.delete(id);
    }
  }

  if (Array.isArray(message.chargeWaves)) {
    const activeIds = new Set();
    for (const w of message.chargeWaves) {
      if (!w || typeof w.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, w.element)) continue;
      activeIds.add(w.id);
      if (!state.chargeWaves.has(w.id)) {
        state.chargeWaves.set(w.id, {
          id: w.id, ownerId: w.ownerId, element: w.element, x: w.x, y: w.y,
          startTime: now - (Number.isFinite(w.age) ? w.age : 0),
          duration: w.duration || 500,
          startRadius: w.startRadius || 26, maxRadius: w.maxRadius || 240, hitIds: new Set()
        });
      }
    }
    for (const id of state.chargeWaves.keys()) {
      if (!activeIds.has(id)) state.chargeWaves.delete(id);
    }
  }

  if (Array.isArray(message.shields)) {
    const activeOwners = new Set();
    for (const s of message.shields) {
      if (!s || typeof s.ownerId !== 'string' || !Object.hasOwn(ELEMENT_COLORS, s.element)) continue;
      activeOwners.add(s.ownerId);
      const existing = state.shields.get(s.ownerId);
      if (!existing) {
        state.shields.set(s.ownerId, {
          ownerId: s.ownerId, element: s.element, mode: s.mode || 'third',
          startTime: now - Math.max(0, s.age || 0)
        });
      } else {
        existing.element = s.element;
        existing.mode = s.mode || 'third';
      }
    }
    for (const [ownerId] of state.shields) {
      if (!activeOwners.has(ownerId)) {
        state.shields.delete(ownerId);
        if (ownerId === state.myId) state.isShielding = false;
      }
    }
  }

  if (Array.isArray(message.walls)) {
    const activeIds = new Set();
    for (const w of message.walls) {
      if (!w || typeof w.id !== 'string' || !Object.hasOwn(ELEMENT_COLORS, w.element)) continue;
      activeIds.add(w.id);
      if (!state.walls.has(w.id)) {
        state.walls.set(w.id, {
          ...w,
          startTime: now - Math.max(0, w.age || 0),
          duration: w.duration || 6000
        });
      }
    }
    for (const [id] of state.walls) {
      if (!activeIds.has(id)) state.walls.delete(id);
    }
  }
}
