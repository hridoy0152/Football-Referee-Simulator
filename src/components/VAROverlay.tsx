import {
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Columns2,
  Crosshair,
  Maximize2,
  Monitor,
  Pause,
  Play,
  Ruler,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useState } from 'react';
import { ActiveIncident, BroadcastCameraId, ReplayPlaybackState } from '../types/game';

interface VAROverlayProps {
  replay: ReplayPlaybackState;
  activeIncident: ActiveIncident | null;
  onClose: () => void;
  onSelectCamera: (cam: BroadcastCameraId) => void;
  onToggleMultiScreen: () => void;
  onTogglePlay: () => void;
  onSetSpeed: (speed: 1 | 0.5 | 0.2) => void;
  onStepFrame: (delta: number) => void;
  onSeekFrame: (frame: number) => void;
  onAdjustZoom: (delta: number) => void;
  onToggleOffsideLine: () => void;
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
}

const CAMERA_OPTIONS: { id: BroadcastCameraId; short: string }[] = [
  { id: 'main-broadcast', short: 'Broadcast' },
  { id: 'tactical-overhead', short: 'Overhead' },
  { id: 'side-on-offside', short: 'Side-On Offside' },
  { id: 'behind-goal', short: 'Behind Goal' },
  { id: 'close-up', short: 'Close-Up' },
];

const QUAD_LABELS: { cam: BroadcastCameraId; label: string }[] = [
  { cam: 'main-broadcast', label: 'CAM 1 · BROADCAST' },
  { cam: 'side-on-offside', label: 'CAM 2 · SIDE-ON OFFSIDE' },
  { cam: 'behind-goal', label: 'CAM 3 · BEHIND GOAL' },
  { cam: 'close-up', label: 'CAM 4 · CLOSE-UP' },
];

