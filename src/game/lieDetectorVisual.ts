import * as THREE from 'three';
import type { LieDetectorState } from './types';

export interface LieDetectorVisual {
  group: THREE.Group;
  blueButtonInteractMeshes: THREE.Mesh[];
  triggerPressAnim: () => void;
  update: (
    state: LieDetectorState | null,
    dt: number,
    elapsed: number,
    nowEpoch: number,
    hoveredBlueButton: boolean
  ) => void;
  dispose: () => void;
}

export function createLieDetectorVisual(): LieDetectorVisual {
  const root = new THREE.Group();
  root.visible = false;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const addMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0
  ): THREE.Mesh => {
    const m = new THREE.Mesh(track(geo), track(mat));
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Materials
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.42, metalness: 0.68 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.5, metalness: 0.72 });
  const walnutMat = new THREE.MeshStandardMaterial({ color: 0x4a2e1d, roughness: 0.58, metalness: 0.08 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a24c, roughness: 0.28, metalness: 0.85 });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.65,
    roughness: 0.18,
  });
  const blueButtonMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.7,
    roughness: 0.22,
    metalness: 0.15,
  });

  // Dynamic CRT Monitor Canvas
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 512;
  screenCanvas.height = 320;
  const screenTex = track(new THREE.CanvasTexture(screenCanvas));
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex });

  // Standing Cart (visible only when onDesk === false, lifts machine base from y=0 to y=0.80)
  const cartGroup = new THREE.Group();
  root.add(cartGroup);
  addMesh(cartGroup, new THREE.BoxGeometry(0.92, 0.06, 0.52), walnutMat, 0.1, 0.77, 0);
  addMesh(cartGroup, new THREE.BoxGeometry(0.86, 0.04, 0.46), darkMetalMat, 0.1, 0.26, 0);
  for (const lx of [-0.3, 0.5]) {
    for (const lz of [-0.2, 0.2]) {
      addMesh(cartGroup, new THREE.CylinderGeometry(0.024, 0.024, 0.75, 10), steelMat, lx, 0.375, lz);
      addMesh(cartGroup, new THREE.CylinderGeometry(0.036, 0.036, 0.035, 12), darkMetalMat, lx, 0.025, lz);
    }
  }

  // Unit Group sits either at y=0 (when onDesk === true) or y=0.80 (on cart)
  const unitGroup = new THREE.Group();
  root.add(unitGroup);

  // Main CRT Polygraph Monitor Box (centered slightly left at x = -0.06)
  addMesh(unitGroup, new THREE.BoxGeometry(0.5, 0.36, 0.32), steelMat, -0.06, 0.18, 0);
  addMesh(unitGroup, new THREE.BoxGeometry(0.52, 0.035, 0.34), darkMetalMat, -0.06, 0.018, 0);

  // Recessed CRT Bezel & Glowing Live Monitor Screen facing +Z
  addMesh(unitGroup, new THREE.BoxGeometry(0.44, 0.28, 0.03), darkMetalMat, -0.06, 0.2, 0.155);
  const screenPlane = addMesh(unitGroup, new THREE.PlaneGeometry(0.4, 0.24), screenMat, -0.06, 0.2, 0.172);
  screenPlane.castShadow = false;

  // Sensor dial & paper needle tray protruding slightly from base
  addMesh(unitGroup, new THREE.BoxGeometry(0.28, 0.025, 0.12), brassMat, -0.06, 0.045, 0.21);

  // Top Beacon Light Dome
  addMesh(unitGroup, new THREE.CylinderGeometry(0.052, 0.06, 0.035, 16), darkMetalMat, -0.06, 0.375, 0);
  const beaconMesh = addMesh(unitGroup, new THREE.SphereGeometry(0.048, 16, 12), beaconMat, -0.06, 0.405, 0);

  // Physical BLUE BUTTON Box right next to the machine on the desk/cart (x = 0.34, z = 0.08)
  const blueBase = addMesh(unitGroup, new THREE.BoxGeometry(0.2, 0.065, 0.2), darkMetalMat, 0.34, 0.032, 0.08);
  blueBase.userData.interactable = 'blue_button';

  const blueRing = addMesh(unitGroup, new THREE.CylinderGeometry(0.072, 0.078, 0.025, 20), brassMat, 0.34, 0.075, 0.08);
  blueRing.userData.interactable = 'blue_button';

  const blueCap = addMesh(unitGroup, new THREE.CylinderGeometry(0.058, 0.062, 0.045, 22), blueButtonMat, 0.34, 0.1, 0.08);
  blueCap.userData.interactable = 'blue_button';

  // Cable connecting Blue Button to Polygraph Machine
  const cable = addMesh(unitGroup, new THREE.BoxGeometry(0.14, 0.016, 0.024), darkMetalMat, 0.2, 0.012, 0.08);
  cable.castShadow = false;

  const blueButtonInteractMeshes = [blueBase, blueRing, blueCap];

  // Waveform rolling buffer (0..1 amplitude samples)
  const waveSamples = new Float32Array(72);
  let pressTimer = 0;
  let lastDrawTime = 0;

  const drawMonitor = (state: LieDetectorState, elapsed: number, nowEpoch: number) => {
    const ctx = screenCanvas.getContext('2d');
    if (!ctx) return;
    const W = screenCanvas.width;
    const H = screenCanvas.height;

    const isTesting = state.testingUntil > nowEpoch;
    const res = isTesting ? null : state.result;

    // Background CRT gradient
    ctx.fillStyle =
      res === 'truth' ? '#041f12' : res === 'lie' ? '#260608' : '#061519';
    ctx.fillRect(0, 0, W, H);

    // Subtle oscilloscope grid
    ctx.strokeStyle =
      res === 'truth'
        ? 'rgba(34, 197, 94, 0.18)'
        : res === 'lie'
          ? 'rgba(239, 68, 68, 0.2)'
          : 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= W; gx += 32) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }
    for (let gy = 0; gy <= H; gy += 32) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
      ctx.stroke();
    }

    // Top bar
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 0, W, 46);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`POLYGRAPH · ${state.targetName.slice(0, 18).toUpperCase()}`, 16, 30);

    // Advance waveform
    for (let i = 0; i < waveSamples.length - 1; i++) {
      waveSamples[i] = waveSamples[i + 1];
    }
    let nextSample = 0;
    if (isTesting) {
      nextSample = (Math.sin(elapsed * 42) * 0.5 + (Math.random() - 0.5) * 1.45) * 0.95;
    } else if (res === 'lie') {
      nextSample = (Math.sin(elapsed * 28) * 0.4 + (Math.random() - 0.5) * 1.25) * 0.9;
    } else if (res === 'truth') {
      const beat = Math.sin(elapsed * 5.2);
      nextSample = Math.abs(beat) > 0.92 ? Math.sign(beat) * 0.55 : Math.sin(elapsed * 4) * 0.12;
    } else {
      nextSample = Math.sin(elapsed * 3.5) * 0.08 + (Math.sin(elapsed * 11) > 0.95 ? 0.32 : 0);
    }
    waveSamples[waveSamples.length - 1] = nextSample;

    // Draw dual polygraph traces
    const drawWave = (baseY: number, scaleY: number, color: string, phaseShift: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      for (let i = 0; i < waveSamples.length; i++) {
        const x = (i / (waveSamples.length - 1)) * (W - 24) + 12;
        const val = waveSamples[(i + phaseShift) % waveSamples.length];
        const y = baseY - val * scaleY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    const mainColor =
      res === 'truth' ? '#4ade80' : res === 'lie' ? '#f87171' : '#38bdf8';
    drawWave(124, 48, mainColor, 0);
    drawWave(188, 28, res === 'lie' ? '#fb923c' : '#a7f3d0', 11);

    // Result Banner
    ctx.textAlign = 'center';
    if (isTesting) {
      const blink = Math.floor(elapsed * 8) % 2 === 0;
      ctx.fillStyle = blink ? '#facc15' : '#38bdf8';
      ctx.font = '900 48px system-ui, sans-serif';
      ctx.fillText('ANALYZING...', W / 2, 282);
    } else if (res === 'truth') {
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(36, 224, W - 72, 74);
      ctx.fillStyle = '#03150a';
      ctx.font = '900 54px system-ui, sans-serif';
      ctx.fillText('TRUTH ✓', W / 2, 279);
    } else if (res === 'lie') {
      const flash = Math.floor(elapsed * 10) % 2 === 0;
      ctx.fillStyle = flash ? '#ef4444' : '#b91c1c';
      ctx.fillRect(36, 224, W - 72, 74);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 54px system-ui, sans-serif';
      ctx.fillText('LIE! ✕', W / 2, 279);
    } else {
      ctx.fillStyle = '#93c5fd';
      ctx.font = 'bold 28px system-ui, sans-serif';
      ctx.fillText('PRESS BLUE BUTTON', W / 2, 274);
    }

    screenTex.needsUpdate = true;
  };

  return {
    group: root,
    blueButtonInteractMeshes,
    triggerPressAnim: () => {
      pressTimer = 0.42;
    },
    update: (state, dt, elapsed, nowEpoch, hoveredBlueButton) => {
      if (!state || !state.active) {
        root.visible = false;
        return;
      }
      root.visible = true;
      root.position.set(state.x, state.y, state.z);
      root.rotation.y = state.yaw;

      cartGroup.visible = !state.onDesk;
      unitGroup.position.y = state.onDesk ? 0 : 0.8;

      if (pressTimer > 0) {
        pressTimer = Math.max(0, pressTimer - dt);
      }
      const pressed = pressTimer > 0.16;
      blueCap.position.y = THREE.MathUtils.damp(blueCap.position.y, pressed ? 0.072 : 0.1, 22, dt);
      blueButtonMat.emissiveIntensity = THREE.MathUtils.damp(
        blueButtonMat.emissiveIntensity,
        pressed ? 1.7 : hoveredBlueButton ? 1.25 : 0.65,
        12,
        dt
      );

      // Update beacon glow color
      const isTesting = state.testingUntil > nowEpoch;
      if (isTesting) {
        beaconMat.color.setHex(0xfacc15);
        beaconMat.emissive.setHex(0xeab308);
        beaconMat.emissiveIntensity = 1.1 + Math.sin(elapsed * 22) * 0.65;
        beaconMesh.scale.setScalar(1.0 + Math.sin(elapsed * 22) * 0.08);
      } else if (state.result === 'truth') {
        beaconMat.color.setHex(0x4ade80);
        beaconMat.emissive.setHex(0x22c55e);
        beaconMat.emissiveIntensity = 1.45;
        beaconMesh.scale.setScalar(1.0);
      } else if (state.result === 'lie') {
        beaconMat.color.setHex(0xf87171);
        beaconMat.emissive.setHex(0xef4444);
        beaconMat.emissiveIntensity = 1.2 + Math.sin(elapsed * 18) * 0.85;
        beaconMesh.scale.setScalar(1.06);
      } else {
        beaconMat.color.setHex(0x38bdf8);
        beaconMat.emissive.setHex(0x0284c7);
        beaconMat.emissiveIntensity = 0.65;
        beaconMesh.scale.setScalar(1.0);
      }

      // Redraw CRT screen ~20 times/sec for smooth scrolling polygraph trace
      if (elapsed - lastDrawTime >= 0.045) {
        lastDrawTime = elapsed;
        drawMonitor(state, elapsed, nowEpoch);
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
