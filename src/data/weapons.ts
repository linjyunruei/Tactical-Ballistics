import {
  AttachmentItem,
  AttachmentSlot,
  ComputedWeaponStats,
  LoadoutSelection,
  MapConfig,
  MapId,
  PlayerSettings,
  SavedLoadoutPreset,
  TacticalMission,
  TrajectoryPoint,
  WeaponPlatform,
  WeaponSkinId,
} from '../types/ballistics';

export const WEAPON_PLATFORMS: WeaponPlatform[] = [
  // PRIMARY WEAPONS
  {
    id: 'vx9',
    name: 'VX-9 戰術衝鋒槍',
    category: 'smg',
    slotKind: 'primary',
    caliber: '9×19mm AP',
    role: '極高射速近距衝鋒槍',
    price: 0,
    fireMode: 'auto',
    supportedFireModes: ['auto', 'burst', 'semi'],
    pelletsPerShot: 1,
    baseMuzzleVelocity: 440,
    bulletMassGrams: 7.5,
    dragCoefficient: 0.0033,
    baseDamage: 26,
    rpm: 920,
    baseVerticalRecoil: 1.0,
    baseHorizontalSway: 0.5,
    baseAdsTimeMs: 160,
    baseReloadTimeSec: 1.75,
    baseMagCapacity: 30,
    reserveMags: 4,
    baseMoveSpeed: 7.4,
    baseSpreadMoa: 2.6,
  },
  {
    id: 'mk18',
    name: 'MK-18 模組化突擊步槍',
    category: 'rifle',
    slotKind: 'primary',
    caliber: '5.56×45mm NATO',
    role: '全能均衡戰術卡賓槍',
    price: 0,
    fireMode: 'auto',
    supportedFireModes: ['auto', 'burst', 'semi'],
    pelletsPerShot: 1,
    baseMuzzleVelocity: 785,
    bulletMassGrams: 4.0,
    dragCoefficient: 0.0021,
    baseDamage: 34,
    rpm: 720,
    baseVerticalRecoil: 1.45,
    baseHorizontalSway: 0.42,
    baseAdsTimeMs: 220,
    baseReloadTimeSec: 2.2,
    baseMagCapacity: 30,
    reserveMags: 4,
    baseMoveSpeed: 6.5,
    baseSpreadMoa: 1.7,
  },
  {
    id: 'm870',
    name: 'M870 破門戰術霰彈槍',
    category: 'shotgun',
    slotKind: 'primary',
    caliber: '12 Gauge 00-Buck',
    role: '單發 8 彈丸近戰高動能衝擊',
    price: 1400,
    fireMode: 'semi',
    supportedFireModes: ['semi'],
    pelletsPerShot: 8,
    baseMuzzleVelocity: 410,
    bulletMassGrams: 3.5,
    dragCoefficient: 0.0046,
    baseDamage: 22,
    rpm: 95,
    baseVerticalRecoil: 3.4,
    baseHorizontalSway: 0.75,
    baseAdsTimeMs: 210,
    baseReloadTimeSec: 2.5,
    baseMagCapacity: 8,
    reserveMags: 4,
    baseMoveSpeed: 6.8,
    baseSpreadMoa: 145,
  },
  {
    id: 'm1014',
    name: 'M1014 連發戰鬥霰彈槍',
    category: 'shotgun',
    slotKind: 'primary',
    caliber: '12 Gauge Tactical',
    role: '半自動快速連續壓制近戰',
    price: 2100,
    fireMode: 'semi',
    supportedFireModes: ['semi'],
    pelletsPerShot: 7,
    baseMuzzleVelocity: 425,
    bulletMassGrams: 3.4,
    dragCoefficient: 0.0044,
    baseDamage: 20,
    rpm: 230,
    baseVerticalRecoil: 2.9,
    baseHorizontalSway: 0.68,
    baseAdsTimeMs: 205,
    baseReloadTimeSec: 2.7,
    baseMagCapacity: 7,
    reserveMags: 5,
    baseMoveSpeed: 6.65,
    baseSpreadMoa: 135,
  },
  {
    id: 'ak105',
    name: 'AK-105 重型突擊步槍',
    category: 'rifle',
    slotKind: 'primary',
    caliber: '7.62×39mm M43',
    role: '高單發傷害與木板穿透優勢',
    price: 1800,
    fireMode: 'auto',
    supportedFireModes: ['auto', 'semi'],
    pelletsPerShot: 1,
    baseMuzzleVelocity: 720,
    bulletMassGrams: 7.9,
    dragCoefficient: 0.002,
    baseDamage: 42,
    rpm: 610,
    baseVerticalRecoil: 1.95,
    baseHorizontalSway: 0.54,
    baseAdsTimeMs: 245,
    baseReloadTimeSec: 2.4,
    baseMagCapacity: 30,
    reserveMags: 4,
    baseMoveSpeed: 6.15,
    baseSpreadMoa: 1.95,
  },
  {
    id: 'scar_h',
    name: 'SCAR-H 重型戰鬥步槍',
    category: 'rifle',
    slotKind: 'primary',
    caliber: '7.62×51mm NATO',
    role: '重火力模組步槍、中遠強穿透',
    price: 2900,
    fireMode: 'auto',
    supportedFireModes: ['auto', 'burst', 'semi'],
    pelletsPerShot: 1,
    baseMuzzleVelocity: 805,
    bulletMassGrams: 9.4,
    dragCoefficient: 0.0016,
    baseDamage: 48,
    rpm: 560,
    baseVerticalRecoil: 2.25,
    baseHorizontalSway: 0.46,
    baseAdsTimeMs: 260,
    baseReloadTimeSec: 2.45,
    baseMagCapacity: 20,
    reserveMags: 5,
    baseMoveSpeed: 6.0,
    baseSpreadMoa: 1.25,
  },
  {
    id: 'dmr762',
    name: 'DMR-762 精準射手步槍',
    category: 'dmr',
    slotKind: 'primary',
    caliber: '7.62×51mm NATO',
    role: '中遠距高初速半自動步槍',
    price: 2600,
    fireMode: 'semi',
    supportedFireModes: ['semi', 'burst'],
    pelletsPerShot: 1,
    baseMuzzleVelocity: 865,
    bulletMassGrams: 9.5,
    dragCoefficient: 0.0014,
    baseDamage: 58,
    rpm: 310,
    baseVerticalRecoil: 2.55,
    baseHorizontalSway: 0.35,
    baseAdsTimeMs: 280,
    baseReloadTimeSec: 2.6,
    baseMagCapacity: 20,
    reserveMags: 4,
    baseMoveSpeed: 5.9,
    baseSpreadMoa: 0.8,
  },
  {
    id: 'm249',
    name: 'M249 班用輕機槍',
    category: 'lmg',
    slotKind: 'primary',
    caliber: '5.56×45mm 彈鏈箱',
    role: '重火力持續壓制與載具阻絕',
    price: 3400,
    fireMode: 'auto',
    supportedFireModes: ['auto'],
    pelletsPerShot: 1,
    baseMuzzleVelocity: 820,
    bulletMassGrams: 4.1,
    dragCoefficient: 0.002,
    baseDamage: 32,
    rpm: 800,
    baseVerticalRecoil: 1.68,
    baseHorizontalSway: 0.62,
    baseAdsTimeMs: 360,
    baseReloadTimeSec: 3.8,
    baseMagCapacity: 100,
    reserveMags: 2,
    baseMoveSpeed: 5.25,
    baseSpreadMoa: 2.4,
  },
  {
    id: 'awm338',
    name: 'AWM-338 重型狙擊步槍',
    category: 'sniper',
    slotKind: 'primary',
    caliber: '.338 Lapua Magnum',
    role: '超音速極平直彈道與一發制敵',
    price: 4500,
    fireMode: 'semi',
    supportedFireModes: ['semi'],
    pelletsPerShot: 1,
    baseMuzzleVelocity: 960,
    bulletMassGrams: 16.2,
    dragCoefficient: 0.00095,
    baseDamage: 112,
    rpm: 52,
    baseVerticalRecoil: 4.2,
    baseHorizontalSway: 0.28,
    baseAdsTimeMs: 340,
    baseReloadTimeSec: 3.1,
    baseMagCapacity: 5,
    reserveMags: 5,
    baseMoveSpeed: 5.5,
    baseSpreadMoa: 0.25,
  },
  {
    id: 'm82a1',
    name: 'M82A1 .50 反器材重狙',
    category: 'sniper',
    slotKind: 'primary',
    caliber: '.50 BMG (12.7×99mm)',
    role: '半自動反器材穿甲，可貫穿薄掩體',
    price: 6200,
    fireMode: 'semi',
    supportedFireModes: ['semi'],
    pelletsPerShot: 1,
    baseMuzzleVelocity: 910,
    bulletMassGrams: 42.0,
    dragCoefficient: 0.00078,
    baseDamage: 145,
    rpm: 115,
    baseVerticalRecoil: 5.2,
    baseHorizontalSway: 0.42,
    baseAdsTimeMs: 410,
    baseReloadTimeSec: 3.6,
    baseMagCapacity: 10,
    reserveMags: 3,
    baseMoveSpeed: 4.95,
    baseSpreadMoa: 0.35,
  },
  {
    id: 'rpg7',
    name: 'RPG-7 反裝甲火箭筒',
    category: 'launcher',
    slotKind: 'primary',
    caliber: 'PG-7V 85mm 高爆火箭',
    role: '發射實體火箭彈，撞擊瞬間大範圍高爆破片摧毀掩體與敵群',
    price: 0,
    fireMode: 'semi',
    supportedFireModes: ['semi'],
    pelletsPerShot: 1,
    baseMuzzleVelocity: 118,
    bulletMassGrams: 1850,
    dragCoefficient: 0.0005,
    baseDamage: 240,
    rpm: 38,
    baseVerticalRecoil: 4.8,
    baseHorizontalSway: 0.55,
    baseAdsTimeMs: 320,
    baseReloadTimeSec: 2.6,
    baseMagCapacity: 1,
    reserveMags: 6,
    baseMoveSpeed: 5.4,
    baseSpreadMoa: 1.4,
    projectileType: 'rocket',
    blastRadiusM: 10.5,
  },
  {
    id: 'm32_gl',
    name: 'M32 六連發戰術榴彈槍',
    category: 'launcher',
    slotKind: 'primary',
    caliber: '40×46mm M406 高爆榴彈',
    role: '拋物線 40mm 彈鼓連射炸彈，越過掩體精準轟炸',
    price: 3800,
    fireMode: 'semi',
    supportedFireModes: ['semi'],
    pelletsPerShot: 1,
    baseMuzzleVelocity: 76,
    bulletMassGrams: 230,
    dragCoefficient: 0.0012,
    baseDamage: 175,
    rpm: 115,
    baseVerticalRecoil: 3.1,
    baseHorizontalSway: 0.45,
    baseAdsTimeMs: 280,
    baseReloadTimeSec: 3.4,
    baseMagCapacity: 6,
    reserveMags: 3,
    baseMoveSpeed: 5.65,
    baseSpreadMoa: 2.2,
    projectileType: 'grenade_40mm',
    blastRadiusM: 8.8,
  },

  // SIDEARM PISTOLS
  {
    id: 'p226',
    name: 'P226 戰術副武器手槍',
    category: 'pistol',
    slotKind: 'secondary',
    caliber: '9×19mm Parabellum',
    role: '極速拔槍、主武沒彈應急防身',
    price: 0,
    fireMode: 'semi',
    supportedFireModes: ['semi'],
    pelletsPerShot: 1,
    baseMuzzleVelocity: 390,
    bulletMassGrams: 8.0,
    dragCoefficient: 0.0036,
    baseDamage: 28,
    rpm: 420,
    baseVerticalRecoil: 1.15,
    baseHorizontalSway: 0.3,
    baseAdsTimeMs: 120,
    baseReloadTimeSec: 1.35,
    baseMagCapacity: 15,
    reserveMags: 4,
    baseMoveSpeed: 7.7,
    baseSpreadMoa: 2.2,
  },
  {
    id: 'deagle',
    name: 'Desert Eagle .50AE 手槍',
    category: 'pistol',
    slotKind: 'secondary',
    caliber: '.50 Action Express',
    role: '手槍口徑之王、近戰超高破甲衝擊',
    price: 1200,
    fireMode: 'semi',
    supportedFireModes: ['semi'],
    pelletsPerShot: 1,
    baseMuzzleVelocity: 470,
    bulletMassGrams: 19.4,
    dragCoefficient: 0.0031,
    baseDamage: 56,
    rpm: 210,
    baseVerticalRecoil: 3.2,
    baseHorizontalSway: 0.52,
    baseAdsTimeMs: 155,
    baseReloadTimeSec: 1.65,
    baseMagCapacity: 7,
    reserveMags: 5,
    baseMoveSpeed: 7.45,
    baseSpreadMoa: 1.6,
  },
];

