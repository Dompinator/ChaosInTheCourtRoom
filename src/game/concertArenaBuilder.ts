import * as THREE from 'three';
import { CONCERT_ARENA_BOUNDS, CONCERT_ARENA_SEATS } from './concertArenaLayout';

export interface ConcertArenaBuildResult {
  group: THREE.Group;
  arenaSpotLights: THREE.SpotLight[];
  eqBars: THREE.Mesh[];
  subwoofers: THREE.Mesh[];
  beamCones: THREE.Mesh[];
  micRingMat: THREE.MeshStandardMaterial;
  stageTrimMat: THREE.MeshStandardMaterial;
  setBannerText: (title: string, subtitle: string, accentHex?: string) => void;
  update: (dt: number, elapsed: number, beat: number, performing: boolean, eqLevels: number[]) => void;
  dispose: () => void;
}

function createRampMesh(
  width: number,
  height: number,
  lengthZ: number,
  material: THREE.Material
): THREE.Mesh {
  const hw = width * 0.5;
  // Local frame: z = 0 is top edge (y = height), z = +lengthZ is bottom edge (y = 0)
  const vertices = new Float32Array([
    // Top sloped face (two triangles)
    -hw, height, 0,
    -hw, 0, lengthZ,
    hw, 0, lengthZ,

    -hw, height, 0,
    hw, 0, lengthZ,
    hw, height, 0,

    // Left triangular side
    -hw, 0, 0,
    -hw, 0, lengthZ,
    -hw, height, 0,

    // Right triangular side
    hw, 0, 0,
    hw, height, 0,
    hw, 0, lengthZ,

    // Back face against stage
    -hw, 0, 0,
    -hw, height, 0,
    hw, height, 0,

    -hw, 0, 0,
    hw, height, 0,
    hw, 0, 0,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

export function buildConcertArena(): ConcertArenaBuildResult {
  const group = new THREE.Group();
  group.name = 'ConcertArenaGroup';
  group.visible = false;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Materials
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x141724,
      roughness: 0.78,
      metalness: 0.14,
    })
  );
  const stageDeckMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1d202d,
      roughness: 0.52,
      metalness: 0.34,
    })
  );
  const riserMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x202334,
      roughness: 0.72,
      metalness: 0.18,
    })
  );
  const wallMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x10131e,
      roughness: 0.85,
      metalness: 0.12,
    })
  );
  const trussMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9aa6bd,
      roughness: 0.36,
      metalness: 0.78,
    })
  );
  const cabinetMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x141418,
      roughness: 0.62,
      metalness: 0.25,
    })
  );
  const wooferMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x292d3b,
      roughness: 0.45,
      metalness: 0.42,
    })
  );
  const stageTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 1.65,
      roughness: 0.25,
    })
  );
  const magentaNeonMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: new THREE.Color(0xdb2777),
      emissiveIntensity: 1.45,
      roughness: 0.25,
    })
  );
  const goldNeonMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: new THREE.Color(0xd97706),
      emissiveIntensity: 1.35,
      roughness: 0.3,
    })
  );
  const micRingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: new THREE.Color(0x06b6d4),
      emissiveIntensity: 1.75,
      roughness: 0.2,
    })
  );

  // Arena Dedicated Balanced Stadium Lighting (only active when arena group is visible)
  const arenaHemi = new THREE.HemisphereLight(0x88b4ff, 0x251a30, 0.92);
  group.add(arenaHemi);

  const stageFillLight = new THREE.DirectionalLight(0xeef4ff, 1.35);
  stageFillLight.position.set(14, 22, 16);
  group.add(stageFillLight);

  // 1. Massive Arena Floor (78m x 82m)
  const arenaFloorGeo = track(new THREE.PlaneGeometry(78, 82));
  const arenaFloor = new THREE.Mesh(arenaFloorGeo, floorMat);
  arenaFloor.rotation.x = -Math.PI / 2;
  arenaFloor.receiveShadow = true;
  group.add(arenaFloor);

  // Center aisle runway neon guide rails leading up to the stage
  const stripGeo = track(new THREE.BoxGeometry(0.18, 0.04, 34));
  [-3.4, 3.4].forEach((sx) => {
    const strip = new THREE.Mesh(stripGeo, stageTrimMat);
    strip.position.set(sx, 0.02, -0.5);
    group.add(strip);
  });

  // 2. Massive Stadium Perimeter Walls + Ceiling Truss Vault (26m tall)
  const backWallGeo = track(new THREE.BoxGeometry(78, 26, 1));
  const frontWall = new THREE.Mesh(backWallGeo, wallMat);
  frontWall.position.set(0, 13, -40.5);
  group.add(frontWall);

  const rearWall = new THREE.Mesh(backWallGeo, wallMat);
  rearWall.position.set(0, 13, 40.5);
  group.add(rearWall);

  const sideWallGeo = track(new THREE.BoxGeometry(1, 26, 82));
  const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
  leftWall.position.set(-38.5, 13, 0);
  group.add(leftWall);

  const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
  rightWall.position.set(38.5, 13, 0);
  group.add(rightWall);

  const roofMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(78, 82)), wallMat);
  roofMesh.position.set(0, 26, 0);
  roofMesh.rotation.x = Math.PI / 2;
  group.add(roofMesh);

  // Perimeter glowing stadium ribbon stripes along walls
  const wallStripeGeo = track(new THREE.BoxGeometry(76.5, 0.22, 0.22));
  const backStripe = new THREE.Mesh(wallStripeGeo, magentaNeonMat);
  backStripe.position.set(0, 9.5, 39.85);
  group.add(backStripe);

  const sideStripeGeo = track(new THREE.BoxGeometry(0.22, 0.22, 80));
  [-37.85, 37.85].forEach((wx) => {
    const s = new THREE.Mesh(sideStripeGeo, stageTrimMat);
    s.position.set(wx, 9.5, 0);
    group.add(s);
  });

  // Overhead Arena Roof Truss Beams
  const roofTrussGeo = track(new THREE.BoxGeometry(74, 0.55, 0.55));
  [-28, -14, 0, 14, 28].forEach((tz) => {
    const beam = new THREE.Mesh(roofTrussGeo, trussMat);
    beam.position.set(0, 24.4, tz);
    group.add(beam);
  });

  // 3. HUGE CONCERT STAGE ("Scen grej") at Z = -37.5 .. -20, X = -16 .. +16, Y = 2.2
  const stageW = CONCERT_ARENA_BOUNDS.stageMaxX - CONCERT_ARENA_BOUNDS.stageMinX; // 32m
  const stageD = CONCERT_ARENA_BOUNDS.stageMaxZ - CONCERT_ARENA_BOUNDS.stageMinZ; // 17.5m
  const stageCenterZ = (CONCERT_ARENA_BOUNDS.stageMinZ + CONCERT_ARENA_BOUNDS.stageMaxZ) * 0.5; // -28.75
  const stageY = CONCERT_ARENA_BOUNDS.stageY; // 2.2m

  const stageDeck = new THREE.Mesh(track(new THREE.BoxGeometry(stageW, stageY, stageD)), stageDeckMat);
  stageDeck.position.set(0, stageY * 0.5, stageCenterZ);
  stageDeck.receiveShadow = true;
  group.add(stageDeck);

  // Stage front & side neon lip trim
  const frontLip = new THREE.Mesh(track(new THREE.BoxGeometry(stageW + 0.12, 0.18, 0.18)), stageTrimMat);
  frontLip.position.set(0, stageY - 0.08, CONCERT_ARENA_BOUNDS.stageMaxZ + 0.05);
  group.add(frontLip);

  const subStageLightStrip = new THREE.Mesh(track(new THREE.BoxGeometry(stageW - 0.8, 0.12, 0.14)), magentaNeonMat);
  subStageLightStrip.position.set(0, 0.35, CONCERT_ARENA_BOUNDS.stageMaxZ + 0.05);
  group.add(subStageLightStrip);

  // Center Stage Front Ramp (x: -3.2..3.2, z: -20 -> -15.5)
  const centerRamp = createRampMesh(
    CONCERT_ARENA_BOUNDS.rampMaxX - CONCERT_ARENA_BOUNDS.rampMinX,
    stageY,
    CONCERT_ARENA_BOUNDS.rampEndZ - CONCERT_ARENA_BOUNDS.rampStartZ,
    stageDeckMat
  );
  centerRamp.position.set(0, 0, CONCERT_ARENA_BOUNDS.rampStartZ);
  group.add(centerRamp);

  // Ramp side neon rails
  const rampRailGeo = track(new THREE.BoxGeometry(0.14, 0.1, 4.95));
  [-3.15, 3.15].forEach((rx) => {
    const rail = new THREE.Mesh(rampRailGeo, stageTrimMat);
    rail.position.set(rx, stageY * 0.5 + 0.04, -17.75);
    rail.rotation.x = Math.atan2(stageY, 4.5);
    group.add(rail);
  });

  // Left & Right Wing Ramps (x: ±14.1, width 3.0, z: -20 -> -16.5)
  [-14.1, 14.1].forEach((wx) => {
    const wingRamp = createRampMesh(3.0, stageY, 3.5, stageDeckMat);
    wingRamp.position.set(wx, 0, -20);
    group.add(wingRamp);
  });

  // 4 Towering Steel Stage Truss Pillars + Overhead Truss Arch
  const pillarGeo = track(new THREE.BoxGeometry(0.75, 13.5, 0.75));
  [
    [-14.8, -21.2],
    [14.8, -21.2],
    [-14.8, -36.5],
    [14.8, -36.5],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(pillarGeo, trussMat);
    p.position.set(px, stageY + 6.75, pz);
    group.add(p);
  });

  const frontBridge = new THREE.Mesh(track(new THREE.BoxGeometry(30.4, 0.75, 0.75)), trussMat);
  frontBridge.position.set(0, stageY + 13.2, -21.2);
  group.add(frontBridge);

  const backBridge = new THREE.Mesh(track(new THREE.BoxGeometry(30.4, 0.75, 0.75)), trussMat);
  backBridge.position.set(0, stageY + 13.2, -36.5);
  group.add(backBridge);

  const sideBridgeGeo = track(new THREE.BoxGeometry(0.65, 0.65, 15.6));
  [-14.8, 14.8].forEach((sx) => {
    const sb = new THREE.Mesh(sideBridgeGeo, trussMat);
    sb.position.set(sx, stageY + 13.2, -28.85);
    group.add(sb);
  });

  // 4. Giant Jumbotron LED Screen Backdrop (21m x 8.6m)
  const bannerCanvas = document.createElement('canvas');
  bannerCanvas.width = 1024;
  bannerCanvas.height = 420;
  const bCtx = bannerCanvas.getContext('2d');
  const bannerTex = track(new THREE.CanvasTexture(bannerCanvas));
  bannerTex.colorSpace = THREE.SRGBColorSpace;

  const drawBanner = (title: string, subtitle: string, accentHex = '#38bdf8') => {
    if (!bCtx) return;
    const g = bCtx.createLinearGradient(0, 0, 1024, 420);
    g.addColorStop(0, '#070b1a');
    g.addColorStop(0.5, '#131633');
    g.addColorStop(1, '#090b19');
    bCtx.fillStyle = g;
    bCtx.fillRect(0, 0, 1024, 420);

    // Subtle LED pixel scanlines & glow border
    bCtx.strokeStyle = accentHex;
    bCtx.lineWidth = 8;
    bCtx.strokeRect(14, 14, 996, 392);

    bCtx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let y = 24; y < 400; y += 12) {
      bCtx.fillRect(22, y, 980, 3);
    }

    bCtx.textAlign = 'center';
    bCtx.fillStyle = accentHex;
    bCtx.font = 'bold 34px system-ui, -apple-system, sans-serif';
    bCtx.fillText('CHAOTIC COURTROOM · LIVE ARENA', 512, 92);

    bCtx.fillStyle = '#ffffff';
    bCtx.font = '900 72px system-ui, -apple-system, sans-serif';
    bCtx.fillText(title.slice(0, 26), 512, 224);

    bCtx.fillStyle = '#f9a8d4';
    bCtx.font = 'bold 38px system-ui, -apple-system, sans-serif';
    bCtx.fillText(subtitle.slice(0, 44), 512, 318);

    bannerTex.needsUpdate = true;
  };
  drawBanner('WELCOME TO THE ARENA', 'Waiting for the show to begin...');

  const screenMat = track(
    new THREE.MeshStandardMaterial({
      map: bannerTex,
      emissiveMap: bannerTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.95,
      roughness: 0.35,
    })
  );
  const screenBack = new THREE.Mesh(track(new THREE.BoxGeometry(21.6, 9.2, 0.5)), cabinetMat);
  screenBack.position.set(0, stageY + 6.9, -36.1);
  group.add(screenBack);

  const screenFace = new THREE.Mesh(track(new THREE.PlaneGeometry(20.6, 8.3)), screenMat);
  screenFace.position.set(0, stageY + 6.9, -35.82);
  group.add(screenFace);

  // 5. Giant Concert Line-Array Speaker Stacks & 3D Animated EQ Towers
  const subwoofers: THREE.Mesh[] = [];
  const eqBars: THREE.Mesh[] = [];
  const wooferGeo = track(new THREE.CylinderGeometry(0.72, 0.72, 0.24, 20));
  wooferGeo.rotateX(Math.PI / 2);

  [-13.4, 13.4].forEach((sx) => {
    // Sub stack base
    const stackBox = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 5.2, 2.2)), cabinetMat);
    stackBox.position.set(sx, stageY + 2.6, -29.5);
    group.add(stackBox);

    [1.1, 2.6, 4.1].forEach((wy) => {
      const cone = new THREE.Mesh(wooferGeo, wooferMat);
      cone.position.set(sx, stageY + wy, -28.35);
      group.add(cone);
      subwoofers.push(cone);
    });

    // Hanging speaker line arrays from front truss
    for (let k = 0; k < 4; k++) {
      const arrBox = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.72, 1.25)), cabinetMat);
      arrBox.position.set(sx, stageY + 11.4 - k * 0.84, -22.2 + k * 0.14);
      arrBox.rotation.x = 0.16 + k * 0.08;
      group.add(arrBox);
    }
  });

  // 12-band EQ Visualizer Bars flanking left & right of Jumbotron
  const eqGeo = track(new THREE.BoxGeometry(0.55, 1, 0.45));
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 8; i++) {
      const barMat = track(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color().setHSL(0.52 + i * 0.055, 0.92, 0.56),
          emissive: new THREE.Color().setHSL(0.52 + i * 0.055, 0.92, 0.48),
          emissiveIntensity: 1.4,
          roughness: 0.25,
        })
      );
      const bar = new THREE.Mesh(eqGeo, barMat);
      bar.position.set(side * (11.2 + i * 0.72 * -side * -0.55) + (side < 0 ? -1.4 : 1.4), stageY + 0.5, -34.6);
      // Place neatly at x = ±(11.3 .. 14.8)
      bar.position.x = side * (10.9 + i * 0.62);
      group.add(bar);
      eqBars.push(bar);
    }
  }

  // Stage Floor Wedge Monitors along front lip + Glowing Center Mic Stand
  const wedgeGeo = track(new THREE.BoxGeometry(0.95, 0.36, 0.55));
  [-7.5, -3.5, 3.5, 7.5].forEach((wx) => {
    const w = new THREE.Mesh(wedgeGeo, cabinetMat);
    w.position.set(wx, stageY + 0.16, -21.1);
    w.rotation.x = 0.42;
    group.add(w);
  });

  // Mic stand directly in front of CONCERT_STAGE_SPOT (0, stageY, -25.15)
  const micBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.28, 0.32, 0.08, 18)),
    cabinetMat
  );
  micBase.position.set(0, stageY + 0.04, -25.15);
  group.add(micBase);

  const micRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.58, 0.045, 12, 32)),
    micRingMat
  );
  micRing.rotation.x = Math.PI / 2;
  micRing.position.set(0, stageY + 0.03, -26.2);
  group.add(micRing);

  const micPole = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.025, 0.03, 1.42, 10)),
    trussMat
  );
  micPole.position.set(0, stageY + 0.72, -25.15);
  group.add(micPole);

  const micHead = new THREE.Mesh(track(new THREE.SphereGeometry(0.065, 12, 12)), goldNeonMat);
  micHead.position.set(0, stageY + 1.46, -25.18);
  group.add(micHead);

  // 6. Sweeping Dynamic Concert Spotlights + Beam Cones
  const arenaSpotLights: THREE.SpotLight[] = [];
  const beamCones: THREE.Mesh[] = [];
  const beamColors = [0x38bdf8, 0xf472b6, 0xa855f7, 0xfbbf24];
  const coneGeo = track(new THREE.ConeGeometry(3.8, 22, 18, 1, true));
  coneGeo.translate(0, -11, 0);

  [-11, -3.8, 3.8, 11].forEach((lx, idx) => {
    const col = beamColors[idx % beamColors.length];
    const spot = new THREE.SpotLight(col, 42, 68, Math.PI * 0.24, 0.52, 1.15);
    spot.position.set(lx, stageY + 12.9, -21.2);
    spot.target.position.set(lx * 0.35, stageY, -27);
    group.add(spot);
    group.add(spot.target);
    arenaSpotLights.push(spot);

    const beamMat = track(
      new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.11,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    const beam = new THREE.Mesh(coneGeo, beamMat);
    beam.position.copy(spot.position);
    group.add(beam);
    beamCones.push(beam);
  });

  // 7. Raised Stadium Riser Blocks & Side Balconies under CONCERT_ARENA_SEATS
  const backTierDefs = [
    { z: 17.0, y: 0.9 },
    { z: 21.2, y: 1.85 },
    { z: 25.4, y: 2.8 },
    { z: 29.6, y: 3.75 },
  ];
  for (const tier of backTierDefs) {
    const leftRiser = new THREE.Mesh(track(new THREE.BoxGeometry(9.2, tier.y, 4.1)), riserMat);
    leftRiser.position.set(-7.0, tier.y * 0.5, tier.z);
    leftRiser.receiveShadow = true;
    group.add(leftRiser);

    const rightRiser = new THREE.Mesh(track(new THREE.BoxGeometry(9.2, tier.y, 4.1)), riserMat);
    rightRiser.position.set(7.0, tier.y * 0.5, tier.z);
    rightRiser.receiveShadow = true;
    group.add(rightRiser);
  }

  // Side balcony decks supporting wing_l_low/high and wing_r_low/high
  [
    { x: -22.8, y: 1.25, z: -6.2 },
    { x: 22.8, y: 1.25, z: -6.2 },
    { x: -26.5, y: 2.45, z: 5.2 },
    { x: 26.5, y: 2.45, z: 5.2 },
  ].forEach((b) => {
    const deck = new THREE.Mesh(track(new THREE.BoxGeometry(3.1, b.y, 9.6)), riserMat);
    deck.position.set(b.x, b.y * 0.5, b.z);
    deck.receiveShadow = true;
    group.add(deck);
  });

  // 8. Instanced Stadium Chairs for all 90 CONCERT_ARENA_SEATS (clean, crisp, low draw calls!)
  const chairSeatGeo = track(new THREE.BoxGeometry(0.68, 0.14, 0.62));
  const chairBackGeo = track(new THREE.BoxGeometry(0.68, 0.66, 0.12));
  const chairLegGeo = track(new THREE.CylinderGeometry(0.08, 0.12, 0.42, 8));

  const chairCushionMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7a1f36,
      roughness: 0.65,
      metalness: 0.12,
    })
  );
  const chairFrameMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x262936,
      roughness: 0.5,
      metalness: 0.65,
    })
  );

  const seatCount = CONCERT_ARENA_SEATS.length;
  const seatInst = new THREE.InstancedMesh(chairSeatGeo, chairCushionMat, seatCount);
  const backInst = new THREE.InstancedMesh(chairBackGeo, chairCushionMat, seatCount);
  const legInst = new THREE.InstancedMesh(chairLegGeo, chairFrameMat, seatCount);

  const dummy = new THREE.Object3D();
  CONCERT_ARENA_SEATS.forEach((s, idx) => {
    const fwdX = Math.sin(s.yaw);
    const fwdZ = Math.cos(s.yaw);

    // Seat cushion at y + 0.43
    dummy.position.set(s.x, s.y + 0.43, s.z);
    dummy.rotation.set(0, s.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    seatInst.setMatrixAt(idx, dummy.matrix);

    // Backrest behind the seat (-fwd)
    dummy.position.set(s.x - fwdX * 0.26, s.y + 0.78, s.z - fwdZ * 0.26);
    dummy.rotation.set(0, s.yaw, 0);
    dummy.updateMatrix();
    backInst.setMatrixAt(idx, dummy.matrix);

    // Pedestal leg base
    dummy.position.set(s.x, s.y + 0.21, s.z);
    dummy.rotation.set(0, s.yaw, 0);
    dummy.updateMatrix();
    legInst.setMatrixAt(idx, dummy.matrix);
  });
  seatInst.instanceMatrix.needsUpdate = true;
  backInst.instanceMatrix.needsUpdate = true;
  legInst.instanceMatrix.needsUpdate = true;
  group.add(seatInst, backInst, legInst);

  const _beamTarget = new THREE.Vector3();
  const _downVec = new THREE.Vector3(0, -1, 0);

  return {
    group,
    arenaSpotLights,
    eqBars,
    subwoofers,
    beamCones,
    micRingMat,
    stageTrimMat,
    setBannerText: drawBanner,
    update: (_dt, elapsed, beat, performing, eqLevels) => {
      const pulse = performing ? beat : 0.14 + Math.sin(elapsed * 2.1) * 0.08;

      stageTrimMat.emissiveIntensity = performing ? 1.45 + pulse * 2.2 : 1.15;
      micRingMat.emissiveIntensity = performing ? 1.6 + pulse * 2.0 : 1.35;

      // Animate subwoofers & EQ towers
      for (const cone of subwoofers) {
        const s = 1 + pulse * 0.16;
        cone.scale.set(s, s, 1 + pulse * 0.28);
      }
      for (let i = 0; i < eqBars.length; i++) {
        const bar = eqBars[i];
        const band = performing
          ? (eqLevels[i % Math.max(1, eqLevels.length)] ?? 0.25)
          : 0.12 + 0.08 * Math.sin(elapsed * 2.6 + i * 0.7);
        const h = 0.55 + band * (performing ? 6.2 : 1.8);
        bar.scale.y = h;
        bar.position.y = stageY + h * 0.5;
      }

      // Sweep stadium spotlights & volumetric beam cones
      for (let i = 0; i < arenaSpotLights.length; i++) {
        const spot = arenaSpotLights[i];
        const cone = beamCones[i];
        const speed = performing ? 1.35 : 0.48;
        const tx = Math.sin(elapsed * speed + i * 1.45) * (performing ? 11.5 : 4.5);
        const ty = performing ? 1.2 + Math.sin(elapsed * 0.9 + i) * 1.5 : stageY + 0.5;
        const tz = performing ? -16 + Math.cos(elapsed * 0.7 + i * 1.1) * 12 : -26.2;

        spot.target.position.set(tx, ty, tz);
        spot.intensity = performing ? 40 + pulse * 55 : 32;

        if (cone) {
          _beamTarget.set(tx, ty, tz);
          const dir = _beamTarget.sub(cone.position).normalize();
          cone.quaternion.setFromUnitVectors(_downVec, dir);
          const mat = cone.material as THREE.MeshBasicMaterial;
          mat.opacity = performing ? 0.09 + pulse * 0.12 : 0.06;
        }
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