export function VAROverlay({
  replay,
  activeIncident,
  onClose,
  onSelectCamera,
  onToggleMultiScreen,
  onTogglePlay,
  onSetSpeed,
  onStepFrame,
  onSeekFrame,
  onAdjustZoom,
  onToggleOffsideLine,
  onJumpToPassFrame,
  onVarDecision,
}: VAROverlayProps) {
  const [minimized, setMinimized] = useState(false);

  const maxFrame = Math.max(1, replay.totalFrames - 1);
  const currentSec = (replay.currentFrame / 30).toFixed(2);
  const incPct = (replay.incidentFrame / maxFrame) * 100;
  const passPct = replay.passFrame !== null ? (replay.passFrame / maxFrame) * 100 : null;

  const hasGap = replay.offsideGapMeters !== null;
  const isOffside = replay.isOffsidePass === true;

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between">
      {/* Multi-Screen Quad Grid Lines & Clickable Camera Labels */}
      {replay.multiScreen && (
        <div className="fixed inset-0 grid grid-cols-2 grid-rows-2 pointer-events-none">
          {QUAD_LABELS.map((q) => (
            <button
              key={q.cam}
              type="button"
              onClick={() => {
                onToggleMultiScreen();
                onSelectCamera(q.cam);
              }}
              className="pointer-events-auto relative border border-sky-400/50 hover:border-amber-400 text-left p-2 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 bg-slate-950/90 border border-white/20 rounded px-2 py-0.5 text-[10px] font-black tracking-wider text-sky-300 whitespace-nowrap">
                <Camera className="w-3 h-3" />
                {q.label}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Slim Top VAR Header */}
      <div className="relative z-10 p-2 flex items-start justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2 bg-slate-950/92 border border-sky-400/45 rounded-lg px-2.5 py-1.5 shadow-xl">
          <Monitor className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-sky-400 whitespace-nowrap">
                {replay.isVarReview ? 'VAR MONITOR' : 'REPLAY'}
              </span>
              <span className="text-[10px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                {replay.speed}x · {replay.zoom.toFixed(1)}x
              </span>
              {hasGap && (
                <span
                  className={`text-[10px] font-black px-1.5 py-0.5 rounded tabular-nums whitespace-nowrap ${
                    isOffside
                      ? 'bg-rose-600 text-white'
                      : 'bg-emerald-500 text-slate-950'
                  }`}
                >
                  {isOffside
                    ? `OFFSIDE +${Math.abs(replay.offsideGapMeters!).toFixed(2)}m`
                    : `ONSIDE -${Math.abs(replay.offsideGapMeters!).toFixed(2)}m`}
                </span>
              )}
              {replay.frozenAtPass && (
                <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-cyan-400 text-slate-950 whitespace-nowrap">
                  PASS FROZEN
                </span>
              )}
            </div>
            <div className="text-[11px] font-bold text-white truncate max-w-[230px] sm:max-w-xs">
              {replay.incidentTitle || 'Recorded Match Footage'}
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1">
          {replay.passFrame !== null && (
            <button
              type="button"
              onClick={onJumpToPassFrame}
              className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[10px] font-black whitespace-nowrap cursor-pointer ${
                replay.frozenAtPass
                  ? 'bg-cyan-400 border-cyan-200 text-slate-950'
                  : 'bg-slate-950/92 border-cyan-400/50 text-cyan-300 hover:bg-slate-900'
              }`}
              title="Freeze exact moment ball was passed"
            >
              <Crosshair className="w-3 h-3" />
              Freeze Pass
            </button>
          )}

          <button
            type="button"
            onClick={onToggleOffsideLine}
            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[10px] font-black whitespace-nowrap cursor-pointer ${
              replay.showOffsideLine
                ? 'bg-rose-500 border-rose-300 text-white'
                : 'bg-slate-950/92 border-white/15 text-slate-200 hover:bg-slate-900'
            }`}
          >
            <Ruler className="w-3 h-3" />
            Offside Line
          </button>

          <button
            type="button"
            onClick={onToggleMultiScreen}
            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[10px] font-black whitespace-nowrap cursor-pointer ${
              replay.multiScreen
                ? 'bg-amber-400 border-amber-300 text-slate-950'
                : 'bg-slate-950/92 border-white/15 text-slate-200 hover:bg-slate-900'
            }`}
          >
            {replay.multiScreen ? (
              <Maximize2 className="w-3 h-3" />
            ) : (
              <Columns2 className="w-3 h-3" />
            )}
            {replay.multiScreen ? 'Single' : 'Quad'}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-950/92 hover:bg-slate-900 border border-white/20 text-[10px] font-black text-white whitespace-nowrap cursor-pointer"
          >
            <X className="w-3 h-3" />
            Exit
          </button>
        </div>
      </div>

      {/* Compact, Narrow Centered Bottom VAR Control Dock */}
      <div className="relative z-10 px-2 pb-2 flex justify-center pointer-events-none">
        <div className="pointer-events-auto w-auto max-w-[640px] bg-slate-950/92 border border-white/18 rounded-xl px-2.5 py-1.5 shadow-2xl flex flex-col gap-1.5">
          {/* Compact Top Handle + Camera Pills + Zoom */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto">
              {CAMERA_OPTIONS.map((cam) => {
                const active = !replay.multiScreen && replay.cameraId === cam.id;
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => {
                      if (replay.multiScreen) onToggleMultiScreen();
                      onSelectCamera(cam.id);
                    }}
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-sky-500 border-sky-300 text-slate-950'
                        : 'bg-slate-900 border-white/10 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    {cam.short}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onAdjustZoom(-0.25)}
                className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-white/12 text-white cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onAdjustZoom(0.25)}
                className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-white/12 text-white cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setMinimized((m) => !m)}
                className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-white/12 text-slate-300 cursor-pointer"
                title={minimized ? 'Expand VAR Controls' : 'Compact View'}
              >
                {minimized ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            </div>
          </div>

          {/* Transport + Timeline Scrubber */}
          {!minimized && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onStepFrame(-1)}
                className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-white/12 text-white cursor-pointer shrink-0"
                title="Previous Frame (-1)"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                className="px-2 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[10px] flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {replay.playing ? (
                  <>
                    <Pause className="w-3 h-3 fill-current" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3 fill-current" /> Play
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onStepFrame(1)}
                className="p-1 rounded bg-slate-900 hover:bg-slate-800 border border-white/12 text-white cursor-pointer shrink-0"
                title="Next Frame (+1)"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              {([1, 0.5, 0.2] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => onSetSpeed(sp)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-black tabular-nums border whitespace-nowrap shrink-0 cursor-pointer ${
                    replay.speed === sp
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-900 text-slate-300 border-white/10'
                  }`}
                >
                  {sp}x
                </button>
              ))}

              {/* Compact Scrubber with Pass & Incident Markers */}
              <div className="relative flex-1 min-w-[110px] flex items-center mx-1">
                {passPct !== null && (
                  <div
                    className="absolute top-1/2 -translate-y-1/2 w-1 h-3 bg-cyan-400 rounded-full pointer-events-none z-10"
                    style={{ left: `${passPct}%` }}
                    title="Pass Moment"
                  />
                )}
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-1 h-3 bg-amber-400 rounded-full pointer-events-none z-10"
                  style={{ left: `${incPct}%` }}
                  title="Incident Moment"
                />
                <input
                  type="range"
                  min={0}
                  max={maxFrame}
                  value={replay.currentFrame}
                  onChange={(e) => onSeekFrame(Number(e.target.value))}
                  className="w-full h-1.5 accent-sky-400 cursor-pointer"
                />
              </div>

              <span className="text-[10px] font-mono text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                {replay.currentFrame}/{maxFrame} ({currentSec}s)
              </span>
            </div>
          )}

          {/* Compact Final Outcome Decisions (during VAR Review) */}
          {replay.isVarReview && (
            <div className="pt-1 border-t border-white/10 flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[10px] font-bold text-amber-300 uppercase whitespace-nowrap">
                Outcome:
              </span>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => onVarDecision('overturn-clean')}
                  className="px-2.5 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[10px] uppercase whitespace-nowrap cursor-pointer"
                >
                  {replay.incidentType === 'offside-call' || replay.passFrame !== null
                    ? 'Onside / Play On'
                    : 'No Foul / Play On'}
                </button>

                {replay.incidentType === 'goal-check' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onVarDecision('confirm-goal')}
                      className="px-2.5 py-1 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-[10px] uppercase whitespace-nowrap cursor-pointer"
                    >
                      Award Goal
                    </button>
                    <button
                      type="button"
                      onClick={() => onVarDecision('disallow-goal')}
                      className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-black text-[10px] uppercase whitespace-nowrap cursor-pointer"
                    >
                      Disallow Goal
                    </button>
                  </>
                ) : replay.incidentType === 'offside-call' ? (
                  <button
                    type="button"
                    onClick={() => onVarDecision('confirm-offside')}
                    className="px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[10px] uppercase whitespace-nowrap cursor-pointer"
                  >
                    Offside
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onVarDecision('confirm-offside')}
                      className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-sky-400/40 text-sky-300 font-black text-[10px] uppercase whitespace-nowrap cursor-pointer"
                    >
                      Offside
                    </button>
                    <button
                      type="button"
                      onClick={() => onVarDecision('confirm-foul')}
                      className="px-2.5 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[10px] uppercase whitespace-nowrap cursor-pointer"
                    >
                      Foul
                    </button>
                    {activeIncident?.inPenaltyBox && (
                      <button
                        type="button"
                        onClick={() => onVarDecision('confirm-penalty')}
                        className="px-2.5 py-1 rounded-md bg-orange-500 hover:bg-orange-400 text-slate-950 font-black text-[10px] uppercase whitespace-nowrap cursor-pointer"
                      >
                        Penalty
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onVarDecision('confirm-red')}
                      className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-black text-[10px] uppercase whitespace-nowrap cursor-pointer"
                    >
                      Red Card
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