export const ATTACHMENT_SLOT_META: Record<
  AttachmentSlot,
  { label: string; english: string }
> = {
  muzzle: { label: '槍口', english: 'Muzzle' },
  barrel: { label: '槍管', english: 'Barrel' },
  optics: { label: '瞄具', english: 'Optics' },
  magazine: { label: '彈匣', english: 'Magazine' },
  underbarrel: { label: '下掛', english: 'Underbarrel' },
  stock: { label: '槍托', english: 'Stock' },
  ammo: { label: '彈種', english: 'Ammo' },
};

export const ATTACHMENTS: AttachmentItem[] = [
  // MUZZLE
  {
    id: 'muzzle_flash_hider',
    slot: 'muzzle',
    name: '標準防火帽',
    englishName: 'Flash Hider',
    pros: ['維持均衡初速與火光控制'],
    cons: ['無額外後座力減免'],
    tacticalNote: '全天候標準配置',
    price: 0,
    modifiers: {},
  },
  {
    id: 'muzzle_suppressor',
    slot: 'muzzle',
    name: '戰術消音器',
    englishName: 'Tactical Suppressor',
    pros: ['隱藏火光與小地圖開火紅點', '降低槍聲傳播範圍 65%'],
    cons: ['子彈初速 -10%', '遠距下墜更明顯'],
    tacticalNote: '側翼潛行偷襲',
    price: 350,
    modifiers: {
      muzzleVelocityMult: 0.9,
      muzzleFlashMult: 0.08,
      soundRangeMult: 0.35,
      isSuppressed: true,
    },
  },
  {
    id: 'muzzle_brake',
    slot: 'muzzle',
    name: '多孔制退器',
    englishName: 'Muzzle Brake',
    pros: ['垂直後座力 -25%'],
    cons: ['槍口火光變大 (+65%)', '槍聲更響易暴露位置'],
    tacticalNote: '中近距離連發壓制',
    price: 300,
    modifiers: {
      verticalRecoilMult: 0.75,
      muzzleFlashMult: 1.65,
      soundRangeMult: 1.35,
    },
  },

  // BARREL
  {
    id: 'barrel_standard',
    slot: 'barrel',
    name: '標準卡賓槍管 (14.5")',
    englishName: 'Standard 14.5" Barrel',
    pros: ['均衡機動性與彈道表現'],
    cons: ['極遠距離動能衰減明顯'],
    tacticalNote: '中距離機動交戰',
    price: 0,
    modifiers: {},
  },
  {
    id: 'barrel_cqb_short',
    slot: 'barrel',
    name: '短突擊槍管 (10.5")',
    englishName: 'Short CQB Barrel',
    pros: ['移動速度 +10%', '開鏡速度 +20%'],
    cons: ['子彈初速 -14%', '子彈散佈變大 (+45%)'],
    tacticalNote: '室內狹窄空間（CQB）',
    price: 350,
    modifiers: {
      moveSpeedMult: 1.1,
      adsSpeedMult: 1.2,
      muzzleVelocityMult: 0.86,
      spreadMult: 1.45,
      rangeFalloffMult: 1.25,
    },
  },
  {
    id: 'barrel_heavy_long',
    slot: 'barrel',
    name: '重型長槍管 (20")',
    englishName: 'Heavy 20" Barrel',
    pros: ['子彈初速 +35%', '彈道極度平直、散佈縮小 35%'],
    cons: ['移動速度 -12%', '轉向手感變重'],
    tacticalNote: '遠距離精準點射',
    price: 550,
    modifiers: {
      muzzleVelocityMult: 1.35,
      moveSpeedMult: 0.88,
      spreadMult: 0.65,
      rangeFalloffMult: 0.75,
      turnWeightMult: 1.25,
      adsSpeedMult: 0.9,
    },
  },

  // OPTICS
  {
    id: 'optics_iron',
    slot: 'optics',
    name: '機械戰術準星',
    englishName: 'Iron Sights',
    pros: ['極速開鏡、無鏡框遮擋'],
    cons: ['無放大倍率 (1.1x)'],
    tacticalNote: '極近距突襲反應',
    price: 0,
    modifiers: {
      zoomFactor: 1.1,
      adsSpeedMult: 1.08,
      scopeType: 'iron',
    },
  },
  {
    id: 'optics_red_dot',
    slot: 'optics',
    name: '紅點全息瞄準鏡',
    englishName: 'Red Dot Holo',
    pros: ['視野開闊清晰', '無開鏡遮擋'],
    cons: ['微幅倍率 (1.25x)'],
    tacticalNote: '遭遇戰快速反應',
    price: 0,
    modifiers: {
      zoomFactor: 1.25,
      scopeType: 'red_dot',
    },
  },
  {
    id: 'optics_acog_4x',
    slot: 'optics',
    name: '4倍戰術倍鏡 (BDC)',
    englishName: '4x Tactical Scope',
    pros: ['視野放大 3.1x', '內建彈道測距刻度'],
    cons: ['開鏡速度 -25%', '周邊視野受限'],
    tacticalNote: '中遠距離狙擊支援',
    price: 450,
    modifiers: {
      zoomFactor: 3.1,
      adsSpeedMult: 0.75,
      scopeType: 'acog_4x',
    },
  },
  {
    id: 'optics_lpvo_6x',
    slot: 'optics',
    name: '1–6x 可變倍率瞄鏡 (LPVO)',
    englishName: '1-6x LPVO Scope',
    pros: ['開鏡中可用滑鼠滾輪調整 1.5x/3.5x/6x', '內建密位測距儀'],
    cons: ['開鏡速度 -30%'],
    tacticalNote: '遠近切換全能狙擊',
    price: 750,
    modifiers: {
      zoomFactor: 3.5,
      adsSpeedMult: 0.7,
      scopeType: 'lpvo_6x',
    },
  },
  {
    id: 'optics_thermal',
    slot: 'optics',
    name: '戰術熱成像透視鏡',
    englishName: 'Thermal Optics',
    pros: ['夜間與煙霧中熱能高對比顯影', '2.4x 戰術放大'],
    cons: ['開鏡速度 -22%', '視野略微窄縮'],
    tacticalNote: '夜間作戰與煙霧穿射',
    price: 900,
    modifiers: {
      zoomFactor: 2.4,
      adsSpeedMult: 0.78,
      scopeType: 'thermal',
    },
  },

  // MAGAZINE
  {
    id: 'mag_standard_30',
    slot: 'magazine',
    name: '標準制式彈匣',
    englishName: 'Standard Mag',
    pros: ['標準載彈與換彈節奏'],
    cons: ['持續火力壓制有限'],
    tacticalNote: '常規團隊作戰',
    price: 0,
    modifiers: {},
  },
  {
    id: 'mag_fast_20',
    slot: 'magazine',
    name: '快速輕量彈匣',
    englishName: 'Fast Light Mag',
    pros: ['換彈速度 +30%', '移動速度 +3%'],
    cons: ['單匣載彈量減少 33%'],
    tacticalNote: '高機動游擊戰',
    price: 300,
    modifiers: {
      reloadSpeedMult: 1.3,
      moveSpeedMult: 1.03,
      magCapacityMult: 0.67,
    },
  },
  {
    id: 'mag_drum_50',
    slot: 'magazine',
    name: '擴容彈鼓 / 加長彈匣',
    englishName: 'Extended Drum',
    pros: ['單匣載彈量提升 +65%'],
    cons: ['換彈時間 +40%', '移動速度 -6%'],
    tacticalNote: '火力壓制、多人防守',
    price: 500,
    modifiers: {
      magCapacityMult: 1.65,
      reloadSpeedMult: 1 / 1.4,
      moveSpeedMult: 0.94,
    },
  },

  // UNDERBARREL
  {
    id: 'under_none',
    slot: 'underbarrel',
    name: '裸軌護木 (無下掛)',
    englishName: 'Clean Handguard',
    pros: ['保持輕量握持與基礎開鏡'],
    cons: ['連發槍口上揚較明顯'],
    tacticalNote: '單發點射或輕裝推進',
    price: 0,
    modifiers: {},
  },
  {
    id: 'under_vertical_grip',
    slot: 'underbarrel',
    name: '垂直前握把',
    englishName: 'Vertical Foregrip',
    pros: ['垂直後座力 -30%'],
    cons: ['水平晃動微幅增加 (+15%)'],
    tacticalNote: '控制連續射擊槍口上揚',
    price: 0,
    modifiers: {
      verticalRecoilMult: 0.7,
      horizontalSwayMult: 1.15,
    },
  },
  {
    id: 'under_angled_grip',
    slot: 'underbarrel',
    name: '戰術角握把',
    englishName: 'Angled Foregrip',
    pros: ['開鏡速度 +12%', '水平晃動 -15%'],
    cons: ['垂直後座力減免僅 -10%'],
    tacticalNote: '快速切入瞄準射擊',
    price: 250,
    modifiers: {
      adsSpeedMult: 1.12,
      horizontalSwayMult: 0.85,
      verticalRecoilMult: 0.9,
    },
  },
  {
    id: 'under_laser',
    slot: 'underbarrel',
    name: '紅外線雷射指示器',
    englishName: 'Tactical Laser',
    pros: ['腰射散佈縮減 45%', '實戰投射紅點雷射束', '開鏡速度 +10%'],
    cons: ['近距離光束可能暴露位置'],
    tacticalNote: '近距腰射與閃身突擊',
    price: 400,
    modifiers: {
      hipSpreadMult: 0.55,
      adsSpeedMult: 1.1,
      hasLaser: true,
    },
  },
  {
    id: 'under_bipod',
    slot: 'underbarrel',
    name: '重型戰術兩腳架',
    englishName: 'Tactical Bipod',
    pros: ['蹲姿或臥倒時後座力 -50%、晃動 -60%'],
    cons: ['站姿移動速度 -5%'],
    tacticalNote: '機槍壓制與狙擊伏擊',
    price: 450,
    modifiers: {
      moveSpeedMult: 0.95,
      hasBipod: true,
      verticalRecoilMult: 0.85,
    },
  },

  // STOCK
  {
    id: 'stock_standard',
    slot: 'stock',
    name: '標準伸縮戰術槍托',
    englishName: 'Standard Stock',
    pros: ['平衡後座吸收與機動性'],
    cons: ['無極端強化'],
    tacticalNote: '全地形通用',
    price: 0,
    modifiers: {},
  },
  {
    id: 'stock_skeleton',
    slot: 'stock',
    name: '折疊輕量化骨架托',
    englishName: 'Skeleton Stock',
    pros: ['移動速度 +8%', '開鏡速度 +15%'],
    cons: ['垂直後座力 +12%'],
    tacticalNote: '高速游擊突擊',
    price: 350,
    modifiers: {
      moveSpeedMult: 1.08,
      adsSpeedMult: 1.15,
      verticalRecoilMult: 1.12,
    },
  },
  {
    id: 'stock_heavy_sniper',
    slot: 'stock',
    name: '精密配重狙擊托',
    englishName: 'Precision Heavy Stock',
    pros: ['水平晃動 -35%', '垂直後座力 -18%', '散佈精度 -15%'],
    cons: ['移動速度 -7%', '開鏡速度 -10%'],
    tacticalNote: '遠距精準定點射擊',
    price: 480,
    modifiers: {
      horizontalSwayMult: 0.65,
      verticalRecoilMult: 0.82,
      spreadMult: 0.85,
      moveSpeedMult: 0.93,
      adsSpeedMult: 0.9,
    },
  },

  // AMMO TYPES
  {
    id: 'ammo_fmj',
    slot: 'ammo',
    name: 'FMJ 標準全金屬包覆彈',
    englishName: 'FMJ Ball',
    pros: ['均衡初速與標準穿透衰減'],
    cons: ['無特殊破甲或爆燃加成'],
    tacticalNote: '標準配給彈藥',
    price: 0,
    modifiers: {
      ammoType: 'fmj',
    },
  },
  {
    id: 'ammo_ap',
    slot: 'ammo',
    name: 'AP 鎢芯穿甲彈',
    englishName: 'Armor Piercing',
    pros: ['可貫穿裝甲鋼板/重裝護甲', '子彈初速 +8%', '穿透傷害保留更高'],
    cons: ['對無護甲軟目標基礎傷害 -8%'],
    tacticalNote: '反制重裝兵與掩體後敵人',
    price: 520,
    modifiers: {
      ammoType: 'ap',
      muzzleVelocityMult: 1.08,
      damageMult: 0.92,
      armorPenetrationBonus: 0.45,
    },
  },
  {
    id: 'ammo_hp',
    slot: 'ammo',
    name: 'HP 空尖擴張彈',
    englishName: 'Hollow Point',
    pros: ['命中目標基礎傷害 +26%'],
    cons: ['無法穿透裝甲鋼板', '遠距離風偏阻力略增'],
    tacticalNote: '中近距離高殺傷效率',
    price: 460,
    modifiers: {
      ammoType: 'hp',
      damageMult: 1.26,
      rangeFalloffMult: 1.15,
      armorPenetrationBonus: -0.2,
    },
  },
  {
    id: 'ammo_tracer_he',
    slot: 'ammo',
    name: 'HE 高爆曳光彈',
    englishName: 'HE Tracer',
    pros: ['命中油桶瞬間引爆並附帶微幅濺射破片', '高可見彈道軌跡'],
    cons: ['初速 -6%', '後座力 +10%'],
    tacticalNote: '引爆載具油桶與壓制破牆',
    price: 650,
    modifiers: {
      ammoType: 'tracer_he',
      muzzleVelocityMult: 0.94,
      verticalRecoilMult: 1.1,
      damageMult: 1.08,
    },
  },
];

