import { Gesture } from './gestureState';

export type HandLandmark = {
  x: number;
  y: number;
  z: number;
};

function dist2D(a: HandLandmark, b: HandLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Scale-invariant gesture detection.
 * Distances are normalized by palm length (wrist -> middle MCP)
 * so thresholds stay consistent regardless of camera distance.
 */
export function detectGesture(landmarks: HandLandmark[]): Gesture {
  if (!landmarks || landmarks.length < 21) return 'NONE';

  const wrist = landmarks[0];
  const thumbTip = landmarks[4];
  const indexMCP = landmarks[5];
  const indexTip = landmarks[8];
  const middleMCP = landmarks[9];
  const middleTip = landmarks[12];
  const ringTip = landmarks[16];
  const pinkyTip = landmarks[20];

  const palmSize = Math.max(dist2D(wrist, middleMCP), 0.001);

  // Pinch: thumb tip close to index tip relative to palm size
  const pinchRatio = dist2D(thumbTip, indexTip) / palmSize;
  if (pinchRatio < 0.35) return 'PINCH';

  // Average fingertip distance from wrist relative to palm size
  const avgFingerRatio =
    (dist2D(indexTip, wrist) +
      dist2D(middleTip, wrist) +
      dist2D(ringTip, wrist) +
      dist2D(pinkyTip, wrist)) /
    (4 * palmSize);

  // Fist: fingertips curled close to palm
  if (avgFingerRatio < 1.15) return 'FIST';

  // Open palm: fingertips extended well past knuckles
  const knuckleRatio =
    (dist2D(indexMCP, wrist) + dist2D(middleMCP, wrist)) / (2 * palmSize);
  if (avgFingerRatio > Math.max(1.75, knuckleRatio * 1.65)) return 'OPEN';

  return 'NONE';
}

/**
 * Lightweight majority-vote temporal smoother to eliminate per-frame flicker.
 */
export function createGestureSmoother(windowSize = 5) {
  const history: Gesture[] = [];

  return {
    push(gesture: Gesture): Gesture {
      history.push(gesture);
      if (history.length > windowSize) history.shift();

      const counts = new Map<Gesture, number>();
      let best: Gesture = gesture;
      let bestCount = 0;

      for (const g of history) {
        const next = (counts.get(g) ?? 0) + 1;
        counts.set(g, next);
        if (next > bestCount) {
          best = g;
          bestCount = next;
        }
      }

      return best;
    },
    reset() {
      history.length = 0;
    },
  };
}
