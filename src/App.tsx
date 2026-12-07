import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CombatArena } from './components/CombatArena';
import { GunsmithStudio } from './components/GunsmithStudio';
import { StartLobby } from './components/StartLobby';
import {
  ATTACHMENTS,
  DEFAULT_LOADOUT,
  DEFAULT_PRESETS,
  DEFAULT_SETTINGS,
  TACTICAL_MISSIONS,
  WEAPON_PLATFORMS,
} from './data/weapons';
import {
  LoadoutSelection,
  MapId,
  MatchMode,
  PlayerProgression,
  PlayerSettings,
  SavedLoadoutPreset,
  WeaponSkinId,
} from './types/ballistics';

type AppView = 'lobby' | 'gunsmith' | 'combat';

const STORAGE_KEY = 'tactical_ballistics_profile_v2';
const SETTINGS_STORAGE_KEY = 'tactical_ballistics_settings_v2';
const PRESETS_STORAGE_KEY = 'tactical_ballistics_presets_v2';

const FREE_ATTACHMENTS = ATTACHMENTS.filter((a) => a.price === 0).map(
  (a) => a.id,
);

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  private handleErrorKeyDown = (e: KeyboardEvent) => {
    if (!this.state.error || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'KeyR' || e.code === 'Enter') {
      e.preventDefault();
      window.location.reload();
    }
  };

  componentDidMount() {
    window.addEventListener('keydown', this.handleErrorKeyDown);
  }

  componentWillUnmount() {
    window.removeEventListener('keydown', this.handleErrorKeyDown);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="h-screen w-screen flex flex-col items-center justify-center bg-[#0B0E14] text-slate-100 p-6 text-center gap-3">
          <h2 className="font-display text-2xl font-bold text-amber-400">
            畫面載入異常
          </h2>
          <p className="text-sm text-slate-300 max-w-md">
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-sm font-semibold cursor-pointer"
          >
            重新整理頁面 [R]
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const INITIAL_PROGRESSION: PlayerProgression = {
  level: 1,
  xp: 0,
  credits: 2400,
  unlockedWeapons: ['vx9', 'mk18', 'p226', 'rpg7'],
  unlockedAttachments: Array.from(new Set([...FREE_ATTACHMENTS, 'optics_acog_4x'])),
  kills: 0,
  headshots: 0,
  penetrationHits: 0,
  ricochetHits: 0,
  barrelKills: 0,
  grenadeKills: 0,
  zonesCaptured: 0,
  wavesCleared: 0,
  shotsFired: 0,
  shotsHit: 0,
  claimedMissions: [],
};

function loadProgression(): PlayerProgression {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem('tactical_ballistics_profile_v1');
    if (!raw) return INITIAL_PROGRESSION;
    const parsed = JSON.parse(raw);
    return {
      ...INITIAL_PROGRESSION,
      ...parsed,
      credits:
        typeof parsed.credits === 'number'
          ? parsed.credits
          : INITIAL_PROGRESSION.credits,
      unlockedWeapons: Array.isArray(parsed.unlockedWeapons)
        ? Array.from(new Set(['vx9', 'mk18', 'p226', 'rpg7', ...parsed.unlockedWeapons]))
        : INITIAL_PROGRESSION.unlockedWeapons,
      unlockedAttachments: Array.isArray(parsed.unlockedAttachments)
        ? Array.from(
            new Set([...FREE_ATTACHMENTS, 'optics_acog_4x', ...parsed.unlockedAttachments]),
          )
        : INITIAL_PROGRESSION.unlockedAttachments,
      claimedMissions: Array.isArray(parsed.claimedMissions)
        ? parsed.claimedMissions
        : [],
    };
  } catch {
    return INITIAL_PROGRESSION;
  }
}

function loadSettings(): PlayerSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadPresets(): SavedLoadoutPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return DEFAULT_PRESETS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length === 3
      ? parsed
      : DEFAULT_PRESETS;
  } catch {
    return DEFAULT_PRESETS;
  }
}