export const WEAPON_SKINS: Array<{
  id: WeaponSkinId;
  name: string;
  swatchHex: string;
  metalHex: number;
  polymerHex: number;
  accentHex: number;
}> = [
  {
    id: 'tactical_black',
    name: '戰術曜石黑',
    swatchHex: '#1e293b',
    metalHex: 0x262c36,
    polymerHex: 0x161a21,
    accentHex: 0xd97706,
  },
  {
    id: 'desert_tan',
    name: '荒漠沙色狼棕',
    swatchHex: '#a88963',
    metalHex: 0x6b5a44,
    polymerHex: 0x9c8260,
    accentHex: 0x292524,
  },
  {
    id: 'arctic_white',
    name: '極地雪境迷彩',
    swatchHex: '#cbd5e1',
    metalHex: 0x94a3b8,
    polymerHex: 0xdbe2ea,
    accentHex: 0x0284c7,
  },
  {
    id: 'tiger_amber',
    name: '琥珀虎紋特戰',
    swatchHex: '#d97706',
    metalHex: 0x3b2a1a,
    polymerHex: 0xb45309,
    accentHex: 0xfbbf24,
  },
  {
    id: 'urban_digital',
    name: '夜幕數位灰藍',
    swatchHex: '#334155',
    metalHex: 0x334155,
    polymerHex: 0x1e293b,
    accentHex: 0x38bdf8,
  },
];

