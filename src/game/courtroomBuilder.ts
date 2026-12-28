import * as THREE from 'three';
import type { CourtroomTextureSet } from './proceduralTextures';
import { COURTROOM_SEATS } from './types';

export interface WallPictureSlot {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  aspect: number;
  currentUrl: string | null;
  activeTexture: THREE.Texture | null;
}

export interface CourtroomBuildResult {
  group: THREE.Group;
  gavelPivot: THREE.Group;
  gavelInteractMeshes: THREE.Object3D[];
  redButtonCap: THREE.Mesh;
  redButtonMat: THREE.MeshPhysicalMaterial;
  redButtonInteractMeshes: THREE.Object3D[];
  witnessHighlight: THREE.Mesh;
  chandelierLights: THREE.PointLight[];
  dustMotes: THREE.Points;
  dustBasePositions: Float32Array;
  wallPictureSlots: WallPictureSlot[];
  doorLeftPivot: THREE.Group;
  doorRightPivot: THREE.Group;
  boomboxGroup: THREE.Group;
  boomboxWoofers: THREE.Mesh[];
  boomboxEqBars: THREE.Mesh[];
  boomboxLight: THREE.PointLight;
  disposables: Array<{ dispose: () => void }>;
}

/**
 * Builds the detailed, warm sunlit 3D courtroom interior (18m x 22m x 7.4m).
 * All props/furniture sit flush on their supporting surface with varied PBR roughness/metalness.
 */
