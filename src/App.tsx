import { useCallback, useEffect, useRef, useState } from 'react';
import {
  mountKonkanRailwayExperience,
  type ExperienceHudState,
  type KonkanExperienceHandle,
} from './scene/KonkanRailwayExperience';
import type { QualityLevel } from './scene/environment/skyAndLighting';
import { ControlDock } from './components/ControlDock';

const INITIAL_HUD: ExperienceHudState = {
  crossingPhase: 'IDLE',
  barrierClosed: 0,
  trainActive: false,
  pointerLocked: false,
  audioEnabled: false,
  quality: 'high',
  activePreset: 'upper-road',
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const experienceRef = useRef<KonkanExperienceHandle | null>(null);

  const [hud, setHud] = useState<ExperienceHudState>(INITIAL_HUD);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [contextError, setContextError] = useState('');
  const [showStartHint, setShowStartHint] = useState(() => {
    if (typeof window === 'undefined') return true;
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') !== '1';
  });

  // Mount Three.js WebGLRenderer & scene strictly once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const handle = mountKonkanRailwayExperience(
      container,
      (nextState) => {
        setHud(nextState);
      },
      (errMsg) => {
        setContextError(errMsg);
      },
    );
    experienceRef.current = handle;

    return () => {
      handle.dispose();
      experienceRef.current = null;
    };
  }, []);

  // Global keyboard shortcuts (H = toggle HUD, T = trigger train, R = reset view)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
      } else if (e.code === 'KeyT') {
        experienceRef.current?.triggerTrain();
      } else if (e.code === 'KeyR') {
        experienceRef.current?.resetView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleStartExplore = useCallback(() => {
    setShowStartHint(false);
    experienceRef.current?.requestPointerLock();
  }, []);

  const handleDismissHint = useCallback(() => {
    setShowStartHint(false);
  }, []);

  const handleSelectPreset = useCallback((presetId: string) => {
    setShowStartHint(false);
    experienceRef.current?.goToPreset(presetId, false);
  }, []);

  const handleTriggerTrain = useCallback(() => {
    experienceRef.current?.triggerTrain();
  }, []);

  const handleResetView = useCallback(() => {
    experienceRef.current?.resetView();
  }, []);

  const handleToggleAudio = useCallback(() => {
    experienceRef.current?.toggleAudio();
  }, []);

  const handleChangeQuality = useCallback((quality: QualityLevel) => {
    experienceRef.current?.setQuality(quality);
  }, []);

  return (
    <main
      className="relative w-full h-full overflow-hidden bg-[#12161c]"
      data-state={showStartHint ? 'intro' : 'exploring'}
      data-crossing-phase={hud.crossingPhase}
      data-train-active={hud.trainActive ? 'true' : 'false'}
    >
      {/* Isolated WebGL Canvas Container */}
      <div
        ref={mountRef}
        data-testid="konkan-webgl-canvas"
        className="w-full h-full cursor-grab active:cursor-grabbing"
        onDoubleClick={() => experienceRef.current?.requestPointerLock()}
      />

      {/* Restrained lens vignette for warm golden-hour travel-film framing */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(0,0,0,0) 58%, rgba(12,10,8,0.34) 100%)',
        }}
      />

      {/* Subtle top-left location title (clean unboxed typography, zero clutter) */}
      {!dockCollapsed && (
        <header className="pointer-events-none fixed top-4 left-5 z-20">
          <h1 className="font-display text-sm sm:text-base font-semibold tracking-tight text-stone-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.7)]">
            Konkan Coastal Railway
          </h1>
          <p className="text-xs text-stone-200/85 drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]">
            Western Coast · Arabian Sea · Golden Hour
          </p>
        </header>
      )}

      {/* Subtle arrival control hint (dismissible or bypassed via ?autostart=1) */}
      {showStartHint && (
        <div
          role="dialog"
          aria-label="Navigation Controls"
          className="fixed top-4 right-5 z-20 max-w-xs rounded-xl border border-white/15 bg-[#0f1419]/88 px-4 py-3.5 shadow-2xl text-stone-100"
        >
          <p className="font-display text-sm font-semibold text-amber-300">
            Explore the Crossing
          </p>
          <p className="mt-1 text-xs leading-relaxed text-stone-300">
            Walk down the Konkan road with <span className="font-mono-tabular text-white">WASD</span>, hold{' '}
            <span className="font-mono-tabular text-white">Shift</span> to jog, and drag or lock mouse to look around.
            Press <span className="font-mono-tabular text-white">Esc</span> to release cursor.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={handleStartExplore}
              className="px-3 py-1.5 rounded-md bg-amber-500 text-stone-950 text-xs font-semibold hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
            >
              Walk &amp; Look
            </button>
            <button
              type="button"
              onClick={handleDismissHint}
              className="px-2.5 py-1.5 rounded-md text-xs font-medium text-stone-300 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* WebGL Context Loss Banner */}
      {contextError && (
        <div
          role="alert"
          className="fixed top-1/2 left-1/2 z-30 -translate-x-1/2 -translate-y-1/2 rounded-xl border border-amber-400/30 bg-[#12161c]/95 px-5 py-4 text-sm text-amber-200 shadow-2xl"
        >
          {contextError}
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <ControlDock
        collapsed={dockCollapsed}
        onToggleCollapsed={() => setDockCollapsed((prev) => !prev)}
        activePreset={hud.activePreset}
        crossingPhase={hud.crossingPhase}
        audioEnabled={hud.audioEnabled}
        quality={hud.quality}
        onSelectPreset={handleSelectPreset}
        onTriggerTrain={handleTriggerTrain}
        onResetView={handleResetView}
        onToggleAudio={handleToggleAudio}
        onChangeQuality={handleChangeQuality}
      />
    </main>
  );
}
