import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Award,
  Bomb,
  Camera,
  ChevronDown,
  ChevronUp,
  Coins,
  Crosshair,
  Eye,
  Flame,
  HeartPulse,
  PackagePlus,
  Radio,
  RotateCcw,
  Settings,
  Shield,
  ShoppingBag,
  Sliders,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import {
  MAP_CONFIGS,
  WEAPON_PLATFORMS,
  computeWeaponStats,
} from '../data/weapons';
import { stepTacticalAi } from '../engine/aiBrain';
import { audioEngine } from '../engine/audioEngine';
import {
  BallisticStepCallbacks,
  BallisticsWorldSimulation,
  BotActor,
} from '../engine/ballisticsPhysics';
import {
  buildArticulatedSoldier,
  buildMapScene,
  spawnSurvivalWave,
} from '../engine/mapBuilder';
import { getTerrainHeight } from '../engine/terrain';
import { buildProceduralWeapon, WeaponAssembly } from '../engine/weaponBuilder';
import {
  AiDifficulty,
  CameraPerspective,
  FireMode,
  LoadoutSelection,
  MapId,
  MatchFeedItem,
  MatchMode,
  MatchReport,
  PlayerProgression,
  PlayerSettings,
  ShotTelemetry,
  SquadOrder,
  WeaponSkinId,
} from '../types/ballistics';

interface CombatArenaProps {
  mapId: MapId;
  initialMatchMode?: MatchMode;
  weaponId: string;
  setWeaponId: (id: string) => void;
  sidearmId: string;
  skinId: WeaponSkinId;
  loadout: LoadoutSelection;
  progression: PlayerProgression;
  settings: PlayerSettings;
  setSettings: React.Dispatch<React.SetStateAction<PlayerSettings>>;
  onBuyWeapon: (weaponId: string, price: number) => boolean;
  onSpendCredits: (amount: number) => boolean;
  onRecordProgress: (delta: Partial<PlayerProgression>) => void;
  onBackToGunsmith: () => void;
}

const PERSPECTIVE_LABELS: Record<CameraPerspective, string> = {
  first_person: '第一人稱 FPS',
  third_person: '第三人稱越肩',
  tactical_wide: '戰術廣角視角',
};

const COMPASS_LABELS: Array<{ deg: number; label: string }> = [
  { deg: 0, label: 'N' },
  { deg: 45, label: 'NE' },
  { deg: 90, label: 'E' },
  { deg: 135, label: 'SE' },
  { deg: 180, label: 'S' },
  { deg: 225, label: 'SW' },
  { deg: 270, label: 'W' },
  { deg: 315, label: 'NW' },
];

const SQUAD_ORDER_LABELS: Record<SquadOrder, string> = {
  follow: '跟隨推進',
  hold_zone: '據點防守',
  assault: '全線突擊',
  regroup: '集結救援',
};

// Pre-allocated scratch vectors
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _moveVec = new THREE.Vector3();
const _shootDir = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _centerNdc = new THREE.Vector2(0, 0);
const _desiredCamPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _camRayDir = new THREE.Vector3();
const _camRay = new THREE.Ray();
const _camHit = new THREE.Vector3();

