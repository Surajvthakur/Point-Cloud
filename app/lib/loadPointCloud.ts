import * as THREE from 'three';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { PCDLoader } from 'three/addons/loaders/PCDLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

export const SUPPORTED_EXTENSIONS = ['.ply', '.pcd', '.xyz', '.obj'] as const;
export const SUPPORTED_ACCEPT = SUPPORTED_EXTENSIONS.join(',');

export function getFileExtension(fileNameOrUrl: string): string {
  const clean = fileNameOrUrl.split('?')[0].split('#')[0].toLowerCase();
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot) : '';
}

export function isSupportedPointCloudFile(fileName: string): boolean {
  const ext = getFileExtension(fileName);
  return (SUPPORTED_EXTENSIONS as readonly string[]).includes(ext);
}

function parseXYZ(text: string): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  let hasColor = false;
  let maxColor = 0;

  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;

    const parts = line.split(/[\s,;]+/);
    if (parts.length < 3) continue;

    const x = Number(parts[0]);
    const y = Number(parts[1]);
    const z = Number(parts[2]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;

    positions.push(x, y, z);

    if (parts.length >= 6) {
      const r = Number(parts[3]);
      const g = Number(parts[4]);
      const b = Number(parts[5]);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        hasColor = true;
        if (r > maxColor) maxColor = r;
        if (g > maxColor) maxColor = g;
        if (b > maxColor) maxColor = b;
        colors.push(r, g, b);
      } else {
        colors.push(1, 1, 1);
      }
    }
  }

  const pointCount = positions.length / 3;
  if (pointCount === 0) {
    throw new Error('No valid XYZ points found in file.');
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));

  if (hasColor && colors.length === positions.length) {
    const scale = maxColor > 1.001 ? 1 / 255 : 1;
    if (scale !== 1) {
      for (let i = 0; i < colors.length; i++) {
        colors[i] = THREE.MathUtils.clamp(colors[i] * scale, 0, 1);
      }
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }

  return geometry;
}

function extractOBJGeometry(group: THREE.Group): THREE.BufferGeometry {
  group.updateMatrixWorld(true);

  const chunks: Array<{ pos: Float32Array; col: Float32Array | null }> = [];
  let totalVertices = 0;
  let allHaveColors = true;
  const v = new THREE.Vector3();

  group.traverse((child) => {
    const candidate = child as THREE.Mesh | THREE.Points | THREE.Line;
    const geom = candidate.geometry as THREE.BufferGeometry | undefined;
    const posAttr = geom?.attributes?.position;
    if (!geom || !posAttr || posAttr.count === 0) return;

    const count = posAttr.count;
    const worldPos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(child.matrixWorld);
      worldPos[i * 3] = v.x;
      worldPos[i * 3 + 1] = v.y;
      worldPos[i * 3 + 2] = v.z;
    }

    const colAttr = geom.attributes.color;
    let colCopy: Float32Array | null = null;
    if (colAttr && colAttr.count === count) {
      colCopy = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        colCopy[i * 3] = colAttr.getX(i);
        colCopy[i * 3 + 1] = colAttr.getY(i);
        colCopy[i * 3 + 2] = colAttr.getZ(i);
      }
    } else {
      allHaveColors = false;
    }

    chunks.push({ pos: worldPos, col: colCopy });
    totalVertices += count;
    geom.dispose();
    const mat = candidate.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });

  if (totalVertices === 0) {
    throw new Error('No vertices found in OBJ file.');
  }

  const mergedPos = new Float32Array(totalVertices * 3);
  const mergedCol = allHaveColors ? new Float32Array(totalVertices * 3) : null;
  let offset = 0;

  for (const chunk of chunks) {
    mergedPos.set(chunk.pos, offset);
    if (mergedCol && chunk.col) {
      mergedCol.set(chunk.col, offset);
    }
    offset += chunk.pos.length;
  }

  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
  if (mergedCol) {
    result.setAttribute('color', new THREE.BufferAttribute(mergedCol, 3));
  }
  return result;
}

export async function loadPointCloudGeometry(
  url: string,
  fileName: string,
): Promise<THREE.BufferGeometry> {
  const ext = getFileExtension(fileName) || getFileExtension(url);

  switch (ext) {
    case '.ply': {
      const loader = new PLYLoader();
      return loader.loadAsync(url);
    }
    case '.pcd': {
      const loader = new PCDLoader();
      const points = await loader.loadAsync(url);
      const geom = points.geometry;
      if (Array.isArray(points.material)) {
        points.material.forEach((m) => m.dispose());
      } else {
        points.material.dispose();
      }
      return geom;
    }
    case '.obj': {
      const loader = new OBJLoader();
      const group = await loader.loadAsync(url);
      return extractOBJGeometry(group);
    }
    case '.xyz': {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Failed to fetch XYZ file (HTTP ${res.status}).`);
      }
      const text = await res.text();
      return parseXYZ(text);
    }
    default:
      throw new Error(
        `Unsupported file format "${ext || 'unknown'}". Supported: ${SUPPORTED_EXTENSIONS.join(', ')}`,
      );
  }
}