export function buildCourtroom(textures: CourtroomTextureSet): CourtroomBuildResult {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  // Materials palette with rich PBR contrast, clearcoat lacquers, bump maps & brushed metals
  const floorMat = track(
    new THREE.MeshPhysicalMaterial({
      map: textures.floorColor,
      roughnessMap: textures.floorRoughness,
      bumpMap: textures.floorBump,
      bumpScale: 0.024,
      roughness: 0.62,
      metalness: 0.04,
      clearcoat: 0.3,
      clearcoatRoughness: 0.38,
      envMapIntensity: 0.9,
    })
  );
  const walnutMat = track(
    new THREE.MeshPhysicalMaterial({
      map: textures.walnutColor,
      bumpMap: textures.walnutBump,
      bumpScale: 0.014,
      roughness: 0.48,
      metalness: 0.05,
      clearcoat: 0.28,
      clearcoatRoughness: 0.36,
    })
  );
  const walnutDarkMat = track(
    new THREE.MeshPhysicalMaterial({
      map: textures.walnutColor,
      bumpMap: textures.walnutBump,
      bumpScale: 0.016,
      color: 0x7d5d46,
      roughness: 0.36,
      metalness: 0.08,
      clearcoat: 0.42,
      clearcoatRoughness: 0.28,
    })
  );
  const panelMat = track(
    new THREE.MeshPhysicalMaterial({
      map: textures.walnutPanel,
      bumpMap: textures.walnutBump,
      bumpScale: 0.015,
      roughness: 0.52,
      metalness: 0.04,
      clearcoat: 0.2,
      clearcoatRoughness: 0.45,
    })
  );
  const plasterMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.plasterColor,
      bumpMap: textures.plasterBump,
      bumpScale: 0.018,
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const carpetMat = track(
    new THREE.MeshPhysicalMaterial({
      map: textures.carpetColor,
      roughness: 0.96,
      metalness: 0.0,
      sheen: 0.35,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0x8e3336),
    })
  );
  const brassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd9ac56,
      roughness: 0.2,
      metalness: 0.94,
      anisotropy: 0.65,
      envMapIntensity: 1.25,
    })
  );
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x262321,
      roughness: 0.32,
      metalness: 0.88,
      envMapIntensity: 1.1,
    })
  );
  const leatherMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x4b1c18,
      roughness: 0.52,
      metalness: 0.05,
      sheen: 0.42,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color(0x803730),
    })
  );
  const greenFeltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1d4a34,
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const windowGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: 0xffd78d,
      emissiveIntensity: 0.88,
      roughness: 0.2,
      metalness: 0.0,
    })
  );
  const bankerShadeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x237242,
      emissive: 0x3fa35b,
      emissiveIntensity: 0.55,
      roughness: 0.22,
      metalness: 0.1,
    })
  );
  const ceilingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd8cdb8,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  const marbleTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdfd8cb,
      roughness: 0.32,
      metalness: 0.05,
    })
  );

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = true,
    receiveShadow = true,
    parent: THREE.Object3D = group
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    parent.add(mesh);
    return mesh;
  };

  // === FLOOR & RUNNER CARPET ===
  const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(18, 22)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Burgundy carpet runner down center aisle
  const runner = new THREE.Mesh(track(new THREE.PlaneGeometry(2.1, 13.8)), carpetMat);
  runner.rotation.x = -Math.PI / 2;
  runner.position.set(0, 0.015, 2.85);
  runner.receiveShadow = true;
  group.add(runner);

  // === WALLS, WAINSCOTING & CEILING ===
  const wallH = 7.4;
  // Front wall behind judge (z = -10.5)
  addBox(18, wallH, 0.4, 0, wallH / 2, -10.5, plasterMat, false, true);
  addBox(18, 3.0, 0.46, 0, 1.5, -10.42, panelMat, false, true);
  addBox(18, 0.16, 0.56, 0, 3.05, -10.4, walnutDarkMat, false, true);
  addBox(18, 0.28, 0.54, 0, wallH - 0.14, -10.35, walnutDarkMat, false, true);

  // Rear entrance wall (z = 10.6)
  addBox(18, wallH, 0.4, 0, wallH / 2, 10.6, plasterMat, false, true);
  addBox(18, 2.2, 0.46, 0, 1.1, 10.52, panelMat, false, true);
  addBox(18, 0.14, 0.52, 0, 2.24, 10.5, walnutDarkMat, false, true);

  // Side walls (x = -8.8 and +8.8)
  for (const sx of [-8.8, 8.8]) {
    addBox(0.4, wallH, 21.6, sx, wallH / 2, 0.05, plasterMat, false, true);
    addBox(0.46, 2.2, 21.6, sx < 0 ? sx + 0.08 : sx - 0.08, 1.1, 0.05, panelMat, false, true);
    addBox(0.52, 0.14, 21.6, sx < 0 ? sx + 0.1 : sx - 0.1, 2.24, 0.05, walnutDarkMat, false, true);
    addBox(0.54, 0.28, 21.6, sx < 0 ? sx + 0.12 : sx - 0.12, wallH - 0.14, 0.05, walnutDarkMat, false, true);
  }

  // Coffered Ceiling
  const ceiling = new THREE.Mesh(track(new THREE.PlaneGeometry(18, 22)), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = wallH;
  group.add(ceiling);

  for (let z = -7; z <= 8; z += 5) {
    addBox(17.4, 0.34, 0.36, 0, wallH - 0.17, z, walnutDarkMat, false, false);
  }
  for (const x of [-4.2, 4.2]) {
    addBox(0.32, 0.28, 21, x, wallH - 0.14, 0, walnutDarkMat, false, false);
  }

  // Architectural Fluted Pilasters along front & side walls
  for (const px of [-6.4, -3.2, 3.2, 6.4]) {
    addBox(0.56, wallH - 0.3, 0.24, px, (wallH - 0.3) / 2, -10.22, marbleTrimMat, false, true);
    addBox(0.7, 0.28, 0.34, px, wallH - 0.42, -10.22, walnutDarkMat, false, true);
  }

  // Tall arched daylight windows on LEFT wall (x = -8.56)
  for (const wz of [-5.2, 0.2, 5.6]) {
    const winFrame = new THREE.Group();
    winFrame.position.set(-8.55, 4.45, wz);
    group.add(winFrame);
    // Warm sunlit glass pane
    const pane = new THREE.Mesh(track(new THREE.PlaneGeometry(2.5, 3.4)), windowGlassMat);
    pane.rotation.y = Math.PI / 2;
    winFrame.add(pane);
    const archPane = new THREE.Mesh(
      track(new THREE.CircleGeometry(1.25, 24, 0, Math.PI)),
      windowGlassMat
    );
    archPane.rotation.y = Math.PI / 2;
    archPane.position.y = 1.7;
    winFrame.add(archPane);
    // Wood mullions
    addBox(0.1, 4.65, 0.1, 0.04, 0.6, 0, walnutDarkMat, false, false, winFrame);
    addBox(0.1, 0.1, 2.58, 0.04, 0.2, 0, walnutDarkMat, false, false, winFrame);
    addBox(0.1, 0.1, 2.58, 0.04, 1.4, 0, walnutDarkMat, false, false, winFrame);
    // Side casing & sill
    addBox(0.16, 3.6, 0.18, 0.05, 0.1, -1.32, walnutDarkMat, false, true, winFrame);
    addBox(0.16, 3.6, 0.18, 0.05, 0.1, 1.32, walnutDarkMat, false, true, winFrame);
    addBox(0.32, 0.18, 3.0, 0.1, -1.78, 0, marbleTrimMat, false, true, winFrame);

    // Soft volumetric diagonal golden sunbeam streaming into the courtroom
    const beamMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffe0a3,
        transparent: true,
        opacity: 0.055,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    const beam = new THREE.Mesh(track(new THREE.PlaneGeometry(2.35, 9.2)), beamMat);
    beam.position.set(3.8, -1.25, 0);
    beam.rotation.z = 0.86;
    winFrame.add(beam);

    const beamCross = new THREE.Mesh(track(new THREE.PlaneGeometry(2.1, 8.8)), beamMat);
    beamCross.position.set(3.8, -1.25, 0);
    beamCross.rotation.z = 0.86;
    beamCross.rotation.x = 0.52;
    winFrame.add(beamCross);
  }

  // === 3 FRAMED PICTURES ON THE JUDGE'S LEFT WALL (+X wall, facing inward -X) ===
  // Judge sits at (0, 0.88, -7.75) facing +Z, so +X is directly to the Judge's left!
  const wallPictureSlots: WallPictureSlot[] = [];
  const pictureZPositions = [-3.2, 0.0, 3.2];
  const picOuterW = 2.42;
  const picOuterH = 1.84;
  const picInnerW = 2.12;
  const picInnerH = 1.56;
  const picCenterY = 3.92;

  for (const pz of pictureZPositions) {
    const frameGroup = new THREE.Group();
    frameGroup.position.set(8.56, picCenterY, pz);
    // Rotate so local +Z points along -X (inward toward the courtroom & Judge)
    frameGroup.rotation.y = -Math.PI / 2;
    group.add(frameGroup);

    // Backing board
    addBox(picOuterW, picOuterH, 0.06, 0, 0, 0, walnutDarkMat, false, true, frameGroup);

    // Molded walnut outer frame rails
    const borderThick = 0.12;
    addBox(picOuterW, borderThick, 0.1, 0, picOuterH / 2 - borderThick / 2, 0.03, walnutDarkMat, false, true, frameGroup);
    addBox(picOuterW, borderThick, 0.1, 0, -picOuterH / 2 + borderThick / 2, 0.03, walnutDarkMat, false, true, frameGroup);
    addBox(borderThick, picOuterH, 0.1, -picOuterW / 2 + borderThick / 2, 0, 0.03, walnutDarkMat, false, true, frameGroup);
    addBox(borderThick, picOuterH, 0.1, picOuterW / 2 - borderThick / 2, 0, 0.03, walnutDarkMat, false, true, frameGroup);

    // Crisp inner brass fillet trim
    const fillet = 0.032;
    addBox(picInnerW + fillet * 2, fillet, 0.05, 0, picInnerH / 2 + fillet / 2, 0.042, brassMat, false, false, frameGroup);
    addBox(picInnerW + fillet * 2, fillet, 0.05, 0, -picInnerH / 2 - fillet / 2, 0.042, brassMat, false, false, frameGroup);
    addBox(fillet, picInnerH, 0.05, -picInnerW / 2 - fillet / 2, 0, 0.042, brassMat, false, false, frameGroup);
    addBox(fillet, picInnerH, 0.05, picInnerW / 2 + fillet / 2, 0, 0.042, brassMat, false, false, frameGroup);

    // Subtle warm placeholder canvas when folder is empty or loading
    const placeholderCanvas = document.createElement('canvas');
    placeholderCanvas.width = 512;
    placeholderCanvas.height = 384;
    const pctx = placeholderCanvas.getContext('2d');
    if (pctx) {
      const grad = pctx.createLinearGradient(0, 0, 512, 384);
      grad.addColorStop(0, '#2e241d');
      grad.addColorStop(1, '#1d1612');
      pctx.fillStyle = grad;
      pctx.fillRect(0, 0, 512, 384);
      pctx.strokeStyle = 'rgba(217, 172, 86, 0.35)';
      pctx.lineWidth = 4;
      pctx.strokeRect(24, 24, 464, 336);
      pctx.fillStyle = 'rgba(235, 215, 180, 0.55)';
      pctx.font = '600 22px Georgia, serif';
      pctx.textAlign = 'center';
      pctx.textBaseline = 'middle';
      pctx.fillText('pictures/', 256, 192);
    }
    const placeholderTex = track(new THREE.CanvasTexture(placeholderCanvas));
    placeholderTex.colorSpace = THREE.SRGBColorSpace;

    const picMat = track(
      new THREE.MeshStandardMaterial({
        map: placeholderTex,
        roughness: 0.42,
        metalness: 0.04,
      })
    );
    const picMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(picInnerW, picInnerH)), picMat);
    picMesh.position.set(0, 0, 0.048);
    picMesh.receiveShadow = true;
    frameGroup.add(picMesh);

    wallPictureSlots.push({
      mesh: picMesh,
      material: picMat,
      aspect: picInnerW / picInnerH,
      currentUrl: null,
      activeTexture: null,
    });

    // Brass museum picture light / sconce centered cleanly above each framed painting
    const sconce = new THREE.Group();
    sconce.position.set(8.52, picCenterY + picOuterH / 2 + 0.36, pz);
    group.add(sconce);
    addBox(0.08, 0.16, 0.24, 0, 0, 0, brassMat, false, false, sconce);
    addBox(0.32, 0.04, 0.04, -0.16, 0.02, 0, brassMat, false, false, sconce);
    const barShade = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.055, 0.055, 0.96, 12)),
      brassMat
    );
    barShade.rotation.x = Math.PI / 2;
    barShade.position.set(-0.32, -0.02, 0);
    sconce.add(barShade);
    const bulbStrip = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.06, 0.03, 0.86)),
      track(
        new THREE.MeshStandardMaterial({
          color: 0xffe9bf,
          emissive: 0xffc36b,
          emissiveIntensity: 1.25,
          roughness: 0.2,
        })
      )
    );
    bulbStrip.position.set(-0.3, -0.065, 0);
    sconce.add(bulbStrip);
  }

  // Grand framed courtroom brass seal above the Judge's bench with carved walnut backing
  const sealBacking = new THREE.Mesh(track(new THREE.TorusGeometry(1.44, 0.11, 14, 48)), walnutDarkMat);
  sealBacking.position.set(0, 4.85, -10.22);
  group.add(sealBacking);

  const sealMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.38, 1.38, 0.1, 48)),
    [
      brassMat,
      track(
        new THREE.MeshPhysicalMaterial({
          map: textures.sealTexture,
          roughness: 0.24,
          metalness: 0.72,
          clearcoat: 0.35,
          clearcoatRoughness: 0.25,
          envMapIntensity: 1.2,
        })
      ),
      brassMat,
    ]
  );
  sealMesh.rotation.x = Math.PI / 2;
  sealMesh.position.set(0, 4.85, -10.16);
  group.add(sealMesh);

  // Twin classic legal bookshelves flanking the front wall behind the Judge
  const bookPalette = [0x5d1d22, 0x1d344f, 0x264833, 0x6b4b24, 0x3f2447, 0x4b2a1a];
  for (const bx of [-5.8, 5.8]) {
    const shelf = new THREE.Group();
    shelf.position.set(bx, 0, -9.96);
    group.add(shelf);
    addBox(2.25, 3.1, 0.42, 0, 1.55, 0, walnutDarkMat, true, true, shelf);
    for (let row = 0; row < 4; row++) {
      const sy = 0.52 + row * 0.68;
      addBox(2.06, 0.06, 0.36, 0, sy, 0.06, walnutMat, false, true, shelf);
      let cursorX = -0.94;
      let idx = row * 7 + (bx < 0 ? 0 : 13);
      while (cursorX < 0.86) {
        const bw = 0.09 + ((idx * 17) % 5) * 0.015;
        const bh = 0.38 + ((idx * 23) % 4) * 0.04;
        const bMat = track(
          new THREE.MeshStandardMaterial({
            color: bookPalette[idx % bookPalette.length],
            roughness: 0.82,
            metalness: 0.04,
          })
        );
        addBox(bw, bh, 0.24, cursorX + bw / 2, sy + 0.03 + bh / 2, 0.08, bMat, false, true, shelf);
        // Subtle gold spine band on alternating legal volumes
        if (idx % 2 === 0) {
          addBox(bw * 0.92, 0.025, 0.012, cursorX + bw / 2, sy + 0.03 + bh * 0.72, 0.205, brassMat, false, false, shelf);
        }
        cursorX += bw + 0.016 + (idx % 5 === 0 ? 0.06 : 0);
        idx++;
      }
    }
    addBox(2.38, 0.14, 0.5, 0, 3.14, 0.04, walnutDarkMat, true, true, shelf);
  }

  // Subtle decorative brass banner trim around the seal
  const flagPoles = [-3.9, 3.9];
  flagPoles.forEach((fx, i) => {
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.035, 0.045, 3.8, 10)), brassMat);
    pole.position.set(fx, 1.9, -9.55);
    group.add(pole);
    const finial = new THREE.Mesh(track(new THREE.SphereGeometry(0.09, 12, 12)), brassMat);
    finial.position.set(fx, 3.85, -9.55);
    group.add(finial);
    const banner = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.18, 0.34, 2.2, 12)),
      track(
        new THREE.MeshStandardMaterial({
          color: i === 0 ? 0x1d3452 : 0x5f1c20,
          roughness: 0.88,
        })
      )
    );
    banner.position.set(fx, 2.45, -9.4);
    banner.rotation.z = i === 0 ? -0.06 : 0.06;
    group.add(banner);
  });

  // Grand double entrance doors on rear wall (z = 10.35) — hinged so they can BOOM open!
  const doorFrame = new THREE.Group();
  doorFrame.position.set(0, 0, 10.32);
  group.add(doorFrame);
  // Dark outer casing pillars & top lintel (with open doorway cavity behind)
  addBox(0.32, 3.45, 0.28, -1.42, 1.725, 0, walnutDarkMat, false, true, doorFrame);
  addBox(0.32, 3.45, 0.28, 1.42, 1.725, 0, walnutDarkMat, false, true, doorFrame);
  addBox(3.16, 0.34, 0.28, 0, 3.28, 0, walnutDarkMat, false, true, doorFrame);
  // Dramatic dimly lit hallway backdrop behind the doors
  const hallwayMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x09070a,
    })
  );
  addBox(2.8, 3.25, 0.12, 0, 1.62, 0.26, hallwayMat, false, false, doorFrame);

  // Left door hinged at x = -1.26 (swings inward toward -Z)
  const doorLeftPivot = new THREE.Group();
  doorLeftPivot.position.set(-1.26, 0, -0.06);
  doorFrame.add(doorLeftPivot);
  addBox(1.24, 3.1, 0.14, 0.62, 1.55, 0, panelMat, false, true, doorLeftPivot);
  addBox(0.08, 0.38, 0.14, 1.12, 1.38, -0.11, brassMat, false, false, doorLeftPivot);

  // Right door hinged at x = +1.26 (swings inward toward -Z)
  const doorRightPivot = new THREE.Group();
  doorRightPivot.position.set(1.26, 0, -0.06);
  doorFrame.add(doorRightPivot);
  addBox(1.24, 3.1, 0.14, -0.62, 1.55, 0, panelMat, false, true, doorRightPivot);
  addBox(0.08, 0.38, 0.14, -1.12, 1.38, -0.11, brassMat, false, false, doorRightPivot);

  // Subtle brass header plaque above doors
  addBox(3.4, 0.22, 0.34, 0, 3.55, -0.06, brassMat, false, false, doorFrame);

  // Overhead brass chandeliers (2 warm hanging chandeliers)
  const chandelierLights: THREE.PointLight[] = [];
  for (const cz of [-2.4, 4.6]) {
    const ch = new THREE.Group();
    ch.position.set(0, wallH, cz);
    group.add(ch);
    addBox(0.08, 1.45, 0.08, 0, -0.72, 0, brassMat, false, false, ch);
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(1.15, 0.055, 10, 32)), brassMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -1.45;
    ch.add(ring);
    const bulbMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xfff0cc,
        emissive: 0xffc970,
        emissiveIntensity: 1.25,
        roughness: 0.2,
      })
    );
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const g = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 10, 10)), bulbMat);
      g.position.set(Math.cos(a) * 1.15, -1.28, Math.sin(a) * 1.15);
      ch.add(g);
    }
    const pLight = new THREE.PointLight(0xffcb82, 16, 18, 1.7);
    pLight.position.set(0, -1.55, 0);
    ch.add(pLight);
    chandelierLights.push(pLight);
  }

  // === JUDGE'S DAIS & CARVED BENCH ===
  addBox(6.0, 0.45, 4.6, 0, 0.225, -7.7, walnutDarkMat);
  // Steps up onto dais (both sides)
  addBox(1.2, 0.22, 0.55, -2.2, 0.11, -5.2, walnutMat);
  addBox(1.2, 0.22, 0.55, 2.2, 0.11, -5.2, walnutMat);

  // Judge's Main Bench
  const benchGroup = new THREE.Group();
  benchGroup.position.set(0, 0.45, -6.58);
  group.add(benchGroup);
  addBox(4.7, 1.0, 1.05, 0, 0.5, 0, panelMat, true, true, benchGroup);
  addBox(4.92, 0.09, 1.24, 0, 1.04, 0, walnutDarkMat, true, true, benchGroup);
  // Front brass trim molding
  addBox(4.5, 0.06, 0.06, 0, 0.9, 0.54, brassMat, false, false, benchGroup);
  addBox(4.5, 0.06, 0.06, 0, 0.14, 0.54, brassMat, false, false, benchGroup);
  // Winged privacy side panels
  addBox(0.32, 1.18, 1.4, -2.25, 0.59, -0.22, walnutMat, true, true, benchGroup);
  addBox(0.32, 1.18, 1.4, 2.25, 0.59, -0.22, walnutMat, true, true, benchGroup);
  // Heavy hardwood sound block for the physical clickable hammer (gavel)
  const soundBlock = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.28, 0.09, 24)), walnutDarkMat);
  soundBlock.position.set(0.68, 1.13, 0.05);
  soundBlock.castShadow = true;
  soundBlock.receiveShadow = true;
  soundBlock.userData.interactable = 'gavel';
  benchGroup.add(soundBlock);
  const soundBlockRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.245, 0.015, 10, 28)), brassMat);
  soundBlockRing.rotation.x = Math.PI / 2;
  soundBlockRing.position.set(0.68, 1.14, 0.05);
  soundBlockRing.userData.interactable = 'gavel';
  benchGroup.add(soundBlockRing);

  // Oversized, unmistakably clickable physical 3D wooden HAMMER (Gavel)
  const gavelPivot = new THREE.Group();
  gavelPivot.position.set(1.22, 1.32, 0.05);
  benchGroup.add(gavelPivot);
  const gavelHandle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.04, 0.56, 12)), walnutMat);
  gavelHandle.rotation.z = Math.PI / 2;
  gavelHandle.position.set(-0.28, 0, 0);
  gavelHandle.castShadow = true;
  gavelHandle.userData.interactable = 'gavel';
  gavelPivot.add(gavelHandle);
  const gavelHead = new THREE.Mesh(track(new THREE.CylinderGeometry(0.088, 0.088, 0.28, 16)), walnutDarkMat);
  gavelHead.position.set(-0.52, 0, 0);
  gavelHead.rotation.x = Math.PI / 2;
  gavelHead.castShadow = true;
  gavelHead.userData.interactable = 'gavel';
  gavelPivot.add(gavelHead);
  const gavelBandL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.094, 0.094, 0.032, 16)), brassMat);
  gavelBandL.rotation.x = Math.PI / 2;
  gavelBandL.position.set(-0.52, 0, 0.095);
  gavelBandL.userData.interactable = 'gavel';
  gavelPivot.add(gavelBandL);
  const gavelBandR = gavelBandL.clone();
  gavelBandR.position.z = -0.095;
  gavelBandR.userData.interactable = 'gavel';
  gavelPivot.add(gavelBandR);
  const gavelInteractMeshes: THREE.Object3D[] = [
    soundBlock,
    soundBlockRing,
    gavelHandle,
    gavelHead,
    gavelBandL,
    gavelBandR,
  ];

  // BIG GLOSSY PHYSICAL 3D RED BUTTON on the Judge's bench!
  const redButtonGroup = new THREE.Group();
  redButtonGroup.position.set(-0.42, 1.09, 0.06);
  benchGroup.add(redButtonGroup);
  const btnBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.14, 0.62)), darkMetalMat);
  btnBase.position.y = 0.07;
  btnBase.castShadow = true;
  btnBase.receiveShadow = true;
  btnBase.userData.interactable = 'red_button';
  redButtonGroup.add(btnBase);
  const btnBezel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.25, 0.28, 0.07, 28)), brassMat);
  btnBezel.position.y = 0.16;
  btnBezel.castShadow = true;
  btnBezel.userData.interactable = 'red_button';
  redButtonGroup.add(btnBezel);
  const redButtonMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd41919,
      emissive: 0x8a0909,
      emissiveIntensity: 0.48,
      roughness: 0.12,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    })
  );
  const redButtonCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.21, 0.22, 0.15, 28)), redButtonMat);
  redButtonCap.position.y = 0.255;
  redButtonCap.castShadow = true;
  redButtonCap.userData.interactable = 'red_button';
  redButtonGroup.add(redButtonCap);
  const redButtonInteractMeshes: THREE.Object3D[] = [btnBase, btnBezel, redButtonCap];

  // Banker's lamp on Judge's bench with warm local desk glow
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-1.52, 1.09, 0.05);
  benchGroup.add(lampGroup);
  const lampBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.13, 0.04, 16)), brassMat);
  lampGroup.add(lampBase);
  const lampStem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.018, 0.022, 0.34, 8)), brassMat);
  lampStem.position.y = 0.18;
  lampGroup.add(lampStem);
  const lampShade = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.085, 0.085, 0.3, 12, 1, false, 0, Math.PI)),
    bankerShadeMat
  );
  lampShade.rotation.z = Math.PI / 2;
  lampShade.position.set(0, 0.35, 0.04);
  lampGroup.add(lampShade);
  const deskLight = new THREE.PointLight(0xffd28e, 4.2, 5.2, 1.9);
  deskLight.position.set(0.05, 0.28, 0.18);
  lampGroup.add(deskLight);

  // Brass Scales of Justice sculpture on the Judge's bench corner
  const scalesGroup = new THREE.Group();
  scalesGroup.position.set(1.76, 1.09, 0.02);
  scalesGroup.rotation.y = -0.35;
  benchGroup.add(scalesGroup);
  const sBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.135, 0.04, 20)), brassMat);
  sBase.position.y = 0.02;
  sBase.castShadow = true;
  scalesGroup.add(sBase);
  const sStem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.022, 0.48, 12)), brassMat);
  sStem.position.y = 0.26;
  scalesGroup.add(sStem);
  const sArm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 0.38, 10)), brassMat);
  sArm.rotation.z = Math.PI / 2 + 0.09; // slightly tilted for comedic flair
  sArm.position.y = 0.46;
  scalesGroup.add(sArm);
  for (const side of [-1, 1]) {
    const panY = side < 0 ? 0.24 : 0.28;
    const chain = new THREE.Mesh(track(new THREE.CylinderGeometry(0.004, 0.004, 0.2, 6)), brassMat);
    chain.position.set(side * 0.18, panY + 0.1, 0);
    scalesGroup.add(chain);
    const pan = new THREE.Mesh(track(new THREE.CylinderGeometry(0.075, 0.055, 0.025, 16)), brassMat);
    pan.position.set(side * 0.18, panY, 0);
    scalesGroup.add(pan);
  }

  // Retro 1980s BoomBoxBlast unit sitting on Judge's bench desk (shown when BoomBoxBlast is active)
  const boomboxGroup = new THREE.Group();
  boomboxGroup.position.set(-0.98, 1.085, 0.12);
  boomboxGroup.rotation.y = 0.16;
  boomboxGroup.visible = false;
  benchGroup.add(boomboxGroup);

  const chromeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd9e0e8,
      metalness: 0.88,
      roughness: 0.18,
      envMapIntensity: 1.3,
    })
  );
  const cassetteGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x1e293b,
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.25,
    })
  );
  const speakerConeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x151518,
      roughness: 0.65,
      metalness: 0.12,
    })
  );

  // Main chassis & chrome carrying handle
  addBox(0.68, 0.34, 0.22, 0, 0.17, 0, darkMetalMat, true, true, boomboxGroup);
  addBox(0.7, 0.03, 0.235, 0, 0.015, 0, chromeMat, false, true, boomboxGroup);
  addBox(0.7, 0.03, 0.235, 0, 0.34, 0, chromeMat, false, true, boomboxGroup);
  addBox(0.035, 0.085, 0.04, -0.22, 0.39, 0, chromeMat, false, false, boomboxGroup);
  addBox(0.035, 0.085, 0.04, 0.22, 0.39, 0, chromeMat, false, false, boomboxGroup);
  addBox(0.48, 0.035, 0.045, 0, 0.435, 0, chromeMat, false, false, boomboxGroup);

  // Dual front sub-woofers + chrome bezels (animated with beat!)
  const boomboxWoofers: THREE.Mesh[] = [];
  for (const sx of [-0.21, 0.21]) {
    const bezel = new THREE.Mesh(track(new THREE.TorusGeometry(0.115, 0.014, 10, 28)), chromeMat);
    bezel.position.set(sx, 0.17, 0.115);
    boomboxGroup.add(bezel);

    const woofer = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.11, 0.04, 24)), speakerConeMat);
    woofer.rotation.x = Math.PI / 2;
    woofer.position.set(sx, 0.17, 0.108);
    boomboxGroup.add(woofer);

    const dustCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.034, 14, 12)), brassMat);
    dustCap.scale.set(1, 1, 0.55);
    dustCap.position.set(0, 0.016, 0);
    woofer.add(dustCap);
    boomboxWoofers.push(woofer);
  }

  // Center cassette bay & 7 glowing EQ bars
  addBox(0.16, 0.15, 0.025, 0, 0.13, 0.108, cassetteGlassMat, false, false, boomboxGroup);
  const boomboxEqBars: THREE.Mesh[] = [];
  const eqColors = [0x22d3ee, 0x4ade80, 0xfacc15, 0xf97316, 0xef4444, 0xec4899, 0xa855f7];
  for (let b = 0; b < eqColors.length; b++) {
    const eqMat = track(
      new THREE.MeshBasicMaterial({
        color: eqColors[b],
      })
    );
    const barGeo = track(new THREE.BoxGeometry(0.018, 0.075, 0.018));
    barGeo.translate(0, 0.0375, 0);
    const bar = new THREE.Mesh(barGeo, eqMat);
    bar.position.set(-0.054 + b * 0.018, 0.23, 0.115);
    boomboxGroup.add(bar);
    boomboxEqBars.push(bar);
  }

  const boomboxLight = new THREE.PointLight(0xff6b2b, 0, 9.5, 1.4);
  boomboxLight.position.set(0, 0.45, 0.35);
  boomboxGroup.add(boomboxLight);

  // Elevated Judge Throne riser platform so the Judge towers over the bench with a clear full-room view
  addBox(1.55, 0.43, 1.45, 0, 0.665, -7.7, walnutDarkMat, true, true);
  addBox(1.62, 0.04, 1.52, 0, 0.88, -7.7, brassMat, false, true);

  // Judge Leather Throne Chair
  buildChair(group, 0, 0.88, -7.75, 0, leatherMat, walnutDarkMat, brassMat, true, track);

  // === WITNESS STAND (left of judge bench) ===
  addBox(1.85, 0.32, 1.85, -3.55, 0.16, -6.15, walnutDarkMat);
  addBox(1.75, 0.86, 0.16, -3.55, 0.75, -5.3, panelMat);
  addBox(1.86, 0.08, 0.28, -3.55, 1.2, -5.3, walnutDarkMat);
  addBox(0.16, 0.86, 1.75, -4.38, 0.75, -6.15, panelMat);
  // Witness brass microphone
  const micStem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.018, 0.42, 8)), brassMat);
  micStem.position.set(-3.35, 1.44, -5.3);
  group.add(micStem);
  const micHead = new THREE.Mesh(track(new THREE.SphereGeometry(0.045, 10, 10)), darkMetalMat);
  micHead.position.set(-3.35, 1.66, -5.24);
  group.add(micHead);
  buildChair(group, -3.55, 0.32, -6.32, 0.35, leatherMat, walnutDarkMat, brassMat, false, track);

  // Witness Stand Active Highlight Ring (glows gently when a witness is called)
  const witnessHighlight = new THREE.Mesh(
    track(new THREE.RingGeometry(0.95, 1.18, 36)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0xd4a24c,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    )
  );
  witnessHighlight.rotation.x = -Math.PI / 2;
  witnessHighlight.position.set(-3.55, 0.35, -6.15);
  group.add(witnessHighlight);

  // === COUNSEL TABLES (Plaintiff left, Defendant right) ===
  const buildCounselTable = (cx: number, labelColor: number) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(cx, 0, -2.55);
    group.add(tGroup);
    addBox(4.0, 0.08, 1.25, 0, 0.76, 0, walnutMat, true, true, tGroup);
    // Green leather/felt desk inlay
    const inlay = new THREE.Mesh(track(new THREE.PlaneGeometry(3.6, 0.92)), greenFeltMat);
    inlay.rotation.x = -Math.PI / 2;
    inlay.position.set(0, 0.805, 0);
    inlay.receiveShadow = true;
    tGroup.add(inlay);
    // Subtle colored runner strip identifying Plaintiff vs Defendant side
    const sideStrip = new THREE.Mesh(
      track(new THREE.BoxGeometry(3.6, 0.035, 0.055)),
      track(new THREE.MeshStandardMaterial({ color: labelColor, roughness: 0.45 }))
    );
    sideStrip.position.set(0, 0.72, 0.61);
    tGroup.add(sideStrip);
    // Sturdy paneled legs
    addBox(0.18, 0.74, 1.05, -1.78, 0.37, 0, walnutDarkMat, true, true, tGroup);
    addBox(0.18, 0.74, 1.05, 1.78, 0.37, 0, walnutDarkMat, true, true, tGroup);
    addBox(3.4, 0.52, 0.08, 0, 0.44, -0.42, panelMat, true, true, tGroup);
  };
  buildCounselTable(-3.55, 0x3b6ea5); // Plaintiff blue trim
  buildCounselTable(3.55, 0xb0483a); // Defendant crimson trim

  // Counsel chairs matching COURTROOM_SEATS
  for (const seat of COURTROOM_SEATS) {
    if (seat.id.startsWith('plaintiff_') || seat.id.startsWith('defendant_')) {
      buildChair(group, seat.x, seat.y, seat.z, seat.yaw, leatherMat, walnutDarkMat, brassMat, false, track);
    }
  }

  // === COURTROOM BAR DIVIDER (separating well from spectator gallery) ===
  const barZ = 1.6;
  addBox(6.8, 0.1, 0.22, -5.0, 0.96, barZ, walnutDarkMat);
  addBox(6.8, 0.1, 0.22, 5.0, 0.96, barZ, walnutDarkMat);
  addBox(6.8, 0.78, 0.12, -5.0, 0.45, barZ, panelMat);
  addBox(6.8, 0.78, 0.12, 5.0, 0.45, barZ, panelMat);
  // Gate posts with brass ball caps
  for (const gx of [-1.55, 1.55]) {
    addBox(0.26, 1.12, 0.26, gx, 0.56, barZ, walnutDarkMat);
    const cap = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 14, 14)), brassMat);
    cap.position.set(gx, 1.2, barZ);
    group.add(cap);
  }
  // Slightly ajar swinging double bar gates (adds life!)
  addBox(1.22, 0.76, 0.08, -0.82, 0.52, barZ + 0.18, walnutMat).rotation.y = -0.25;
  addBox(1.22, 0.76, 0.08, 0.82, 0.52, barZ - 0.14, walnutMat).rotation.y = 0.2;

  // === SPECTATOR GALLERY PEWS ===
  for (const pz of [3.35, 5.1, 6.85, 8.6]) {
    for (const px of [-3.4, 3.4]) {
      const pew = new THREE.Group();
      pew.position.set(px, 0, pz);
      group.add(pew);
      // Bench seat
      addBox(3.7, 0.09, 0.56, 0, 0.46, 0, walnutMat, true, true, pew);
      // Backrest (facing Judge at -Z)
      addBox(3.7, 0.56, 0.08, 0, 0.76, 0.26, panelMat, true, true, pew);
      addBox(3.76, 0.07, 0.12, 0, 1.06, 0.26, walnutDarkMat, true, true, pew);
      // Side armrests
      addBox(0.12, 0.72, 0.64, -1.85, 0.36, 0.02, walnutDarkMat, true, true, pew);
      addBox(0.12, 0.72, 0.64, 1.85, 0.36, 0.02, walnutDarkMat, true, true, pew);
    }
  }

  // === FLOATING GOLDEN SUNLIT DUST MOTES ===
  const dustCount = 130;
  const dustBasePositions = new Float32Array(dustCount * 3);
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    // Biased gently toward the left sunlit half of the courtroom
    const px = -7.6 + Math.random() * 14.0;
    const py = 0.8 + Math.random() * 5.6;
    const pz = -8.6 + Math.random() * 17.0;
    dustBasePositions[i * 3] = px;
    dustBasePositions[i * 3 + 1] = py;
    dustBasePositions[i * 3 + 2] = pz;
    dustPositions[i * 3] = px;
    dustPositions[i * 3 + 1] = py;
    dustPositions[i * 3 + 2] = pz;
  }
  const dustGeo = track(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = track(
    new THREE.PointsMaterial({
      map: textures.dustMoteTexture,
      color: 0xffdf9e,
      size: 0.14,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    })
  );
  const dustMotes = new THREE.Points(dustGeo, dustMat);
  dustMotes.frustumCulled = false;
  group.add(dustMotes);

  return {
    group,
    gavelPivot,
    gavelInteractMeshes,
    redButtonCap,
    redButtonMat,
    redButtonInteractMeshes,
    witnessHighlight,
    chandelierLights,
    dustMotes,
    dustBasePositions,
    wallPictureSlots,
    doorLeftPivot,
    doorRightPivot,
    boomboxGroup,
    boomboxWoofers,
    boomboxEqBars,
    boomboxLight,
    disposables,
  };
}

