import * as THREE from 'three';
import { MAP_CONFIGS } from '../data/weapons';
import { BotArchetype, LoadoutSelection, MapId } from '../types/ballistics';
import {
  AmmoCrate,
  BotActor,
  DynamicProp,
  StaticCollider,
} from './ballisticsPhysics';
import { buildProceduralWeapon } from './weaponBuilder';
import { getTerrainHeight, getTerrainSlopeNormal } from './terrain';

export interface BuiltMapScene {
  mapGroup: THREE.Group;
  colliders: StaticCollider[];
  dynamicProps: DynamicProp[];
  bots: BotActor[];
  ammoCrates: AmmoCrate[];
  windVane: THREE.Group | null;
  dominationZones: Array<{
    id: 'A' | 'B' | 'C';
    position: THREE.Vector3;
    ring: THREE.Mesh;
  }>;
  bombSites: Array<{
    id: 'A' | 'B';
    position: THREE.Vector3;
    ring: THREE.Mesh;
  }>;
  coverNodes: THREE.Vector3[];
  snowSystem: THREE.Points | null;
  playerSpawn: THREE.Vector3;
  getHeightAt: (x: number, z: number) => number;
  disposables: Array<{ dispose: () => void }>;
}

export interface ArticulatedSoldierRig {
  group: THREE.Group;
  headMesh: THREE.Mesh;
  bodyMesh: THREE.Mesh;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponSocket: THREE.Group;
}

function createSmoothGroundTexture(
  baseHex: string,
  accentHex: string,
  grainHex: string,
  repeatCount: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle organic surface patches (no high-frequency 1px grid moiré!)
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 6 + Math.random() * 26;
    ctx.fillStyle = i % 2 === 0 ? accentHex : grainHex;
    ctx.globalAlpha = 0.09 + Math.random() * 0.08;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Soft wide expansion seams
  ctx.strokeStyle = grainHex;
  ctx.globalAlpha = 0.14;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 508, 508);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatCount, repeatCount);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createDistanceSignTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 54px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 66);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContainerTexture(
  baseHex: string,
  stripeHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 256);
  for (let x = 0; x < 512; x += 24) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x, 0, 9, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 9, 0, 6, 256);
  }
  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, 196, 512, 22);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function createTargetFaceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 244);

  const rings = [98, 72, 46, 20];
  rings.forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.fillStyle =
      idx === 3 ? '#ef4444' : idx % 2 === 0 ? '#1e293b' : '#cbd5e1';
    ctx.fill();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createJerseyBarrierGeometry(length: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.34, 0);
  shape.lineTo(0.34, 0);
  shape.lineTo(0.32, 0.16);
  shape.lineTo(0.16, 0.34);
  shape.lineTo(0.11, 0.96);
  shape.lineTo(-0.11, 0.96);
  shape.lineTo(-0.16, 0.34);
  shape.lineTo(-0.32, 0.16);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -length * 0.5);
  return geo;
}

function createBarrelGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.39, 0),
    new THREE.Vector2(0.41, 0.04),
    new THREE.Vector2(0.39, 0.32),
    new THREE.Vector2(0.43, 0.36),
    new THREE.Vector2(0.39, 0.4),
    new THREE.Vector2(0.39, 0.74),
    new THREE.Vector2(0.43, 0.78),
    new THREE.Vector2(0.39, 0.82),
    new THREE.Vector2(0.41, 1.11),
    new THREE.Vector2(0.38, 1.15),
    new THREE.Vector2(0, 1.15),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.translate(0, -0.575, 0);
  return geo;
}

function createSculptedMesaGeometry(
  topRadius: number,
  bottomRadius: number,
  height: number,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, height, 14, 5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (Math.abs(y) < height * 0.48) {
      const angle = Math.atan2(z, x);
      const ridge =
        Math.sin(angle * 3 + y * 0.4) * 0.16 +
        Math.cos(angle * 5 - y * 0.25) * 0.1;
      pos.setX(i, x * (1 + ridge));
      pos.setZ(i, z * (1 + ridge));
    }
  }
  geo.computeVertexNormals();
  return geo;
}

const ARCHETYPE_ROLE_LABELS: Record<BotArchetype, string> = {
  assault: '突擊兵',
  heavy: '重裝壓制',
  sniper: '幽靈狙擊',
  breacher: '破門突襲',
  drone: '空中偵察機',
  ally_pointman: '隊友 · 突擊',
  ally_support: '隊友 · 支援',
};

function createSoldierBadgeSprite(
  team: 'red' | 'blue',
  text: string,
  disposables?: Array<{ dispose: () => void }>,
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);

  ctx.fillStyle =
    team === 'blue' ? 'rgba(14, 116, 144, 0.86)' : 'rgba(127, 29, 29, 0.84)';
  ctx.strokeStyle = team === 'blue' ? '#38bdf8' : '#f87171';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(14, 10, 228, 44, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  disposables?.push(tex, mat);

  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.45, 0.36, 1);
  sprite.position.set(0, 2.22, 0);
  return sprite;
}

/**
 * Builds a styled articulated humanoid tactical soldier with distinct role silhouettes & gear
 */
