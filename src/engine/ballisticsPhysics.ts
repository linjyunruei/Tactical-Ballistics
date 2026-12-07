import * as THREE from 'three';
import {
  AiTacticalState,
  AmmoType,
  BotArchetype,
  MapId,
  MaterialSurface,
  ShotTelemetry,
} from '../types/ballistics';
import { getTerrainHeight } from './terrain';

export interface StaticCollider {
  box: THREE.Box3;
  surface: MaterialSurface;
  mesh: THREE.Object3D;
  distanceLabel?: number;
  isRangeTarget?: boolean;
  destructible?: boolean;
  hp?: number;
  maxHp?: number;
  destroyed?: boolean;
}

export interface DynamicProp {
  id: string;
  mesh: THREE.Group;
  surface: 'crate' | 'barrel';
  halfExtents: THREE.Vector3;
  velocity: THREE.Vector3;
  angularVel: THREE.Vector3;
  mass: number;
  floorY: number;
  hp: number;
  detonated?: boolean;
}

export interface BotActor {
  id: string;
  team: 'red' | 'blue';
  archetype: BotArchetype;
  roleLabel: string;
  callsign: string;
  weaponId: string;
  group: THREE.Group;
  headMesh: THREE.Mesh;
  bodyMesh: THREE.Mesh;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  leftArm?: THREE.Object3D;
  rightArm?: THREE.Object3D;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  patrolCenter: THREE.Vector3;
  patrolOffset: number;
  patrolPhase: number;
  fireCooldown: number;
  hitFlashTimer: number;
  // Smart Tactical AI state
  aiState: AiTacticalState;
  ammoInMag: number;
  maxMag: number;
  reloadTimer: number;
  underFireTimer: number;
  flashTimer: number;
  downedTimer: number;
  stateTimer: number;
  crouching: boolean;
  flankSide: 1 | -1;
  coverTarget: THREE.Vector3 | null;
  lastKnownTargetPos: THREE.Vector3 | null;
  lastThreatDir: THREE.Vector3;
  isDrone?: boolean;
}

export interface AmmoCrate {
  id: string;
  group: THREE.Group;
  position: THREE.Vector3;
  cooldown: number;
}

export interface SmokeCloud {
  position: THREE.Vector3;
  radius: number;
  age: number;
  duration: number;
  group: THREE.Group;
}

export interface RemoteC4 {
  id: string;
  owner: 'player' | 'blue';
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  stuck: boolean;
  beepTimer: number;
  group: THREE.Group;
  ledMesh: THREE.Mesh;
}

export interface ProximityMine {
  id: string;
  owner: 'player' | 'blue';
  position: THREE.Vector3;
  armTimer: number;
  armed: boolean;
  group: THREE.Group;
  ledMesh: THREE.Mesh;
}

interface ActiveGrenade {
  kind: 'frag' | 'smoke' | 'flash';
  owner: 'player' | 'red' | 'blue';
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  fuseTimer: number;
  mesh: THREE.Mesh;
}

interface PendingArtilleryShell {
  target: THREE.Vector3;
  delay: number;
  owner: 'player' | 'blue';
}

interface PooledExplosionVisual {
  active: boolean;
  age: number;
  duration: number;
  maxRadius: number;
  fireball: THREE.Mesh;
  shockwave: THREE.Mesh;
  flashLight: THREE.PointLight;
}

interface PooledBullet {
  active: boolean;
  owner: 'player' | 'red' | 'blue';
  shooterCallsign?: string;
  ammoType: AmmoType;
  armorPenBonus: number;
  projectileType: 'bullet' | 'rocket' | 'grenade_40mm';
  blastRadiusM: number;
  position: THREE.Vector3;
  prevPosition: THREE.Vector3;
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
  damage: number;
  massGrams: number;
  dragCoeff: number;
  ageSec: number;
  maxAgeSec: number;
  penetrationCount: number;
  ricochetCount: number;
  flybyTriggered: boolean;
  tracerMesh: THREE.Mesh;
  exhaustTimer: number;
}

interface PooledParticle {
  active: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  life: number;
  gravityScale: number;
  growRate: number;
  mesh: THREE.Mesh;
}

const GRAVITY = 9.81;
const MAX_BULLETS = 128;
const MAX_PARTICLES = 320;
const MAX_EXPLOSIONS = 6;

// Zero-GC scratch vectors
const _segDir = new THREE.Vector3();
const _segRay = new THREE.Ray();
const _hitPoint = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _boxCenter = new THREE.Vector3();
const _localHit = new THREE.Vector3();
const _boxSize = new THREE.Vector3();
const _propBox = new THREE.Box3();
const _botBox = new THREE.Box3();
const _headBox = new THREE.Box3();
const _lookTarget = new THREE.Vector3();
const _blastVec = new THREE.Vector3();

export type ExplosionSource =
  | 'barrel'
  | 'frag'
  | 'artillery'
  | 'rocket'
  | 'grenade_40mm'
  | 'c4'
  | 'mine';

export interface BallisticStepCallbacks {
  onShotTelemetry: (t: ShotTelemetry) => void;
  onBotHit: (
    bot: BotActor,
    damage: number,
    isHeadshot: boolean,
    distanceM: number,
    penetrated: boolean,
    ricocheted: boolean,
    source?: 'bullet' | 'explosion',
  ) => void;
  onAllyKill?: (
    victim: BotActor,
    killerCallsign: string,
    distanceM: number,
  ) => void;
  onBotTeamElimination?: (victim: BotActor, killerTeam: 'red' | 'blue') => void;
  onPlayerHit: (damage: number) => void;
  onSurfaceHit: (
    surface: MaterialSurface,
    isRicochet: boolean,
    distanceM: number,
    penetrated: boolean,
  ) => void;
  onExplosion?: (
    center: THREE.Vector3,
    source: ExplosionSource,
    killsCount: number,
    distanceToPlayer: number,
  ) => void;
  onFlashbang?: (center: THREE.Vector3, blindedCount: number) => void;
  onSmokeDeployed?: (center: THREE.Vector3) => void;
  onDestructibleBreak?: (surface: MaterialSurface) => void;
  onBulletFlyby?: () => void;
  onGrenadeBounce?: () => void;
  onC4Beep?: () => void;
}

export class BallisticsWorldSimulation {
  private scene: THREE.Scene;
  private mapId: MapId;
  private bullets: PooledBullet[] = [];
  private particles: PooledParticle[] = [];
  private explosions: PooledExplosionVisual[] = [];
  private grenades: ActiveGrenade[] = [];
  private artilleryQueue: PendingArtilleryShell[] = [];
  public smokeClouds: SmokeCloud[] = [];
  public remoteC4s: RemoteC4[] = [];
  public proximityMines: ProximityMine[] = [];

