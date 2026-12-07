import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Crosshair,
  Play,
  Radio,
  Shield,
  Sliders,
  Target,
  Users,
  Wind,
} from 'lucide-react';
import {
  MAP_CONFIGS,
  TACTICAL_MISSIONS,
  WEAPON_PLATFORMS,
} from '../data/weapons';
import {
  AiDifficulty,
  LoadoutSelection,
  MapId,
  MatchMode,
  PlayerProgression,
  PlayerSettings,
  RoomPeer,
  WeaponSkinId,
} from '../types/ballistics';
import { GunsmithViewport } from './GunsmithViewport';

interface StartLobbyProps {
  weaponId: string;
  setWeaponId: (id: string) => void;
  sidearmId: string;
  skinId: WeaponSkinId;
  loadout: LoadoutSelection;
  selectedMap: MapId;
  setSelectedMap: (map: MapId) => void;
  selectedMode: MatchMode;
  setSelectedMode: (mode: MatchMode) => void;
  progression: PlayerProgression;
  settings: PlayerSettings;
  setSettings: React.Dispatch<React.SetStateAction<PlayerSettings>>;
  roomCode: string;
  setRoomCode: (code: string) => void;
  onClaimMission: (missionId: string) => boolean;
  onStartDeploy: (mapId: MapId, mode: MatchMode) => void;
  onOpenGunsmith: () => void;
}

type DeploymentKind = 'combat' | 'practice';
type LobbyTab = 'deploy' | 'missions' | 'room';

const COMBAT_MAPS: Array<{ id: Exclude<MapId, 'range'>; key: string }> = [
  { id: 'port', key: '9' },
  { id: 'desert', key: '0' },
  { id: 'night_city', key: '-' },
  { id: 'arctic_outpost', key: '=' },
];

