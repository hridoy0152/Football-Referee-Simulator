import { useEffect, useRef } from 'react';
import { SoundEngine } from '../audio/SoundEngine';
import { RefereeSceneManager } from '../engine/RefereeSceneManager';
import {
  GameSettings,
  MatchConfig,
  MatchHudSnapshot,
  RefereeCustomization,
} from '../types/game';

interface GameCanvasProps {
  initialMatchConfig: MatchConfig;
  initialRefCustom: RefereeCustomization;
  initialSettings: GameSettings;
  soundEngine: SoundEngine;
  onManagerReady: (mgr: RefereeSceneManager) => void;
  onHudUpdate: (snap: MatchHudSnapshot) => void;
}

export function GameCanvas({
  initialMatchConfig,
  initialRefCustom,
  initialSettings,
  soundEngine,
  onManagerReady,
  onHudUpdate,
}: GameCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const hudCallbackRef = useRef(onHudUpdate);
  hudCallbackRef.current = onHudUpdate;

  const readyCallbackRef = useRef(onManagerReady);
  readyCallbackRef.current = onManagerReady;

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const mgr = new RefereeSceneManager(
      el,
      initialMatchConfig,
      initialRefCustom,
      initialSettings,
      soundEngine,
      (snap) => hudCallbackRef.current(snap),
    );
    readyCallbackRef.current(mgr);

    return () => {
      mgr.dispose();
    };
    // Intentionally run once on mount; state updates go through imperative manager methods
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 w-full h-full overflow-hidden bg-slate-950"
    />
  );
}
