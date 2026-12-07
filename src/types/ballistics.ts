export type AttachmentSlot =
  | 'muzzle'
  | 'barrel'
  | 'optics'
  | 'magazine'
  | 'underbarrel'
  | 'stock'
  | 'ammo';

export type MapId = 'range' | 'port' | 'desert' | 'night_city' | 'arctic_outpost';

export type MatchMode = 'range' | 'tdm' | 'domination' | 'snd' | 'survival';

export type ScopeType =
  | 'iron'
  | 'red_dot'
  | 'acog_4x'
  | 'lpvo_6x'
  | 'thermal';

export type AmmoType = 'fmj' | 'ap' | 'hp' | 'tracer_he';

export type FireMode = 'auto' | 'burst' | 'semi';

export type WeaponSkinId =
  | 'tactical_black'
  | 'desert_tan'
  | 'arctic_white'
  | 'tiger_amber'
  | 'urban_digital';

export type CameraPerspective = 'first_person' | 'third_person' | 'tactical_wide';

export type WeaponCategory =
  | 'smg'
  | 'rifle'
  | 'shotgun'
  | 'lmg'
  | 'dmr'
  | 'sniper'
  | 'pistol'
  | 'launcher';

export type MaterialSurface =
  | 'wood'
  | 'glass'
  | 'concrete'
  | 'steel'
  | 'ground'
  | 'target'
  | 'crate'
  | 'barrel';

export interface AttachmentModifiers {
  muzzleVelocityMult?: number;
  verticalRecoilMult?: number;
  horizontalSwayMult?: number;
  moveSpeedMult?: number;
  adsSpeedMult?: number;
  reloadSpeedMult?: number;
  spreadMult?: number;
  hipSpreadMult?: number;
  rangeFalloffMult?: number;
  muzzleFlashMult?: number;
  soundRangeMult?: number;
  magCapacityOverride?: number;
  magCapacityMult?: number;
  zoomFactor?: number;
  isSuppressed?: boolean;
  scopeType?: ScopeType;
  turnWeightMult?: number;
  hasLaser?: boolean;
  hasBipod?: boolean;
  ammoType?: AmmoType;
  damageMult?: number;
  armorPenetrationBonus?: number;
}

export interface AttachmentItem {
  id: string;
  slot: AttachmentSlot;
  name: string;
  englishName: string;
  pros: string[];
  cons: string[];
  tacticalNote: string;
  price: number;
  modifiers: AttachmentModifiers;
}

export interface WeaponPlatform {
  id: string;
  name: string;
  category: WeaponCategory;
  slotKind: 'primary' | 'secondary';
  caliber: string;
  role: string;
  price: number;
  fireMode: FireMode;
  supportedFireModes: FireMode[];
  pelletsPerShot: number;
  baseMuzzleVelocity: number; // m/s
  bulletMassGrams: number;
  dragCoefficient: number;
  baseDamage: number;
  rpm: number;
  baseVerticalRecoil: number;
  baseHorizontalSway: number;
  baseAdsTimeMs: number;
  baseReloadTimeSec: number;
  baseMagCapacity: number;
  reserveMags: number;
  baseMoveSpeed: number;
  baseSpreadMoa: number;
  projectileType?: 'bullet' | 'rocket' | 'grenade_40mm';
  blastRadiusM?: number;
}

export type LoadoutSelection = Record<AttachmentSlot, string>;

export interface SavedLoadoutPreset {
  id: string;
  name: string;
  weaponId: string;
  sidearmId: string;
  skinId: WeaponSkinId;
  loadout: LoadoutSelection;
}