  private sharedTracerGeo: THREE.CylinderGeometry;
  private sharedRocketGeo: THREE.CylinderGeometry;
  private sharedTracerMatPlayer: THREE.MeshBasicMaterial;
  private sharedTracerMatHe: THREE.MeshBasicMaterial;
  private sharedTracerMatRocket: THREE.MeshBasicMaterial;
  private sharedTracerMatAlly: THREE.MeshBasicMaterial;
  private sharedTracerMatBot: THREE.MeshBasicMaterial;
  private sharedParticleGeo: THREE.BoxGeometry;
  private sharedGrenadeGeo: THREE.SphereGeometry;
  private sharedSmokeGeo: THREE.DodecahedronGeometry;
  private sharedExplosionSphereGeo: THREE.SphereGeometry;
  private sharedShockwaveGeo: THREE.RingGeometry;
  private particleMats: Record<string, THREE.MeshBasicMaterial>;
  private grenadeMats: Record<'frag' | 'smoke' | 'flash', THREE.MeshStandardMaterial>;
  private smokeMat: THREE.MeshStandardMaterial;
  private telemetryCounter = 0;
  private flybyCooldown = 0;
  private c4Seq = 0;
  private mineSeq = 0;

  constructor(scene: THREE.Scene, mapId: MapId = 'port') {
    this.scene = scene;
    this.mapId = mapId;

    this.sharedTracerGeo = new THREE.CylinderGeometry(0.016, 0.008, 1.45, 5);
    this.sharedTracerGeo.rotateX(Math.PI / 2);

    this.sharedRocketGeo = new THREE.CylinderGeometry(0.055, 0.045, 0.55, 8);
    this.sharedRocketGeo.rotateX(Math.PI / 2);

    this.sharedTracerMatPlayer = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.92,
    });
    this.sharedTracerMatHe = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.96,
    });
    this.sharedTracerMatRocket = new THREE.MeshBasicMaterial({
      color: 0xfdba74,
    });
    this.sharedTracerMatAlly = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
    });
    this.sharedTracerMatBot = new THREE.MeshBasicMaterial({
      color: 0xf87171,
      transparent: true,
      opacity: 0.85,
    });

    this.sharedParticleGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    this.sharedGrenadeGeo = new THREE.SphereGeometry(0.095, 10, 8);
    this.sharedSmokeGeo = new THREE.DodecahedronGeometry(1.0, 1);
    this.sharedExplosionSphereGeo = new THREE.SphereGeometry(1.0, 16, 12);
    this.sharedShockwaveGeo = new THREE.RingGeometry(0.68, 1.0, 28);
    this.sharedShockwaveGeo.rotateX(-Math.PI / 2);

    this.particleMats = {
      spark: new THREE.MeshBasicMaterial({ color: 0xfde047 }),
      fire: new THREE.MeshBasicMaterial({ color: 0xf97316 }),
      wood: new THREE.MeshBasicMaterial({ color: 0xc28e53 }),
      glass: new THREE.MeshBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.85,
      }),
      concrete: new THREE.MeshBasicMaterial({ color: 0x94a3b8 }),
      blood: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
      smoke: new THREE.MeshBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.72,
      }),
    };

    this.grenadeMats = {
      frag: new THREE.MeshStandardMaterial({
        color: 0x365314,
        roughness: 0.5,
        metalness: 0.4,
      }),
      smoke: new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.55,
        metalness: 0.3,
      }),
      flash: new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.35,
        metalness: 0.6,
      }),
    };

    this.smokeMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
    });

    for (let i = 0; i < MAX_BULLETS; i++) {
      const tracerMesh = new THREE.Mesh(
        this.sharedTracerGeo,
        this.sharedTracerMatPlayer,
      );
      tracerMesh.visible = false;
      tracerMesh.frustumCulled = false;
      this.scene.add(tracerMesh);
      this.bullets.push({
        active: false,
        owner: 'player',
        ammoType: 'fmj',
        armorPenBonus: 0,
        projectileType: 'bullet',
        blastRadiusM: 0,
        position: new THREE.Vector3(),
        prevPosition: new THREE.Vector3(),
        origin: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        damage: 30,
        massGrams: 4,
        dragCoeff: 0.002,
        ageSec: 0,
        maxAgeSec: 2.5,
        penetrationCount: 0,
        ricochetCount: 0,
        flybyTriggered: false,
        tracerMesh,
        exhaustTimer: 0,
      });
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mesh = new THREE.Mesh(
        this.sharedParticleGeo,
        this.particleMats.spark,
      );
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.particles.push({
        active: false,
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        age: 0,
        life: 0.35,
        gravityScale: 1,
        growRate: 0,
        mesh,
      });
    }

    for (let i = 0; i < MAX_EXPLOSIONS; i++) {
      const fbMat = new THREE.MeshBasicMaterial({
        color: 0xffedd5,
        transparent: true,
        opacity: 0.92,
      });
      const fireball = new THREE.Mesh(this.sharedExplosionSphereGeo, fbMat);
      fireball.visible = false;
      fireball.frustumCulled = false;

      const swMat = new THREE.MeshBasicMaterial({
        color: 0xfdba74,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const shockwave = new THREE.Mesh(this.sharedShockwaveGeo, swMat);
      shockwave.visible = false;
      shockwave.frustumCulled = false;

      const flashLight = new THREE.PointLight(0xffedd5, 0, 42, 1.5);
      this.scene.add(fireball, shockwave, flashLight);
      this.explosions.push({
        active: false,
        age: 0,
        duration: 0.65,
        maxRadius: 8,
        fireball,
        shockwave,
        flashLight,
      });
    }
  }

  public spawnBullet(params: {
    owner: 'player' | 'red' | 'blue';
    shooterCallsign?: string;
    ammoType?: AmmoType;
    armorPenBonus?: number;
    projectileType?: 'bullet' | 'rocket' | 'grenade_40mm';
    blastRadiusM?: number;
    showTracer?: boolean;
    origin: THREE.Vector3;
    direction: THREE.Vector3;
    speedMs: number;
    damage: number;
    massGrams: number;
    dragCoeff: number;
  }) {
    const slot = this.bullets.find((b) => !b.active);
    if (!slot) return;

    const pType = params.projectileType ?? 'bullet';
    slot.active = true;
    slot.owner = params.owner;
    slot.shooterCallsign = params.shooterCallsign;
    slot.ammoType = params.ammoType ?? 'fmj';
    slot.armorPenBonus = params.armorPenBonus ?? 0;
    slot.projectileType = pType;
    slot.blastRadiusM = params.blastRadiusM ?? (pType === 'rocket' ? 10.5 : 8.5);
    slot.origin.copy(params.origin);
    slot.position.copy(params.origin);
    slot.prevPosition.copy(params.origin);
    slot.velocity
      .copy(params.direction)
      .normalize()
      .multiplyScalar(params.speedMs);
    slot.damage = params.damage;
    slot.massGrams = params.massGrams;
    slot.dragCoeff = params.dragCoeff;
    slot.ageSec = 0;
    slot.maxAgeSec = pType === 'bullet' ? 2.6 : 5.5;
    slot.penetrationCount = 0;
    slot.ricochetCount = 0;
    slot.flybyTriggered = false;
    slot.exhaustTimer = 0;

    slot.tracerMesh.geometry =
      pType === 'bullet' ? this.sharedTracerGeo : this.sharedRocketGeo;
    slot.tracerMesh.material =
      pType !== 'bullet'
        ? this.sharedTracerMatRocket
        : params.owner === 'red'
          ? this.sharedTracerMatBot
          : params.owner === 'blue'
            ? this.sharedTracerMatAlly
            : slot.ammoType === 'tracer_he'
              ? this.sharedTracerMatHe
              : this.sharedTracerMatPlayer;
    slot.tracerMesh.position.copy(params.origin);
    _lookTarget.copy(params.origin).add(params.direction);
    slot.tracerMesh.lookAt(_lookTarget);
    slot.tracerMesh.visible = pType !== 'bullet' || params.showTracer !== false;
  }

  public throwGrenade(
    kind: 'frag' | 'smoke' | 'flash',
    owner: 'player' | 'red' | 'blue',
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    speed = 21,
  ) {
    const mesh = new THREE.Mesh(this.sharedGrenadeGeo, this.grenadeMats[kind]);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    const vel = direction.clone().normalize().multiplyScalar(speed);
    vel.y += 4.6;
    this.grenades.push({
      kind,
      owner,
      position: origin.clone(),
      velocity: vel,
      fuseTimer: kind === 'smoke' ? 0.95 : kind === 'flash' ? 1.25 : 1.75,
      mesh,
    });
  }

  public throwRemoteC4(
    owner: 'player' | 'blue',
    origin: THREE.Vector3,
    direction: THREE.Vector3,
  ) {
    const group = new THREE.Group();
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.11, 0.17),
      new THREE.MeshStandardMaterial({
        color: 0x3f4d36,
        roughness: 0.72,
        metalness: 0.2,
      }),
    );
    const strap = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 0.04, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }),
    );
    strap.position.y = 0.045;
    const ledMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    );
    ledMesh.position.set(0.06, 0.065, 0);
    group.add(pack, strap, ledMesh);
    group.position.copy(origin);
    this.scene.add(group);

    const vel = direction.clone().normalize().multiplyScalar(14.5);
    vel.y += 3.2;
    this.remoteC4s.push({
      id: `c4_${++this.c4Seq}`,
      owner,
      position: origin.clone(),
      velocity: vel,
      stuck: false,
      beepTimer: 0.5,
      group,
      ledMesh,
    });
  }

  public detonateAllC4(
    owner: 'player' | 'blue',
    colliders: StaticCollider[],
    dynamicProps: DynamicProp[],
    bots: BotActor[],
    playerPos: THREE.Vector3,
    callbacks: BallisticStepCallbacks,
  ): number {
    let count = 0;
    for (let i = this.remoteC4s.length - 1; i >= 0; i--) {
      const c4 = this.remoteC4s[i];
      if (c4.owner !== owner) continue;
      count++;
      this.scene.remove(c4.group);
      this.detonateExplosion(
        c4.position,
        11.5,
        220,
        'c4',
        owner,
        colliders,
        dynamicProps,
        bots,
        playerPos,
        callbacks,
      );
      this.remoteC4s.splice(i, 1);
    }
    return count;
  }

  public plantProximityMine(owner: 'player' | 'blue', footPos: THREE.Vector3) {
    const floorY = getTerrainHeight(this.mapId, footPos.x, footPos.z);
    const pos = new THREE.Vector3(footPos.x, floorY + 0.06, footPos.z);

    const group = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.25, 0.09, 14),
      new THREE.MeshStandardMaterial({
        color: 0x365314,
        roughness: 0.55,
        metalness: 0.45,
      }),
    );
    const ledMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
    );
    ledMesh.position.y = 0.065;
    group.add(disc, ledMesh);
    group.position.copy(pos);
    this.scene.add(group);

    this.proximityMines.push({
      id: `mine_${++this.mineSeq}`,
      owner,
      position: pos,
      armTimer: 0.85,
      armed: false,
      group,
      ledMesh,
    });
  }

  public scheduleArtilleryStrike(
    center: THREE.Vector3,
    owner: 'player' | 'blue',
  ) {
    for (let i = 0; i < 5; i++) {
      const tx = center.x + (Math.random() - 0.5) * 18;
      const tz = center.z + (Math.random() - 0.5) * 18;
      const ty = getTerrainHeight(this.mapId, tx, tz) + 0.1;
      this.artilleryQueue.push({
        target: new THREE.Vector3(tx, ty, tz),
        delay: 0.45 + i * 0.42,
        owner,
      });
    }
  }

  private spawnParticles(
    point: THREE.Vector3,
    normal: THREE.Vector3,
    kind: 'spark' | 'fire' | 'wood' | 'glass' | 'concrete' | 'blood' | 'smoke',
    count: number,
    speedMult = 1,
  ) {
    const mat = this.particleMats[kind] || this.particleMats.spark;
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.age = 0;
      p.life =
        kind === 'fire' || kind === 'smoke'
          ? 0.72 + Math.random() * 0.5
          : kind === 'spark'
            ? 0.32 + Math.random() * 0.18
            : 0.48 + Math.random() * 0.28;
      p.gravityScale =
        kind === 'smoke'
          ? -0.2
          : kind === 'fire'
            ? 0.12
            : kind === 'concrete'
              ? 0.65
              : 1.1;
      p.growRate = kind === 'smoke' || kind === 'fire' ? 4.8 : 0;
      p.position.copy(point);
      p.velocity
        .copy(normal)
        .multiplyScalar((2.4 + Math.random() * 3.8) * speedMult)
        .add(
          _segDir.set(
            (Math.random() - 0.5) * 3.8 * speedMult,
            Math.random() * 3.2 * speedMult,
            (Math.random() - 0.5) * 3.8 * speedMult,
          ),
        );
      p.mesh.material = mat;
      p.mesh.position.copy(point);
      const s =
        kind === 'fire'
          ? 2.8
          : kind === 'smoke'
            ? 3.1
            : kind === 'glass'
              ? 1.45
              : kind === 'spark'
                ? 0.9
                : 1.15;
      p.mesh.scale.setScalar(s);
      p.mesh.visible = true;
      spawned++;
    }
  }

  private triggerExplosionVisual(center: THREE.Vector3, radius: number) {
    const slot =
      this.explosions.find((e) => !e.active) ??
      this.explosions.reduce((oldest, cur) =>
        cur.age > oldest.age ? cur : oldest,
      );
    slot.active = true;
    slot.age = 0;
    slot.duration = 0.68;
    slot.maxRadius = radius;
    slot.fireball.position.copy(center);
    slot.fireball.scale.setScalar(0.5);
    slot.fireball.visible = true;
    (slot.fireball.material as THREE.MeshBasicMaterial).color.setHex(0xffedd5);
    (slot.fireball.material as THREE.MeshBasicMaterial).opacity = 0.95;

    const floorY = getTerrainHeight(this.mapId, center.x, center.z);
    slot.shockwave.position.set(center.x, Math.max(center.y, floorY) + 0.18, center.z);
    slot.shockwave.scale.setScalar(0.6);
    slot.shockwave.visible = true;
    (slot.shockwave.material as THREE.MeshBasicMaterial).opacity = 0.85;

    slot.flashLight.position.set(center.x, center.y + 1.5, center.z);
    slot.flashLight.intensity = 95;
  }

  public detonateExplosion(
    center: THREE.Vector3,
    radius: number,
    maxDamage: number,
    source: ExplosionSource,
    owner: 'player' | 'red' | 'blue',
    colliders: StaticCollider[],
    dynamicProps: DynamicProp[],
    bots: BotActor[],
    playerPos: THREE.Vector3,
    callbacks: BallisticStepCallbacks,
  ) {
    this.triggerExplosionVisual(center, radius);
    this.spawnParticles(center, _normal.set(0, 1, 0), 'fire', 34, 2.8);
    this.spawnParticles(center, _normal.set(0, 1, 0), 'smoke', 22, 1.7);
    this.spawnParticles(center, _normal.set(0, 1, 0), 'spark', 24, 3.2);

    let kills = 0;

    // Shatter nearby destructible walls (wood / glass) inside blast radius
    for (let c = 0; c < colliders.length; c++) {
      const col = colliders[c];
      if (!col.destructible || col.destroyed) continue;
      col.box.getCenter(_boxCenter);
      const dCol = _boxCenter.distanceTo(center);
      if (dCol <= radius * 0.85) {
        col.hp = (col.hp ?? 50) - maxDamage;
        if (col.hp <= 0) {
          col.destroyed = true;
          col.mesh.visible = false;
          callbacks.onDestructibleBreak?.(col.surface);
        }
      }
    }

    // Damage enemy/allied bots in blast radius
    for (let i = 0; i < bots.length; i++) {
      const bot = bots[i];
      if (!bot.alive) continue;
      if (owner !== 'red' && bot.team === 'blue') continue;
      if (owner === 'red' && bot.team === 'red') continue;

      const d = bot.group.position.distanceTo(center);
      if (d <= radius) {
        const dmg = Math.round(maxDamage * (1 - d / (radius * 1.12)));
        if (dmg > 4) {
          bot.underFireTimer = 4.5;
          if (owner === 'player') {
            const wasAlive = bot.alive;
            callbacks.onBotHit(
              bot,
              dmg,
              false,
              d,
              false,
              false,
              'explosion',
            );
            if (wasAlive && !bot.alive) kills++;
          } else {
            bot.hp -= dmg;
            if (bot.hp <= 0) {
              bot.alive = false;
              bot.group.visible = false;
              bot.respawnTimer = 4.2;
              kills++;
            }
          }
        }
      }
    }

    // Push dynamic props & chain-detonate adjacent barrels
    for (let i = 0; i < dynamicProps.length; i++) {
      const prop = dynamicProps[i];
      if (prop.detonated) continue;
      const d = prop.mesh.position.distanceTo(center);
      if (d <= radius + 2.0 && d > 0.05) {
        _blastVec.copy(prop.mesh.position).sub(center).normalize();
        const impulse = (1 - d / (radius + 2.5)) * 22;
        prop.velocity.addScaledVector(_blastVec, impulse);
        prop.velocity.y += impulse * 0.55;
        if (prop.surface === 'barrel' && d < 6.8) {
          prop.hp -= 95;
        }
      }
    }

    const pd = playerPos.distanceTo(center);
    if (pd < radius * 0.72) {
      callbacks.onPlayerHit(Math.round(maxDamage * 0.42 * (1 - pd / radius)));
    }

    callbacks.onExplosion?.(center, source, kills, pd);
  }

  private deploySmokeCloud(center: THREE.Vector3) {
    const floorY = getTerrainHeight(this.mapId, center.x, center.z);
    const group = new THREE.Group();
    const offsets: Array<[number, number, number, number]> = [
      [0, 1.4, 0, 2.7],
      [-2.1, 1.2, 1.1, 2.2],
      [2.0, 1.3, -1.2, 2.3],
      [-1.1, 1.5, -2.0, 2.1],
      [1.4, 1.2, 1.9, 2.1],
      [0, 2.8, 0.3, 2.2],
    ];
    offsets.forEach(([ox, oy, oz, r]) => {
      const puff = new THREE.Mesh(this.sharedSmokeGeo, this.smokeMat);
      puff.position.set(ox, oy, oz);
      puff.scale.setScalar(r);
      group.add(puff);
    });
    group.position.set(center.x, floorY, center.z);
    this.scene.add(group);
    this.smokeClouds.push({
      position: new THREE.Vector3(center.x, floorY + 1.5, center.z),
      radius: 5.8,
      age: 0,
      duration: 12.5,
      group,
    });
  }

  public isPointObscuredBySmoke(a: THREE.Vector3, b: THREE.Vector3): boolean {
    if (this.smokeClouds.length === 0) return false;
    const abX = b.x - a.x;
    const abZ = b.z - a.z;
    const abLenSq = abX * abX + abZ * abZ;
    if (abLenSq < 0.01) return false;

    for (let i = 0; i < this.smokeClouds.length; i++) {
      const sc = this.smokeClouds[i];
      const t = THREE.MathUtils.clamp(
        ((sc.position.x - a.x) * abX + (sc.position.z - a.z) * abZ) / abLenSq,
        0,
        1,
      );
      const cx = a.x + abX * t;
      const cz = a.z + abZ * t;
      const distSq =
        (cx - sc.position.x) * (cx - sc.position.x) +
        (cz - sc.position.z) * (cz - sc.position.z);
      if (distSq < sc.radius * sc.radius) {
        return true;
      }
    }
    return false;
  }

  private computeBoxNormal(
    box: THREE.Box3,
    hitPoint: THREE.Vector3,
    outNormal: THREE.Vector3,
  ) {
    box.getCenter(_boxCenter);
    box.getSize(_boxSize);
    _localHit.copy(hitPoint).sub(_boxCenter);
    const nx = _localHit.x / Math.max(0.001, _boxSize.x * 0.5);
    const ny = _localHit.y / Math.max(0.001, _boxSize.y * 0.5);
    const nz = _localHit.z / Math.max(0.001, _boxSize.z * 0.5);
    const ax = Math.abs(nx);
    const ay = Math.abs(ny);
    const az = Math.abs(nz);
    if (ax >= ay && ax >= az) {
      outNormal.set(Math.sign(nx), 0, 0);
    } else if (ay >= ax && ay >= az) {
      outNormal.set(0, Math.sign(ny), 0);
    } else {
      outNormal.set(0, 0, Math.sign(nz));
    }
  }

  public step(
    dt: number,
    windSpeedMs: number,
    colliders: StaticCollider[],
    dynamicProps: DynamicProp[],
    bots: BotActor[],
    playerPos: THREE.Vector3,
    callbacks: BallisticStepCallbacks,
  ) {
    const clampedDt = Math.min(dt, 0.05);
    if (this.flybyCooldown > 0) this.flybyCooldown -= clampedDt;

    // 0. Update Explosion Fireball & Shockwave Visuals
    for (let i = 0; i < MAX_EXPLOSIONS; i++) {
      const ex = this.explosions[i];
      if (!ex.active) continue;
      ex.age += clampedDt;
      const t = ex.age / ex.duration;
      if (t >= 1) {
        ex.active = false;
        ex.fireball.visible = false;
        ex.shockwave.visible = false;
        ex.flashLight.intensity = 0;
        continue;
      }
      const fbMat = ex.fireball.material as THREE.MeshBasicMaterial;
      const swMat = ex.shockwave.material as THREE.MeshBasicMaterial;
      const expand = 0.6 + Math.pow(t, 0.45) * ex.maxRadius * 0.85;
      ex.fireball.scale.setScalar(expand);
      fbMat.opacity = Math.max(0, 0.92 * (1 - t));
      if (t < 0.25) fbMat.color.setHex(0xffedd5);
      else if (t < 0.58) fbMat.color.setHex(0xf97316);
      else fbMat.color.setHex(0x334155);

      ex.shockwave.scale.setScalar(0.8 + t * ex.maxRadius * 1.45);
      swMat.opacity = Math.max(0, 0.85 * (1 - t * 1.1));
      ex.flashLight.intensity = Math.max(0, 95 * (1 - t * 2.2));
    }

    // 0.2 Update Smoke Clouds
    for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
      const sc = this.smokeClouds[i];
      sc.age += clampedDt;
      sc.group.rotation.y += clampedDt * 0.14;
      if (sc.age >= sc.duration) {
        this.scene.remove(sc.group);
        this.smokeClouds.splice(i, 1);
      }
    }

    // 0.3 Update Remote C4 Charges
    for (let i = 0; i < this.remoteC4s.length; i++) {
      const c4 = this.remoteC4s[i];
      if (!c4.stuck) {
        c4.velocity.y -= GRAVITY * clampedDt;
        c4.position.addScaledVector(c4.velocity, clampedDt);
        const groundY = getTerrainHeight(this.mapId, c4.position.x, c4.position.z);
        if (c4.position.y <= groundY + 0.07) {
          c4.position.y = groundY + 0.07;
          c4.stuck = true;
        }
        for (let c = 0; c < colliders.length; c++) {
          if (colliders[c].destroyed) continue;
          if (colliders[c].box.containsPoint(c4.position)) {
            c4.stuck = true;
            break;
          }
        }
        c4.group.position.copy(c4.position);
      }
      c4.beepTimer -= clampedDt;
      if (c4.beepTimer <= 0) {
        c4.beepTimer = 0.85;
        c4.ledMesh.visible = !c4.ledMesh.visible;
        if (c4.position.distanceTo(playerPos) < 35) {
          callbacks.onC4Beep?.();
        }
      }
    }

    // 0.4 Update Proximity Mines
    for (let i = this.proximityMines.length - 1; i >= 0; i--) {
      const mine = this.proximityMines[i];
      if (!mine.armed) {
        mine.armTimer -= clampedDt;
        if (mine.armTimer <= 0) {
          mine.armed = true;
          (mine.ledMesh.material as THREE.MeshBasicMaterial).color.setHex(
            0xef4444,
          );
        }
        continue;
      }
      let triggered = false;
      for (let bIdx = 0; bIdx < bots.length; bIdx++) {
        const bot = bots[bIdx];
        if (!bot.alive || bot.team === 'blue') continue;
        if (bot.group.position.distanceTo(mine.position) < 3.6) {
          triggered = true;
          break;
        }
      }
      if (triggered) {
        this.scene.remove(mine.group);
        this.detonateExplosion(
          mine.position,
          7.8,
          170,
          'mine',
          mine.owner,
          colliders,
          dynamicProps,
          bots,
          playerPos,
          callbacks,
        );
        this.proximityMines.splice(i, 1);
      }
    }

    // 0.5 Update Artillery Queue
    for (let i = this.artilleryQueue.length - 1; i >= 0; i--) {
      const shell = this.artilleryQueue[i];
      shell.delay -= clampedDt;
      if (shell.delay <= 0) {
        this.detonateExplosion(
          shell.target,
          11.0,
          185,
          'artillery',
          shell.owner,
          colliders,
          dynamicProps,
          bots,
          playerPos,
          callbacks,
        );
        this.artilleryQueue.splice(i, 1);
      }
    }

    // 0.7 Update Thrown Grenades
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuseTimer -= clampedDt;
      g.velocity.y -= GRAVITY * clampedDt;
      g.position.addScaledVector(g.velocity, clampedDt);

      const terrainY = getTerrainHeight(this.mapId, g.position.x, g.position.z);
      if (g.position.y < terrainY + 0.09) {
        g.position.y = terrainY + 0.09;
        if (Math.abs(g.velocity.y) > 1.8) callbacks.onGrenadeBounce?.();
        g.velocity.y *= -0.44;
        g.velocity.x *= 0.68;
        g.velocity.z *= 0.68;
      }

      for (let c = 0; c < colliders.length; c++) {
        const col = colliders[c];
        if (col.destroyed) continue;
        if (col.box.containsPoint(g.position)) {
          this.computeBoxNormal(col.box, g.position, _normal);
          g.velocity.reflect(_normal).multiplyScalar(0.5);
          g.position.addScaledVector(_normal, 0.18);
          callbacks.onGrenadeBounce?.();
        }
      }
      g.mesh.position.copy(g.position);

      if (g.fuseTimer <= 0) {
        this.scene.remove(g.mesh);
        if (g.kind === 'frag') {
          this.detonateExplosion(
            g.position,
            9.2,
            170,
            'frag',
            g.owner,
            colliders,
            dynamicProps,
            bots,
            playerPos,
            callbacks,
          );
        } else if (g.kind === 'flash') {
          let blinded = 0;
          bots.forEach((bot) => {
            if (!bot.alive || bot.team === 'blue') return;
            if (bot.group.position.distanceTo(g.position) < 14.5) {
              bot.flashTimer = 4.4;
              blinded++;
            }
          });
          this.spawnParticles(g.position, _normal.set(0, 1, 0), 'spark', 20, 2.4);
          callbacks.onFlashbang?.(g.position, blinded);
        } else if (g.kind === 'smoke') {
          this.deploySmokeCloud(g.position);
          callbacks.onSmokeDeployed?.(g.position);
        }
        this.grenades.splice(i, 1);
      }
    }

    // 1. Update pooled particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += clampedDt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.velocity.y -= GRAVITY * p.gravityScale * clampedDt;
      p.position.addScaledVector(p.velocity, clampedDt);
      if (p.growRate > 0) {
        p.mesh.scale.addScalar(p.growRate * clampedDt);
      }
      const groundY = getTerrainHeight(this.mapId, p.position.x, p.position.z);
      if (p.position.y < groundY + 0.04) {
        p.position.y = groundY + 0.04;
        p.velocity.y *= -0.35;
        p.velocity.x *= 0.7;
        p.velocity.z *= 0.7;
      }
      p.mesh.position.copy(p.position);
      p.mesh.rotation.x += clampedDt * 8;
      p.mesh.rotation.y += clampedDt * 6;
    }

    // 2. Update dynamic props & check delayed barrel chain detonations
    for (let i = 0; i < dynamicProps.length; i++) {
      const prop = dynamicProps[i];
      if (prop.surface === 'barrel' && !prop.detonated && prop.hp <= 0) {
        prop.detonated = true;
        prop.mesh.visible = false;
        this.detonateExplosion(
          prop.mesh.position,
          9.2,
          165,
          'barrel',
          'player',
          colliders,
          dynamicProps,
          bots,
          playerPos,
          callbacks,
        );
        continue;
      }

      if (prop.detonated) continue;
      const groundFloor =
        getTerrainHeight(this.mapId, prop.mesh.position.x, prop.mesh.position.z) +
        prop.floorY;
      const moving =
        prop.velocity.lengthSq() > 0.0004 ||
        prop.angularVel.lengthSq() > 0.0004 ||
        prop.mesh.position.y > groundFloor + 0.005;
      if (!moving) continue;

      prop.velocity.y -= GRAVITY * clampedDt;
      prop.mesh.position.addScaledVector(prop.velocity, clampedDt);
      prop.mesh.rotation.x += prop.angularVel.x * clampedDt;
      prop.mesh.rotation.y += prop.angularVel.y * clampedDt;
      prop.mesh.rotation.z += prop.angularVel.z * clampedDt;

      const updatedFloor =
        getTerrainHeight(this.mapId, prop.mesh.position.x, prop.mesh.position.z) +
        prop.floorY;
      if (prop.mesh.position.y <= updatedFloor) {
        prop.mesh.position.y = updatedFloor;
        if (prop.velocity.y < -1.2) {
          prop.velocity.y *= -0.28;
        } else {
          prop.velocity.y = 0;
        }
        const friction = Math.exp(-5.5 * clampedDt);
        prop.velocity.x *= friction;
        prop.velocity.z *= friction;
        prop.angularVel.multiplyScalar(friction);
      }
    }

    // 3. Sub-step active bullets / rockets / 40mm grenades
    const subSteps = 2;
    const subDt = clampedDt / subSteps;

    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;

      if (b.projectileType !== 'bullet') {
        b.exhaustTimer -= clampedDt;
        if (b.exhaustTimer <= 0) {
          b.exhaustTimer = 0.035;
          this.spawnParticles(
            b.position,
            _normal.set(0, 0.4, 0),
            b.projectileType === 'rocket' ? 'smoke' : 'fire',
            1,
            0.35,
          );
        }
      }

      for (let s = 0; s < subSteps && b.active; s++) {
        b.ageSec += subDt;
        if (b.ageSec >= b.maxAgeSec) {
          b.active = false;
          b.tracerMesh.visible = false;
          break;
        }

        b.prevPosition.copy(b.position);

        const speed = b.velocity.length();
        const dragFactor = Math.exp(-b.dragCoeff * speed * subDt);
        b.velocity.multiplyScalar(dragFactor);
        // Rockets have partial thrust reducing gravity drop; 40mm arcs realistically
        const gravScale = b.projectileType === 'rocket' ? 0.25 : 1.0;
        b.velocity.y -= GRAVITY * gravScale * subDt;
        b.velocity.x += (windSpeedMs - b.velocity.x * 0.04) * 0.42 * subDt;

        b.position.addScaledVector(b.velocity, subDt);

        if (
          b.owner === 'red' &&
          !b.flybyTriggered &&
          this.flybyCooldown <= 0 &&
          b.position.distanceToSquared(playerPos) < 5.5
        ) {
          b.flybyTriggered = true;
          this.flybyCooldown = 0.25;
          callbacks.onBulletFlyby?.();
        }

        const groundY = getTerrainHeight(this.mapId, b.position.x, b.position.z);
        if (b.position.y <= groundY + 0.03) {
          b.position.y = groundY + 0.03;
          if (b.projectileType !== 'bullet') {
            this.detonateExplosion(
              b.position,
              b.blastRadiusM,
              b.damage,
              b.projectileType,
              b.owner,
              colliders,
              dynamicProps,
              bots,
              playerPos,
              callbacks,
            );
            b.active = false;
            b.tracerMesh.visible = false;
            break;
          }
          _normal.set(0, 1, 0);
          this.spawnParticles(b.position, _normal, 'concrete', 5);
          if (b.owner === 'player') {
            const distM = b.origin.distanceTo(b.position);
            const dropCm = Math.max(0, (b.origin.y - b.position.y) * 100);
            callbacks.onShotTelemetry({
              id: ++this.telemetryCounter,
              distanceM: Number(distM.toFixed(1)),
              flightTimeMs: Math.round(b.ageSec * 1000),
              dropCm: Number(dropCm.toFixed(1)),
              impactVelocityMs: Math.round(b.velocity.length()),
              energyJ: Math.round(
                0.5 * (b.massGrams / 1000) * b.velocity.lengthSq(),
              ),
              damageDealt: 0,
              material: 'ground',
              penetrated: b.penetrationCount > 0,
              ricocheted: b.ricochetCount > 0,
              windDriftCm: Number(
                (windSpeedMs * b.ageSec * b.ageSec * 21).toFixed(1),
              ),
            });
          }
          b.active = false;
          b.tracerMesh.visible = false;
          break;
        }

        _segDir.copy(b.position).sub(b.prevPosition);
        const segLen = _segDir.length();
        if (segLen < 0.0001) continue;
        _segDir.divideScalar(segLen);
        _segRay.set(b.prevPosition, _segDir);

        let bestDist = segLen + 0.02;
        let hitKind: 'none' | 'static' | 'prop' | 'bot' | 'player' = 'none';
        let hitStatic: StaticCollider | null = null;
        let hitProp: DynamicProp | null = null;
        let hitBot: BotActor | null = null;
        let hitBotHead = false;
        const bestPoint = new THREE.Vector3();

        for (let c = 0; c < colliders.length; c++) {
          const col = colliders[c];
          if (col.destroyed) continue;
          if (_segRay.intersectBox(col.box, _hitPoint)) {
            const d = _hitPoint.distanceTo(b.prevPosition);
            if (d <= bestDist) {
              bestDist = d;
              hitKind = 'static';
              hitStatic = col;
              bestPoint.copy(_hitPoint);
            }
          }
        }

        for (let pIdx = 0; pIdx < dynamicProps.length; pIdx++) {
          const prop = dynamicProps[pIdx];
          if (prop.detonated) continue;
          _propBox.setFromCenterAndSize(
            prop.mesh.position,
            _boxSize.copy(prop.halfExtents).multiplyScalar(2),
          );
          if (_segRay.intersectBox(_propBox, _hitPoint)) {
            const d = _hitPoint.distanceTo(b.prevPosition);
            if (d <= bestDist) {
              bestDist = d;
              hitKind = 'prop';
              hitProp = prop;
              bestPoint.copy(_hitPoint);
            }
          }
        }

        for (let bIdx = 0; bIdx < bots.length; bIdx++) {
          const bot = bots[bIdx];
          if (!bot.alive || bot.aiState === 'downed') continue;
          const shooterTeam = b.owner === 'player' ? 'blue' : b.owner;
          if (shooterTeam === bot.team) continue;

          const botPos = bot.group.position;
          if (bot.isDrone) {
            _botBox.setFromCenterAndSize(
              _boxCenter.set(botPos.x, botPos.y, botPos.z),
              _boxSize.set(1.1, 0.55, 1.1),
            );
            if (_segRay.intersectBox(_botBox, _hitPoint)) {
              const d = _hitPoint.distanceTo(b.prevPosition);
              if (d <= bestDist) {
                bestDist = d;
                hitKind = 'bot';
                hitBot = bot;
                hitBotHead = false;
                bestPoint.copy(_hitPoint);
              }
            }
            continue;
          }

          const headY = bot.crouching ? botPos.y + 1.15 : botPos.y + 1.62;
          const bodyY = bot.crouching ? botPos.y + 0.55 : botPos.y + 0.78;
          const bodyH = bot.crouching ? 0.9 : 1.3;

          _headBox.setFromCenterAndSize(
            _boxCenter.set(botPos.x, headY, botPos.z),
            _boxSize.set(0.46, 0.44, 0.46),
          );
          if (_segRay.intersectBox(_headBox, _hitPoint)) {
            const d = _hitPoint.distanceTo(b.prevPosition);
            if (d <= bestDist) {
              bestDist = d;
              hitKind = 'bot';
              hitBot = bot;
              hitBotHead = true;
              bestPoint.copy(_hitPoint);
            }
          }

          _botBox.setFromCenterAndSize(
            _boxCenter.set(botPos.x, bodyY, botPos.z),
            _boxSize.set(0.74, bodyH, 0.56),
          );
          if (_segRay.intersectBox(_botBox, _hitPoint)) {
            const d = _hitPoint.distanceTo(b.prevPosition);
            if (d <= bestDist) {
              bestDist = d;
              hitKind = 'bot';
              hitBot = bot;
              hitBotHead = false;
              bestPoint.copy(_hitPoint);
            }
          }
        }

        if (b.owner === 'red') {
          _botBox.setFromCenterAndSize(
            _boxCenter.set(playerPos.x, playerPos.y - 0.55, playerPos.z),
            _boxSize.set(0.75, 1.65, 0.75),
          );
          if (_segRay.intersectBox(_botBox, _hitPoint)) {
            const d = _hitPoint.distanceTo(b.prevPosition);
            if (d <= bestDist) {
              bestDist = d;
              hitKind = 'player';
              bestPoint.copy(_hitPoint);
            }
          }
        }

        if (hitKind === 'none') continue;

        // Rockets and 40mm grenades detonate immediately on any non-empty impact
        if (b.projectileType !== 'bullet') {
          this.detonateExplosion(
            bestPoint,
            b.blastRadiusM,
            b.damage,
            b.projectileType,
            b.owner,
            colliders,
            dynamicProps,
            bots,
            playerPos,
            callbacks,
          );
          if (b.owner === 'player') {
            const distM = b.origin.distanceTo(bestPoint);
            callbacks.onShotTelemetry({
              id: ++this.telemetryCounter,
              distanceM: Number(distM.toFixed(1)),
              flightTimeMs: Math.round(b.ageSec * 1000),
              dropCm: Number(
                Math.max(0, (b.origin.y - bestPoint.y) * 100).toFixed(1),
              ),
              impactVelocityMs: Math.round(b.velocity.length()),
              energyJ: Math.round(
                0.5 * (b.massGrams / 1000) * b.velocity.lengthSq(),
              ),
              damageDealt: b.damage,
              material: hitStatic?.surface ?? hitProp?.surface ?? 'ground',
              penetrated: false,
              ricocheted: false,
              windDriftCm: Number(
                (windSpeedMs * b.ageSec * b.ageSec * 21).toFixed(1),
              ),
            });
          }
          b.active = false;
          b.tracerMesh.visible = false;
          break;
        }

        if (hitKind === 'player') {
          callbacks.onPlayerHit(Math.round(b.damage * 0.46));
          b.active = false;
          b.tracerMesh.visible = false;
          break;
        }

        if (hitKind === 'bot' && hitBot) {
          const distM = b.origin.distanceTo(bestPoint);
          let armorFactor = hitBot.archetype === 'heavy' ? 0.75 : 1.0;
          if (hitBot.archetype === 'heavy' && b.ammoType === 'ap') {
            armorFactor = 1.25;
          }
          const dmg = Math.round(
            b.damage * armorFactor * (hitBotHead ? 1.85 : 1.0),
          );
          _normal.copy(_segDir).negate();
          this.spawnParticles(
            bestPoint,
            _normal,
            hitBot.isDrone ? 'spark' : 'blood',
            hitBotHead ? 12 : 7,
          );

          hitBot.underFireTimer = 4.5;
          hitBot.lastThreatDir.copy(_segDir).negate();

          if (b.owner === 'player') {
            callbacks.onBotHit(
              hitBot,
              dmg,
              hitBotHead,
              distM,
              b.penetrationCount > 0,
              b.ricochetCount > 0,
              'bullet',
            );
            callbacks.onShotTelemetry({
              id: ++this.telemetryCounter,
              distanceM: Number(distM.toFixed(1)),
              flightTimeMs: Math.round(b.ageSec * 1000),
              dropCm: Number(
                Math.max(0, (b.origin.y - bestPoint.y) * 100).toFixed(1),
              ),
              impactVelocityMs: Math.round(b.velocity.length()),
              energyJ: Math.round(
                0.5 * (b.massGrams / 1000) * b.velocity.lengthSq(),
              ),
              damageDealt: dmg,
              material: hitBot.isDrone
                ? 'drone'
                : hitBotHead
                  ? 'bot_head'
                  : 'bot_body',
              penetrated: b.penetrationCount > 0,
              ricocheted: b.ricochetCount > 0,
              windDriftCm: Number(
                (windSpeedMs * b.ageSec * b.ageSec * 21).toFixed(1),
              ),
            });
          } else {
            hitBot.hp -= Math.round(dmg * 0.65);
            if (hitBot.hp <= 0) {
              if (hitBot.team === 'blue' && !hitBot.isDrone) {
                hitBot.aiState = 'downed';
                hitBot.downedTimer = 14;
                hitBot.hp = 1;
                callbacks.onBotTeamElimination?.(hitBot, 'red');
              } else {
                hitBot.alive = false;
                hitBot.group.visible = false;
                hitBot.respawnTimer = 4.5;
                if (b.owner === 'blue') {
                  callbacks.onAllyKill?.(
                    hitBot,
                    b.shooterCallsign || '隊友',
                    distM,
                  );
                } else {
                  callbacks.onBotTeamElimination?.(hitBot, 'red');
                }
              }
            }
          }

          b.active = false;
          b.tracerMesh.visible = false;
          break;
        }

        if (hitKind === 'prop' && hitProp) {
          _propBox.setFromCenterAndSize(
            hitProp.mesh.position,
            _boxSize.copy(hitProp.halfExtents).multiplyScalar(2),
          );
          this.computeBoxNormal(_propBox, bestPoint, _normal);

          const speedMs = b.velocity.length();
          const impulseMag = ((b.massGrams / 1000) * speedMs) / hitProp.mass;
          const pushScale = hitProp.surface === 'barrel' ? 4.4 : 3.2;
          hitProp.velocity.addScaledVector(_segDir, impulseMag * pushScale);
          hitProp.velocity.y += Math.min(2.6, impulseMag * 1.4);
          hitProp.angularVel.set(
            (_segDir.z + (Math.random() - 0.5) * 0.6) * impulseMag * 3.5,
            (Math.random() - 0.5) * impulseMag * 4,
            (-_segDir.x + (Math.random() - 0.5) * 0.6) * impulseMag * 3.5,
          );

          if (hitProp.surface === 'barrel') {
            hitProp.hp -= b.ammoType === 'tracer_he' ? 999 : b.damage;
            if (hitProp.hp <= 0 && !hitProp.detonated) {
              hitProp.detonated = true;
              hitProp.mesh.visible = false;
              this.detonateExplosion(
                hitProp.mesh.position,
                9.2,
                165,
                'barrel',
                b.owner,
                colliders,
                dynamicProps,
                bots,
                playerPos,
                callbacks,
              );
            }
          }

          this.spawnParticles(
            bestPoint,
            _normal,
            hitProp.surface === 'crate' ? 'wood' : 'spark',
            8,
          );

          if (b.owner === 'player') {
            const distM = b.origin.distanceTo(bestPoint);
            callbacks.onSurfaceHit(
              hitProp.surface,
              false,
              distM,
              b.penetrationCount > 0,
            );
            callbacks.onShotTelemetry({
              id: ++this.telemetryCounter,
              distanceM: Number(distM.toFixed(1)),
              flightTimeMs: Math.round(b.ageSec * 1000),
              dropCm: Number(
                Math.max(0, (b.origin.y - bestPoint.y) * 100).toFixed(1),
              ),
              impactVelocityMs: Math.round(speedMs),
              energyJ: Math.round(
                0.5 * (b.massGrams / 1000) * speedMs * speedMs,
              ),
              damageDealt: Math.round(b.damage),
              material: hitProp.surface,
              penetrated: b.penetrationCount > 0,
              ricocheted: b.ricochetCount > 0,
              windDriftCm: Number(
                (windSpeedMs * b.ageSec * b.ageSec * 21).toFixed(1),
              ),
            });
          }

          b.active = false;
          b.tracerMesh.visible = false;
          break;
        }

        if (hitKind === 'static' && hitStatic) {
          this.computeBoxNormal(hitStatic.box, bestPoint, _normal);
          const distM = b.origin.distanceTo(bestPoint);

          if (hitStatic.destructible && hitStatic.hp !== undefined) {
            hitStatic.hp -= b.damage;
            if (hitStatic.hp <= 0) {
              hitStatic.destroyed = true;
              hitStatic.mesh.visible = false;
              this.spawnParticles(
                bestPoint,
                _normal,
                hitStatic.surface === 'glass' ? 'glass' : 'wood',
                22,
                1.6,
              );
              callbacks.onDestructibleBreak?.(hitStatic.surface);
            }
          }

          const canPierceSteel =
            hitStatic.surface === 'steel' &&
            (b.ammoType === 'ap' || b.armorPenBonus >= 0.4 || b.massGrams >= 30) &&
            hitStatic.box.getSize(_boxSize).z < 0.5 &&
            b.penetrationCount < 1;

          if (
            ((hitStatic.surface === 'wood' || hitStatic.surface === 'glass') &&
              b.penetrationCount < 2) ||
            canPierceSteel
          ) {
            b.penetrationCount++;
            const retain = b.ammoType === 'ap' ? 0.84 : 0.7;
            b.damage *= retain;
            b.velocity.multiplyScalar(b.ammoType === 'ap' ? 0.86 : 0.78);
            b.velocity.x += (Math.random() - 0.5) * 14;
            b.velocity.y += (Math.random() - 0.5) * 10;
            b.position.copy(bestPoint).addScaledVector(_segDir, 0.38);

            this.spawnParticles(
              bestPoint,
              _normal,
              hitStatic.surface === 'glass'
                ? 'glass'
                : hitStatic.surface === 'steel'
                  ? 'spark'
                  : 'wood',
              hitStatic.surface === 'glass' ? 12 : 9,
            );
            if (b.owner === 'player') {
              callbacks.onSurfaceHit(hitStatic.surface, false, distM, true);
            }
            continue;
          }

          const incidenceCos = Math.abs(_segDir.dot(_normal));
          const canRicochet =
            (hitStatic.surface === 'steel' || hitStatic.surface === 'concrete') &&
            incidenceCos < 0.44 &&
            b.ricochetCount < 1;

          if (canRicochet) {
            b.ricochetCount++;
            b.damage *= 0.55;
            const dot = b.velocity.dot(_normal);
            b.velocity.addScaledVector(_normal, -2 * dot);
            b.velocity.multiplyScalar(0.68);
            b.position.copy(bestPoint).addScaledVector(_normal, 0.14);
            this.spawnParticles(bestPoint, _normal, 'spark', 10);
            if (b.owner === 'player') {
              callbacks.onSurfaceHit(
                hitStatic.surface,
                true,
                distM,
                b.penetrationCount > 0,
              );
            }
            continue;
          }

          this.spawnParticles(
            bestPoint,
            _normal,
            hitStatic.surface === 'concrete' ? 'concrete' : 'spark',
            hitStatic.surface === 'steel' || hitStatic.surface === 'target'
              ? 11
              : 7,
          );

          if (b.owner === 'player') {
            callbacks.onSurfaceHit(
              hitStatic.surface,
              false,
              distM,
              b.penetrationCount > 0,
            );
            callbacks.onShotTelemetry({
              id: ++this.telemetryCounter,
              distanceM: Number(distM.toFixed(1)),
              flightTimeMs: Math.round(b.ageSec * 1000),
              dropCm: Number(
                Math.max(0, (b.origin.y - bestPoint.y) * 100).toFixed(1),
              ),
              impactVelocityMs: Math.round(b.velocity.length()),
              energyJ: Math.round(
                0.5 * (b.massGrams / 1000) * b.velocity.lengthSq(),
              ),
              damageDealt: Math.round(b.damage),
              material: hitStatic.surface,
              penetrated: b.penetrationCount > 0,
              ricocheted: b.ricochetCount > 0,
              windDriftCm: Number(
                (windSpeedMs * b.ageSec * b.ageSec * 21).toFixed(1),
              ),
            });
          }

          b.active = false;
          b.tracerMesh.visible = false;
          break;
        }
      }

      if (b.active) {
        b.tracerMesh.position.copy(b.position);
        _lookTarget.copy(b.position).add(b.velocity);
        b.tracerMesh.lookAt(_lookTarget);
      }
    }
  }

  public dispose() {
    this.sharedTracerGeo.dispose();
    this.sharedRocketGeo.dispose();
    this.sharedTracerMatPlayer.dispose();
    this.sharedTracerMatHe.dispose();
    this.sharedTracerMatRocket.dispose();
    this.sharedTracerMatAlly.dispose();
    this.sharedTracerMatBot.dispose();
    this.sharedParticleGeo.dispose();
    this.sharedGrenadeGeo.dispose();
    this.sharedSmokeGeo.dispose();
    this.sharedExplosionSphereGeo.dispose();
    this.sharedShockwaveGeo.dispose();
    Object.values(this.particleMats).forEach((m) => m.dispose());
    Object.values(this.grenadeMats).forEach((m) => m.dispose());
    this.smokeMat.dispose();
    this.explosions.forEach((ex) => {
      (ex.fireball.material as THREE.Material).dispose();
      (ex.shockwave.material as THREE.Material).dispose();
      this.scene.remove(ex.fireball, ex.shockwave, ex.flashLight);
    });
    this.grenades.forEach((g) => this.scene.remove(g.mesh));
    this.remoteC4s.forEach((c) => this.scene.remove(c.group));
    this.proximityMines.forEach((m) => this.scene.remove(m.group));
    this.smokeClouds.forEach((s) => this.scene.remove(s.group));
  }
}
