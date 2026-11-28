import {
  Award,
  Building2,
  Camera,
  ChevronLeft,
  Play,
  Settings as SettingsIcon,
  Shield,
  Sliders,
  Sun,
  Moon,
  Target,
  Trophy,
  UserCheck,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useRef } from 'react';
import {
  HAIR_COLORS,
  REFEREE_KIT_COLORS,
  SKIN_TONES,
  STADIUMS,
  TEAMS,
  TRAINING_DRILLS,
} from '../data/gameData';
import {
  AppScreen,
  CareerState,
  DifficultyLevel,
  GameSettings,
  LightingMode,
  MatchConfig,
  RefereeCustomization,
  StadiumId,
  TrainingDrillId,
} from '../types/game';
import { PWAInstallButton } from './PWAInstallButton';

interface MainMenuProps {
  screen: Exclude<AppScreen, 'playing'>;
  onNavigate: (screen: AppScreen) => void;
  matchConfig: MatchConfig;
  onUpdateMatchConfig: (cfg: MatchConfig) => void;
  onStartMatch: (cfg: MatchConfig) => void;
  career: CareerState;
  onStartCareerMatch: () => void;
  refCustom: RefereeCustomization;
  onUpdateRefCustom: (rc: RefereeCustomization) => void;
  settings: GameSettings;
  onUpdateSettings: (s: GameSettings) => void;
  onPreviewDrag: (dx: number, dy: number) => void;
  onPlayClick: () => void;
}