export default function App() {
  const [view, setView] = useState<AppView>('lobby');
  const [selectedMap, setSelectedMap] = useState<MapId>('port');
  const [selectedMode, setSelectedMode] = useState<MatchMode>('tdm');
  const [weaponId, setWeaponId] = useState<string>('mk18');
  const [sidearmId, setSidearmId] = useState<string>('p226');
  const [skinId, setSkinId] = useState<WeaponSkinId>('tactical_black');
  const [loadout, setLoadout] = useState<LoadoutSelection>(DEFAULT_LOADOUT);
  const [savedPresets, setSavedPresets] =
    useState<SavedLoadoutPreset[]>(loadPresets);
  const [settings, setSettings] = useState<PlayerSettings>(loadSettings);
  const [roomCode, setRoomCode] = useState<string>('TB01');

  const [progression, setProgression] =
    useState<PlayerProgression>(loadProgression);
  const progressionRef = useRef(progression);
  progressionRef.current = progression;

  useEffect(() => {
    progressionRef.current = progression;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progression));
    } catch {
      // Ignore storage quota errors
    }
  }, [progression]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(savedPresets));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedPresets]);

  const handleRecordProgress = useCallback(
    (delta: Partial<PlayerProgression>) => {
      setProgression((prev) => {
        const nextXp = prev.xp + (delta.xp ?? 0);
        const nextLevel = Math.max(1, Math.floor(nextXp / 250) + 1);
        return {
          ...prev,
          level: nextLevel,
          xp: nextXp,
          credits: prev.credits + (delta.credits ?? 0),
          kills: prev.kills + (delta.kills ?? 0),
          headshots: prev.headshots + (delta.headshots ?? 0),
          penetrationHits:
            prev.penetrationHits + (delta.penetrationHits ?? 0),
          ricochetHits: prev.ricochetHits + (delta.ricochetHits ?? 0),
          barrelKills: prev.barrelKills + (delta.barrelKills ?? 0),
          grenadeKills: prev.grenadeKills + (delta.grenadeKills ?? 0),
          zonesCaptured: prev.zonesCaptured + (delta.zonesCaptured ?? 0),
          wavesCleared: prev.wavesCleared + (delta.wavesCleared ?? 0),
          shotsFired: prev.shotsFired + (delta.shotsFired ?? 0),
          shotsHit: prev.shotsHit + (delta.shotsHit ?? 0),
        };
      });
    },
    [],
  );

  const handleBuyWeapon = useCallback(
    (targetWeaponId: string, price: number): boolean => {
      const current = progressionRef.current;
      const def = WEAPON_PLATFORMS.find((w) => w.id === targetWeaponId);
      if (current.unlockedWeapons.includes(targetWeaponId)) {
        if (def?.slotKind === 'secondary') setSidearmId(targetWeaponId);
        else setWeaponId(targetWeaponId);
        return true;
      }
      if (current.credits < price) {
        return false;
      }
      const next: PlayerProgression = {
        ...current,
        credits: current.credits - price,
        unlockedWeapons: [...current.unlockedWeapons, targetWeaponId],
      };
      progressionRef.current = next;
      setProgression(next);
      if (def?.slotKind === 'secondary') setSidearmId(targetWeaponId);
      else setWeaponId(targetWeaponId);
      return true;
    },
    [],
  );

  const handleBuyAttachment = useCallback(
    (attachmentId: string, price: number): boolean => {
      const current = progressionRef.current;
      if (price === 0 || current.unlockedAttachments.includes(attachmentId)) {
        return true;
      }
      if (current.credits < price) {
        return false;
      }
      const next: PlayerProgression = {
        ...current,
        credits: current.credits - price,
        unlockedAttachments: [...current.unlockedAttachments, attachmentId],
      };
      progressionRef.current = next;
      setProgression(next);
      return true;
    },
    [],
  );

  const handleClaimMission = useCallback((missionId: string): boolean => {
    const mission = TACTICAL_MISSIONS.find((m) => m.id === missionId);
    const current = progressionRef.current;
    if (!mission) return false;
    if (current.claimedMissions.includes(missionId)) return false;
    if (current[mission.metric] < mission.target) return false;
    const nextXp = current.xp + mission.rewardXp;
    const next: PlayerProgression = {
      ...current,
      credits: current.credits + mission.rewardCredits,
      xp: nextXp,
      level: Math.max(1, Math.floor(nextXp / 250) + 1),
      claimedMissions: [...current.claimedMissions, missionId],
    };
    progressionRef.current = next;
    setProgression(next);
    return true;
  }, []);

  const handleSpendCredits = useCallback((amount: number): boolean => {
    const current = progressionRef.current;
    if (current.credits < amount) {
      return false;
    }
    const next: PlayerProgression = {
      ...current,
      credits: current.credits - amount,
    };
    progressionRef.current = next;
    setProgression(next);
    return true;
  }, []);

  const handleSavePreset = useCallback(
    (slotIdx: number) => {
      setSavedPresets((prev) =>
        prev.map((item, idx) =>
          idx === slotIdx
            ? {
                ...item,
                name: `自訂配置 ${slotIdx + 1} (${weaponId.toUpperCase()})`,
                weaponId,
                sidearmId,
                skinId,
                loadout,
              }
            : item,
        ),
      );
    },
    [loadout, sidearmId, skinId, weaponId],
  );

  const handleLoadPreset = useCallback((preset: SavedLoadoutPreset) => {
    const unlockedW = progressionRef.current.unlockedWeapons;
    const unlockedA = progressionRef.current.unlockedAttachments;
    if (unlockedW.includes(preset.weaponId)) setWeaponId(preset.weaponId);
    if (unlockedW.includes(preset.sidearmId)) setSidearmId(preset.sidearmId);
    setSkinId(preset.skinId);
    setLoadout((prev) => ({
      muzzle: unlockedA.includes(preset.loadout.muzzle)
        ? preset.loadout.muzzle
        : prev.muzzle,
      barrel: unlockedA.includes(preset.loadout.barrel)
        ? preset.loadout.barrel
        : prev.barrel,
      optics: unlockedA.includes(preset.loadout.optics)
        ? preset.loadout.optics
        : prev.optics,
      magazine: unlockedA.includes(preset.loadout.magazine)
        ? preset.loadout.magazine
        : prev.magazine,
      underbarrel: unlockedA.includes(preset.loadout.underbarrel)
        ? preset.loadout.underbarrel
        : prev.underbarrel,
      stock: unlockedA.includes(preset.loadout.stock)
        ? preset.loadout.stock
        : prev.stock,
      ammo: unlockedA.includes(preset.loadout.ammo)
        ? preset.loadout.ammo
        : prev.ammo,
    }));
  }, []);

  const deployToMap = useCallback(
    (mapId: MapId, mode?: MatchMode) => {
      const unlocked = progressionRef.current.unlockedWeapons;
      if (!unlocked.includes(weaponId)) {
        setWeaponId('mk18');
      }
      if (!unlocked.includes(sidearmId)) {
        setSidearmId('p226');
      }
      setSelectedMap(mapId);
      setSelectedMode(
        mapId === 'range'
          ? 'range'
          : mode && mode !== 'range'
            ? mode
            : 'tdm',
      );
      setView('combat');
    },
    [sidearmId, weaponId],
  );

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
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

      if (e.code === 'Backquote') {
        e.preventDefault();
        if (document.pointerLockElement) document.exitPointerLock?.();
        setView('lobby');
        return;
      }
      if (view === 'combat') {
        return;
      }
      if (e.code === 'KeyG') {
        e.preventDefault();
        setView('gunsmith');
        return;
      }
      if (e.code === 'KeyP') {
        e.preventDefault();
        deployToMap('range', 'range');
        return;
      }
      if (e.code === 'KeyO') {
        e.preventDefault();
        deployToMap(
          selectedMap === 'range' ? 'port' : selectedMap,
          selectedMode === 'range' ? 'tdm' : selectedMode,
        );
        return;
      }
      if (
        e.code === 'Enter' &&
        (view === 'lobby' || view === 'gunsmith') &&
        !(target instanceof HTMLButtonElement)
      ) {
        e.preventDefault();
        deployToMap(selectedMap, selectedMode);
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [deployToMap, selectedMap, selectedMode, view]);

  return (
    <AppErrorBoundary>
      <div className="h-screen w-screen flex flex-col bg-[#0B0E14] text-slate-100 overflow-hidden">
        {/* Strict 3-Zone Top Bar Contract */}
        <header className="h-14 shrink-0 flex items-center justify-between gap-8 px-6 border-b border-slate-800/90 bg-[#0B0E14]">
          {/* Zone 1: Single-Element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setView('lobby')}
            title="返回作戰大廳 (~)"
            className="font-display text-xl font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Tactical Ballistics
          </button>

          {/* Zone 2: 4 Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            <button
              type="button"
              onClick={() => setView('lobby')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                view === 'lobby'
                  ? 'border-amber-500 text-slate-50'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
            >
              作戰大廳 <span className="text-[11px] font-mono-tabular opacity-65">[~]</span>
            </button>
            <button
              type="button"
              onClick={() => setView('gunsmith')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                view === 'gunsmith'
                  ? 'border-amber-500 text-slate-50'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
            >
              改槍工坊 <span className="text-[11px] font-mono-tabular opacity-65">[G]</span>
            </button>
            <button
              type="button"
              onClick={() => deployToMap('range', 'range')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                view === 'combat' && selectedMap === 'range'
                  ? 'border-amber-500 text-slate-50'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
            >
              個人練習 <span className="text-[11px] font-mono-tabular opacity-65">[P]</span>
            </button>
            <button
              type="button"
              onClick={() =>
                deployToMap(
                  selectedMap === 'range' ? 'port' : selectedMap,
                  selectedMode === 'range' ? 'tdm' : selectedMode,
                )
              }
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 cursor-pointer ${
                view === 'combat' && selectedMap !== 'range'
                  ? 'border-amber-500 text-slate-50'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
            >
              實戰對戰 <span className="text-[11px] font-mono-tabular opacity-65">[O]</span>
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            {view === 'combat' ? (
              <button
                type="button"
                onClick={() => setView('lobby')}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                返回大廳 [~]
              </button>
            ) : (
              <button
                type="button"
                onClick={() => deployToMap(selectedMap, selectedMode)}
                className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                正式開戰 [Enter]
              </button>
            )}
          </div>
        </header>

        {/* Main Active Workspace */}
        <main className="flex-1 min-h-0 flex overflow-hidden">
          {view === 'lobby' ? (
            <StartLobby
              weaponId={weaponId}
              setWeaponId={setWeaponId}
              sidearmId={sidearmId}
              skinId={skinId}
              loadout={loadout}
              selectedMap={selectedMap}
              setSelectedMap={setSelectedMap}
              selectedMode={selectedMode}
              setSelectedMode={setSelectedMode}
              progression={progression}
              settings={settings}
              setSettings={setSettings}
              roomCode={roomCode}
              setRoomCode={setRoomCode}
              onClaimMission={handleClaimMission}
              onStartDeploy={(mapId, mode) => deployToMap(mapId, mode)}
              onOpenGunsmith={() => setView('gunsmith')}
            />
          ) : view === 'gunsmith' ? (
            <GunsmithStudio
              weaponId={weaponId}
              setWeaponId={setWeaponId}
              sidearmId={sidearmId}
              setSidearmId={setSidearmId}
              skinId={skinId}
              setSkinId={setSkinId}
              loadout={loadout}
              setLoadout={setLoadout}
              savedPresets={savedPresets}
              onSavePreset={handleSavePreset}
              onLoadPreset={handleLoadPreset}
              selectedMap={selectedMap}
              setSelectedMap={setSelectedMap}
              progression={progression}
              onBuyWeapon={handleBuyWeapon}
              onBuyAttachment={handleBuyAttachment}
              onDeploy={(mapId) => deployToMap(mapId)}
            />
          ) : (
            <CombatArena
              mapId={selectedMap}
              initialMatchMode={selectedMode}
              weaponId={weaponId}
              setWeaponId={setWeaponId}
              sidearmId={sidearmId}
              skinId={skinId}
              loadout={loadout}
              progression={progression}
              settings={settings}
              setSettings={setSettings}
              onBuyWeapon={handleBuyWeapon}
              onSpendCredits={handleSpendCredits}
              onRecordProgress={handleRecordProgress}
              onBackToGunsmith={() => setView('gunsmith')}
            />
          )}
        </main>
      </div>
    </AppErrorBoundary>
  );
}