export function buildArticulatedSoldier(
  team: 'red' | 'blue',
  weaponId = 'mk18',
  loadout?: LoadoutSelection,
  disposables?: Array<{ dispose: () => void }>,
  archetype: BotArchetype = team === 'blue' ? 'ally_pointman' : 'assault',
  badgeLabel?: string,
): ArticulatedSoldierRig {
  const group = new THREE.Group();

  const isHeavy = archetype === 'heavy';
  const isSniper = archetype === 'sniper';
  const isBreacher = archetype === 'breacher';
  const isBlue = team === 'blue';

  const bduColor = isBlue
    ? 0x1e3a5f
    : isSniper
      ? 0x3b4736
      : isHeavy
        ? 0x37393f
        : isBreacher
          ? 0x262930
          : 0x452b2d;

  const armorColor = isBlue
    ? 0x1d4ed8
    : isHeavy
      ? 0x7f1d1d
      : isSniper
        ? 0x2a3326
        : isBreacher
          ? 0x18181b
          : 0x991b1b;

  const accentColor = isBlue
    ? 0x38bdf8
    : isHeavy
      ? 0xf59e0b
      : isSniper
        ? 0xa3e635
        : 0xef4444;

  const bduMat = new THREE.MeshStandardMaterial({
    color: bduColor,
    roughness: 0.84,
    metalness: 0.08,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: armorColor,
    roughness: 0.48,
    metalness: 0.34,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isBlue ? 0x0f172a : 0x1f242c,
    roughness: 0.55,
    metalness: 0.45,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x16181d,
    roughness: 0.72,
    metalness: 0.15,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xc29373,
    roughness: 0.68,
    metalness: 0.05,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.85,
    roughness: 0.16,
    metalness: 0.72,
  });
  disposables?.push(bduMat, armorMat, trimMat, bootMat, skinMat, visorMat);

  // Sculpted Plate Carrier Torso (wider blast carrier for Heavy)
  const torsoShape = new THREE.Shape();
  torsoShape.moveTo(-0.22, -0.28);
  torsoShape.lineTo(0.22, -0.28);
  torsoShape.lineTo(0.26, 0.18);
  torsoShape.lineTo(0.15, 0.3);
  torsoShape.lineTo(-0.15, 0.3);
  torsoShape.lineTo(-0.26, 0.18);
  torsoShape.closePath();
  const torsoGeo = new THREE.ExtrudeGeometry(torsoShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelSize: 0.035,
    bevelThickness: 0.035,
    bevelSegments: 2,
  });
  torsoGeo.center();
  const bodyMesh = new THREE.Mesh(torsoGeo, armorMat);
  bodyMesh.position.set(0, 1.12, 0);
  if (isHeavy) {
    bodyMesh.scale.set(1.22, 1.06, 1.24);
  }
  group.add(bodyMesh);

  // Heavy Collar Armor / Sniper Draped Cloak Cowl
  if (isHeavy) {
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.19, 0.055, 8, 16, Math.PI * 1.4),
      trimMat,
    );
    collar.rotation.x = Math.PI / 2;
    collar.rotation.z = -0.65;
    collar.position.set(0, 1.42, 0);
    group.add(collar);
  } else if (isSniper) {
    const cloakPts = [
      new THREE.Vector2(0.32, -0.24),
      new THREE.Vector2(0.28, -0.02),
      new THREE.Vector2(0.2, 0.15),
      new THREE.Vector2(0.13, 0.23),
      new THREE.Vector2(0, 0.24),
    ];
    const cloak = new THREE.Mesh(
      new THREE.LatheGeometry(cloakPts, 14),
      bduMat,
    );
    cloak.position.set(0, 1.44, -0.02);
    group.add(cloak);
  }

  // Tactical Backpack + Role-Specific Gear
  const packGeo = new THREE.CapsuleGeometry(0.13, 0.24, 6, 10);
  const backpack = new THREE.Mesh(packGeo, trimMat);
  backpack.scale.set(isHeavy ? 1.45 : 1.15, isHeavy ? 1.15 : 1.0, 0.72);
  backpack.position.set(0, 1.12, -0.2);
  group.add(backpack);

  if (isHeavy) {
    // Twin drum ammo canisters on backpack
    [-0.14, 0.14].forEach((ox) => {
      const drum = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 0.28, 12),
        armorMat,
      );
      drum.position.set(ox, 1.12, -0.3);
      group.add(drum);
    });
  } else if (isBlue || archetype === 'assault') {
    // Comms Radio Whip Antenna + Strobe Beacon
    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.014, 0.44, 6),
      trimMat,
    );
    antenna.position.set(-0.12, 1.5, -0.22);
    group.add(antenna);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), visorMat);
    tip.position.set(-0.12, 1.72, -0.22);
    group.add(tip);
  }

  // Team IFF Chest Strip
  const chestStrip = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.028, 0.2, 4, 8),
    visorMat,
  );
  chestStrip.rotation.z = Math.PI / 2;
  chestStrip.position.set(0, 1.24, isHeavy ? 0.175 : 0.148);
  group.add(chestStrip);

  // Articulated Pelvis
  const pelvis = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.15, 0.12, 6, 10),
    bduMat,
  );
  pelvis.rotation.z = Math.PI / 2;
  pelvis.position.set(0, 0.82, 0);
  group.add(pelvis);

  // Articulated Legs (Thigh Capsule + Knee Pad + Calf + Boot)
  const buildLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.13, 0.8, 0);

    const thigh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.085, 0.28, 6, 10),
      bduMat,
    );
    thigh.position.set(0, -0.18, 0);
    legPivot.add(thigh);

    const kneePad = new THREE.Mesh(
      new THREE.SphereGeometry(isHeavy ? 0.092 : 0.075, 10, 8),
      armorMat,
    );
    kneePad.position.set(0, -0.37, 0.04);
    legPivot.add(kneePad);

    const calf = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.072, 0.27, 6, 10),
      bduMat,
    );
    calf.position.set(0, -0.54, -0.01);
    legPivot.add(calf);

    const boot = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.068, 0.11, 6, 10),
      bootMat,
    );
    boot.rotation.x = Math.PI / 2;
    boot.position.set(0, -0.73, 0.05);
    legPivot.add(boot);

    return legPivot;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  group.add(leftLeg, rightLeg);

  // Head + Role-Specific Helmet / Visor / Mask Styling
  const headMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.135, 14, 12),
    skinMat,
  );
  headMesh.position.set(0, 1.59, 0);
  group.add(headMesh);

  if (isSniper) {
    // Draped sniper hood + dual-lens NVG sniper optics
    const hoodPts = [
      new THREE.Vector2(0.17, -0.05),
      new THREE.Vector2(0.18, 0.04),
      new THREE.Vector2(0.16, 0.11),
      new THREE.Vector2(0.08, 0.16),
      new THREE.Vector2(0, 0.17),
    ];
    const hood = new THREE.Mesh(
      new THREE.LatheGeometry(hoodPts, 14),
      bduMat,
    );
    hood.position.set(0, 1.62, -0.015);
    group.add(hood);

    [-0.048, 0.048].forEach((gx) => {
      const tube = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.036, 0.08, 10),
        visorMat,
      );
      tube.rotation.x = Math.PI / 2;
      tube.position.set(gx, 1.61, 0.145);
      group.add(tube);
    });
  } else {
    const helmetPts = [
      new THREE.Vector2(0.158, -0.04),
      new THREE.Vector2(0.168, 0.02),
      new THREE.Vector2(0.155, 0.095),
      new THREE.Vector2(0.11, 0.148),
      new THREE.Vector2(0, 0.165),
    ];
    const helmet = new THREE.Mesh(
      new THREE.LatheGeometry(helmetPts, 16),
      isHeavy ? trimMat : armorMat,
    );
    helmet.position.set(0, 1.62, -0.01);
    if (isHeavy) helmet.scale.setScalar(1.08);
    group.add(helmet);

    const goggles = new THREE.Mesh(
      new THREE.CylinderGeometry(0.148, 0.148, isHeavy ? 0.095 : 0.075, 14, 1, false, -0.95, 1.9),
      visorMat,
    );
    goggles.position.set(0, 1.6, 0.012);
    group.add(goggles);

    if (isHeavy || isBreacher) {
      // Lower Ballistic Mandible / Armored Faceplate
      const mandible = new THREE.Mesh(
        new THREE.CylinderGeometry(0.145, 0.125, 0.1, 12, 1, false, -0.85, 1.7),
        trimMat,
      );
      mandible.position.set(0, 1.51, 0.02);
      group.add(mandible);
    }

    if (isBreacher) {
      // Helmet crest strobe beacon
      const crest = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.055, 0.16),
        visorMat,
      );
      crest.position.set(0, 1.77, 0);
      group.add(crest);
    }
  }

  // Articulated Arms + Heavy Pauldrons
  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * (isHeavy ? 0.31 : 0.27), 1.32, 0);

    const shoulder = new THREE.Mesh(
      new THREE.SphereGeometry(isHeavy ? 0.11 : 0.084, 10, 8),
      armorMat,
    );
    armPivot.add(shoulder);

    if (isHeavy || isBreacher) {
      const pauldron = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.125, 0.13, 10, 1, false, 0, Math.PI),
        trimMat,
      );
      pauldron.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      pauldron.position.set(side * 0.02, -0.02, 0);
      armPivot.add(pauldron);
    }

    const upperArm = new THREE.Mesh(
      new THREE.CapsuleGeometry(isHeavy ? 0.072 : 0.062, 0.22, 6, 10),
      bduMat,
    );
    upperArm.position.set(0, -0.14, 0.04);
    upperArm.rotation.x = -0.35;
    armPivot.add(upperArm);

    const forearm = new THREE.Mesh(
      new THREE.CapsuleGeometry(isHeavy ? 0.064 : 0.055, 0.2, 6, 10),
      bduMat,
    );
    forearm.position.set(-side * 0.06, -0.25, 0.22);
    forearm.rotation.x = -1.15;
    armPivot.add(forearm);

    const glove = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 8, 8),
      bootMat,
    );
    glove.position.set(-side * 0.1, -0.25, 0.36);
    armPivot.add(glove);

    return armPivot;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  group.add(leftArm, rightArm);

  // Weapon held in soldier hands
  const weaponSocket = new THREE.Group();
  const heldWeapon = buildProceduralWeapon(
    weaponId,
    loadout ?? {
      muzzle: isSniper ? 'muzzle_suppressor' : 'muzzle_flash_hider',
      barrel: isSniper ? 'barrel_heavy_long' : 'barrel_standard',
      optics: isSniper ? 'optics_acog_4x' : 'optics_red_dot',
      magazine: isHeavy ? 'mag_drum_50' : 'mag_standard_30',
      underbarrel: 'under_vertical_grip',
      stock: isSniper ? 'stock_heavy_sniper' : 'stock_standard',
      ammo: 'ammo_fmj',
    },
    true,
  );
  heldWeapon.root.rotation.y = Math.PI;
  heldWeapon.root.scale.setScalar(1.06);
  weaponSocket.add(heldWeapon.root);
  weaponSocket.position.set(0.08, 1.09, 0.38);
  group.add(weaponSocket);

  // Floating Role / Teammate Callsign Sprite (clear distinction without clutter)
  if (badgeLabel) {
    group.add(createSoldierBadgeSprite(team, badgeLabel, disposables));
  }

  disposables?.push(torsoGeo, packGeo);

  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  return {
    group,
    headMesh,
    bodyMesh,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    weaponSocket,
  };
}

export function buildReconDroneActor(
  id: string,
  team: 'red' | 'blue',
  callsign: string,
  x: number,
  y: number,
  z: number,
  disposables: Array<{ dispose: () => void }>,
): BotActor {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: team === 'red' ? 0x27272a : 0x1e3a8a,
    metalness: 0.78,
    roughness: 0.28,
  });
  const eyeMat = new THREE.MeshBasicMaterial({
    color: team === 'red' ? 0xef4444 : 0x38bdf8,
  });
  disposables.push(hullMat, eyeMat);

  const chassis = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.24, 0.16, 8),
    hullMat,
  );
  group.add(chassis);

  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), eyeMat);
  eye.position.set(0, -0.04, 0.26);
  group.add(eye);

  [
    [-0.42, 0.42],
    [0.42, 0.42],
    [-0.42, -0.42],
    [0.42, -0.42],
  ].forEach(([rx, rz]) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.56), hullMat);
    arm.position.set(rx * 0.5, 0.04, rz * 0.5);
    arm.lookAt(rx, 0.04, rz);
    group.add(arm);

    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.015, 12),
      eyeMat,
    );
    rotor.position.set(rx, 0.08, rz);
    group.add(rotor);
  });

  const badge = createSoldierBadgeSprite(team, `UAV · ${callsign}`, disposables);
  badge.position.set(0, 0.72, 0);
  group.add(badge);
  group.position.set(x, y, z);

  return {
    id,
    team,
    archetype: 'drone',
    roleLabel: ARCHETYPE_ROLE_LABELS.drone,
    callsign,
    weaponId: 'vx9',
    group,
    headMesh: eye,
    bodyMesh: chassis,
    hp: 70,
    maxHp: 70,
    alive: true,
    respawnTimer: 0,
    patrolCenter: new THREE.Vector3(x, y, z),
    patrolOffset: 10,
    patrolPhase: Math.random() * Math.PI * 2,
    fireCooldown: 0.9,
    hitFlashTimer: 0,
    aiState: 'patrol',
    ammoInMag: 999,
    maxMag: 999,
    reloadTimer: 0,
    underFireTimer: 0,
    flashTimer: 0,
    downedTimer: 0,
    stateTimer: 0,
    crouching: false,
    flankSide: Math.random() > 0.5 ? 1 : -1,
    coverTarget: null,
    lastKnownTargetPos: null,
    lastThreatDir: new THREE.Vector3(),
    isDrone: true,
  };
}

export function buildSculptedBot(
  id: string,
  team: 'red' | 'blue',
  archetype: BotArchetype,
  callsign: string,
  x: number,
  y: number,
  z: number,
  weaponId: string,
  disposables: Array<{ dispose: () => void }>,
): BotActor {
  if (archetype === 'drone') {
    return buildReconDroneActor(id, team, callsign, x, Math.max(3.6, y), z, disposables);
  }
  const roleLabel = ARCHETYPE_ROLE_LABELS[archetype];
  const badge =
    team === 'blue' ? `隊友 · ${callsign}` : `${roleLabel} · ${callsign}`;
  const rig = buildArticulatedSoldier(
    team,
    weaponId,
    undefined,
    disposables,
    archetype,
    badge,
  );
  rig.group.position.set(x, y, z);

  const maxHp =
    archetype === 'heavy'
      ? 165
      : archetype === 'breacher'
        ? 115
        : archetype === 'sniper'
          ? 85
          : team === 'blue'
            ? 140
            : 100;
  const maxMag = archetype === 'heavy' ? 60 : archetype === 'sniper' ? 5 : 24;

  return {
    id,
    team,
    archetype,
    roleLabel,
    callsign,
    weaponId,
    group: rig.group,
    headMesh: rig.headMesh,
    bodyMesh: rig.bodyMesh,
    leftLeg: rig.leftLeg,
    rightLeg: rig.rightLeg,
    leftArm: rig.leftArm,
    rightArm: rig.rightArm,
    hp: maxHp,
    maxHp,
    alive: true,
    respawnTimer: 0,
    patrolCenter: new THREE.Vector3(x, y, z),
    patrolOffset: archetype === 'sniper' ? 2.5 : 5 + Math.random() * 8,
    patrolPhase: Math.random() * Math.PI * 2,
    fireCooldown: 0.65 + Math.random() * 1.15,
    hitFlashTimer: 0,
    aiState: 'patrol',
    ammoInMag: maxMag,
    maxMag,
    reloadTimer: 0,
    underFireTimer: 0,
    flashTimer: 0,
    downedTimer: 0,
    stateTimer: 0,
    crouching: false,
    flankSide: Math.random() > 0.5 ? 1 : -1,
    coverTarget: null,
    lastKnownTargetPos: null,
    lastThreatDir: new THREE.Vector3(),
    isDrone: false,
  };
}

