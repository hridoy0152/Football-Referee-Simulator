import { useCallback, useEffect, useRef, useState } from 'react';
import { SoundEngine } from './audio/SoundEngine';
import { GameCanvas } from './components/GameCanvas';
import { MainMenu } from './components/MainMenu';
import { MatchHUD } from './components/MatchHUD';
import { OfflineIndicator } from './components/PWAInstallButton';
import {
  DEFAULT_MATCH_CONFIG,
  loadCareerState,
  loadRefereeCustomization,
  loadSettings,
  saveCareerState,
  saveRefereeCustomization,
  saveSettings,
  STADIUMS,
  TEAMS,
} from './data/gameData';
import { RefereeSceneManager } from './engine/RefereeSceneManager';
import {
  AppScreen,
  CareerState,
  GameSettings,
  MatchConfig,
  MatchHudSnapshot,
  RefereeCustomization,
} from './types/game';

const INITIAL_HUD: MatchHudSnapshot = {
  homeScore: 0,
  awayScore: 0,
  matchClockSeconds: 0,
  half: 1,
  addedTimeMinutes: 1,
  phase: 'pre-kickoff',
  stamina: 100,
  isSprinting: false,
  refSpeedLabel: 'IDLE',
  distanceCoveredMeters: 0,
  positioningScore: 92,
  decisionAccuracy: 100,
  cameraMode: 'TPP',
  homeYellowCards: 0,
  awayYellowCards: 0,
  homeRedCards: 0,
  awayRedCards: 0,
  foulsCalled: 0,
  correctCalls: 0,
  totalCalls: 0,
  activeIncident: null,
  varNotification: null,
  assistantSignals: [],
  lastCallBanner: null,
  nearestPlayer: null,
  varReviewOpen: false,
  replayState: {
    active: false,
    isVarReview: false,
    playing: true,
    speed: 0.5,
    currentFrame: 0,
    totalFrames: 0,
    incidentFrame: 0,
    passFrame: null,
    frozenAtPass: false,
    offsideLineX: 0,
    attackerLineX: 0,
    offsideGapMeters: null,
    isOffsidePass: null,
    attackerLabel: '',
    defenderLabel: '',
    cameraId: 'main-broadcast',
    multiScreen: false,
    zoom: 1.0,
    showOffsideLine: false,
    incidentTitle: '',
    incidentType: null,
  },
  varPromptReady: false,
  trainingScore: 100,
  trainingPrompt: '',
  minimap: [],
  refYaw: Math.PI,
};

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('menu');
  const [matchConfig, setMatchConfig] = useState<MatchConfig>(DEFAULT_MATCH_CONFIG);
  const [refCustom, setRefCustom] = useState<RefereeCustomization>(loadRefereeCustomization);
  const [settings, setSettings] = useState<GameSettings>(loadSettings);
  const [career, setCareer] = useState<CareerState>(loadCareerState);
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<MatchHudSnapshot>(INITIAL_HUD);
  const [portraitDismissed, setPortraitDismissed] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);

  const soundRef = useRef<SoundEngine | null>(null);
  if (!soundRef.current) {
    soundRef.current = new SoundEngine();
  }
  const managerRef = useRef<RefereeSceneManager | null>(null);

  useEffect(() => {
    soundRef.current?.setVolume(settings.masterVolume, settings.muted);
  }, [settings.masterVolume, settings.muted]);

  useEffect(() => {
    const check = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 640;
      setIsPortraitMobile(portrait);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => {
    if (screen !== 'menu') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter') {
        soundRef.current?.unlock();
        handleStartMatch(matchConfig);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, matchConfig]);

  const handleManagerReady = useCallback((mgr: RefereeSceneManager) => {
    managerRef.current = mgr;
  }, []);

  const handleNavigate = (next: AppScreen) => {
    setScreen(next);
    const mgr = managerRef.current;
    if (!mgr) return;
    if (next === 'stadium-select') {
      mgr.setViewMode('stadium-preview');
      mgr.previewStadium(matchConfig.stadiumId, matchConfig.lighting);
    } else if (next === 'referee-custom') {
      mgr.setViewMode('referee-custom');
    } else if (next !== 'playing') {
      mgr.setViewMode('menu');
    }
  };

  const handleUpdateMatchConfig = (cfg: MatchConfig) => {
    setMatchConfig(cfg);
    if (screen === 'stadium-select') {
      managerRef.current?.previewStadium(cfg.stadiumId, cfg.lighting);
    }
  };

  const handleUpdateRefCustom = (rc: RefereeCustomization) => {
    setRefCustom(rc);
    saveRefereeCustomization(rc);
    managerRef.current?.updateRefereeCustomization(rc);
  };

  const handleUpdateSettings = (s: GameSettings) => {
    setSettings(s);
    saveSettings(s);
    managerRef.current?.applyQualitySettings(s);
  };

  const handleStartMatch = (cfg: MatchConfig) => {
    soundRef.current?.unlock();
    setMatchConfig(cfg);
    setPaused(false);
    setScreen('playing');
    managerRef.current?.startMatch(cfg);
  };

  const handleStartCareerMatch = () => {
    const home = TEAMS.find((t) => t.id === career.nextFixture.homeTeamId) ?? TEAMS[0];
    const away = TEAMS.find((t) => t.id === career.nextFixture.awayTeamId) ?? TEAMS[1];
    handleStartMatch({
      mode: 'career',
      homeTeam: home,
      awayTeam: away,
      stadiumId: career.nextFixture.stadiumId,
      lighting: career.nextFixture.lighting,
      halfDurationMinutes: 3,
      difficulty: 'professional',
    });
  };

  const handleFinishCareerMatch = useCallback(
    (finalHud: MatchHudSnapshot) => {
      const rating = Number(
        Math.min(
          10,
          Math.max(5.0, finalHud.decisionAccuracy * 0.065 + finalHud.positioningScore * 0.035),
        ).toFixed(1),
      );
      const xpEarned = Math.round(rating * 18 + finalHud.correctCalls * 12);
      const nextXp = career.xp + xpEarned;
      const nextMatches = career.matchesOfficiated + 1;
      const nextAccSum = career.totalAccuracySum + finalHud.decisionAccuracy;
      const nextAvg = Number(
        ((career.avgRating * career.matchesOfficiated + rating) / nextMatches).toFixed(1),
      );
      const badgeTier =
        nextXp >= 1200
          ? 'FIFA Elite'
          : nextXp >= 500
          ? 'Continental Class'
          : 'National League';

      const homeIdx = (nextMatches * 2) % TEAMS.length;
      const awayIdx = (homeIdx + 1 + (nextMatches % 3)) % TEAMS.length;
      const stad = STADIUMS[nextMatches % STADIUMS.length];

      const updated: CareerState = {
        badgeTier,
        xp: nextXp,
        matchesOfficiated: nextMatches,
        avgRating: nextAvg,
        totalAccuracySum: nextAccSum,
        nextFixture: {
          competition: `Continental League — Matchday ${nextMatches + 1}`,
          homeTeamId: TEAMS[homeIdx].id,
          awayTeamId: TEAMS[awayIdx].id,
          stadiumId: stad.id,
          lighting: nextMatches % 2 === 0 ? 'daylight' : 'night',
        },
        history: [
          {
            id: `hist-${Date.now()}`,
            date: `Matchday ${nextMatches}`,
            homeName: matchConfig.homeTeam.name,
            awayName: matchConfig.awayTeam.name,
            homeScore: finalHud.homeScore,
            awayScore: finalHud.awayScore,
            rating,
            accuracy: finalHud.decisionAccuracy,
            xpEarned,
          },
          ...career.history,
        ].slice(0, 12),
      };
      setCareer(updated);
      saveCareerState(updated);
    },
    [career, matchConfig.homeTeam.name, matchConfig.awayTeam.name],
  );

  const handleTogglePause = () => {
    const next = !paused;
    setPaused(next);
    managerRef.current?.setPaused(next);
  };

  const handleExitToMenu = () => {
    setPaused(false);
    setScreen('menu');
    managerRef.current?.returnToMenu();
  };

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-slate-950"
      onPointerDown={() => soundRef.current?.unlock()}
    >
      <GameCanvas
        initialMatchConfig={matchConfig}
        initialRefCustom={refCustom}
        initialSettings={settings}
        soundEngine={soundRef.current}
        onManagerReady={handleManagerReady}
        onHudUpdate={setHud}
      />

      {screen !== 'playing' ? (
        <MainMenu
          screen={screen}
          onNavigate={handleNavigate}
          matchConfig={matchConfig}
          onUpdateMatchConfig={handleUpdateMatchConfig}
          onStartMatch={handleStartMatch}
          career={career}
          onStartCareerMatch={handleStartCareerMatch}
          refCustom={refCustom}
          onUpdateRefCustom={handleUpdateRefCustom}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onPreviewDrag={(dx, dy) => managerRef.current?.addLookDelta(dx, dy)}
          onPlayClick={() => soundRef.current?.playUiClick()}
        />
      ) : (
        <MatchHUD
          hud={hud}
          matchConfig={matchConfig}
          settings={settings}
          paused={paused}
          onTogglePause={handleTogglePause}
          onRestartMatch={() => handleStartMatch(matchConfig)}
          onExitToMenu={handleExitToMenu}
          onFinishCareerMatch={handleFinishCareerMatch}
          onLookDelta={(dx, dy) => managerRef.current?.addLookDelta(dx, dy)}
          onBlowWhistle={() => managerRef.current?.blowWhistle()}
          onShowCard={(t) => managerRef.current?.showCard(t)}
          onPlayOn={() => managerRef.current?.callPlayOn()}
          onCallOffside={() => managerRef.current?.callOffside()}
          onCallPenalty={() => managerRef.current?.callPenalty()}
          onCallRestartSetPiece={(k) => managerRef.current?.callRestartSetPiece(k)}
          onAdjustAddedTime={(d) => managerRef.current?.adjustAddedTime(d)}
          onToggleCamera={() => managerRef.current?.toggleCameraMode()}
          onOpenReplayOrVar={(v) => managerRef.current?.openReplayOrVar(v)}
          onCloseReplayOrVar={() => managerRef.current?.closeReplayOrVar()}
          onSelectReplayCamera={(c) => managerRef.current?.setReplayCamera(c)}
          onToggleReplayMultiScreen={() => managerRef.current?.toggleReplayMultiScreen()}
          onToggleReplayPlay={() => managerRef.current?.toggleReplayPlaying()}
          onSetReplaySpeed={(s) => managerRef.current?.setReplaySpeed(s)}
          onStepReplayFrame={(d) => managerRef.current?.stepReplayFrame(d)}
          onSeekReplayFrame={(f) => managerRef.current?.seekReplayFrame(f)}
          onAdjustReplayZoom={(d) => managerRef.current?.adjustReplayZoom(d)}
          onToggleReplayOffsideLine={() => managerRef.current?.toggleReplayOffsideLine()}
          onJumpToPassFrame={() => managerRef.current?.jumpToVarPassFrame()}
          onVarDecision={(c) => managerRef.current?.resolveVarDecision(c)}
          onToggleMute={() => {
            const next = { ...settings, muted: !settings.muted };
            handleUpdateSettings(next);
          }}
        />
      )}

      {isPortraitMobile && !portraitDismissed && (
        <div className="fixed bottom-3 left-3 right-3 z-50 bg-slate-950/95 border border-amber-400/50 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs shadow-xl">
          <span className="text-slate-200 font-semibold">
            Rotate device to landscape for the best Android stadium &amp; touch control layout.
          </span>
          <button
            type="button"
            onClick={() => setPortraitDismissed(true)}
            className="px-2.5 py-1 rounded bg-amber-400 text-slate-950 font-black uppercase text-[10px] shrink-0"
          >
            OK
          </button>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
