'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import * as THREE from 'three';
import { handState } from '@/app/lib/handstate';
import { gestureState } from '../lib/gestureState';

export type EffectMode = 'AUTO' | 'IMPLODE' | 'PULL' | 'REPEL' | 'VORTEX' | 'SPHERE';
export type AudioStatus = 'off' | 'loading' | 'active' | 'error';

type PointCloudProps = {
  url: string;
  pointSize?: number;
  audioEnabled?: boolean;
  effectMode?: EffectMode;
  onPointCount?: (count: number) => void;
  onAudioStatusChange?: (status: AudioStatus, message?: string) => void;
};

const TARGET_RADIUS = 1.25;

export default function PointCloud({
  url,
  pointSize = 6.0,
  audioEnabled = false,
  effectMode = 'AUTO',
  onPointCount,
  onAudioStatusChange,
}: PointCloudProps) {
  const sourceGeometry = useLoader(PLYLoader, url);
  const pointsRef = useRef<THREE.Points>(null);

  const audioCbRef = useRef(onAudioStatusChange);
  useEffect(() => {
    audioCbRef.current = onAudioStatusChange;
  }, [onAudioStatusChange]);

  // Clone cached geometry so we never mutate Three.js's loader cache,
  // auto-normalize scale, and synthesize fallback vertex colors if missing.
  const { geometry, pointCount } = useMemo(() => {
    const geom = sourceGeometry.clone();
    geom.center();
    geom.computeBoundingSphere();

    const radius = geom.boundingSphere?.radius ?? 0;
    if (radius > 1e-6) {
      const scale = TARGET_RADIUS / radius;
      geom.scale(scale, scale, scale);
      geom.computeBoundingSphere();
    }

    const posAttr = geom.attributes.position;
    const count = posAttr.count;
    const posArray = posAttr.array as Float32Array;
    const originalPositions = new Float32Array(posArray);

    geom.setAttribute('aOriginalPosition', new THREE.BufferAttribute(originalPositions, 3));

    const indices = new Float32Array(count);
    for (let i = 0; i < count; i++) indices[i] = i;
    geom.setAttribute('aIndex', new THREE.BufferAttribute(indices, 1));

    if (!geom.attributes.color) {
      geom.computeBoundingBox();
      const box = geom.boundingBox!;
      const spanY = Math.max(box.max.y - box.min.y, 1e-4);
      const colors = new Float32Array(count * 3);
      const cA = new THREE.Color('#38bdf8');
      const cB = new THREE.Color('#e879f9');
      const mixed = new THREE.Color();

      for (let i = 0; i < count; i++) {
        const y = posArray[i * 3 + 1];
        const t = THREE.MathUtils.clamp((y - box.min.y) / spanY, 0, 1);
        mixed.copy(cA).lerp(cB, t);
        colors[i * 3] = mixed.r;
        colors[i * 3 + 1] = mixed.g;
        colors[i * 3 + 2] = mixed.b;
      }
      geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }

    if (!geom.attributes.normal) {
      geom.computeVertexNormals();
    }

    return { geometry: geom, pointCount: count };
  }, [sourceGeometry]);

  useEffect(() => {
    onPointCount?.(pointCount);
  }, [pointCount, onPointCount]);

  const shaderMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPointSize: { value: 6.0 },
        uHandPosition: { value: new THREE.Vector3() },
        uPinchStrength: { value: 0 },
        uFistStrength: { value: 0 },
        uOpenStrength: { value: 0 },
        uVortexStrength: { value: 0 },
        uMorphStrength: { value: 0 },
        uAudioBass: { value: 0 },
        uAudioMid: { value: 0 },
        uAudioHigh: { value: 0 },
        uTotalPoints: { value: Math.max(pointCount, 1) },
        uEntropy: { value: 0 },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uPointSize;
        uniform vec3 uHandPosition;
        uniform float uPinchStrength;
        uniform float uFistStrength;
        uniform float uOpenStrength;
        uniform float uVortexStrength;
        uniform float uMorphStrength;
        uniform float uAudioBass;
        uniform float uAudioMid;
        uniform float uAudioHigh;
        uniform float uTotalPoints;
        uniform float uEntropy;

        attribute vec3 aOriginalPosition;
        attribute float aIndex;
        varying vec3 vColor;
        varying float vGlow;
        varying float vIntensity;

        mat3 rotationMatrix(vec3 axis, float angle) {
          axis = normalize(axis);
          float s = sin(angle);
          float c = cos(angle);
          float oc = 1.0 - c;
          return mat3(
            oc * axis.x * axis.x + c,           oc * axis.x * axis.y - axis.z * s,  oc * axis.z * axis.x + axis.y * s,
            oc * axis.x * axis.y + axis.z * s,  oc * axis.y * axis.y + c,           oc * axis.y * axis.z - axis.x * s,
            oc * axis.z * axis.x - axis.y * s,  oc * axis.y * axis.z + axis.x * s,  oc * axis.z * axis.z + c
          );
        }

        void main() {
          vColor = color;
          vec3 pos = aOriginalPosition;

          // --- GEOMETRIC MORPH (Fibonacci Sphere) ---
          float phi = acos(clamp(1.0 - 2.0 * aIndex / max(uTotalPoints, 1.0), -1.0, 1.0));
          float theta = 2.0 * 3.14159265 * aIndex * 0.61803398;
          vec3 targetPos = vec3(sin(phi) * cos(theta), sin(phi) * sin(theta), cos(phi)) * 0.85;
          pos = mix(pos, targetPos, uMorphStrength);

          // --- ORGANIC IDLE FLOW (modulated by mid frequencies) ---
          float flowTime = uTime * 0.35;
          float flowScale = 0.025 + uAudioMid * 0.14;
          pos.x += sin(flowTime + aOriginalPosition.y * 2.2) * flowScale;
          pos.y += cos(flowTime + aOriginalPosition.z * 2.2) * flowScale;
          pos.z += sin(flowTime + aOriginalPosition.x * 2.2) * flowScale;

          float dist = distance(pos, uHandPosition);

          // PINCH / IMPLODE effect
          float pinchRadius = 1.5;
          if (dist > 0.0001 && dist < pinchRadius) {
            float strength = (pinchRadius - dist) * 0.9 * uPinchStrength;
            vec3 dir = normalize(pos - uHandPosition);
            pos -= dir * strength;
          }

          // FIST / PULL effect
          float fistRadius = 1.3;
          if (dist < fistRadius) {
            float strength = 0.55 * uFistStrength;
            pos = mix(pos, uHandPosition, strength);
          }

          // OPEN / REPEL effect
          float openRadius = 0.95;
          if (dist > 0.0001 && dist < openRadius) {
            float strength = (openRadius - dist) * 0.75 * uOpenStrength;
            vec3 dir = normalize(pos - uHandPosition);
            pos += dir * strength;
          }

          // NEBULA VORTEX / SPREAD effect
          float vortexRadius = 2.4;
          if (dist > 0.0001 && dist < vortexRadius) {
            float swirl = (vortexRadius - dist) * (1.8 + 0.6 * sin(uTime * 0.6)) * uVortexStrength;
            pos = rotationMatrix(vec3(0.0, 1.0, 0.0), swirl) * (pos - uHandPosition) + uHandPosition;
          }

          // Interaction halo & chromatic glow (boosted by high frequencies)
          float interactionRange = 1.6;
          vIntensity = 1.0 - smoothstep(0.0, interactionRange, dist);
          float interactionSum = uPinchStrength + uFistStrength + uOpenStrength + uVortexStrength + uMorphStrength;
          vGlow = clamp(vIntensity * interactionSum + uAudioHigh * 0.9, 0.0, 1.5);

          // Entropy jitter (bass & open palm)
          float noise = uEntropy * 0.18 + uAudioBass * 0.12;
          pos.x += sin(uTime * 3.0 + aOriginalPosition.x * 40.0) * noise;
          pos.y += cos(uTime * 3.0 + aOriginalPosition.y * 40.0) * noise;
          pos.z += sin(uTime * 3.0 + aOriginalPosition.z * 40.0) * noise;

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          float size = (uPointSize + uAudioBass * 9.0) * (1.0 / max(-mvPosition.z, 0.25));
          gl_PointSize = clamp(size, 1.0, 24.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vGlow;
        varying float vIntensity;

        void main() {
          float dist = length(gl_PointCoord - vec2(0.5));
          if (dist > 0.5) discard;

          vec3 electricBlue = vec3(0.05, 0.72, 1.25);
          vec3 magenta = vec3(1.15, 0.25, 0.95);
          vec3 chromatic = mix(electricBlue, magenta, sin(vIntensity * 3.14159) * 0.5 + 0.5);

          vec3 finalColor = mix(vColor, chromatic, clamp(vGlow * 0.65, 0.0, 0.85));
          finalColor += vec3(1.0) * clamp(vGlow * 0.25, 0.0, 0.35);

          gl_FragColor = vec4(finalColor, 1.0);
        }
      `,
      vertexColors: true,
      transparent: false,
      blending: THREE.NormalBlending,
      depthWrite: true,
    });
  }, [pointCount]);

  // Dispose GPU resources on unmount or geometry/material swap
  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useEffect(() => {
    return () => {
      shaderMaterial.dispose();
    };
  }, [shaderMaterial]);

  // --- MULTI-BAND FFT AUDIO REACTIVITY (opt-in) ---
  const analyzerRef = useRef<AnalyserNode | null>(null);
  const audioDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  useEffect(() => {
    if (!audioEnabled) {
      analyzerRef.current = null;
      audioDataRef.current = null;
      audioCbRef.current?.('off');
      return;
    }

    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      audioCbRef.current?.('error', 'Microphone API unavailable in this browser.');
      return;
    }

    let cancelled = false;
    let context: AudioContext | null = null;
    let stream: MediaStream | null = null;

    const startAudio = async () => {
      audioCbRef.current?.('loading');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        context = new AudioCtx();
        const source = context.createMediaStreamSource(stream);
        const analyzer = context.createAnalyser();
        analyzer.fftSize = 256;
        analyzer.smoothingTimeConstant = 0.78;
        source.connect(analyzer);

        analyzerRef.current = analyzer;
        audioDataRef.current = new Uint8Array(new ArrayBuffer(analyzer.frequencyBinCount));
        audioCbRef.current?.('active');
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : 'Microphone permission denied.';
        console.warn('Audio interaction failed:', err);
        audioCbRef.current?.('error', message);
      }
    };

    void startAudio();

    return () => {
      cancelled = true;
      analyzerRef.current = null;
      audioDataRef.current = null;
      stream?.getTracks().forEach((track) => track.stop());
      if (context && context.state !== 'closed') {
        void context.close();
      }
    };
  }, [audioEnabled]);

  const originVec = useRef(new THREE.Vector3(0, 0, 0));

  useFrame(({ clock }) => {
    const points = pointsRef.current;
    if (!points) return;

    const material = points.material as THREE.ShaderMaterial;
    const uniforms = material.uniforms;
    const hand = handState.right;
    const gesture = gestureState.right;
    const globalGesture = gestureState.global;

    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uPointSize.value = pointSize;
    uniforms.uTotalPoints.value = pointCount;

    // Lerp hand position when tracking, or back toward origin in manual mode
    if (effectMode === 'AUTO' && hand.visible) {
      uniforms.uHandPosition.value.lerp(hand.position, 0.2);
    } else {
      uniforms.uHandPosition.value.lerp(originVec.current, 0.08);
    }

    // Multi-band FFT audio analysis (bass / mid / high)
    const analyzer = analyzerRef.current;
    const dataArray = audioDataRef.current;
    if (analyzer && dataArray) {
      analyzer.getByteFrequencyData(dataArray);
      const len = dataArray.length;
      const bassEnd = Math.max(1, Math.floor(len * 0.1));
      const midEnd = Math.max(bassEnd + 1, Math.floor(len * 0.4));

      let bassSum = 0;
      let midSum = 0;
      let highSum = 0;
      for (let i = 0; i < bassEnd; i++) bassSum += dataArray[i];
      for (let i = bassEnd; i < midEnd; i++) midSum += dataArray[i];
      for (let i = midEnd; i < len; i++) highSum += dataArray[i];

      const targetBass = bassSum / (bassEnd * 255);
      const targetMid = midSum / ((midEnd - bassEnd) * 255);
      const targetHigh = highSum / (Math.max(len - midEnd, 1) * 255);

      uniforms.uAudioBass.value += (targetBass - uniforms.uAudioBass.value) * 0.22;
      uniforms.uAudioMid.value += (targetMid - uniforms.uAudioMid.value) * 0.18;
      uniforms.uAudioHigh.value += (targetHigh - uniforms.uAudioHigh.value) * 0.22;
    } else {
      uniforms.uAudioBass.value *= 0.9;
      uniforms.uAudioMid.value *= 0.9;
      uniforms.uAudioHigh.value *= 0.9;
    }

    // Combine manual effect override with dual-hand gesture state
    const isAuto = effectMode === 'AUTO';
    const targetPinch =
      effectMode === 'IMPLODE' || (isAuto && hand.visible && gesture === 'PINCH') ? 1.0 : 0.0;
    const targetFist = effectMode === 'PULL' ? 1.0 : 0.0;
    const targetOpen =
      effectMode === 'REPEL' ||
      (isAuto && hand.visible && gesture === 'OPEN' && globalGesture !== 'SPREAD')
        ? 1.0
        : 0.0;
    const targetVortex =
      effectMode === 'VORTEX' || (isAuto && globalGesture === 'SPREAD') ? 1.0 : 0.0;
    const targetMorph =
      effectMode === 'SPHERE' || (isAuto && globalGesture === 'ORDER') ? 1.0 : 0.0;
    const targetEntropy =
      effectMode === 'REPEL' || (isAuto && hand.visible && gesture === 'OPEN') ? 0.35 : 0.0;

    const lerpSpeed = 0.09;
    uniforms.uPinchStrength.value += (targetPinch - uniforms.uPinchStrength.value) * lerpSpeed;
    uniforms.uFistStrength.value += (targetFist - uniforms.uFistStrength.value) * lerpSpeed;
    uniforms.uOpenStrength.value += (targetOpen - uniforms.uOpenStrength.value) * lerpSpeed;
    uniforms.uVortexStrength.value += (targetVortex - uniforms.uVortexStrength.value) * lerpSpeed;
    uniforms.uMorphStrength.value += (targetMorph - uniforms.uMorphStrength.value) * lerpSpeed;
    uniforms.uEntropy.value += (targetEntropy - uniforms.uEntropy.value) * lerpSpeed;
  });

  return <points ref={pointsRef} geometry={geometry} material={shaderMaterial} />;
}
