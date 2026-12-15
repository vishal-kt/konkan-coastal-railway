import {
  ChevronDown,
  ChevronUp,
  RotateCcw,
  TrainFront,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VIEWPOINT_PRESETS, type CrossingPhase } from '../scene/math/worldMath';
import type { QualityLevel } from '../scene/environment/skyAndLighting';

interface ControlDockProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  activePreset: string | null;
  crossingPhase: CrossingPhase;
  audioEnabled: boolean;
  quality: QualityLevel;
  onSelectPreset: (presetId: string) => void;
  onTriggerTrain: () => void;
  onResetView: () => void;
  onToggleAudio: () => void;
  onChangeQuality: (quality: QualityLevel) => void;
}

const PHASE_LABEL: Record<CrossingPhase, string> = {
  IDLE: 'Crossing Open',
  WARNING: 'Warning Active',
  CLOSING: 'Gates Lowering',
  TRAIN_APPROACHING: 'Train Approaching',
  TRAIN_PASSING: 'Train Passing',
  OPENING: 'Gates Opening',
};

const QUALITY_OPTIONS: Array<{ value: QualityLevel; label: string }> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Med' },
  { value: 'high', label: 'High' },
];

export function ControlDock({
  collapsed,
  onToggleCollapsed,
  activePreset,
  crossingPhase,
  audioEnabled,
  quality,
  onSelectPreset,
  onTriggerTrain,
  onResetView,
  onToggleAudio,
  onChangeQuality,
}: ControlDockProps) {
  const trainBusy = crossingPhase !== 'IDLE' && crossingPhase !== 'OPENING';

  return (
    <div
      className="fixed bottom-4 left-1/2 z-20 -translate-x-1/2 flex flex-col items-center pointer-events-none max-w-[96vw]"
      data-testid="control-dock"
      data-crossing-phase={crossingPhase}
    >
      <button
        type="button"
        onClick={onToggleCollapsed}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Show Controls' : 'Hide Controls'}
        className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0f1419]/85 px-3 py-1 text-xs font-medium text-stone-200 hover:bg-[#192129] hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
      >
        {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        <span>{collapsed ? 'Show Controls (H)' : 'Hide Controls (H)'}</span>
      </button>

      {!collapsed && (
        <div className="pointer-events-auto rounded-xl border border-white/15 bg-[#0f1419]/88 px-3.5 py-2 shadow-2xl flex flex-wrap lg:flex-nowrap items-center justify-center gap-x-2.5 gap-y-2">
          {/* Viewpoints */}
          <div className="flex items-center gap-1" role="group" aria-label="Camera Viewpoints">
            {VIEWPOINT_PRESETS.map((preset) => {
              const isActive = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    isActive
                      ? 'bg-amber-500 text-stone-950 font-semibold'
                      : 'text-stone-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="hidden sm:block h-5 w-px bg-white/15" aria-hidden="true" />

          {/* Primary Action: Trigger Train + Crossing Status text */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onTriggerTrain}
              disabled={trainBusy}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                trainBusy
                  ? 'bg-stone-800 text-stone-400 cursor-not-allowed'
                  : 'bg-[#cc3e1f] text-white hover:bg-[#df4b2a]'
              }`}
            >
              <TrainFront className="w-3.5 h-3.5" />
              <span>{trainBusy ? PHASE_LABEL[crossingPhase] : 'Trigger Train (T)'}</span>
            </button>
          </div>

          <div className="hidden sm:block h-5 w-px bg-white/15" aria-hidden="true" />

          {/* Quality, Audio, and Reset */}
          <div className="flex items-center gap-2">
            <div
              className="flex items-center rounded-md bg-white/5 p-0.5 border border-white/10"
              role="group"
              aria-label="Graphics Quality"
            >
              {QUALITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeQuality(opt.value)}
                  className={`px-2 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    quality === opt.value
                      ? 'bg-stone-200 text-stone-950'
                      : 'text-stone-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onToggleAudio}
              aria-label={audioEnabled ? 'Mute coastal audio' : 'Enable coastal audio'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-stone-200 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              {audioEnabled ? <Volume2 className="w-3.5 h-3.5 text-amber-400" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{audioEnabled ? 'Sound On' : 'Sound Off'}</span>
            </button>

            <button
              type="button"
              onClick={onResetView}
              aria-label="Reset camera to upper road viewpoint"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-stone-200 hover:text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
