import * as THREE from 'three';
import { WEAPON_PLATFORMS } from '../data/weapons';
import {
  AiDifficulty,
  MapId,
  MatchMode,
  SquadOrder,
} from '../types/ballistics';
import {
  BallisticsWorldSimulation,
  BotActor,
  StaticCollider,
} from './ballisticsPhysics';
import { getTerrainHeight } from './terrain';

export interface AiStepContext {
  dt: number;
  elapsedTime: number;
  mapId: MapId;
  matchMode: MatchMode;
  difficulty: AiDifficulty;
  squadOrder: SquadOrder;
  playerFootPos: THREE.Vector3;
  eyeWorldPos: THREE.Vector3;
  playerAlive: boolean;
  colliders: StaticCollider[];
  coverNodes: THREE.Vector3[];
  dominationZones: Array<{
    id: 'A' | 'B' | 'C';
    position: THREE.Vector3;
    owner?: 'blue' | 'red' | 'neutral';
  }>;
  bombSites: Array<{
    id: 'A' | 'B';
    position: THREE.Vector3;
  }>;
  bombPlantedSiteId: 'A' | 'B' | null;
  bots: BotActor[];
  simulation: BallisticsWorldSimulation;
  onBotRevived?: (revived: BotActor, saviorCallsign: string) => void;
  onBotDeathPermanent?: (bot: BotActor) => void;
}

const DIFFICULTY_TUNING: Record<
  AiDifficulty,
  {
    spreadRad: number;
    cooldownMult: number;
    coverThreshold: number;
    grenadeChance: number;
    speedMult: number;
  }
> = {
  recruit: {
    spreadRad: 0.085,
    cooldownMult: 1.45,
    coverThreshold: 0.28,
    grenadeChance: 0,
    speedMult: 0.85,
  },
  tactical: {
    spreadRad: 0.044,
    cooldownMult: 1.0,
    coverThreshold: 0.45,
    grenadeChance: 0.12,
    speedMult: 1.0,
  },
  veteran: {
    spreadRad: 0.022,
    cooldownMult: 0.72,
    coverThreshold: 0.58,
    grenadeChance: 0.25,
    speedMult: 1.14,
  },
};

// Zero-GC pre-allocated scratch math objects
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _ray = new THREE.Ray();
const _hitPt = new THREE.Vector3();
const _botEye = new THREE.Vector3();
const _targetEye = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _fireDir = new THREE.Vector3();
const _toCover = new THREE.Vector3();

const _samplePt = new THREE.Vector3();

function hasLineOfSight(
  fromEye: THREE.Vector3,
  toEye: THREE.Vector3,
  colliders: StaticCollider[],
  simulation: BallisticsWorldSimulation,
  mapId: MapId,
): boolean {
  if (simulation.isPointObscuredBySmoke(fromEye, toEye)) {
    return false;
  }
  _rayDir.copy(toEye).sub(fromEye);
  const dist = _rayDir.length();
  if (dist < 0.15) return true;

  // Terrain crest occlusion sampling
  const samples = 7;
  for (let s = 1; s < samples; s++) {
    const t = s / samples;
    _samplePt.lerpVectors(fromEye, toEye, t);
    if (_samplePt.y < getTerrainHeight(mapId, _samplePt.x, _samplePt.z) + 0.15) {
      return false;
    }
  }

  _rayDir.divideScalar(dist);
  _ray.set(fromEye, _rayDir);

  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (col.destroyed || col.surface === 'glass') continue;
    if (_ray.intersectBox(col.box, _hitPt)) {
      const hitDist = _hitPt.distanceTo(fromEye);
      if (hitDist < dist - 0.35) {
        return false;
      }
    }
  }
  return true;
}

