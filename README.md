# Point Cloud Studio

An interactive real-time 3D point-cloud visualizer built with **Next.js 16**, **React 19**, **Three.js / React Three Fiber**, **custom GLSL shaders**, **MediaPipe Hands**, and **Web Audio FFT**.

Ships with a default 98,890-vertex colorized peony scan (`public/models/peony_ed_vc.ply`) and supports drag-and-drop uploads across **`.ply`, `.pcd`, `.xyz`, and `.obj`** formats — with full manual controls so it works smoothly even without a webcam or microphone.

---

## Features

- **Custom GLSL Shader Pipeline**
  - 3D **Simplex curl-like noise** field for organic, fluid particle motion
  - Real-time GPU **morph targets**: **Original**, **Fibonacci Sphere**, **Torus**, **Double Helix**, and animated **Wave Plane**
  - Interactive force fields: **Implode**, **Pull**, **Repel**, and **Vortex Spread**
  - Optional **Additive Soft Glow** mode (pure shader halo — zero post-processing overhead)
  - Chromatic electric-blue ↔ magenta interaction shading
- **Multi-Format Point Cloud Loader**
  - Supports **`.ply`**, **`.pcd`**, **`.xyz`** (auto-detects `0–1` and `0–255` RGB), and **`.obj`** (world-space vertex extraction)
  - Automatic centering and bounding-sphere normalization so any scan fits the camera and hand-interaction radii
  - Automatic vertical gradient color fallback for geometry-only scans
  - Drag-and-drop anywhere on the canvas + one-click **Reset** to default model
- **Scale-Invariant Dual-Hand Control (Opt-in)**
  - MediaPipe Hands tracking with distances normalized by palm length (consistent across camera distances)
  - 5-frame majority-vote gesture smoothing to prevent per-frame flicker
  - Smooth spherical coordinate sync so left-hand orbiting never fights mouse `OrbitControls`
- **3-Band FFT Audio Reactivity (Opt-in)**
  - **Bass** (0–10%) → particle pulse size & subtle entropy
  - **Mids** (10–40%) → curl-noise flow amplitude
  - **Highs** (40–100%) → chromatic glow intensity
- **Glassmorphic HUD & Stability**
  - Live model name, vertex count, and throttled FPS readout
  - Collapsible **Controls** drawer (Force Field, Morph Shape, Point Size slider, gesture cheat-sheet)
  - Proper GPU buffer/material disposal, microphone/camera stream teardown, blob URL revocation, and an `ErrorBoundary` for malformed files

---

## Architecture

```mermaid
flowchart LR
  Input["File Upload / Drag & Drop<br/>(.ply · .pcd · .xyz · .obj)"] --> Loader["loadPointCloud.ts<br/>Normalize + Fallback Colors"]
  Cam["Webcam (Opt-in)"] --> MP["HandTracker.tsx<br/>MediaPipe Hands"]
  MP --> Detect["detectGesture.ts<br/>Scale-Invariant + Smoother"]
  Detect --> State["handState / gestureState"]
  Mic["Microphone (Opt-in)"] --> FFT["Web Audio AnalyserNode<br/>Bass / Mid / High Bands"]
  Loader --> PC["PointCloud.tsx<br/>GLSL Vertex & Fragment Shaders"]
  State --> PC
  State --> Orbit["HandOrbitController.tsx<br/>Spherical Camera Sync"]
  FFT --> PC
  PC --> Canvas["Three.js / R3F Canvas"]
  Orbit --> Canvas
  HUD["Hud.tsx<br/>Controls · FPS · Gestures"] <--> PC
```

---

## Supported 3D Formats

| Format | Loader / Parser | Color Support |
| --- | --- | --- |
| `.ply` | Three.js `PLYLoader` | Vertex colors (RGB/RGBA) or gradient fallback |
| `.pcd` | Three.js `PCDLoader` | Point colors or gradient fallback |
| `.xyz` | Custom ASCII parser (`x y z [r g b]`) | Auto-detects `0–1` or `0–255` RGB |
| `.obj` | Three.js `OBJLoader` (vertex extraction) | Vertex colors or gradient fallback |

---

## Hand Gesture Controls

Click **Hand Tracking** in the top-right bar to enable webcam control (camera preview appears bottom-right).

| Hand | Gesture | Action |
| --- | --- | --- |
| **Left** (Cyan sphere) | Move hand | Orbit camera around model |
| **Left** | Pinch | Zoom out |
| **Left** | Fist | Zoom in |
| **Right** (Magenta sphere) | Pinch | Implode particles toward hand |
| **Right** | Open palm | Repel particles away + entropy |
| **Right** | Fist | Morph into Fibonacci Sphere (`ORDER`) |
| **Both hands** | Open palms | Global Nebula Vortex (`SPREAD`) |

No webcam? Open **Controls** in the top-right to trigger every force field, morph target, glow mode, and point size directly with the mouse.

---

## Getting Started

```bash
cd my-app
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js dev server (Turbopack) |
| `npm run build` | Production build |
| `npm run start` | Serve production build |
| `npm run lint` | Run ESLint |

---

## Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack), React 19, TypeScript 5
- **3D & Shaders**: Three.js, React Three Fiber v9, Drei v10, custom GLSL (3D Simplex curl flow, multi-target morphing)
- **Computer Vision**: MediaPipe Hands + Camera Utils (lazy-loaded client-side)
- **Audio**: Web Audio API (`AnalyserNode`, 3-band FFT)
- **Styling**: Tailwind CSS v4

---

## Deployment

Deploy directly on [Vercel](https://vercel.com/) with **Root Directory** set to `my-app` (default `npm install` and `npm run build` work out of the box).