export const DEFAULT_LOADOUT: LoadoutSelection = {
  muzzle: 'muzzle_flash_hider',
  barrel: 'barrel_standard',
  optics: 'optics_red_dot',
  magazine: 'mag_standard_30',
  underbarrel: 'under_vertical_grip',
  stock: 'stock_standard',
  ammo: 'ammo_fmj',
};

export const DEFAULT_PRESETS: SavedLoadoutPreset[] = [
  {
    id: 'preset_1',
    name: '配置 1：全能均衡',
    weaponId: 'mk18',
    sidearmId: 'p226',
    skinId: 'tactical_black',
    loadout: DEFAULT_LOADOUT,
  },
  {
    id: 'preset_2',
    name: '配置 2：潛行夜戰',
    weaponId: 'vx9',
    sidearmId: 'p226',
    skinId: 'urban_digital',
    loadout: {
      muzzle: 'muzzle_suppressor',
      barrel: 'barrel_cqb_short',
      optics: 'optics_thermal',
      magazine: 'mag_fast_20',
      underbarrel: 'under_laser',
      stock: 'stock_skeleton',
      ammo: 'ammo_hp',
    },
  },
  {
    id: 'preset_3',
    name: '配置 3：遠距穿甲',
    weaponId: 'mk18',
    sidearmId: 'p226',
    skinId: 'desert_tan',
    loadout: {
      muzzle: 'muzzle_brake',
      barrel: 'barrel_heavy_long',
      optics: 'optics_lpvo_6x',
      magazine: 'mag_standard_30',
      underbarrel: 'under_bipod',
      stock: 'stock_heavy_sniper',
      ammo: 'ammo_ap',
    },
  },
];