export interface ComputedWeaponStats {
  muzzleVelocity: number;
  bulletMassGrams: number;
  dragCoefficient: number;
  baseDamage: number;
  pelletsPerShot: number;
  rpm: number;
  verticalRecoil: number;
  horizontalSway: number;
  adsTimeMs: number;
  reloadTimeSec: number;
  magCapacity: number;
  maxReserveAmmo: number;
  moveSpeed: number;
  spreadMoa: number;
  hipSpreadMult: number;
  zoomFactor: number;
  muzzleFlashScale: number;
  soundRangeMeters: number;
  isSuppressed: boolean;
  scopeType: ScopeType;
  turnWeight: number;
  hasLaser: boolean;
  hasBipod: boolean;
  ammoType: AmmoType;
  armorPenetrationBonus: number;
  dropAt100mCm: number;
  dropAt200mCm: number;
  kineticEnergyJ: number;
  projectileType: 'bullet' | 'rocket' | 'grenade_40mm';
  blastRadiusM: number;
}

export interface TrajectoryPoint {
  distanceM: number;
  dropCm: number;
  velocityMs: number;
  energyJ: number;
  flightTimeMs: number;
}

export interface ShotTelemetry {
  id: number;
  distanceM: number;
  flightTimeMs: number;
  dropCm: number;
  impactVelocityMs: number;
  energyJ: number;
  damageDealt: number;
  material: MaterialSurface | 'bot_head' | 'bot_body' | 'drone';
  penetrated: boolean;
  ricocheted: boolean;
  windDriftCm: number;
}

export type BotArchetype =
  | 'assault'
  | 'heavy'
  | 'sniper'
  | 'breacher'
  | 'drone'
  | 'ally_pointman'
  | 'ally_support';

export type AiTacticalState =
  | 'patrol'
  | 'engage'
  | 'flank'
  | 'seeking_cover'
  | 'in_cover'
  | 'reloading'
  | 'suppressing'
  | 'objective'
  | 'downed';

export type SquadOrder = 'follow' | 'hold_zone' | 'assault' | 'regroup';

export type AiDifficulty = 'recruit' | 'tactical' | 'veteran';

export interface PlayerSettings {
  fov: number;
  mouseSensitivity: number;
  aiDifficulty: AiDifficulty;
  squadSize: number;
  crosshairColor: 'amber' | 'cyan' | 'emerald' | 'rose';
  showBulletTrails: boolean;
}

export interface MatchFeedItem {
  id: number;
  text: string;
  kind:
    | 'kill'
    | 'penetration'
    | 'ricochet'
    | 'objective'
    | 'hit'
    | 'economy'
    | 'ally'
    | 'explosion'
    | 'streak';
  timestamp: number;
}

export interface PlayerProgression {
  level: number;
  xp: number;
  credits: number;
  unlockedWeapons: string[];
  unlockedAttachments: string[];
  kills: number;
  headshots: number;
  penetrationHits: number;
  ricochetHits: number;
  barrelKills: number;
  grenadeKills: number;
  zonesCaptured: number;
  wavesCleared: number;
  shotsFired: number;
  shotsHit: number;
  claimedMissions: string[];
}

export interface TacticalMission {
  id: string;
  title: string;
  description: string;
  metric: keyof Pick<
    PlayerProgression,
    | 'kills'
    | 'headshots'
    | 'penetrationHits'
    | 'ricochetHits'
    | 'barrelKills'
    | 'zonesCaptured'
    | 'wavesCleared'
  >;
  target: number;
  rewardCredits: number;
  rewardXp: number;
}

export interface RoomPeer {
  id: string;
  callsign: string;
  weaponId: string;
  ready: boolean;
  isSelf?: boolean;
  lastSeen: number;
}

export interface MatchReport {
  winnerText: string;
  blueScore: number;
  redScore: number;
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  penetrations: number;
  ricochets: number;
  damageDealt: number;
  longestKillM: number;
  creditsEarned: number;
  mode: MatchMode;
  mapId: MapId;
  mvpName: string;
}

export interface MapConfig {
  id: MapId;
  name: string;
  englishName: string;
  engagementRange: string;
  recommendedBuild: string;
  description: string;
  windSpeedMs: number;
  windDirectionLabel: string;
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  sunHex: number;
  sunIntensity: number;
  groundHex: number;
  isNight?: boolean;
  isSnow?: boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}
