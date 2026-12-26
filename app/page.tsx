'use client';

import { useCallback, useEffect, useState } from 'react';
import Scene from './components/Scene';
import UploadPLY from './components/UploadPLY';
import Hud from './components/Hud';
import type {
  AudioStatus,
  EffectMode,
  MorphTarget,
} from './components/PointCloud';
import type { TrackerStatus } from './components/HandTracker';
import {
  SUPPORTED_EXTENSIONS,
  isSupportedPointCloudFile,
} from './lib/loadPointCloud';

const DEFAULT_MODEL_URL = '/models/peony_ed_vc.ply';
const DEFAULT_MODEL_NAME = 'peony_ed_vc.ply';

export default function Home() {
  const [plyURL, setPlyURL] = useState<string>(DEFAULT_MODEL_URL);
  const [modelName, setModelName] = useState<string>(DEFAULT_MODEL_NAME);
  const [pointCount, setPointCount] = useState<number>(0);
  const [fps, setFps] = useState<number>(0);
  const [pointSize, setPointSize] = useState<number>(6.0);
  const [effectMode, setEffectMode] = useState<EffectMode>('AUTO');
  const [morphTarget, setMorphTarget] = useState<MorphTarget>('NONE');
  const [glowEnabled, setGlowEnabled] = useState<boolean>(false);

  const [cameraEnabled, setCameraEnabled] = useState<boolean>(false);
  const [cameraStatus, setCameraStatus] = useState<TrackerStatus>('off');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [audioEnabled, setAudioEnabled] = useState<boolean>(false);
  const [audioStatus, setAudioStatus] = useState<AudioStatus>('off');
  const [audioError, setAudioError] = useState<string | null>(null);

  const [isDragging, setIsDragging] = useState<boolean>(false);

  useEffect(() => {
    return () => {
      if (plyURL.startsWith('blob:')) {
        URL.revokeObjectURL(plyURL);
      }
    };
  }, [plyURL]);

  const handleLoadModel = useCallback((url: string, name: string) => {
    setPlyURL(url);
    setModelName(name);
  }, []);

  const handleResetModel = useCallback(() => {
    setPlyURL(DEFAULT_MODEL_URL);
    setModelName(DEFAULT_MODEL_NAME);
  }, []);

  const handleCameraStatusChange = useCallback(
    (status: TrackerStatus, message?: string) => {
      if (status === 'error') {
        setCameraStatus('error');
        setCameraError(message ?? 'Camera error');
        setCameraEnabled(false);
      } else if (status === 'off') {
        setCameraStatus((prev) => (prev === 'error' ? 'error' : 'off'));
      } else {
        setCameraStatus(status);
        setCameraError(null);
      }
    },
    [],
  );

  const handleAudioStatusChange = useCallback(
    (status: AudioStatus, message?: string) => {
      if (status === 'error') {
        setAudioStatus('error');
        setAudioError(message ?? 'Microphone error');
        setAudioEnabled(false);
      } else if (status === 'off') {
        setAudioStatus((prev) => (prev === 'error' ? 'error' : 'off'));
      } else {
        setAudioStatus(status);
        setAudioError(null);
      }
    },
    [],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLElement>) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (!file || !isSupportedPointCloudFile(file.name)) return;
      handleLoadModel(URL.createObjectURL(file), file.name);
    },
    [handleLoadModel],
  );

  return (
    <main
      className="relative h-screen w-screen overflow-hidden bg-[#050508]"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      <div className="h-full w-full">
        <Scene
          plyURL={plyURL}
          fileName={modelName}
          pointSize={pointSize}
          cameraEnabled={cameraEnabled}
          audioEnabled={audioEnabled}
          effectMode={effectMode}
          morphTarget={morphTarget}
          glowEnabled={glowEnabled}
          onPointCount={setPointCount}
          onFpsUpdate={setFps}
          onCameraStatusChange={handleCameraStatusChange}
          onAudioStatusChange={handleAudioStatusChange}
          onResetModel={handleResetModel}
        />
      </div>

      <Hud
        modelName={modelName}
        pointCount={pointCount}
        fps={fps}
        pointSize={pointSize}
        effectMode={effectMode}
        morphTarget={morphTarget}
        glowEnabled={glowEnabled}
        cameraEnabled={cameraEnabled}
        cameraStatus={cameraStatus}
        cameraError={cameraError}
        audioEnabled={audioEnabled}
        audioStatus={audioStatus}
        audioError={audioError}
        onPointSizeChange={setPointSize}
        onEffectModeChange={setEffectMode}
        onMorphTargetChange={setMorphTarget}
        onToggleGlow={() => setGlowEnabled((v) => !v)}
        onToggleCamera={() => {
          setCameraError(null);
          setCameraEnabled((v) => !v);
        }}
        onToggleAudio={() => {
          setAudioError(null);
          setAudioEnabled((v) => !v);
        }}
      />

      <UploadPLY
        onLoad={handleLoadModel}
        isCustom={plyURL !== DEFAULT_MODEL_URL}
        onReset={handleResetModel}
      />

      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-sky-400/70 bg-black/70 px-8 py-6 text-center text-sm font-medium text-sky-200">
            <div>Drop a point cloud model to load it</div>
            <div className="mt-1 font-mono text-xs text-sky-300/70">
              {SUPPORTED_EXTENSIONS.join(' · ')}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