export const TACTICAL_PRESETS: Array<{
  id: string;
  label: string;
  subtitle: string;
  weaponId: string;
  loadout: LoadoutSelection;
}> = [
  {
    id: 'cqb',
    label: 'CQB 突擊配置',
    subtitle: '短槍管 + 雷射 + 空尖彈',
    weaponId: 'mk18',
    loadout: {
      muzzle: 'muzzle_brake',
      barrel: 'barrel_cqb_short',
      optics: 'optics_red_dot',
      magazine: 'mag_fast_20',
      underbarrel: 'under_laser',
      stock: 'stock_skeleton',
      ammo: 'ammo_hp',
    },
  },
  {
    id: 'stealth',
    label: '消音潛行配置',
    subtitle: '消音器 + 熱成像 + 穿甲彈',
    weaponId: 'vx9',
    loadout: {
      muzzle: 'muzzle_suppressor',
      barrel: 'barrel_standard',
      optics: 'optics_thermal',
      magazine: 'mag_standard_30',
      underbarrel: 'under_vertical_grip',
      stock: 'stock_standard',
      ammo: 'ammo_ap',
    },
  },
  {
    id: 'marksman',
    label: '遠距精準配置',
    subtitle: '重型長槍管 + 1-6x LPVO + 兩腳架',
    weaponId: 'mk18',
    loadout: {
      muzzle: 'muzzle_brake',
      barrel: 'barrel_heavy_long',
      optics: 'optics_lpvo_6x',
      magazine: 'mag_standard_30',
      underbarrel: 'under_bipod',
      stock: 'stock_heavy_sniper',
      ammo: 'ammo_ap',
    },
  },
];

