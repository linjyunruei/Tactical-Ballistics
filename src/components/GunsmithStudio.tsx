import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Coins,
  Crosshair,
  Lock,
  Palette,
  RotateCcw,
  ShoppingBag,
  Sliders,
} from 'lucide-react';
import {
  ATTACHMENTS,
  ATTACHMENT_SLOT_META,
  TACTICAL_PRESETS,
  WEAPON_PLATFORMS,
  WEAPON_SKINS,
  computeTrajectoryPreview,
  computeWeaponStats,
} from '../data/weapons';
import {
  AttachmentSlot,
  LoadoutSelection,
  MapId,
  PlayerProgression,
  SavedLoadoutPreset,
  WeaponSkinId,
} from '../types/ballistics';
import { GunsmithViewport } from './GunsmithViewport';

interface GunsmithStudioProps {
  weaponId: string;
  setWeaponId: (id: string) => void;
  sidearmId: string;
  setSidearmId: (id: string) => void;
  skinId: WeaponSkinId;
  setSkinId: (id: WeaponSkinId) => void;
  loadout: LoadoutSelection;
  setLoadout: React.Dispatch<React.SetStateAction<LoadoutSelection>>;
  savedPresets: SavedLoadoutPreset[];
  onSavePreset: (slotIdx: number) => void;
  onLoadPreset: (preset: SavedLoadoutPreset) => void;
  selectedMap: MapId;
  setSelectedMap: (map: MapId) => void;
  progression: PlayerProgression;
  onBuyWeapon: (weaponId: string, price: number) => boolean;
  onBuyAttachment: (attachmentId: string, price: number) => boolean;
  onDeploy: (mapId: MapId) => void;
}

const SLOTS: AttachmentSlot[] = [
  'muzzle',
  'barrel',
  'optics',
  'magazine',
  'underbarrel',
  'stock',
  'ammo',
];

const SLOT_KEY_BY_SLOT: Record<AttachmentSlot, string> = {
  muzzle: 'Z',
  barrel: 'X',
  optics: 'C',
  magazine: 'V',
  underbarrel: 'B',
  stock: 'F',
  ammo: 'T',
};

const OPTION_KEYS = ['A', 'S', 'D', 'W', 'N'];

const CATEGORY_LABELS: Record<string, string> = {
  smg: '衝鋒槍',
  rifle: '突擊步槍',
  shotgun: '霰彈槍',
  dmr: '射手步槍',
  lmg: '輕機槍',
  sniper: '狙擊步槍',
  pistol: '副武器手槍',
  launcher: '爆破火箭/榴彈',
};

