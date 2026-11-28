import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Film,
  Flag,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  BroadcastCameraId,
  GameSettings,
  MatchConfig,
  MatchHudSnapshot,
} from '../types/game';
import { VAROverlay } from './VAROverlay';

interface MatchHUDProps {
  hud: MatchHudSnapshot;
  matchConfig: MatchConfig;
  settings: GameSettings;
  paused: boolean;
  onTogglePause: () => void;
  onRestartMatch: () => void;
  onExitToMenu: () => void;
  onFinishCareerMatch: (hud: MatchHudSnapshot) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onBlowWhistle: () => void;
  onShowCard: (type: 'yellow' | 'red') => void;
  onPlayOn: () => void;
  onCallOffside: () => void;
  onCallPenalty: () => void;
  onCallRestartSetPiece: (kind: 'freekick' | 'throw-in' | 'corner' | 'goalkick') => void;
  onAdjustAddedTime: (delta: number) => void;
  onToggleCamera: () => void;
  onOpenReplayOrVar: (isVarReview: boolean) => void;
  onCloseReplayOrVar: () => void;
  onSelectReplayCamera: (cam: BroadcastCameraId) => void;
  onToggleReplayMultiScreen: () => void;
  onToggleReplayPlay: () => void;
  onSetReplaySpeed: (speed: 1 | 0.5 | 0.2) => void;
  onStepReplayFrame: (delta: number) => void;
  onSeekReplayFrame: (frame: number) => void;
  onAdjustReplayZoom: (delta: number) => void;
  onToggleReplayOffsideLine: () => void;
  onJumpToPassFrame: () => void;
  onVarDecision: (
    choice:
      | 'confirm-original'
      | 'confirm-foul'
      | 'confirm-penalty'
      | 'confirm-red'
      | 'confirm-offside'
      | 'confirm-goal'
      | 'disallow-goal'
      | 'overturn-clean',
  ) => void;
  onToggleMute: () => void;
}