export const MAP_CONFIGS: Record<MapId, MapConfig> = {
  range: {
    id: 'range',
    name: '彈道測試靶場',
    englishName: 'Ballistics Proving Ground',
    engagementRange: '25m – 400m 起伏峽谷靶場',
    recommendedBuild: '全槍枝、倍鏡與火箭爆破自由驗證',
    description:
      '超遼闊 400m 起伏丘陵試射場，配備 25m 至 400m 測距鋼靶、沙包/岩石掩體、可破壞木板玻璃牆、油桶與 30 秒計時挑戰靶。',
    windSpeedMs: 2.5,
    windDirectionLabel: '微風右偏 2.5 m/s',
    skyHex: 0x182330,
    fogHex: 0x182330,
    fogDensity: 0.0018,
    sunHex: 0xfff1dc,
    sunIntensity: 2.35,
    groundHex: 0x262e39,
    bounds: { minX: -130, maxX: 130, minZ: -420, maxZ: 55 },
  },
  port: {
    id: 'port',
    name: '貨櫃港口',
    englishName: 'Container Port',
    engagementRange: '大型高低差港區 (340m × 340m)',
    recommendedBuild: '短突擊槍管 + 4倍鏡／C4 炸彈突入',
    description:
      '遼闊海運碼頭搭配下沉乾船塢與高架卸貨斜坡，密集貨櫃、沙包防線、裝甲卡車、可引爆油桶與高智能小隊 AI。',
    windSpeedMs: 1.8,
    windDirectionLabel: '海風右偏 1.8 m/s',
    skyHex: 0x1a2838,
    fogHex: 0x1a2838,
    fogDensity: 0.0021,
    sunHex: 0xdbeafe,
    sunIntensity: 2.15,
    groundHex: 0x2c333c,
    bounds: { minX: -155, maxX: 155, minZ: -285, maxZ: 50 },
  },
  desert: {
    id: 'desert',
    name: '荒漠觀測站',
    englishName: 'Desert Observatory',
    engagementRange: '立體沙丘峽谷 (400m × 400m)',
    recommendedBuild: '重型長槍管 + 1-6x 狙擊鏡 + RPG-7',
    description:
      '大幅擴展的連綿沙丘、乾涸河谷壕溝與岩石山脊高地，結合雙瞭望塔、沙包陣地、強側風與善用地形反擊的敵軍。',
    windSpeedMs: 6.2,
    windDirectionLabel: '強側風右偏 6.2 m/s',
    skyHex: 0x352a20,
    fogHex: 0x3d3024,
    fogDensity: 0.0018,
    sunHex: 0xffd599,
    sunIntensity: 2.6,
    groundHex: 0x876b4e,
    bounds: { minX: -185, maxX: 185, minZ: -350, maxZ: 55 },
  },
  night_city: {
    id: 'night_city',
    name: '霓虹夜巷工廠',
    englishName: 'Night Refinery',
    engagementRange: '立體夜間廠區 (320m × 320m)',
    recommendedBuild: '消音器 + 熱成像鏡 + 手電筒 [J]',
    description:
      '擴建深夜化工廠區，包含下沉管線渠道、斜坡裝卸平台、路燈與霓虹看板、裝甲車掩體與可破玻璃控制室。',
    windSpeedMs: 2.1,
    windDirectionLabel: '夜風右偏 2.1 m/s',
    skyHex: 0x070b14,
    fogHex: 0x090f1d,
    fogDensity: 0.0034,
    sunHex: 0x93c5fd,
    sunIntensity: 1.08,
    groundHex: 0x1e2430,
    isNight: true,
    bounds: { minX: -145, maxX: 145, minZ: -280, maxZ: 50 },
  },
  arctic_outpost: {
    id: 'arctic_outpost',
    name: '極地雷達哨站',
    englishName: 'Arctic Outpost',
    engagementRange: '起伏雪嶺極境 (380m × 380m)',
    recommendedBuild: '兩腳架 + 高倍瞄具 + AP 穿甲彈',
    description:
      '連綿起伏的冰川雪坡、冰凍裂谷戰壕與高地雷達站，搭配冰岩掩體、裝甲碉堡與 8.4 m/s 暴風強側風。',
    windSpeedMs: 8.4,
    windDirectionLabel: '暴風右偏 8.4 m/s',
    skyHex: 0x9cb3c9,
    fogHex: 0xb6c7d8,
    fogDensity: 0.0027,
    sunHex: 0xeff6ff,
    sunIntensity: 2.25,
    groundHex: 0xdbe7f3,
    isSnow: true,
    bounds: { minX: -170, maxX: 170, minZ: -330, maxZ: 50 },
  },
};

