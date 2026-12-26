import * as THREE from 'three';
import type { CourtroomTextureSet } from './proceduralTextures';
import type { PhysicsPropKind } from './types';

export function buildPropMesh(
  kind: PhysicsPropKind,
  textures: CourtroomTextureSet
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(track(geo), track(mat));
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  switch (kind) {
    case 'sandwich': {
      // Hilarious layered exhibit sandwich!
      const bread = new THREE.MeshStandardMaterial({ color: 0xd9a86c, roughness: 0.85 });
      const lettuce = new THREE.MeshStandardMaterial({ color: 0x4ca64c, roughness: 0.72 });
      const tomato = new THREE.MeshStandardMaterial({ color: 0xc2322b, roughness: 0.35 });
      const cheese = new THREE.MeshStandardMaterial({ color: 0xecc43b, roughness: 0.45 });
      add(new THREE.BoxGeometry(0.26, 0.04, 0.24), bread, 0, -0.05, 0);
      add(new THREE.BoxGeometry(0.28, 0.02, 0.26), lettuce, 0, -0.02, 0).rotation.y = 0.2;
      add(new THREE.BoxGeometry(0.24, 0.02, 0.22), tomato, 0, 0.005, 0);
      add(new THREE.BoxGeometry(0.26, 0.018, 0.24), cheese, 0, 0.025, 0).rotation.y = -0.15;
      add(new THREE.BoxGeometry(0.26, 0.042, 0.24), bread, 0, 0.056, 0);
      break;
    }

    case 'gavel': {
      const wood = new THREE.MeshStandardMaterial({ map: textures.walnutColor, roughness: 0.38 });
      const brass = new THREE.MeshStandardMaterial({ color: 0xd4a24c, metalness: 0.9, roughness: 0.22 });
      const h = add(new THREE.CylinderGeometry(0.018, 0.022, 0.34, 10), wood, 0, 0, 0);
      h.rotation.z = Math.PI / 2;
      const head = add(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 12), wood, -0.15, 0, 0);
      head.rotation.x = Math.PI / 2;
      const b1 = add(new THREE.CylinderGeometry(0.053, 0.053, 0.018, 12), brass, -0.15, 0, 0.055);
      b1.rotation.x = Math.PI / 2;
      break;
    }

    case 'tomato': {
      const skin = new THREE.MeshStandardMaterial({
        color: 0xd9261c,
        roughness: 0.2,
        metalness: 0.05,
      });
      const leaf = new THREE.MeshStandardMaterial({ color: 0x2f7531, roughness: 0.7 });
      const body = add(new THREE.SphereGeometry(0.11, 18, 14), skin, 0, 0, 0);
      body.scale.set(1.06, 0.84, 1.06);
      // Leafy green calyx & short stem
      add(new THREE.CylinderGeometry(0.012, 0.016, 0.06, 8), leaf, 0, 0.105, 0);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const sepal = add(
          new THREE.ConeGeometry(0.024, 0.085, 5),
          leaf,
          Math.cos(a) * 0.036,
          0.09,
          Math.sin(a) * 0.036
        );
        sepal.rotation.z = -Math.cos(a) * 1.15;
        sepal.rotation.x = Math.sin(a) * 1.15;
      }
      break;
    }

    case 'dynamite': {
      const stickMat = new THREE.MeshStandardMaterial({
        color: 0x9c1e16,
        roughness: 0.56,
        metalness: 0.05,
      });
      const tapeMat = new THREE.MeshStandardMaterial({ color: 0x1b1918, roughness: 0.72 });
      const fuseMat = new THREE.MeshStandardMaterial({ color: 0xd8c79e, roughness: 0.9 });
      const sparkMat = new THREE.MeshStandardMaterial({
        color: 0xffe26b,
        emissive: 0xff7a00,
        emissiveIntensity: 2.2,
        roughness: 0.15,
      });
      // Bundle of 3 red sticks
      const offsets: Array<[number, number]> = [
        [-0.042, 0],
        [0.042, 0],
        [0, 0.068],
      ];
      for (const [ox, oz] of offsets) {
        add(new THREE.CylinderGeometry(0.038, 0.038, 0.34, 12), stickMat, ox, 0, oz);
      }
      // Two black binding bands
      for (const by of [-0.085, 0.085]) {
        const band = add(new THREE.CylinderGeometry(0.088, 0.088, 0.034, 16), tapeMat, 0, by, 0.022);
        band.scale.set(1.06, 1, 0.92);
      }
      // Fuse cord & glowing spark tip
      const fuse = add(new THREE.CylinderGeometry(0.008, 0.009, 0.14, 8), fuseMat, 0, 0.22, 0.02);
      fuse.rotation.z = -0.35;
      add(new THREE.SphereGeometry(0.026, 10, 10), sparkMat, 0.03, 0.29, 0.02);
      break;
    }

    case 'molotov': {
      // Classic green glass Molotov cocktail bottle with fuel, label, cloth rag & lit flame
      const glassMat = new THREE.MeshStandardMaterial({
        color: 0x247d34,
        transparent: true,
        opacity: 0.78,
        roughness: 0.14,
        metalness: 0.12,
      });
      const fuelMat = new THREE.MeshStandardMaterial({
        color: 0xd97b1e,
        emissive: 0x6b2800,
        emissiveIntensity: 0.28,
        transparent: true,
        opacity: 0.88,
        roughness: 0.2,
      });
      const labelMat = new THREE.MeshStandardMaterial({
        color: 0xe6dac0,
        roughness: 0.92,
      });
      const ragMat = new THREE.MeshStandardMaterial({
        color: 0xcbbca0,
        roughness: 0.96,
      });
      const flameOuterMat = new THREE.MeshStandardMaterial({
        color: 0xff5a00,
        emissive: 0xff4500,
        emissiveIntensity: 2.6,
        transparent: true,
        opacity: 0.92,
        roughness: 0.2,
      });
      const flameCoreMat = new THREE.MeshStandardMaterial({
        color: 0xfff08a,
        emissive: 0xffc83b,
        emissiveIntensity: 3.1,
        roughness: 0.15,
      });

      // Rounded base & main green bottle cylinder
      add(new THREE.CylinderGeometry(0.068, 0.072, 0.20, 16), glassMat, 0, -0.05, 0);
      add(new THREE.CylinderGeometry(0.068, 0.062, 0.022, 16), glassMat, 0, -0.16, 0);
      // Amber liquid fuel inside (~75% full)
      add(new THREE.CylinderGeometry(0.059, 0.061, 0.155, 14), fuelMat, 0, -0.065, 0);
      // Paper label wrap around belly
      const lbl = add(new THREE.CylinderGeometry(0.0715, 0.0725, 0.072, 16), labelMat, 0, -0.06, 0);
      lbl.castShadow = false;
      // Tapered shoulder & long bottle neck
      const shoulder = add(new THREE.SphereGeometry(0.068, 16, 12), glassMat, 0, 0.05, 0);
      shoulder.scale.set(1, 0.85, 1);
      add(new THREE.CylinderGeometry(0.024, 0.033, 0.115, 14), glassMat, 0, 0.132, 0);
      // Thickened glass lip ring
      const lip = add(new THREE.TorusGeometry(0.024, 0.006, 8, 14), glassMat, 0, 0.188, 0);
      lip.rotation.x = Math.PI / 2;

      // Cloth rag stuffed into neck and hanging over side
      add(new THREE.CylinderGeometry(0.019, 0.017, 0.055, 10), ragMat, 0, 0.202, 0);
      const tail1 = add(new THREE.BoxGeometry(0.026, 0.075, 0.012), ragMat, 0.022, 0.215, 0.004);
      tail1.rotation.z = -0.58;
      const tail2 = add(new THREE.BoxGeometry(0.024, 0.055, 0.010), ragMat, 0.044, 0.175, 0.012);
      tail2.rotation.z = -0.18;
      tail2.rotation.x = 0.25;

      // Glowing flame sitting at top of wick
      const flameOuter = add(new THREE.ConeGeometry(0.034, 0.105, 10), flameOuterMat, 0.026, 0.268, 0.006);
      flameOuter.castShadow = false;
      const flameCore = add(new THREE.ConeGeometry(0.018, 0.065, 8), flameCoreMat, 0.026, 0.255, 0.006);
      flameCore.castShadow = false;
      break;
    }

    case 'briefcase': {
      const leather = new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.48, metalness: 0.1 });
      const brass = new THREE.MeshStandardMaterial({ color: 0xd4a24c, metalness: 0.92, roughness: 0.24 });
      add(new THREE.BoxGeometry(0.46, 0.32, 0.12), leather, 0, 0, 0);
      add(new THREE.BoxGeometry(0.14, 0.03, 0.04), leather, 0, 0.19, 0);
      add(new THREE.BoxGeometry(0.05, 0.04, 0.13), brass, -0.13, 0.05, 0);
      add(new THREE.BoxGeometry(0.05, 0.04, 0.13), brass, 0.13, 0.05, 0);
      break;
    }

    case 'mug': {
      const ceramic = new THREE.MeshStandardMaterial({ color: 0xeee8da, roughness: 0.22, metalness: 0.05 });
      const coffee = new THREE.MeshStandardMaterial({ color: 0x2b160c, roughness: 0.12 });
      add(new THREE.CylinderGeometry(0.075, 0.068, 0.16, 16), ceramic, 0, 0, 0);
      add(new THREE.CylinderGeometry(0.065, 0.065, 0.02, 14), coffee, 0, 0.072, 0);
      const handle = add(new THREE.TorusGeometry(0.045, 0.012, 8, 14, Math.PI), ceramic, 0.07, 0, 0);
      handle.rotation.z = -Math.PI / 2;
      break;
    }

    case 'paper_stack': {
      const paper = new THREE.MeshStandardMaterial({ map: textures.paperTexture, roughness: 0.9 });
      const side = new THREE.MeshStandardMaterial({ color: 0xe6decb, roughness: 0.92 });
      add(new THREE.BoxGeometry(0.32, 0.14, 0.4), side, 0, 0, 0);
      const top = add(new THREE.BoxGeometry(0.325, 0.01, 0.405), paper, 0, 0.075, 0);
      top.rotation.y = 0.08;
      const top2 = add(new THREE.BoxGeometry(0.32, 0.008, 0.4), paper, 0.02, 0.084, -0.01);
      top2.rotation.y = -0.14;
      break;
    }

    case 'folder': {
      const manila = new THREE.MeshStandardMaterial({ color: 0xd4b270, roughness: 0.85 });
      const paper = new THREE.MeshStandardMaterial({ map: textures.paperTexture, roughness: 0.9 });
      add(new THREE.BoxGeometry(0.32, 0.05, 0.4), manila, 0, 0, 0);
      add(new THREE.BoxGeometry(0.28, 0.02, 0.36), paper, 0, 0.02, 0.03);
      break;
    }

    case 'book': {
      const cover = new THREE.MeshStandardMaterial({ color: 0x5f1c20, roughness: 0.68 });
      const pages = new THREE.MeshStandardMaterial({ color: 0xefe7d4, roughness: 0.92 });
      const brass = new THREE.MeshStandardMaterial({ color: 0xd4a24c, metalness: 0.85, roughness: 0.3 });
      add(new THREE.BoxGeometry(0.34, 0.11, 0.44), cover, 0, 0, 0);
      add(new THREE.BoxGeometry(0.31, 0.085, 0.41), pages, 0.016, 0, 0);
      add(new THREE.BoxGeometry(0.02, 0.09, 0.24), brass, -0.172, 0, 0);
      break;
    }

    case 'stamp': {
      const wood = new THREE.MeshStandardMaterial({ map: textures.walnutColor, roughness: 0.45 });
      const rubber = new THREE.MeshStandardMaterial({ color: 0x8d2424, roughness: 0.82 });
      add(new THREE.BoxGeometry(0.14, 0.04, 0.09), rubber, 0, -0.055, 0);
      add(new THREE.CylinderGeometry(0.026, 0.032, 0.12, 10), wood, 0, 0.02, 0);
      add(new THREE.SphereGeometry(0.042, 12, 12), wood, 0, 0.09, 0);
      break;
    }

    case 'shoe': {
      const leather = new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.45 });
      const sole = new THREE.MeshStandardMaterial({ color: 0x161413, roughness: 0.8 });
      add(new THREE.BoxGeometry(0.13, 0.04, 0.34), sole, 0, -0.06, 0);
      add(new THREE.BoxGeometry(0.12, 0.09, 0.3), leather, 0, 0.0, 0.01);
      add(new THREE.BoxGeometry(0.12, 0.09, 0.13), leather, 0, 0.06, -0.08);
      break;
    }

    case 'pitcher': {
      const glass = new THREE.MeshStandardMaterial({
        color: 0xd9eef5,
        transparent: true,
        opacity: 0.68,
        roughness: 0.12,
        metalness: 0.1,
      });
      const water = new THREE.MeshStandardMaterial({ color: 0x6ba7bd, transparent: true, opacity: 0.65, roughness: 0.1 });
      add(new THREE.CylinderGeometry(0.09, 0.115, 0.28, 16), glass, 0, 0, 0);
      add(new THREE.CylinderGeometry(0.082, 0.105, 0.19, 14), water, 0, -0.035, 0);
      const handle = add(new THREE.TorusGeometry(0.075, 0.014, 8, 14, Math.PI), glass, 0.1, 0.01, 0);
      handle.rotation.z = -Math.PI / 2;
      break;
    }

    case 'chair': {
      const wood = new THREE.MeshStandardMaterial({ map: textures.walnutColor, roughness: 0.55 });
      const seatMat = new THREE.MeshStandardMaterial({ color: 0x4b1d19, roughness: 0.6 });
      add(new THREE.BoxGeometry(0.5, 0.07, 0.48), seatMat, 0, 0.02, 0);
      add(new THREE.BoxGeometry(0.5, 0.48, 0.07), wood, 0, 0.28, -0.21);
      for (const lx of [-0.2, 0.2]) {
        for (const lz of [-0.19, 0.19]) {
          add(new THREE.CylinderGeometry(0.026, 0.022, 0.44, 8), wood, lx, -0.22, lz);
        }
      }
      break;
    }

    case 'plant': {
      const pot = new THREE.MeshStandardMaterial({ color: 0x8b4c30, roughness: 0.78 });
      const soil = new THREE.MeshStandardMaterial({ color: 0x2b1c12, roughness: 0.95 });
      const leaf = new THREE.MeshStandardMaterial({ color: 0x2f6b3c, roughness: 0.72 });
      add(new THREE.CylinderGeometry(0.26, 0.2, 0.46, 14), pot, 0, -0.32, 0);
      add(new THREE.CylinderGeometry(0.23, 0.23, 0.04, 12), soil, 0, -0.09, 0);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const frond = add(new THREE.ConeGeometry(0.11, 0.62, 6), leaf, Math.cos(a) * 0.14, 0.16, Math.sin(a) * 0.14);
        frond.rotation.z = -Math.cos(a) * 0.52;
        frond.rotation.x = Math.sin(a) * 0.52;
      }
      break;
    }

    case 'trash_can': {
      const metal = new THREE.MeshStandardMaterial({ color: 0x3b3d40, metalness: 0.76, roughness: 0.36 });
      const rim = new THREE.MeshStandardMaterial({ color: 0xd4a24c, metalness: 0.85, roughness: 0.28 });
      add(new THREE.CylinderGeometry(0.24, 0.19, 0.62, 16), metal, 0, 0, 0);
      const r = add(new THREE.TorusGeometry(0.24, 0.018, 8, 18), rim, 0, 0.31, 0);
      r.rotation.x = Math.PI / 2;
      break;
    }

    case 'mic_stand': {
      const dark = new THREE.MeshStandardMaterial({ color: 0x232326, metalness: 0.8, roughness: 0.3 });
      const brass = new THREE.MeshStandardMaterial({ color: 0xd4a24c, metalness: 0.9, roughness: 0.25 });
      add(new THREE.CylinderGeometry(0.16, 0.18, 0.05, 16), dark, 0, -0.69, 0);
      add(new THREE.CylinderGeometry(0.018, 0.022, 1.38, 10), brass, 0, 0.02, 0);
      add(new THREE.SphereGeometry(0.055, 12, 12), dark, 0, 0.73, 0);
      break;
    }

    case 'confetti_cannon': {
      const barrelMat = new THREE.MeshStandardMaterial({ color: 0xb92238, roughness: 0.34, metalness: 0.18 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6b84d, roughness: 0.24, metalness: 0.88 });
      const gripMat = new THREE.MeshStandardMaterial({ color: 0x211d1a, roughness: 0.72, metalness: 0.15 });
      const darkMuzzle = new THREE.MeshStandardMaterial({ color: 0x110d0b, roughness: 0.9 });

      // Main forward-pointing cannon tube along +Z
      const barrel = add(new THREE.CylinderGeometry(0.072, 0.058, 0.48, 16), barrelMat, 0, 0.02, 0.02);
      barrel.rotation.x = Math.PI / 2;

      // Flared brass muzzle & bands
      const muzzle = add(new THREE.CylinderGeometry(0.095, 0.072, 0.11, 16), goldMat, 0, 0.02, 0.29);
      muzzle.rotation.x = Math.PI / 2;
      const bore = add(new THREE.CylinderGeometry(0.068, 0.068, 0.02, 14), darkMuzzle, 0, 0.02, 0.34);
      bore.rotation.x = Math.PI / 2;
      const rearCap = add(new THREE.CylinderGeometry(0.062, 0.056, 0.06, 14), goldMat, 0, 0.02, -0.23);
      rearCap.rotation.x = Math.PI / 2;
      const midRing = add(new THREE.CylinderGeometry(0.069, 0.069, 0.036, 14), goldMat, 0, 0.02, 0.08);
      midRing.rotation.x = Math.PI / 2;

      // Pistol grip
      const grip = add(new THREE.BoxGeometry(0.048, 0.16, 0.068), gripMat, 0, -0.09, -0.09);
      grip.rotation.x = 0.22;

      // Colorful foil chips peeking out of the muzzle
      const chipColors = [0xff4b7d, 0x38bdf8, 0xfacc15, 0x4ade80, 0xc084fc];
      chipColors.forEach((col, i) => {
        const chipMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.22, metalness: 0.4 });
        const a = (i / chipColors.length) * Math.PI * 2;
        const chip = add(
          new THREE.BoxGeometry(0.026, 0.026, 0.008),
          chipMat,
          Math.cos(a) * 0.028,
          0.02 + Math.sin(a) * 0.028,
          0.345
        );
        chip.rotation.set(a * 0.5, a, a * 0.7);
      });
      break;
    }

    case 'megaphone': {
      const hornMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.28, metalness: 0.14 });
      const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.34, metalness: 0.18 });
      const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a84e, roughness: 0.25, metalness: 0.85 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.76, metalness: 0.2 });

      // Main flared bullhorn cone pointing along +Z (mouth cup at -Z)
      const cone = add(new THREE.CylinderGeometry(0.145, 0.052, 0.36, 20, 1, true), hornMat, 0, 0.02, 0.05);
      cone.rotation.x = Math.PI / 2;
      const innerDark = add(new THREE.CylinderGeometry(0.138, 0.048, 0.34, 18, 1, true), darkMat, 0, 0.02, 0.055);
      innerDark.rotation.x = Math.PI / 2;

      // Red front lip & brass collar
      const frontRim = add(new THREE.TorusGeometry(0.145, 0.015, 10, 24), redMat, 0, 0.02, 0.23);
      frontRim.rotation.z = 0;
      const rearBody = add(new THREE.CylinderGeometry(0.056, 0.048, 0.14, 16), redMat, 0, 0.02, -0.17);
      rearBody.rotation.x = Math.PI / 2;
      const brassBand = add(new THREE.CylinderGeometry(0.064, 0.064, 0.032, 16), brassMat, 0, 0.02, -0.1);
      brassBand.rotation.x = Math.PI / 2;

      // Rubber mouthpiece cup & grille
      const mouthCup = add(new THREE.CylinderGeometry(0.048, 0.036, 0.055, 16), darkMat, 0, 0.02, -0.255);
      mouthCup.rotation.x = Math.PI / 2;
      // Central speaker phase cone inside the horn
      const phaseCone = add(new THREE.ConeGeometry(0.036, 0.09, 12), brassMat, 0, 0.02, 0.04);
      phaseCone.rotation.x = Math.PI / 2;

      // Pistol grip & side PA button
      const grip = add(new THREE.BoxGeometry(0.042, 0.15, 0.062), darkMat, 0, -0.09, -0.12);
      grip.rotation.x = 0.24;
      add(new THREE.BoxGeometry(0.024, 0.032, 0.026), redMat, 0, -0.035, -0.08);
      break;
    }
  }

  return {
    group,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
