import * as THREE from 'three';
import type { CourtroomTextureSet } from './proceduralTextures';
import { COURTROOM_SEATS } from './types';

export interface CourtroomBuildResult {
  group: THREE.Group;
  gavelPivot: THREE.Group;
  gavelInteractMeshes: THREE.Object3D[];
  redButtonCap: THREE.Mesh;
  redButtonMat: THREE.MeshStandardMaterial;
  redButtonInteractMeshes: THREE.Object3D[];
  witnessHighlight: THREE.Mesh;
  chandelierLights: THREE.PointLight[];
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

  // Materials palette with strong roughness/metalness contrast
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.floorColor,
      roughnessMap: textures.floorRoughness,
      roughness: 0.72,
      metalness: 0.04,
    })
  );
  const walnutMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.walnutColor,
      roughness: 0.56,
      metalness: 0.05,
    })
  );
  const walnutDarkMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.walnutColor,
      color: 0x80604a,
      roughness: 0.44,
      metalness: 0.08,
    })
  );
  const panelMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.walnutPanel,
      roughness: 0.62,
      metalness: 0.04,
    })
  );
  const plasterMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.plasterColor,
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const carpetMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.carpetColor,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd2a44e,
      roughness: 0.24,
      metalness: 0.92,
    })
  );
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2b2826,
      roughness: 0.36,
      metalness: 0.85,
    })
  );
  const leatherMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x451a17,
      roughness: 0.58,
      metalness: 0.06,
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
  }

  // Brass wall sconces on RIGHT wall
  for (const sz of [-5.2, 0.2, 5.6]) {
    const sconce = new THREE.Group();
    sconce.position.set(8.52, 4.15, sz);
    group.add(sconce);
    addBox(0.08, 0.45, 0.18, 0, 0, 0, brassMat, false, false, sconce);
    const bulb = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.1, 0.14, 0.26, 12)),
      track(
        new THREE.MeshStandardMaterial({
          color: 0xffe4ad,
          emissive: 0xffb85c,
          emissiveIntensity: 1.15,
          roughness: 0.2,
        })
      )
    );
    bulb.position.set(-0.22, 0.12, 0);
    sconce.add(bulb);
  }

  // Grand framed courtroom brass seal above the Judge's bench
  const sealMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(1.38, 1.38, 0.1, 48)),
    [
      brassMat,
      track(
        new THREE.MeshStandardMaterial({
          map: textures.sealTexture,
          roughness: 0.28,
          metalness: 0.65,
        })
      ),
      brassMat,
    ]
  );
  sealMesh.rotation.x = Math.PI / 2;
  sealMesh.position.set(0, 4.85, -10.16);
  group.add(sealMesh);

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

  // Grand double entrance doors on rear wall (z = 10.35)
  const doorFrame = new THREE.Group();
  doorFrame.position.set(0, 0, 10.32);
  group.add(doorFrame);
  addBox(3.1, 3.45, 0.26, 0, 1.725, 0, walnutDarkMat, false, true, doorFrame);
  addBox(1.26, 3.1, 0.14, -0.66, 1.55, -0.1, panelMat, false, true, doorFrame);
  addBox(1.26, 3.1, 0.14, 0.66, 1.55, -0.1, panelMat, false, true, doorFrame);
  addBox(0.08, 0.38, 0.14, -0.14, 1.38, -0.22, brassMat, false, false, doorFrame);
  addBox(0.08, 0.38, 0.14, 0.14, 1.38, -0.22, brassMat, false, false, doorFrame);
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
    new THREE.MeshStandardMaterial({
      color: 0xcc1818,
      emissive: 0x7a0808,
      emissiveIntensity: 0.42,
      roughness: 0.16,
      metalness: 0.08,
    })
  );
  const redButtonCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.21, 0.22, 0.15, 28)), redButtonMat);
  redButtonCap.position.y = 0.255;
  redButtonCap.castShadow = true;
  redButtonCap.userData.interactable = 'red_button';
  redButtonGroup.add(redButtonCap);
  const redButtonInteractMeshes: THREE.Object3D[] = [btnBase, btnBezel, redButtonCap];

  // Banker's lamp on Judge's bench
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

  return {
    group,
    gavelPivot,
    gavelInteractMeshes,
    redButtonCap,
    redButtonMat,
    redButtonInteractMeshes,
    witnessHighlight,
    chandelierLights,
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
