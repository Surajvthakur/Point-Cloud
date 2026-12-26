'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { handState } from '@/app/lib/handstate';
import { gestureState } from '../lib/gestureState';
import { loadPointCloudGeometry } from '../lib/loadPointCloud';

export type EffectMode = 'AUTO' | 'IMPLODE' | 'PULL' | 'REPEL' | 'VORTEX';
export type MorphTarget = 'NONE' | 'SPHERE' | 'TORUS' | 'HELIX' | 'WAVE';
export type AudioStatus = 'off' | 'loading' | 'active' | 'error';

type PointCloudProps = {
  url: string;
  fileName: string;
  pointSize?: number;
  audioEnabled?: boolean;
  effectMode?: EffectMode;
  morphTarget?: MorphTarget;
  glowEnabled?: boolean;
  onPointCount?: (count: number) => void;
  onLoadingChange?: (loading: boolean) => void;
  onAudioStatusChange?: (status: AudioStatus, message?: string) => void;
};

const TARGET_RADIUS = 1.25;

const MORPH_INDEX: Record<MorphTarget, number> = {
  NONE: 0,
  SPHERE: 1,
  TORUS: 2,
  HELIX: 3,
  WAVE: 4,
};

function prepareGeometry(raw: THREE.BufferGeometry): {
  geometry: THREE.BufferGeometry;
  pointCount: number;
} {
  raw.center();
  raw.computeBoundingSphere();

  const radius = raw.boundingSphere?.radius ?? 0;
  if (radius > 1e-6) {
    const scale = TARGET_RADIUS / radius;
    raw.scale(scale, scale, scale);
    raw.computeBoundingSphere();
  }

  const posAttr = raw.attributes.position;
  const count = posAttr.count;
  const posArray = posAttr.array as Float32Array;
  const originalPositions = new Float32Array(posArray);

  raw.setAttribute('aOriginalPosition', new THREE.BufferAttribute(originalPositions, 3));

  const indices = new Float32Array(count);
  for (let i = 0; i < count; i++) indices[i] = i;
  raw.setAttribute('aIndex', new THREE.BufferAttribute(indices, 1));

  // Synthesize a clean vertical gradient if the source file has no vertex colors
  if (!raw.attributes.color) {
    raw.computeBoundingBox();
    const box = raw.boundingBox!;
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
    raw.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  if (!raw.attributes.normal) {
    raw.computeVertexNormals();
  }

  return { geometry: raw, pointCount: count };
}

export default function PointCloud({
  url,
  fileName,
  pointSize = 6.0,
  audioEnabled = false,
  effectMode = 'AUTO',
  morphTarget = 'NONE',
  glowEnabled = false,
  onPointCount,
  onLoadingChange,
  onAudioStatusChange,
}: PointCloudProps) {
  const pointsRef = useRef<THREE.Points>(null);
  const [loaded, setLoaded] = useState<{
    geometry: THREE.BufferGeometry;
    pointCount: number;
  } | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);

  const audioCbRef = useRef(onAudioStatusChange);
  const loadingCbRef = useRef(onLoadingChange);
  const countCbRef = useRef(onPointCount);

  useEffect(() => {
    audioCbRef.current = onAudioStatusChange;
    loadingCbRef.current = onLoadingChange;
    countCbRef.current = onPointCount;
  }, [onAudioStatusChange, onLoadingChange, onPointCount]);

  // Rethrow during render so the parent ErrorBoundary handles parse/load errors cleanly
  if (loadError) {
    throw loadError;
  }

  // Load any supported format (.ply, .pcd, .xyz, .obj) with cancellation and disposal
  useEffect(() => {
    let cancelled = false;
    let activeGeometry: THREE.BufferGeometry | null = null;

    loadingCbRef.current?.(true);

    loadPointCloudGeometry(url, fileName)
      .then((raw) => {
        if (cancelled) {
          raw.dispose();
          return;
        }
        const prepared = prepareGeometry(raw);
        activeGeometry = prepared.geometry;
        setLoadError(null);
        setLoaded(prepared);
        countCbRef.current?.(prepared.pointCount);
        loadingCbRef.current?.(false);
      })
      .catch((err) => {
        if (cancelled) return;
        loadingCbRef.current?.(false);
        setLoadError(
          err instanceof Error ? err : new Error('Failed to parse point cloud file.'),
        );
      });

    return () => {
      cancelled = true;
      activeGeometry?.dispose();
    };
  }, [url, fileName]);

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
        uMorphType: { value: 1 },
        uAudioBass: { value: 0 },
        uAudioMid: { value: 0 },
        uAudioHigh: { value: 0 },
        uTotalPoints: { value: 1 },
        uEntropy: { value: 0 },
        uGlowMode: { value: glowEnabled ? 1.0 : 0.0 },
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
        uniform float uMorphType;
        uniform float uAudioBass;
        uniform float uAudioMid;
        uniform float uAudioHigh;
        uniform float uTotalPoints;
        uniform float uEntropy;
        uniform float uGlowMode;

        attribute vec3 aOriginalPosition;
        attribute float aIndex;
        varying vec3 vColor;
        varying float vGlow;
        varying float vIntensity;

        const float PI = 3.14159265;
        const float TAU = 6.28318530;

        // Compact 3D Simplex Noise (Ashima Arts)
        vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
        vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

        float snoise(vec3 v) {
          const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
          const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
          vec3 i = floor(v + dot(v, C.yyy));
          vec3 x0 = v - i + dot(i, C.xxx);
          vec3 g = step(x0.yzx, x0.xyz);
          vec3 l = 1.0 - g;
          vec3 i1 = min(g.xyz, l.zxy);
          vec3 i2 = max(g.xyz, l.zxy);
          vec3 x1 = x0 - i1 + C.xxx;
          vec3 x2 = x0 - i2 + C.yyy;
          vec3 x3 = x0 - D.yyy;
          i = mod(i, 289.0);
          vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));
          float n_ = 1.0 / 7.0;
          vec3 ns = n_ * D.wyz - D.xzx;
          vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
          vec4 x_ = floor(j * ns.z);
          vec4 y_ = floor(j - 7.0 * x_);
          vec4 x = x_ * ns.x + ns.yyyy;
          vec4 y = y_ * ns.x + ns.yyyy;
          vec4 h = 1.0 - abs(x) - abs(y);
          vec4 b0 = vec4(x.xy, y.xy);
          vec4 b1 = vec4(x.zw, y.zw);
          vec4 s0 = floor(b0) * 2.0 + 1.0;
          vec4 s1 = floor(b1) * 2.0 + 1.0;
          vec4 sh = -step(h, vec4(0.0));
          vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
          vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
          vec3 p0 = vec3(a0.xy, h.x);
          vec3 p1 = vec3(a0.zw, h.y);
          vec3 p2 = vec3(a1.xy, h.z);
          vec3 p3 = vec3(a1.zw, h.w);
          vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
          p0 *= norm.x;
          p1 *= norm.y;
          p2 *= norm.z;
          p3 *= norm.w;
          vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
          m = m * m;
          return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
        }

        // Divergence-free curl-like flow field
        vec3 curlFlow(vec3 p) {
          float n1 = snoise(p);
          float n2 = snoise(p + vec3(31.4, 47.2, 19.7));
          float n3 = snoise(p + vec3(73.1, 13.8, 59.3));
          return vec3(n2 - n3, n3 - n1, n1 - n2);
        }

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

        vec3 getMorphTarget(float tNorm, float idx) {
          if (uMorphType < 1.5) {
            // 1: Fibonacci Sphere
            float phi = acos(clamp(1.0 - 2.0 * tNorm, -1.0, 1.0));
            float theta = TAU * idx * 0.61803398;
            return vec3(sin(phi) * cos(theta), sin(phi) * sin(theta), cos(phi)) * 0.9;
          } else if (uMorphType < 2.5) {
            // 2: Torus
            float u = fract(idx * 0.61803398) * TAU;
            float v = tNorm * TAU * 48.0;
            float R = 0.78;
            float r = 0.28;
            return vec3((R + r * cos(v)) * cos(u), r * sin(v), (R + r * cos(v)) * sin(u));
          } else if (uMorphType < 3.5) {
            // 3: Double Helix
            float strand = mod(idx, 2.0) * PI;
            float angle = tNorm * TAU * 5.0 + strand + uTime * 0.25;
            float y = (tNorm - 0.5) * 1.9;
            float rad = 0.52 + 0.06 * sin(idx * 0.37);
            return vec3(cos(angle) * rad, y, sin(angle) * rad);
          } else {
            // 4: Animated Wave Plane
            float grid = max(floor(sqrt(max(uTotalPoints, 1.0))), 1.0);
            float gx = mod(idx, grid) / grid - 0.5;
            float gz = floor(idx / grid) / grid - 0.5;
            float wx = gx * 2.2;
            float wz = gz * 2.2;
            float wy = sin(wx * 3.5 + uTime * 1.6) * cos(wz * 3.5 + uTime * 1.2) * 0.22;
            return vec3(wx, wy, wz);
          }
        }

        void main() {
          vColor = color;
          vec3 pos = aOriginalPosition;

          float tNorm = aIndex / max(uTotalPoints, 1.0);
          if (uMorphStrength > 0.001) {
            vec3 targetPos = getMorphTarget(tNorm, aIndex);
            pos = mix(pos, targetPos, uMorphStrength);
          }

          // --- FLUID CURL-NOISE FLOW (driven by mid frequencies) ---
          vec3 flowSample = pos * 1.15 + vec3(uTime * 0.14, uTime * 0.1, -uTime * 0.12);
          float flowAmp = 0.025 + uAudioMid * 0.16;
          pos += curlFlow(flowSample) * flowAmp;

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
          float noise = uEntropy * 0.16 + uAudioBass * 0.1;
          pos.x += sin(uTime * 3.0 + aOriginalPosition.x * 40.0) * noise;
          pos.y += cos(uTime * 3.0 + aOriginalPosition.y * 40.0) * noise;
          pos.z += sin(uTime * 3.0 + aOriginalPosition.z * 40.0) * noise;

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          float glowSizeBoost = mix(1.0, 1.55, uGlowMode);
          float size = (uPointSize * glowSizeBoost + uAudioBass * 9.0) * (1.0 / max(-mvPosition.z, 0.25));
          gl_PointSize = clamp(size, 1.0, 28.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uGlowMode;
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

          if (uGlowMode > 0.5) {
            float halo = exp(-dist * dist * 16.0);
            float core = smoothstep(0.32, 0.0, dist);
            float alpha = clamp(halo * 0.65 + core * 0.55, 0.0, 1.0);
            gl_FragColor = vec4(finalColor * (0.85 + core * 0.55), alpha);
          } else {
            gl_FragColor = vec4(finalColor, 1.0);
          }
        }
      `,
      vertexColors: true,
      transparent: glowEnabled,
      blending: glowEnabled ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !glowEnabled,
    });
  }, [glowEnabled]);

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
    if (!points || !loaded) return;

    const material = points.material as THREE.ShaderMaterial;
    const uniforms = material.uniforms;
    const hand = handState.right;
    const gesture = gestureState.right;
    const globalGesture = gestureState.global;

    uniforms.uTime.value = clock.elapsedTime;
    uniforms.uPointSize.value = pointSize;
    uniforms.uTotalPoints.value = loaded.pointCount;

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
    const targetEntropy =
      effectMode === 'REPEL' || (isAuto && hand.visible && gesture === 'OPEN') ? 0.35 : 0.0;

    // Morph target: explicit HUD selection overrides gesture ORDER; otherwise right fist -> Sphere
    const activeMorph: MorphTarget =
      morphTarget !== 'NONE'
        ? morphTarget
        : isAuto && globalGesture === 'ORDER'
          ? 'SPHERE'
          : 'NONE';
    const targetMorph = activeMorph !== 'NONE' ? 1.0 : 0.0;
    if (activeMorph !== 'NONE') {
      uniforms.uMorphType.value = MORPH_INDEX[activeMorph];
    }

    const lerpSpeed = 0.09;
    uniforms.uPinchStrength.value += (targetPinch - uniforms.uPinchStrength.value) * lerpSpeed;
    uniforms.uFistStrength.value += (targetFist - uniforms.uFistStrength.value) * lerpSpeed;
    uniforms.uOpenStrength.value += (targetOpen - uniforms.uOpenStrength.value) * lerpSpeed;
    uniforms.uVortexStrength.value += (targetVortex - uniforms.uVortexStrength.value) * lerpSpeed;
    uniforms.uMorphStrength.value += (targetMorph - uniforms.uMorphStrength.value) * lerpSpeed;
    uniforms.uEntropy.value += (targetEntropy - uniforms.uEntropy.value) * lerpSpeed;
  });

  if (!loaded) return null;

  return <points ref={pointsRef} geometry={loaded.geometry} material={shaderMaterial} />;
}
