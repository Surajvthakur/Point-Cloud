'use client';

import { useCallback, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import PointCloud, {
  type AudioStatus,
  type EffectMode,
  type MorphTarget,
} from './PointCloud';
import HandTracker, { type TrackerStatus } from './HandTracker';
import HandSpheres from './HandSpheres';
import HandOrbitController from './HandOrbitController';
import ErrorBoundary from './ErrorBoundary';

type SceneProps = {
  plyURL: string;
  fileName: string;
  pointSize: number;
  cameraEnabled: boolean;
  audioEnabled: boolean;
  effectMode: EffectMode;
  morphTarget: MorphTarget;
  glowEnabled: boolean;
  onPointCount: (count: number) => void;
  onFpsUpdate: (fps: number) => void;
  onCameraStatusChange: (status: TrackerStatus, message?: string) => void;
  onAudioStatusChange: (status: AudioStatus, message?: string) => void;
  onResetModel: () => void;
};

function FpsMonitor({ onFpsUpdate }: { onFpsUpdate: (fps: number) => void }) {
  const frames = useRef(0);
  const lastTime = useRef(0);

  useFrame(({ clock }) => {
    frames.current += 1;
    const elapsed = clock.elapsedTime;
    if (elapsed - lastTime.current >= 0.5) {
      const fps = Math.round(frames.current / (elapsed - lastTime.current));
      onFpsUpdate(fps);
      frames.current = 0;
      lastTime.current = elapsed;
    }
  });

  return null;
}

export default function Scene({
  plyURL,
  fileName,
  pointSize,
  cameraEnabled,
  audioEnabled,
  effectMode,
  morphTarget,
  glowEnabled,
  onPointCount,
  onFpsUpdate,
  onCameraStatusChange,
  onAudioStatusChange,
  onResetModel,
}: SceneProps) {
  const [isLoading, setIsLoading] = useState(false);

  const handleLoadingChange = useCallback((loading: boolean) => {
    setIsLoading(loading);
  }, []);

  return (
    <div className="relative h-full w-full">
      <HandTracker enabled={cameraEnabled} onStatusChange={onCameraStatusChange} />
      {isLoading && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="flex items-center gap-2.5 rounded-full border border-white/15 bg-black/75 px-4 py-2 text-xs font-medium text-white/90 whitespace-nowrap backdrop-blur-md">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-sky-400" />
            Loading point cloud...
          </div>
        </div>
      )}
      <ErrorBoundary key={plyURL} onReset={onResetModel}>
        <Canvas
          className="absolute inset-0 h-full w-full"
          dpr={[1, 2]}
          camera={{ position: [0, 0, 3.2], fov: 55 }}
          gl={{
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.0,
          }}
          onCreated={({ camera }) => {
            camera.lookAt(0, 0, 0);
          }}
        >
          <color attach="background" args={['#050508']} />
          <ambientLight intensity={0.8} />
          <FpsMonitor onFpsUpdate={onFpsUpdate} />
          <PointCloud
            url={plyURL}
            fileName={fileName}
            pointSize={pointSize}
            audioEnabled={audioEnabled}
            effectMode={effectMode}
            morphTarget={morphTarget}
            glowEnabled={glowEnabled}
            onPointCount={onPointCount}
            onLoadingChange={handleLoadingChange}
            onAudioStatusChange={onAudioStatusChange}
          />
          <HandSpheres />
          <HandOrbitController />
          <OrbitControls
            makeDefault
            enablePan
            enableRotate
            enableZoom
            enableDamping
            dampingFactor={0.08}
            panSpeed={0.8}
          />
        </Canvas>
      </ErrorBoundary>
    </div>
  );
}