export function spawnSurvivalWave(
  waveNum: number,
  mapId: MapId,
  disposables: Array<{ dispose: () => void }>,
): BotActor[] {
  const count = Math.min(14, 5 + waveNum * 2);
  const pool: Array<{ arch: BotArchetype; w: string }> = [
    { arch: 'breacher', w: 'm870' },
    { arch: 'assault', w: 'mk18' },
    { arch: 'assault', w: 'ak105' },
    { arch: 'heavy', w: 'm249' },
    { arch: 'sniper', w: 'dmr762' },
  ];
  const spawned: BotActor[] = [];
  const baseZ = mapId === 'range' ? -105 : -135;
  for (let i = 0; i < count; i++) {
    const isDroneSlot = waveNum >= 2 && i === count - 1;
    const pick = isDroneSlot
      ? { arch: 'drone' as BotArchetype, w: 'vx9' }
      : pool[(i + waveNum) % pool.length];
    const x = -65 + (i % 7) * 21 + (Math.random() - 0.5) * 8;
    const z = baseZ - Math.floor(i / 7) * 34 - Math.random() * 20;
    const groundY = getTerrainHeight(mapId, x, z);
    const bot = buildSculptedBot(
      `wave_${waveNum}_${i}`,
      'red',
      pick.arch,
      `W${waveNum}-${i + 1}`,
      x,
      pick.arch === 'drone' ? groundY + 4.5 : groundY,
      z,
      pick.w,
      disposables,
    );
    bot.hp = Math.round(bot.hp * (1 + (waveNum - 1) * 0.14));
    bot.maxHp = bot.hp;
    spawned.push(bot);
  }
  return spawned;
}