export const GunsmithStudio: React.FC<GunsmithStudioProps> = ({
  weaponId,
  setWeaponId,
  sidearmId,
  setSidearmId,
  skinId,
  setSkinId,
  loadout,
  setLoadout,
  savedPresets,
  onSavePreset,
  onLoadPreset,
  selectedMap,
  setSelectedMap,
  progression,
  onBuyWeapon,
  onBuyAttachment,
  onDeploy,
}) => {
  const [panelTab, setPanelTab] = useState<'attachments' | 'armory'>(
    'attachments',
  );
  const [activeSlot, setActiveSlot] = useState<AttachmentSlot>('barrel');
  const [explodeAmount, setExplodeAmount] = useState<number>(0);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const weapon = useMemo(
    () => WEAPON_PLATFORMS.find((w) => w.id === weaponId) ?? WEAPON_PLATFORMS[0],
    [weaponId],
  );

  const isWeaponUnlocked = progression.unlockedWeapons.includes(weapon.id);

  const stats = useMemo(
    () => computeWeaponStats(weapon, loadout),
    [weapon, loadout],
  );

  const baselineStats = useMemo(
    () =>
      computeWeaponStats(weapon, {
        muzzle: 'muzzle_flash_hider',
        barrel: 'barrel_standard',
        optics: 'optics_iron',
        magazine: 'mag_standard_30',
        underbarrel: 'under_none',
        stock: 'stock_standard',
        ammo: 'ammo_fmj',
      }),
    [weapon],
  );

  const trajectory = useMemo(
    () =>
      computeTrajectoryPreview(
        stats.muzzleVelocity,
        stats.bulletMassGrams,
        stats.dragCoefficient,
        200,
        25,
      ),
    [stats],
  );

  const baselineTrajectory = useMemo(
    () =>
      computeTrajectoryPreview(
        baselineStats.muzzleVelocity,
        baselineStats.bulletMassGrams,
        baselineStats.dragCoefficient,
        200,
        25,
      ),
    [baselineStats],
  );

  const slotItems = useMemo(
    () => ATTACHMENTS.filter((a) => a.slot === activeSlot),
    [activeSlot],
  );

  const maxDrop = Math.max(
    45,
    ...trajectory.map((p) => p.dropCm),
    ...baselineTrajectory.map((p) => p.dropCm),
  );

  const buildPolyline = (pts: typeof trajectory) =>
    pts
      .map((p) => {
        const x = (p.distanceM / 200) * 280 + 18;
        const y = 14 + (p.dropCm / maxDrop) * 72;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const unlockedPrimaries = useMemo(
    () =>
      WEAPON_PLATFORMS.filter(
        (w) =>
          w.slotKind === 'primary' &&
          progression.unlockedWeapons.includes(w.id),
      ),
    [progression.unlockedWeapons],
  );

  const unlockedSidearms = useMemo(
    () =>
      WEAPON_PLATFORMS.filter(
        (w) =>
          w.slotKind === 'secondary' &&
          progression.unlockedWeapons.includes(w.id),
      ),
    [progression.unlockedWeapons],
  );

  const handleSelectOrBuyAttachment = (itemId: string, price: number) => {
    const owned =
      price === 0 || progression.unlockedAttachments.includes(itemId);
    if (owned) {
      setLoadout((prev) => ({ ...prev, [activeSlot]: itemId }));
      return;
    }
    const ok = onBuyAttachment(itemId, price);
    if (ok) {
      setLoadout((prev) => ({ ...prev, [activeSlot]: itemId }));
      setStatusNotice(`已解鎖並裝備配件 (-$${price})`);
    } else {
      setStatusNotice(`金幣不足（需要 $${price}）`);
    }
  };

  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 2400);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

  useEffect(() => {
    const slotByKey: Record<string, AttachmentSlot> = {
      KeyZ: 'muzzle',
      KeyX: 'barrel',
      KeyC: 'optics',
      KeyV: 'magazine',
      KeyB: 'underbarrel',
      KeyF: 'stock',
      KeyT: 'ammo',
    };

    const optionByKey: Record<string, number> = {
      KeyA: 0,
      KeyS: 1,
      KeyD: 2,
      KeyW: 3,
      KeyN: 4,
    };

    const onKeyDown = (e: KeyboardEvent) => {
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

      if (e.code === 'KeyQ') {
        e.preventDefault();
        setPanelTab('attachments');
      } else if (e.code === 'KeyE') {
        e.preventDefault();
        setPanelTab('armory');
      } else if (e.code in slotByKey) {
        e.preventDefault();
        setPanelTab('attachments');
        setActiveSlot(slotByKey[e.code]);
      } else if (panelTab === 'attachments' && e.code in optionByKey) {
        const item = slotItems[optionByKey[e.code]];
        if (item) {
          e.preventDefault();
          handleSelectOrBuyAttachment(item.id, item.price);
        }
      } else if (e.code === 'KeyJ' || e.code === 'KeyK') {
        const preset = TACTICAL_PRESETS[e.code === 'KeyJ' ? 0 : 1];
        if (preset) {
          e.preventDefault();
          if (progression.unlockedWeapons.includes(preset.weaponId)) {
            setWeaponId(preset.weaponId);
          }
          setLoadout(preset.loadout);
        }
      } else if (e.code === 'Comma') {
        e.preventDefault();
        const curIdx = WEAPON_SKINS.findIndex((s) => s.id === skinId);
        const nextSkin = WEAPON_SKINS[(curIdx + 1) % WEAPON_SKINS.length];
        setSkinId(nextSkin.id);
      } else if (e.code === 'KeyL') {
        e.preventDefault();
        if (unlockedSidearms.length > 1) {
          const curIdx = unlockedSidearms.findIndex((s) => s.id === sidearmId);
          const next = unlockedSidearms[(curIdx + 1) % unlockedSidearms.length];
          setSidearmId(next.id);
        }
      } else if (
        e.code === 'F1' ||
        e.code === 'F2' ||
        e.code === 'F3'
      ) {
        e.preventDefault();
        const idx = e.code === 'F1' ? 0 : e.code === 'F2' ? 1 : 2;
        if (e.shiftKey) {
          onSavePreset(idx);
          setStatusNotice(`已儲存配置槽位 ${idx + 1}`);
        } else if (savedPresets[idx]) {
          onLoadPreset(savedPresets[idx]);
          setStatusNotice(`已套用 ${savedPresets[idx].name}`);
        }
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        setExplodeAmount(0);
        setResetSignal((s) => s + 1);
      } else if (e.code === 'KeyH') {
        e.preventDefault();
        setDockCollapsed((v) => !v);
      } else if (e.code === 'BracketLeft') {
        e.preventDefault();
        setExplodeAmount((v) => Math.max(0, Number((v - 0.25).toFixed(2))));
      } else if (e.code === 'BracketRight') {
        e.preventDefault();
        setExplodeAmount((v) => Math.min(1, Number((v + 0.25).toFixed(2))));
      } else if (e.code === 'KeyU') {
        if (!isWeaponUnlocked) {
          e.preventDefault();
          onBuyWeapon(weapon.id, weapon.price);
        }
      } else if (e.code === 'Digit8') {
        e.preventDefault();
        setSelectedMap('range');
      } else if (e.code === 'Digit9') {
        e.preventDefault();
        setSelectedMap('port');
      } else if (e.code === 'Digit0') {
        e.preventDefault();
        setSelectedMap('desert');
      } else if (e.code === 'Minus') {
        e.preventDefault();
        setSelectedMap('night_city');
      } else if (e.code === 'Equal') {
        e.preventDefault();
        setSelectedMap('arctic_outpost');
      } else if (e.code.startsWith('Digit')) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        if (idx >= 0 && idx < 7) {
          if (panelTab === 'armory') {
            const wp = WEAPON_PLATFORMS[idx];
            if (wp) {
              e.preventDefault();
              if (e.shiftKey && !progression.unlockedWeapons.includes(wp.id)) {
                onBuyWeapon(wp.id, wp.price);
              } else {
                setWeaponId(wp.id);
              }
            }
          } else if (unlockedPrimaries[idx]) {
            e.preventDefault();
            setWeaponId(unlockedPrimaries[idx].id);
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSlot,
    isWeaponUnlocked,
    onBuyAttachment,
    onBuyWeapon,
    onLoadPreset,
    onSavePreset,
    panelTab,
    progression.unlockedAttachments,
    progression.unlockedWeapons,
    savedPresets,
    setLoadout,
    setSelectedMap,
    setSidearmId,
    setSkinId,
    setWeaponId,
    sidearmId,
    skinId,
    slotItems,
    unlockedPrimaries,
    unlockedSidearms,
    weapon.id,
    weapon.price,
  ]);

  const activeSidearm =
    WEAPON_PLATFORMS.find((w) => w.id === sidearmId) ?? WEAPON_PLATFORMS[10];

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden bg-[#0B0E14]">
      {/* Left / Center: Unobstructed 3D Gunsmith Viewport */}
      <div className="relative flex-1 min-w-0 h-full">
        <GunsmithViewport
          weaponId={weaponId}
          loadout={loadout}
          skinId={skinId}
          explodeAmount={explodeAmount}
          resetSignal={resetSignal}
        />

        {/* Top-Left Weapon Title, Fire Modes & Credits Balance */}
        <div className="pointer-events-none absolute top-5 left-6 z-10 max-w-lg">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>{weapon.caliber}</span>
            <span aria-hidden="true">·</span>
            <span>{weapon.role}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular text-amber-400">
              Lv.{progression.level}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular text-emerald-400">
              ${progression.credits.toLocaleString()}
            </span>
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-50 mt-0.5">
            {weapon.name}
          </h1>
          <div className="flex items-center gap-2 mt-1.5 text-[11px] font-mono-tabular text-slate-400">
            <span>
              射擊模式：{weapon.supportedFireModes.map((m) => m.toUpperCase()).join(' / ')}
            </span>
            <span aria-hidden="true">·</span>
            <span>副武器：{activeSidearm.name}</span>
          </div>
          {statusNotice && (
            <div className="mt-2 inline-block px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-xs font-medium">
              {statusNotice}
            </div>
          )}
        </div>

        {/* Top-Right Custom Presets & Skin Swatch Bar */}
        <div className="absolute top-5 right-5 z-10 flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5 bg-[#131924]/92 border border-slate-800 rounded-lg px-2.5 py-1.5">
            <Palette className="w-3.5 h-3.5 text-amber-400 mr-1" />
            {WEAPON_SKINS.map((sk) => (
              <button
                key={sk.id}
                type="button"
                onClick={() => setSkinId(sk.id)}
                title={`${sk.name} (按 , 切換)`}
                className={`w-5 h-5 rounded border transition-transform cursor-pointer ${
                  skinId === sk.id
                    ? 'border-amber-400 scale-110'
                    : 'border-slate-700 hover:border-slate-400'
                }`}
                style={{ backgroundColor: sk.swatchHex }}
              />
            ))}
            <span className="text-[11px] font-mono-tabular text-slate-400 ml-1">
              [,]
            </span>
          </div>

          <div className="flex items-center gap-1.5 bg-[#131924]/92 border border-slate-800 rounded-lg px-2.5 py-1.5">
            <Bookmark className="w-3.5 h-3.5 text-sky-400" />
            {savedPresets.map((preset, idx) => (
              <div key={preset.id} className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => onLoadPreset(preset)}
                  title={`套用 ${preset.name} [F${idx + 1}] · 按住 Shift+F${idx + 1} 可覆寫儲存`}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 font-medium cursor-pointer whitespace-nowrap"
                >
                  配{idx + 1} <span className="font-mono-tabular opacity-65">[F{idx + 1}]</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSavePreset(idx);
                    setStatusNotice(`已儲存配置 ${idx + 1}`);
                  }}
                  title={`儲存目前配裝至槽位 ${idx + 1} [Shift+F${idx + 1}]`}
                  className="px-1.5 py-1 rounded bg-slate-800/60 hover:bg-amber-500/20 text-[10px] text-amber-300 cursor-pointer"
                >
                  存
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
        <div
          className="absolute bottom-5 left-1/2 -translate-x-1/2 z-10 w-[min(900px,95%)] transition-transform duration-200"
          style={{
            transform: dockCollapsed
              ? 'translateY(calc(100% - 30px))'
              : 'translateY(0)',
          }}
        >
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setDockCollapsed((v) => !v)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-t-md bg-[#131924] border border-b-0 border-slate-700/80 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  展開工作台控制列 [H]
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  收合工作台控制列 [H]
                </>
              )}
            </button>
          </div>

          <div className="bg-[#131924]/95 border border-slate-700/80 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-xl">
            {/* Unlocked Primary Weapon Quick Switcher + Sidearm Toggle */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {unlockedPrimaries.slice(0, 7).map((wp, idx) => (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => setWeaponId(wp.id)}
                  className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    weaponId === wp.id
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700/80 hover:text-white'
                  }`}
                >
                  {wp.id.toUpperCase()}{' '}
                  <span className="font-mono-tabular opacity-65">[{idx + 1}]</span>
                </button>
              ))}
              {unlockedSidearms.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const curIdx = unlockedSidearms.findIndex(
                      (s) => s.id === sidearmId,
                    );
                    const next =
                      unlockedSidearms[(curIdx + 1) % unlockedSidearms.length];
                    setSidearmId(next.id);
                  }}
                  className="px-2 py-1 text-xs font-medium rounded-md bg-sky-500/15 border border-sky-500/40 text-sky-300 hover:bg-sky-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  副武:{activeSidearm.id.toUpperCase()} [L]
                </button>
              )}
              <button
                type="button"
                onClick={() => setPanelTab('armory')}
                className="px-2 py-1 text-xs font-medium rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                軍火庫 ({progression.unlockedWeapons.length}/{WEAPON_PLATFORMS.length}) [E]
              </button>
            </div>

            {/* Exploded View Slider */}
            <div className="flex items-center gap-2">
              <Sliders className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <label
                htmlFor="explode-slider"
                className="text-xs text-slate-300 whitespace-nowrap"
              >
                拆解 ([/])
              </label>
              <input
                id="explode-slider"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={explodeAmount}
                onChange={(e) => setExplodeAmount(Number(e.target.value))}
                className="w-20 accent-amber-500 cursor-pointer"
              />
            </div>

            {/* Tactical Presets & Camera Reset */}
            <div className="flex items-center gap-1.5">
              {TACTICAL_PRESETS.slice(0, 2).map((preset, idx) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    if (progression.unlockedWeapons.includes(preset.weaponId)) {
                      setWeaponId(preset.weaponId);
                    }
                    setLoadout(preset.loadout);
                  }}
                  title={preset.subtitle}
                  className="px-2 py-1 text-xs text-slate-300 bg-slate-800/70 hover:bg-slate-700 hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {preset.label}{' '}
                  <span className="font-mono-tabular opacity-65">
                    [{idx === 0 ? 'J' : 'K'}]
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setExplodeAmount(0);
                  setResetSignal((s) => s + 1);
                }}
                aria-label="重設鏡頭與組裝"
                title="重設鏡頭與組裝 (R)"
                className="px-2 py-1 text-xs text-slate-300 bg-slate-800/70 hover:bg-slate-700 hover:text-white rounded-md transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="font-mono-tabular opacity-75">[R]</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right Side Engineering & Armory Panel */}
      <aside className="w-[440px] shrink-0 h-full border-l border-slate-800/90 bg-[#0F141D] flex flex-col min-h-0">
        <div className="px-5 pt-4 pb-3 border-b border-slate-800/80 space-y-3">
          {/* Top Panel Switcher: Attachments vs Armory Shop */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#0A0E15] rounded-lg border border-slate-800/80">
              <button
                type="button"
                onClick={() => setPanelTab('attachments')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  panelTab === 'attachments'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                模組化改槍 (7槽) [Q]
              </button>
              <button
                type="button"
                onClick={() => setPanelTab('armory')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  panelTab === 'armory'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                軍火商店 (12槍) [E]
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-xs font-mono-tabular text-emerald-400">
              <Coins className="w-3.5 h-3.5" />
              <span>${progression.credits.toLocaleString()}</span>
            </div>
          </div>

          {panelTab === 'attachments' && (
            <div className="grid grid-cols-4 gap-1 p-1 bg-[#0A0E15] rounded-lg border border-slate-800/80">
              {SLOTS.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setActiveSlot(slot)}
                  className={`py-1.5 px-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                    activeSlot === slot
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                  }`}
                >
                  {ATTACHMENT_SLOT_META[slot].label} [{SLOT_KEY_BY_SLOT[slot]}]
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto tactical-scroll px-5 py-4 space-y-5">
          {panelTab === 'armory' ? (
            <div className="space-y-3">
              <div className="text-xs text-slate-400">
                擊殺敵人、精準爆頭、引爆油桶、完成戰術任務皆可獲得戰術金幣，購買 10 款主戰槍械與 2 款戰術手槍。
              </div>

              {WEAPON_PLATFORMS.map((wp, idx) => {
                const owned = progression.unlockedWeapons.includes(wp.id);
                const isEquipped =
                  wp.slotKind === 'secondary'
                    ? wp.id === sidearmId
                    : wp.id === weaponId;
                const canAfford = progression.credits >= wp.price;
                return (
                  <div
                    key={wp.id}
                    className={`p-3.5 rounded-lg border transition-colors ${
                      isEquipped
                        ? 'bg-[#171F2E] border-amber-500/80'
                        : 'bg-[#121824] border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs text-slate-400">
                          {CATEGORY_LABELS[wp.category]} · {wp.caliber}
                        </div>
                        <div className="text-sm font-semibold text-slate-100 mt-0.5">
                          {wp.name}
                        </div>
                      </div>
                      <div className="font-mono-tabular text-xs font-semibold shrink-0">
                        {owned ? (
                          <span className="text-emerald-400">已擁有</span>
                        ) : (
                          <span className="text-amber-400">
                            ${wp.price.toLocaleString()}
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-slate-400 mt-1.5">{wp.role}</p>

                    <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-slate-800/80 text-xs font-mono-tabular text-slate-300">
                      <span>
                        初速 {wp.baseMuzzleVelocity}m/s · 傷害 {wp.baseDamage}
                        {wp.pelletsPerShot > 1 ? `×${wp.pelletsPerShot}` : ''}
                      </span>
                      <span>
                        彈匣 {wp.baseMagCapacity} / 備彈{' '}
                        {wp.baseMagCapacity * wp.reserveMags}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      {owned ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (wp.slotKind === 'secondary') {
                              setSidearmId(wp.id);
                            } else {
                              setWeaponId(wp.id);
                              setPanelTab('attachments');
                            }
                          }}
                          className={`flex-1 py-1.5 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            isEquipped
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                          }`}
                        >
                          {isEquipped
                            ? wp.slotKind === 'secondary'
                              ? '副武器裝備中'
                              : '主武器裝備中 (按 [Q] 改裝)'
                            : wp.slotKind === 'secondary'
                              ? '設為出戰副武器'
                              : `裝備主武器 ${idx < 7 ? `[${idx + 1}]` : ''}`}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setWeaponId(wp.id)}
                            className="py-1.5 px-3 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs cursor-pointer whitespace-nowrap"
                          >
                            預覽 3D {idx < 7 ? `[${idx + 1}]` : ''}
                          </button>
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => {
                              const ok = onBuyWeapon(wp.id, wp.price);
                              if (ok && wp.slotKind === 'secondary') {
                                setSidearmId(wp.id);
                              }
                            }}
                            className={`flex-1 py-1.5 px-3 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                              canAfford
                                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                                : 'bg-slate-800/70 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            <Lock className="w-3.5 h-3.5" />
                            {canAfford
                              ? `購買解鎖 ($${wp.price.toLocaleString()}) ${wp.id === weaponId ? '[U]' : ''}`
                              : `金幣不足 (差 $${(wp.price - progression.credits).toLocaleString()})`}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                {slotItems.map((item, idx) => {
                  const selected = loadout[activeSlot] === item.id;
                  const owned =
                    item.price === 0 ||
                    progression.unlockedAttachments.includes(item.id);
                  const optKey = OPTION_KEYS[idx] ?? String(idx + 1);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        handleSelectOrBuyAttachment(item.id, item.price)
                      }
                      className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#171F2E] border-amber-500/80'
                          : 'bg-[#121824] border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-100">
                          {item.name}{' '}
                          <span className="text-[11px] font-mono-tabular text-slate-400">
                            [{optKey}]
                          </span>
                        </span>
                        {owned ? (
                          <span className="text-xs text-slate-400 whitespace-nowrap">
                            {item.tacticalNote}
                          </span>
                        ) : (
                          <span
                            className={`text-xs font-mono-tabular font-semibold whitespace-nowrap ${
                              progression.credits >= item.price
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }`}
                          >
                            解鎖 ${item.price}
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 space-y-0.5 text-xs">
                        {item.pros.map((pro) => (
                          <div key={pro} className="text-emerald-400">
                            + {pro}
                          </div>
                        ))}
                        {item.cons.map((con) => (
                          <div key={con} className="text-rose-400">
                            − {con}
                          </div>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>

              <hr className="border-slate-800/80" />

              {/* Computed Physical Telemetry Table */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-sm font-semibold text-slate-100">
                    實時物理彈道數值
                  </h3>
                  <span className="text-xs text-slate-400 font-mono-tabular">
                    {stats.kineticEnergyJ} J 動能 · {stats.ammoType.toUpperCase()}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs bg-[#121824] border border-slate-800/80 rounded-lg p-3.5">
                  <StatCell
                    label="子彈初速"
                    value={`${stats.muzzleVelocity} m/s`}
                    delta={stats.muzzleVelocity - baselineStats.muzzleVelocity}
                    higherBetter
                  />
                  <StatCell
                    label="100m 下墜"
                    value={`${stats.dropAt100mCm} cm`}
                    delta={Number(
                      (stats.dropAt100mCm - baselineStats.dropAt100mCm).toFixed(
                        1,
                      ),
                    )}
                    higherBetter={false}
                  />
                  <StatCell
                    label="垂直後座力"
                    value={`${stats.verticalRecoil}°`}
                    delta={Number(
                      (
                        stats.verticalRecoil - baselineStats.verticalRecoil
                      ).toFixed(2),
                    )}
                    higherBetter={false}
                  />
                  <StatCell
                    label="開鏡速度"
                    value={`${stats.adsTimeMs} ms`}
                    delta={stats.adsTimeMs - baselineStats.adsTimeMs}
                    higherBetter={false}
                  />
                  <StatCell
                    label="換彈時間"
                    value={`${stats.reloadTimeSec} s`}
                    delta={Number(
                      (
                        stats.reloadTimeSec - baselineStats.reloadTimeSec
                      ).toFixed(2),
                    )}
                    higherBetter={false}
                  />
                  <StatCell
                    label="移動速度"
                    value={`${stats.moveSpeed} m/s`}
                    delta={Number(
                      (stats.moveSpeed - baselineStats.moveSpeed).toFixed(2),
                    )}
                    higherBetter
                  />
                  <StatCell
                    label="彈匣 / 備彈"
                    value={`${stats.magCapacity} / ${stats.maxReserveAmmo}`}
                    delta={stats.magCapacity - baselineStats.magCapacity}
                    higherBetter
                  />
                  <StatCell
                    label="基礎傷害"
                    value={`${stats.baseDamage}${stats.pelletsPerShot > 1 ? `×${stats.pelletsPerShot}` : ''}`}
                    delta={stats.baseDamage - baselineStats.baseDamage}
                    higherBetter
                  />
                </div>
              </div>

              {/* Parabolic Bullet Drop Curve (SVG) */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-slate-100">
                    拋物線下墜模擬 (0 – 200m)
                  </h3>
                  <div className="flex items-center gap-3 text-[11px] text-slate-400">
                    <span className="text-slate-400">― 原廠基準</span>
                    <span className="text-cyan-400">― 目前配置</span>
                  </div>
                </div>

                <div className="bg-[#0B0E14] border border-slate-800/80 rounded-lg p-2.5">
                  <svg
                    viewBox="0 0 320 108"
                    className="w-full h-24 overflow-visible"
                    aria-label="子彈下墜拋物線圖表"
                  >
                    <line
                      x1="18"
                      y1="14"
                      x2="298"
                      y2="14"
                      stroke="#334155"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    {[50, 100, 150, 200].map((d) => {
                      const x = (d / 200) * 280 + 18;
                      return (
                        <g key={d}>
                          <line
                            x1={x}
                            y1="14"
                            x2={x}
                            y2="92"
                            stroke="#1E293B"
                            strokeWidth="1"
                          />
                          <text
                            x={x}
                            y="104"
                            fill="#64748B"
                            fontSize="9"
                            textAnchor="middle"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {d}m
                          </text>
                        </g>
                      );
                    })}
                    <polyline
                      fill="none"
                      stroke="#475569"
                      strokeWidth="1.5"
                      strokeDasharray="4 3"
                      points={buildPolyline(baselineTrajectory)}
                    />
                    <polyline
                      fill="none"
                      stroke="#06B6D4"
                      strokeWidth="2.2"
                      points={buildPolyline(trajectory)}
                    />
                    <text
                      x="298"
                      y={Math.min(
                        88,
                        14 + (stats.dropAt200mCm / maxDrop) * 72 - 5,
                      )}
                      fill="#22D3EE"
                      fontSize="9.5"
                      textAnchor="end"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      -{stats.dropAt200mCm}cm
                    </text>
                  </svg>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Bottom 5-Map Selector & Deploy Action */}
        <div className="p-4 border-t border-slate-800/80 bg-[#0C1018] space-y-3">
          <div className="grid grid-cols-5 gap-1">
            {(
              [
                { id: 'range', label: '靶場', key: '8' },
                { id: 'port', label: '港口', key: '9' },
                { id: 'desert', label: '荒漠', key: '0' },
                { id: 'night_city', label: '夜巷', key: '-' },
                { id: 'arctic_outpost', label: '極地', key: '=' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMap(m.id)}
                className={`py-1.5 px-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap truncate cursor-pointer ${
                  selectedMap === m.id
                    ? 'bg-slate-800 border-amber-500/70 text-amber-300'
                    : 'bg-[#121824] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {m.label} [{m.key}]
              </button>
            ))}
          </div>

          {isWeaponUnlocked ? (
            <button
              type="button"
              onClick={() => onDeploy(selectedMap)}
              className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Crosshair className="w-4 h-4" />
              帶著此配置進入實戰測試 [Enter]
            </button>
          ) : (
            <button
              type="button"
              disabled={progression.credits < weapon.price}
              onClick={() => onBuyWeapon(weapon.id, weapon.price)}
              className={`w-full py-2.5 px-4 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${
                progression.credits >= weapon.price
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Lock className="w-4 h-4" />
              {progression.credits >= weapon.price
                ? `購買並解鎖 ${weapon.name} ($${weapon.price.toLocaleString()}) [U]`
                : `金幣不足，無法購買 (需 $${weapon.price.toLocaleString()}) [U]`}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
};

interface StatCellProps {
  label: string;
  value: string;
  delta: number;
  higherBetter: boolean;
}

const StatCell: React.FC<StatCellProps> = ({
  label,
  value,
  delta,
  higherBetter,
}) => {
  const isNeutral = Math.abs(delta) < 0.01;
  const isGood = higherBetter ? delta > 0 : delta < 0;
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-slate-400 truncate">{label}</span>
      <div className="flex items-baseline gap-1.5 font-mono-tabular shrink-0">
        <span className="text-slate-100 font-medium">{value}</span>
        {!isNeutral && (
          <span
            className={`text-[11px] ${
              isGood ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {delta > 0 ? `+${delta}` : delta}
          </span>
        )}
      </div>
    </div>
  );
};