function pickBestCoverNode(
  botPos: THREE.Vector3,
  threatPos: THREE.Vector3,
  coverNodes: THREE.Vector3[],
  colliders: StaticCollider[],
  simulation: BallisticsWorldSimulation,
  mapId: MapId,
): THREE.Vector3 | null {
  if (coverNodes.length === 0) return null;
  let best: THREE.Vector3 | null = null;
  let bestScore = -Infinity;

  for (let i = 0; i < coverNodes.length; i++) {
    const node = coverNodes[i];
    const distFromBot = node.distanceTo(botPos);
    if (distFromBot > 38 || distFromBot < 1.2) continue;

    // Prefer cover that breaks LOS from threat
    _botEye.set(node.x, node.y + 1.15, node.z);
    _targetEye.set(threatPos.x, threatPos.y + 1.45, threatPos.z);
    const exposed = hasLineOfSight(_botEye, _targetEye, colliders, simulation, mapId);

    const distFromThreat = node.distanceTo(threatPos);
    let score = (exposed ? -18 : 24) - distFromBot * 0.65;
    if (distFromThreat > 8 && distFromThreat < 54) score += 6;

    if (score > bestScore) {
      bestScore = score;
      best = node;
    }
  }
  return best;
}

function animateSoldierLimbs(
  bot: BotActor,
  moving: boolean,
  elapsedTime: number,
  dt: number,
  mapId: MapId,
) {
  if (bot.isDrone) {
    const terrainY = getTerrainHeight(mapId, bot.group.position.x, bot.group.position.z);
    bot.group.position.y =
      Math.max(bot.patrolCenter.y, terrainY + 4.4) +
      Math.sin(elapsedTime * 2.6 + bot.patrolPhase) * 0.35;
    bot.group.rotation.z = Math.sin(elapsedTime * 1.9 + bot.patrolPhase) * 0.1;
    return;
  }

  const targetBodyY =
    bot.aiState === 'downed' ? 0.52 : bot.crouching ? 0.78 : 1.12;
  const targetHeadY =
    bot.aiState === 'downed' ? 0.92 : bot.crouching ? 1.18 : 1.59;
  bot.bodyMesh.position.y = THREE.MathUtils.lerp(
    bot.bodyMesh.position.y,
    targetBodyY,
    Math.min(1, dt * 10),
  );
  bot.headMesh.position.y = THREE.MathUtils.lerp(
    bot.headMesh.position.y,
    targetHeadY,
    Math.min(1, dt * 10),
  );

  if (bot.leftLeg && bot.rightLeg) {
    const stride =
      bot.aiState === 'downed'
        ? 0.55
        : moving
          ? Math.sin(elapsedTime * 8.5 + bot.patrolPhase) * 0.48
          : bot.crouching
            ? 0.35
            : 0;
    bot.leftLeg.rotation.x = stride;
    bot.rightLeg.rotation.x =
      bot.aiState === 'downed' ? 0.55 : bot.crouching ? 0.35 : -stride;
  }
  if (bot.leftArm && bot.rightArm) {
    const recoilLift = bot.fireCooldown > 0.2 ? 0.08 : 0;
    bot.leftArm.rotation.x =
      bot.aiState === 'downed' ? 0.45 : -0.15 - recoilLift;
    bot.rightArm.rotation.x =
      bot.aiState === 'downed' ? 0.45 : -0.15 - recoilLift;
  }
}