export const CombatArena: React.FC<CombatArenaProps> = ({
  mapId,
  initialMatchMode,
  weaponId,
  setWeaponId,
  sidearmId,
  skinId,
  loadout,
  progression,
  settings,
  setSettings,
  onBuyWeapon,
  onSpendCredits,
  onRecordProgress,
  onBackToGunsmith,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const radarCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [activeSlot, setActiveSlot] = useState<'primary' | 'secondary'>(
    'primary',
  );
  const activeWeaponDef = useMemo(() => {
    const id = activeSlot === 'secondary' ? sidearmId : weaponId;
    return WEAPON_PLATFORMS.find((w) => w.id === id) ?? WEAPON_PLATFORMS[0];
  }, [activeSlot, sidearmId, weaponId]);

  const primaryWeaponDef = useMemo(
    () => WEAPON_PLATFORMS.find((w) => w.id === weaponId) ?? WEAPON_PLATFORMS[0],
    [weaponId],
  );
  const sidearmWeaponDef = useMemo(
    () => WEAPON_PLATFORMS.find((w) => w.id === sidearmId) ?? WEAPON_PLATFORMS[10],
    [sidearmId],
  );

  const primaryStats = useMemo(
    () => computeWeaponStats(primaryWeaponDef, loadout),
    [primaryWeaponDef, loadout],
  );
  const sidearmStats = useMemo(
    () =>
      computeWeaponStats(sidearmWeaponDef, {
        muzzle: 'muzzle_flash_hider',
        barrel: 'barrel_standard',
        optics: 'optics_iron',
        magazine: 'mag_standard_30',
        underbarrel: 'under_none',
        stock: 'stock_standard',
        ammo: 'ammo_fmj',
      }),
    [sidearmWeaponDef],
  );

  const activeStats = activeSlot === 'secondary' ? sidearmStats : primaryStats;
  const mapConfig = MAP_CONFIGS[mapId];

  const [matchMode, setMatchMode] = useState<MatchMode>(
    mapId === 'range'
      ? 'range'
      : initialMatchMode && initialMatchMode !== 'range'
        ? initialMatchMode
        : 'tdm',
  );
  const [perspective, setPerspective] =
    useState<CameraPerspective>('first_person');
  const [pointerLocked, setPointerLocked] = useState(false);
  const [isAds, setIsAds] = useState(false);
  const [ammo, setAmmo] = useState(activeStats.magCapacity);
  const [reserveAmmo, setReserveAmmo] = useState(activeStats.maxReserveAmmo);
  const [isReloading, setIsReloading] = useState(false);
  const [fireMode, setFireMode] = useState<FireMode>(activeWeaponDef.fireMode);
  const [zeroingM, setZeroingM] = useState<number>(100);
  const [lpvoZoom, setLpvoZoom] = useState<number>(4.0);
  const [scopeOverride, setScopeOverride] = useState<
    'equip' | 'red_dot' | 'acog_4x' | 'lpvo_6x' | 'thermal'
  >('equip');
  const [flashlightOn, setFlashlightOn] = useState<boolean>(
    Boolean(mapConfig.isNight),
  );
  const [stanceLabel, setStanceLabel] = useState<
    '站立' | '蹲伏' | '臥倒' | '滑鏟' | '飛撲' | '翻滾' | '翻越'
  >('站立');
  const [leanDir, setLeanDir] = useState<-1 | 0 | 1>(0);
  const [playerHp, setPlayerHp] = useState(100);
  const [playerArmor, setPlayerArmor] = useState(50);
  const [headingDeg, setHeadingDeg] = useState(0);

  // Equipment, Explosives, Killstreak & Squad State
  const [fragCount, setFragCount] = useState(2);
  const [smokeCount, setSmokeCount] = useState(2);
  const [flashCount, setFlashCount] = useState(2);
  const [c4Count, setC4Count] = useState(2);
  const [c4PlantedCount, setC4PlantedCount] = useState(0);
  const [mineCount, setMineCount] = useState(2);
  const [medkitCount, setMedkitCount] = useState(2);
  const [killstreak, setKillstreak] = useState(0);
  const [uavTimer, setUavTimer] = useState(0);
  const [squadOrder, setSquadOrder] = useState<SquadOrder>('follow');
  const [interactPrompt, setInteractPrompt] = useState<string | null>(null);

  // Mode-specific HUD state
  const [blueScore, setBlueScore] = useState(0);
  const [redScore, setRedScore] = useState(0);
  const [zoneOwners, setZoneOwners] = useState<
    Record<'A' | 'B' | 'C', 'neutral' | 'blue' | 'red'>
  >({ A: 'neutral', B: 'neutral', C: 'neutral' });
  const [survivalWave, setSurvivalWave] = useState(1);
  const [bombCountdown, setBombCountdown] = useState<number | null>(null);
  const [bombSiteLabel, setBombSiteLabel] = useState<'A' | 'B' | null>(null);
  const [rangeDrillTimer, setRangeDrillTimer] = useState<number | null>(null);
  const [rangeDrillHits, setRangeDrillHits] = useState(0);

  const [lastTelemetry, setLastTelemetry] = useState<ShotTelemetry | null>(null);
  const [feed, setFeed] = useState<MatchFeedItem[]>([]);
  const [hitmarker, setHitmarker] = useState<'none' | 'body' | 'head'>('none');
  const [damageFlash, setDamageFlash] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [muted, setMuted] = useState(audioEngine.muted);
  const [resetCounter, setResetCounter] = useState(0);
  const [matchReport, setMatchReport] = useState<MatchReport | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Refs for stable access inside WebGL tick loop
  const activeSlotRef = useRef(activeSlot);
  activeSlotRef.current = activeSlot;
  const activeWeaponDefRef = useRef(activeWeaponDef);
  activeWeaponDefRef.current = activeWeaponDef;
  const activeStatsRef = useRef(activeStats);
  activeStatsRef.current = activeStats;
  const primaryStatsRef = useRef(primaryStats);
  primaryStatsRef.current = primaryStats;
  const sidearmStatsRef = useRef(sidearmStats);
  sidearmStatsRef.current = sidearmStats;
  const matchModeRef = useRef(matchMode);
  matchModeRef.current = matchMode;
  const perspectiveRef = useRef(perspective);
  perspectiveRef.current = perspective;
  const shopOpenRef = useRef(shopOpen);
  shopOpenRef.current = shopOpen;
  const settingsOpenRef = useRef(settingsOpen);
  settingsOpenRef.current = settingsOpen;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const squadOrderRef = useRef(squadOrder);
  squadOrderRef.current = squadOrder;
  const fireModeRef = useRef(fireMode);
  fireModeRef.current = fireMode;
  const zeroingMRef = useRef(zeroingM);
  zeroingMRef.current = zeroingM;
  const lpvoZoomRef = useRef(lpvoZoom);
  lpvoZoomRef.current = lpvoZoom;
  const scopeOverrideRef = useRef(scopeOverride);
  scopeOverrideRef.current = scopeOverride;
  const flashlightOnRef = useRef(flashlightOn);
  flashlightOnRef.current = flashlightOn;
  const onRecordProgressRef = useRef(onRecordProgress);
  onRecordProgressRef.current = onRecordProgress;

  // Imperative bridge callbacks from UI buttons to simulation
  const resupplySignalRef = useRef<((amount: number) => void) | null>(null);
  const swapWeaponSignalRef = useRef<
    ((slot: 'primary' | 'secondary', wId: string) => void) | null
  >(null);
  const actionSignalRef = useRef<
    | ((
        action:
          | 'melee'
          | 'frag'
          | 'smoke'
          | 'flash'
          | 'c4'
          | 'mine'
          | 'medkit'
          | 'uav'
          | 'supply_drop'
          | 'artillery'
          | 'interact'
          | 'inspect'
          | 'prone'
          | 'crouch'
          | 'dive'
          | 'roll'
          | 'vault'
          | 'ads_toggle'
          | 'cycle_scope'
          | 'zoom_in'
          | 'zoom_out',
      ) => void)
    | null
  >(null);

  useEffect(() => {
    setFireMode(activeWeaponDef.fireMode);
  }, [activeWeaponDef]);

  useEffect(() => {
    swapWeaponSignalRef.current?.(
      activeSlot,
      activeSlot === 'secondary' ? sidearmId : weaponId,
    );
  }, [activeSlot, sidearmId, weaponId, loadout, skinId]);

  useEffect(() => {
    setMatchMode(
      mapId === 'range'
        ? 'range'
        : initialMatchMode && initialMatchMode !== 'range'
          ? initialMatchMode
          : 'tdm',
    );
    setBlueScore(0);
    setRedScore(0);
    setMatchReport(null);
    setSurvivalWave(1);
    setBombCountdown(null);
    setBombSiteLabel(null);
    setRangeDrillTimer(null);
    setRangeDrillHits(0);
    setPlayerHp(100);
    setPlayerArmor(50);
    setFragCount(2);
    setSmokeCount(2);
    setFlashCount(2);
    setC4Count(2);
    setC4PlantedCount(0);
    setMineCount(2);
    setMedkitCount(2);
    setKillstreak(0);
    setUavTimer(0);
    setLastTelemetry(null);
    setFeed([]);
    setFlashlightOn(Boolean(mapConfig.isNight));
  }, [mapId, initialMatchMode, resetCounter, mapConfig.isNight]);

  const cyclePerspective = () => {
    setPerspective((prev) =>
      prev === 'first_person'
        ? 'third_person'
        : prev === 'third_person'
          ? 'tactical_wide'
          : 'first_person',
    );
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    let isSoftwareGl = true;
    try {
      isSoftwareGl = (() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const width = Math.max(container.clientWidth, 320);
      const height = Math.max(container.clientHeight, 320);

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = mapConfig.isNight ? 1.28 : 1.14;
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
      );
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.appendChild(renderer.domElement);
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : '無法初始化 3D 戰場 WebGL',
      );
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(mapConfig.skyHex);
    scene.fog = new THREE.FogExp2(mapConfig.fogHex, mapConfig.fogDensity);

    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // Fallback to scene lights if PMREM fails
    }

    const camera = new THREE.PerspectiveCamera(
      settingsRef.current.fov,
      width / height,
      0.14,
      650,
    );
    const yawPitch = { yaw: 0, pitch: 0 };

    // Lighting
    const hemi = new THREE.HemisphereLight(
      mapId === 'desert'
        ? 0xfde68a
        : mapId === 'night_city'
          ? 0x475569
          : 0xcbd5e1,
      mapId === 'desert'
        ? 0x5c4028
        : mapId === 'night_city'
          ? 0x0f172a
          : 0x1e293b,
      mapConfig.isNight ? 0.55 : 0.82,
    );
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(
      mapConfig.sunHex,
      mapConfig.sunIntensity,
    );
    sun.position.set(42, 72, 30);
    sun.castShadow = !isSoftwareGl;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -95;
    sun.shadow.camera.right = 95;
    sun.shadow.camera.top = 95;
    sun.shadow.camera.bottom = -95;
    sun.shadow.camera.far = 260;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);

    // Tactical Flashlight attached to camera
    const flashlight = new THREE.SpotLight(0xfffbeb, 55, 58, Math.PI / 5, 0.45, 1.4);
    flashlight.position.set(0.18, -0.08, -0.2);
    flashlight.target.position.set(0, -0.08, -14);
    camera.add(flashlight);
    camera.add(flashlight.target);
    flashlight.visible = flashlightOnRef.current;

    // Build Map & Smart AI Actors
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const builtMap = buildMapScene(
      mapId,
      maxAniso,
      isSoftwareGl,
      settingsRef.current.squadSize,
    );
    scene.add(builtMap.mapGroup);

    const playerFootPos = builtMap.playerSpawn.clone();
    playerFootPos.y = Math.max(
      builtMap.getHeightAt(playerFootPos.x, playerFootPos.z),
      mapId === 'range' ? 0.22 : -999,
    );
    const playerEyeOffset = 1.72;
    camera.position.set(
      playerFootPos.x,
      playerFootPos.y + playerEyeOffset,
      playerFootPos.z,
    );

    const viewmodelRig = new THREE.Group();
    camera.add(viewmodelRig);
    scene.add(camera);

    let weaponViewmodel: WeaponAssembly = buildProceduralWeapon(
      activeSlotRef.current === 'secondary' ? sidearmId : weaponId,
      activeSlotRef.current === 'secondary'
        ? {
            muzzle: 'muzzle_flash_hider',
            barrel: 'barrel_standard',
            optics: 'optics_iron',
            magazine: 'mag_standard_30',
            underbarrel: 'under_none',
            stock: 'stock_standard',
            ammo: 'ammo_fmj',
          }
        : loadout,
      isSoftwareGl,
      skinId,
    );
    viewmodelRig.add(weaponViewmodel.root);

    const playerAvatar = buildArticulatedSoldier(
      'blue',
      weaponId,
      loadout,
      builtMap.disposables,
    );
    playerAvatar.group.visible = false;
    scene.add(playerAvatar.group);

    const simulation = new BallisticsWorldSimulation(scene, mapId);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Dual-slot Ammo Tracking (Primary vs Sidearm)
    const ammoPool = {
      primaryMag: primaryStatsRef.current.magCapacity,
      primaryRes: primaryStatsRef.current.maxReserveAmmo,
      sidearmMag: sidearmStatsRef.current.magCapacity,
      sidearmRes: sidearmStatsRef.current.maxReserveAmmo,
    };

    const getCurMag = () =>
      activeSlotRef.current === 'secondary'
        ? ammoPool.sidearmMag
        : ammoPool.primaryMag;
    const setCurMag = (v: number) => {
      if (activeSlotRef.current === 'secondary') ammoPool.sidearmMag = v;
      else ammoPool.primaryMag = v;
      setAmmo(v);
    };
    const getCurRes = () =>
      activeSlotRef.current === 'secondary'
        ? ammoPool.sidearmRes
        : ammoPool.primaryRes;
    const setCurRes = (v: number) => {
      if (activeSlotRef.current === 'secondary') ammoPool.sidearmRes = v;
      else ammoPool.primaryRes = v;
      setReserveAmmo(v);
    };

    setAmmo(getCurMag());
    setReserveAmmo(getCurRes());

    const disposeGroup = (group: THREE.Object3D) => {
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material.dispose();
          }
        }
      });
    };

    swapWeaponSignalRef.current = (
      slot: 'primary' | 'secondary',
      nextWeaponId: string,
    ) => {
      viewmodelRig.remove(weaponViewmodel.root);
      disposeGroup(weaponViewmodel.root);
      const targetLoadout =
        slot === 'secondary'
          ? {
              muzzle: 'muzzle_flash_hider',
              barrel: 'barrel_standard',
              optics: 'optics_iron',
              magazine: 'mag_standard_30',
              underbarrel: 'under_none',
              stock: 'stock_standard',
              ammo: 'ammo_fmj',
            }
          : loadout;
      weaponViewmodel = buildProceduralWeapon(
        nextWeaponId,
        targetLoadout,
        isSoftwareGl,
        skinId,
      );
      weaponViewmodel.root.position.y = -0.34;
      viewmodelRig.add(weaponViewmodel.root);
      if (slot === 'primary') {
        ammoPool.primaryMag = primaryStatsRef.current.magCapacity;
        ammoPool.primaryRes = primaryStatsRef.current.maxReserveAmmo;
      }
      setAmmo(getCurMag());
      setReserveAmmo(getCurRes());
    };

    // Input & Combat Mutable State
    const keys: Record<string, boolean> = {};
    let isFiring = false;
    let adsActive = false;
    let reloading = false;
    let reloadElapsed = 0;
    let fireCooldown = 0;
    let burstRemaining = 0;
    let burstGap = 0;
    let recoilPitchOffset = 0;
    let recoilYawOffset = 0;
    let recoilKickZ = 0;
    let muzzleFlashTimer = 0;
    let playerVerticalVel = 0;
    let isGrounded = true;
    let isProne = false;
    let isCrouchToggled = false;
    let slideTimer = 0;
    let diveTimer = 0;
    const diveDir = new THREE.Vector3();
    let rollTimer = 0;
    const rollDir = new THREE.Vector3();
    let vaultTimer = 0;
    const vaultDir = new THREE.Vector3();
    let footstepTimer = 0;
    let explosionShake = 0;
    let meleeTimer = 0;
    let inspectTimer = 0;
    let leanState: -1 | 0 | 1 = 0;
    let currentLeanOffset = 0;
    let currentHp = 100;
    let currentArmor = 50;
    let fragsLeft = 2;
    let smokesLeft = 2;
    let flashesLeft = 2;
    let c4Left = 2;
    let minesLeft = 2;
    let medkitsLeft = 2;
    let streakCount = 0;
    let activeUavTime = 0;
    let breathStamina = 1.0;
    let rmbDownTime = 0;
    let wasAdsOnRmbDown = false;
    let thermalHighlightActive = false;

    // Match Stats for After-Action Report (AAR)
    let matchKills = 0;
    let matchDeaths = 0;
    let matchAssists = 0;
    let matchHeadshots = 0;
    let matchFired = 0;
    let matchHits = 0;
    let matchPens = 0;
    let matchRicochets = 0;
    let matchDamage = 0;
    let matchLongestKill = 0;
    let matchCreditsEarned = 0;
    let currentWave = 1;
    let waveTransitionTimer = 0;
    let plantedSite: 'A' | 'B' | null = null;
    let bombFuseTimer = 0;
    let drillActive = false;
    let drillRemaining = 0;
    let drillHits = 0;

    let walkBobPhase = 0;
    let hitmarkerTimer = 0;
    let damageFlashTimer = 0;
    let domTickTimer = 0;
    let radarTickTimer = 0;
    let compassTickTimer = 0;
    let feedIdSeq = 1;
    let semiShotConsumed = false;
    let dragLooking = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let matchOver = false;
    let elapsedTime = 0;
    const smoothedCamPos = camera.position.clone();

    const zoneOwnerMap: Record<'A' | 'B' | 'C', 'neutral' | 'blue' | 'red'> = {
      A: 'neutral',
      B: 'neutral',
      C: 'neutral',
    };

    const pushFeed = (text: string, kind: MatchFeedItem['kind']) => {
      const item: MatchFeedItem = {
        id: ++feedIdSeq,
        text,
        kind,
        timestamp: Date.now(),
      };
      setFeed((prev) => [item, ...prev].slice(0, 6));
    };

    const finalizeMatch = (winnerText: string, bonusCredits = 0, finalBlue = 0, finalRed = 0) => {
      if (matchOver) return;
      matchOver = true;
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }
      if (bonusCredits > 0) {
        matchCreditsEarned += bonusCredits;
        onRecordProgressRef.current({ credits: bonusCredits, xp: 150 });
      }
      setMatchReport({
        winnerText,
        blueScore: finalBlue,
        redScore: finalRed,
        kills: matchKills,
        deaths: matchDeaths,
        assists: matchAssists,
        headshots: matchHeadshots,
        shotsFired: matchFired,
        shotsHit: matchHits,
        penetrations: matchPens,
        ricochets: matchRicochets,
        damageDealt: matchDamage,
        longestKillM: Number(matchLongestKill.toFixed(1)),
        creditsEarned: matchCreditsEarned,
        mode: matchModeRef.current,
        mapId,
        mvpName: matchKills >= 3 ? 'VANGUARD (你)' : 'ALPHA 突擊員',
      });
    };

    resupplySignalRef.current = (roundsToAdd: number) => {
      const st = activeStatsRef.current;
      const updated = Math.min(
        st.maxReserveAmmo * 2,
        getCurRes() + roundsToAdd,
      );
      setCurRes(updated);
      c4Left = Math.min(3, c4Left + 1);
      minesLeft = Math.min(3, minesLeft + 1);
      fragsLeft = Math.min(3, fragsLeft + 1);
      setC4Count(c4Left);
      setMineCount(minesLeft);
      setFragCount(fragsLeft);
      audioEngine.playReload('in');
      pushFeed(`補給彈藥 +${roundsToAdd} 發 · +1 C4/地雷/手榴彈`, 'economy');
    };

    const getEffectiveScopeType = () =>
      scopeOverrideRef.current === 'equip'
        ? activeStatsRef.current.scopeType
        : scopeOverrideRef.current;

    const physicsCallbacks: BallisticStepCallbacks = {
      onShotTelemetry: (t) => setLastTelemetry(t),
      onBulletFlyby: () => {
        audioEngine.playBulletCrack();
      },
      onGrenadeBounce: () => {
        audioEngine.playGrenadeBounce();
      },
      onC4Beep: () => {
        audioEngine.playC4Beep(false);
      },
      onDestructibleBreak: (surface) => {
        audioEngine.playImpact(surface, false);
        pushFeed(
          `${surface === 'glass' ? '強化玻璃' : '木板掩體'}已被火力擊碎`,
          'penetration',
        );
      },
      onExplosion: (_center, source, kills, distanceToPlayer) => {
        audioEngine.playExplosion(distanceToPlayer);
        explosionShake = Math.min(
          1.0,
          explosionShake + Math.max(0.14, 1 - distanceToPlayer / 44),
        );
        if (source === 'barrel' && kills > 0) {
          onRecordProgressRef.current({
            barrelKills: kills,
            credits: kills * 120,
            xp: kills * 50,
          });
          matchCreditsEarned += kills * 120;
          pushFeed(`引爆油桶連殺 ${kills} 名敵軍 (+$${kills * 120})`, 'explosion');
        } else if (
          (source === 'frag' ||
            source === 'artillery' ||
            source === 'rocket' ||
            source === 'grenade_40mm' ||
            source === 'c4' ||
            source === 'mine') &&
          kills > 0
        ) {
          const bonus = source === 'c4' || source === 'rocket' ? 140 : 100;
          onRecordProgressRef.current({
            grenadeKills: kills,
            credits: kills * bonus,
            xp: kills * 45,
          });
          matchCreditsEarned += kills * bonus;
          const label =
            source === 'rocket'
              ? 'RPG 火箭彈'
              : source === 'grenade_40mm'
                ? '40mm 榴彈'
                : source === 'c4'
                  ? '遙控 C4'
                  : source === 'mine'
                    ? '感應地雷'
                    : source === 'artillery'
                      ? '戰術砲擊'
                      : '破片手榴彈';
          pushFeed(`${label} 爆破擊殺 ${kills} 名敵軍 (+$${kills * bonus})`, 'explosion');
        }
      },
      onFlashbang: (_center, blinded) => {
        audioEngine.playFlashbang();
        if (blinded > 0) {
          pushFeed(`閃光彈致盲了 ${blinded} 名敵軍！`, 'objective');
        }
      },
      onSmokeDeployed: () => {
        audioEngine.playSmokeHiss();
      },
      onSurfaceHit: (surface, isRicochet, distM, penetrated) => {
        audioEngine.playImpact(surface, isRicochet);
        if (surface === 'target') {
          if (drillActive) {
            drillHits++;
            setRangeDrillHits(drillHits);
          }
          matchCreditsEarned += 25;
          onRecordProgressRef.current({ credits: 25, xp: 10 });
        }
        if (isRicochet) {
          matchRicochets++;
          matchCreditsEarned += 40;
          onRecordProgressRef.current({
            ricochetHits: 1,
            xp: 12,
            credits: 40,
          });
          pushFeed(`鋼板跳彈 (${distM.toFixed(1)}m · +$40)`, 'ricochet');
        } else if (penetrated) {
          matchPens++;
          matchCreditsEarned += 50;
          onRecordProgressRef.current({
            penetrationHits: 1,
            xp: 15,
            credits: 50,
          });
          pushFeed(
            `穿透掩體命中 (${distM.toFixed(1)}m · +$50)`,
            'penetration',
          );
        }
      },
      onPlayerHit: (dmg) => {
        if (mapId === 'range' || matchOver) return;
        let rem = dmg;
        if (currentArmor > 0) {
          const absorbed = Math.min(currentArmor, Math.round(dmg * 0.6));
          currentArmor -= absorbed;
          rem -= absorbed;
          setPlayerArmor(currentArmor);
        }
        currentHp -= rem;
        damageFlashTimer = 0.22;
        setDamageFlash(true);
        if (currentHp <= 0) {
          matchDeaths++;
          streakCount = 0;
          setKillstreak(0);
          if (matchModeRef.current === 'survival') {
            currentHp = 0;
            setPlayerHp(0);
            finalizeMatch(
              `防線失守 — 成功堅守至第 ${currentWave} 波`,
              currentWave * 120,
              currentWave,
              0,
            );
            return;
          }
          currentHp = 100;
          currentArmor = 50;
          setPlayerArmor(50);
          isProne = false;
          isCrouchToggled = false;
          const spY = builtMap.getHeightAt(
            builtMap.playerSpawn.x,
            builtMap.playerSpawn.z,
          );
          playerFootPos.set(
            builtMap.playerSpawn.x,
            spY,
            builtMap.playerSpawn.z,
          );
          setRedScore((s) => {
            const next = s + 1;
            if (matchModeRef.current === 'tdm' && next >= 50) {
              finalizeMatch('敵方小隊率先達成 50 擊殺', 100, blueScore, next);
            }
            return next;
          });
          pushFeed('陣亡，已於安全點重新部署', 'hit');
        }
        setPlayerHp(currentHp);
      },
      onAllyKill: (victim, killerCallsign, distM) => {
        if (mapId === 'range' || matchOver) return;
        matchAssists++;
        matchCreditsEarned += 35;
        onRecordProgressRef.current({ credits: 35, xp: 10 });
        pushFeed(
          `隊友 ${killerCallsign} 擊殺 ${victim.roleLabel} ${victim.callsign} (${distM.toFixed(0)}m · +$35)`,
          'ally',
        );
        if (matchModeRef.current === 'tdm' && !matchOver) {
          setBlueScore((s) => {
            const next = s + 1;
            if (next >= 50) {
              finalizeMatch('藍隊達成 50 擊殺勝利！', 400, next, redScore);
            }
            return next;
          });
        }
      },
      onBotTeamElimination: (victim, killerTeam) => {
        if (mapId === 'range' || matchOver) return;
        if (killerTeam === 'red' && victim.team === 'blue') {
          pushFeed(
            victim.aiState === 'downed'
              ? `隊友 ${victim.callsign} 倒地瀕死！按 [U] 或派 [F4] 救援！`
              : `隊友 ${victim.callsign} 陣亡重整中`,
            'hit',
          );
        }
      },
      onBotHit: (
        bot: BotActor,
        dmg: number,
        isHeadshot: boolean,
        distM: number,
        penetrated: boolean,
        ricocheted: boolean,
      ) => {
        audioEngine.playHitmarker(isHeadshot);
        hitmarkerTimer = 0.16;
        setHitmarker(isHeadshot ? 'head' : 'body');
        matchHits++;
        matchDamage += dmg;
        if (isHeadshot) matchHeadshots++;
        onRecordProgressRef.current({
          shotsHit: 1,
          headshots: isHeadshot ? 1 : 0,
          penetrationHits: penetrated ? 1 : 0,
          ricochetHits: ricocheted ? 1 : 0,
          xp: isHeadshot ? 25 : 15,
        });

        bot.hp -= dmg;
        bot.hitFlashTimer = 0.12;
        (bot.bodyMesh.material as THREE.MeshStandardMaterial).emissive.setHex(
          0x991b1b,
        );
        if (bot.hp <= 0) {
          bot.alive = false;
          bot.group.visible = false;
          bot.respawnTimer = mapId === 'range' ? 2.6 : 4.2;

          matchKills++;
          if (distM > matchLongestKill) matchLongestKill = distM;
          streakCount++;
          setKillstreak(streakCount);

          const reward =
            (bot.archetype === 'heavy'
              ? 220
              : bot.isDrone
                ? 180
                : 150) +
            (isHeadshot ? 75 : 0) +
            (penetrated || ricocheted ? 50 : 0);
          matchCreditsEarned += reward;
          onRecordProgressRef.current({
            kills: 1,
            xp: 55,
            credits: reward,
          });

          const tags = [
            isHeadshot ? '爆頭' : '擊殺',
            penetrated ? '穿牆' : null,
            ricocheted ? '跳彈' : null,
          ]
            .filter(Boolean)
            .join(' · ');
          pushFeed(
            `${tags} ${bot.roleLabel} ${bot.callsign} (${distM.toFixed(1)}m · +$${reward})`,
            penetrated
              ? 'penetration'
              : ricocheted
                ? 'ricochet'
                : 'kill',
          );

          if (matchModeRef.current === 'tdm' && !matchOver) {
            setBlueScore((s) => {
              const next = s + 1;
              if (next >= 50) {
                finalizeMatch('藍隊達成 50 擊殺勝利！', 400, next, redScore);
              }
              return next;
            });
          }
        }
      },
    };

    const startReload = () => {
      const st = activeStatsRef.current;
      if (
        reloading ||
        getCurMag() >= st.magCapacity ||
        getCurRes() <= 0
      ) {
        if (getCurRes() <= 0 && getCurMag() < st.magCapacity) {
          audioEngine.playDryFire();
          pushFeed('備彈耗盡！請拾取彈藥箱或按 B 購買補給', 'hit');
        }
        return;
      }
      reloading = true;
      reloadElapsed = 0;
      setIsReloading(true);
      audioEngine.playReload('out');
    };

    const fireSingleRound = () => {
      const st = activeStatsRef.current;
      const wDef = activeWeaponDefRef.current;
      if (getCurMag() <= 0) {
        audioEngine.playDryFire();
        startReload();
        return;
      }
      setCurMag(getCurMag() - 1);
      matchFired++;

      if (st.projectileType === 'rocket') {
        audioEngine.playRocketLaunch();
        explosionShake = Math.max(explosionShake, 0.28);
      } else {
        audioEngine.playGunshot(st.isSuppressed, st.muzzleFlashScale, wDef.category);
        audioEngine.playShellCasing();
      }
      onRecordProgressRef.current({ shotsFired: 1 });

      if (!st.isSuppressed) {
        weaponViewmodel.muzzleFlash.visible = true;
        weaponViewmodel.muzzleFlash.scale.setScalar(st.muzzleFlashScale);
        muzzleFlashTimer = 0.055;
      }

      camera.updateMatrixWorld(true);
      _raycaster.setFromCamera(_centerNdc, camera);

      const crouchActive = isCrouchToggled && !isProne;
      const bipodBonus =
        st.hasBipod && (crouchActive || isProne) ? 0.45 : 1.0;
      const proneFactor = isProne ? 0.55 : crouchActive ? 0.78 : 1.0;
      const hipFactor = adsActive ? 0.28 : 1.25 * st.hipSpreadMult;

      const baseSpreadRad = THREE.MathUtils.degToRad(
        (st.spreadMoa / 60) * hipFactor * proneFactor * bipodBonus,
      );

      const spawnDist =
        perspectiveRef.current === 'first_person' ? 0.7 : 2.2;
      const spawnOrigin = _raycaster.ray.origin
        .clone()
        .addScaledVector(_raycaster.ray.direction, spawnDist);
      if (perspectiveRef.current === 'first_person') {
        spawnOrigin.y -= 0.04;
      }

      const effScope = getEffectiveScopeType();
      const flightSecZero = zeroingMRef.current / Math.max(120, st.muzzleVelocity);
      const dropRadZero =
        0.5 * 9.81 * flightSecZero * flightSecZero / zeroingMRef.current;

      for (let p = 0; p < st.pelletsPerShot; p++) {
        _shootDir.copy(_raycaster.ray.direction);
        if (
          st.projectileType === 'bullet' &&
          (effScope === 'acog_4x' || effScope === 'lpvo_6x' || effScope === 'thermal')
        ) {
          _shootDir.y += dropRadZero;
        }
        _shootDir.x += (Math.random() - 0.5) * baseSpreadRad;
        _shootDir.y += (Math.random() - 0.5) * baseSpreadRad;
        _shootDir.z += (Math.random() - 0.5) * baseSpreadRad;
        _shootDir.normalize();

        simulation.spawnBullet({
          owner: 'player',
          ammoType: st.ammoType,
          armorPenBonus: st.armorPenetrationBonus,
          projectileType: st.projectileType,
          blastRadiusM: st.blastRadiusM,
          showTracer: settingsRef.current.showBulletTrails,
          origin: spawnOrigin,
          direction: _shootDir,
          speedMs: st.muzzleVelocity,
          damage: st.baseDamage,
          massGrams: st.bulletMassGrams,
          dragCoeff: st.dragCoefficient,
        });
      }

      const recoilScale =
        (adsActive ? 0.75 : 1.05) *
        (isProne ? 0.52 : crouchActive ? 0.78 : 1.0) *
        bipodBonus;
      recoilPitchOffset += THREE.MathUtils.degToRad(
        st.verticalRecoil * recoilScale,
      );
      recoilYawOffset += THREE.MathUtils.degToRad(
        (Math.random() - 0.5) * st.horizontalSway * 1.5 * recoilScale,
      );
      recoilKickZ = Math.min(0.095, recoilKickZ + 0.04);

      if (getCurMag() === 0 && getCurRes() > 0) {
        startReload();
      }
    };

    const triggerShot = () => {
      const st = activeStatsRef.current;
      if (reloading) return;
      fireCooldown = 60 / st.rpm;
      if (fireModeRef.current === 'burst') {
        burstRemaining = 2;
        burstGap = Math.max(0.055, 60 / st.rpm);
      }
      fireSingleRound();
    };

    const tryTriggerVaultOrJump = () => {
      if (!isGrounded || vaultTimer > 0) return;
      isProne = false;
      isCrouchToggled = false;

      // Check for vaultable low barrier within 1.75m ahead
      _camForward
        .set(-Math.sin(yawPitch.yaw), 0, -Math.cos(yawPitch.yaw))
        .normalize();
      const probeX = playerFootPos.x + _camForward.x * 1.15;
      const probeZ = playerFootPos.z + _camForward.z * 1.15;
      let canVault = false;
      for (let i = 0; i < builtMap.colliders.length; i++) {
        const col = builtMap.colliders[i];
        if (col.destroyed) continue;
        const b = col.box;
        const relTop = b.max.y - playerFootPos.y;
        if (
          relTop >= 0.35 &&
          relTop <= 1.48 &&
          probeX >= b.min.x - 0.5 &&
          probeX <= b.max.x + 0.5 &&
          probeZ >= b.min.z - 0.5 &&
          probeZ <= b.max.z + 0.5
        ) {
          canVault = true;
          break;
        }
      }

      if (canVault) {
        vaultTimer = 0.32;
        vaultDir.copy(_camForward);
        playerVerticalVel = 7.6;
        isGrounded = false;
        audioEngine.playStanceChange('vault');
      } else {
        playerVerticalVel = 6.5;
        isGrounded = false;
        audioEngine.playStanceChange('crouch');
      }
    };

    const triggerDive = () => {
      if (diveTimer > 0 || rollTimer > 0) return;
      _camForward
        .set(-Math.sin(yawPitch.yaw), 0, -Math.cos(yawPitch.yaw))
        .normalize();
      diveDir.copy(_camForward);
      diveTimer = 0.48;
      isCrouchToggled = false;
      isProne = true;
      if (isGrounded) {
        playerVerticalVel = 3.4;
        isGrounded = false;
      }
      audioEngine.playStanceChange('dive');
    };

    const triggerRoll = () => {
      if (rollTimer > 0 || diveTimer > 0) return;
      _camForward
        .set(-Math.sin(yawPitch.yaw), 0, -Math.cos(yawPitch.yaw))
        .normalize();
      _camRight
        .set(Math.cos(yawPitch.yaw), 0, -Math.sin(yawPitch.yaw))
        .normalize();
      rollDir.set(0, 0, 0);
      if (keys['KeyW']) rollDir.add(_camForward);
      if (keys['KeyS']) rollDir.sub(_camForward);
      if (keys['KeyD']) rollDir.add(_camRight);
      if (keys['KeyA']) rollDir.sub(_camRight);
      if (rollDir.lengthSq() < 0.01) {
        rollDir.copy(_camRight);
      } else {
        rollDir.normalize();
      }
      rollTimer = 0.4;
      isCrouchToggled = false;
      audioEngine.playStanceChange('roll');
    };

    const executeAction = (
      action:
        | 'melee'
        | 'frag'
        | 'smoke'
        | 'flash'
        | 'c4'
        | 'mine'
        | 'medkit'
        | 'uav'
        | 'supply_drop'
        | 'artillery'
        | 'interact'
        | 'inspect'
        | 'prone'
        | 'crouch'
        | 'dive'
        | 'roll'
        | 'vault'
        | 'ads_toggle'
        | 'cycle_scope'
        | 'zoom_in'
        | 'zoom_out',
    ) => {
      if (matchOver) return;
      audioEngine.unlock();
      camera.updateMatrixWorld(true);
      _raycaster.setFromCamera(_centerNdc, camera);

      if (action === 'prone') {
        isProne = !isProne;
        if (isProne) isCrouchToggled = false;
        audioEngine.playStanceChange('prone');
      } else if (action === 'crouch') {
        isProne = false;
        isCrouchToggled = !isCrouchToggled;
        audioEngine.playStanceChange('crouch');
      } else if (action === 'dive') {
        triggerDive();
      } else if (action === 'roll') {
        triggerRoll();
      } else if (action === 'vault') {
        tryTriggerVaultOrJump();
      } else if (action === 'ads_toggle') {
        adsActive = !adsActive;
        setIsAds(adsActive);
        audioEngine.playScopeToggle();
      } else if (action === 'cycle_scope') {
        const order: Array<'equip' | 'red_dot' | 'acog_4x' | 'lpvo_6x' | 'thermal'> = [
          'equip',
          'acog_4x',
          'lpvo_6x',
          'thermal',
          'red_dot',
        ];
        const nextIdx = (order.indexOf(scopeOverrideRef.current) + 1) % order.length;
        const next = order[nextIdx];
        setScopeOverride(next);
        audioEngine.playScopeToggle();
        const label =
          next === 'equip'
            ? '武器預設瞄具'
            : next === 'red_dot'
              ? '紅點全息鏡 (1.35×)'
              : next === 'acog_4x'
                ? '4倍戰術狙擊鏡'
                : next === 'lpvo_6x'
                  ? '1.5-8× 可變倍率鏡'
                  : '戰術熱成像夜視鏡';
        pushFeed(`切換瞄具：${label}`, 'objective');
      } else if (action === 'zoom_in' || action === 'zoom_out') {
        const steps = [1.5, 2.8, 4.0, 6.0, 8.0];
        const cur = lpvoZoomRef.current;
        const closestIdx = steps.reduce(
          (bestI, val, idx) =>
            Math.abs(val - cur) < Math.abs(steps[bestI] - cur) ? idx : bestI,
          0,
        );
        const nextIdx =
          action === 'zoom_in'
            ? Math.min(steps.length - 1, closestIdx + 1)
            : Math.max(0, closestIdx - 1);
        setLpvoZoom(steps[nextIdx]);
        audioEngine.playScopeToggle();
      } else if (action === 'melee' && meleeTimer <= 0) {
        meleeTimer = 0.42;
        audioEngine.playMeleeSlash();
        for (let i = 0; i < builtMap.bots.length; i++) {
          const bot = builtMap.bots[i];
          if (!bot.alive || bot.team === 'blue') continue;
          const d = bot.group.position.distanceTo(playerFootPos);
          if (d < 2.8) {
            bot.hp -= 95;
            audioEngine.playHitmarker(true);
            hitmarkerTimer = 0.16;
            setHitmarker('head');
            if (bot.hp <= 0) {
              bot.alive = false;
              bot.group.visible = false;
              bot.respawnTimer = 4.0;
              matchKills++;
              streakCount++;
              setKillstreak(streakCount);
              matchCreditsEarned += 200;
              onRecordProgressRef.current({ kills: 1, credits: 200, xp: 60 });
              pushFeed(`近戰匕首處決 ${bot.callsign} (+$200)`, 'kill');
            }
            break;
          }
        }
      } else if (action === 'frag' && fragsLeft > 0) {
        fragsLeft--;
        setFragCount(fragsLeft);
        simulation.throwGrenade('frag', 'player', _raycaster.ray.origin, _raycaster.ray.direction);
        pushFeed('投擲破片手榴彈', 'explosion');
      } else if (action === 'smoke' && smokesLeft > 0) {
        smokesLeft--;
        setSmokeCount(smokesLeft);
        simulation.throwGrenade('smoke', 'player', _raycaster.ray.origin, _raycaster.ray.direction, 18);
        pushFeed('投擲戰術煙霧彈（遮蔽敵方視線）', 'objective');
      } else if (action === 'flash' && flashesLeft > 0) {
        flashesLeft--;
        setFlashCount(flashesLeft);
        simulation.throwGrenade('flash', 'player', _raycaster.ray.origin, _raycaster.ray.direction, 22);
        pushFeed('投擲震撼閃光彈', 'objective');
      } else if (action === 'c4') {
        const hasPlanted = simulation.remoteC4s.some((c) => c.owner === 'player');
        if (hasPlanted) {
          const count = simulation.detonateAllC4(
            'player',
            builtMap.colliders,
            builtMap.dynamicProps,
            builtMap.bots,
            playerFootPos,
            physicsCallbacks,
          );
          setC4PlantedCount(0);
          audioEngine.playC4Beep(true);
          pushFeed(`遙控引爆 ${count} 枚 C4 高爆炸藥！`, 'explosion');
        } else if (c4Left > 0) {
          c4Left--;
          setC4Count(c4Left);
          simulation.throwRemoteC4('player', _raycaster.ray.origin, _raycaster.ray.direction);
          setC4PlantedCount(simulation.remoteC4s.filter((c) => c.owner === 'player').length);
          audioEngine.playC4Beep(false);
          pushFeed('已投擲遙控 C4 炸藥包！再按 [G] 引爆', 'explosion');
        }
      } else if (action === 'mine' && minesLeft > 0) {
        minesLeft--;
        setMineCount(minesLeft);
        simulation.plantProximityMine('player', playerFootPos);
        audioEngine.playMineArm();
        pushFeed('已於腳下埋設反步兵感應地雷', 'explosion');
      } else if (action === 'medkit' && medkitsLeft > 0 && (currentHp < 100 || currentArmor < 50)) {
        medkitsLeft--;
        setMedkitCount(medkitsLeft);
        currentHp = Math.min(100, currentHp + 45);
        currentArmor = Math.min(50, currentArmor + 35);
        setPlayerHp(currentHp);
        setPlayerArmor(currentArmor);
        audioEngine.playReload('in');
        pushFeed('使用戰術急救包 (+45 HP / +35 護甲)', 'economy');
      } else if (action === 'uav' && streakCount >= 3) {
        streakCount -= 3;
        setKillstreak(streakCount);
        activeUavTime = 20;
        setUavTimer(20);
        audioEngine.playUavPing();
        pushFeed('連殺支援：UAV 偵察掃描啟動 (20秒全敵軍定位)', 'streak');
      } else if (action === 'supply_drop' && streakCount >= 5) {
        streakCount -= 5;
        setKillstreak(streakCount);
        const st = activeStatsRef.current;
        setCurRes(st.maxReserveAmmo * 2);
        fragsLeft = Math.min(3, fragsLeft + 1);
        smokesLeft = Math.min(3, smokesLeft + 1);
        flashesLeft = Math.min(3, flashesLeft + 1);
        c4Left = Math.min(3, c4Left + 1);
        minesLeft = Math.min(3, minesLeft + 1);
        medkitsLeft = Math.min(3, medkitsLeft + 1);
        currentArmor = 50;
        currentHp = Math.min(100, currentHp + 35);
        setFragCount(fragsLeft);
        setSmokeCount(smokesLeft);
        setFlashCount(flashesLeft);
        setC4Count(c4Left);
        setMineCount(minesLeft);
        setMedkitCount(medkitsLeft);
        setPlayerArmor(currentArmor);
        setPlayerHp(currentHp);
        audioEngine.playUavPing();
        pushFeed('連殺支援：戰術空投補給已領取（全彈藥+炸藥+護甲）', 'streak');
      } else if (action === 'artillery' && streakCount >= 7) {
        streakCount -= 7;
        setKillstreak(streakCount);
        const strikePt = _raycaster.ray.origin
          .clone()
          .addScaledVector(_raycaster.ray.direction, 36);
        strikePt.y = getTerrainHeight(mapId, strikePt.x, strikePt.z) + 0.1;
        simulation.scheduleArtilleryStrike(strikePt, 'player');
        audioEngine.playUavPing();
        pushFeed('連殺支援：砲擊轟炸座標已鎖定！', 'streak');
      } else if (action === 'inspect') {
        inspectTimer = 1.8;
      } else if (action === 'interact') {
        const downed = builtMap.bots.find(
          (b) =>
            b.alive &&
            b.team === 'blue' &&
            b.aiState === 'downed' &&
            b.group.position.distanceTo(playerFootPos) < 3.4,
        );
        if (downed) {
          downed.hp = Math.round(downed.maxHp * 0.75);
          downed.aiState = 'engage';
          downed.crouching = false;
          downed.downedTimer = 0;
          matchCreditsEarned += 100;
          onRecordProgressRef.current({ credits: 100, xp: 40 });
          audioEngine.playReload('in');
          pushFeed(`成功救援隊友 ${downed.callsign} (+$100)`, 'ally');
          return;
        }
        if (matchModeRef.current === 'snd' && !plantedSite) {
          const nearSite = builtMap.bombSites.find(
            (s) => s.position.distanceTo(playerFootPos) < 4.5,
          );
          if (nearSite) {
            plantedSite = nearSite.id;
            bombFuseTimer = 32;
            setBombSiteLabel(nearSite.id);
            setBombCountdown(32);
            audioEngine.playRadioClick();
            pushFeed(`已在據點 ${nearSite.id} 安裝 C4 炸藥！守住 32 秒！`, 'objective');
            return;
          }
        }
        if (mapId === 'range') {
          drillActive = true;
          drillRemaining = 30;
          drillHits = 0;
          setRangeDrillTimer(30);
          setRangeDrillHits(0);
          audioEngine.playRadioClick();
          pushFeed('靶場 30 秒計時挑戰開始！', 'objective');
        }
      }
    };
    actionSignalRef.current = executeAction;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey) return;
      audioEngine.unlock();
      keys[e.code] = true;
      if (shopOpenRef.current || settingsOpenRef.current) return;

      if (e.code === 'ControlLeft' || e.code === 'ControlRight') {
        e.preventDefault();
        executeAction('roll');
        return;
      }
      if (e.code === 'AltLeft' || e.code === 'AltRight') {
        e.preventDefault();
        executeAction('dive');
        return;
      }
      if (e.ctrlKey || e.altKey) return;

      if (e.code === 'KeyR') startReload();
      else if (e.code === 'KeyF') {
        executeAction('ads_toggle');
      } else if (e.code === 'KeyO') {
        executeAction('cycle_scope');
      } else if (e.code === 'Equal') {
        executeAction('zoom_in');
      } else if (e.code === 'Minus') {
        executeAction('zoom_out');
      } else if (e.code === 'KeyG') {
        executeAction('c4');
      } else if (e.code === 'KeyL') {
        executeAction('mine');
      } else if (e.code === 'KeyV') {
        cyclePerspective();
      } else if (e.code === 'KeyQ') {
        leanState = leanState === -1 ? 0 : -1;
        setLeanDir(leanState);
      } else if (e.code === 'KeyE') {
        leanState = leanState === 1 ? 0 : 1;
        setLeanDir(leanState);
      } else if (e.code === 'KeyZ') {
        if (keys['ShiftLeft'] || keys['ShiftRight']) {
          executeAction('dive');
        } else {
          executeAction('prone');
        }
      } else if (e.code === 'KeyC') {
        if ((keys['ShiftLeft'] || keys['ShiftRight']) && slideTimer <= 0 && !isProne) {
          slideTimer = 0.58;
          audioEngine.playStanceChange('dive');
        } else {
          executeAction('crouch');
        }
      } else if (e.code === 'KeyX') {
        const modes = activeWeaponDefRef.current.supportedFireModes;
        const idx = modes.indexOf(fireModeRef.current);
        const nextMode = modes[(idx + 1) % modes.length];
        setFireMode(nextMode);
        audioEngine.playRadioClick();
      } else if (e.code === 'KeyJ') {
        setFlashlightOn((v) => !v);
        audioEngine.playRadioClick();
      } else if (e.code === 'KeyI') {
        executeAction('inspect');
      } else if (e.code === 'KeyU') {
        executeAction('interact');
      } else if (e.code === 'BracketLeft') {
        setZeroingM((z) => Math.max(100, z - 100));
        audioEngine.playRadioClick();
      } else if (e.code === 'BracketRight') {
        setZeroingM((z) => Math.min(400, z + 100));
        audioEngine.playRadioClick();
      } else if (e.code === 'Digit1') {
        setActiveSlot('primary');
      } else if (e.code === 'Digit2') {
        setActiveSlot('secondary');
      } else if (e.code === 'Digit3') {
        executeAction('melee');
      } else if (e.code === 'Digit4') {
        executeAction('frag');
      } else if (e.code === 'Digit5') {
        executeAction('smoke');
      } else if (e.code === 'Digit6') {
        executeAction('flash');
      } else if (e.code === 'Digit7') {
        executeAction('medkit');
      } else if (e.code === 'Digit8') {
        executeAction('uav');
      } else if (e.code === 'Digit9') {
        executeAction('supply_drop');
      } else if (e.code === 'Digit0') {
        executeAction('artillery');
      } else if (e.code === 'F1') {
        e.preventDefault();
        setSquadOrder('follow');
        audioEngine.playRadioClick();
        pushFeed('小隊指令：全體跟隨推進', 'ally');
      } else if (e.code === 'F2') {
        e.preventDefault();
        setSquadOrder('hold_zone');
        audioEngine.playRadioClick();
        pushFeed('小隊指令：分散防守據點', 'ally');
      } else if (e.code === 'F3') {
        e.preventDefault();
        setSquadOrder('assault');
        audioEngine.playRadioClick();
        pushFeed('小隊指令：全線強攻壓制', 'ally');
      } else if (e.code === 'F4') {
        e.preventDefault();
        setSquadOrder('regroup');
        audioEngine.playRadioClick();
        pushFeed('小隊指令：集結並救援倒地隊友', 'ally');
      } else if (e.code === 'KeyB') {
        if (document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock?.();
        }
        setShopOpen((v) => !v);
      } else if (e.code === 'KeyH') {
        setDockCollapsed((v) => !v);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };

    const onWheel = (e: WheelEvent) => {
      const eff = getEffectiveScopeType();
      if (adsActive && (eff === 'lpvo_6x' || eff === 'acog_4x' || eff === 'thermal')) {
        executeAction(e.deltaY < 0 ? 'zoom_in' : 'zoom_out');
      }
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === renderer.domElement;
      setPointerLocked(locked);
      if (!locked) {
        isFiring = false;
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      audioEngine.unlock();
      if (
        e.target !== renderer.domElement ||
        shopOpenRef.current ||
        settingsOpenRef.current
      )
        return;
      if (e.button === 0) {
        if (document.pointerLockElement !== renderer.domElement) {
          renderer.domElement.requestPointerLock?.();
          dragLooking = true;
          lastPointerX = e.clientX;
          lastPointerY = e.clientY;
        }
        isFiring = true;
        semiShotConsumed = false;
      } else if (e.button === 2) {
        rmbDownTime = performance.now();
        wasAdsOnRmbDown = adsActive;
        if (!adsActive) {
          adsActive = true;
          setIsAds(true);
          audioEngine.playScopeToggle();
        }
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        isFiring = false;
        semiShotConsumed = false;
        dragLooking = false;
      } else if (e.button === 2) {
        const heldMs = performance.now() - rmbDownTime;
        if (heldMs >= 220) {
          // Hold-to-ADS releases back to hipfire
          adsActive = false;
          setIsAds(false);
        } else if (wasAdsOnRmbDown) {
          // Quick click while already ADS toggles off
          adsActive = false;
          setIsAds(false);
          audioEngine.playScopeToggle();
        }
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (shopOpenRef.current || settingsOpenRef.current) return;
      const eff = getEffectiveScopeType();
      const zoomDiv =
        eff === 'lpvo_6x' || eff === 'acog_4x' || eff === 'thermal'
          ? lpvoZoomRef.current
          : eff === 'red_dot'
            ? 1.35
            : activeStatsRef.current.zoomFactor;
      const sens =
        (0.0021 * settingsRef.current.mouseSensitivity) /
        (activeStatsRef.current.turnWeight * (adsActive ? Math.sqrt(zoomDiv) : 1));
      if (document.pointerLockElement === renderer.domElement) {
        yawPitch.yaw -= e.movementX * sens;
        yawPitch.pitch = THREE.MathUtils.clamp(
          yawPitch.pitch - e.movementY * sens,
          -Math.PI * 0.42,
          Math.PI * 0.42,
        );
      } else if (dragLooking) {
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        yawPitch.yaw -= dx * sens * 1.4;
        yawPitch.pitch = THREE.MathUtils.clamp(
          yawPitch.pitch - dy * sens * 1.4,
          -Math.PI * 0.42,
          Math.PI * 0.42,
        );
      }
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('wheel', onWheel, { passive: true });
    document.addEventListener('pointerlockchange', onPointerLockChange);
    renderer.domElement.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 100);
        const h = Math.max(entry.contentRect.height, 100);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let frameId = 0;
    let lastNow = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const drawRadarMinimap = () => {
      const canvas = radarCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const size = canvas.width;
      const half = size * 0.5;
      const rangeM = 85;
      const scale = half / rangeM;

      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = 'rgba(10, 14, 21, 0.9)';
      ctx.beginPath();
      ctx.arc(half, half, half - 1, 0, Math.PI * 2);
      ctx.fill();

      // Range rings
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.55)';
      ctx.lineWidth = 1;
      [half * 0.45, half * 0.88].forEach((r) => {
        ctx.beginPath();
        ctx.arc(half, half, r, 0, Math.PI * 2);
        ctx.stroke();
      });

      const cosY = Math.cos(-yawPitch.yaw);
      const sinY = Math.sin(-yawPitch.yaw);
      const toRadar = (wx: number, wz: number): [number, number] | null => {
        const dx = wx - playerFootPos.x;
        const dz = wz - playerFootPos.z;
        const rx = dx * cosY - dz * sinY;
        const rz = dx * sinY + dz * cosY;
        const px = half + rx * scale;
        const py = half + rz * scale;
        if (Math.hypot(px - half, py - half) > half - 5) return null;
        return [px, py];
      };

      // Smoke clouds
      simulation.smokeClouds.forEach((sc) => {
        const pt = toRadar(sc.position.x, sc.position.z);
        if (!pt) return;
        ctx.fillStyle = 'rgba(203, 213, 225, 0.35)';
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], sc.radius * scale, 0, Math.PI * 2);
        ctx.fill();
      });

      // Objectives
      if (matchModeRef.current === 'domination') {
        builtMap.dominationZones.forEach((z) => {
          const pt = toRadar(z.position.x, z.position.z);
          if (!pt) return;
          const own = zoneOwnerMap[z.id];
          ctx.fillStyle =
            own === 'blue' ? '#38bdf8' : own === 'red' ? '#ef4444' : '#fbbf24';
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(z.id, pt[0], pt[1] + 3);
        });
      } else if (matchModeRef.current === 'snd') {
        builtMap.bombSites.forEach((s) => {
          const pt = toRadar(s.position.x, s.position.z);
          if (!pt) return;
          ctx.fillStyle = plantedSite === s.id ? '#f43f5e' : '#f59e0b';
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(s.id, pt[0], pt[1] + 3);
        });
      }

      // Bots on Radar
      builtMap.bots.forEach((b) => {
        if (!b.alive) return;
        const pt = toRadar(b.group.position.x, b.group.position.z);
        if (!pt) return;
        if (b.team === 'blue') {
          ctx.fillStyle = b.aiState === 'downed' ? '#f59e0b' : '#38bdf8';
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], b.aiState === 'downed' ? 4 : 3, 0, Math.PI * 2);
          ctx.fill();
        } else if (activeUavTime > 0 || b.fireCooldown > 0.1 || b.underFireTimer > 0) {
          ctx.fillStyle = b.isDrone ? '#fb7185' : '#ef4444';
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], 3, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      // Player center triangle
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(half, half - 5);
      ctx.lineTo(half - 4, half + 4);
      ctx.lineTo(half + 4, half + 4);
      ctx.closePath();
      ctx.fill();

      // Radar rim
      ctx.strokeStyle = activeUavTime > 0 ? '#22d3ee' : '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(half, half, half - 1, 0, Math.PI * 2);
      ctx.stroke();
    };

    const tick = () => {
      const now = performance.now();
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      elapsedTime += dt;

      const st = activeStatsRef.current;
      const persp = perspectiveRef.current;
      flashlight.visible = flashlightOnRef.current;

      // Animate Arctic Snow Particles
      if (builtMap.snowSystem) {
        const pos = builtMap.snowSystem.geometry.attributes
          .position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          let y = pos.getY(i) - dt * 4.2;
          let x = pos.getX(i) + dt * 2.1;
          if (y < 0) y = 26;
          if (x > 90) x = -90;
          pos.setXY(i, x, y);
        }
        pos.needsUpdate = true;
      }

      if (builtMap.windVane) {
        builtMap.windVane.rotation.y =
          Math.sin(now * 0.004) * 0.08 * Math.max(1, mapConfig.windSpeedMs * 0.35);
      }

      // Stances & Special Tactical Actions
      if (slideTimer > 0) slideTimer = Math.max(0, slideTimer - dt);
      if (diveTimer > 0) diveTimer = Math.max(0, diveTimer - dt);
      if (rollTimer > 0) rollTimer = Math.max(0, rollTimer - dt);
      if (vaultTimer > 0) vaultTimer = Math.max(0, vaultTimer - dt);
      if (meleeTimer > 0) meleeTimer = Math.max(0, meleeTimer - dt);
      if (inspectTimer > 0) inspectTimer = Math.max(0, inspectTimer - dt);
      if (explosionShake > 0) explosionShake = Math.max(0, explosionShake - dt * 2.1);
      if (activeUavTime > 0) {
        activeUavTime = Math.max(0, activeUavTime - dt);
        if (Math.floor(activeUavTime + dt) !== Math.floor(activeUavTime)) {
          setUavTimer(Math.ceil(activeUavTime));
        }
      }

      const isCrouching = isCrouchToggled && !isProne;
      const isSliding = slideTimer > 0;
      const isDiving = diveTimer > 0;
      const isRolling = rollTimer > 0;
      const isVaulting = vaultTimer > 0;
      const isSprinting =
        Boolean(keys['ShiftLeft'] || keys['ShiftRight']) &&
        !adsActive &&
        !isCrouching &&
        !isProne &&
        !isDiving &&
        !isRolling;

      if (adsActive && (keys['ShiftLeft'] || keys['ShiftRight'])) {
        breathStamina = Math.max(0, breathStamina - dt * 0.35);
      } else {
        breathStamina = Math.min(1, breathStamina + dt * 0.28);
      }

      const nextStance = isVaulting
        ? '翻越'
        : isRolling
          ? '翻滾'
          : isDiving
            ? '飛撲'
            : isSliding
              ? '滑鏟'
              : isProne
                ? '臥倒'
                : isCrouching
                  ? '蹲伏'
                  : '站立';
      setStanceLabel((prev) => (prev === nextStance ? prev : nextStance));

      const moveSpeed =
        st.moveSpeed *
        (isRolling
          ? 2.05
          : isDiving
            ? 1.9
            : isVaulting
              ? 1.65
              : isSliding
                ? 1.75
                : isSprinting
                  ? 1.34
                  : isProne
                    ? 0.44
                    : isCrouching
                      ? 0.65
                      : 1.0) *
        (adsActive ? 0.78 : 1.0);

      recoilPitchOffset = THREE.MathUtils.damp(recoilPitchOffset, 0, 11, dt);
      recoilYawOffset = THREE.MathUtils.damp(recoilYawOffset, 0, 12, dt);
      recoilKickZ = THREE.MathUtils.damp(recoilKickZ, 0, 16, dt);

      _camForward
        .set(-Math.sin(yawPitch.yaw), 0, -Math.cos(yawPitch.yaw))
        .normalize();
      _camRight
        .set(Math.cos(yawPitch.yaw), 0, -Math.sin(yawPitch.yaw))
        .normalize();

      _moveVec.set(0, 0, 0);
      if (!shopOpenRef.current && !settingsOpenRef.current && !matchOver) {
        if (isDiving) {
          _moveVec.copy(diveDir);
        } else if (isRolling) {
          _moveVec.copy(rollDir);
        } else if (isVaulting) {
          _moveVec.copy(vaultDir);
        } else if (isSliding) {
          _moveVec.add(_camForward);
        } else {
          if (keys['KeyW']) _moveVec.add(_camForward);
          if (keys['KeyS']) _moveVec.sub(_camForward);
          if (keys['KeyD']) _moveVec.add(_camRight);
          if (keys['KeyA']) _moveVec.sub(_camRight);
        }
      }

      const isMoving = _moveVec.lengthSq() > 0.01;
      if (isMoving) {
        _moveVec.normalize().multiplyScalar(moveSpeed * dt);
        const nextX = playerFootPos.x + _moveVec.x;
        const nextZ = playerFootPos.z + _moveVec.z;

        let blockedX = false;
        let blockedZ = false;
        const pad = 0.56;
        for (let i = 0; i < builtMap.colliders.length; i++) {
          const col = builtMap.colliders[i];
          if (col.destroyed) continue;
          const b = col.box;
          // Ignore obstacles below step-up height or cleared while vaulting/jumping
          if (b.max.y <= playerFootPos.y + 0.42) continue;
          if (isVaulting && b.max.y <= playerFootPos.y + 1.55) continue;
          if (
            nextX > b.min.x - pad &&
            nextX < b.max.x + pad &&
            playerFootPos.z > b.min.z - pad &&
            playerFootPos.z < b.max.z + pad
          ) {
            blockedX = true;
          }
          if (
            playerFootPos.x > b.min.x - pad &&
            playerFootPos.x < b.max.x + pad &&
            nextZ > b.min.z - pad &&
            nextZ < b.max.z + pad
          ) {
            blockedZ = true;
          }
        }
        if (!blockedX) {
          playerFootPos.x = THREE.MathUtils.clamp(
            nextX,
            mapConfig.bounds.minX,
            mapConfig.bounds.maxX,
          );
        }
        if (!blockedZ) {
          playerFootPos.z = THREE.MathUtils.clamp(
            nextZ,
            mapConfig.bounds.minZ,
            mapConfig.bounds.maxZ,
          );
        }
        walkBobPhase += dt * (isSprinting ? 11.5 : 7.8);

        if (isGrounded && !isSliding && !isDiving && !isRolling) {
          footstepTimer -= dt;
          if (footstepTimer <= 0) {
            audioEngine.playFootstep(isSprinting, isCrouching || isProne);
            footstepTimer = isSprinting ? 0.33 : isCrouching || isProne ? 0.62 : 0.46;
          }
        }
      } else {
        footstepTimer = 0.08;
      }

      const terrainH = builtMap.getHeightAt(playerFootPos.x, playerFootPos.z);
      const deckH =
        mapId === 'range' &&
        Math.abs(playerFootPos.x) < 28 &&
        playerFootPos.z > -5 &&
        playerFootPos.z < 13
          ? 0.22
          : terrainH;
      const groundLevel = Math.max(terrainH, deckH);

      if (keys['Space'] && isGrounded && !shopOpenRef.current && !settingsOpenRef.current) {
        tryTriggerVaultOrJump();
      }
      playerVerticalVel -= 18.5 * dt;
      playerFootPos.y += playerVerticalVel * dt;
      if (playerFootPos.y <= groundLevel) {
        playerFootPos.y = groundLevel;
        playerVerticalVel = 0;
        isGrounded = true;
      }

      // Ammo Supply Crates pickup
      builtMap.ammoCrates.forEach((crate) => {
        if (crate.cooldown > 0) {
          crate.cooldown -= dt;
          crate.group.visible = crate.cooldown <= 0;
          return;
        }
        const beacon = crate.group.children[3];
        if (beacon) beacon.rotation.y += dt * 2.2;
        const dist = Math.hypot(
          playerFootPos.x - crate.position.x,
          playerFootPos.z - crate.position.z,
        );
        if (dist < 2.35 && getCurRes() < st.maxReserveAmmo * 2) {
          const addRounds = st.magCapacity * 2;
          setCurRes(Math.min(st.maxReserveAmmo * 2, getCurRes() + addRounds));
          c4Left = Math.min(3, c4Left + 1);
          minesLeft = Math.min(3, minesLeft + 1);
          setC4Count(c4Left);
          setMineCount(minesLeft);
          crate.cooldown = 12;
          crate.group.visible = false;
          audioEngine.playReload('in');
          pushFeed(`拾取補給箱 (+${addRounds} 發備彈 / +C4/地雷)`, 'economy');
        }
      });

      // Interact Context Prompt Check
      let prompt: string | null = null;
      const nearbyDowned = builtMap.bots.find(
        (b) =>
          b.alive &&
          b.team === 'blue' &&
          b.aiState === 'downed' &&
          b.group.position.distanceTo(playerFootPos) < 3.4,
      );
      if (nearbyDowned) {
        prompt = `按 [U] 急救倒地隊友 ${nearbyDowned.callsign} (+$100)`;
      } else if (matchModeRef.current === 'snd' && !plantedSite) {
        const nearSite = builtMap.bombSites.find(
          (s) => s.position.distanceTo(playerFootPos) < 4.5,
        );
        if (nearSite) prompt = `按 [U] 於據點 ${nearSite.id} 安裝爆破炸藥`;
      } else if (mapId === 'range' && !drillActive) {
        prompt = `按 [U] 啟動 30 秒靶場反應計時挑戰`;
      }
      setInteractPrompt(prompt);

      // Camera & Lean Placement + Explosion Trauma Shake
      currentLeanOffset = THREE.MathUtils.damp(
        currentLeanOffset,
        leanState * 0.36,
        14,
        dt,
      );
      const eyeHeight =
        isProne || isSliding || isDiving ? 0.54 : isRolling ? 0.85 : isCrouching ? 1.15 : playerEyeOffset;
      const shakeAmp = explosionShake * explosionShake * 0.14;
      const shakeX = shakeAmp > 0.001 ? (Math.random() - 0.5) * shakeAmp : 0;
      const shakeY = shakeAmp > 0.001 ? (Math.random() - 0.5) * shakeAmp : 0;
      const rollTilt = isRolling ? Math.sin((rollTimer / 0.4) * Math.PI) * 0.42 : 0;

      const eyeWorldPos = _camLookAt.set(
        playerFootPos.x + _camRight.x * currentLeanOffset + shakeX,
        playerFootPos.y + eyeHeight + shakeY,
        playerFootPos.z + _camRight.z * currentLeanOffset,
      );

      // Sway & Hold Breath
      const swayMult =
        adsActive && (keys['ShiftLeft'] || keys['ShiftRight']) && breathStamina > 0.05
          ? 0.16
          : isProne
            ? 0.35
            : 1.0;
      const idleSwayX =
        adsActive ? Math.sin(elapsedTime * 1.9) * 0.0014 * st.horizontalSway * swayMult : 0;
      const idleSwayY =
        adsActive ? Math.cos(elapsedTime * 2.3) * 0.0014 * st.horizontalSway * swayMult : 0;

      if (persp === 'first_person') {
        playerAvatar.group.visible = false;
        viewmodelRig.visible = true;
        camera.position.copy(eyeWorldPos);
        camera.rotation.order = 'YXZ';
        camera.rotation.y = yawPitch.yaw + recoilYawOffset + idleSwayX;
        camera.rotation.x = THREE.MathUtils.clamp(
          yawPitch.pitch + recoilPitchOffset + idleSwayY,
          -Math.PI * 0.44,
          Math.PI * 0.44,
        );
        camera.rotation.z = -currentLeanOffset * 0.38 + rollTilt;
      } else {
        playerAvatar.group.visible = true;
        viewmodelRig.visible = false;
        playerAvatar.group.position.set(
          playerFootPos.x,
          playerFootPos.y + (isProne || isDiving || isSliding ? 0.24 : 0),
          playerFootPos.z,
        );
        playerAvatar.group.rotation.order = 'YXZ';
        playerAvatar.group.rotation.y = yawPitch.yaw + Math.PI;
        playerAvatar.group.rotation.x =
          isProne || isDiving || isSliding
            ? -Math.PI * 0.43
            : isRolling
              ? -(1 - rollTimer / 0.4) * Math.PI * 2
              : 0;
        playerAvatar.group.rotation.z = -currentLeanOffset * 0.55;
        playerAvatar.bodyMesh.position.y = isCrouching ? 0.82 : 1.12;
        playerAvatar.headMesh.position.y = isCrouching ? 1.24 : 1.59;
        const stride = isMoving && !isProne && !isDiving ? Math.sin(walkBobPhase) * 0.52 : isCrouching ? 0.42 : 0;
        playerAvatar.leftLeg.rotation.x = stride;
        playerAvatar.rightLeg.rotation.x = isCrouching ? 0.42 : -stride;

        const distBack = persp === 'third_person' ? (adsActive ? 2.1 : 3.4) : 6.4;
        const sideRight = persp === 'third_person' ? 0.72 : 0.95;
        const heightOffset = persp === 'third_person' ? 0.42 : 1.55;
        const pitchCos = Math.cos(yawPitch.pitch * 0.7);
        const pitchSin = Math.sin(yawPitch.pitch * 0.7);

        _desiredCamPos
          .copy(eyeWorldPos)
          .addScaledVector(_camForward, -distBack * pitchCos)
          .addScaledVector(_camRight, sideRight);
        _desiredCamPos.y = Math.max(
          playerFootPos.y + 0.45,
          eyeWorldPos.y + heightOffset - distBack * pitchSin,
        );

        _camRayDir.copy(_desiredCamPos).sub(eyeWorldPos);
        const desiredLen = _camRayDir.length();
        if (desiredLen > 0.01) {
          _camRayDir.divideScalar(desiredLen);
          _camRay.set(eyeWorldPos, _camRayDir);
          let nearest = desiredLen;
          for (let i = 0; i < builtMap.colliders.length; i++) {
            if (builtMap.colliders[i].destroyed) continue;
            if (_camRay.intersectBox(builtMap.colliders[i].box, _camHit)) {
              const d = _camHit.distanceTo(eyeWorldPos) - 0.35;
              if (d > 0.4 && d < nearest) nearest = d;
            }
          }
          _desiredCamPos.copy(eyeWorldPos).addScaledVector(_camRayDir, nearest);
        }

        smoothedCamPos.lerp(_desiredCamPos, 1 - Math.exp(-16 * dt));
        camera.position.copy(smoothedCamPos);
        camera.rotation.order = 'YXZ';
        camera.rotation.y = yawPitch.yaw + recoilYawOffset;
        camera.rotation.x = THREE.MathUtils.clamp(
          yawPitch.pitch + recoilPitchOffset - (persp === 'tactical_wide' ? 0.14 : 0.04),
          -Math.PI * 0.44,
          Math.PI * 0.44,
        );
        camera.rotation.z = rollTilt * 0.5;
      }

      // FOV Zoom & Variable / Quick Scope Magnification
      const effScope = getEffectiveScopeType();
      const baseFov = settingsRef.current.fov;
      const activeZoom =
        effScope === 'lpvo_6x' || effScope === 'acog_4x' || effScope === 'thermal'
          ? lpvoZoomRef.current
          : effScope === 'red_dot'
            ? 1.35
            : st.zoomFactor;
      const targetFov =
        adsActive && persp === 'first_person'
          ? baseFov / Math.max(1.15, activeZoom)
          : adsActive
            ? Math.max(46, baseFov - 16)
            : isSprinting || isSliding || isDiving
              ? baseFov + 5
              : baseFov;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.damp(
          camera.fov,
          targetFov,
          1000 / Math.max(75, st.adsTimeMs),
          dt,
        );
        camera.updateProjectionMatrix();
      }

      // Reload & Burst Firing
      if (reloading) {
        reloadElapsed += dt;
        if (reloadElapsed >= st.reloadTimeSec) {
          reloading = false;
          const needed = st.magCapacity - getCurMag();
          const loaded = Math.min(needed, getCurRes());
          setCurMag(getCurMag() + loaded);
          setCurRes(getCurRes() - loaded);
          setIsReloading(false);
          audioEngine.playReload('in');
        }
      }

      if (burstRemaining > 0 && !reloading && !matchOver) {
        burstGap -= dt;
        if (burstGap <= 0) {
          burstRemaining--;
          burstGap = Math.max(0.055, 60 / st.rpm);
          fireSingleRound();
        }
      }

      if (fireCooldown > 0) fireCooldown -= dt;
      if (
        isFiring &&
        fireCooldown <= 0 &&
        !reloading &&
        !matchOver &&
        !shopOpenRef.current &&
        !settingsOpenRef.current
      ) {
        if (fireModeRef.current === 'auto' || !semiShotConsumed) {
          triggerShot();
          semiShotConsumed = true;
        }
      }

      if (muzzleFlashTimer > 0) {
        muzzleFlashTimer -= dt;
        if (muzzleFlashTimer <= 0) {
          weaponViewmodel.muzzleFlash.visible = false;
        }
      }

      const targetPosX =
        inspectTimer > 0
          ? 0.05
          : adsActive
            ? weaponViewmodel.adsAnchorOffset.x
            : 0.22;
      const targetPosY =
        (inspectTimer > 0
          ? -0.06
          : adsActive
            ? weaponViewmodel.adsAnchorOffset.y
            : -0.19) +
        (isMoving && !adsActive ? Math.sin(walkBobPhase) * 0.008 : 0) -
        (reloading ? 0.14 : 0);
      const targetPosZ =
        (meleeTimer > 0.2
          ? -0.62
          : adsActive
            ? weaponViewmodel.adsAnchorOffset.z
            : -0.4) + recoilKickZ;

      const adsLambda = 1000 / Math.max(70, st.adsTimeMs);
      weaponViewmodel.root.position.x = THREE.MathUtils.damp(
        weaponViewmodel.root.position.x,
        targetPosX,
        adsLambda,
        dt,
      );
      weaponViewmodel.root.position.y = THREE.MathUtils.damp(
        weaponViewmodel.root.position.y,
        targetPosY,
        adsLambda,
        dt,
      );
      weaponViewmodel.root.position.z = THREE.MathUtils.damp(
        weaponViewmodel.root.position.z,
        targetPosZ,
        14,
        dt,
      );
      weaponViewmodel.root.rotation.y = THREE.MathUtils.damp(
        weaponViewmodel.root.rotation.y,
        inspectTimer > 0 ? 0.65 : meleeTimer > 0.1 ? -0.8 : 0,
        9,
        dt,
      );
      weaponViewmodel.root.rotation.x = THREE.MathUtils.damp(
        weaponViewmodel.root.rotation.x,
        reloading ? -0.45 : recoilKickZ * 1.4,
        12,
        dt,
      );
      const isFullScreenScope =
        persp === 'first_person' &&
        adsActive &&
        (effScope === 'acog_4x' ||
          effScope === 'lpvo_6x' ||
          effScope === 'thermal');
      weaponViewmodel.root.visible = !isFullScreenScope;
      if (weaponViewmodel.laserBeam) {
        weaponViewmodel.laserBeam.visible =
          st.hasLaser && !reloading && !isFullScreenScope;
      }

      // Thermal Scope Enemy Target Heat Signature Highlighting
      const wantThermal = isFullScreenScope && effScope === 'thermal';
      if (wantThermal) {
        thermalHighlightActive = true;
        for (let bIdx = 0; bIdx < builtMap.bots.length; bIdx++) {
          const b = builtMap.bots[bIdx];
          if (b.alive && b.team === 'red' && b.hitFlashTimer <= 0) {
            (b.bodyMesh.material as THREE.MeshStandardMaterial).emissive.setHex(
              0xf97316,
            );
          }
        }
      } else if (thermalHighlightActive) {
        thermalHighlightActive = false;
        for (let bIdx = 0; bIdx < builtMap.bots.length; bIdx++) {
          const b = builtMap.bots[bIdx];
          if (b.team === 'red' && b.hitFlashTimer <= 0) {
            (b.bodyMesh.material as THREE.MeshStandardMaterial).emissive.setHex(
              0x000000,
            );
          }
        }
      }

      // Smart Tactical AI Brain Step
      if (!matchOver) {
        stepTacticalAi({
          dt,
          elapsedTime,
          mapId,
          matchMode: matchModeRef.current,
          difficulty: settingsRef.current.aiDifficulty,
          squadOrder: squadOrderRef.current,
          playerFootPos,
          eyeWorldPos,
          playerAlive: currentHp > 0,
          colliders: builtMap.colliders,
          coverNodes: builtMap.coverNodes,
          dominationZones: builtMap.dominationZones.map((z) => ({
            ...z,
            owner: zoneOwnerMap[z.id],
          })),
          bombSites: builtMap.bombSites,
          bombPlantedSiteId: plantedSite,
          bots: builtMap.bots,
          simulation,
          onBotRevived: (revived, savior) => {
            pushFeed(`隊友 ${savior} 成功救援了 ${revived.callsign}！`, 'ally');
          },
          onBotDeathPermanent: (bot) => {
            if (bot.team === 'blue' && matchModeRef.current === 'tdm') {
              setRedScore((s) => s + 1);
            }
          },
        });
      }

      // Mode-Specific Tick: Range Drill / Domination / S&D Bomb / Survival Waves
      if (drillActive && !matchOver) {
        drillRemaining -= dt;
        if (Math.ceil(drillRemaining) !== Math.ceil(drillRemaining + dt)) {
          setRangeDrillTimer(Math.max(0, Math.ceil(drillRemaining)));
        }
        if (drillRemaining <= 0) {
          drillActive = false;
          setRangeDrillTimer(null);
          const bonus = drillHits * 25;
          matchCreditsEarned += bonus;
          onRecordProgressRef.current({ credits: bonus, xp: drillHits * 10 });
          pushFeed(`計時挑戰結束！共命中 ${drillHits} 次 (+$${bonus})`, 'objective');
        }
      }

      if (matchModeRef.current === 'snd' && plantedSite && !matchOver) {
        bombFuseTimer -= dt;
        if (Math.ceil(bombFuseTimer) !== Math.ceil(bombFuseTimer + dt)) {
          setBombCountdown(Math.max(0, Math.ceil(bombFuseTimer)));
        }
        // Check if an alive red enemy reaches the bomb site for 4s to defuse? Let's keep it tense: if red stays right on bomb!
        const redOnBomb = builtMap.bots.some(
          (b) =>
            b.alive &&
            b.team === 'red' &&
            builtMap.bombSites
              .find((s) => s.id === plantedSite)
              ?.position.distanceTo(b.group.position)! < 2.2,
        );
        if (redOnBomb) {
          bombFuseTimer += dt * 0.55; // Red contests/slows fuse slightly
        }
        if (bombFuseTimer <= 0) {
          const site = builtMap.bombSites.find((s) => s.id === plantedSite);
          if (site) {
            audioEngine.playExplosion();
          }
          setBlueScore((b) => {
            const nextB = b + 1;
            finalizeMatch(
              `藍隊爆破任務成功！據點 ${plantedSite} 已摧毀`,
              500,
              nextB,
              redScore,
            );
            return nextB;
          });
        }
      }

      if (matchModeRef.current === 'survival' && !matchOver) {
        const redAlive = builtMap.bots.filter(
          (b) => b.team === 'red' && b.alive,
        ).length;
        if (redAlive === 0) {
          waveTransitionTimer += dt;
          if (waveTransitionTimer >= 2.5) {
            waveTransitionTimer = 0;
            onRecordProgressRef.current({
              wavesCleared: 1,
              credits: 350,
              xp: 120,
            });
            matchCreditsEarned += 350;
            currentWave++;
            setSurvivalWave(currentWave);
            const nextWaveBots = spawnSurvivalWave(
              currentWave,
              mapId,
              builtMap.disposables,
            );
            nextWaveBots.forEach((b) => {
              builtMap.mapGroup.add(b.group);
              builtMap.bots.push(b);
            });
            audioEngine.playUavPing();
            pushFeed(
              `第 ${currentWave - 1} 波清除 (+$350)！第 ${currentWave} 波敵軍強襲來襲！`,
              'objective',
            );
          }
        }
      }

      if (
        matchModeRef.current === 'domination' &&
        builtMap.dominationZones.length > 0 &&
        !matchOver
      ) {
        domTickTimer += dt;
        if (domTickTimer >= 0.85) {
          domTickTimer = 0;
          let blueGain = 0;
          let redGain = 0;
          let changed = false;
          builtMap.dominationZones.forEach((zone) => {
            const playerIn =
              Math.hypot(
                playerFootPos.x - zone.position.x,
                playerFootPos.z - zone.position.z,
              ) < 5.5;
            const allyIn = builtMap.bots.some(
              (b) =>
                b.alive &&
                b.team === 'blue' &&
                b.aiState !== 'downed' &&
                Math.hypot(
                  b.group.position.x - zone.position.x,
                  b.group.position.z - zone.position.z,
                ) < 6.0,
            );
            const blueIn = playerIn || allyIn;
            const redIn = builtMap.bots.some(
              (b) =>
                b.alive &&
                b.team === 'red' &&
                Math.hypot(
                  b.group.position.x - zone.position.x,
                  b.group.position.z - zone.position.z,
                ) < 6.0,
            );
            if (blueIn && !redIn && zoneOwnerMap[zone.id] !== 'blue') {
              zoneOwnerMap[zone.id] = 'blue';
              changed = true;
              (zone.ring.material as THREE.MeshBasicMaterial).color.setHex(
                0x38bdf8,
              );
              matchCreditsEarned += 100;
              pushFeed(`藍隊佔領據點 ${zone.id} (+$100)`, 'objective');
              onRecordProgressRef.current({
                zonesCaptured: 1,
                xp: 40,
                credits: 100,
              });
            } else if (redIn && !blueIn && zoneOwnerMap[zone.id] !== 'red') {
              zoneOwnerMap[zone.id] = 'red';
              changed = true;
              (zone.ring.material as THREE.MeshBasicMaterial).color.setHex(
                0xef4444,
              );
            }
            if (zoneOwnerMap[zone.id] === 'blue') blueGain += 2;
            if (zoneOwnerMap[zone.id] === 'red') redGain += 2;
          });
          if (changed) setZoneOwners({ ...zoneOwnerMap });
          if (blueGain > 0) {
            setBlueScore((s) => {
              const updated = s + blueGain;
              if (updated >= 150) {
                finalizeMatch('藍隊獲得據點爭奪勝利！', 400, updated, redScore);
              }
              return updated;
            });
          }
          if (redGain > 0) {
            setRedScore((s) => {
              const updated = s + redGain;
              if (updated >= 150) {
                finalizeMatch('紅隊奪取戰場控制權', 100, blueScore, updated);
              }
              return updated;
            });
          }
        }
      }

      // Step Ballistics Physics Engine
      simulation.step(
        dt,
        mapConfig.windSpeedMs,
        builtMap.colliders,
        builtMap.dynamicProps,
        builtMap.bots,
        eyeWorldPos,
        physicsCallbacks,
      );

      // Update Compass & Radar at 15–20 Hz (zero unnecessary React churn)
      radarTickTimer += dt;
      if (radarTickTimer >= 0.06) {
        radarTickTimer = 0;
        drawRadarMinimap();
      }
      compassTickTimer += dt;
      if (compassTickTimer >= 0.1) {
        compassTickTimer = 0;
        const deg = Math.round(
          (((-yawPitch.yaw * 180) / Math.PI) % 360 + 360) % 360,
        );
        setHeadingDeg(deg);
      }

      if (hitmarkerTimer > 0) {
        hitmarkerTimer -= dt;
        if (hitmarkerTimer <= 0) setHitmarker('none');
      }
      if (damageFlashTimer > 0) {
        damageFlashTimer -= dt;
        if (damageFlashTimer <= 0) setDamageFlash(false);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('wheel', onWheel);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);

      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock?.();
      }

      simulation.dispose();
      builtMap.disposables.forEach((d) => d.dispose());
      disposeGroup(weaponViewmodel.root);
      disposeGroup(playerAvatar.group);
      disposeGroup(builtMap.mapGroup);
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, [mapId, mapConfig, resetCounter]);

  const toggleMute = () => {
    audioEngine.muted = !audioEngine.muted;
    setMuted(audioEngine.muted);
  };

  const handleBuyAmmo = () => {
    if (onSpendCredits(100)) {
      resupplySignalRef.current?.(activeStats.magCapacity * 2);
    }
  };

  useEffect(() => {
    const onUiKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT') &&
        (target as HTMLInputElement).type !== 'range'
      ) {
        return;
      }

      if (e.code === 'Escape') {
        e.preventDefault();
        if (shopOpen) {
          setShopOpen(false);
        } else {
          if (document.pointerLockElement) document.exitPointerLock?.();
          setSettingsOpen((v) => !v);
        }
        return;
      }
      if (e.code === 'KeyT' && mapId !== 'range') {
        e.preventDefault();
        setMatchMode('tdm');
        return;
      }
      if (e.code === 'KeyY' && mapId !== 'range') {
        e.preventDefault();
        setMatchMode('domination');
        return;
      }
      if (e.code === 'KeyN') {
        e.preventDefault();
        if (onSpendCredits(100)) {
          resupplySignalRef.current?.(activeStats.magCapacity * 2);
        }
        return;
      }
      if (e.code === 'KeyM') {
        e.preventDefault();
        audioEngine.muted = !audioEngine.muted;
        setMuted(audioEngine.muted);
        return;
      }
      if (e.code === 'KeyK') {
        e.preventDefault();
        setResetCounter((c) => c + 1);
        return;
      }
      if (
        e.code === 'Enter' &&
        matchReport &&
        !(target instanceof HTMLButtonElement)
      ) {
        e.preventDefault();
        setResetCounter((c) => c + 1);
        return;
      }
      if (shopOpen && e.code.startsWith('Digit')) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        if (idx >= 0 && idx < 9) {
          const wp = WEAPON_PLATFORMS[idx];
          if (!wp) return;
          e.preventDefault();
          if (progression.unlockedWeapons.includes(wp.id)) {
            setWeaponId(wp.id);
            setShopOpen(false);
          } else if (onBuyWeapon(wp.id, wp.price)) {
            setShopOpen(false);
          }
        }
      }
    };

    window.addEventListener('keydown', onUiKeyDown);
    return () => window.removeEventListener('keydown', onUiKeyDown);
  }, [
    activeStats.magCapacity,
    mapId,
    matchReport,
    onBuyWeapon,
    onSpendCredits,
    progression.unlockedWeapons,
    setWeaponId,
    shopOpen,
  ]);

  const crosshairHex =
    settings.crosshairColor === 'cyan'
      ? '#22d3ee'
      : settings.crosshairColor === 'emerald'
        ? '#34d399'
        : settings.crosshairColor === 'rose'
          ? '#fb7185'
          : '#fbbf24';

  const compassText =
    COMPASS_LABELS.reduce((best, cur) => {
      const diffA = Math.abs(((headingDeg - cur.deg + 540) % 360) - 180);
      const diffB = Math.abs(((headingDeg - best.deg + 540) % 360) - 180);
      return diffA < diffB ? cur : best;
    }).label;

  const effectiveScopeType =
    scopeOverride === 'equip' ? activeStats.scopeType : scopeOverride;

  const isScopedFull =
    perspective === 'first_person' &&
    isAds &&
    (effectiveScopeType === 'acog_4x' ||
      effectiveScopeType === 'lpvo_6x' ||
      effectiveScopeType === 'thermal');

  return (
    <div className="relative flex-1 min-h-0 w-full h-full overflow-hidden bg-[#0B0E14] select-none">
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full cursor-crosshair" />

      {webglError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0B0E14] text-slate-200 text-sm px-6 text-center">
          3D 戰場初始化失敗：{webglError}
        </div>
      )}

      {/* Damage Vignette */}
      {damageFlash && (
        <div className="pointer-events-none absolute inset-0 border-[14px] border-rose-500/45" />
      )}

      {/* Thermal Optics Tint Overlay */}
      {isScopedFull && effectiveScopeType === 'thermal' && (
        <div className="pointer-events-none absolute inset-0 bg-emerald-950/35 mix-blend-screen" />
      )}

      {/* Variable / 4x / Thermal Scope Reticle Overlay */}
      {isScopedFull && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <svg
            viewBox="0 0 400 400"
            className="w-[min(82vh,650px)] h-[min(82vh,650px)]"
          >
            <defs>
              <mask id="scope-mask">
                <rect width="400" height="400" fill="white" />
                <circle cx="200" cy="200" r="170" fill="black" />
              </mask>
            </defs>
            <rect
              width="400"
              height="400"
              fill="rgba(5, 8, 13, 0.9)"
              mask="url(#scope-mask)"
            />
            <circle
              cx="200"
              cy="200"
              r="170"
              fill="none"
              stroke={
                effectiveScopeType === 'thermal' ? '#10b981' : '#1E293B'
              }
              strokeWidth="8"
            />
            {/* Windage Horizontal Axis + Mil Ticks */}
            <line
              x1="30"
              y1="200"
              x2="180"
              y2="200"
              stroke={effectiveScopeType === 'thermal' ? '#34d399' : '#0F172A'}
              strokeWidth="2"
            />
            <line
              x1="220"
              y1="200"
              x2="370"
              y2="200"
              stroke={effectiveScopeType === 'thermal' ? '#34d399' : '#0F172A'}
              strokeWidth="2"
            />
            {[95, 130, 160, 240, 270, 305].map((tx) => (
              <line
                key={tx}
                x1={tx}
                y1="194"
                x2={tx}
                y2="206"
                stroke={effectiveScopeType === 'thermal' ? '#34d399' : '#334155'}
                strokeWidth="1.5"
              />
            ))}
            <line
              x1="200"
              y1="30"
              x2="200"
              y2="182"
              stroke={effectiveScopeType === 'thermal' ? '#34d399' : '#0F172A'}
              strokeWidth="1.8"
            />
            <line
              x1="200"
              y1="212"
              x2="200"
              y2="370"
              stroke={effectiveScopeType === 'thermal' ? '#34d399' : '#0F172A'}
              strokeWidth="2.2"
            />
            <polygon
              points="200,196 194,205 206,205"
              fill={effectiveScopeType === 'thermal' ? '#fde047' : '#F59E0B'}
            />
            <line x1="188" y1="222" x2="212" y2="222" stroke="#F59E0B" strokeWidth="1.6" />
            <text x="218" y="225" fill="#F59E0B" fontSize="9" fontFamily="JetBrains Mono">
              {zeroingM}m歸零
            </text>
            <line x1="184" y1="248" x2="216" y2="248" stroke="#F59E0B" strokeWidth="1.6" />
            <text x="222" y="251" fill="#F59E0B" fontSize="9" fontFamily="JetBrains Mono">
              +150m
            </text>
            <line x1="180" y1="278" x2="220" y2="278" stroke="#F59E0B" strokeWidth="1.6" />
            <text x="226" y="281" fill="#F59E0B" fontSize="9" fontFamily="JetBrains Mono">
              +300m
            </text>
            <text x="200" y="54" fill="#38bdf8" fontSize="11" textAnchor="middle" fontFamily="JetBrains Mono">
              {effectiveScopeType === 'thermal'
                ? `THERMAL ${lpvoZoom.toFixed(1)}× (熱成像鎖定)`
                : `${effectiveScopeType === 'lpvo_6x' ? 'LPVO' : 'TACTICAL'} ${lpvoZoom.toFixed(1)}×`}
            </text>
            <text x="200" y="346" fill="#94a3b8" fontSize="9" textAnchor="middle" fontFamily="JetBrains Mono">
              [滾輪 / - / =] 變倍 · [ / ] 歸零 · [O] 換鏡 · [右鍵/F] 開關
            </text>
          </svg>
        </div>
      )}

      {/* Center Reticle & Hitmarker */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        {!isScopedFull && (
          <div className="relative flex items-center justify-center">
            {perspective === 'first_person' &&
            isAds &&
            effectiveScopeType === 'red_dot' ? (
              <div className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(239,68,68,0.95)]" />
            ) : (
              <div className="relative w-6 h-6">
                <span className="absolute left-1/2 top-0 -translate-x-1/2 w-[1.5px] h-1.5 bg-slate-100/85" />
                <span className="absolute left-1/2 bottom-0 -translate-x-1/2 w-[1.5px] h-1.5 bg-slate-100/85" />
                <span className="absolute top-1/2 left-0 -translate-y-1/2 h-[1.5px] w-1.5 bg-slate-100/85" />
                <span className="absolute top-1/2 right-0 -translate-y-1/2 h-[1.5px] w-1.5 bg-slate-100/85" />
                <span
                  className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: crosshairHex }}
                />
              </div>
            )}
          </div>
        )}

        {hitmarker !== 'none' && (
          <div
            className={`absolute w-5 h-5 ${
              hitmarker === 'head' ? 'text-rose-500' : 'text-slate-100'
            }`}
          >
            <svg viewBox="0 0 24 24" className="w-full h-full stroke-current" strokeWidth="2.4">
              <line x1="4" y1="4" x2="9" y2="9" />
              <line x1="20" y1="4" x2="15" y2="9" />
              <line x1="4" y1="20" x2="9" y2="15" />
              <line x1="20" y1="20" x2="15" y2="15" />
            </svg>
          </div>
        )}
      </div>

      {/* Top-Left: Live Tactical Radar Minimap & Wind / Credits */}
      <div className="pointer-events-none absolute top-4 left-5 z-10 flex items-start gap-3">
        <div className="relative">
          <canvas
            ref={radarCanvasRef}
            width={132}
            height={132}
            className="rounded-full shadow-lg"
          />
          {uavTimer > 0 && (
            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-cyan-500 text-slate-950 font-mono-tabular text-[10px] font-bold whitespace-nowrap">
              UAV {uavTimer}s
            </span>
          )}
        </div>

        <div className="bg-[#0B0E14]/88 border border-slate-800/90 rounded-lg px-3 py-2 space-y-1">
          <div className="text-xs font-semibold text-slate-100">
            {mapConfig.name}
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-cyan-400">
            <Wind className="w-3.5 h-3.5" />
            <span>{mapConfig.windDirectionLabel}</span>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono-tabular text-emerald-400 font-semibold">
            <Coins className="w-3.5 h-3.5" />
            <span>${progression.credits.toLocaleString()}</span>
          </div>
          {rangeDrillTimer !== null && (
            <div className="text-[11px] font-mono-tabular text-amber-400">
              打靶挑戰：{rangeDrillTimer}s · 命中 {rangeDrillHits}
            </div>
          )}
        </div>
      </div>

      {/* Top-Center: Compass Bar + Match Scoreboard & Squad Orders */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-1.5">
        <div className="pointer-events-none px-4 py-1 rounded bg-[#0B0E14]/88 border border-slate-800/90 font-mono-tabular text-xs text-amber-300 flex items-center gap-3">
          <span>{compassText}</span>
          <span className="text-slate-400">{String(headingDeg).padStart(3, '0')}°</span>
          {bombCountdown !== null && (
            <span className="text-rose-400 font-bold">
              C4 ({bombSiteLabel})：{bombCountdown}s
            </span>
          )}
        </div>

        {mapId !== 'range' && (
          <div className="flex items-center gap-3 bg-[#0B0E14]/90 border border-slate-800/90 rounded-lg px-3.5 py-1.5">
            {matchMode === 'survival' ? (
              <div className="font-mono-tabular text-xs flex items-center gap-2">
                <span className="text-amber-400 font-semibold">
                  波次生存戰 · 第 {survivalWave} 波
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 font-mono-tabular text-xs">
                <span className="text-sky-400 font-semibold">藍隊 {blueScore}</span>
                <span className="text-slate-600">/</span>
                <span className="text-rose-400 font-semibold">紅隊 {redScore}</span>
              </div>
            )}

            {matchMode === 'domination' && (
              <div className="flex items-center gap-1 border-l border-slate-800 pl-2.5 text-[11px] font-mono-tabular">
                {(['A', 'B', 'C'] as const).map((z) => (
                  <span
                    key={z}
                    className={`px-1.5 py-0.5 rounded ${
                      zoneOwners[z] === 'blue'
                        ? 'bg-sky-500/20 text-sky-300'
                        : zoneOwners[z] === 'red'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {z}
                  </span>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1 border-l border-slate-800 pl-2.5">
              <button
                type="button"
                onClick={() => setMatchMode('tdm')}
                className={`px-2 py-0.5 text-[11px] rounded cursor-pointer ${
                  matchMode === 'tdm'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                死鬥 [T]
              </button>
              <button
                type="button"
                onClick={() => setMatchMode('domination')}
                className={`px-2 py-0.5 text-[11px] rounded cursor-pointer ${
                  matchMode === 'domination'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                據點 [Y]
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Top-Right Combat Event Feed & Squad Order Strip */}
      <div className="absolute top-4 right-5 z-10 flex flex-col items-end gap-2">
        {mapId !== 'range' && (
          <div className="flex items-center gap-1 bg-[#0B0E14]/90 border border-slate-800 rounded-lg px-2 py-1 text-[11px]">
            <Radio className="w-3 h-3 text-sky-400 mr-0.5" />
            {(
              [
                { id: 'follow', label: '跟隨', key: 'F1' },
                { id: 'hold_zone', label: '守點', key: 'F2' },
                { id: 'assault', label: '突擊', key: 'F3' },
                { id: 'regroup', label: '救援', key: 'F4' },
              ] as const
            ).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setSquadOrder(o.id)}
                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                  squadOrder === o.id
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {o.label} [{o.key}]
              </button>
            ))}
          </div>
        )}

        {feed.length > 0 && (
          <div className="pointer-events-none w-72 space-y-1">
            {feed.map((item) => (
              <div
                key={item.id}
                className="bg-[#0B0E14]/88 border border-slate-800/80 rounded px-2.5 py-1 text-[11px] text-right font-mono-tabular"
              >
                <span
                  className={
                    item.kind === 'kill'
                      ? 'text-amber-400'
                      : item.kind === 'ally'
                        ? 'text-sky-300'
                        : item.kind === 'penetration'
                          ? 'text-cyan-400'
                          : item.kind === 'ricochet'
                            ? 'text-yellow-300'
                            : item.kind === 'explosion'
                              ? 'text-orange-400'
                              : item.kind === 'streak'
                                ? 'text-fuchsia-300'
                                : item.kind === 'economy'
                                  ? 'text-emerald-400'
                                  : item.kind === 'objective'
                                    ? 'text-sky-400'
                                    : 'text-slate-300'
                  }
                >
                  {item.text}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Center-Bottom Context Interact Prompt */}
      {interactPrompt && !matchReport && (
        <div className="pointer-events-none absolute bottom-36 left-1/2 -translate-x-1/2 z-10 bg-amber-500/95 text-slate-950 font-semibold text-xs px-4 py-1.5 rounded-lg shadow-lg">
          {interactPrompt}
        </div>
      )}

      {/* Pointer Lock Helper Notice */}
      {!pointerLocked && !matchReport && !shopOpen && !settingsOpen && (
        <div className="pointer-events-none absolute bottom-40 left-1/2 -translate-x-1/2 z-10 bg-[#0B0E14]/90 border border-amber-500/50 rounded-lg px-3.5 py-1.5 text-[11px] text-slate-200 flex items-center gap-2 whitespace-nowrap">
          <Crosshair className="w-3.5 h-3.5 text-amber-400" />
          <span>
            點擊鎖定視角 · 右鍵/F 開鏡 · O 換狙擊鏡 · Z 趴下 · Alt 飛撲 · Ctrl 翻滾 · G 丟/引爆C4 · L 地雷 · 1/2 換槍
          </span>
        </div>
      )}

      {/* Live In-Game Settings Modal (Esc) */}
      {settingsOpen && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0B0E14]/85 p-4">
          <div className="bg-[#131924] border border-slate-700 rounded-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="text-lg font-display font-bold text-slate-100">
                實戰操控與 AI 設定
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
              >
                返回戰鬥 [Esc]
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="text-slate-400 mb-1.5">AI 智能難度</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['recruit', 'tactical', 'veteran'] as AiDifficulty[]).map(
                    (d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() =>
                          setSettings((p) => ({ ...p, aiDifficulty: d }))
                        }
                        className={`py-1.5 rounded border font-medium cursor-pointer ${
                          settings.aiDifficulty === d
                            ? 'bg-amber-500 border-amber-400 text-slate-950'
                            : 'bg-[#0A0E15] border-slate-800 text-slate-300'
                        }`}
                      >
                        {d === 'recruit'
                          ? '新兵'
                          : d === 'tactical'
                            ? '特戰'
                            : '老兵'}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-300">視野廣角 (FOV)：{settings.fov}°</span>
                <input
                  type="range"
                  min={65}
                  max={95}
                  step={1}
                  value={settings.fov}
                  onChange={(e) =>
                    setSettings((p) => ({ ...p, fov: Number(e.target.value) }))
                  }
                  className="w-36 accent-amber-500"
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-300">
                  滑鼠靈敏度：{settings.mouseSensitivity.toFixed(1)}×
                </span>
                <input
                  type="range"
                  min={0.4}
                  max={2.2}
                  step={0.1}
                  value={settings.mouseSensitivity}
                  onChange={(e) =>
                    setSettings((p) => ({
                      ...p,
                      mouseSensitivity: Number(e.target.value),
                    }))
                  }
                  className="w-36 accent-amber-500"
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-300">子彈曳光軌跡</span>
                <button
                  type="button"
                  onClick={() =>
                    setSettings((p) => ({
                      ...p,
                      showBulletTrails: !p.showBulletTrails,
                    }))
                  }
                  className="px-3 py-1 rounded bg-slate-800 text-slate-200 cursor-pointer"
                >
                  {settings.showBulletTrails ? '開啟' : '關閉'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Field Armory & Resupply Modal (B Key) */}
      {shopOpen && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0B0E14]/85 p-4">
          <div className="bg-[#131924] border border-slate-700 rounded-xl max-w-2xl w-full p-5 space-y-4 max-h-[82vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-100">
                  戰場軍火補給站 (B)
                </h2>
                <p className="text-xs text-slate-400">
                  購買彈藥補給，或切換／解鎖全 12 款主副武器平台
                </p>
              </div>
              <div className="flex items-center gap-4">
                <span className="font-mono-tabular text-sm font-semibold text-emerald-400">
                  餘額：${progression.credits.toLocaleString()}
                </span>
                <button
                  type="button"
                  onClick={() => setShopOpen(false)}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  關閉返回 [B / Esc]
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between bg-[#0E131D] border border-emerald-500/35 rounded-lg px-4 py-3">
              <div>
                <div className="text-sm font-semibold text-slate-100">
                  補充目前武器備彈 (+{activeStats.magCapacity * 2} 發)
                </div>
                <div className="text-xs text-slate-400">
                  目前備彈：{reserveAmmo} 發
                </div>
              </div>
              <button
                type="button"
                disabled={progression.credits < 100}
                onClick={handleBuyAmmo}
                className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                  progression.credits >= 100
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                購買彈藥 ($100) [N]
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 overflow-y-auto tactical-scroll pr-1">
              {WEAPON_PLATFORMS.map((wp, idx) => {
                const owned = progression.unlockedWeapons.includes(wp.id);
                const equipped = wp.id === weaponId || wp.id === sidearmId;
                const canAfford = progression.credits >= wp.price;
                return (
                  <div
                    key={wp.id}
                    className={`p-3 rounded-lg border ${
                      equipped
                        ? 'bg-[#192233] border-amber-500/80'
                        : 'bg-[#0E131D] border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-100">
                        {wp.name}
                      </span>
                      <span className="text-xs font-mono-tabular text-amber-400">
                        {owned ? '已解鎖' : `$${wp.price.toLocaleString()}`}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      {wp.caliber} · 彈匣 {wp.baseMagCapacity}
                    </div>
                    <div className="mt-2.5">
                      {owned ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (wp.slotKind === 'secondary') {
                              setActiveSlot('secondary');
                            } else {
                              setWeaponId(wp.id);
                              setActiveSlot('primary');
                            }
                            setShopOpen(false);
                          }}
                          className={`w-full py-1.5 rounded text-xs font-semibold cursor-pointer ${
                            equipped
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                          }`}
                        >
                          {equipped
                            ? `使用中 ${idx < 9 ? `[${idx + 1}]` : ''}`
                            : `切換武器 ${idx < 9 ? `[${idx + 1}]` : ''}`}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => {
                            if (onBuyWeapon(wp.id, wp.price)) {
                              setActiveSlot(wp.slotKind);
                              setShopOpen(false);
                            }
                          }}
                          className={`w-full py-1.5 rounded text-xs font-semibold ${
                            canAfford
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          購買並裝備 (${wp.price.toLocaleString()}){' '}
                          {idx < 9 ? `[${idx + 1}]` : ''}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Post-Match After-Action Report (AAR) Modal */}
      {matchReport && (
        <div className="absolute inset-0 z-25 flex items-center justify-center bg-[#0B0E14]/88 p-4">
          <div className="bg-[#131924] border border-slate-700 rounded-xl p-6 max-w-lg w-full space-y-5 shadow-2xl">
            <div className="text-center space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-mono-tabular text-emerald-400">
                <Award className="w-4 h-4" />
                戰後作戰結算報告 (AFTER-ACTION REPORT)
              </div>
              <h2 className="font-display text-2xl font-bold text-amber-400">
                {matchReport.winnerText}
              </h2>
              <p className="text-xs text-slate-400 font-mono-tabular">
                MVP：{matchReport.mvpName} · 比分 {matchReport.blueScore} vs{' '}
                {matchReport.redScore}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center font-mono-tabular">
              <div className="p-2.5 rounded-lg bg-[#0A0E15] border border-slate-800">
                <div className="text-[11px] text-slate-400">擊殺 / 陣亡 / 助攻</div>
                <div className="text-base font-semibold text-slate-100 mt-0.5">
                  {matchReport.kills} / {matchReport.deaths} / {matchReport.assists}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0A0E15] border border-slate-800">
                <div className="text-[11px] text-slate-400">爆頭 / 命中率</div>
                <div className="text-base font-semibold text-cyan-400 mt-0.5">
                  {matchReport.headshots} (
                  {matchReport.shotsFired > 0
                    ? Math.round(
                        (matchReport.shotsHit / matchReport.shotsFired) * 100,
                      )
                    : 0}
                  %)
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0A0E15] border border-slate-800">
                <div className="text-[11px] text-slate-400">最遠擊殺</div>
                <div className="text-base font-semibold text-amber-300 mt-0.5">
                  {matchReport.longestKillM}m
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0A0E15] border border-slate-800">
                <div className="text-[11px] text-slate-400">穿牆 / 跳彈</div>
                <div className="text-sm font-semibold text-slate-200 mt-0.5">
                  {matchReport.penetrations} / {matchReport.ricochets}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0A0E15] border border-slate-800">
                <div className="text-[11px] text-slate-400">總傷害輸出</div>
                <div className="text-sm font-semibold text-slate-200 mt-0.5">
                  {matchReport.damageDealt}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0A0E15] border border-emerald-500/40">
                <div className="text-[11px] text-emerald-400">本局賺取金幣</div>
                <div className="text-base font-semibold text-emerald-400 mt-0.5">
                  +${matchReport.creditsEarned.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setResetCounter((c) => c + 1)}
                className="flex-1 py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                再戰一局 [Enter]
              </button>
              <button
                type="button"
                onClick={onBackToGunsmith}
                className="flex-1 py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm cursor-pointer"
              >
                前往改槍工坊 [G]
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Tactical & Equipment Dock */}
      <div
        className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(1160px,97%)] transition-transform duration-200"
        style={{
          transform: dockCollapsed
            ? 'translateY(calc(100% - 28px))'
            : 'translateY(0)',
        }}
      >
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-1 rounded-t-md bg-[#0B0E14]/90 border border-b-0 border-slate-800 text-xs text-slate-300 hover:text-white cursor-pointer"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                顯示戰術控制列 [H]
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                隱藏控制列 [H]
              </>
            )}
          </button>
        </div>

        <div className="bg-[#0B0E14]/92 border border-slate-800 rounded-lg px-3.5 py-2 space-y-2">
          {/* Row 1: HP/Armor, Weapon Slot & Ammo, Telemetry, Core Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 font-mono-tabular">
              <div>
                <div className="text-[10px] text-slate-400">
                  HP · {stanceLabel}
                  {leanDir !== 0 ? (leanDir < 0 ? ' · 左探' : ' · 右探') : ''}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-base font-semibold text-emerald-400">
                    {playerHp}
                  </span>
                  <span className="text-xs text-sky-400 flex items-center gap-0.5">
                    <Shield className="w-3 h-3" />
                    {playerArmor}
                  </span>
                </div>
              </div>

              <div className="border-l border-slate-800 pl-3">
                <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                  <span className="truncate max-w-[130px]">
                    {isReloading ? '換彈中…' : activeWeaponDef.name}
                  </span>
                  <span className="text-amber-300">[{fireMode.toUpperCase()} X]</span>
                  <span className="text-cyan-400">[{zeroingM}m]</span>
                </div>
                <div className="text-base font-semibold">
                  <span className={ammo === 0 ? 'text-rose-400' : 'text-amber-400'}>
                    {ammo}
                  </span>
                  <span className="text-xs text-slate-500"> / </span>
                  <span
                    className={
                      reserveAmmo === 0
                        ? 'text-rose-400 text-xs'
                        : 'text-slate-300 text-xs'
                    }
                  >
                    {reserveAmmo} 備彈
                  </span>
                </div>
              </div>
            </div>

            {/* Real-time Shot Telemetry */}
            <div className="flex-1 min-w-[200px] flex items-center justify-center gap-3 text-[11px] font-mono-tabular border-x border-slate-800/80 px-2">
              {lastTelemetry ? (
                <>
                  <span>
                    <span className="text-slate-400">距離 </span>
                    <b className="text-slate-100">{lastTelemetry.distanceM}m</b>
                  </span>
                  <span>
                    <span className="text-slate-400">下墜 </span>
                    <b className="text-cyan-400">-{lastTelemetry.dropCm}cm</b>
                  </span>
                  <span>
                    <span className="text-slate-400">風偏 </span>
                    <b className="text-cyan-300">+{lastTelemetry.windDriftCm}cm</b>
                  </span>
                  <span>
                    <span className="text-slate-400">動能 </span>
                    <b className="text-slate-100">{lastTelemetry.energyJ}J</b>
                  </span>
                  <span className="text-amber-300">
                    {formatSurfaceLabel(lastTelemetry.material)}
                    {lastTelemetry.penetrated ? '(穿)' : ''}
                    {lastTelemetry.ricocheted ? '(彈)' : ''}
                  </span>
                </>
              ) : (
                <span className="text-slate-500">
                  開火顯示距離、拋物線下墜、風偏與穿透動能
                </span>
              )}
            </div>

            {/* Core Action Buttons */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={cyclePerspective}
                className="px-2 py-1 rounded bg-slate-800/85 hover:bg-slate-700 text-slate-200 text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5 text-cyan-400" />
                {PERSPECTIVE_LABELS[perspective]} [V]
              </button>
              <button
                type="button"
                onClick={handleBuyAmmo}
                disabled={progression.credits < 100}
                className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 whitespace-nowrap ${
                  progression.credits >= 100
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-pointer'
                    : 'bg-slate-800/60 text-slate-500 cursor-not-allowed'
                }`}
              >
                <PackagePlus className="w-3.5 h-3.5" />
                買彈 $100 [N]
              </button>
              <button
                type="button"
                onClick={() => setShopOpen(true)}
                className="px-2 py-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                軍火店 [B]
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="px-2 py-1 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-[11px] flex items-center gap-1 cursor-pointer"
                title="設定 (Esc)"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>[Esc]</span>
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="px-2 py-1 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-[11px] flex items-center gap-1 cursor-pointer"
              >
                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>[M]</span>
              </button>
              <button
                type="button"
                onClick={() => setResetCounter((c) => c + 1)}
                className="px-2 py-1 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-[11px] flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>[K]</span>
              </button>
            </div>
          </div>

          {/* Row 2: Equipment Slots, Bombs/Explosives, Scopes & Tactical Stances */}
          <div className="pt-1.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular">
            <div className="flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => setActiveSlot('primary')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  activeSlot === 'primary'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                主:{primaryWeaponDef.id.toUpperCase()} [1]
              </button>
              <button
                type="button"
                onClick={() => setActiveSlot('secondary')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  activeSlot === 'secondary'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                副:{sidearmWeaponDef.id.toUpperCase()} [2]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('melee')}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                刀 [3]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('frag')}
                disabled={fragCount <= 0}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-orange-300 disabled:opacity-40 cursor-pointer"
              >
                手榴彈×{fragCount} [4]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('smoke')}
                disabled={smokeCount <= 0}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 disabled:opacity-40 cursor-pointer"
              >
                煙霧×{smokeCount} [5]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('flash')}
                disabled={flashCount <= 0}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-yellow-300 disabled:opacity-40 cursor-pointer"
              >
                閃光×{flashCount} [6]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('c4')}
                disabled={c4Count <= 0 && c4PlantedCount <= 0}
                className={`px-2 py-0.5 rounded flex items-center gap-1 cursor-pointer ${
                  c4PlantedCount > 0
                    ? 'bg-rose-600 text-white font-semibold animate-pulse'
                    : 'bg-slate-800 hover:bg-slate-700 text-rose-300 disabled:opacity-40'
                }`}
              >
                <Bomb className="w-3 h-3" />
                {c4PlantedCount > 0 ? '引爆C4 [G]' : `C4×${c4Count} [G]`}
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('mine')}
                disabled={mineCount <= 0}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-lime-300 disabled:opacity-40 cursor-pointer"
              >
                地雷×{mineCount} [L]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('medkit')}
                disabled={medkitCount <= 0}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                <HeartPulse className="w-3 h-3" />
                醫×{medkitCount} [7]
              </button>
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              <span className="text-slate-400 mr-1">
                連殺 <b className="text-amber-400">{killstreak}</b>:
              </span>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('uav')}
                disabled={killstreak < 3}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  killstreak >= 3
                    ? 'bg-cyan-500 text-slate-950 font-semibold'
                    : 'bg-slate-800/70 text-slate-500'
                }`}
              >
                UAV [8]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('supply_drop')}
                disabled={killstreak < 5}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  killstreak >= 5
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'bg-slate-800/70 text-slate-500'
                }`}
              >
                空投 [9]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('artillery')}
                disabled={killstreak < 7}
                className={`px-2 py-0.5 rounded flex items-center gap-1 cursor-pointer ${
                  killstreak >= 7
                    ? 'bg-rose-500 text-white font-semibold'
                    : 'bg-slate-800/70 text-slate-500'
                }`}
              >
                <Flame className="w-3 h-3" />
                砲擊 [0]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('inspect')}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer flex items-center gap-1"
              >
                <Eye className="w-3 h-3" />
                檢視 [I]
              </button>
              <button
                type="button"
                onClick={() => setFlashlightOn((v) => !v)}
                className={`px-2 py-0.5 rounded cursor-pointer flex items-center gap-1 ${
                  flashlightOn
                    ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                <Sliders className="w-3 h-3" />
                電筒 [J]
              </button>
            </div>
          </div>

          {/* Row 3: Stances, Tactical Actions & Optical Scope Controls */}
          <div className="pt-1.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular">
            <div className="flex items-center gap-1 flex-wrap">
              <span className="text-slate-400 mr-1">動作:</span>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('crouch')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  stanceLabel === '蹲伏'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                }`}
              >
                蹲伏 [C]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('prone')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  stanceLabel === '臥倒'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                }`}
              >
                趴下 [Z]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('dive')}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 cursor-pointer"
              >
                飛撲臥倒 [Alt]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('roll')}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
              >
                戰術翻滾 [Ctrl]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('vault')}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                跳/翻越 [Space]
              </button>
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('ads_toggle')}
                className={`px-2 py-0.5 rounded cursor-pointer flex items-center gap-1 ${
                  isAds
                    ? 'bg-cyan-500 text-slate-950 font-semibold'
                    : 'bg-slate-800 hover:bg-slate-700 text-cyan-300'
                }`}
              >
                <Crosshair className="w-3 h-3" />
                {isAds ? '關鏡 [F/右鍵]' : '開鏡 [F/右鍵]'}
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('cycle_scope')}
                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 cursor-pointer"
              >
                瞄具:{effectiveScopeType === 'thermal' ? '熱成像' : effectiveScopeType === 'lpvo_6x' ? '變倍鏡' : effectiveScopeType === 'acog_4x' ? '4x狙鏡' : effectiveScopeType === 'red_dot' ? '紅點' : '機瞄'} [O]
              </button>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('zoom_out')}
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                縮小 [-]
              </button>
              <span className="px-1 text-cyan-400">{lpvoZoom.toFixed(1)}×</span>
              <button
                type="button"
                onClick={() => actionSignalRef.current?.('zoom_in')}
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                放大 [=]
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

function formatSurfaceLabel(surface: ShotTelemetry['material']): string {
  switch (surface) {
    case 'wood':
      return '薄木板';
    case 'glass':
      return '強化玻璃';
    case 'steel':
      return '裝甲鋼板';
    case 'concrete':
      return '水泥掩體';
    case 'barrel':
      return '物理油桶';
    case 'crate':
      return '物理木箱';
    case 'target':
      return '測距鋼靶';
    case 'bot_head':
      return '敵軍頭部';
    case 'bot_body':
      return '敵軍軀幹';
    case 'drone':
      return '空中偵察機';
    default:
      return '地面';
  }
}
