import * as THREE from 'three';

export interface CourtroomTextureSet {
  floorColor: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  walnutColor: THREE.CanvasTexture;
  walnutBump: THREE.CanvasTexture;
  walnutPanel: THREE.CanvasTexture;
  plasterColor: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  carpetColor: THREE.CanvasTexture;
  sealTexture: THREE.CanvasTexture;
  paperTexture: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dustMoteTexture: THREE.CanvasTexture;
  splatterTextures: THREE.CanvasTexture[];
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createCourtroomTextures(maxAnisotropy: number): CourtroomTextureSet {
  const all: THREE.Texture[] = [];
  const register = (tex: THREE.CanvasTexture, isColor: boolean, repeatX = 1, repeatY = 1) => {
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    if (repeatX > 1 || repeatY > 1) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    all.push(tex);
    return tex;
  };

  // 1. Herringbone / Plank Oak Courtroom Floor + Roughness + Bump
  const [fc, fctx] = makeCanvas(512, 512);
  const [frc, frctx] = makeCanvas(512, 512);
  const [fbc, fbctx] = makeCanvas(512, 512);
  const randFloor = seededRand(42);
  fctx.fillStyle = '#382112';
  fctx.fillRect(0, 0, 512, 512);
  frctx.fillStyle = '#d0d0d0';
  frctx.fillRect(0, 0, 512, 512);
  fbctx.fillStyle = '#262626';
  fbctx.fillRect(0, 0, 512, 512);

  const plankRows = 8;
  const plankH = 512 / plankRows;
  for (let r = 0; r < plankRows; r++) {
    const offset = (r % 2) * 128;
    for (let c = -1; c < 3; c++) {
      const x = c * 256 + offset;
      const y = r * plankH;
      const lum = 82 + Math.floor(randFloor() * 34);
      const rCol = lum + 28;
      const gCol = Math.floor(lum * 0.72) + 8;
      const bCol = Math.floor(lum * 0.41);
      fctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
      fctx.fillRect(x + 2, y + 2, 252, plankH - 4);

      // Subtle bevel edge highlight on top of plank
      fctx.fillStyle = 'rgba(255, 224, 180, 0.08)';
      fctx.fillRect(x + 2, y + 2, 252, 3);
      fctx.fillStyle = 'rgba(22, 12, 6, 0.25)';
      fctx.fillRect(x + 2, y + plankH - 5, 252, 3);

      const rough = Math.floor(72 + randFloor() * 52);
      frctx.fillStyle = `rgb(${rough},${rough},${rough})`;
      frctx.fillRect(x + 2, y + 2, 252, plankH - 4);

      const bVal = Math.floor(172 + randFloor() * 36);
      fbctx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      fbctx.fillRect(x + 2, y + 2, 252, plankH - 4);

      // Fine oak grain lines (color + bump)
      fctx.lineWidth = 1.2;
      fbctx.lineWidth = 1.1;
      for (let g = 0; g < 8; g++) {
        const gy = y + 6 + randFloor() * (plankH - 12);
        const c1 = (randFloor() - 0.5) * 6;
        const c2 = (randFloor() - 0.5) * 6;
        fctx.strokeStyle = `rgba(38, 22, 10, ${0.14 + randFloor() * 0.16})`;
        fctx.beginPath();
        fctx.moveTo(x + 2, gy);
        fctx.bezierCurveTo(x + 80, gy + c1, x + 170, gy + c2, x + 254, gy);
        fctx.stroke();

        fbctx.strokeStyle = `rgba(90, 90, 90, ${0.28 + randFloor() * 0.22})`;
        fbctx.beginPath();
        fbctx.moveTo(x + 2, gy);
        fbctx.bezierCurveTo(x + 80, gy + c1, x + 170, gy + c2, x + 254, gy);
        fbctx.stroke();
      }
    }
  }
  const floorColor = register(new THREE.CanvasTexture(fc), true, 5, 6);
  const floorRoughness = register(new THREE.CanvasTexture(frc), false, 5, 6);
  const floorBump = register(new THREE.CanvasTexture(fbc), false, 5, 6);

  // 2. Rich Walnut Wood + Bump
  const [wc, wctx] = makeCanvas(512, 512);
  const [wbc, wbctx] = makeCanvas(512, 512);
  const randWood = seededRand(101);
  wctx.fillStyle = '#422716';
  wctx.fillRect(0, 0, 512, 512);
  wbctx.fillStyle = '#8a8a8a';
  wbctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 160; i++) {
    const y = randWood() * 512;
    const h = 1.2 + randWood() * 4.2;
    const light = randWood() > 0.5;
    wctx.fillStyle = light ? 'rgba(104,64,38,0.28)' : 'rgba(22,12,5,0.32)';
    wctx.fillRect(0, y, 512, h);
    wbctx.fillStyle = light ? 'rgba(210,210,210,0.26)' : 'rgba(42,42,42,0.32)';
    wbctx.fillRect(0, y, 512, h);
  }
  const walnutColor = register(new THREE.CanvasTexture(wc), true, 2, 2);
  const walnutBump = register(new THREE.CanvasTexture(wbc), false, 2, 2);