export const StartLobby: React.FC<StartLobbyProps> = ({
  weaponId,
  setWeaponId,
  sidearmId,
  skinId,
  loadout,
  selectedMap,
  setSelectedMap,
  selectedMode,
  setSelectedMode,
  progression,
  settings,
  setSettings,
  roomCode,
  setRoomCode,
  onClaimMission,
  onStartDeploy,
  onOpenGunsmith,
}) => {
  const [rightTab, setRightTab] = useState<LobbyTab>('deploy');
  const [deployKind, setDeployKind] = useState<DeploymentKind>(
    selectedMap === 'range' ? 'practice' : 'combat',
  );
  const [combatMap, setCombatMap] = useState<Exclude<MapId, 'range'>>(
    selectedMap === 'range' ? 'port' : selectedMap,
  );
  const [combatMode, setCombatMode] = useState<Exclude<MatchMode, 'range'>>(
    selectedMode === 'range' ? 'tdm' : selectedMode,
  );

  // Local Co-op Room BroadcastChannel state
  const [callsign, setCallsign] = useState<string>('VANGUARD-1');
  const [isReady, setIsReady] = useState<boolean>(true);
  const [peers, setPeers] = useState<RoomPeer[]>([]);
  const peerIdRef = useRef<string>(
    `peer_${Math.random().toString(36).slice(2, 8)}`,
  );
  const channelRef = useRef<BroadcastChannel | null>(null);

  const unlockedPrimaries = WEAPON_PLATFORMS.filter(
    (w) =>
      w.slotKind === 'primary' && progression.unlockedWeapons.includes(w.id),
  );
  const activeWeapon =
    WEAPON_PLATFORMS.find((w) => w.id === weaponId) ?? WEAPON_PLATFORMS[0];
  const activeSidearm =
    WEAPON_PLATFORMS.find((w) => w.id === sidearmId) ?? WEAPON_PLATFORMS[10];

  const activeMapId: MapId = deployKind === 'practice' ? 'range' : combatMap;
  const activeMode: MatchMode =
    deployKind === 'practice' ? 'range' : combatMode;
  const mapCfg = MAP_CONFIGS[activeMapId];

  const handleSelectKind = (kind: DeploymentKind) => {
    setDeployKind(kind);
    if (kind === 'practice') {
      setSelectedMap('range');
      setSelectedMode('range');
    } else {
      setSelectedMap(combatMap);
      setSelectedMode(combatMode);
    }
  };

  const handleSelectCombatMap = (m: Exclude<MapId, 'range'>) => {
    setDeployKind('combat');
    setCombatMap(m);
    setSelectedMap(m);
    setSelectedMode(combatMode);
  };

  const handleSelectCombatMode = (mode: Exclude<MatchMode, 'range'>) => {
    setDeployKind('combat');
    setCombatMode(mode);
    setSelectedMap(combatMap);
    setSelectedMode(mode);
  };

  // Multi-tab P2P / Co-op Room sync via BroadcastChannel (zero APIs)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(`tactical_ballistics_room_${roomCode}`);
    channelRef.current = ch;

    const sendHeartbeat = () => {
      ch.postMessage({
        type: 'heartbeat',
        peer: {
          id: peerIdRef.current,
          callsign,
          weaponId,
          ready: isReady,
          lastSeen: Date.now(),
        } as RoomPeer,
      });
    };

    ch.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'heartbeat' && msg.peer) {
        const incoming: RoomPeer = msg.peer;
        if (incoming.id === peerIdRef.current) return;
        setPeers((prev) => {
          const filtered = prev.filter(
            (p) => p.id !== incoming.id && Date.now() - p.lastSeen < 4500,
          );
          return [...filtered, { ...incoming, lastSeen: Date.now() }];
        });
      } else if (msg.type === 'launch' && msg.mapId && msg.mode) {
        onStartDeploy(msg.mapId, msg.mode);
      }
    };

    sendHeartbeat();
    const timer = window.setInterval(() => {
      sendHeartbeat();
      setPeers((prev) => prev.filter((p) => Date.now() - p.lastSeen < 4500));
    }, 1500);

    return () => {
      window.clearInterval(timer);
      ch.close();
      channelRef.current = null;
    };
  }, [callsign, isReady, onStartDeploy, roomCode, weaponId]);

  const broadcastLaunch = () => {
    channelRef.current?.postMessage({
      type: 'launch',
      mapId: activeMapId,
      mode: activeMode,
    });
    onStartDeploy(activeMapId, activeMode);
  };

  const claimableCount = TACTICAL_MISSIONS.filter(
    (m) =>
      !progression.claimedMissions.includes(m.id) &&
      progression[m.metric] >= m.target,
  ).length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.code === 'KeyJ') {
        e.preventDefault();
        setRightTab('deploy');
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        setRightTab('missions');
      } else if (e.code === 'KeyN') {
        e.preventDefault();
        setRightTab('room');
      } else if (e.code === 'KeyQ') {
        e.preventDefault();
        setRightTab('deploy');
        setDeployKind('combat');
        setSelectedMap(combatMap);
        setSelectedMode(combatMode);
      } else if (e.code === 'KeyE' || e.code === 'Digit8') {
        e.preventDefault();
        setDeployKind('practice');
        setSelectedMap('range');
        setSelectedMode('range');
      } else if (e.code === 'Digit9') {
        e.preventDefault();
        handleSelectCombatMap('port');
      } else if (e.code === 'Digit0') {
        e.preventDefault();
        handleSelectCombatMap('desert');
      } else if (e.code === 'Minus') {
        e.preventDefault();
        handleSelectCombatMap('night_city');
      } else if (e.code === 'Equal') {
        e.preventDefault();
        handleSelectCombatMap('arctic_outpost');
      } else if (e.code === 'KeyT') {
        e.preventDefault();
        handleSelectCombatMode('tdm');
      } else if (e.code === 'KeyY') {
        e.preventDefault();
        handleSelectCombatMode('domination');
      } else if (e.code === 'KeyU') {
        e.preventDefault();
        handleSelectCombatMode('snd');
      } else if (e.code === 'KeyI') {
        e.preventDefault();
        handleSelectCombatMode('survival');
      } else if (rightTab === 'room' && (e.code === 'KeyA' || e.code === 'KeyS' || e.code === 'KeyD')) {
        e.preventDefault();
        const diff: AiDifficulty =
          e.code === 'KeyA'
            ? 'recruit'
            : e.code === 'KeyS'
              ? 'tactical'
              : 'veteran';
        setSettings((p) => ({ ...p, aiDifficulty: diff }));
      } else if (rightTab === 'room' && e.code === 'KeyR') {
        e.preventDefault();
        setIsReady((v) => !v);
      } else if (rightTab === 'room' && e.code === 'KeyL') {
        e.preventDefault();
        broadcastLaunch();
      } else if (e.code.startsWith('Digit')) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        if (idx >= 0 && idx < 7 && unlockedPrimaries[idx]) {
          e.preventDefault();
          setWeaponId(unlockedPrimaries[idx].id);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    combatMap,
    combatMode,
    rightTab,
    setSelectedMap,
    setSelectedMode,
    setSettings,
    setWeaponId,
    unlockedPrimaries,
  ]);

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row bg-[#0B0E14] overflow-hidden">
      {/* Left 3D Live Weapon Showcase & Selected Mission Brief */}
      <div className="relative flex-1 min-w-0 min-h-[260px] h-full border-b lg:border-b-0 lg:border-r border-slate-800/90">
        <GunsmithViewport
          weaponId={weaponId}
          loadout={loadout}
          skinId={skinId}
          explodeAmount={0}
          resetSignal={0}
        />

        {/* Top-Left Title & Player Record */}
        <div className="pointer-events-none absolute top-6 left-7 z-10 max-w-xl">
          <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-tabular">
            <span>Lv.{progression.level}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-400">
              戰術金幣 ${progression.credits.toLocaleString()}
            </span>
            <span aria-hidden="true">·</span>
            <span>累計擊殺 {progression.kills}</span>
            <span aria-hidden="true">·</span>
            <span>爆頭 {progression.headshots}</span>
          </div>
          <h1 className="font-display text-4xl font-bold tracking-tight text-slate-50 mt-1 text-balance">
            作戰部署與彈道訓練中心
          </h1>
          <p className="text-sm text-slate-300 mt-2 max-w-md leading-relaxed">
            5 張多氣候戰場、4 種實戰模式（含爆破攻防與波次生存），與會掩體躲避、側翼包抄、投擲手榴彈與急救隊友的智能戰術 AI 協同作戰。
          </p>
        </div>

        {/* Bottom-Left Equipped Loadout Quick Strip */}
        <div className="absolute bottom-5 left-7 right-7 z-10 bg-[#0F141D]/92 border border-slate-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-400">
              出戰主武器 · {activeWeapon.caliber} · 副武 {activeSidearm.id.toUpperCase()}
            </div>
            <div className="text-base font-semibold text-slate-100">
              {activeWeapon.name}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {unlockedPrimaries.slice(0, 7).map((wp, idx) => (
              <button
                key={wp.id}
                type="button"
                onClick={() => setWeaponId(wp.id)}
                className={`px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  wp.id === weaponId
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'bg-slate-800/85 text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
              >
                {wp.id.toUpperCase()}{' '}
                <span className="font-mono-tabular opacity-65">[{idx + 1}]</span>
              </button>
            ))}
            <button
              type="button"
              onClick={onOpenGunsmith}
              className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5 text-amber-400" />
              改槍與軍火庫{' '}
              <span className="font-mono-tabular opacity-65">[G]</span>
            </button>
          </div>
        </div>
      </div>

      {/* Right Deployment / Missions / Local Room & AI Settings Panel */}
      <aside className="w-full lg:w-[475px] shrink-0 h-full bg-[#0F141D] flex flex-col min-h-0">
        {/* Top Tab Switcher */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-800/80">
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#0A0E15] rounded-lg border border-slate-800/80">
            <button
              type="button"
              onClick={() => setRightTab('deploy')}
              className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                rightTab === 'deploy'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              戰場部署 [J]
            </button>
            <button
              type="button"
              onClick={() => setRightTab('missions')}
              className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer flex items-center justify-center gap-1 ${
                rightTab === 'missions'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              任務{claimableCount > 0 ? `(${claimableCount})` : ''} [M]
            </button>
            <button
              type="button"
              onClick={() => setRightTab('room')}
              className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer flex items-center justify-center gap-1 ${
                rightTab === 'room'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              房間/AI [N]
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto tactical-scroll p-5 space-y-5">
          {rightTab === 'deploy' && (
            <>
              {/* Step 1: Choose Combat vs Solo Practice */}
              <div className="space-y-2.5">
                <h2 className="text-sm font-semibold text-slate-200">
                  01. 選擇行動模式
                </h2>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSelectKind('combat')}
                    className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                      deployKind === 'combat'
                        ? 'bg-[#171F2E] border-amber-500/85'
                        : 'bg-[#121824] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-100">
                      <span className="flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-sky-400 shrink-0" />
                        <span>實戰部隊作戰</span>
                      </span>
                      <span className="text-[11px] font-mono-tabular text-slate-400">
                        [Q]
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      藍隊小隊協同對抗 4 大模式與智能多兵種敵軍（含無人機）。
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectKind('practice')}
                    className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                      deployKind === 'practice'
                        ? 'bg-[#171F2E] border-amber-500/85'
                        : 'bg-[#121824] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-100">
                      <span className="flex items-center gap-1.5">
                        <Target className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>個人靶場練習</span>
                      </span>
                      <span className="text-[11px] font-mono-tabular text-slate-400">
                        [E]
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      無敵火干擾，含計時反應打靶、300m 下墜、穿透與油桶測試。
                    </p>
                  </button>
                </div>
              </div>

              {deployKind === 'combat' ? (
                <>
                  {/* Step 2: 4 Combat Maps */}
                  <div className="space-y-2">
                    <h2 className="text-sm font-semibold text-slate-200">
                      02. 選擇對戰場地 (4 大戰區)
                    </h2>
                    <div className="space-y-2">
                      {COMBAT_MAPS.map(({ id, key }) => {
                        const cfg = MAP_CONFIGS[id];
                        const selected = combatMap === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => handleSelectCombatMap(id)}
                            className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#171F2E] border-amber-500/80'
                                : 'bg-[#121824] border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-100">
                                {cfg.name}{' '}
                                <span className="text-[11px] font-mono-tabular text-slate-400">
                                  [{key}]
                                </span>
                              </span>
                              <span className="text-xs font-mono-tabular text-cyan-400 flex items-center gap-1 whitespace-nowrap">
                                <Wind className="w-3.5 h-3.5" />
                                {cfg.windDirectionLabel}
                              </span>
                            </div>
                            <div className="text-[11px] text-amber-300/90 mt-0.5">
                              {cfg.engagementRange} · 推薦 {cfg.recommendedBuild}
                            </div>
                            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                              {cfg.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 3: 4 Combat Rules */}
                  <div className="space-y-2">
                    <h2 className="text-sm font-semibold text-slate-200">
                      03. 選擇作戰規則
                    </h2>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          {
                            id: 'tdm',
                            name: '團隊死鬥 (TDM)',
                            desc: '率先達成 50 擊殺獲勝',
                            key: 'T',
                          },
                          {
                            id: 'domination',
                            name: '據點爭奪 (A/B/C)',
                            desc: '搶佔三區達 150 分',
                            key: 'Y',
                          },
                          {
                            id: 'snd',
                            name: '爆破攻防 (S&D)',
                            desc: 'A/B 點裝包 [U] 並守至引爆',
                            key: 'U',
                          },
                          {
                            id: 'survival',
                            name: '波次生存戰',
                            desc: '抵禦漸強敵軍與無人機波次',
                            key: 'I',
                          },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleSelectCombatMode(m.id)}
                          className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                            combatMode === m.id
                              ? 'bg-[#171F2E] border-amber-500/80'
                              : 'bg-[#121824] border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-xs font-semibold text-slate-100">
                            <span>{m.name}</span>
                            <span className="text-[11px] font-mono-tabular text-slate-400">
                              [{m.key}]
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-1">
                            {m.desc}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <h2 className="text-sm font-semibold text-slate-200">
                    02. 靶場訓練配置
                  </h2>
                  <div className="p-4 rounded-lg bg-[#121824] border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-100">
                        {MAP_CONFIGS.range.name}
                      </span>
                      <span className="text-xs font-mono-tabular text-cyan-400">
                        {MAP_CONFIGS.range.windDirectionLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {MAP_CONFIGS.range.description}
                    </p>
                    <div className="pt-2 border-t border-slate-800/80 text-xs text-slate-300 space-y-1">
                      <div>· 25m – 300m 測距鋼靶與即時下墜／風偏遙測</div>
                      <div>· 按 [U] 啟動 30 秒靶場反應計時挑戰</div>
                      <div>· 40m – 195m 多兵種靶與空中偵察機實彈測試</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Squad Summary */}
              <div className="p-3 rounded-lg bg-[#121824] border border-slate-800/80 text-xs text-slate-400 leading-relaxed">
                <div className="flex items-center justify-between text-slate-200 font-semibold mb-1">
                  <span className="flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-sky-400" />
                    當前 AI 與編制設定
                  </span>
                  <span className="font-mono-tabular text-amber-400">
                    難度：{settings.aiDifficulty.toUpperCase()} · 藍隊 {settings.squadSize} 人
                  </span>
                </div>
                戰場中可按 [F1] 跟隨、[F2] 守據點、[F3] 突擊、[F4] 集合救援倒地隊友；按 [Esc] 隨時微調靈敏度與 FOV。
              </div>
            </>
          )}

          {rightTab === 'missions' && (
            <div className="space-y-3">
              <div className="text-xs text-slate-400">
                達成實戰與彈道里程碑後可在此領取大量戰術金幣與經驗值，加速解鎖 .50 反器材狙擊與熱成像鏡。
              </div>
              {TACTICAL_MISSIONS.map((m) => {
                const progress = Math.min(m.target, progression[m.metric]);
                const claimed = progression.claimedMissions.includes(m.id);
                const ready = !claimed && progress >= m.target;
                const pct = Math.round((progress / m.target) * 100);
                return (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-lg border ${
                      claimed
                        ? 'bg-[#0C1018] border-slate-800/60 opacity-75'
                        : ready
                          ? 'bg-[#171F2E] border-emerald-500/70'
                          : 'bg-[#121824] border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-slate-100">
                        {m.title}
                      </div>
                      <div className="text-xs font-mono-tabular text-amber-400">
                        +${m.rewardCredits} / +{m.rewardXp} XP
                      </div>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      {m.description}
                    </p>
                    <div className="mt-2.5 flex items-center gap-3">
                      <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            claimed
                              ? 'bg-slate-600'
                              : ready
                                ? 'bg-emerald-500'
                                : 'bg-amber-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-xs font-mono-tabular text-slate-300 shrink-0">
                        {progress}/{m.target}
                      </span>
                      {claimed ? (
                        <span className="text-xs text-emerald-400 flex items-center gap-1 shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          已領取
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!ready}
                          onClick={() => onClaimMission(m.id)}
                          className={`px-2.5 py-1 rounded text-xs font-semibold shrink-0 ${
                            ready
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          領取獎勵
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {rightTab === 'room' && (
            <div className="space-y-5">
              {/* Local Co-op Room (BroadcastChannel) */}
              <div className="p-4 rounded-lg bg-[#121824] border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold text-slate-100 flex items-center gap-1.5">
                    <Radio className="w-4 h-4 text-sky-400" />
                    同機多視窗連線房間 (免 API)
                  </div>
                  <span className="text-[11px] font-mono-tabular text-emerald-400">
                    在線分頁：{peers.length + 1}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  同一瀏覽器開啟多個視窗並輸入相同房號，可即時同步小隊列表與一鍵同時開戰（純本機 BroadcastChannel）。
                </p>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">
                      房間代碼
                    </label>
                    <input
                      type="text"
                      maxLength={8}
                      value={roomCode}
                      onChange={(e) =>
                        setRoomCode(e.target.value.toUpperCase().trim() || 'TB01')
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[#0A0E15] border border-slate-700 text-xs font-mono-tabular text-amber-300"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">
                      個人代號
                    </label>
                    <input
                      type="text"
                      maxLength={14}
                      value={callsign}
                      onChange={(e) => setCallsign(e.target.value || 'PLAYER')}
                      className="w-full px-2.5 py-1.5 rounded bg-[#0A0E15] border border-slate-700 text-xs font-mono-tabular text-slate-100"
                    />
                  </div>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#0A0E15] border border-sky-500/40">
                    <span className="font-mono-tabular text-sky-300">
                      {callsign} (你 · {weaponId.toUpperCase()})
                    </span>
                    <span className="text-emerald-400">
                      {isReady ? '已備戰' : '整備中'}
                    </span>
                  </div>
                  {peers.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#0A0E15] border border-slate-800"
                    >
                      <span className="font-mono-tabular text-slate-200">
                        {p.callsign} ({p.weaponId.toUpperCase()})
                      </span>
                      <span
                        className={
                          p.ready ? 'text-emerald-400' : 'text-amber-400'
                        }
                      >
                        {p.ready ? '已備戰' : '整備中'}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsReady((v) => !v)}
                    className="flex-1 py-1.5 px-3 rounded bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-100 cursor-pointer"
                  >
                    切換準備狀態 [R]
                  </button>
                  <button
                    type="button"
                    onClick={broadcastLaunch}
                    className="flex-1 py-1.5 px-3 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold cursor-pointer"
                  >
                    同步全房開戰 [L]
                  </button>
                </div>
              </div>

              {/* AI Difficulty & Gameplay Settings */}
              <div className="p-4 rounded-lg bg-[#121824] border border-slate-800 space-y-3.5 text-xs">
                <div className="text-sm font-semibold text-slate-100">
                  戰術 AI 與操作參數設定
                </div>

                <div>
                  <div className="text-slate-400 mb-1.5">AI 智能難度</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'recruit', label: '新兵 [A]' },
                        { id: 'tactical', label: '特戰 [S]' },
                        { id: 'veteran', label: '老兵 [D]' },
                      ] as const
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() =>
                          setSettings((p) => ({ ...p, aiDifficulty: d.id }))
                        }
                        className={`py-1.5 rounded border font-medium cursor-pointer ${
                          settings.aiDifficulty === d.id
                            ? 'bg-amber-500 border-amber-400 text-slate-950'
                            : 'bg-[#0A0E15] border-slate-800 text-slate-300'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-300">
                    藍隊友軍人數：{settings.squadSize} 人
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={4}
                    step={1}
                    value={settings.squadSize}
                    onChange={(e) =>
                      setSettings((p) => ({
                        ...p,
                        squadSize: Number(e.target.value),
                      }))
                    }
                    className="w-36 accent-amber-500 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-300">
                    視野廣角 (FOV)：{settings.fov}°
                  </span>
                  <input
                    type="range"
                    min={65}
                    max={95}
                    step={1}
                    value={settings.fov}
                    onChange={(e) =>
                      setSettings((p) => ({
                        ...p,
                        fov: Number(e.target.value),
                      }))
                    }
                    className="w-36 accent-amber-500 cursor-pointer"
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
                    className="w-36 accent-amber-500 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-300">準心顏色</span>
                  <div className="flex items-center gap-1.5">
                    {(['amber', 'cyan', 'emerald', 'rose'] as const).map(
                      (c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() =>
                            setSettings((p) => ({ ...p, crosshairColor: c }))
                          }
                          className={`w-6 h-6 rounded border cursor-pointer ${
                            settings.crosshairColor === c
                              ? 'border-white scale-110'
                              : 'border-slate-700'
                          }`}
                          style={{
                            backgroundColor:
                              c === 'amber'
                                ? '#f59e0b'
                                : c === 'cyan'
                                  ? '#22d3ee'
                                  : c === 'emerald'
                                    ? '#34d399'
                                    : '#fb7185',
                          }}
                        />
                      ),
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Primary Start Trigger */}
        <div className="p-5 border-t border-slate-800/90 bg-[#0C1018] space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-400 font-mono-tabular">
            <span>部署場地：{mapCfg.name}</span>
            <span>
              {deployKind === 'practice'
                ? '單人練習模式'
                : combatMode === 'tdm'
                  ? '團隊死鬥 · 50 殺'
                  : combatMode === 'domination'
                    ? '據點爭奪 · 150 分'
                    : combatMode === 'snd'
                      ? '爆破攻防 · A/B 點'
                      : '波次生存 · 漸強敵軍'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onStartDeploy(activeMapId, activeMode)}
            className="w-full py-3 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            {deployKind === 'practice'
              ? '正式開始個人練習（彈道靶場） [Enter]'
              : `正式開始作戰（進入${mapCfg.name}） [Enter]`}
          </button>

          <button
            type="button"
            onClick={onOpenGunsmith}
            className="w-full py-2 px-4 rounded-lg bg-slate-800/85 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Crosshair className="w-3.5 h-3.5 text-amber-400" />
            先前往改槍工坊調整配件 / 購買槍枝 [G]
          </button>
        </div>
      </aside>
    </div>
  );
};