export const TACTICAL_MISSIONS: TacticalMission[] = [
  {
    id: 'm_kills_20',
    title: '戰術清場者',
    description: '累計擊殺 20 名敵方作戰單位',
    metric: 'kills',
    target: 20,
    rewardCredits: 900,
    rewardXp: 250,
  },
  {
    id: 'm_headshots_8',
    title: '精準爆頭專家',
    description: '累計完成 8 次頭部精準擊殺',
    metric: 'headshots',
    target: 8,
    rewardCredits: 1100,
    rewardXp: 300,
  },
  {
    id: 'm_pen_5',
    title: '彈道穿牆射手',
    description: '累計利用木板/玻璃/裝甲穿透命中 5 次',
    metric: 'penetrationHits',
    target: 5,
    rewardCredits: 800,
    rewardXp: 220,
  },
  {
    id: 'm_ricochet_3',
    title: '幾何跳彈大師',
    description: '累計觸發鋼板/水泥跳彈 3 次',
    metric: 'ricochetHits',
    target: 3,
    rewardCredits: 750,
    rewardXp: 200,
  },
  {
    id: 'm_barrel_3',
    title: '連鎖爆破手',
    description: '射擊引爆油桶消滅或重創敵軍 3 次',
    metric: 'barrelKills',
    target: 3,
    rewardCredits: 950,
    rewardXp: 260,
  },
  {
    id: 'm_waves_3',
    title: '哨站防線英雄',
    description: '於波次生存戰累計守住 3 個波次',
    metric: 'wavesCleared',
    target: 3,
    rewardCredits: 1400,
    rewardXp: 400,
  },
];

export const DEFAULT_SETTINGS: PlayerSettings = {
  fov: 74,
  mouseSensitivity: 1.0,
  aiDifficulty: 'tactical',
  squadSize: 4,
  crosshairColor: 'amber',
  showBulletTrails: true,
};

export function getAttachmentById(id: string): AttachmentItem | undefined {
  return ATTACHMENTS.find((a) => a.id === id);
}

