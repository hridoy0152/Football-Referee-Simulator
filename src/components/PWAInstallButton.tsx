import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  showGuideWhenUnavailable?: boolean;
  compact?: boolean;
}

export function PWAInstallButton({
  showGuideWhenUnavailable = false,
  compact = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState<'ios' | 'android' | null>(null);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className={`flex items-center gap-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold uppercase tracking-wider shadow-lg transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'px-3 py-2 text-[11px]' : 'px-4 py-2.5 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setGuideOpen('ios')}
          className={`flex items-center gap-2 rounded-lg bg-slate-950/90 hover:bg-slate-900 border border-amber-400/40 text-amber-300 font-bold uppercase tracking-wider shadow-lg transition-colors cursor-pointer whitespace-nowrap ${
            compact ? 'px-3 py-2 text-[11px]' : 'px-3.5 py-2 text-xs'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          Install iOS
        </button>

        {guideOpen === 'ios' && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-xl bg-slate-950 border border-white/15 p-5 shadow-2xl text-left">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-black text-white">Install ProRef 3D on iOS</h3>
                <button
                  type="button"
                  onClick={() => setGuideOpen(null)}
                  className="p-1 rounded-lg bg-slate-900 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-2.5 text-xs text-slate-300 leading-relaxed">
                1. Tap the <strong className="text-white">Share</strong> icon in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong className="text-amber-300">Add to Home Screen</strong>.
                <br />
                3. Launch from your home screen for fullscreen offline play.
              </p>
              <button
                type="button"
                onClick={() => setGuideOpen(null)}
                className="mt-4 w-full rounded-lg bg-amber-400 hover:bg-amber-300 py-2 text-xs font-black uppercase tracking-wider text-slate-950 cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (showGuideWhenUnavailable) {
    return (
      <>
        <button
          type="button"
          onClick={() => setGuideOpen('android')}
          className={`flex items-center gap-2 rounded-lg bg-slate-950/90 hover:bg-slate-900 border border-emerald-400/40 text-emerald-300 font-bold uppercase tracking-wider shadow-lg transition-colors cursor-pointer whitespace-nowrap ${
            compact ? 'px-3 py-2 text-[11px]' : 'px-3.5 py-2 text-xs'
          }`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          Install App
        </button>

        {guideOpen === 'android' && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-xl bg-slate-950 border border-white/15 p-5 shadow-2xl text-left">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-black text-white">Install on Android</h3>
                <button
                  type="button"
                  onClick={() => setGuideOpen(null)}
                  className="p-1 rounded-lg bg-slate-900 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-2.5 text-xs text-slate-300 leading-relaxed">
                1. Open the deployed app link directly in <strong className="text-white">Google Chrome</strong> (not inside a preview frame).
                <br />
                2. Tap Chrome&apos;s <strong className="text-white">⋮ menu</strong> at top-right.
                <br />
                3. Tap <strong className="text-emerald-300">Install app</strong> or <strong className="text-emerald-300">Add to Home screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setGuideOpen(null)}
                className="mt-4 w-full rounded-lg bg-emerald-400 hover:bg-emerald-300 py-2 text-xs font-black uppercase tracking-wider text-slate-950 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-3 left-3 z-50 flex items-center gap-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-xl border border-amber-300">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Playing with cached game files</span>
    </div>
  );
}