function formatClock(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MatchHUD({
  hud,
  matchConfig,
  settings,
  paused,
  onTogglePause,
  onRestartMatch,
  onExitToMenu,
  onFinishCareerMatch,
  onLookDelta,
  onBlowWhistle,
  onShowCard,
  onPlayOn,
  onCallOffside,
  onCallPenalty,
  onCallRestartSetPiece,
  onAdjustAddedTime,
  onToggleCamera,
  onOpenReplayOrVar,
  onCloseReplayOrVar,
  onSelectReplayCamera,
  onToggleReplayMultiScreen,
  onToggleReplayPlay,
  onSetReplaySpeed,
  onStepReplayFrame,
  onSeekReplayFrame,
  onAdjustReplayZoom,
  onToggleReplayOffsideLine,
  onJumpToPassFrame,
  onVarDecision,
  onToggleMute,
}: MatchHUDProps) {
  const careerRecordedRef = useRef(false);
  const [accessPanelOpen, setAccessPanelOpen] = useState(false);

  // Full-field touch/mouse camera look pad (no movement joystick — referee moves automatically!)
  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    if (hud.phase === 'fulltime' && matchConfig.mode === 'career' && !careerRecordedRef.current) {
      careerRecordedRef.current = true;
      onFinishCareerMatch(hud);
    }
  }, [hud, matchConfig.mode, onFinishCareerMatch]);

  // Keyboard shortcuts for referee decisions (no WASD movement)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape') {
        if (hud.replayState.active) {
          onCloseReplayOrVar();
        } else {
          onTogglePause();
        }
        return;
      }
      if (
        paused ||
        hud.phase === 'fulltime' ||
        hud.replayState.active ||
        hud.phase === 'var-approach' ||
        hud.phase === 'var-returning'
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        onBlowWhistle();
      } else if (e.code === 'Digit1') {
        onShowCard('yellow');
      } else if (e.code === 'Digit2') {
        onShowCard('red');
      } else if (e.code === 'KeyE') {
        onPlayOn();
      } else if (e.code === 'KeyQ') {
        onCallOffside();
      } else if (e.code === 'KeyF') {
        onCallPenalty();
      } else if (e.code === 'KeyV') {
        onToggleCamera();
      } else if (e.code === 'KeyR') {
        onOpenReplayOrVar(true);
      } else if (e.code === 'Tab') {
        e.preventDefault();
        setAccessPanelOpen((prev) => !prev);
      }
    };

    const onBlur = () => {
      lookPointerId.current = null;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, hud.phase, hud.replayState.active]);

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPointerId.current = e.pointerId;
    lookLast.current = { x: e.clientX, y: e.clientY };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    const sens = 0.0045 * settings.touchSensitivity;
    const dx = (e.clientX - lookLast.current.x) * sens;
    const dy = (e.clientY - lookLast.current.y) * sens * 0.75;
    lookLast.current = { x: e.clientX, y: e.clientY };
    onLookDelta(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    lookPointerId.current = null;
  };

  // When Replay or VAR Review is active, render the Broadcast VAR Room UI
  if (hud.replayState.active) {
    return (
      <VAROverlay
        replay={hud.replayState}
        activeIncident={hud.activeIncident}
        onClose={onCloseReplayOrVar}
        onSelectCamera={onSelectReplayCamera}
        onToggleMultiScreen={onToggleReplayMultiScreen}
        onTogglePlay={onToggleReplayPlay}
        onSetSpeed={onSetReplaySpeed}
        onStepFrame={onStepReplayFrame}
        onSeekFrame={onSeekReplayFrame}
        onAdjustZoom={onAdjustReplayZoom}
        onToggleOffsideLine={onToggleReplayOffsideLine}
        onJumpToPassFrame={onJumpToPassFrame}
        onVarDecision={onVarDecision}
      />
    );
  }

  const varTransitionActive =
    hud.phase === 'var-approach' || hud.phase === 'var-returning';

  const waitingForWhistle =
    hud.phase === 'pre-kickoff' ||
    hud.phase === 'stopped' ||
    hud.phase === 'whistle-stopping' ||
    hud.phase === 'halftime' ||
    hud.phase === 'penalty-setup';

  const bannerToneClass =
    hud.lastCallBanner?.tone === 'yellow'
      ? 'bg-amber-400 text-slate-950 border-amber-300'
      : hud.lastCallBanner?.tone === 'red'
      ? 'bg-rose-600 text-white border-rose-400'
      : hud.lastCallBanner?.tone === 'goal'
      ? 'bg-emerald-500 text-slate-950 border-emerald-300'
      : hud.lastCallBanner?.tone === 'good'
      ? 'bg-sky-500 text-slate-950 border-sky-300'
      : 'bg-slate-950/92 text-white border-white/15';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none overflow-hidden">
      {/* Full-field Camera Look Drag Zone (underneath HUD buttons) */}
      {!paused && hud.phase !== 'fulltime' && (
        <div
          className="fixed inset-0 pointer-events-auto"
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookUp}
          onPointerCancel={handleLookUp}
        />
      )}

      {/* Subtle FPP Center Reticle */}
      {hud.cameraMode === 'FPP' && !paused && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-white/60 border border-slate-950/50" />
      )}

      {/* TOP BAR: Scoreboard + Alerts / AR Signals / VAR Notification + Minimap */}
      <div className="fixed top-2.5 left-3 right-3 flex items-start justify-between gap-2">
        {/* Top-Left Broadcast Scorebug & AI Referee Telemetry */}
        <div className="flex flex-col gap-1.5 pointer-events-auto">
          <div className="flex items-center bg-slate-950/92 border border-white/15 rounded-lg overflow-hidden shadow-lg text-xs">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-900">
              <span
                className="w-2.5 h-2.5 rounded-xs border border-white/30"
                style={{ backgroundColor: matchConfig.homeTeam.primaryColor }}
              />
              <span className="font-black text-white tracking-wide">
                {matchConfig.homeTeam.shortName}
              </span>
              <span className="font-black text-sm text-amber-300 tabular-nums ml-1">
                {hud.homeScore}
              </span>
            </div>

            <div className="px-2 py-1.5 font-black text-slate-400 bg-slate-950">-</div>

            <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-900">
              <span className="font-black text-sm text-amber-300 tabular-nums mr-1">
                {hud.awayScore}
              </span>
              <span className="font-black text-white tracking-wide">
                {matchConfig.awayTeam.shortName}
              </span>
              <span
                className="w-2.5 h-2.5 rounded-xs border border-white/30"
                style={{ backgroundColor: matchConfig.awayTeam.primaryColor }}
              />
            </div>

            <div className="px-2.5 py-1.5 bg-emerald-600 text-slate-950 font-black tabular-nums">
              {matchConfig.mode === 'training'
                ? 'DRILL'
                : `${hud.half === 1 ? '1H' : '2H'} ${formatClock(hud.matchClockSeconds)}`}
            </div>

            {hud.addedTimeMinutes > 0 && matchConfig.mode !== 'training' && (
              <div className="px-1.5 py-1.5 bg-slate-900 text-emerald-400 font-black text-[10px] tabular-nums">
                +{hud.addedTimeMinutes}
              </div>
            )}
          </div>

          {/* Automatic Referee Status & Match Accuracy */}
          <div className="flex items-center gap-2 bg-slate-950/88 border border-white/10 rounded-lg px-2.5 py-1 text-[10px]">
            <span className="font-black text-emerald-400">AUTO-REF: {hud.refSpeedLabel}</span>
            <span className="text-slate-600">|</span>
            <span className="font-bold text-sky-300 tabular-nums">
              POS {hud.positioningScore}%
            </span>
            <span className="text-slate-600">|</span>
            <span className="font-bold text-amber-300 tabular-nums">
              ACC {hud.decisionAccuracy}%
            </span>
          </div>

          {/* Assistant Referee Signals Reported to Main Referee */}
          {hud.assistantSignals.map((sig) => (
            <div
              key={sig.id}
              className="flex items-center gap-2 bg-amber-950/92 border border-amber-400/60 rounded-lg px-2.5 py-1.5 text-[11px] shadow-lg"
            >
              <Flag className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <div>
                <span className="font-black text-amber-300 mr-1.5">{sig.assistantName}:</span>
                <span className="font-bold text-white">{sig.label}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Top-Center Call Banner, VAR Notification & Active Incident */}
        <div className="flex flex-col items-center gap-1.5 max-w-md mx-auto">
          {hud.lastCallBanner && (
            <div
              className={`px-3.5 py-1 rounded-lg border text-xs font-black tracking-wide shadow-lg text-center ${bannerToneClass}`}
            >
              {hud.lastCallBanner.text}
            </div>
          )}

          {matchConfig.mode === 'training' && hud.trainingPrompt && (
            <div className="bg-slate-950/90 border border-sky-400/40 rounded-lg px-3 py-1 text-[11px] font-semibold text-sky-200 text-center">
              {hud.trainingPrompt}
            </div>
          )}

          {/* VAR Notification Card */}
          {hud.varNotification && (
            <button
              type="button"
              onClick={() => onOpenReplayOrVar(true)}
              className="pointer-events-auto flex items-center gap-2.5 bg-sky-950/95 hover:bg-sky-900 border-2 border-sky-400 rounded-xl px-3.5 py-1.5 shadow-xl cursor-pointer text-left"
            >
              <Monitor className="w-4 h-4 text-sky-300 shrink-0" />
              <div>
                <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">
                  {hud.varNotification.title} — TAP TO REVIEW
                </div>
                <div className="text-[11px] font-semibold text-white">
                  {hud.varNotification.subtitle}
                </div>
              </div>
            </button>
          )}

          {hud.activeIncident && !hud.activeIncident.resolved && (
            <div className="bg-slate-950/92 border border-amber-400/60 rounded-lg px-3 py-1.5 text-center shadow-xl">
              <div className="text-[11px] font-black text-amber-300 uppercase tracking-wider">
                {hud.activeIncident.title}
              </div>
              <div className="text-[11px] text-slate-200">{hud.activeIncident.subtitle}</div>
            </div>
          )}
        </div>

        {/* Top-Right Minimap & Utility Controls */}
        <div className="flex items-start gap-2 pointer-events-auto">
          {settings.showMinimap && (
            <div className="hidden sm:block relative w-[126px] h-[82px] bg-emerald-950/90 border border-white/20 rounded-md overflow-hidden shadow-lg">
              <div className="absolute inset-1 border border-white/35" />
              <div className="absolute top-1 bottom-1 left-1/2 w-px bg-white/35" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full border border-white/35" />
              {hud.minimap.map((e, idx) => {
                const leftPct = 50 + e.x * 46;
                const topPct = 50 + e.z * 44;
                if (e.kind === 'ball') {
                  return (
                    <div
                      key={`b-${idx}`}
                      className="absolute w-2 h-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white border border-slate-950 z-10"
                      style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                    />
                  );
                }
                if (e.kind === 'referee') {
                  return (
                    <div
                      key={`r-${idx}`}
                      className="absolute w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400 border border-slate-950 z-10"
                      style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                    />
                  );
                }
                if (e.kind === 'assistant') {
                  return (
                    <div
                      key={`a-${idx}`}
                      className="absolute w-2 h-2 -translate-x-1/2 -translate-y-1/2 rounded-xs bg-yellow-300 border border-slate-950 z-10"
                      style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                    />
                  );
                }
                return (
                  <div
                    key={`p-${idx}`}
                    className="absolute w-1.5 h-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      backgroundColor:
                        e.kind === 'home'
                          ? matchConfig.homeTeam.primaryColor
                          : matchConfig.awayTeam.primaryColor,
                    }}
                  />
                );
              })}
            </div>
          )}

          <div className="flex flex-col gap-1.5 items-end">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleCamera}
                className="flex items-center gap-1 bg-slate-950/90 hover:bg-slate-900 border border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] font-black text-white cursor-pointer"
                title="Switch FPP / TPP Camera (V)"
              >
                <Camera className="w-3.5 h-3.5 text-sky-400" />
                {hud.cameraMode}
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                className="bg-slate-950/90 hover:bg-slate-900 border border-white/15 rounded-lg p-1.5 text-white cursor-pointer"
                title="Mute / Unmute"
              >
                {settings.muted ? (
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                )}
              </button>

              <button
                type="button"
                onClick={onTogglePause}
                className="bg-slate-950/90 hover:bg-slate-900 border border-white/15 rounded-lg p-1.5 text-white cursor-pointer"
                title="Pause Match (Esc)"
              >
                <Pause className="w-3.5 h-3.5" />
              </button>
            </div>

            {hud.nearestPlayer && (
              <div className="bg-slate-950/88 border border-white/10 rounded-md px-2 py-1 text-[10px]">
                <span className="text-slate-400">Near: </span>
                <span className="font-bold text-white">
                  #{hud.nearestPlayer.number} {hud.nearestPlayer.name}
                </span>
                {hud.nearestPlayer.yellowCards > 0 && (
                  <span className="ml-1 inline-block w-2 h-2.5 bg-amber-400 rounded-xs align-middle" />
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* VAR APPROACH / RETURN STATUS PILL */}
      {varTransitionActive && !paused && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
          <div className="flex items-center gap-2 bg-slate-950/92 border border-sky-400/60 rounded-xl px-4 py-2 shadow-2xl text-xs font-black text-sky-300 uppercase tracking-wider whitespace-nowrap">
            <Monitor className="w-4 h-4 text-sky-400 shrink-0" />
            {hud.phase === 'var-approach'
              ? 'Referee Heading to VAR Pitchside Monitor...'
              : 'VAR Decision Signaled — Returning to Pitch...'}
          </div>
        </div>
      )}

      {/* FULL REFEREE ACCESS PANEL (Compact Arrow-Toggle Drawer on Right Edge) */}
      {!paused && hud.phase !== 'fulltime' && !varTransitionActive && (
        <div className="fixed right-0 top-1/2 -translate-y-1/2 z-30 flex items-center pointer-events-auto">
          {/* Compact Arrow Toggle Button */}
          <button
            type="button"
            onClick={() => setAccessPanelOpen((prev) => !prev)}
            className="flex flex-col items-center justify-center gap-1 bg-slate-950/94 hover:bg-slate-900 border border-r-0 border-white/20 rounded-l-xl px-1.5 py-3 text-amber-300 shadow-xl cursor-pointer"
            title="Toggle Referee Access Panel (Tab)"
          >
            {accessPanelOpen ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
            <span className="text-[9px] font-black tracking-widest [writing-mode:vertical-rl] rotate-180 uppercase text-slate-200">
              REF PANEL
            </span>
          </button>

          {/* Expandable Full Referee Access Panel */}
          {accessPanelOpen && (
            <div className="w-64 max-h-[78vh] overflow-y-auto menu-scroll bg-slate-950/95 border border-r-0 border-white/18 rounded-l-xl p-3 shadow-2xl space-y-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-black uppercase tracking-wider text-amber-300 text-[11px]">
                  Referee Access Panel
                </span>
                <button
                  type="button"
                  onClick={onTogglePause}
                  className="px-2 py-1 rounded bg-rose-600/80 hover:bg-rose-500 text-white font-bold text-[10px] cursor-pointer"
                >
                  Pause Sim
                </button>
              </div>

              {/* Match Control */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">Match Control</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={onBlowWhistle}
                    className="py-1.5 px-2 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[10px] uppercase cursor-pointer"
                  >
                    {waitingForWhistle ? 'Restart Whistle' : 'Stop Whistle'}
                  </button>
                  <button
                    type="button"
                    onClick={onPlayOn}
                    className="py-1.5 px-2 rounded bg-slate-900 hover:bg-slate-800 border border-emerald-400/40 text-emerald-300 font-bold text-[10px] uppercase cursor-pointer"
                  >
                    Play On
                  </button>
                </div>
              </div>

              {/* Decisions & Restarts */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  Referee Decisions
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onCallRestartSetPiece('freekick')}
                    className="py-1.5 px-2 rounded bg-slate-900 hover:bg-slate-800 border border-white/12 text-white font-semibold text-[10px] cursor-pointer"
                  >
                    Free Kick
                  </button>
                  <button
                    type="button"
                    onClick={onCallOffside}
                    className="py-1.5 px-2 rounded bg-slate-900 hover:bg-slate-800 border border-sky-400/40 text-sky-300 font-semibold text-[10px] cursor-pointer"
                  >
                    Offside
                  </button>
                  <button
                    type="button"
                    onClick={() => onCallRestartSetPiece('throw-in')}
                    className="py-1.5 px-2 rounded bg-slate-900 hover:bg-slate-800 border border-white/12 text-white font-semibold text-[10px] cursor-pointer"
                  >
                    Throw-In
                  </button>
                  <button
                    type="button"
                    onClick={() => onCallRestartSetPiece('corner')}
                    className="py-1.5 px-2 rounded bg-slate-900 hover:bg-slate-800 border border-white/12 text-white font-semibold text-[10px] cursor-pointer"
                  >
                    Corner Kick
                  </button>
                  <button
                    type="button"
                    onClick={() => onCallRestartSetPiece('goalkick')}
                    className="py-1.5 px-2 rounded bg-slate-900 hover:bg-slate-800 border border-white/12 text-white font-semibold text-[10px] cursor-pointer"
                  >
                    Goal Kick
                  </button>
                  <button
                    type="button"
                    onClick={onCallPenalty}
                    className="py-1.5 px-2 rounded bg-amber-400/20 hover:bg-amber-400/35 border border-amber-400/60 text-amber-300 font-bold text-[10px] cursor-pointer"
                  >
                    Penalty Kick
                  </button>
                </div>
              </div>

              {/* Discipline */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onShowCard('yellow')}
                  className="py-1.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[10px] uppercase cursor-pointer"
                >
                  Yellow Card
                </button>
                <button
                  type="button"
                  onClick={() => onShowCard('red')}
                  className="py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-black text-[10px] uppercase cursor-pointer"
                >
                  Red Card
                </button>
              </div>

              {/* VAR & Replay */}
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">VAR &amp; Replay</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAccessPanelOpen(false);
                      onOpenReplayOrVar(true);
                    }}
                    className="py-1.5 px-2 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-[10px] uppercase cursor-pointer"
                  >
                    VAR Check
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccessPanelOpen(false);
                      onOpenReplayOrVar(false);
                    }}
                    className="py-1.5 px-2 rounded bg-slate-800 hover:bg-slate-700 border border-white/15 text-white font-black text-[10px] uppercase cursor-pointer"
                  >
                    Watch Replay
                  </button>
                </div>
              </div>

              {/* Clock & Added Time */}
              <div className="bg-slate-900 border border-white/10 rounded-lg p-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-300">
                  <Clock className="w-3.5 h-3.5 text-emerald-400" />
                  Added Time: +{hud.addedTimeMinutes}m
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onAdjustAddedTime(-1)}
                    className="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdjustAddedTime(1)}
                    className="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* CLEAN BOTTOM BAR: VAR CHECK + REPLAY (Left) & WHISTLE + CARDS (Right) — NO JOYSTICK */}
      {!paused && hud.phase !== 'fulltime' && !varTransitionActive && (
        <>
          {/* Bottom-Left: Dedicated VAR CHECK & REPLAY Buttons */}
          <div className="fixed bottom-4 left-4 pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenReplayOrVar(true)}
              className={`flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border-2 text-xs font-black uppercase tracking-wider shadow-xl active:scale-95 cursor-pointer ${
                hud.varPromptReady
                  ? 'bg-sky-500 hover:bg-sky-400 border-white text-slate-950'
                  : 'bg-slate-950/92 hover:bg-slate-900 border-sky-400/60 text-sky-300'
              }`}
              title="Request VAR On-Field Review (R)"
            >
              <Monitor className="w-4 h-4" />
              VAR CHECK
            </button>

            <button
              type="button"
              onClick={() => onOpenReplayOrVar(false)}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-950/92 hover:bg-slate-900 border border-white/25 text-xs font-black uppercase tracking-wider text-white shadow-xl active:scale-95 cursor-pointer"
              title="Watch Recorded Incident Replay"
            >
              <Film className="w-4 h-4 text-amber-400" />
              REPLAY
            </button>
          </div>

          {/* Bottom-Right: Dedicated Manual Whistle, Cards & Quick Decisions */}
          <div className="fixed bottom-4 right-4 pointer-events-auto flex flex-col items-end gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onPlayOn}
                className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-slate-950/90 hover:bg-slate-800 active:scale-95 border border-emerald-400/40 text-[11px] font-bold text-emerald-300 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                Play On
              </button>

              <button
                type="button"
                onClick={onCallOffside}
                className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-slate-950/90 hover:bg-slate-800 active:scale-95 border border-sky-400/40 text-[11px] font-bold text-sky-300 cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                Offside
              </button>

              {hud.activeIncident?.inPenaltyBox && (
                <button
                  type="button"
                  onClick={onCallPenalty}
                  className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 active:scale-95 text-[11px] font-black text-slate-950 cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Penalty!
                </button>
              )}
            </div>

            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => onShowCard('yellow')}
                className="w-12 h-12 rounded-full bg-slate-950/90 hover:bg-slate-900 border-2 border-amber-400/75 flex flex-col items-center justify-center shadow-lg active:scale-95 cursor-pointer"
                title="Yellow Card (1)"
              >
                <div className="w-4 h-5 rounded-xs bg-amber-400 border border-slate-950" />
              </button>

              <button
                type="button"
                onClick={() => onShowCard('red')}
                className="w-12 h-12 rounded-full bg-slate-950/90 hover:bg-slate-900 border-2 border-rose-500/75 flex flex-col items-center justify-center shadow-lg active:scale-95 cursor-pointer"
                title="Red Card (2)"
              >
                <div className="w-4 h-5 rounded-xs bg-rose-500 border border-slate-950" />
              </button>

              {/* Dedicated Manual Referee Whistle Button */}
              <button
                type="button"
                onClick={onBlowWhistle}
                className={`w-16 h-16 rounded-full border-2 border-white flex flex-col items-center justify-center shadow-xl active:scale-95 cursor-pointer ${
                  waitingForWhistle
                    ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                }`}
                title="Blow Referee Whistle (Space)"
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M4 11C4 8.23858 6.23858 6 9 6H18.5C19.3284 6 20 6.67157 20 7.5V9.5C20 10.3284 19.3284 11 18.5 11H14.5C14.1 14.3 11.4 17 8.5 17C5.8 17 4 14.4 4 11Z"
                    fill="#09090B"
                  />
                  <circle cx="8.5" cy="11.5" r="2" fill="#E2E8F0" />
                </svg>
                <span className="text-[9px] font-black uppercase tracking-wider mt-0.5">
                  {waitingForWhistle ? 'Resume' : 'Whistle'}
                </span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* PAUSE MODAL */}
      {paused && hud.phase !== 'fulltime' && (
        <div className="fixed inset-0 z-40 pointer-events-auto flex items-center justify-center p-4 bg-slate-950/75">
          <div className="w-full max-w-sm bg-slate-950 border border-white/15 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="text-center">
              <div className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
                Match Paused
              </div>
              <h3 className="text-xl font-black text-white mt-0.5">
                {matchConfig.homeTeam.shortName} {hud.homeScore} – {hud.awayScore}{' '}
                {matchConfig.awayTeam.shortName}
              </h3>
              <p className="text-xs text-slate-400 mt-1 tabular-nums">
                AI Ref Distance: {(hud.distanceCoveredMeters / 1000).toFixed(2)} km • Accuracy:{' '}
                {hud.decisionAccuracy}%
              </p>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={onTogglePause}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Resume Match
              </button>
              <button
                type="button"
                onClick={onToggleCamera}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/12 text-white font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                <Camera className="w-4 h-4 text-sky-400" />
                Switch Camera ({hud.cameraMode === 'TPP' ? 'Switch to FPP' : 'Switch to TPP'})
              </button>
              <button
                type="button"
                onClick={onRestartMatch}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/12 text-white font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 text-amber-400" />
                Restart Match
              </button>
              <button
                type="button"
                onClick={onExitToMenu}
                className="w-full py-2.5 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/35 text-rose-200 font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                Exit to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FULL-TIME MATCH REPORT MODAL */}
      {hud.phase === 'fulltime' && (
        <div className="fixed inset-0 z-40 pointer-events-auto flex items-center justify-center p-4 bg-slate-950/80">
          <div className="w-full max-w-md bg-slate-950 border border-amber-400/40 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="text-center">
              <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                Full-Time Official Report
              </div>
              <h3 className="text-2xl font-black text-white mt-1 tabular-nums">
                {matchConfig.homeTeam.name} {hud.homeScore} – {hud.awayScore}{' '}
                {matchConfig.awayTeam.name}
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="bg-slate-900 border border-white/10 rounded-xl p-3">
                <div className="text-slate-400 text-[10px] uppercase font-bold">
                  Decision Accuracy
                </div>
                <div className="text-xl font-black text-emerald-400 tabular-nums mt-0.5">
                  {hud.decisionAccuracy}%
                </div>
              </div>
              <div className="bg-slate-900 border border-white/10 rounded-xl p-3">
                <div className="text-slate-400 text-[10px] uppercase font-bold">
                  Positioning Score
                </div>
                <div className="text-xl font-black text-sky-400 tabular-nums mt-0.5">
                  {hud.positioningScore}%
                </div>
              </div>
              <div className="bg-slate-900 border border-white/10 rounded-xl p-3">
                <div className="text-slate-400 text-[10px] uppercase font-bold">
                  Distance Covered
                </div>
                <div className="text-lg font-black text-white tabular-nums mt-0.5">
                  {(hud.distanceCoveredMeters / 1000).toFixed(2)} km
                </div>
              </div>
              <div className="bg-slate-900 border border-white/10 rounded-xl p-3">
                <div className="text-slate-400 text-[10px] uppercase font-bold">
                  Cards Issued
                </div>
                <div className="text-lg font-black text-amber-300 tabular-nums mt-0.5">
                  {hud.homeYellowCards + hud.awayYellowCards}Y / {hud.homeRedCards + hud.awayRedCards}R
                </div>
              </div>
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={onRestartMatch}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-white font-bold text-xs uppercase cursor-pointer"
              >
                Rematch
              </button>
              <button
                type="button"
                onClick={onExitToMenu}
                className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