function buildChair(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  yaw: number,
  cushionMat: THREE.Material,
  woodMat: THREE.Material,
  brassMat: THREE.Material,
  isJudgeThrone: boolean,
  track: <T extends { dispose: () => void }>(obj: T) => T
): void {
  const c = new THREE.Group();
  c.position.set(x, y, z);
  c.rotation.y = yaw;
  parent.add(c);

  const w = isJudgeThrone ? 0.76 : 0.52;
  const d = isJudgeThrone ? 0.64 : 0.48;
  const backH = isJudgeThrone ? 1.15 : 0.58;

  const seat = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.1, d)), cushionMat);
  seat.position.set(0, 0.48, 0);
  seat.castShadow = true;
  seat.receiveShadow = true;
  c.add(seat);

  const back = new THREE.Mesh(track(new THREE.BoxGeometry(w, backH, 0.1)), cushionMat);
  back.position.set(0, 0.5 + backH / 2, -d / 2 + 0.05);
  back.castShadow = true;
  c.add(back);

  const frameTop = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.06, 0.08, 0.12)), woodMat);
  frameTop.position.set(0, 0.52 + backH, -d / 2 + 0.05);
  c.add(frameTop);

  if (isJudgeThrone) {
    const ornament = new THREE.Mesh(track(new THREE.SphereGeometry(0.08, 12, 12)), brassMat);
    ornament.position.set(0, 0.62 + backH, -d / 2 + 0.05);
    c.add(ornament);
  }

  for (const lx of [-w / 2 + 0.07, w / 2 - 0.07]) {
    for (const lz of [-d / 2 + 0.07, d / 2 - 0.07]) {
      const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.025, 0.46, 8)), woodMat);
      leg.position.set(lx, 0.23, lz);
      leg.castShadow = true;
      c.add(leg);
    }
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.06, d - 0.08)), woodMat);
    arm.position.set(lx, 0.68, 0);
    c.add(arm);
  }
}