  // 3. Recessed Walnut Wall Paneling with bevel highlight & shadow
  const [pc, pctx] = makeCanvas(512, 512);
  pctx.drawImage(wc, 0, 0);
  pctx.strokeStyle = 'rgba(14, 7, 3, 0.8)';
  pctx.lineWidth = 14;
  pctx.strokeRect(24, 24, 464, 464);
  pctx.strokeStyle = 'rgba(165, 114, 72, 0.45)';
  pctx.lineWidth = 4;
  pctx.strokeRect(42, 42, 428, 428);
  pctx.strokeStyle = 'rgba(20, 10, 4, 0.55)';
  pctx.lineWidth = 6;
  pctx.strokeRect(60, 60, 392, 392);
  const walnutPanel = register(new THREE.CanvasTexture(pc), true, 4, 1);

  // 4. Warm Cream Courthouse Plaster + Bump
  const [plc, plctx] = makeCanvas(256, 256);
  const [plbc, plbctx] = makeCanvas(256, 256);
  const randPl = seededRand(202);
  plctx.fillStyle = '#d4c7b0';
  plctx.fillRect(0, 0, 256, 256);
  plbctx.fillStyle = '#808080';
  plbctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2800; i++) {
    const px = randPl() * 256;
    const py = randPl() * 256;
    const v = 194 + Math.floor(randPl() * 32);
    plctx.fillStyle = `rgba(${v},${v - 12},${v - 28},0.19)`;
    plctx.fillRect(px, py, 3, 3);
    const bv = 95 + Math.floor(randPl() * 85);
    plbctx.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
    plbctx.fillRect(px, py, 3, 3);
  }
  const plasterColor = register(new THREE.CanvasTexture(plc), true, 4, 2);
  const plasterBump = register(new THREE.CanvasTexture(plbc), false, 4, 2);

  // 5. Burgundy Aisle Carpet Runner with Brass Border
  const [cc, cctx] = makeCanvas(256, 512);
  cctx.fillStyle = '#5a1e21';
  cctx.fillRect(0, 0, 256, 512);
  const randCarp = seededRand(303);
  for (let i = 0; i < 3200; i++) {
    cctx.fillStyle = randCarp() > 0.5 ? 'rgba(122,40,42,0.22)' : 'rgba(42,10,12,0.24)';
    cctx.fillRect(randCarp() * 256, randCarp() * 512, 2, 4);
  }
  cctx.fillStyle = '#b48a3e';
  cctx.fillRect(14, 0, 8, 512);
  cctx.fillRect(234, 0, 8, 512);
  cctx.fillStyle = '#d4a957';
  cctx.fillRect(28, 0, 3, 512);
  cctx.fillRect(225, 0, 3, 512);
  const carpetColor = register(new THREE.CanvasTexture(cc), true, 1, 5);

  // 6. Courtroom Brass Seal Crest
  const [sc, sctx] = makeCanvas(512, 512);
  sctx.clearRect(0, 0, 512, 512);
  const grad = sctx.createRadialGradient(256, 256, 20, 256, 256, 240);
  grad.addColorStop(0, '#e5bc69');
  grad.addColorStop(0.75, '#a87b2d');
  grad.addColorStop(1, '#5e4214');
  sctx.fillStyle = grad;
  sctx.beginPath();
  sctx.arc(256, 256, 240, 0, Math.PI * 2);
  sctx.fill();
  sctx.strokeStyle = '#33220a';
  sctx.lineWidth = 10;
  sctx.stroke();

  sctx.strokeStyle = '#2d1c06';
  sctx.lineWidth = 5;
  sctx.beginPath();
  sctx.arc(256, 256, 186, 0, Math.PI * 2);
  sctx.stroke();

  // Inner dark navy seal ring
  sctx.fillStyle = '#24303e';
  sctx.beginPath();
  sctx.arc(256, 256, 182, 0, Math.PI * 2);
  sctx.fill();

  // Stylized scales of justice (slightly tilted for comedic charm!)
  sctx.save();
  sctx.translate(256, 260);
  sctx.strokeStyle = '#e5bc69';
  sctx.fillStyle = '#e5bc69';
  sctx.lineWidth = 10;
  // Pillar
  sctx.beginPath();
  sctx.moveTo(0, -100);
  sctx.lineTo(0, 95);
  sctx.stroke();
  sctx.fillRect(-52, 92, 104, 16);
  // Tilted crossbar
  sctx.rotate(-0.14);
  sctx.beginPath();
  sctx.moveTo(-105, -72);
  sctx.lineTo(105, -72);
  sctx.stroke();
  // Left & Right pans
  sctx.lineWidth = 5;
  for (const sx of [-100, 100]) {
    sctx.beginPath();
    sctx.moveTo(sx, -72);
    sctx.lineTo(sx - 34, 8);
    sctx.moveTo(sx, -72);
    sctx.lineTo(sx + 34, 8);
    sctx.stroke();
    sctx.beginPath();
    sctx.arc(sx, 8, 36, 0, Math.PI);
    sctx.fill();
  }
  sctx.restore();

  // Curved text
  sctx.fillStyle = '#241605';
  sctx.font = 'bold 34px Georgia, serif';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillText('CHAOTIC COURT', 256, 56);
  sctx.fillText('ORDER OPTIONAL', 256, 458);

  const sealTexture = register(new THREE.CanvasTexture(sc), true);

  // 7. Legal Paper Brief Texture
  const [prc, prctx] = makeCanvas(256, 320);
  prctx.fillStyle = '#f3ecda';
  prctx.fillRect(0, 0, 256, 320);
  prctx.fillStyle = '#2e2620';
  prctx.fillRect(28, 30, 120, 12);
  prctx.fillStyle = '#8b2626';
  prctx.fillRect(168, 28, 60, 16);
  prctx.fillStyle = 'rgba(40, 34, 28, 0.45)';
  for (let y = 68; y < 290; y += 16) {
    prctx.fillRect(28, y, 160 + ((y * 37) % 44), 4);
  }
  const paperTexture = register(new THREE.CanvasTexture(prc), true);

  // 8. Soft Radial Contact Shadow
  const [csc, csctx] = makeCanvas(128, 128);
  const csGrad = csctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  csGrad.addColorStop(0, 'rgba(10, 6, 4, 0.58)');
  csGrad.addColorStop(0.55, 'rgba(10, 6, 4, 0.24)');
  csGrad.addColorStop(1, 'rgba(10, 6, 4, 0)');
  csctx.fillStyle = csGrad;
  csctx.fillRect(0, 0, 128, 128);
  const contactShadow = register(new THREE.CanvasTexture(csc), true);

  // 9. Realistic dark-red non-graphic liquid splatter decal variants
  const splatterTextures: THREE.CanvasTexture[] = [];
  for (let v = 0; v < 4; v++) {
    const [spC, spCtx] = makeCanvas(256, 256);
    const rng = seededRand(700 + v * 91);
    spCtx.clearRect(0, 0, 256, 256);
    const blobs = 16 + Math.floor(rng() * 14);
    for (let i = 0; i < blobs; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = i === 0 ? 0 : Math.pow(rng(), 0.72) * 86;
      const bx = 128 + Math.cos(ang) * dist;
      const by = 128 + Math.sin(ang) * dist;
      const rad = i < 4 ? 26 + rng() * 24 : 5 + rng() * 16;
      const dark = Math.floor(54 + rng() * 44);
      spCtx.fillStyle = `rgba(${dark}, 6, 6, ${0.78 + rng() * 0.2})`;
      spCtx.beginPath();
      spCtx.ellipse(bx, by, rad, rad * (0.72 + rng() * 0.4), ang, 0, Math.PI * 2);
      spCtx.fill();
    }
    // Fine mist speckles around outer edge
    for (let i = 0; i < 42; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = 52 + rng() * 68;
      const rx = 128 + Math.cos(ang) * dist;
      const ry = 128 + Math.sin(ang) * dist;
      const rad = 1.5 + rng() * 4;
      const dark = Math.floor(60 + rng() * 50);
      spCtx.fillStyle = `rgba(${dark}, 8, 8, ${0.55 + rng() * 0.35})`;
      spCtx.beginPath();
      spCtx.arc(rx, ry, rad, 0, Math.PI * 2);
      spCtx.fill();
    }
    splatterTextures.push(register(new THREE.CanvasTexture(spC), true));
  }

  // 10. Soft golden dust-mote sprite texture
  const [dmc, dmctx] = makeCanvas(64, 64);
  const dmGrad = dmctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  dmGrad.addColorStop(0, 'rgba(255, 238, 195, 1)');
  dmGrad.addColorStop(0.35, 'rgba(255, 214, 140, 0.52)');
  dmGrad.addColorStop(1, 'rgba(255, 198, 110, 0)');
  dmctx.fillStyle = dmGrad;
  dmctx.fillRect(0, 0, 64, 64);
  const dustMoteTexture = register(new THREE.CanvasTexture(dmc), true);

  return {
    floorColor,
    floorRoughness,
    floorBump,
    walnutColor,
    walnutBump,
    walnutPanel,
    plasterColor,
    plasterBump,
    carpetColor,
    sealTexture,
    paperTexture,
    contactShadow,
    dustMoteTexture,
    splatterTextures,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}