export function MainMenu({
  screen,
  onNavigate,
  matchConfig,
  onUpdateMatchConfig,
  onStartMatch,
  career,
  onStartCareerMatch,
  refCustom,
  onUpdateRefCustom,
  settings,
  onUpdateSettings,
  onPreviewDrag,
  onPlayClick,
}: MainMenuProps) {
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });

  const handleNav = (next: AppScreen) => {
    onPlayClick();
    onNavigate(next);
  };

  const selectedStadium =
    STADIUMS.find((s) => s.id === matchConfig.stadiumId) ?? STADIUMS[0];

  const renderPreviewDragZone = () => (
    <div
      className="flex-1 h-full cursor-grab active:cursor-grabbing"
      onPointerDown={(e) => {
        dragRef.current = { active: true, x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = (e.clientX - dragRef.current.x) * 0.008;
        const dy = (e.clientY - dragRef.current.y) * 0.008;
        dragRef.current.x = e.clientX;
        dragRef.current.y = e.clientY;
        onPreviewDrag(dx, dy);
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerLeave={() => {
        dragRef.current.active = false;
      }}
    />
  );

  // Main Hub Menu
  if (screen === 'menu') {
    const menuItems: {
      id: Exclude<AppScreen, 'playing' | 'menu'>;
      label: string;
      sub: string;
      icon: typeof Zap;
      accent: string;
    }[] = [
      {
        id: 'quick-match',
        label: 'Quick Match',
        sub: '11v11 Live Officiating',
        icon: Zap,
        accent: 'text-emerald-400',
      },
      {
        id: 'career',
        label: 'Career Mode',
        sub: `${career.badgeTier} • ${career.matchesOfficiated} Matches`,
        icon: Trophy,
        accent: 'text-amber-400',
      },
      {
        id: 'training',
        label: 'Training Mode',
        sub: 'Positioning, Fouls & Offside',
        icon: Target,
        accent: 'text-sky-400',
      },
      {
        id: 'stadium-select',
        label: 'Stadium Selection',
        sub: selectedStadium.name,
        icon: Building2,
        accent: 'text-indigo-400',
      },
      {
        id: 'referee-custom',
        label: 'Referee Customization',
        sub: `${refCustom.name} • ${REFEREE_KIT_COLORS[refCustom.kitColor].label}`,
        icon: UserCheck,
        accent: 'text-yellow-400',
      },
      {
        id: 'settings',
        label: 'Settings',
        sub: `${settings.graphicsQuality.toUpperCase()} GFX • ${settings.defaultCamera}`,
        icon: SettingsIcon,
        accent: 'text-slate-300',
      },
    ];

    return (
      <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 pointer-events-none">
        {/* Top Brand + Quick Audio Mute */}
        <div className="flex items-start justify-between gap-4">
          <div className="pointer-events-auto bg-slate-950/90 border border-white/12 rounded-xl px-4 py-3 shadow-2xl max-w-sm">
            <div className="flex items-center gap-3">
              {/* Bespoke inline SVG crest lockup */}
              <svg
                width="38"
                height="38"
                viewBox="0 0 40 40"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="shrink-0"
              >
                <path
                  d="M20 3L34 8.5V19.5C34 28.2 28 34.6 20 37.5C12 34.6 6 28.2 6 19.5V8.5L20 3Z"
                  fill="#0F172A"
                  stroke="#FACC15"
                  strokeWidth="2.2"
                />
                <circle cx="20" cy="19" r="7.5" stroke="#38BDF8" strokeWidth="1.8" />
                <path
                  d="M15.5 19H24.5M20 14.5V23.5"
                  stroke="#F8FAFC"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                    PROREF <span className="text-amber-400">3D</span>
                  </h1>
                  <span className="text-[10px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    SIMULATOR
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Official Match Center Referee Career &amp; Simulation
                </p>
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => {
                onPlayClick();
                onUpdateSettings({ ...settings, muted: !settings.muted });
              }}
              className="bg-slate-950/90 hover:bg-slate-900 border border-white/12 rounded-lg p-2.5 text-slate-200 transition-colors cursor-pointer"
              title={settings.muted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {settings.muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
            </button>
          </div>
        </div>

        {/* Main Left Navigation Rail + Right Quick Kickoff Card */}
        <div className="flex items-end justify-between gap-4 my-auto py-2">
          <div className="pointer-events-auto w-full max-w-[330px] bg-slate-950/90 border border-white/12 rounded-xl p-2.5 shadow-2xl space-y-1.5 max-h-[68vh] overflow-y-auto menu-scroll">
            {menuItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-white/5 hover:border-amber-400/40 text-left transition-colors cursor-pointer group"
                >
                  <div className="w-8 h-8 rounded-lg bg-slate-950 border border-white/10 flex items-center justify-center shrink-0">
                    <Icon className={`w-4 h-4 ${item.accent}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-white group-hover:text-amber-300 transition-colors leading-tight">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">{item.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right bottom Quick Kickoff CTA */}
          <div className="hidden sm:flex pointer-events-auto flex-col items-end gap-2">
            <div className="bg-slate-950/90 border border-white/12 rounded-xl px-4 py-3 text-right max-w-xs">
              <div className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                Ready On Pitch
              </div>
              <div className="text-sm font-bold text-white mt-0.5">
                {matchConfig.homeTeam.shortName} vs {matchConfig.awayTeam.shortName}
              </div>
              <div className="text-xs text-slate-400">
                {selectedStadium.name} • {matchConfig.lighting === 'night' ? 'Night Floodlights' : 'Daylight'}
              </div>
              <button
                type="button"
                onClick={() => {
                  onPlayClick();
                  onStartMatch(matchConfig);
                }}
                className="mt-2.5 w-full flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase tracking-wider px-4 py-2.5 rounded-lg transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Kick Off Now
              </button>
            </div>
          </div>
        </div>

        {/* Single flat control hint line */}
        <div className="flex items-center justify-between text-[11px] text-slate-300 bg-slate-950/85 border border-white/10 rounded-lg px-3.5 py-1.5 self-start pointer-events-auto">
          <span>
            Controls: Auto-Ref Positioning · Drag Look · Whistle (Space) · Yellow/Red Card (1/2) · VAR Review (R) · Ref Panel (Tab) · FPP/TPP (V)
          </span>
        </div>
      </div>
    );
  }

  // Sub-screens header helper
  const SubHeader = ({ title, subtitle }: { title: string; subtitle: string }) => (
    <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-white/10">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => handleNav('menu')}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          Back
        </button>
        <div>
          <h2 className="text-base sm:text-lg font-black text-white leading-tight">{title}</h2>
          <p className="text-[11px] text-slate-400">{subtitle}</p>
        </div>
      </div>
    </div>
  );

  // Stadium Selection & Referee Customization use a left dock + live 3D drag zone on the right
  if (screen === 'stadium-select') {
    return (
      <div className="fixed inset-0 z-20 flex p-3 sm:p-5">
        <div className="w-full max-w-md bg-slate-950/92 border border-white/12 rounded-xl p-4 flex flex-col max-h-full shadow-2xl">
          <SubHeader
            title="Stadium Selection"
            subtitle="Inspect architecture & lighting live in 3D"
          />
          <div className="flex-1 overflow-y-auto menu-scroll space-y-2.5 pr-1">
            {STADIUMS.map((st) => {
              const active = st.id === matchConfig.stadiumId;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    onPlayClick();
                    onUpdateMatchConfig({ ...matchConfig, stadiumId: st.id });
                  }}
                  className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-950/60 border-emerald-400/60'
                      : 'bg-slate-900/80 border-white/8 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-white">{st.name}</span>
                    <span className="text-[11px] font-mono text-amber-300 tabular-nums">
                      {st.capacity.toLocaleString()} seats
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {st.city} • {st.pitchDimensions}
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1.5 leading-relaxed">
                    {st.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="pt-3 mt-3 border-t border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(['daylight', 'night'] as LightingMode[]).map((lm) => (
                <button
                  key={lm}
                  type="button"
                  onClick={() => {
                    onPlayClick();
                    onUpdateMatchConfig({ ...matchConfig, lighting: lm });
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                    matchConfig.lighting === lm
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-900 text-slate-300 border-white/10'
                  }`}
                >
                  {lm === 'daylight' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  {lm === 'daylight' ? 'Daylight' : 'Night'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => handleNav('quick-match')}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase cursor-pointer"
            >
              Use Stadium
            </button>
          </div>
        </div>
        {renderPreviewDragZone()}
      </div>
    );
  }

  if (screen === 'referee-custom') {
    return (
      <div className="fixed inset-0 z-20 flex p-3 sm:p-5">
        <div className="w-full max-w-md bg-slate-950/92 border border-white/12 rounded-xl p-4 flex flex-col max-h-full shadow-2xl">
          <SubHeader
            title="Referee Customization"
            subtitle="Drag right side to rotate 3D referee"
          />
          <div className="flex-1 overflow-y-auto menu-scroll space-y-3.5 pr-1 text-xs">
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                Referee Name
              </label>
              <input
                type="text"
                maxLength={18}
                value={refCustom.name}
                onChange={(e) => onUpdateRefCustom({ ...refCustom, name: e.target.value })}
                className="w-full bg-slate-900 border border-white/12 rounded-lg px-3 py-2 text-sm font-semibold text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">
                Official Match Kit
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(REFEREE_KIT_COLORS) as RefereeCustomization['kitColor'][]).map(
                  (key) => {
                    const kit = REFEREE_KIT_COLORS[key];
                    const active = refCustom.kitColor === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          onUpdateRefCustom({ ...refCustom, kitColor: key });
                        }}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer ${
                          active
                            ? 'bg-slate-800 border-amber-400 text-white'
                            : 'bg-slate-900 border-white/10 text-slate-300'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded border border-white/30 shrink-0"
                          style={{ backgroundColor: kit.hex }}
                        />
                        <span className="font-semibold">{kit.label}</span>
                      </button>
                    );
                  },
                )}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">
                Skin Tone
              </label>
              <div className="flex items-center gap-2">
                {SKIN_TONES.map((st) => (
                  <button
                    key={st.hex}
                    type="button"
                    onClick={() => {
                      onPlayClick();
                      onUpdateRefCustom({ ...refCustom, skinTone: st.hex });
                    }}
                    className={`w-8 h-8 rounded-full border-2 cursor-pointer ${
                      refCustom.skinTone === st.hex ? 'border-amber-400 scale-110' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: st.hex }}
                    title={st.label}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">
                  Hair Style
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['short', 'buzz', 'slick', 'bald'] as RefereeCustomization['hairStyle'][]).map(
                    (hs) => (
                      <button
                        key={hs}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          onUpdateRefCustom({ ...refCustom, hairStyle: hs });
                        }}
                        className={`py-1.5 rounded border capitalize font-semibold cursor-pointer ${
                          refCustom.hairStyle === hs
                            ? 'bg-amber-400 text-slate-950 border-amber-300'
                            : 'bg-slate-900 text-slate-300 border-white/10'
                        }`}
                      >
                        {hs}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">
                  Athletic Build
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {(['lean', 'athletic', 'strong'] as RefereeCustomization['build'][]).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => {
                        onPlayClick();
                        onUpdateRefCustom({ ...refCustom, build: b });
                      }}
                      className={`py-1 rounded border capitalize font-semibold cursor-pointer ${
                        refCustom.build === b
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                          : 'bg-slate-900 text-slate-300 border-white/10'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1.5">
                Hair Color
              </label>
              <div className="flex items-center gap-2">
                {HAIR_COLORS.map((hc) => (
                  <button
                    key={hc.hex}
                    type="button"
                    onClick={() => {
                      onPlayClick();
                      onUpdateRefCustom({ ...refCustom, hairColor: hc.hex });
                    }}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                      refCustom.hairColor === hc.hex ? 'border-amber-400 scale-110' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: hc.hex }}
                    title={hc.label}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
        {renderPreviewDragZone()}
      </div>
    );
  }

  // Centered Card Modals for Quick Match, Career Mode, Training Mode, Settings
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-3 sm:p-6 bg-slate-950/55">
      <div className="w-full max-w-3xl bg-slate-950/95 border border-white/12 rounded-2xl p-4 sm:p-5 max-h-[92vh] flex flex-col shadow-2xl">
        {screen === 'quick-match' && (
          <>
            <SubHeader
              title="Quick Match Setup"
              subtitle="Select clubs, stadium, match lighting, and duration"
            />
            <div className="flex-1 overflow-y-auto menu-scroll space-y-4 pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Home Team */}
                <div className="bg-slate-900/90 border border-white/10 rounded-xl p-3">
                  <div className="text-[11px] font-bold uppercase text-emerald-400 mb-2">
                    Home Team
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TEAMS.map((t) => {
                      const selected = t.id === matchConfig.homeTeam.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            onPlayClick();
                            onUpdateMatchConfig({ ...matchConfig, homeTeam: t });
                          }}
                          className={`flex items-center gap-2 p-2 rounded-lg border text-left text-xs cursor-pointer ${
                            selected
                              ? 'bg-slate-800 border-emerald-400 text-white'
                              : 'bg-slate-950/70 border-white/8 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/25"
                            style={{ backgroundColor: t.primaryColor }}
                          />
                          <span className="truncate font-semibold">{t.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Away Team */}
                <div className="bg-slate-900/90 border border-white/10 rounded-xl p-3">
                  <div className="text-[11px] font-bold uppercase text-sky-400 mb-2">
                    Away Team
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TEAMS.map((t) => {
                      const selected = t.id === matchConfig.awayTeam.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            onPlayClick();
                            onUpdateMatchConfig({ ...matchConfig, awayTeam: t });
                          }}
                          className={`flex items-center gap-2 p-2 rounded-lg border text-left text-xs cursor-pointer ${
                            selected
                              ? 'bg-slate-800 border-sky-400 text-white'
                              : 'bg-slate-950/70 border-white/8 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/25"
                            style={{ backgroundColor: t.primaryColor }}
                          />
                          <span className="truncate font-semibold">{t.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Match Parameters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="bg-slate-900/90 border border-white/10 rounded-xl p-2.5">
                  <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                    Stadium
                  </div>
                  <select
                    value={matchConfig.stadiumId}
                    onChange={(e) =>
                      onUpdateMatchConfig({
                        ...matchConfig,
                        stadiumId: e.target.value as StadiumId,
                      })
                    }
                    className="w-full bg-slate-950 border border-white/15 rounded-lg px-2 py-1.5 text-white font-semibold"
                  >
                    {STADIUMS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="bg-slate-900/90 border border-white/10 rounded-xl p-2.5">
                  <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                    Lighting
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {(['daylight', 'night'] as LightingMode[]).map((lm) => (
                      <button
                        key={lm}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          onUpdateMatchConfig({ ...matchConfig, lighting: lm });
                        }}
                        className={`py-1.5 rounded font-bold capitalize cursor-pointer ${
                          matchConfig.lighting === lm
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-950 text-slate-300'
                        }`}
                      >
                        {lm === 'daylight' ? 'Day' : 'Night'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-900/90 border border-white/10 rounded-xl p-2.5">
                  <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                    Half Length
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {([3, 5, 10] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          onUpdateMatchConfig({ ...matchConfig, halfDurationMinutes: m });
                        }}
                        className={`py-1.5 rounded font-bold tabular-nums cursor-pointer ${
                          matchConfig.halfDurationMinutes === m
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-950 text-slate-300'
                        }`}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-900/90 border border-white/10 rounded-xl p-2.5">
                  <div className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">
                    AI Tempo
                  </div>
                  <select
                    value={matchConfig.difficulty}
                    onChange={(e) =>
                      onUpdateMatchConfig({
                        ...matchConfig,
                        difficulty: e.target.value as DifficultyLevel,
                      })
                    }
                    className="w-full bg-slate-950 border border-white/15 rounded-lg px-2 py-1.5 text-white font-semibold capitalize"
                  >
                    <option value="amateur">Amateur</option>
                    <option value="professional">Professional</option>
                    <option value="world-class">World Class</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="pt-3 mt-3 border-t border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onPlayClick();
                  onStartMatch({ ...matchConfig, mode: 'quick' });
                }}
                className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm uppercase tracking-wider px-6 py-2.5 rounded-xl cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Match
              </button>
            </div>
          </>
        )}

        {screen === 'career' && (
          <>
            <SubHeader
              title="Referee Career Mode"
              subtitle="Climb from National League to FIFA Elite International Finals"
            />
            <div className="flex-1 overflow-y-auto menu-scroll space-y-3.5 pr-1">
              {/* Career Stats Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="bg-slate-900 border border-white/10 rounded-xl p-3">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Official Badge</div>
                  <div className="text-sm font-black text-amber-400 flex items-center gap-1.5 mt-1">
                    <Award className="w-4 h-4" />
                    {career.badgeTier}
                  </div>
                </div>
                <div className="bg-slate-900 border border-white/10 rounded-xl p-3">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Referee XP</div>
                  <div className="text-lg font-black text-white tabular-nums mt-0.5">{career.xp}</div>
                </div>
                <div className="bg-slate-900 border border-white/10 rounded-xl p-3">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Matches</div>
                  <div className="text-lg font-black text-white tabular-nums mt-0.5">
                    {career.matchesOfficiated}
                  </div>
                </div>
                <div className="bg-slate-900 border border-white/10 rounded-xl p-3">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Avg Rating</div>
                  <div className="text-lg font-black text-emerald-400 tabular-nums mt-0.5">
                    {career.avgRating.toFixed(1)} / 10
                  </div>
                </div>
              </div>

              {/* Next Assigned Fixture */}
              <div className="bg-emerald-950/40 border border-emerald-400/35 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    Next Appointment • {career.nextFixture.competition}
                  </div>
                  <div className="text-base font-black text-white mt-0.5">
                    {TEAMS.find((t) => t.id === career.nextFixture.homeTeamId)?.name ?? 'Home'} vs{' '}
                    {TEAMS.find((t) => t.id === career.nextFixture.awayTeamId)?.name ?? 'Away'}
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">
                    {STADIUMS.find((s) => s.id === career.nextFixture.stadiumId)?.name} •{' '}
                    {career.nextFixture.lighting === 'night' ? 'Night Match' : 'Daylight Match'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onPlayClick();
                    onStartCareerMatch();
                  }}
                  className="flex items-center justify-center gap-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider px-5 py-2.5 rounded-xl shrink-0 cursor-pointer"
                >
                  <Shield className="w-4 h-4" />
                  Officiate Match
                </button>
              </div>

              {/* Recent Assessments */}
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400 mb-2">
                  Recent Match Assessments
                </div>
                <div className="space-y-1.5">
                  {career.history.slice(0, 5).map((rec) => (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between bg-slate-900/80 border border-white/8 rounded-lg px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="text-slate-400 mr-2">{rec.date}</span>
                        <span className="font-bold text-white">
                          {rec.homeName} {rec.homeScore}–{rec.awayScore} {rec.awayName}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="text-sky-300">{rec.accuracy}% Calls</span>
                        <span className="font-black text-emerald-400">{rec.rating.toFixed(1)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {screen === 'training' && (
          <>
            <SubHeader
              title="Referee Training Center"
              subtitle="Sharpen diagonal positioning, Law 12 foul judgment, and Law 11 offside calls"
            />
            <div className="flex-1 overflow-y-auto menu-scroll grid grid-cols-1 sm:grid-cols-3 gap-3 pr-1">
              {TRAINING_DRILLS.map((drill) => (
                <div
                  key={drill.id}
                  className="bg-slate-900 border border-white/10 rounded-xl p-3.5 flex flex-col justify-between"
                >
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
                      {drill.subtitle}
                    </div>
                    <h3 className="text-sm font-black text-white mt-1">{drill.title}</h3>
                    <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                      {drill.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onPlayClick();
                      onStartMatch({
                        ...matchConfig,
                        mode: 'training',
                        trainingDrill: drill.id as TrainingDrillId,
                      });
                    }}
                    className="mt-4 w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
                  >
                    Launch Drill
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {screen === 'settings' && (
          <>
            <SubHeader
              title="Settings & Android Optimization"
              subtitle="Tune graphics, camera perspective, touch sensitivity, and stadium audio"
            />
            <div className="flex-1 overflow-y-auto menu-scroll grid grid-cols-1 sm:grid-cols-2 gap-3 pr-1 text-xs">
              <div className="bg-slate-900 border border-white/10 rounded-xl p-3.5 space-y-3">
                <div className="flex items-center gap-2 font-bold text-white">
                  <Sliders className="w-4 h-4 text-emerald-400" />
                  Graphics &amp; Performance
                </div>

                <div>
                  <div className="text-[11px] text-slate-400 mb-1.5">Graphics Quality</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['low', 'medium', 'high'] as const).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          onUpdateSettings({ ...settings, graphicsQuality: q });
                        }}
                        className={`py-1.5 rounded-lg font-bold capitalize border cursor-pointer ${
                          settings.graphicsQuality === q
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-slate-950 text-slate-300 border-white/10'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-400 mb-1.5 flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5" />
                    Default Camera View
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['TPP', 'FPP'] as const).map((cam) => (
                      <button
                        key={cam}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          onUpdateSettings({ ...settings, defaultCamera: cam });
                        }}
                        className={`py-1.5 rounded-lg font-bold border cursor-pointer ${
                          settings.defaultCamera === cam
                            ? 'bg-amber-400 text-slate-950 border-amber-300'
                            : 'bg-slate-950 text-slate-300 border-white/10'
                        }`}
                      >
                        {cam === 'TPP' ? 'Third-Person (TPP)' : 'First-Person (FPP)'}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between pt-1 cursor-pointer">
                  <span className="text-slate-200 font-semibold">Show Tactical Pitch Minimap</span>
                  <input
                    type="checkbox"
                    checked={settings.showMinimap}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, showMinimap: e.target.checked })
                    }
                    className="w-4 h-4 accent-emerald-500"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-slate-200 font-semibold">Show Diagonal Positioning Ring</span>
                  <input
                    type="checkbox"
                    checked={settings.showPositioningGuide}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, showPositioningGuide: e.target.checked })
                    }
                    className="w-4 h-4 accent-emerald-500"
                  />
                </label>
              </div>

              <div className="bg-slate-900 border border-white/10 rounded-xl p-3.5 space-y-3">
                <div className="flex items-center gap-2 font-bold text-white">
                  <Volume2 className="w-4 h-4 text-sky-400" />
                  Controls &amp; Audio
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                    <span>Camera Look Sensitivity</span>
                    <span className="tabular-nums text-white font-bold">
                      {settings.touchSensitivity.toFixed(1)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.1}
                    value={settings.touchSensitivity}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        touchSensitivity: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-sky-400"
                  />
                </div>

                <div>
                  <div className="text-[11px] text-slate-400 mb-1.5">Mobile Joystick Size</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['compact', 'standard', 'large'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          onPlayClick();
                          onUpdateSettings({ ...settings, joystickSize: sz });
                        }}
                        className={`py-1.5 rounded-lg font-bold capitalize border cursor-pointer ${
                          settings.joystickSize === sz
                            ? 'bg-sky-400 text-slate-950 border-sky-300'
                            : 'bg-slate-950 text-slate-300 border-white/10'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                    <span>Master Volume</span>
                    <span className="tabular-nums text-white font-bold">
                      {Math.round(settings.masterVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.masterVolume}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        masterVolume: parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-emerald-400"
                  />
                </div>

                <label className="flex items-center justify-between pt-1 cursor-pointer">
                  <span className="text-slate-200 font-semibold">Mute All Match Audio</span>
                  <input
                    type="checkbox"
                    checked={settings.muted}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, muted: e.target.checked })
                    }
                    className="w-4 h-4 accent-rose-500"
                  />
                </label>

                <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-slate-200 font-semibold">Install Mobile PWA</div>
                    <div className="text-[11px] text-slate-400">
                      Offline landscape app on Android &amp; iOS
                    </div>
                  </div>
                  <PWAInstallButton compact showGuideWhenUnavailable />
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
