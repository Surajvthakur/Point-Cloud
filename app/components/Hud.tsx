'use client';

import { useEffect, useState } from 'react';
import { gestureState, type Gesture } from '../lib/gestureState';
import type { AudioStatus, EffectMode, MorphTarget } from './PointCloud';
import type { TrackerStatus } from './HandTracker';

type HudProps = {
  modelName: string;
  pointCount: number;
  fps: number;
  pointSize: number;
  effectMode: EffectMode;
  morphTarget: MorphTarget;
  glowEnabled: boolean;
  cameraEnabled: boolean;
  cameraStatus: TrackerStatus;
  cameraError: string | null;
  audioEnabled: boolean;
  audioStatus: AudioStatus;
  audioError: string | null;
  onPointSizeChange: (size: number) => void;
  onEffectModeChange: (mode: EffectMode) => void;
  onMorphTargetChange: (target: MorphTarget) => void;
  onToggleGlow: () => void;
  onToggleCamera: () => void;
  onToggleAudio: () => void;
};

const EFFECT_MODES: Array<{ id: EffectMode; label: string }> = [
  { id: 'AUTO', label: 'Auto' },
  { id: 'IMPLODE', label: 'Implode' },
  { id: 'PULL', label: 'Pull' },
  { id: 'REPEL', label: 'Repel' },
  { id: 'VORTEX', label: 'Vortex' },
];

const MORPH_TARGETS: Array<{ id: MorphTarget; label: string }> = [
  { id: 'NONE', label: 'Original' },
  { id: 'SPHERE', label: 'Sphere' },
  { id: 'TORUS', label: 'Torus' },
  { id: 'HELIX', label: 'Helix' },
  { id: 'WAVE', label: 'Wave' },
];

function statusDotClass(status: TrackerStatus | AudioStatus): string {
  switch (status) {
    case 'active':
      return 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]';
    case 'loading':
      return 'bg-amber-400 animate-pulse';
    case 'error':
      return 'bg-red-400';
    default:
      return 'bg-zinc-500';
  }
}