export function computeWeaponStats(
  weapon: WeaponPlatform,
  loadout: LoadoutSelection,
): ComputedWeaponStats {
  let muzzleVelocityMult = 1;
  let verticalRecoilMult = 1;
  let horizontalSwayMult = 1;
  let moveSpeedMult = 1;
  let adsSpeedMult = 1;
  let reloadSpeedMult = 1;
  let spreadMult = 1;
  let hipSpreadMult = 1;
  let rangeFalloffMult = 1;
  let muzzleFlashScale = 1;
  let soundRangeMult = 1;
  let magCapacityMult = 1;
  let magCapacityOverride: number | undefined;
  let zoomFactor = 1.15;
  let isSuppressed = false;
  let scopeType: ComputedWeaponStats['scopeType'] = 'iron';
  let turnWeight = 1;
  let hasLaser = false;
  let hasBipod = false;
  let ammoType: ComputedWeaponStats['ammoType'] = 'fmj';
  let damageMult = 1;
  let armorPenetrationBonus = 0;

  (Object.keys(loadout) as AttachmentSlot[]).forEach((slot) => {
    const item = getAttachmentById(loadout[slot]);
    if (!item) return;
    const m = item.modifiers;
    if (m.muzzleVelocityMult) muzzleVelocityMult *= m.muzzleVelocityMult;
    if (m.verticalRecoilMult) verticalRecoilMult *= m.verticalRecoilMult;
    if (m.horizontalSwayMult) horizontalSwayMult *= m.horizontalSwayMult;
    if (m.moveSpeedMult) moveSpeedMult *= m.moveSpeedMult;
    if (m.adsSpeedMult) adsSpeedMult *= m.adsSpeedMult;
    if (m.reloadSpeedMult) reloadSpeedMult *= m.reloadSpeedMult;
    if (m.spreadMult) spreadMult *= m.spreadMult;
    if (m.hipSpreadMult) hipSpreadMult *= m.hipSpreadMult;
    if (m.rangeFalloffMult) rangeFalloffMult *= m.rangeFalloffMult;
    if (m.muzzleFlashMult) muzzleFlashScale *= m.muzzleFlashMult;
    if (m.soundRangeMult) soundRangeMult *= m.soundRangeMult;
    if (m.magCapacityMult) magCapacityMult *= m.magCapacityMult;
    if (m.magCapacityOverride !== undefined)
      magCapacityOverride = m.magCapacityOverride;
    if (m.zoomFactor) zoomFactor = m.zoomFactor;
    if (m.isSuppressed) isSuppressed = true;
    if (m.scopeType) scopeType = m.scopeType;
    if (m.turnWeightMult) turnWeight *= m.turnWeightMult;
    if (m.hasLaser) hasLaser = true;
    if (m.hasBipod) hasBipod = true;
    if (m.ammoType) ammoType = m.ammoType;
    if (m.damageMult) damageMult *= m.damageMult;
    if (m.armorPenetrationBonus)
      armorPenetrationBonus += m.armorPenetrationBonus;
  });

  const magCapacity =
    magCapacityOverride !== undefined
      ? magCapacityOverride
      : Math.max(3, Math.round(weapon.baseMagCapacity * magCapacityMult));
  const maxReserveAmmo = magCapacity * weapon.reserveMags;

  const muzzleVelocity = Math.round(
    weapon.baseMuzzleVelocity * muzzleVelocityMult,
  );
  const dragCoefficient = weapon.dragCoefficient * rangeFalloffMult;
  const kineticEnergyJ = Math.round(
    0.5 * (weapon.bulletMassGrams / 1000) * muzzleVelocity * muzzleVelocity,
  );

  const preview = computeTrajectoryPreview(
    muzzleVelocity,
    weapon.bulletMassGrams,
    dragCoefficient,
    200,
    25,
  );
  const p100 = preview.find((p) => p.distanceM === 100);
  const p200 = preview.find((p) => p.distanceM === 200);

  return {
    muzzleVelocity,
    bulletMassGrams: weapon.bulletMassGrams,
    dragCoefficient,
    baseDamage: Math.round(weapon.baseDamage * damageMult),
    pelletsPerShot: weapon.pelletsPerShot,
    rpm: weapon.rpm,
    verticalRecoil: Number(
      (weapon.baseVerticalRecoil * verticalRecoilMult).toFixed(2),
    ),
    horizontalSway: Number(
      (weapon.baseHorizontalSway * horizontalSwayMult).toFixed(2),
    ),
    adsTimeMs: Math.round(weapon.baseAdsTimeMs / adsSpeedMult),
    reloadTimeSec: Number((weapon.baseReloadTimeSec / reloadSpeedMult).toFixed(2)),
    magCapacity,
    maxReserveAmmo,
    moveSpeed: Number((weapon.baseMoveSpeed * moveSpeedMult).toFixed(2)),
    spreadMoa: Number((weapon.baseSpreadMoa * spreadMult).toFixed(2)),
    hipSpreadMult,
    zoomFactor,
    muzzleFlashScale,
    soundRangeMeters: Math.round(140 * soundRangeMult),
    isSuppressed,
    scopeType,
    turnWeight,
    hasLaser,
    hasBipod,
    ammoType,
    armorPenetrationBonus,
    dropAt100mCm: p100 ? p100.dropCm : 0,
    dropAt200mCm: p200 ? p200.dropCm : 0,
    kineticEnergyJ,
    projectileType: weapon.projectileType ?? 'bullet',
    blastRadiusM: weapon.blastRadiusM ?? 0,
  };
}

export function computeTrajectoryPreview(
  muzzleVelocity: number,
  massGrams: number,
  dragCoefficient: number,
  maxDist = 200,
  stepDist = 25,
): TrajectoryPoint[] {
  const gravity = 9.81;
  const dt = 0.002;
  let x = 0;
  let y = 0;
  let vx = muzzleVelocity;
  let vy = 0;
  let t = 0;

  const points: TrajectoryPoint[] = [
    {
      distanceM: 0,
      dropCm: 0,
      velocityMs: muzzleVelocity,
      energyJ: Math.round(
        0.5 * (massGrams / 1000) * muzzleVelocity * muzzleVelocity,
      ),
      flightTimeMs: 0,
    },
  ];
  let nextSample = stepDist;

  while (x < maxDist + 1 && t < 3.5) {
    const speed = Math.hypot(vx, vy);
    const dragFactor = Math.exp(-dragCoefficient * speed * dt);
    vx *= dragFactor;
    vy = vy * dragFactor - gravity * dt;
    x += vx * dt;
    y += vy * dt;
    t += dt;

    if (x >= nextSample) {
      points.push({
        distanceM: nextSample,
        dropCm: Number(Math.abs(y * 100).toFixed(1)),
        velocityMs: Math.round(speed),
        energyJ: Math.round(0.5 * (massGrams / 1000) * speed * speed),
        flightTimeMs: Math.round(t * 1000),
      });
      nextSample += stepDist;
    }
  }
  return points;
}
