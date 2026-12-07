import * as THREE from 'three';
import { WEAPON_SKINS } from '../data/weapons';
import { LoadoutSelection, WeaponSkinId } from '../types/ballistics';

export interface WeaponAssembly {
  root: THREE.Group;
  parts: {
    receiver: THREE.Group;
    barrel: THREE.Group;
    muzzle: THREE.Group;
    optics: THREE.Group;
    magazine: THREE.Group;
    underbarrel: THREE.Group;
    stock: THREE.Group;
  };
  baseOffsets: Record<string, THREE.Vector3>;
  explodeDirs: Record<string, THREE.Vector3>;
  muzzleTipAnchor: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  laserBeam: THREE.Mesh | null;
  adsAnchorOffset: THREE.Vector3;
}

function createExtrudedProfile(
  points: Array<[number, number]>,
  depth: number,
  bevelSize = 0.0035,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 2,
    steps: 1,
  });
  geo.center();
  return geo;
}

export function buildProceduralWeapon(
  weaponId: string,
  loadout: LoadoutSelection,
  isSoftwareGl = false,
  skinId: WeaponSkinId = 'tactical_black',
): WeaponAssembly {
  const root = new THREE.Group();

  const isAk = weaponId === 'ak105';
  const isShotgun = weaponId === 'm870' || weaponId === 'm1014';
  const isLmg = weaponId === 'm249';
  const isSniper = weaponId === 'awm338' || weaponId === 'm82a1';
  const isAntiMateriel = weaponId === 'm82a1';
  const isDmr = weaponId === 'dmr762' || weaponId === 'scar_h';
  const isSmg = weaponId === 'vx9';
  const isPistol = weaponId === 'p226' || weaponId === 'deagle';
  const isDeagle = weaponId === 'deagle';
  const isRpg = weaponId === 'rpg7';
  const isM32 = weaponId === 'm32_gl';

  const skin =
    WEAPON_SKINS.find((s) => s.id === skinId) ?? WEAPON_SKINS[0];

  const metalColor =
    skinId === 'tactical_black'
      ? isDeagle
        ? 0x94a3b8
        : isDmr
          ? 0x5c5242
          : isSniper
            ? 0x374736
            : isLmg
              ? 0x2c323b
              : isAk
                ? 0x1e2229
                : 0x282e38
      : skin.metalHex;

  const polymerColor =
    skinId === 'tactical_black'
      ? isAk
        ? 0x5c361e
        : isSniper
          ? 0x3b4d3b
          : isDmr
            ? 0x6b5c47
            : 0x191d24
      : skin.polymerHex;

  const metalReceiverMat = new THREE.MeshStandardMaterial({
    color: metalColor,
    metalness: isDeagle ? 0.94 : 0.84,
    roughness: isDeagle ? 0.18 : 0.32,
  });

  const steelBarrelMat = new THREE.MeshStandardMaterial({
    color: 0x171b21,
    metalness: 0.92,
    roughness: 0.22,
  });

  const polymerMat = new THREE.MeshStandardMaterial({
    color: polymerColor,
    metalness: 0.08,
    roughness: 0.78,
  });

  const accentBrassMat = new THREE.MeshStandardMaterial({
    color: skin.accentHex,
    metalness: 0.86,
    roughness: 0.26,
  });

  const lensMat = new THREE.MeshPhysicalMaterial({
    color: loadout.optics === 'optics_thermal' ? 0xf59e0b : 0x38bdf8,
    metalness: 0.1,
    roughness: 0.05,
    transparent: true,
    opacity: isSoftwareGl ? 0.45 : 0.72,
    transmission: isSoftwareGl ? 0 : 0.65,
    ior: 1.5,
  });

  const redDotEmissiveMat = new THREE.MeshBasicMaterial({
    color: loadout.ammo === 'ammo_ap' ? 0x38bdf8 : 0xef4444,
  });

  const receiver = new THREE.Group();
  const stock = new THREE.Group();
  const barrel = new THREE.Group();
  const muzzle = new THREE.Group();
  const optics = new THREE.Group();
  const magazine = new THREE.Group();
  const underbarrel = new THREE.Group();
  let laserBeam: THREE.Mesh | null = null;

  if (isPistol) {
    // Compact Sculpted Handgun Slide + Lower Frame + Grip + Magazine
    const slideLen = isDeagle ? 0.24 : 0.185;
    const slideGeo = createExtrudedProfile(
      [
        [-slideLen * 0.5, -0.015],
        [slideLen * 0.5, -0.015],
        [slideLen * 0.46, 0.022],
        [-slideLen * 0.5, 0.022],
      ],
      isDeagle ? 0.034 : 0.028,
      0.003,
    );
    slideGeo.rotateY(Math.PI / 2);
    const slide = new THREE.Mesh(slideGeo, metalReceiverMat);
    slide.position.set(0, 0.024, -0.03);
    receiver.add(slide);

    const frameGeo = createExtrudedProfile(
      [
        [-slideLen * 0.46, -0.012],
        [slideLen * 0.44, -0.012],
        [slideLen * 0.44, 0.006],
        [-slideLen * 0.46, 0.006],
      ],
      0.026,
      0.002,
    );
    frameGeo.rotateY(Math.PI / 2);
    const frame = new THREE.Mesh(frameGeo, polymerMat);
    frame.position.set(0, 0.0, -0.028);
    receiver.add(frame);

    const gripGeo = createExtrudedProfile(
      [
        [-0.022, 0.01],
        [0.022, 0.01],
        [0.038, -0.095],
        [-0.006, -0.095],
      ],
      0.027,
      0.004,
    );
    gripGeo.rotateY(Math.PI / 2);
    const grip = new THREE.Mesh(gripGeo, polymerMat);
    grip.position.set(0, -0.048, 0.038);
    receiver.add(grip);

    const guardCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.006, 0.015),
      new THREE.Vector3(0, -0.038, 0.008),
      new THREE.Vector3(0, -0.038, -0.025),
      new THREE.Vector3(0, -0.006, -0.028),
    ]);
    receiver.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(guardCurve, 10, 0.003, 6, false),
        polymerMat,
      ),
    );

    const barrelMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0085, 0.0085, slideLen * 0.9, 10),
      steelBarrelMat,
    );
    barrelMesh.rotation.x = Math.PI / 2;
    barrelMesh.position.set(0, 0.024, -0.036);
    barrel.add(barrelMesh);

    const rearSight = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.009, 0.008),
      accentBrassMat,
    );
    rearSight.position.set(0, 0.048, 0.05);
    const frontSight = new THREE.Mesh(
      new THREE.BoxGeometry(0.005, 0.009, 0.008),
      redDotEmissiveMat,
    );
    frontSight.position.set(0, 0.048, -slideLen * 0.5 - 0.02);
    optics.add(rearSight, frontSight);

    const magMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.04, 0.028),
      steelBarrelMat,
    );
    magMesh.position.set(0, -0.105, 0.046);
    magazine.add(magMesh);

    const muzzleTipAnchor = new THREE.Object3D();
    muzzleTipAnchor.position.set(0, 0.024, -slideLen * 0.5 - 0.04);
    muzzle.add(muzzleTipAnchor);

    const flashGeo = new THREE.ConeGeometry(0.05, 0.16, 6);
    flashGeo.rotateX(-Math.PI / 2);
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xfdba74,
      transparent: true,
      opacity: 0.9,
    });
    const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
    muzzleFlash.position.copy(muzzleTipAnchor.position).add(new THREE.Vector3(0, 0, -0.06));
    muzzleFlash.visible = false;
    muzzle.add(muzzleFlash);

    root.add(receiver, stock, barrel, muzzle, optics, magazine, underbarrel);
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    return {
      root,
      parts: { receiver, barrel, muzzle, optics, magazine, underbarrel, stock },
      baseOffsets: {
        receiver: new THREE.Vector3(),
        barrel: new THREE.Vector3(),
        muzzle: new THREE.Vector3(),
        optics: new THREE.Vector3(),
        magazine: new THREE.Vector3(),
        underbarrel: new THREE.Vector3(),
        stock: new THREE.Vector3(),
      },
      explodeDirs: {
        receiver: new THREE.Vector3(),
        barrel: new THREE.Vector3(0, 0, -0.12),
        muzzle: new THREE.Vector3(0, 0, -0.22),
        optics: new THREE.Vector3(0, 0.09, 0),
        magazine: new THREE.Vector3(0, -0.13, 0),
        underbarrel: new THREE.Vector3(0, -0.08, 0),
        stock: new THREE.Vector3(0, 0, 0.1),
      },
      muzzleTipAnchor,
      muzzleFlash,
      laserBeam: null,
      adsAnchorOffset: new THREE.Vector3(0, -0.048, -0.22),
    };
  }

  if (isRpg) {
    // RPG-7 Rocket Launcher: Steel Launch Tube + Bakelite Heatshield + PG-7V Warhead + PGO-7 Scope
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0x3b4836,
      metalness: 0.72,
      roughness: 0.36,
    });
    const woodGuardMat = new THREE.MeshStandardMaterial({
      color: 0x7c3f1d,
      metalness: 0.08,
      roughness: 0.72,
    });
    const warheadMat = new THREE.MeshStandardMaterial({
      color: 0x365314,
      metalness: 0.32,
      roughness: 0.52,
    });

    const mainTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.68, 16),
      tubeMat,
    );
    mainTube.rotation.x = Math.PI / 2;
    mainTube.position.set(0, 0.025, 0.02);
    receiver.add(mainTube);

    const venturi = new THREE.Mesh(
      new THREE.CylinderGeometry(0.023, 0.042, 0.16, 16),
      steelBarrelMat,
    );
    venturi.rotation.x = Math.PI / 2;
    venturi.position.set(0, 0.025, 0.42);
    stock.add(venturi);

    const heatShield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.031, 0.031, 0.28, 14),
      woodGuardMat,
    );
    heatShield.rotation.x = Math.PI / 2;
    heatShield.position.set(0, 0.025, 0.12);
    receiver.add(heatShield);

    const frontGrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.095, 0.034),
      polymerMat,
    );
    frontGrip.position.set(0, -0.038, -0.14);
    frontGrip.rotation.x = 0.15;
    underbarrel.add(frontGrip);

    const rearGrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.095, 0.034),
      polymerMat,
    );
    rearGrip.position.set(0, -0.038, 0.02);
    rearGrip.rotation.x = 0.18;
    receiver.add(rearGrip);

    // PG-7V Warhead protruding at muzzle
    const rocketPts = [
      new THREE.Vector2(0.015, 0),
      new THREE.Vector2(0.018, 0.06),
      new THREE.Vector2(0.048, 0.13),
      new THREE.Vector2(0.048, 0.19),
      new THREE.Vector2(0.018, 0.28),
      new THREE.Vector2(0.008, 0.31),
      new THREE.Vector2(0, 0.31),
    ];
    const rocketGeo = new THREE.LatheGeometry(rocketPts, 16);
    rocketGeo.rotateX(-Math.PI / 2);
    const warhead = new THREE.Mesh(rocketGeo, warheadMat);
    warhead.position.set(0, 0.025, -0.32);
    muzzle.add(warhead);

    // Side PGO-7 Optical Sight
    const sideScope = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.018, 0.14, 12),
      steelBarrelMat,
    );
    sideScope.rotation.x = Math.PI / 2;
    sideScope.position.set(-0.042, 0.068, -0.04);
    optics.add(sideScope);

    const scopeLens = new THREE.Mesh(
      new THREE.CircleGeometry(0.014, 12),
      lensMat,
    );
    scopeLens.position.set(-0.042, 0.068, -0.111);
    scopeLens.rotation.y = Math.PI;
    optics.add(scopeLens);

    const muzzleTipAnchor = new THREE.Object3D();
    muzzleTipAnchor.position.set(0, 0.025, -0.64);
    muzzle.add(muzzleTipAnchor);

    const flashGeo = new THREE.ConeGeometry(0.09, 0.28, 8);
    flashGeo.rotateX(-Math.PI / 2);
    const muzzleFlash = new THREE.Mesh(
      flashGeo,
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.92,
      }),
    );
    muzzleFlash.position.copy(muzzleTipAnchor.position);
    muzzleFlash.visible = false;
    muzzle.add(muzzleFlash);

    root.add(receiver, stock, barrel, muzzle, optics, magazine, underbarrel);
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    return {
      root,
      parts: { receiver, barrel, muzzle, optics, magazine, underbarrel, stock },
      baseOffsets: {
        receiver: new THREE.Vector3(),
        barrel: new THREE.Vector3(),
        muzzle: new THREE.Vector3(),
        optics: new THREE.Vector3(),
        magazine: new THREE.Vector3(),
        underbarrel: new THREE.Vector3(),
        stock: new THREE.Vector3(),
      },
      explodeDirs: {
        receiver: new THREE.Vector3(),
        barrel: new THREE.Vector3(0, 0, -0.15),
        muzzle: new THREE.Vector3(0, 0, -0.32),
        optics: new THREE.Vector3(-0.1, 0.08, 0),
        magazine: new THREE.Vector3(0, -0.12, 0),
        underbarrel: new THREE.Vector3(0, -0.1, 0),
        stock: new THREE.Vector3(0, 0, 0.18),
      },
      muzzleTipAnchor,
      muzzleFlash,
      laserBeam: null,
      adsAnchorOffset: new THREE.Vector3(0.042, -0.068, -0.22),
    };
  }

  // 1. Sculpted Receiver + Pistol Grip + Trigger Guard + Handguard
  const recLength = isAntiMateriel
    ? 0.36
    : isLmg
      ? 0.31
      : isSniper
        ? 0.29
        : isSmg
          ? 0.21
          : 0.26;
  const recHeight = isAntiMateriel ? 0.078 : isLmg ? 0.088 : 0.064;

  const recGeo = createExtrudedProfile(
    [
      [-recLength * 0.5, -recHeight * 0.45],
      [recLength * 0.5, -recHeight * 0.45],
      [recLength * 0.5, recHeight * 0.5],
      [recLength * 0.35, recHeight * 0.62],
      [-recLength * 0.42, recHeight * 0.62],
      [-recLength * 0.5, recHeight * 0.28],
    ],
    0.048,
    0.004,
  );
  recGeo.rotateY(Math.PI / 2);
  const recMesh = new THREE.Mesh(recGeo, metalReceiverMat);
  recMesh.position.set(0, 0.015, 0);
  receiver.add(recMesh);

  const railGeo = createExtrudedProfile(
    [
      [-0.2, -0.006],
      [0.2, -0.006],
      [0.19, 0.006],
      [-0.19, 0.006],
    ],
    0.024,
    0.002,
  );
  railGeo.rotateY(Math.PI / 2);
  const rail = new THREE.Mesh(railGeo, steelBarrelMat);
  rail.position.set(0, 0.056, -0.04);
  receiver.add(rail);

  const gripGeo = createExtrudedProfile(
    [
      [-0.022, 0.045],
      [0.022, 0.045],
      [0.042, -0.055],
      [0.006, -0.062],
      [-0.014, -0.01],
    ],
    0.032,
    0.004,
  );
  gripGeo.rotateY(Math.PI / 2);
  const grip = new THREE.Mesh(gripGeo, polymerMat);
  grip.position.set(0, -0.065, 0.085);
  receiver.add(grip);

  const guardCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.018, 0.055),
    new THREE.Vector3(0, -0.052, 0.045),
    new THREE.Vector3(0, -0.052, 0.005),
    new THREE.Vector3(0, -0.018, 0.002),
  ]);
  receiver.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(guardCurve, 12, 0.0038, 6, false),
      metalReceiverMat,
    ),
  );

  const boltCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.022, 0.028, 0.02),
    new THREE.Vector3(0.044, 0.028, 0.022),
    new THREE.Vector3(0.048, 0.016, 0.032),
  ]);
  receiver.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(boltCurve, 8, 0.0055, 8, false),
      accentBrassMat,
    ),
  );

  if (isLmg || isAntiMateriel) {
    const carryCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.06, 0.02),
      new THREE.Vector3(0, 0.11, -0.02),
      new THREE.Vector3(0, 0.11, -0.14),
      new THREE.Vector3(0, 0.06, -0.16),
    ]);
    receiver.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(carryCurve, 12, 0.008, 8, false),
        polymerMat,
      ),
    );
  }

  const hgLength =
    loadout.barrel === 'barrel_cqb_short'
      ? 0.16
      : loadout.barrel === 'barrel_heavy_long'
        ? 0.3
        : isSniper
          ? 0.3
          : 0.22;

  if (isShotgun) {
    const pumpPts = [
      new THREE.Vector2(0.016, 0),
      new THREE.Vector2(0.028, 0.02),
      new THREE.Vector2(0.025, 0.05),
      new THREE.Vector2(0.029, 0.08),
      new THREE.Vector2(0.025, 0.11),
      new THREE.Vector2(0.028, 0.14),
      new THREE.Vector2(0.016, 0.165),
    ];
    const pumpGeo = new THREE.LatheGeometry(pumpPts, 14);
    pumpGeo.rotateX(-Math.PI / 2);
    const pumpMesh = new THREE.Mesh(pumpGeo, polymerMat);
    pumpMesh.position.set(0, -0.008, -0.15);
    receiver.add(pumpMesh);
  } else {
    const hgGeo = createExtrudedProfile(
      [
        [-hgLength * 0.5, -0.025],
        [hgLength * 0.5, -0.022],
        [hgLength * 0.5, 0.026],
        [-hgLength * 0.5, 0.028],
      ],
      0.044,
      0.005,
    );
    hgGeo.rotateY(Math.PI / 2);
    const hgMesh = new THREE.Mesh(hgGeo, polymerMat);
    hgMesh.position.set(0, 0.018, -recLength * 0.5 - hgLength * 0.45);
    receiver.add(hgMesh);
  }

  // 2. Sculpted Contoured Stock (Standard / Skeleton / Heavy Sniper)
  if (loadout.stock === 'stock_skeleton') {
    const topStrut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.21, 8),
      metalReceiverMat,
    );
    topStrut.rotation.x = Math.PI / 2;
    topStrut.position.set(0, 0.026, recLength * 0.5 + 0.1);
    const botStrut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.007, 0.21, 8),
      metalReceiverMat,
    );
    botStrut.rotation.x = Math.PI / 2 - 0.18;
    botStrut.position.set(0, -0.012, recLength * 0.5 + 0.1);
    stock.add(topStrut, botStrut);
  } else {
    const isHeavyStock =
      isSniper || loadout.stock === 'stock_heavy_sniper';
    const stockProfile = createExtrudedProfile(
      isHeavyStock
        ? [
            [0, 0.032],
            [0.24, 0.036],
            [0.25, -0.094],
            [0.19, -0.094],
            [0.14, -0.03],
            [0.05, -0.03],
            [0, -0.015],
          ]
        : [
            [0, 0.034],
            [0.22, 0.026],
            [0.23, -0.082],
            [0.18, -0.082],
            [0.06, -0.015],
            [0, -0.015],
          ],
      0.034,
      0.004,
    );
    stockProfile.rotateY(Math.PI / 2);
    const stockMesh = new THREE.Mesh(stockProfile, polymerMat);
    stockMesh.position.set(0, 0.0, recLength * 0.5 + 0.11);
    stock.add(stockMesh);

    if (loadout.stock === 'stock_heavy_sniper') {
      const cheekRiser = new THREE.Mesh(
        new THREE.BoxGeometry(0.038, 0.018, 0.11),
        accentBrassMat,
      );
      cheekRiser.position.set(0, 0.044, recLength * 0.5 + 0.11);
      stock.add(cheekRiser);
    }
  }

  const padGeo = createExtrudedProfile(
    [
      [-0.01, -0.06],
      [0.01, -0.06],
      [0.012, 0.06],
      [-0.01, 0.06],
    ],
    0.038,
    0.003,
  );
  padGeo.rotateY(Math.PI / 2);
  const padMesh = new THREE.Mesh(padGeo, steelBarrelMat);
  padMesh.position.set(0, -0.02, recLength * 0.5 + 0.235);
  stock.add(padMesh);

  // 3. Lathe Fluted Barrel
  const barrelLen =
    loadout.barrel === 'barrel_cqb_short'
      ? 0.22
      : loadout.barrel === 'barrel_heavy_long'
        ? 0.46
        : isAntiMateriel
          ? 0.56
          : isSniper
            ? 0.48
            : isLmg
              ? 0.38
              : 0.32;
  const barrelRadius =
    isAntiMateriel
      ? 0.019
      : loadout.barrel === 'barrel_heavy_long' || isSniper
        ? 0.015
        : 0.0115;

  const barrelPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(barrelRadius * 1.25, 0),
    new THREE.Vector2(barrelRadius * 1.18, barrelLen * 0.25),
    new THREE.Vector2(barrelRadius, barrelLen * 0.28),
    new THREE.Vector2(barrelRadius * 0.96, barrelLen * 0.92),
    new THREE.Vector2(barrelRadius * 1.05, barrelLen),
    new THREE.Vector2(0, barrelLen),
  ];
  const barrelGeo = new THREE.LatheGeometry(barrelPts, 14);
  barrelGeo.rotateX(-Math.PI / 2);
  const barrelStartZ = -recLength * 0.48;
  const barrelMesh = new THREE.Mesh(barrelGeo, steelBarrelMat);
  barrelMesh.position.set(0, 0.022, barrelStartZ);
  barrel.add(barrelMesh);

  if (isShotgun) {
    const magTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, barrelLen * 0.85, 12),
      steelBarrelMat,
    );
    magTube.rotation.x = Math.PI / 2;
    magTube.position.set(0, -0.006, barrelStartZ - barrelLen * 0.42);
    barrel.add(magTube);
  } else {
    const gasTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.006, barrelLen * 0.6, 8),
      steelBarrelMat,
    );
    gasTube.rotation.x = Math.PI / 2;
    gasTube.position.set(0, 0.042, barrelStartZ - barrelLen * 0.3);
    barrel.add(gasTube);
  }

  // 4. Sculpted Muzzle Attachment
  const muzzleStartZ = barrelStartZ - barrelLen;
  let muzzleLen = 0.055;

  if (loadout.muzzle === 'muzzle_suppressor') {
    muzzleLen = 0.175;
    const supPts = [
      new THREE.Vector2(0.014, 0),
      new THREE.Vector2(0.024, 0.015),
      new THREE.Vector2(0.023, 0.03),
      new THREE.Vector2(0.024, 0.155),
      new THREE.Vector2(0.021, 0.175),
      new THREE.Vector2(0.009, 0.175),
    ];
    const supGeo = new THREE.LatheGeometry(supPts, 16);
    supGeo.rotateX(-Math.PI / 2);
    const supMesh = new THREE.Mesh(supGeo, steelBarrelMat);
    supMesh.position.set(0, 0.022, muzzleStartZ);
    muzzle.add(supMesh);

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.0235, 0.003, 8, 16),
      accentBrassMat,
    );
    collar.position.set(0, 0.022, muzzleStartZ - 0.022);
    muzzle.add(collar);
  } else if (loadout.muzzle === 'muzzle_brake' || isAntiMateriel) {
    muzzleLen = isAntiMateriel ? 0.095 : 0.075;
    const brakeGeo = createExtrudedProfile(
      [
        [-muzzleLen * 0.5, -0.016],
        [muzzleLen * 0.5, -0.016],
        [muzzleLen * 0.45, 0.016],
        [-muzzleLen * 0.45, 0.016],
      ],
      isAntiMateriel ? 0.048 : 0.032,
      0.003,
    );
    brakeGeo.rotateY(Math.PI / 2);
    const brakeMesh = new THREE.Mesh(brakeGeo, steelBarrelMat);
    brakeMesh.position.set(0, 0.022, muzzleStartZ - muzzleLen * 0.5);
    muzzle.add(brakeMesh);

    const baffleRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.012, 10),
      accentBrassMat,
    );
    baffleRing.rotation.x = Math.PI / 2;
    baffleRing.position.set(0, 0.022, muzzleStartZ - 0.01);
    muzzle.add(baffleRing);
  } else {
    muzzleLen = 0.052;
    const hiderPts = [
      new THREE.Vector2(0.012, 0),
      new THREE.Vector2(0.017, 0.014),
      new THREE.Vector2(0.014, 0.034),
      new THREE.Vector2(0.016, 0.052),
      new THREE.Vector2(0.009, 0.052),
    ];
    const hiderGeo = new THREE.LatheGeometry(hiderPts, 12);
    hiderGeo.rotateX(-Math.PI / 2);
    const hiderMesh = new THREE.Mesh(hiderGeo, steelBarrelMat);
    hiderMesh.position.set(0, 0.022, muzzleStartZ);
    muzzle.add(hiderMesh);
  }

  const muzzleTipAnchor = new THREE.Object3D();
  muzzleTipAnchor.position.set(0, 0.022, muzzleStartZ - muzzleLen - 0.02);
  muzzle.add(muzzleTipAnchor);

  const flashGeo = new THREE.ConeGeometry(0.068, 0.24, 6);
  flashGeo.rotateX(-Math.PI / 2);
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xfdba74,
    transparent: true,
    opacity: 0.9,
  });
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.position.copy(muzzleTipAnchor.position).add(new THREE.Vector3(0, 0, -0.09));
  muzzleFlash.visible = false;
  muzzle.add(muzzleFlash);

  // 5. Sculpted Optics (Iron / Red Dot / ACOG 4x / 1-6x LPVO / Thermal)
  let adsHeight = 0.078;

  if (loadout.optics === 'optics_red_dot') {
    adsHeight = 0.09;
    const hoodGeo = createExtrudedProfile(
      [
        [-0.032, -0.02],
        [0.032, -0.02],
        [0.026, 0.022],
        [-0.026, 0.022],
      ],
      0.044,
      0.003,
    );
    hoodGeo.rotateY(Math.PI / 2);
    const hood = new THREE.Mesh(hoodGeo, metalReceiverMat);
    hood.position.set(0, 0.09, -0.02);
    optics.add(hood);

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.034, 0.03), lensMat);
    glass.position.set(0, 0.09, -0.018);
    optics.add(glass);

    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0024, 8, 8), redDotEmissiveMat);
    dot.position.set(0, 0.09, -0.02);
    optics.add(dot);
  } else if (loadout.optics === 'optics_acog_4x' || loadout.optics === 'optics_lpvo_6x') {
    const isLpvo = loadout.optics === 'optics_lpvo_6x';
    adsHeight = 0.104;
    const scopePts = [
      new THREE.Vector2(0.024, 0),
      new THREE.Vector2(0.021, 0.03),
      new THREE.Vector2(0.016, 0.05),
      new THREE.Vector2(0.016, isLpvo ? 0.155 : 0.115),
      new THREE.Vector2(isLpvo ? 0.029 : 0.027, isLpvo ? 0.185 : 0.145),
      new THREE.Vector2(isLpvo ? 0.029 : 0.027, isLpvo ? 0.235 : 0.185),
    ];
    const scopeGeo = new THREE.LatheGeometry(scopePts, 16);
    scopeGeo.rotateX(-Math.PI / 2);
    const scopeMesh = new THREE.Mesh(scopeGeo, metalReceiverMat);
    scopeMesh.position.set(0, 0.102, 0.06);
    optics.add(scopeMesh);

    const turret = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.01, 0.018, 10),
      accentBrassMat,
    );
    turret.position.set(0, 0.124, -0.02);
    optics.add(turret);

    const frontGlass = new THREE.Mesh(
      new THREE.CircleGeometry(isLpvo ? 0.027 : 0.024, 16),
      lensMat,
    );
    frontGlass.position.set(0, 0.102, isLpvo ? -0.176 : -0.126);
    frontGlass.rotation.y = Math.PI;
    optics.add(frontGlass);
  } else if (loadout.optics === 'optics_thermal') {
    adsHeight = 0.105;
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.054, 0.052, 0.135),
      metalReceiverMat,
    );
    body.position.set(0, 0.098, -0.02);
    optics.add(body);

    const hood = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.022, 0.035, 14),
      steelBarrelMat,
    );
    hood.rotation.x = Math.PI / 2;
    hood.position.set(0, 0.098, -0.098);
    optics.add(hood);

    const flirGlass = new THREE.Mesh(new THREE.CircleGeometry(0.02, 14), lensMat);
    flirGlass.rotation.y = Math.PI;
    flirGlass.position.set(0, 0.098, -0.116);
    optics.add(flirGlass);
  } else {
    adsHeight = 0.088;
    const rearRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.01, 0.003, 8, 14),
      steelBarrelMat,
    );
    rearRing.position.set(0, 0.078, 0.075);
    optics.add(rearRing);

    const frontBlade = new THREE.Mesh(
      new THREE.ConeGeometry(0.004, 0.022, 6),
      accentBrassMat,
    );
    frontBlade.position.set(0, 0.078, -recLength * 0.5 - hgLength * 0.8);
    optics.add(frontBlade);
  }

  // 6. Sculpted Magazine (Color band shows ammo type: AP=cyan, HP=red, Tracer=amber)
  const ammoBandMat =
    loadout.ammo === 'ammo_ap'
      ? new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      : loadout.ammo === 'ammo_hp'
        ? new THREE.MeshBasicMaterial({ color: 0xf43f5e })
        : loadout.ammo === 'ammo_tracer_he'
          ? new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
          : accentBrassMat;

  if (loadout.optics === 'optics_iron') {
    adsHeight = 0.078;
  }

  if (isM32) {
    // 6-Chamber 40mm Revolving Drum + Stubby Heavy Launcher Barrel
    const drumMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.068, 0.11, 12),
      metalReceiverMat,
    );
    drumMesh.rotation.x = Math.PI / 2;
    drumMesh.position.set(0, -0.004, -0.02);
    magazine.add(drumMesh);
    for (let c = 0; c < 6; c++) {
      const ang = (c / 6) * Math.PI * 2;
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.018, 0.115, 8),
        accentBrassMat,
      );
      cap.rotation.x = Math.PI / 2;
      cap.position.set(
        Math.cos(ang) * 0.038,
        -0.004 + Math.sin(ang) * 0.038,
        -0.02,
      );
      magazine.add(cap);
    }
  } else if (isShotgun) {
    for (let s = 0; s < 4; s++) {
      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.007, 0.007, 0.044, 8),
        ammoBandMat,
      );
      shell.position.set(-0.029, 0.015, -0.04 + s * 0.02);
      magazine.add(shell);
    }
  } else if (isLmg || loadout.magazine === 'mag_drum_50') {
    if (isLmg) {
      const boxGeo = createExtrudedProfile(
        [
          [-0.06, -0.055],
          [0.06, -0.055],
          [0.065, 0.045],
          [-0.065, 0.045],
        ],
        0.095,
        0.005,
      );
      const boxMesh = new THREE.Mesh(boxGeo, polymerMat);
      boxMesh.position.set(0, -0.08, -0.04);
      magazine.add(boxMesh);
    } else {
      const drumL = new THREE.Mesh(
        new THREE.CylinderGeometry(0.056, 0.056, 0.052, 18),
        polymerMat,
      );
      drumL.rotation.x = Math.PI / 2;
      drumL.position.set(-0.042, -0.125, -0.04);
      const drumR = drumL.clone();
      drumR.position.x = 0.042;
      magazine.add(drumL, drumR);
    }
  } else {
    const magLen = loadout.magazine === 'mag_fast_20' ? 0.11 : 0.165;
    const curveShift = isAk ? 0.036 : 0.022;
    const magGeo = createExtrudedProfile(
      [
        [-0.024, 0.06],
        [0.024, 0.06],
        [0.024 - curveShift, 0.06 - magLen],
        [-0.024 - curveShift, 0.06 - magLen],
      ],
      0.026,
      0.003,
    );
    magGeo.rotateY(Math.PI / 2);
    const magMesh = new THREE.Mesh(magGeo, polymerMat);
    magMesh.position.set(0, -0.08 - (magLen - 0.11) * 0.35, -0.045);
    magazine.add(magMesh);

    const band = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.012, 0.052),
      ammoBandMat,
    );
    band.position.set(0, -0.09, -0.045);
    magazine.add(band);
  }

  // 7. Sculpted Underbarrel (Vertical / Angled / Tactical Laser / Bipod)
  const gripZ = -recLength * 0.5 - hgLength * 0.52;
  if (loadout.underbarrel === 'under_vertical_grip') {
    const vgPts = [
      new THREE.Vector2(0.017, 0),
      new THREE.Vector2(0.015, 0.018),
      new THREE.Vector2(0.013, 0.05),
      new THREE.Vector2(0.016, 0.082),
      new THREE.Vector2(0.011, 0.092),
    ];
    const vgGeo = new THREE.LatheGeometry(vgPts, 12);
    vgGeo.rotateX(Math.PI);
    const vgMesh = new THREE.Mesh(vgGeo, polymerMat);
    vgMesh.position.set(0, -0.01, gripZ);
    underbarrel.add(vgMesh);
  } else if (loadout.underbarrel === 'under_angled_grip') {
    const agGeo = createExtrudedProfile(
      [
        [-0.055, 0.01],
        [0.055, 0.01],
        [0.035, -0.028],
        [-0.025, -0.014],
      ],
      0.028,
      0.003,
    );
    agGeo.rotateY(Math.PI / 2);
    const agMesh = new THREE.Mesh(agGeo, polymerMat);
    agMesh.position.set(0, -0.018, gripZ);
    underbarrel.add(agMesh);
  } else if (loadout.underbarrel === 'under_laser') {
    const laserBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.026, 0.075),
      metalReceiverMat,
    );
    laserBox.position.set(0.028, 0.018, gripZ);
    const emitter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 0.014, 8),
      redDotEmissiveMat,
    );
    emitter.rotation.x = Math.PI / 2;
    emitter.position.set(0.028, 0.018, gripZ - 0.042);

    const beamGeo = new THREE.CylinderGeometry(0.0018, 0.0018, 12, 6);
    beamGeo.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.45,
    });
    laserBeam = new THREE.Mesh(beamGeo, beamMat);
    laserBeam.position.set(0.028, 0.018, gripZ - 6.05);
    laserBeam.visible = false;
    underbarrel.add(laserBox, emitter, laserBeam);
  } else if (loadout.underbarrel === 'under_bipod') {
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(0.038, 0.022, 0.04),
      steelBarrelMat,
    );
    block.position.set(0, -0.014, gripZ - 0.03);
    underbarrel.add(block);

    [-1, 1].forEach((side) => {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.006, 0.005, 0.14, 8),
        steelBarrelMat,
      );
      leg.rotation.z = side * 0.28;
      leg.position.set(side * 0.032, -0.08, gripZ - 0.03);
      underbarrel.add(leg);
    });
  }

  root.add(receiver, stock, barrel, muzzle, optics, magazine, underbarrel);

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj !== laserBeam) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  const baseOffsets: Record<string, THREE.Vector3> = {
    receiver: new THREE.Vector3(0, 0, 0),
    stock: new THREE.Vector3(0, 0, 0),
    barrel: new THREE.Vector3(0, 0, 0),
    muzzle: new THREE.Vector3(0, 0, 0),
    optics: new THREE.Vector3(0, 0, 0),
    magazine: new THREE.Vector3(0, 0, 0),
    underbarrel: new THREE.Vector3(0, 0, 0),
  };

  const explodeDirs: Record<string, THREE.Vector3> = {
    receiver: new THREE.Vector3(0, 0, 0),
    stock: new THREE.Vector3(0, 0, 0.18),
    barrel: new THREE.Vector3(0, 0, -0.16),
    muzzle: new THREE.Vector3(0, 0, -0.32),
    optics: new THREE.Vector3(0, 0.14, 0),
    magazine: new THREE.Vector3(0, -0.16, 0),
    underbarrel: new THREE.Vector3(0, -0.11, -0.12),
  };

  return {
    root,
    parts: {
      receiver,
      barrel,
      muzzle,
      optics,
      magazine,
      underbarrel,
      stock,
    },
    baseOffsets,
    explodeDirs,
    muzzleTipAnchor,
    muzzleFlash,
    laserBeam,
    adsAnchorOffset: new THREE.Vector3(0, -adsHeight, -0.26),
  };
}