export function stepTacticalAi(ctx: AiStepContext) {
  const {
    dt,
    elapsedTime,
    mapId,
    matchMode,
    difficulty,
    squadOrder,
    playerFootPos,
    eyeWorldPos,
    playerAlive,
    colliders,
    coverNodes,
    dominationZones,
    bombSites,
    bombPlantedSiteId,
    bots,
    simulation,
  } = ctx;

  const tuning = DIFFICULTY_TUNING[difficulty];
  const isRange = mapId === 'range';

  // Identify any downed blue teammates needing rescue
  let downedAlly: BotActor | null = null;
  for (let i = 0; i < bots.length; i++) {
    const b = bots[i];
    if (b.alive && b.team === 'blue' && b.aiState === 'downed') {
      downedAlly = b;
      break;
    }
  }

  for (let i = 0; i < bots.length; i++) {
    const bot = bots[i];

    // Respawn handling for defeated units (except survival waves, which are wave-controlled)
    if (!bot.alive) {
      if (matchMode !== 'survival' && matchMode !== 'snd') {
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          bot.alive = true;
          bot.hp = bot.maxHp;
          bot.ammoInMag = bot.maxMag;
          bot.aiState = 'patrol';
          bot.crouching = false;
          bot.underFireTimer = 0;
          bot.flashTimer = 0;
          bot.reloadTimer = 0;
          bot.coverTarget = null;
          bot.lastKnownTargetPos = null;
          bot.group.position.copy(bot.patrolCenter);
          bot.group.visible = true;
        }
      }
      continue;
    }

    // Decay timers
    if (bot.fireCooldown > 0) bot.fireCooldown -= dt;
    if (bot.underFireTimer > 0) bot.underFireTimer -= dt;
    if (bot.stateTimer > 0) bot.stateTimer -= dt;
    if (bot.hitFlashTimer > 0) {
      bot.hitFlashTimer -= dt;
      if (bot.hitFlashTimer <= 0) {
        (bot.bodyMesh.material as THREE.MeshStandardMaterial).emissive.setHex(
          0x000000,
        );
      }
    }

    // Downed bleed-out state (blue allies)
    if (bot.aiState === 'downed') {
      bot.crouching = true;
      bot.downedTimer -= dt;
      animateSoldierLimbs(bot, false, elapsedTime, dt, mapId);
      if (bot.downedTimer <= 0) {
        bot.alive = false;
        bot.group.visible = false;
        bot.respawnTimer = 6.0;
        ctx.onBotDeathPermanent?.(bot);
      }
      continue;
    }

    // Flashbang blinded state
    if (bot.flashTimer > 0) {
      bot.flashTimer -= dt;
      bot.crouching = true;
      bot.group.rotation.y += dt * 3.8;
      animateSoldierLimbs(bot, false, elapsedTime, dt, mapId);
      continue;
    }

    // Reloading state
    if (bot.aiState === 'reloading') {
      bot.crouching = true;
      bot.reloadTimer -= dt;
      animateSoldierLimbs(bot, false, elapsedTime, dt, mapId);
      if (bot.reloadTimer <= 0) {
        bot.ammoInMag = bot.maxMag;
        bot.aiState = 'engage';
        bot.crouching = false;
      }
      continue;
    }

    // Trigger reload when mag empty
    if (bot.ammoInMag <= 0 && !bot.isDrone) {
      bot.aiState = 'reloading';
      bot.reloadTimer = bot.archetype === 'heavy' ? 2.6 : 1.75;
      bot.crouching = true;
      continue;
    }

    // Check if blue ally should revive downed teammate
    if (
      bot.team === 'blue' &&
      !bot.isDrone &&
      downedAlly &&
      downedAlly.id !== bot.id &&
      (squadOrder === 'regroup' || bot.archetype === 'ally_support')
    ) {
      const distDowned = bot.group.position.distanceTo(downedAlly.group.position);
      if (distDowned < 2.2) {
        bot.crouching = true;
        downedAlly.hp = Math.round(downedAlly.maxHp * 0.7);
        downedAlly.aiState = 'engage';
        downedAlly.crouching = false;
        downedAlly.downedTimer = 0;
        ctx.onBotRevived?.(downedAlly, bot.callsign);
        downedAlly = null;
        continue;
      }
      _moveDir
        .copy(downedAlly.group.position)
        .sub(bot.group.position)
        .setY(0)
        .normalize();
      bot.group.position.addScaledVector(_moveDir, 4.3 * dt);
      bot.group.position.y = getTerrainHeight(mapId, bot.group.position.x, bot.group.position.z);
      bot.group.lookAt(
        downedAlly.group.position.x,
        bot.group.position.y,
        downedAlly.group.position.z,
      );
      animateSoldierLimbs(bot, true, elapsedTime, dt, mapId);
      continue;
    }

    // 1. Target Acquisition with Real Line-of-Sight + Terrain Crest + Smoke Occlusion
    const eyeHeight = bot.isDrone ? 0 : bot.crouching ? 1.15 : 1.56;
    _botEye.set(bot.group.position.x, bot.group.position.y + eyeHeight, bot.group.position.z);

    let targetPos: THREE.Vector3 | null = null;
    let targetIsPlayer = false;
    let targetDist = Infinity;
    let hasClearLos = false;

    if (bot.team === 'red') {
      // Evaluate player as candidate
      if (playerAlive && !isRange) {
        const dPlayer = bot.group.position.distanceTo(playerFootPos);
        const canSeePlayer =
          dPlayer < 165 &&
          hasLineOfSight(_botEye, eyeWorldPos, colliders, simulation, mapId);
        if (canSeePlayer) {
          targetPos = playerFootPos;
          targetIsPlayer = true;
          targetDist = dPlayer;
          hasClearLos = true;
        }
      }

      // Evaluate alive blue bots
      for (let j = 0; j < bots.length; j++) {
        const ally = bots[j];
        if (!ally.alive || ally.team !== 'blue' || ally.aiState === 'downed')
          continue;
        const d = bot.group.position.distanceTo(ally.group.position);
        if (d < targetDist && d < 150) {
          _targetEye.set(
            ally.group.position.x,
            ally.group.position.y + 1.4,
            ally.group.position.z,
          );
          if (hasLineOfSight(_botEye, _targetEye, colliders, simulation, mapId)) {
            targetPos = ally.group.position;
            targetIsPlayer = false;
            targetDist = d;
            hasClearLos = true;
          }
        }
      }
    } else {
      // Blue ally picks closest visible Red enemy
      for (let j = 0; j < bots.length; j++) {
        const enemy = bots[j];
        if (!enemy.alive || enemy.team !== 'red') continue;
        const d = bot.group.position.distanceTo(enemy.group.position);
        if (d < targetDist && d < 155) {
          _targetEye.set(
            enemy.group.position.x,
            enemy.group.position.y + (enemy.isDrone ? 0 : 1.4),
            enemy.group.position.z,
          );
          if (hasLineOfSight(_botEye, _targetEye, colliders, simulation, mapId)) {
            targetPos = enemy.group.position;
            targetDist = d;
            hasClearLos = true;
          }
        }
      }
    }

    if (targetPos && hasClearLos) {
      if (!bot.lastKnownTargetPos) {
        bot.lastKnownTargetPos = targetPos.clone();
      } else {
        bot.lastKnownTargetPos.copy(targetPos);
      }
    }

    // 2. Smart Tactical State Decision
    const lowHp = bot.hp < bot.maxHp * tuning.coverThreshold;
    if (!isRange && !bot.isDrone) {
      if (
        (lowHp || bot.underFireTimer > 1.8) &&
        bot.aiState !== 'seeking_cover' &&
        bot.aiState !== 'in_cover'
      ) {
        const threat =
          targetPos ??
          bot.lastKnownTargetPos ??
          _rayOrigin.copy(bot.group.position).add(bot.lastThreatDir);
        const node = pickBestCoverNode(
          bot.group.position,
          threat,
          coverNodes,
          colliders,
          simulation,
          mapId,
        );
        if (node) {
          bot.coverTarget = node;
          bot.aiState = 'seeking_cover';
          bot.stateTimer = 4.2;
        } else {
          bot.crouching = true;
          bot.aiState = 'in_cover';
          bot.stateTimer = 2.0;
        }
      } else if (bot.aiState === 'seeking_cover' && bot.coverTarget) {
        if (
          bot.group.position.distanceTo(bot.coverTarget) < 1.35 ||
          bot.stateTimer <= 0
        ) {
          bot.aiState = 'in_cover';
          bot.crouching = true;
          bot.stateTimer = 2.4;
        }
      } else if (bot.aiState === 'in_cover') {
        bot.crouching = bot.stateTimer > 0.9;
        if (bot.stateTimer <= 0) {
          bot.aiState = hasClearLos ? 'engage' : 'patrol';
          bot.crouching = false;
        }
      } else if (hasClearLos) {
        if (bot.archetype === 'breacher' && targetDist > 12) {
          bot.aiState = 'flank';
        } else {
          bot.aiState = 'engage';
        }
      } else if (
        bot.archetype === 'heavy' &&
        bot.lastKnownTargetPos &&
        bot.underFireTimer > 0.2
      ) {
        bot.aiState = 'suppressing';
      } else if (
        (matchMode === 'domination' ||
          matchMode === 'snd' ||
          matchMode === 'survival' ||
          bot.team === 'blue') &&
        !isRange
      ) {
        bot.aiState = 'objective';
      } else {
        bot.aiState = 'patrol';
      }
    }

    // 3. Movement Execution
    let moved = false;
    const baseSpeed =
      bot.isDrone
        ? 5.2
        : bot.archetype === 'breacher'
          ? 4.6
          : bot.archetype === 'heavy'
            ? 2.8
            : bot.archetype === 'sniper'
              ? 3.1
              : 3.7;
    const moveSpeed = baseSpeed * tuning.speedMult * (bot.crouching ? 0.55 : 1.0);

    if (bot.isDrone) {
      const orbitTarget =
        targetPos ??
        (matchMode === 'survival' ? playerFootPos : bot.patrolCenter);
      const angle = elapsedTime * 0.9 + bot.patrolPhase;
      const desiredX = orbitTarget.x + Math.cos(angle) * 9.5;
      const desiredZ = orbitTarget.z + Math.sin(angle) * 9.5;
      _moveDir
        .set(desiredX - bot.group.position.x, 0, desiredZ - bot.group.position.z);
      if (_moveDir.lengthSq() > 0.25) {
        _moveDir.normalize();
        bot.group.position.addScaledVector(_moveDir, moveSpeed * dt);
        moved = true;
      }
      if (targetPos) {
        bot.group.lookAt(targetPos.x, bot.group.position.y, targetPos.z);
      }
    } else if (isRange) {
      // Proving ground targets: slight tactical pacing or stationary sniper targets
      if (bot.team === 'red' && bot.archetype !== 'sniper') {
        const px =
          bot.patrolCenter.x +
          Math.sin(elapsedTime * 0.65 + bot.patrolPhase) * 2.2;
        moved = Math.abs(px - bot.group.position.x) > 0.02;
        bot.group.position.x = px;
      }
    } else if (bot.aiState === 'seeking_cover' && bot.coverTarget) {
      _toCover.copy(bot.coverTarget).sub(bot.group.position).setY(0);
      if (_toCover.lengthSq() > 0.3) {
        _toCover.normalize();
        bot.group.position.addScaledVector(_toCover, moveSpeed * 1.15 * dt);
        moved = true;
      }
      const look = targetPos ?? bot.coverTarget;
      bot.group.lookAt(look.x, bot.group.position.y, look.z);
    } else if (bot.aiState === 'flank' && targetPos) {
      // Breacher rushes diagonally around cover!
      _moveDir.copy(targetPos).sub(bot.group.position).setY(0).normalize();
      _rightVec.set(-_moveDir.z, 0, _moveDir.x).multiplyScalar(bot.flankSide);
      _moveDir.multiplyScalar(0.72).addScaledVector(_rightVec, 0.68).normalize();
      bot.group.position.addScaledVector(_moveDir, moveSpeed * dt);
      bot.group.lookAt(targetPos.x, bot.group.position.y, targetPos.z);
      moved = true;
    } else if (bot.aiState === 'engage' && targetPos) {
      bot.group.lookAt(targetPos.x, bot.group.position.y, targetPos.z);
      if (bot.archetype === 'sniper' && targetDist < 22) {
        // Sniper backs away when rushed!
        _moveDir.copy(bot.group.position).sub(targetPos).setY(0).normalize();
        bot.group.position.addScaledVector(_moveDir, moveSpeed * dt);
        moved = true;
      } else if (targetDist > 16) {
        // Tactical lateral strafe while advancing
        _moveDir.copy(targetPos).sub(bot.group.position).setY(0).normalize();
        _rightVec
          .set(-_moveDir.z, 0, _moveDir.x)
          .multiplyScalar(Math.sin(elapsedTime * 1.4 + bot.patrolPhase));
        _moveDir.multiplyScalar(0.35).addScaledVector(_rightVec, 0.65).normalize();
        bot.group.position.addScaledVector(_moveDir, moveSpeed * 0.72 * dt);
        moved = true;
      }
    } else if (bot.aiState === 'objective') {
      let navGoal: THREE.Vector3 | null = null;
      if (bot.team === 'blue') {
        if (squadOrder === 'follow' || squadOrder === 'regroup') {
          const offsetAngle = (i % 4) * (Math.PI / 2) + 0.6;
          _toCover.set(
            playerFootPos.x + Math.cos(offsetAngle) * 5.2,
            bot.group.position.y,
            playerFootPos.z + Math.sin(offsetAngle) * 5.2,
          );
          navGoal = _toCover;
        } else if (squadOrder === 'hold_zone' && dominationZones.length > 0) {
          navGoal = dominationZones[i % dominationZones.length].position;
        } else if (squadOrder === 'assault') {
          const aliveEnemy = bots.find((e) => e.alive && e.team === 'red');
          navGoal = aliveEnemy ? aliveEnemy.group.position : null;
        }
      } else {
        // Red objective navigation
        if (matchMode === 'survival') {
          navGoal = playerFootPos;
        } else if (matchMode === 'snd' && bombSites.length > 0) {
          const site =
            bombPlantedSiteId
              ? bombSites.find((s) => s.id === bombPlantedSiteId)
              : bombSites[i % bombSites.length];
          navGoal = site ? site.position : null;
        } else if (matchMode === 'domination' && dominationZones.length > 0) {
          const targetZone =
            dominationZones.find((z) => z.owner !== 'red') ??
            dominationZones[i % dominationZones.length];
          navGoal = targetZone.position;
        }
      }

      if (navGoal) {
        const dGoal = bot.group.position.distanceTo(navGoal);
        if (dGoal > 4.2) {
          _moveDir.copy(navGoal).sub(bot.group.position).setY(0).normalize();
          bot.group.position.addScaledVector(_moveDir, moveSpeed * dt);
          bot.group.lookAt(navGoal.x, bot.group.position.y, navGoal.z);
          moved = true;
        } else if (targetPos) {
          bot.group.lookAt(targetPos.x, bot.group.position.y, targetPos.z);
        }
      }
    } else {
      // Patrol back & forth around patrolCenter
      const targetX =
        bot.patrolCenter.x +
        Math.sin(elapsedTime * 0.72 + bot.patrolPhase) * bot.patrolOffset;
      const dx = targetX - bot.group.position.x;
      if (Math.abs(dx) > 0.15) {
        bot.group.position.x += Math.sign(dx) * moveSpeed * 0.65 * dt;
        moved = true;
      }
      bot.group.lookAt(
        bot.group.position.x + Math.sign(dx || 1) * 4,
        bot.group.position.y,
        bot.group.position.z + (bot.team === 'red' ? 6 : -6),
      );
    }

    // Ground bots smoothly to procedural terrain height (preserving watchtower snipers)
    if (!bot.isDrone) {
      bot.group.position.x = THREE.MathUtils.clamp(bot.group.position.x, -145, 145);
      bot.group.position.z = THREE.MathUtils.clamp(bot.group.position.z, -350, 26);
      const tY = getTerrainHeight(mapId, bot.group.position.x, bot.group.position.z);
      const onWatchtower =
        bot.patrolCenter.y > tY + 3.2 &&
        bot.archetype === 'sniper' &&
        Math.hypot(bot.group.position.x - bot.patrolCenter.x, bot.group.position.z - bot.patrolCenter.z) < 4.5;
      if (!onWatchtower) {
        bot.group.position.y = tY;
      }
    }

    animateSoldierLimbs(bot, moved, elapsedTime, dt, mapId);

    // 4. Firing & Smart Grenade Usage
    if (isRange && bot.team === 'red') {
      // Practice targets on proving ground don't kill the player while tuning scopes
      continue;
    }

    const shootTarget =
      hasClearLos && targetPos
        ? targetPos
        : bot.aiState === 'suppressing' && bot.lastKnownTargetPos
          ? bot.lastKnownTargetPos
          : null;

    if (shootTarget && bot.fireCooldown <= 0 && bot.ammoInMag > 0) {
      // Smart Tactical Grenade throw by Red Breach/Assault units on higher difficulty
      if (
        bot.team === 'red' &&
        !bot.isDrone &&
        targetDist > 12 &&
        targetDist < 34 &&
        tuning.grenadeChance > 0 &&
        Math.random() < tuning.grenadeChance * 0.16 &&
        bot.stateTimer <= 0
      ) {
        _fireDir
          .copy(shootTarget)
          .sub(_botEye)
          .normalize();
        const gKind = bot.archetype === 'breacher' ? 'flash' : 'frag';
        simulation.throwGrenade(gKind, 'red', _botEye, _fireDir, 19);
        bot.stateTimer = 8.0;
        bot.fireCooldown = 1.1;
        continue;
      }

      const aimY =
        bot.team === 'red' && targetIsPlayer
          ? shootTarget.y + 0.9
          : shootTarget.y + 1.25;
      _targetEye.set(shootTarget.x, aimY, shootTarget.z);
      _fireDir.copy(_targetEye).sub(_botEye).normalize();

      // Add difficulty-scaled ballistic jitter + slight lead
      const distComp = Math.min(1.5, targetDist / 60);
      const jitter = tuning.spreadRad * (bot.crouching ? 0.72 : 1.0) * (0.85 + distComp * 0.3);
      _fireDir.x += (Math.random() - 0.5) * jitter;
      _fireDir.y += (Math.random() - 0.5) * jitter * 0.7 + targetDist * 0.00075;
      _fireDir.z += (Math.random() - 0.5) * jitter;
      _fireDir.normalize();

      const wDef =
        WEAPON_PLATFORMS.find((w) => w.id === bot.weaponId) ??
        WEAPON_PLATFORMS[1];

      const muzzleStart = _botEye.clone().addScaledVector(_fireDir, 0.75);
      const burstDamage =
        bot.isDrone
          ? 16
          : bot.team === 'blue'
            ? Math.round(wDef.baseDamage * 0.95)
            : Math.round(wDef.baseDamage * (difficulty === 'veteran' ? 0.62 : 0.48));

      simulation.spawnBullet({
        owner: bot.team,
        shooterCallsign: bot.callsign,
        origin: muzzleStart,
        direction: _fireDir,
        speedMs: Math.max(360, wDef.baseMuzzleVelocity * 0.85),
        damage: burstDamage,
        massGrams: wDef.bulletMassGrams,
        dragCoeff: wDef.dragCoefficient,
      });

      bot.ammoInMag = Math.max(0, bot.ammoInMag - 1);

      const baseInterval =
        bot.archetype === 'heavy'
          ? 0.16
          : bot.archetype === 'sniper'
            ? 1.85
            : bot.isDrone
              ? 0.28
              : 0.34;
      bot.fireCooldown =
        (baseInterval + Math.random() * 0.18) * tuning.cooldownMult;
    }
  }
}
