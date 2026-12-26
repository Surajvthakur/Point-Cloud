'use client';

import { useEffect, useRef } from 'react';
import { handState } from '../lib/handstate';
import {
  createGestureSmoother,
  detectGesture,
  type HandLandmark,
} from '../lib/detectGesture';
import { gestureState } from '../lib/gestureState';

export type TrackerStatus = 'off' | 'loading' | 'active' | 'error';

type HandResults = {
  multiHandLandmarks?: HandLandmark[][];
  multiHandedness?: Array<{ label: 'Left' | 'Right' }>;
};

type HandTrackerProps = {
  enabled: boolean;
  onStatusChange?: (status: TrackerStatus, message?: string) => void;
};

export default function HandTracker({ enabled, onStatusChange }: HandTrackerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const statusCbRef = useRef(onStatusChange);

  useEffect(() => {
    statusCbRef.current = onStatusChange;
  }, [onStatusChange]);

  useEffect(() => {
    const resetState = () => {
      gestureState.left = 'NONE';
      gestureState.right = 'NONE';
      gestureState.global = 'NONE';
      handState.left.visible = false;
      handState.right.visible = false;
    };

    if (!enabled) {
      resetState();
      statusCbRef.current?.('off');
      return;
    }

    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      statusCbRef.current?.('error', 'Webcam API unavailable in this browser.');
      return;
    }

    const videoNode = videoRef.current;
    let cancelled = false;
    let hands: {
      setOptions: (opts: Record<string, unknown>) => void;
      onResults: (cb: (results: HandResults) => void) => void;
      send: (input: { image: HTMLVideoElement }) => Promise<void>;
      close: () => Promise<void>;
    } | null = null;
    let camera: {
      start: () => Promise<void>;
      stop: () => void;
    } | null = null;

    const leftSmoother = createGestureSmoother(5);
    const rightSmoother = createGestureSmoother(5);

    const start = async () => {
      statusCbRef.current?.('loading');

      try {
        const [{ Hands }, { Camera }] = await Promise.all([
          import('@mediapipe/hands'),
          import('@mediapipe/camera_utils'),
        ]);

        if (cancelled || !videoRef.current) return;

        hands = new Hands({
          locateFile: (file: string) =>
            `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
        });
        hands.setOptions({
          maxNumHands: 2,
          modelComplexity: 1,
          minDetectionConfidence: 0.6,
          minTrackingConfidence: 0.6,
        });

        hands.onResults((results: HandResults) => {
          gestureState.left = 'NONE';
          gestureState.right = 'NONE';
          gestureState.global = 'NONE';
          handState.left.visible = false;
          handState.right.visible = false;

          const multiLandmarks = results.multiHandLandmarks;
          const multiHandedness = results.multiHandedness;
          if (!multiLandmarks || !multiHandedness) return;

          for (let i = 0; i < multiLandmarks.length; i++) {
            const landmarks = multiLandmarks[i];
            const rawHandedness = multiHandedness[i]?.label;
            // MediaPipe labels are mirrored: user's right hand reports as "Left"
            const handedness = rawHandedness === 'Left' ? 'Right' : 'Left';
            const rawGesture = detectGesture(landmarks);

            // Use palm center (middle MCP landmark 9) for steadier 3D tracking
            const palm = landmarks[9] ?? landmarks[0];
            const x = -(palm.x - 0.5) * 4;
            const y = -(palm.y - 0.5) * 4;
            const z = -palm.z * 4;

            if (handedness === 'Left') {
              gestureState.left = leftSmoother.push(rawGesture);
              handState.left.visible = true;
              handState.left.position.set(x, y, z);
            } else {
              gestureState.right = rightSmoother.push(rawGesture);
              handState.right.visible = true;
              handState.right.position.set(x, y, z);
            }
          }

          // Two open palms -> global vortex spread; right fist -> spherical order morph
          if (
            handState.left.visible &&
            handState.right.visible &&
            gestureState.left === 'OPEN' &&
            gestureState.right === 'OPEN'
          ) {
            gestureState.global = 'SPREAD';
          } else if (handState.right.visible && gestureState.right === 'FIST') {
            gestureState.global = 'ORDER';
          }
        });

        const videoEl = videoRef.current;
        camera = new Camera(videoEl, {
          onFrame: async () => {
            if (!cancelled && hands && videoEl.readyState >= 2) {
              await hands.send({ image: videoEl });
            }
          },
          width: 640,
          height: 480,
        });

        await camera.start();
        if (cancelled) {
          camera.stop();
          void hands.close();
          return;
        }
        statusCbRef.current?.('active');
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : 'Unable to start hand tracking.';
        console.warn('HandTracker failed:', err);
        statusCbRef.current?.('error', message);
      }
    };

    void start();

    return () => {
      cancelled = true;
      leftSmoother.reset();
      rightSmoother.reset();
      resetState();
      camera?.stop();
      if (videoNode?.srcObject instanceof MediaStream) {
        videoNode.srcObject.getTracks().forEach((track) => track.stop());
        videoNode.srcObject = null;
      }
      if (hands) {
        void hands.close();
      }
    };
  }, [enabled]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted
      className={`pointer-events-none fixed right-4 bottom-4 z-20 rounded-xl border border-white/15 bg-black/60 object-cover shadow-lg backdrop-blur-md transition-opacity duration-300 ${
        enabled ? 'h-28 w-40 opacity-85' : 'h-0 w-0 opacity-0'
      }`}
      style={{ transform: 'scaleX(-1)' }}
    />
  );
}