export function buildMapScene(
  mapId: MapId,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  squadSize = 4,
): BuiltMapScene {
  const mapGroup = new THREE.Group();
  const colliders: StaticCollider[] = [];
  const dynamicProps: DynamicProp[] = [];
  const bots: BotActor[] = [];
  const ammoCrates: AmmoCrate[] = [];
  const dominationZones: BuiltMapScene['dominationZones'] = [];
  const bombSites: BuiltMapScene['bombSites'] = [];
  const coverNodes: THREE.Vector3[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const registerBox = (
    mesh: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    surface: StaticCollider['surface'],
    extra?: Partial<StaticCollider>,
  ) => {
    mesh.updateMatrixWorld(true);
    const pos = new THREE.Vector3();
    mesh.getWorldPosition(pos);
    const box = new THREE.Box3().setFromCenterAndSize(
      pos,
      new THREE.Vector3(w, h, d),
    );
    colliders.push({ box, surface, mesh, ...extra });
  };

  // Calibrated PBR materials
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x525e6e,
    roughness: 0.86,
    metalness: 0.08,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xa16227,
    roughness: 0.82,
    metalness: 0.05,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0x6b3f17,
    roughness: 0.88,
    metalness: 0.04,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    roughness: 0.08,
    metalness: 0.05,
    transparent: true,
    opacity: isSoftwareGl ? 0.38 : 0.46,
    transmission: isSoftwareGl ? 0 : 0.55,
    ior: 1.5,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.3,
    metalness: 0.86,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.42,
    metalness: 0.55,
  });
  const crateMat = new THREE.MeshStandardMaterial({
    color: 0xb47b44,
    roughness: 0.85,
    metalness: 0.05,
  });
  const ammoMat = new THREE.MeshStandardMaterial({
    color: 0x065f46,
    roughness: 0.55,
    metalness: 0.35,
  });
  const ammoGlowMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  disposables.push(
    concreteMat,
    woodMat,
    darkWoodMat,
    glassMat,
    steelMat,
    barrelMat,
    crateMat,
    ammoMat,
    ammoGlowMat,
  );

  const sharedBarrelGeo = createBarrelGeometry();
  disposables.push(sharedBarrelGeo);

  const getHeightAt = (x: number, z: number) => getTerrainHeight(mapId, x, z);

  const createTerrainMesh = (
    width: number,
    depth: number,
    centerX: number,
    centerZ: number,
    lowHex: number,
    midHex: number,
    highHex: number,
    mapTex: THREE.CanvasTexture,
    roughness: number,
    metalness: number,
    segs = 96,
  ) => {
    const geo = new THREE.PlaneGeometry(width, depth, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cLow = new THREE.Color(lowHex);
    const cMid = new THREE.Color(midHex);
    const cHigh = new THREE.Color(highHex);
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const wx = vx + centerX;
      const wz = vz + centerZ;
      const h = getTerrainHeight(mapId, wx, wz);
      pos.setY(i, h);

      if (h < 0) {
        const t = Math.min(1, Math.abs(h) / 3.2);
        cTmp.copy(cMid).lerp(cLow, t);
      } else {
        const t = Math.min(1, h / 7.5);
        cTmp.copy(cMid).lerp(cHigh, t);
      }
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: mapTex,
      vertexColors: true,
      roughness,
      metalness,
    });
    disposables.push(geo, mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(centerX, 0, centerZ);
    mesh.receiveShadow = true;
    mapGroup.add(mesh);
    return mesh;
  };

  const sandbagMat = new THREE.MeshStandardMaterial({
    color: 0x9b8662,
    roughness: 0.92,
    metalness: 0.04,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x6b6761,
    roughness: 0.94,
    metalness: 0.05,
  });
  const vehicleArmorMat = new THREE.MeshStandardMaterial({
    color: 0x3b444b,
    roughness: 0.56,
    metalness: 0.44,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x15181c,
    roughness: 0.85,
    metalness: 0.08,
  });
  disposables.push(sandbagMat, rockMat, vehicleArmorMat, tireMat);

  const addPhysicsBarrel = (x: number, z: number, idx: number) => {
    const groundY = getHeightAt(x, z);
    const barrelGroup = new THREE.Group();
    const body = new THREE.Mesh(sharedBarrelGeo, barrelMat);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10),
      steelMat,
    );
    cap.position.set(0.16, 0.58, 0.1);
    barrelGroup.add(body, cap);
    barrelGroup.position.set(x, groundY + 0.575, z);
    barrelGroup.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    mapGroup.add(barrelGroup);
    dynamicProps.push({
      id: `barrel_${idx}`,
      mesh: barrelGroup,
      surface: 'barrel',
      halfExtents: new THREE.Vector3(0.44, 0.58, 0.44),
      velocity: new THREE.Vector3(),
      angularVel: new THREE.Vector3(),
      mass: 24,
      floorY: groundY + 0.575,
      hp: 45,
    });
  };

  const addPhysicsCrate = (x: number, z: number, idx: number) => {
    const groundY = getHeightAt(x, z);
    const crateGroup = new THREE.Group();
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.92), crateMat);
    const trimTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.12, 1.0),
      darkWoodMat,
    );
    trimTop.position.y = 0.42;
    const trimBot = trimTop.clone();
    trimBot.position.y = -0.42;
    const brace = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.15, 0.98),
      darkWoodMat,
    );
    brace.rotation.z = 0.72;
    crateGroup.add(core, trimTop, trimBot, brace);
    crateGroup.position.set(x, groundY + 0.48, z);
    crateGroup.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    mapGroup.add(crateGroup);
    dynamicProps.push({
      id: `crate_${idx}`,
      mesh: crateGroup,
      surface: 'crate',
      halfExtents: new THREE.Vector3(0.5, 0.48, 0.5),
      velocity: new THREE.Vector3(),
      angularVel: new THREE.Vector3(),
      mass: 16,
      floorY: groundY + 0.48,
      hp: 60,
    });
  };

  const addJerseyBarrier = (
    x: number,
    z: number,
    length: number,
    rotY = 0,
  ) => {
    const h = getHeightAt(x, z);
    const geo = createJerseyBarrierGeometry(length);
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, concreteMat);
    mesh.position.set(x, h - 0.1, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mapGroup.add(mesh);
    const isRot = Math.abs(Math.sin(rotY)) > 0.5;
    colliders.push({
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(x, h + 0.42, z),
        new THREE.Vector3(isRot ? length : 0.75, 0.96, isRot ? 0.75 : length),
      ),
      surface: 'concrete',
      mesh,
    });
    coverNodes.push(
      new THREE.Vector3(x, getHeightAt(x, z - (isRot ? 1.6 : 0.5)), z - (isRot ? 1.6 : 0.5)),
      new THREE.Vector3(x, getHeightAt(x, z + (isRot ? 1.6 : 0.5)), z + (isRot ? 1.6 : 0.5)),
    );
  };

  const addSandbagWall = (
    x: number,
    z: number,
    length = 4.6,
    rotY = 0,
  ) => {
    const h = getHeightAt(x, z);
    const g = new THREE.Group();
    const bagGeo = new THREE.CapsuleGeometry(0.18, 0.58, 4, 8);
    bagGeo.rotateZ(Math.PI / 2);
    disposables.push(bagGeo);
    const cols = Math.max(3, Math.round(length / 0.85));
    for (let row = 0; row < 3; row++) {
      const yOff = 0.16 + row * 0.3;
      const stagger = (row % 2) * 0.25;
      for (let c = 0; c < cols; c++) {
        const bx = -length * 0.5 + 0.45 + c * (length / cols) + stagger;
        const bag = new THREE.Mesh(bagGeo, sandbagMat);
        bag.position.set(bx, yOff, (c % 2 === 0 ? 0.12 : -0.12));
        g.add(bag);
      }
    }
    g.position.set(x, h - 0.08, z);
    g.rotation.y = rotY;
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    mapGroup.add(g);
    const isRot = Math.abs(Math.sin(rotY)) > 0.5;
    colliders.push({
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(x, h + 0.45, z),
        new THREE.Vector3(isRot ? 0.72 : length, 1.02, isRot ? length : 0.72),
      ),
      surface: 'concrete',
      mesh: g,
    });
    coverNodes.push(
      new THREE.Vector3(x + (isRot ? 1.5 : 0), h, z + (isRot ? 0 : 1.5)),
      new THREE.Vector3(x - (isRot ? 1.5 : 0), h, z - (isRot ? 0 : 1.5)),
    );
  };

  const addBoulderCluster = (x: number, z: number, radius = 2.1) => {
    const h = getHeightAt(x, z);
    const g = new THREE.Group();
    const mainGeo = new THREE.DodecahedronGeometry(radius, 1);
    const pos = mainGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const n =
        1 +
        Math.sin(pos.getX(i) * 1.9 + pos.getZ(i) * 1.3) * 0.18;
      pos.setXYZ(i, pos.getX(i) * n, pos.getY(i) * 0.82 * n, pos.getZ(i) * n);
    }
    mainGeo.computeVertexNormals();
    disposables.push(mainGeo);

    const mainRock = new THREE.Mesh(mainGeo, rockMat);
    mainRock.position.y = radius * 0.55;
    const subRock = new THREE.Mesh(mainGeo, rockMat);
    subRock.scale.set(0.58, 0.52, 0.62);
    subRock.position.set(radius * 0.68, radius * 0.3, radius * 0.35);
    g.add(mainRock, subRock);
    g.position.set(x, h - 0.25, z);
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    mapGroup.add(g);
    colliders.push({
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(x, h + radius * 0.55, z),
        new THREE.Vector3(radius * 1.9, radius * 1.45, radius * 1.85),
      ),
      surface: 'concrete',
      mesh: g,
    });
    coverNodes.push(
      new THREE.Vector3(x - radius - 1.3, h, z),
      new THREE.Vector3(x + radius + 1.3, h, z),
      new THREE.Vector3(x, h, z + radius + 1.3),
    );
  };

  const addTacticalVehicle = (
    x: number,
    z: number,
    rotY = 0,
    hullColor = 0x3f4940,
  ) => {
    const h = getHeightAt(x, z);
    const g = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({
      color: hullColor,
      roughness: 0.58,
      metalness: 0.35,
    });
    disposables.push(hullMat);

    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 1.05, 5.1),
      hullMat,
    );
    chassis.position.set(0, 0.92, 0);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.92, 2.55), hullMat);
    cab.position.set(0, 1.78, -0.35);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 1.35), hullMat);
    hood.position.set(0, 1.48, 1.55);
    hood.rotation.x = 0.14;
    const windshield = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 0.48, 0.1),
      glassMat,
    );
    windshield.position.set(0, 1.82, 0.94);
    windshield.rotation.x = -0.22;
    const bumper = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.34, 0.35),
      vehicleArmorMat,
    );
    bumper.position.set(0, 0.65, 2.6);

    const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.36, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    disposables.push(wheelGeo);
    [
      [-1.12, 1.58],
      [1.12, 1.58],
      [-1.12, -1.58],
      [1.12, -1.58],
    ].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.position.set(wx, 0.48, wz);
      g.add(w);
    });

    g.add(chassis, cab, hood, windshield, bumper);
    g.position.set(x, h - 0.08, z);
    g.rotation.y = rotY;
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    mapGroup.add(g);

    const isRot = Math.abs(Math.sin(rotY)) > 0.5;
    colliders.push({
      box: new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(x, h + 1.12, z),
        new THREE.Vector3(isRot ? 5.2 : 2.5, 2.25, isRot ? 2.5 : 5.2),
      ),
      surface: 'steel',
      mesh: g,
    });
    coverNodes.push(
      new THREE.Vector3(x + (isRot ? 0 : 2.1), h, z + (isRot ? 2.1 : 0)),
      new THREE.Vector3(x - (isRot ? 0 : 2.1), h, z - (isRot ? 2.1 : 0)),
    );
  };

  const addBunkerWall = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    surface: StaticCollider['surface'] = 'concrete',
  ) => {
    const gy = getHeightAt(x, z);
    const embed = 1.1;
    const totalH = h + embed;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, totalH, d),
      surface === 'steel' ? steelMat : concreteMat,
    );
    mesh.position.set(x, gy + totalH * 0.5 - embed, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mapGroup.add(mesh);
    registerBox(mesh, w, totalH, d, surface);
    coverNodes.push(
      new THREE.Vector3(x - w * 0.5 - 1.5, getHeightAt(x - w * 0.5 - 1.5, z), z),
      new THREE.Vector3(x + w * 0.5 + 1.5, getHeightAt(x + w * 0.5 + 1.5, z), z),
      new THREE.Vector3(x, getHeightAt(x, z + d * 0.5 + 1.5), z + d * 0.5 + 1.5),
    );
  };

  const addBombSite = (id: 'A' | 'B', x: number, z: number) => {
    const h = getHeightAt(x, z);
    const n = getTerrainSlopeNormal(mapId, x, z);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.1, 28), mat);
    ring.rotation.x = -Math.PI / 2;
    const alignQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(n.nx, n.ny, n.nz),
    );
    ring.quaternion.premultiply(alignQuat);
    ring.position.set(x, h + 0.14, z);
    mapGroup.add(ring);
    const beacon = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.75, 0.65),
      new THREE.MeshStandardMaterial({
        color: 0x991b1b,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.35,
      }),
    );
    beacon.position.set(x, h + 0.38, z);
    mapGroup.add(beacon);
    bombSites.push({ id, position: new THREE.Vector3(x, h, z), ring });
  };

  const addAmmoSupplyCrate = (
    id: string,
    x: number,
    yOverride: number | null,
    z: number,
  ) => {
    const y = yOverride !== null ? yOverride : getHeightAt(x, z);
    const g = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.48, 0.68),
      ammoMat,
    );
    base.position.y = 0.24;
    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.1, 0.72),
      steelMat,
    );
    lid.position.y = 0.51;
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.08, 0.7),
      ammoGlowMat,
    );
    strip.position.y = 0.36;
    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      ammoGlowMat,
    );
    beacon.position.y = 1.05;
    g.add(base, lid, strip, beacon);
    g.position.set(x, y, z);
    mapGroup.add(g);
    ammoCrates.push({ id, group: g, position: new THREE.Vector3(x, y, z), cooldown: 0 });
  };

  const addWindVane = (x: number, z: number) => {
    const h = getHeightAt(x, z);
    const wv = new THREE.Group();
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.07, 6.2, 10),
      steelMat,
    );
    pole.position.y = 3.1;
    const sockPts = [
      new THREE.Vector2(0.28, 0),
      new THREE.Vector2(0.22, 0.6),
      new THREE.Vector2(0.14, 1.45),
    ];
    const sockGeo = new THREE.LatheGeometry(sockPts, 10);
    sockGeo.rotateZ(-Math.PI / 2);
    const sock = new THREE.Mesh(
      sockGeo,
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6 }),
    );
    sock.position.set(0.15, 5.9, 0);
    wv.add(pole, sock);
    wv.position.set(x, h, z);
    mapGroup.add(wv);
    return wv;
  };

  const addDominationZone = (
    id: 'A' | 'B' | 'C',
    x: number,
    z: number,
    colorHex: number,
    radius = 3.3,
  ) => {
    const h = getHeightAt(x, z);
    const n = getTerrainSlopeNormal(mapId, x, z);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius, radius + 0.55, 32), mat);
    ring.rotation.x = -Math.PI / 2;
    const alignQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(n.nx, n.ny, n.nz),
    );
    ring.quaternion.premultiply(alignQuat);
    ring.position.set(x, h + 0.14, z);
    mapGroup.add(ring);
    dominationZones.push({
      id,
      position: new THREE.Vector3(x, h, z),
      ring,
    });
  };

  const placeBot = (
    id: string,
    team: 'red' | 'blue',
    archetype: BotArchetype,
    callsign: string,
    x: number,
    z: number,
    weaponId: string,
    yOffset = 0,
  ) => {
    const gy = getHeightAt(x, z);
    const y = archetype === 'drone' ? gy + 4.5 + yOffset : gy + yOffset;
    bots.push(buildSculptedBot(id, team, archetype, callsign, x, y, z, weaponId, disposables));
  };

  // =========================================================================
  // MAP 1: BALLISTICS PROVING GROUND (420m Undulating Valley + Full Range)
  // =========================================================================
  if (mapId === 'range') {
    const groundTex = createSmoothGroundTexture(
      '#b8c2cc',
      '#ccd6e0',
      '#8f9ba8',
      48,
    );
    groundTex.anisotropy = maxAnisotropy;
    disposables.push(groundTex);

    createTerrainMesh(
      960,
      960,
      0,
      -190,
      0x2b3440,
      0x3a4654,
      0x52604c,
      groundTex,
      0.9,
      0.04,
      104,
    );

    const windVane = addWindVane(24, -22);

    // Raised concrete shooting deck (top at y = 0.22)
    const bayFloor = new THREE.Mesh(
      new THREE.BoxGeometry(56, 0.35, 18),
      concreteMat,
    );
    bayFloor.position.set(0, 0.05, 4);
    bayFloor.receiveShadow = true;
    mapGroup.add(bayFloor);

    // Shooting Bay Canopy Pillars + Roof
    [-22, -7, 7, 22].forEach((px) => {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.22, 4.2, 10),
        steelMat,
      );
      col.position.set(px, 2.2, 10);
      mapGroup.add(col);
    });
    const canopyRoof = new THREE.Mesh(
      new THREE.BoxGeometry(54, 0.24, 10),
      steelMat,
    );
    canopyRoof.position.set(0, 4.3, 6);
    canopyRoof.castShadow = true;
    mapGroup.add(canopyRoof);

    // Firing line barriers & sandbags
    addJerseyBarrier(-14, -3.5, 8, Math.PI / 2);
    addJerseyBarrier(14, -3.5, 8, Math.PI / 2);
    addSandbagWall(-4, -5.2, 4.5, 0);
    addSandbagWall(6, -5.2, 4.5, 0);

    // Mid-range tactical cover & hills obstacles
    addTacticalVehicle(-24, -58, 0.5, 0x475569);
    addTacticalVehicle(28, -92, -0.45, 0x3f4e3c);
    addSandbagWall(-16, -34, 5.2, 0.15);
    addSandbagWall(18, -42, 5.2, -0.15);
    addBoulderCluster(-34, -75, 2.6);
    addBoulderCluster(36, -125, 3.0);
    addBunkerWall(-28, -148, 8, 2.4, 2.2);
    addBunkerWall(26, -182, 8, 2.6, 2.2);

    // Sculpted earthen berms framing the 400m valley
    const bermMat = new THREE.MeshStandardMaterial({
      color: 0x3b4437,
      roughness: 0.94,
    });
    disposables.push(bermMat);

    const backBermGeo = createSculptedMesaGeometry(125, 165, 32);
    const backBerm = new THREE.Mesh(backBermGeo, bermMat);
    backBerm.position.set(0, 14, -440);
    mapGroup.add(backBerm);

    [-135, 135].forEach((bx) => {
      for (let z = -20; z >= -400; z -= 72) {
        const ridge = new THREE.Mesh(
          createSculptedMesaGeometry(18, 32, 18),
          bermMat,
        );
        ridge.position.set(bx + (Math.random() - 0.5) * 14, 8, z);
        mapGroup.add(ridge);
      }
    });

    // 25m to 380m Precision Steel Targets grounded on undulating hills
    const targetTex = createTargetFaceTexture();
    targetTex.anisotropy = maxAnisotropy;
    disposables.push(targetTex);
    const targetMat = new THREE.MeshStandardMaterial({
      map: targetTex,
      roughness: 0.45,
    });
    disposables.push(targetMat);

    const distances = [25, 50, 100, 150, 200, 250, 300, 380];
    distances.forEach((dist, idx) => {
      const xPos = -28 + idx * 8;
      const zPos = -dist;
      const gy = getHeightAt(xPos, zPos);

      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, 2.4, 8),
        steelMat,
      );
      post.position.set(xPos, gy + 1.0, zPos);
      mapGroup.add(post);

      const plate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 0.95, 0.14, 24),
        targetMat,
      );
      plate.rotation.x = Math.PI / 2;
      plate.position.set(xPos, gy + 1.9, zPos);
      plate.castShadow = true;
      mapGroup.add(plate);
      registerBox(plate, 1.9, 1.9, 0.22, 'target', {
        distanceLabel: dist,
        isRangeTarget: true,
      });

      const signTex = createDistanceSignTexture(`${dist}m`);
      disposables.push(signTex);
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, 0.78, 0.08),
        new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 }),
      );
      sign.position.set(xPos, gy + 3.35, zPos);
      mapGroup.add(sign);
    });

    // Penetration & Ricochet Testing Station
    const wHy = getHeightAt(-14, -24);
    const woodWall = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 2.6, 0.12),
      woodMat,
    );
    woodWall.position.set(-14, wHy + 1.3, -24);
    woodWall.castShadow = true;
    mapGroup.add(woodWall);
    registerBox(woodWall, 4.4, 2.6, 0.12, 'wood', {
      destructible: true,
      hp: 140,
      maxHp: 140,
    });

    const wTy = getHeightAt(-14, -29);
    const woodTarget = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.85, 0.14, 20),
      targetMat,
    );
    woodTarget.rotation.x = Math.PI / 2;
    woodTarget.position.set(-14, wTy + 1.5, -29);
    mapGroup.add(woodTarget);
    registerBox(woodTarget, 1.7, 1.7, 0.2, 'target', {
      distanceLabel: 29,
      isRangeTarget: true,
    });

    const gHy = getHeightAt(-6, -24);
    const glassWall = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 2.6, 0.1),
      glassMat,
    );
    glassWall.position.set(-6, gHy + 1.3, -24);
    mapGroup.add(glassWall);
    registerBox(glassWall, 4.4, 2.6, 0.1, 'glass', {
      destructible: true,
      hp: 55,
      maxHp: 55,
    });

    const gTy = getHeightAt(-6, -29);
    const glassTarget = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.85, 0.14, 20),
      targetMat,
    );
    glassTarget.rotation.x = Math.PI / 2;
    glassTarget.position.set(-6, gTy + 1.5, -29);
    mapGroup.add(glassTarget);
    registerBox(glassTarget, 1.7, 1.7, 0.2, 'target', {
      distanceLabel: 29,
      isRangeTarget: true,
    });

    const sHy = getHeightAt(4, -24);
    const steelWall = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 2.6, 0.26),
      steelMat,
    );
    steelWall.position.set(4, sHy + 1.3, -24);
    steelWall.castShadow = true;
    mapGroup.add(steelWall);
    registerBox(steelWall, 4.4, 2.6, 0.26, 'steel');

    addJerseyBarrier(13, -24, 5.2, Math.PI / 2);

    // Dynamic Physics Props (Explosive Barrels & Crates)
    addPhysicsBarrel(-10, -15, 1);
    addPhysicsBarrel(-8.2, -16, 2);
    addPhysicsCrate(2.5, -15, 3);
    addPhysicsCrate(4.0, -15.8, 4);
    addPhysicsBarrel(11, -15.5, 5);
    addPhysicsCrate(18, -16, 6);
    addPhysicsBarrel(-22, -62, 7);
    addPhysicsBarrel(24, -88, 8);

    // Ammo Supply Crates at Shooting Bay & Downrange
    addAmmoSupplyCrate('range_ammo_1', -18, 0.22, 2);
    addAmmoSupplyCrate('range_ammo_2', 18, 0.22, 2);
    addAmmoSupplyCrate('range_ammo_3', 0, null, -78);

    // Practice Enemy Targets across undulating terrain + Drone + Ally
    placeBot('r_b1', 'red', 'breacher', '40m', -14, -40, 'm870');
    placeBot('r_b2', 'red', 'assault', '75m', 4, -75, 'mk18');
    placeBot('r_b3', 'red', 'heavy', '125m', 18, -125, 'm249');
    placeBot('r_b4', 'red', 'assault', '185m', -10, -185, 'dmr762');
    placeBot('r_b5', 'red', 'sniper', '245m', 10, -245, 'awm338');
    placeBot('r_b6', 'red', 'sniper', '315m', -16, -315, 'm82a1');
    placeBot('r_d1', 'red', 'drone', 'UAV-01', -2, -62, 'vx9');
    if (squadSize > 0) {
      bots.push(buildSculptedBot('r_ally1', 'blue', 'ally_support', 'ALPHA', -6, 0.22, 2, 'mk18', disposables));
    }
    bots.forEach((b) => mapGroup.add(b.group));

    return {
      mapGroup,
      colliders,
      dynamicProps,
      bots,
      ammoCrates,
      windVane,
      dominationZones,
      bombSites,
      coverNodes,
      snowSystem: null,
      playerSpawn: new THREE.Vector3(0, 1.95, 4),
      getHeightAt,
      disposables,
    };
  }

  // =========================================================================
  // MAP 2: CONTAINER PORT (340m Multi-Tier Harbor + Drydock & Elevated Pier)
  // =========================================================================
  if (mapId === 'port') {
    const ocean = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400),
      new THREE.MeshStandardMaterial({
        color: 0x0a253a,
        roughness: 0.22,
        metalness: 0.68,
      }),
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(0, -3.4, -140);
    mapGroup.add(ocean);

    const pierTex = createSmoothGroundTexture(
      '#aeb8c4',
      '#c1ccd8',
      '#7b8694',
      42,
    );
    pierTex.anisotropy = maxAnisotropy;
    disposables.push(pierTex);

    // Undulating harbor apron + sunken drydock basin + elevated north terminal tier
    createTerrainMesh(
      340,
      360,
      0,
      -135,
      0x1e293b,
      0x2f3a47,
      0x435163,
      pierTex,
      0.86,
      0.08,
      96,
    );

    const windVane = addWindVane(36, -24);

    // Sculpted Docked Cargo Ship alongside Left Harbor Edge
    const shipHullShape = new THREE.Shape();
    shipHullShape.moveTo(-14, -95);
    shipHullShape.lineTo(14, -95);
    shipHullShape.lineTo(16, 65);
    shipHullShape.lineTo(0, 102);
    shipHullShape.lineTo(-16, 65);
    shipHullShape.closePath();
    const hullGeo = new THREE.ExtrudeGeometry(shipHullShape, {
      depth: 11,
      bevelEnabled: true,
      bevelSize: 0.8,
      bevelThickness: 0.8,
    });
    hullGeo.rotateX(Math.PI / 2);
    const shipHull = new THREE.Mesh(
      hullGeo,
      new THREE.MeshStandardMaterial({
        color: 0x7f1d1d,
        roughness: 0.55,
        metalness: 0.35,
      }),
    );
    shipHull.position.set(-185, 6.5, -135);
    mapGroup.add(shipHull);

    const shipBridge = new THREE.Mesh(
      new THREE.BoxGeometry(22, 16, 18),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 }),
    );
    shipBridge.position.set(-185, 14, -205);
    mapGroup.add(shipBridge);

    // 3 Giant Harbor Gantry Cranes
    const craneMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.45,
      metalness: 0.62,
    });
    disposables.push(craneMat);
    [-68, -148, -228].forEach((cz) => {
      const crane = new THREE.Group();
      const legFL = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 0.9, 30, 8),
        craneMat,
      );
      legFL.position.set(-14, 15, -7);
      const legFR = legFL.clone();
      legFR.position.set(14, 15, -7);
      const legBL = legFL.clone();
      legBL.position.set(-14, 15, 7);
      const legBR = legFL.clone();
      legBR.position.set(14, 15, 7);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(62, 2.2, 3.6), craneMat);
      boom.position.set(-12, 30, 0);
      crane.add(legFL, legFR, legBL, legBR, boom);
      crane.position.set(-132, 0, cz);
      mapGroup.add(crane);
    });

    const containerPalette = [
      ['#b91c1c', '#f59e0b'],
      ['#1d4ed8', '#e2e8f0'],
      ['#047857', '#fcd34d'],
      ['#475569', '#38bdf8'],
    ];

    const addShippingContainer = (
      cx: number,
      tierY: number,
      cz: number,
      colorIdx: number,
      rotated: boolean,
    ) => {
      const gy = getHeightAt(cx, cz);
      const cy = gy + tierY;
      const [base, stripe] =
        containerPalette[colorIdx % containerPalette.length];
      const tex = createContainerTexture(base, stripe);
      tex.anisotropy = maxAnisotropy;
      disposables.push(tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.48,
        metalness: 0.52,
      });
      disposables.push(mat);

      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.1, 6.4), mat);
      g.add(body);
      const postGeo = new THREE.BoxGeometry(0.18, 3.16, 0.18);
      [
        [-1.26, -3.14],
        [1.26, -3.14],
        [-1.26, 3.14],
        [1.26, 3.14],
      ].forEach(([px, pz]) => {
        const post = new THREE.Mesh(postGeo, steelMat);
        post.position.set(px, 0, pz);
        g.add(post);
      });
      g.position.set(cx, cy - 0.15, cz);
      if (rotated) g.rotation.y = Math.PI / 2;
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      mapGroup.add(g);
      registerBox(
        body,
        rotated ? 6.4 : 2.6,
        3.1,
        rotated ? 2.6 : 6.4,
        'steel',
      );
      coverNodes.push(
        new THREE.Vector3(cx + (rotated ? 0 : 2.2), gy, cz + (rotated ? 2.2 : 0)),
        new THREE.Vector3(cx - (rotated ? 0 : 2.2), gy, cz - (rotated ? 2.2 : 0)),
      );
    };

    const layout: Array<[number, number, number, number, boolean]> = [
      // South Yard & Spawn Cover
      [-28, 1.45, -18, 0, false],
      [-28, 4.35, -18, 1, false],
      [28, 1.45, -22, 2, true],
      [-8, 1.45, -34, 3, true],
      [16, 1.45, -42, 0, false],
      // Central Drydock & Cargo Yard
      [-64, 1.45, -64, 1, false],
      [-64, 4.35, -64, 2, false],
      [-22, 1.45, -66, 2, true],
      [22, 1.45, -68, 3, false],
      [22, 4.35, -68, 0, false],
      [62, 1.45, -66, 1, true],
      [0, 1.45, -92, 0, true],
      [-42, 1.45, -108, 3, false],
      [42, 1.45, -110, 2, false],
      // North Terminal & Elevated Pier
      [-68, 1.45, -148, 0, true],
      [-18, 1.45, -146, 1, false],
      [-18, 4.35, -146, 3, false],
      [24, 1.45, -152, 2, true],
      [68, 1.45, -144, 0, false],
      [-34, 1.45, -196, 1, true],
      [34, 1.45, -204, 2, false],
      [0, 1.45, -230, 3, true],
    ];
    layout.forEach(([x, y, z, c, r]) => addShippingContainer(x, y, z, c, r));

    // Dense Tactical Cover: Jersey Barriers, Sandbags, Trucks, Bunkers & Destructibles
    addJerseyBarrier(-10, -14, 6.5, Math.PI / 2);
    addJerseyBarrier(10, -14, 6.5, Math.PI / 2);
    addJerseyBarrier(-26, -78, 8, 0);
    addJerseyBarrier(26, -78, 8, 0);
    addJerseyBarrier(0, -172, 10, Math.PI / 2);
    addSandbagWall(-16, -24, 4.8, 0.25);
    addSandbagWall(16, -26, 4.8, -0.25);
    addSandbagWall(-48, -94, 5.2, 0.4);
    addSandbagWall(48, -96, 5.2, -0.4);
    addTacticalVehicle(-14, -52, 0.85, 0x3b4856);
    addTacticalVehicle(36, -84, -0.7, 0x475569);
    addTacticalVehicle(-24, -174, 1.3, 0x2b3644);
    addBunkerWall(68, -96, 9, 3.2, 4, 'concrete');
    addBunkerWall(-78, -114, 7, 3.0, 5, 'steel');

    [
      [-12, -48, true],
      [12, -52, false],
      [-24, -118, true],
      [24, -122, true],
      [0, -138, true],
    ].forEach(([wx, wz, rot]) => {
      const w = rot ? 4.8 : 0.25;
      const d = rot ? 0.25 : 4.8;
      const gy = getHeightAt(Number(wx), Number(wz));
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 2.3, d), woodMat);
      mesh.position.set(Number(wx), gy + 1.05, Number(wz));
      mesh.castShadow = true;
      mapGroup.add(mesh);
      registerBox(mesh, w, 2.3, d, 'wood', {
        destructible: true,
        hp: 95,
        maxHp: 95,
      });
    });

    const gBootH = getHeightAt(0, -24);
    const securityBooth = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 2.3, 0.14),
      glassMat,
    );
    securityBooth.position.set(0, gBootH + 1.15, -24);
    mapGroup.add(securityBooth);
    registerBox(securityBooth, 5.6, 2.3, 0.14, 'glass', {
      destructible: true,
      hp: 35,
      maxHp: 35,
    });

    // Physics Barrels & Crates across Port
    addPhysicsBarrel(-8, -12, 1);
    addPhysicsBarrel(8, -16, 2);
    addPhysicsCrate(-14, -36, 3);
    addPhysicsCrate(12, -56, 4);
    addPhysicsBarrel(2, -76, 5);
    addPhysicsCrate(-22, -96, 6);
    addPhysicsBarrel(20, -124, 7);
    addPhysicsBarrel(-46, -86, 8);
    addPhysicsBarrel(44, -142, 9);
    addPhysicsCrate(0, -182, 10);

    // Ammo Supply Crates
    addAmmoSupplyCrate('port_ammo_1', -20, null, -10);
    addAmmoSupplyCrate('port_ammo_2', 0, null, -82);
    addAmmoSupplyCrate('port_ammo_3', 28, null, -148);

    // Bomb Sites & Domination Zones
    addBombSite('A', -38, -104);
    addBombSite('B', 36, -156);
    addDominationZone('A', -38, -52, 0x38bdf8, 3.4);
    addDominationZone('B', 0, -96, 0x38bdf8, 3.6);
    addDominationZone('C', 38, -164, 0x38bdf8, 3.4);

    // Enemy & Ally Squads grounded to terrain
    placeBot('p_r1', 'red', 'assault', 'K-01', -24, -48, 'vx9');
    placeBot('p_r2', 'red', 'assault', 'K-02', 12, -56, 'mk18');
    placeBot('p_r3', 'red', 'breacher', 'B-03', -52, -94, 'm870');
    placeBot('p_r4', 'red', 'breacher', 'B-04', 28, -98, 'm1014');
    placeBot('p_r5', 'red', 'heavy', 'H-05', -8, -132, 'm249');
    placeBot('p_r6', 'red', 'assault', 'K-06', 48, -148, 'ak105');
    placeBot('p_r7', 'red', 'sniper', 'S-07', -30, -196, 'scar_h');
    placeBot('p_r8', 'red', 'heavy', 'H-08', 18, -214, 'm249');
    placeBot('p_d8', 'red', 'drone', 'UAV-08', 6, -112, 'vx9');

    const allies = [
      { id: 'p_b1', arch: 'ally_pointman' as const, cs: 'ALPHA', x: -14, z: -10, w: 'mk18' },
      { id: 'p_b2', arch: 'ally_support' as const, cs: 'BRAVO', x: 16, z: -14, w: 'm249' },
      { id: 'p_b3', arch: 'ally_pointman' as const, cs: 'CHARLIE', x: -4, z: -28, w: 'm1014' },
      { id: 'p_b4', arch: 'ally_support' as const, cs: 'DELTA', x: 22, z: -32, w: 'ak105' },
    ];
    allies.slice(0, squadSize).forEach((a) =>
      placeBot(a.id, 'blue', a.arch, a.cs, a.x, a.z, a.w),
    );
    bots.forEach((b) => mapGroup.add(b.group));

    const spawnY = getHeightAt(0, 10) + 1.75;
    return {
      mapGroup,
      colliders,
      dynamicProps,
      bots,
      ammoCrates,
      windVane,
      dominationZones,
      bombSites,
      coverNodes,
      snowSystem: null,
      playerSpawn: new THREE.Vector3(0, spawnY, 10),
      getHeightAt,
      disposables,
    };
  }

  // =========================================================================
  // MAP 4: NIGHT REFINERY (320m Undulating Courtyard + Canal + Streetlamps)
  // =========================================================================
  if (mapId === 'night_city') {
    const asphaltTex = createSmoothGroundTexture(
      '#9da7b8',
      '#b3bece',
      '#788294',
      42,
    );
    asphaltTex.anisotropy = maxAnisotropy;
    disposables.push(asphaltTex);

    createTerrainMesh(
      960,
      960,
      0,
      -140,
      0x111722,
      0x1d2534,
      0x2b3648,
      asphaltTex,
      0.72,
      0.14,
      96,
    );

    const windVane = addWindVane(32, -26);

    const neonCyanMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const neonAmberMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const neonRoseMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
    const lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    disposables.push(neonCyanMat, neonAmberMat, neonRoseMat, lampBulbMat);

    // Industrial Refinery Fuel Tanks & Pipe Corridors
    [
      [-42, -58, 6.8, 12],
      [44, -64, 6.8, 12],
      [-38, -132, 7.5, 13],
      [42, -142, 7.5, 13],
      [-26, -198, 6.5, 12],
      [28, -204, 6.5, 12],
    ].forEach(([tx, tz, r, h], idx) => {
      const gy = getHeightAt(tx, tz);
      const tank = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, h + 1.5, 20),
        steelMat,
      );
      tank.position.set(tx, gy + (h - 1.5) * 0.5, tz);
      tank.castShadow = true;
      mapGroup.add(tank);
      registerBox(tank, r * 1.9, h + 1.5, r * 1.9, 'steel');

      const ringNeon = new THREE.Mesh(
        new THREE.TorusGeometry(r + 0.12, 0.1, 8, 24),
        idx % 2 === 0 ? neonCyanMat : neonAmberMat,
      );
      ringNeon.rotation.x = Math.PI / 2;
      ringNeon.position.set(tx, gy + h - 1.2, tz);
      mapGroup.add(ringNeon);
      coverNodes.push(
        new THREE.Vector3(tx + r + 1.8, getHeightAt(tx + r + 1.8, tz), tz),
        new THREE.Vector3(tx - r - 1.8, getHeightAt(tx - r - 1.8, tz), tz),
      );
    });

    // Overhead Steel Catwalk Bridge
    const catwalkDeck = new THREE.Mesh(
      new THREE.BoxGeometry(84, 0.4, 4.2),
      steelMat,
    );
    catwalkDeck.position.set(0, 5.4, -96);
    mapGroup.add(catwalkDeck);
    [-28, 28].forEach((px) => {
      const gy = getHeightAt(px, -96);
      const pylon = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 6.5, 3.8),
        concreteMat,
      );
      pylon.position.set(px, gy + 2.6, -96);
      mapGroup.add(pylon);
      registerBox(pylon, 1.8, 6.5, 3.8, 'concrete');
      coverNodes.push(new THREE.Vector3(px, gy, -92), new THREE.Vector3(px, gy, -100));
    });

    // Glowing Streetlamps illuminating key alleys
    [
      [-18, -28],
      [18, -32],
      [-24, -88],
      [24, -92],
      [0, -145],
      [-20, -192],
      [20, -196],
    ].forEach(([lx, lz]) => {
      const gy = getHeightAt(lx, lz);
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.16, 6.4, 8),
        steelMat,
      );
      pole.position.set(lx, gy + 3.2, lz);
      const lampHead = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.22, 0.55),
        lampBulbMat,
      );
      lampHead.position.set(lx, gy + 6.4, lz);
      mapGroup.add(pole, lampHead);
      if (!isSoftwareGl) {
        const pt = new THREE.PointLight(0xfde68a, 24, 36, 1.6);
        pt.position.set(lx, gy + 5.9, lz);
        mapGroup.add(pt);
      }
    });

    // Dense Street & Canal Cover
    addJerseyBarrier(-12, -16, 6.5, Math.PI / 2);
    addJerseyBarrier(12, -16, 6.5, Math.PI / 2);
    addJerseyBarrier(0, -56, 8.5, Math.PI / 2);
    addJerseyBarrier(-16, -158, 7.5, 0.25);
    addJerseyBarrier(16, -162, 7.5, -0.25);
    addSandbagWall(-8, -34, 4.6, 0.2);
    addSandbagWall(8, -36, 4.6, -0.2);
    addSandbagWall(0, -110, 5.2, 0);
    addTacticalVehicle(-14, -76, 0.65, 0x293241);
    addTacticalVehicle(18, -118, -0.8, 0x334155);
    addBunkerWall(-48, -98, 7, 3.0, 4.5, 'concrete');
    addBunkerWall(48, -104, 7, 3.0, 4.5, 'concrete');

    [
      [-16, -46],
      [16, -46],
      [0, -112],
    ].forEach(([gx, gz]) => {
      const gy = getHeightAt(gx, gz);
      const gWall = new THREE.Mesh(
        new THREE.BoxGeometry(6.2, 2.4, 0.14),
        glassMat,
      );
      gWall.position.set(gx, gy + 1.2, gz);
      mapGroup.add(gWall);
      registerBox(gWall, 6.2, 2.4, 0.14, 'glass', {
        destructible: true,
        hp: 35,
        maxHp: 35,
      });
    });

    [
      [-24, -74],
      [24, -74],
      [-14, -124],
      [14, -124],
    ].forEach(([wx, wz]) => {
      const gy = getHeightAt(wx, wz);
      const wWall = new THREE.Mesh(
        new THREE.BoxGeometry(5.2, 2.2, 0.22),
        woodMat,
      );
      wWall.position.set(wx, gy + 1.1, wz);
      mapGroup.add(wWall);
      registerBox(wWall, 5.2, 2.2, 0.22, 'wood', {
        destructible: true,
        hp: 95,
        maxHp: 95,
      });
      coverNodes.push(new THREE.Vector3(wx, gy, wz + 1.4));
    });

    addPhysicsBarrel(-7, -24, 1);
    addPhysicsBarrel(8, -42, 2);
    addPhysicsBarrel(-10, -76, 3);
    addPhysicsBarrel(14, -104, 4);
    addPhysicsCrate(2, -32, 5);
    addPhysicsCrate(-18, -98, 6);
    addPhysicsBarrel(0, -148, 7);
    addPhysicsBarrel(-20, -172, 8);

    addAmmoSupplyCrate('night_ammo_1', -18, null, -8);
    addAmmoSupplyCrate('night_ammo_2', 0, null, -88);
    addAmmoSupplyCrate('night_ammo_3', 24, null, -152);

    addBombSite('A', -28, -76);
    addBombSite('B', 28, -142);

    addDominationZone('A', -30, -52, 0x22d3ee, 3.4);
    addDominationZone('B', 0, -96, 0x22d3ee, 3.6);
    addDominationZone('C', 30, -158, 0x22d3ee, 3.4);

    placeBot('n_r1', 'red', 'breacher', 'N-01', -20, -48, 'vx9');
    placeBot('n_r2', 'red', 'assault', 'N-02', 18, -56, 'mk18');
    placeBot('n_r3', 'red', 'breacher', 'N-03', -32, -92, 'm1014');
    placeBot('n_r4', 'red', 'heavy', 'N-04', 8, -104, 'm249');
    placeBot('n_r5', 'red', 'assault', 'N-05', -18, -138, 'scar_h');
    placeBot('n_r6', 'red', 'sniper', 'N-06', 28, -172, 'dmr762');
    placeBot('n_r7', 'red', 'heavy', 'N-07', -8, -196, 'm249');
    placeBot('n_d8', 'red', 'drone', 'UAV-N', 0, -78, 'vx9');

    const allies = [
      { id: 'n_b1', arch: 'ally_pointman' as const, cs: 'ALPHA', x: -12, z: -8, w: 'mk18' },
      { id: 'n_b2', arch: 'ally_support' as const, cs: 'BRAVO', x: 12, z: -12, w: 'm249' },
      { id: 'n_b3', arch: 'ally_pointman' as const, cs: 'CHARLIE', x: -4, z: -24, w: 'vx9' },
      { id: 'n_b4', arch: 'ally_support' as const, cs: 'DELTA', x: 18, z: -26, w: 'scar_h' },
    ];
    allies.slice(0, squadSize).forEach((a) =>
      placeBot(a.id, 'blue', a.arch, a.cs, a.x, a.z, a.w),
    );
    bots.forEach((b) => mapGroup.add(b.group));

    const spawnY = getHeightAt(0, 10) + 1.75;
    return {
      mapGroup,
      colliders,
      dynamicProps,
      bots,
      ammoCrates,
      windVane,
      dominationZones,
      bombSites,
      coverNodes,
      snowSystem: null,
      playerSpawn: new THREE.Vector3(0, spawnY, 10),
      getHeightAt,
      disposables,
    };
  }

  // =========================================================================
  // MAP 5: ARCTIC OUTPOST (380m Undulating Snow Ridges + Ravine + Bunkers)
  // =========================================================================
  if (mapId === 'arctic_outpost') {
    const snowTex = createSmoothGroundTexture(
      '#d8e4f0',
      '#e9f1f8',
      '#b7cadc',
      50,
    );
    snowTex.anisotropy = maxAnisotropy;
    disposables.push(snowTex);

    createTerrainMesh(
      1100,
      1100,
      0,
      -170,
      0x9bb8d3,
      0xdce8f4,
      0xffffff,
      snowTex,
      0.88,
      0.04,
      104,
    );

    const windVane = addWindVane(26, -18);

    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xa5c4de,
      roughness: 0.45,
      metalness: 0.15,
    });
    disposables.push(iceMat);

    // Sculpted Glacier Ridges
    [
      [-145, 18, -165, 44, 38],
      [148, 22, -185, 48, 44],
      [0, 28, -365, 145, 56],
      [-155, 14, -60, 34, 28],
      [155, 15, -68, 34, 30],
    ].forEach(([mx, my, mz, mw, mh]) => {
      const ridge = new THREE.Mesh(
        createSculptedMesaGeometry(mw * 0.5, mw * 0.88, mh),
        iceMat,
      );
      ridge.position.set(mx, my, mz);
      ridge.castShadow = true;
      ridge.receiveShadow = true;
      mapGroup.add(ridge);
    });

    // Armored Arctic Radar Bunkers
    [
      [-36, -72, 12, 4.4, 8],
      [38, -88, 12, 4.4, 8],
      [0, -172, 18, 5.8, 12],
    ].forEach(([bx, bz, w, h, d]) => {
      addBunkerWall(bx, bz, w, h, d, 'steel');
    });

    const radarY = getHeightAt(0, -172);
    const radarBall = new THREE.Mesh(
      new THREE.IcosahedronGeometry(6.5, 1),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 }),
    );
    radarBall.position.set(0, radarY + 9.5, -172);
    mapGroup.add(radarBall);

    // Increased Arctic Cover: Barriers, Sandbags, Armored Snow Trucks, Ice Boulders
    addJerseyBarrier(-14, -22, 7.5, Math.PI / 2);
    addJerseyBarrier(14, -24, 7.5, Math.PI / 2);
    addJerseyBarrier(0, -58, 9, Math.PI / 2);
    addJerseyBarrier(-22, -112, 8, 0.25);
    addJerseyBarrier(22, -116, 8, -0.25);
    addSandbagWall(-24, -44, 5.2, 0.3);
    addSandbagWall(24, -48, 5.2, -0.3);
    addSandbagWall(0, -138, 6.2, 0);
    addTacticalVehicle(-14, -84, 0.4, 0x475569);
    addTacticalVehicle(22, -142, -0.5, 0x64748b);
    addBoulderCluster(-44, -124, 2.8);
    addBoulderCluster(46, -134, 3.0);
    addBoulderCluster(-18, -214, 3.2);

    const gObsY = getHeightAt(0, -38);
    const glassObs = new THREE.Mesh(
      new THREE.BoxGeometry(6.4, 2.4, 0.14),
      glassMat,
    );
    glassObs.position.set(0, gObsY + 1.2, -38);
    mapGroup.add(glassObs);
    registerBox(glassObs, 6.4, 2.4, 0.14, 'glass', {
      destructible: true,
      hp: 35,
      maxHp: 35,
    });

    const wOutY = getHeightAt(-18, -94);
    const woodOutpost = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 2.2, 0.22),
      woodMat,
    );
    woodOutpost.position.set(-18, wOutY + 1.1, -94);
    mapGroup.add(woodOutpost);
    registerBox(woodOutpost, 5.6, 2.2, 0.22, 'wood', {
      destructible: true,
      hp: 95,
      maxHp: 95,
    });

    addPhysicsBarrel(-10, -18, 1);
    addPhysicsBarrel(12, -48, 2);
    addPhysicsBarrel(-12, -88, 3);
    addPhysicsBarrel(18, -116, 4);
    addPhysicsCrate(8, -22, 5);
    addPhysicsCrate(-22, -52, 6);
    addPhysicsBarrel(-6, -146, 7);
    addPhysicsBarrel(26, -186, 8);

    addAmmoSupplyCrate('arctic_ammo_1', -14, null, -8);
    addAmmoSupplyCrate('arctic_ammo_2', 0, null, -98);
    addAmmoSupplyCrate('arctic_ammo_3', 28, null, -184);

    addBombSite('A', -32, -86);
    addBombSite('B', 30, -138);

    addDominationZone('A', -34, -58, 0x0284c7, 3.4);
    addDominationZone('B', 0, -104, 0x0284c7, 3.6);
    addDominationZone('C', 34, -158, 0x0284c7, 3.4);

    // Dynamic Falling Snow Particles
    const snowCount = isSoftwareGl ? 320 : 1200;
    const snowPositions = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPositions[i * 3] = (Math.random() - 0.5) * 240;
      snowPositions[i * 3 + 1] = Math.random() * 34;
      snowPositions[i * 3 + 2] = -280 + Math.random() * 320;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
    const snowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.24,
      transparent: true,
      opacity: 0.78,
    });
    disposables.push(snowGeo, snowMat);
    const snowSystem = new THREE.Points(snowGeo, snowMat);
    mapGroup.add(snowSystem);

    placeBot('a_r1', 'red', 'sniper', 'AR-1', -46, -108, 'awm338');
    placeBot('a_r2', 'red', 'sniper', 'AR-2', 46, -124, 'm82a1');
    placeBot('a_r3', 'red', 'breacher', 'AR-3', -20, -68, 'm1014');
    placeBot('a_r4', 'red', 'assault', 'AR-4', 18, -78, 'scar_h');
    placeBot('a_r5', 'red', 'heavy', 'AR-5', -10, -128, 'm249');
    placeBot('a_r6', 'red', 'assault', 'AR-6', 24, -164, 'ak105');
    placeBot('a_r7', 'red', 'heavy', 'AR-7', -26, -198, 'm249');
    placeBot('a_d8', 'red', 'drone', 'UAV-A', 0, -108, 'vx9');

    const allies = [
      { id: 'a_b1', arch: 'ally_pointman' as const, cs: 'ALPHA', x: -12, z: -14, w: 'mk18' },
      { id: 'a_b2', arch: 'ally_support' as const, cs: 'BRAVO', x: 14, z: -18, w: 'scar_h' },
      { id: 'a_b3', arch: 'ally_pointman' as const, cs: 'CHARLIE', x: -4, z: -34, w: 'ak105' },
      { id: 'a_b4', arch: 'ally_support' as const, cs: 'DELTA', x: 18, z: -38, w: 'm249' },
    ];
    allies.slice(0, squadSize).forEach((a) =>
      placeBot(a.id, 'blue', a.arch, a.cs, a.x, a.z, a.w),
    );
    bots.forEach((b) => mapGroup.add(b.group));

    const spawnY = getHeightAt(0, 14) + 1.75;
    return {
      mapGroup,
      colliders,
      dynamicProps,
      bots,
      ammoCrates,
      windVane,
      dominationZones,
      bombSites,
      coverNodes,
      snowSystem,
      playerSpawn: new THREE.Vector3(0, spawnY, 14),
      getHeightAt,
      disposables,
    };
  }

  // =========================================================================
  // MAP 3: DESERT OBSERVATORY (400m Undulating Dunes, Dry Wadi & Radar Plateau)
  // =========================================================================
  const desertTex = createSmoothGroundTexture(
    '#c6ad8f',
    '#d9c1a3',
    '#9e8466',
    56,
  );
  desertTex.anisotropy = maxAnisotropy;
  disposables.push(desertTex);

  createTerrainMesh(
    1200,
    1200,
    0,
    -180,
    0x6e5136,
    0x9b7956,
    0xc49c6e,
    desertTex,
    0.94,
    0.03,
    110,
  );

  const windVane = addWindVane(24, -20);

  const sandstoneMat = new THREE.MeshStandardMaterial({
    color: 0xa07852,
    roughness: 0.92,
    metalness: 0.04,
  });
  const bunkerMat = new THREE.MeshStandardMaterial({
    color: 0x6b7280,
    roughness: 0.82,
    metalness: 0.14,
  });
  disposables.push(sandstoneMat, bunkerMat);

  // Sculpted Organic Sandstone Mesas
  const mesaCoords: Array<[number, number, number, number, number]> = [
    [-150, 18, -180, 46, 38],
    [155, 22, -200, 52, 46],
    [0, 28, -390, 160, 58],
    [-160, 14, -65, 36, 30],
    [160, 16, -75, 38, 34],
    [-85, 12, -285, 34, 26],
    [88, 14, -290, 36, 28],
  ];
  mesaCoords.forEach(([mx, my, mz, mw, mh]) => {
    const mesa = new THREE.Mesh(
      createSculptedMesaGeometry(mw * 0.55, mw * 0.85, mh),
      sandstoneMat,
    );
    mesa.position.set(mx, my, mz);
    mesa.castShadow = true;
    mesa.receiveShadow = true;
    mapGroup.add(mesa);
  });

  // Central Radar Observatory Complex + Parabolic Dish on Northern Plateau
  const obsH = getHeightAt(0, -185);
  const obsBase = new THREE.Mesh(
    new THREE.CylinderGeometry(10.5, 12, 8, 16),
    bunkerMat,
  );
  obsBase.position.set(0, obsH + 3.2, -185);
  obsBase.castShadow = true;
  mapGroup.add(obsBase);
  registerBox(obsBase, 20, 8, 20, 'concrete');
  coverNodes.push(
    new THREE.Vector3(-13, getHeightAt(-13, -185), -185),
    new THREE.Vector3(13, getHeightAt(13, -185), -185),
    new THREE.Vector3(0, getHeightAt(0, -172), -172),
  );

  const obsDome = new THREE.Mesh(
    new THREE.SphereGeometry(9.8, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.42,
      metalness: 0.3,
    }),
  );
  obsDome.position.set(0, obsH + 7.2, -185);
  mapGroup.add(obsDome);

  const dishH = getHeightAt(24, -188);
  const dishPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(2.2, 0.35),
    new THREE.Vector2(4.2, 1.35),
    new THREE.Vector2(5.2, 2.4),
  ];
  const dish = new THREE.Mesh(
    new THREE.LatheGeometry(dishPts, 20),
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.35,
      metalness: 0.5,
      side: THREE.DoubleSide,
    }),
  );
  dish.position.set(24, dishH + 8.5, -188);
  dish.rotation.x = 0.65;
  dish.rotation.z = -0.35;
  mapGroup.add(dish);

  const dishPylon = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 2.0, 9.5, 12),
    bunkerMat,
  );
  dishPylon.position.set(24, dishH + 4.0, -188);
  mapGroup.add(dishPylon);
  registerBox(dishPylon, 3.6, 9.5, 3.6, 'concrete');

  // Elevated Watchtowers grounded on terrain
  const towerPositions: Array<[number, number]> = [
    [-54, -96],
    [56, -124],
  ];
  towerPositions.forEach(([tx, tz]) => {
    const th = getHeightAt(tx, tz);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.8, 8.2, 8),
      bunkerMat,
    );
    base.position.set(tx, th + 3.4, tz);
    base.castShadow = true;
    mapGroup.add(base);
    registerBox(base, 6.4, 8.2, 6.4, 'concrete');

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(4.6, 2.2, 8),
      steelMat,
    );
    roof.position.set(tx, th + 11.4, tz);
    mapGroup.add(roof);
    coverNodes.push(new THREE.Vector3(tx, getHeightAt(tx, tz + 5), tz + 5));
  });

  // Rich Desert Cover across Wadi, Dunes, & Flanks
  addJerseyBarrier(-16, -26, 7, Math.PI / 2);
  addJerseyBarrier(16, -32, 7, Math.PI / 2);
  addJerseyBarrier(0, -64, 9, Math.PI / 2);
  addJerseyBarrier(-30, -124, 8, 0.3);
  addJerseyBarrier(30, -132, 8, -0.3);
  addSandbagWall(-10, -46, 5.2, 0.2);
  addSandbagWall(12, -48, 5.2, -0.2);
  addSandbagWall(-24, -92, 5.6, 0.45);
  addSandbagWall(26, -104, 5.6, -0.4);
  addSandbagWall(0, -152, 6.4, 0);
  addBoulderCluster(-34, -64, 2.7);
  addBoulderCluster(36, -78, 3.1);
  addBoulderCluster(-44, -148, 3.4);
  addBoulderCluster(46, -162, 3.2);
  addTacticalVehicle(-14, -78, 0.72, 0x8c7853);
  addTacticalVehicle(18, -116, -0.55, 0x736348);
  addTacticalVehicle(-22, -198, 1.1, 0x5c5346);
  addBunkerWall(-26, -144, 6.5, 2.8, 3.2, 'concrete');
  addBunkerWall(26, -148, 6.5, 2.8, 3.2, 'concrete');

  const dGlassH = getHeightAt(0, -36);
  const desertGlass = new THREE.Mesh(
    new THREE.BoxGeometry(6.2, 2.3, 0.14),
    glassMat,
  );
  desertGlass.position.set(0, dGlassH + 1.15, -36);
  mapGroup.add(desertGlass);
  registerBox(desertGlass, 6.2, 2.3, 0.14, 'glass', {
    destructible: true,
    hp: 35,
    maxHp: 35,
  });

  const dWoodH = getHeightAt(-18, -54);
  const desertWood = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 2.2, 0.22),
    woodMat,
  );
  desertWood.position.set(-18, dWoodH + 1.1, -54);
  mapGroup.add(desertWood);
  registerBox(desertWood, 5.6, 2.2, 0.22, 'wood', {
    destructible: true,
    hp: 95,
    maxHp: 95,
  });

  // Physics Props & Ammo Crates
  addPhysicsCrate(-8, -20, 1);
  addPhysicsBarrel(9, -22, 2);
  addPhysicsCrate(18, -56, 3);
  addPhysicsBarrel(-18, -72, 4);
  addPhysicsBarrel(6, -108, 5);
  addPhysicsBarrel(-24, -138, 6);
  addPhysicsBarrel(22, -164, 7);

  addAmmoSupplyCrate('desert_ammo_1', -14, null, -8);
  addAmmoSupplyCrate('desert_ammo_2', 0, null, -96);
  addAmmoSupplyCrate('desert_ammo_3', 26, null, -172);

  addBombSite('A', -32, -92);
  addBombSite('B', 32, -152);

  addDominationZone('A', -34, -62, 0xf59e0b, 3.5);
  addDominationZone('B', 0, -112, 0xf59e0b, 3.7);
  addDominationZone('C', 34, -172, 0xf59e0b, 3.5);

  // Enemy & Ally Squads across Undulating Desert Dunes & Towers
  placeBot('d_r1', 'red', 'sniper', 'S-01', -54, -96, 'awm338', 7.6);
  placeBot('d_r2', 'red', 'sniper', 'S-02', 56, -124, 'm82a1', 7.6);
  placeBot('d_r3', 'red', 'breacher', 'B-03', -24, -78, 'm870');
  placeBot('d_r4', 'red', 'assault', 'K-04', 20, -98, 'scar_h');
  placeBot('d_r5', 'red', 'heavy', 'H-05', -14, -138, 'm249');
  placeBot('d_r6', 'red', 'assault', 'K-06', 32, -168, 'ak105');
  placeBot('d_r7', 'red', 'heavy', 'H-07', -36, -214, 'm249');
  placeBot('d_r8', 'red', 'sniper', 'S-08', 22, -238, 'awm338');
  placeBot('d_d8', 'red', 'drone', 'UAV-D', 4, -118, 'vx9');

  const allies = [
    { id: 'd_b1', arch: 'ally_pointman' as const, cs: 'ALPHA', x: -12, z: -18, w: 'mk18' },
    { id: 'd_b2', arch: 'ally_support' as const, cs: 'BRAVO', x: 14, z: -22, w: 'dmr762' },
    { id: 'd_b3', arch: 'ally_pointman' as const, cs: 'CHARLIE', x: 0, z: -44, w: 'scar_h' },
    { id: 'd_b4', arch: 'ally_support' as const, cs: 'DELTA', x: -20, z: -48, w: 'm249' },
  ];
  allies.slice(0, squadSize).forEach((a) =>
    placeBot(a.id, 'blue', a.arch, a.cs, a.x, a.z, a.w),
  );
  bots.forEach((b) => mapGroup.add(b.group));

  const spawnY = getHeightAt(0, 14) + 1.75;
  return {
    mapGroup,
    colliders,
    dynamicProps,
    bots,
    ammoCrates,
    windVane,
    dominationZones,
    bombSites,
    coverNodes,
    snowSystem: null,
    playerSpawn: new THREE.Vector3(0, spawnY, 14),
    getHeightAt,
    disposables,
  };
}
