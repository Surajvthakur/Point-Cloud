'use client';

import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { handState } from '@/app/lib/handstate';
import { gestureState } from '@/app/lib/gestureState';
import * as THREE from 'three';

export default function HandOrbitController() {
  const { camera } = useThree();
  const prevPosition = useRef(new THREE.Vector2());
  const isFirstFrame = useRef(true);

  const spherical = useRef(new THREE.Spherical(3, Math.PI / 2, 0));
  const target = useRef(new THREE.Vector3(0, 0, 0));
  const desiredPos = useRef(new THREE.Vector3());

  useFrame(() => {
    const left = handState.left;

    // Only control orbit when left hand is visible so mouse OrbitControls stays responsive
    if (!left.visible) {
      isFirstFrame.current = true;
      return;
    }

    const currentX = left.position.x;
    const currentY = left.position.y;

    // Sync spherical coords with the current camera position on hand entry to prevent snapping
    if (isFirstFrame.current) {
      spherical.current.setFromVector3(
        desiredPos.current.copy(camera.position).sub(target.current),
      );
      prevPosition.current.set(currentX, currentY);
      isFirstFrame.current = false;
      return;
    }

    const deltaX = currentX - prevPosition.current.x;
    const deltaY = currentY - prevPosition.current.y;
    const rotationSpeed = 2.0;

    spherical.current.theta -= deltaX * rotationSpeed;
    spherical.current.phi = THREE.MathUtils.clamp(
      spherical.current.phi + deltaY * rotationSpeed,
      0.1,
      Math.PI - 0.1,
    );

    if (gestureState.left === 'PINCH') {
      spherical.current.radius = THREE.MathUtils.clamp(
        spherical.current.radius + 0.05,
        1.0,
        10.0,
      );
    } else if (gestureState.left === 'FIST') {
      spherical.current.radius = THREE.MathUtils.clamp(
        spherical.current.radius - 0.05,
        1.0,
        10.0,
      );
    }

    desiredPos.current.setFromSpherical(spherical.current).add(target.current);
    camera.position.lerp(desiredPos.current, 0.12);
    camera.lookAt(target.current);

    prevPosition.current.set(currentX, currentY);
  });

  return null;
}