export default function Hud({
  modelName,
  pointCount,
  fps,
  pointSize,
  effectMode,
  morphTarget,
  glowEnabled,
  cameraEnabled,
  cameraStatus,
  cameraError,
  audioEnabled,
  audioStatus,
  audioError,
  onPointSizeChange,
  onEffectModeChange,
  onMorphTargetChange,
  onToggleGlow,
  onToggleCamera,
  onToggleAudio,
}: HudProps) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [gestures, setGestures] = useState<{
    left: Gesture;
    right: Gesture;
    global: Gesture;
  }>({ left: 'NONE', right: 'NONE', global: 'NONE' });

  // Poll gestureState lightly (~10 Hz) only while the camera is enabled
  useEffect(() => {
    if (!cameraEnabled) return;
    const id = window.setInterval(() => {
      setGestures((prev) => {
        if (
          prev.left === gestureState.left &&
          prev.right === gestureState.right &&
          prev.global === gestureState.global
        ) {
          return prev;
        }
        return {
          left: gestureState.left,
          right: gestureState.right,
          global: gestureState.global,
        };
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [cameraEnabled]);

  const errorBanner =
    (cameraStatus === 'error' && cameraError) ||
    (audioStatus === 'error' && audioError) ||
    null;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 text-white">
      {/* Top row: info badge + quick toggles */}
      <div className="flex items-start justify-between gap-3">
        <div className="pointer-events-auto rounded-2xl border border-white/15 bg-black/55 px-4 py-2.5 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            <h1 className="text-sm font-semibold tracking-tight text-white">
              Point Cloud Studio
            </h1>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-300">
            <span className="max-w-[180px] truncate font-mono text-zinc-200">
              {modelName}
            </span>
            <span className="text-zinc-500">•</span>
            <span className="font-mono">
              {pointCount > 0 ? `${pointCount.toLocaleString()} pts` : '—'}
            </span>
            <span className="text-zinc-500">•</span>
            <span className="font-mono text-emerald-300">{fps} FPS</span>
          </div>
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onToggleCamera}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-md transition ${
                cameraEnabled
                  ? 'border-sky-400/50 bg-sky-500/20 text-white'
                  : 'border-white/15 bg-black/55 text-zinc-200 hover:bg-white/10'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${statusDotClass(cameraStatus)}`} />
              Hand Tracking
            </button>

            <button
              type="button"
              onClick={onToggleAudio}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-md transition ${
                audioEnabled
                  ? 'border-fuchsia-400/50 bg-fuchsia-500/20 text-white'
                  : 'border-white/15 bg-black/55 text-zinc-200 hover:bg-white/10'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${statusDotClass(audioStatus)}`} />
              Audio FX
            </button>

            <button
              type="button"
              onClick={onToggleGlow}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-md transition ${
                glowEnabled
                  ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                  : 'border-white/15 bg-black/55 text-zinc-200 hover:bg-white/10'
              }`}
            >
              Glow
            </button>

            <button
              type="button"
              onClick={() => setPanelOpen((v) => !v)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-md transition ${
                panelOpen
                  ? 'border-white/40 bg-white/15 text-white'
                  : 'border-white/15 bg-black/55 text-zinc-200 hover:bg-white/10'
              }`}
            >
              Controls
            </button>
          </div>

          {errorBanner && (
            <div className="max-w-xs rounded-xl border border-red-400/30 bg-red-950/70 px-3 py-1.5 text-[11px] text-red-200 backdrop-blur-md">
              {errorBanner}
            </div>
          )}

          {panelOpen && (
            <div className="w-68 rounded-2xl border border-white/15 bg-black/75 p-4 backdrop-blur-md">
              <div>
                <div className="mb-2 flex items-center justify-between text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
                  <span>Force Field</span>
                  {effectMode !== 'AUTO' && (
                    <span className="font-mono text-sky-300">Manual</span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {EFFECT_MODES.map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onEffectModeChange(mode.id)}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                        effectMode === mode.id
                          ? 'border-sky-400/60 bg-sky-500/25 text-white'
                          : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4">
                <div className="mb-2 flex items-center justify-between text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
                  <span>Morph Shape</span>
                  {morphTarget !== 'NONE' && (
                    <span className="font-mono text-fuchsia-300">Active</span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {MORPH_TARGETS.map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() => onMorphTargetChange(target.id)}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                        morphTarget === target.id
                          ? 'border-fuchsia-400/60 bg-fuchsia-500/25 text-white'
                          : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      {target.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-[11px] text-zinc-300">
                  <span className="font-medium tracking-wider text-zinc-400 uppercase">
                    Point Size
                  </span>
                  <span className="font-mono text-zinc-200">
                    {pointSize.toFixed(1)}
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={14}
                  step={0.5}
                  value={pointSize}
                  onChange={(e) => onPointSizeChange(Number(e.target.value))}
                  className="h-1.5 w-full cursor-pointer accent-sky-400"
                />
              </div>

              <div className="mt-4 border-t border-white/10 pt-3 text-[11px] text-zinc-400">
                <div className="mb-1.5 font-medium tracking-wider text-zinc-400 uppercase">
                  Hand Gestures
                </div>
                <ul className="space-y-1">
                  <li>
                    <span className="text-cyan-300">Left hand</span> — Orbit / Pinch zoom out / Fist zoom in
                  </li>
                  <li>
                    <span className="text-fuchsia-300">Right hand</span> — Pinch implode / Open repel / Fist sphere
                  </li>
                  <li>
                    <span className="text-sky-300">Both open</span> — Vortex spread
                  </li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom-center gesture readout when tracking is active */}
      {cameraEnabled && cameraStatus === 'active' && (
        <div className="pointer-events-none flex justify-center">
          <div className="flex items-center gap-3 rounded-full border border-white/15 bg-black/60 px-4 py-1.5 font-mono text-[11px] backdrop-blur-md">
            <span className="text-cyan-300">L: {gestures.left}</span>
            <span className="text-zinc-600">|</span>
            <span className="text-fuchsia-300">R: {gestures.right}</span>
            {gestures.global !== 'NONE' && (
              <>
                <span className="text-zinc-600">|</span>
                <span className="text-sky-300">{gestures.global}</span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
