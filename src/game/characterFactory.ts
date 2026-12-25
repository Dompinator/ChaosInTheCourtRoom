import * as THREE from 'three';
import {
  HAIR_COLOR_HEX,
  ROLE_COLORS,
  ROLE_LABELS,
  type CourtRole,
  type EmoteKind,
  type PlayerSkin,
  type PlayerState,
} from './types';

export interface CharacterRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  speakingRing: THREE.Mesh;
  judgeWig: THREE.Group;
  judgeRobeTrim: THREE.Group;
  suitTie: THREE.Mesh;
  shirtFront: THREE.Mesh;
  torsoMesh: THREE.Mesh;
  hairCap: THREE.Mesh;
  hairMat: THREE.MeshStandardMaterial;
  girlExtras: THREE.Group;
  girlPonytailL: THREE.Group;
  girlPonytailR: THREE.Group;
  furryExtras: THREE.Group;
  furryTail: THREE.Group;
  magnetRig: THREE.Group;
  faceMat: THREE.MeshBasicMaterial;
  faceCanvas: HTMLCanvasElement;
  faceTex: THREE.CanvasTexture;
  tearLeft: THREE.Mesh;
  tearRight: THREE.Mesh;
  nameSprite: THREE.Sprite;
  speechSprite: THREE.Sprite;
  jacketMat: THREE.MeshStandardMaterial;
  tieMat: THREE.MeshStandardMaterial;
  lastRole: CourtRole;
  lastName: string;
  lastSpeechText: string | null;
  lastSpeaking: boolean;
  lastMuted: boolean;
  lastSkinKey: string;
  lastFaceKey: string;
  walkPhase: number;
  bouncePos: number;
  bounceVel: number;
  currentX: number;
  currentY: number;
  currentZ: number;
  currentYaw: number;
  dispose: () => void;
}

const SKIN_TONES = [0xf2c9a6, 0xdca57c, 0xa86f49, 0x6f462c, 0xe8bc98];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function drawNameplate(
  canvas: HTMLCanvasElement,
  name: string,
  role: CourtRole,
  isSpeaking: boolean,
  isMuted: boolean
): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(20, 15, 12, 0.84)';
  ctx.strokeStyle = isSpeaking ? '#d4a24c' : 'rgba(245, 239, 228, 0.25)';
  ctx.lineWidth = isSpeaking ? 4 : 2;
  ctx.beginPath();
  ctx.roundRect(12, 10, canvas.width - 24, canvas.height - 20, 14);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f5efe4';
  ctx.font = 'bold 28px "Plus Jakarta Sans", system-ui, sans-serif';
  const suffix = isMuted ? ' [MUTED]' : isSpeaking ? ' •' : '';
  ctx.fillText(name.slice(0, 18) + suffix, canvas.width / 2, 39);

  ctx.fillStyle = ROLE_COLORS[role];
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(ROLE_LABELS[role], canvas.width / 2, 71);
}

function drawSpeechBubble(canvas: HTMLCanvasElement, text: string): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!text) return;

  const isObj = text.startsWith('OBJECTION');
  const isUwu = text.startsWith('UWU');
  ctx.fillStyle = isObj ? '#7d1b1b' : isUwu ? '#ffe4f0' : '#f5efe4';
  ctx.strokeStyle = isObj ? '#f5d27a' : isUwu ? '#d96b9a' : '#2c221b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(10, 10, canvas.width - 20, canvas.height - 34, 16);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(canvas.width / 2 - 14, canvas.height - 24);
  ctx.lineTo(canvas.width / 2, canvas.height - 6);
  ctx.lineTo(canvas.width / 2 + 14, canvas.height - 24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isObj ? '#fff4da' : isUwu ? '#7a2048' : '#1b1410';
  ctx.font = isObj
    ? 'bold 24px "Plus Jakarta Sans", system-ui, sans-serif'
    : 'bold 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const words = text.split(' ');
  let line1 = '';
  let line2 = '';
  for (const w of words) {
    if ((line1 + ' ' + w).trim().length <= 28) line1 = (line1 + ' ' + w).trim();
    else if ((line2 + ' ' + w).trim().length <= 28) line2 = (line2 + ' ' + w).trim();
  }
  if (line2) {
    ctx.fillText(line1, canvas.width / 2, 39);
    ctx.fillText(line2, canvas.width / 2, 68);
  } else {
    ctx.fillText(line1, canvas.width / 2, 53);
  }
}

function drawCharacterFace(
  canvas: HTMLCanvasElement,
  emote: EmoteKind | null,
  talking: boolean,
  objecting: boolean,
  skin: PlayerSkin
): void {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const eyeColor = skin.furry ? '#2889e8' : '#1d1714';
  const browColor = skin.furry ? '#4a2b16' : '#261a12';

  if (emote === 'uwu') {
    // Rosy pink blush ovals
    ctx.fillStyle = 'rgba(255, 118, 162, 0.58)';
    ctx.beginPath();
    ctx.ellipse(54, 148, 22, 13, 0, 0, Math.PI * 2);
    ctx.ellipse(w - 54, 148, 22, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cute U U eyes
    ctx.strokeStyle = skin.furry ? '#1d6ec2' : '#2a1820';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(82, 108, 24, 0.12 * Math.PI, 0.88 * Math.PI, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w - 82, 108, 24, 0.12 * Math.PI, 0.88 * Math.PI, false);
    ctx.stroke();

    // Tiny cat-mouth w
    ctx.strokeStyle = '#361a24';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 28, 162);
    ctx.quadraticCurveTo(w / 2 - 14, 184, w / 2, 166);
    ctx.quadraticCurveTo(w / 2 + 14, 184, w / 2 + 28, 162);
    ctx.stroke();
    return;
  }

  if (emote === 'cry') {
    // Streaming blue tear rivers under eyes
    ctx.fillStyle = 'rgba(92, 184, 255, 0.72)';
    ctx.fillRect(68, 122, 28, 108);
    ctx.fillRect(w - 96, 122, 28, 108);

    // Squeezed > < eyes
    ctx.strokeStyle = '#1f1612';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(58, 92);
    ctx.lineTo(100, 112);
    ctx.lineTo(58, 130);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(w - 58, 92);
    ctx.lineTo(w - 100, 112);
    ctx.lineTo(w - 58, 130);
    ctx.stroke();

    // Wavy wailing mouth
    ctx.fillStyle = '#3b1518';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 42, 158, 84, 46, 18);
    ctx.fill();
    ctx.strokeStyle = '#1d0b0d';
    ctx.lineWidth = 6;
    ctx.stroke();
    return;
  }

  if (emote === 'laugh') {
    // Happy ^ ^ eyes
    ctx.strokeStyle = '#1d1714';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(82, 120, 24, 1.12 * Math.PI, 1.88 * Math.PI, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w - 82, 120, 24, 1.12 * Math.PI, 1.88 * Math.PI, false);
    ctx.stroke();

    // Huge wide grinning mouth with white teeth bar
    ctx.fillStyle = '#401417';
    ctx.beginPath();
    ctx.arc(w / 2, 154, 52, 0, Math.PI, false);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff9f0';
    ctx.fillRect(w / 2 - 44, 156, 88, 16);
    ctx.strokeStyle = '#1d0d0e';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w / 2, 154, 52, 0, Math.PI, false);
    ctx.closePath();
    ctx.stroke();
    return;
  }

  // Standard expressive face (with bright blue sparkle eyes for Furry skin!)
  ctx.fillStyle = browColor;
  if (objecting) {
    ctx.save();
    ctx.translate(82, 82);
    ctx.rotate(0.28);
    ctx.fillRect(-24, -6, 48, 11);
    ctx.restore();
    ctx.save();
    ctx.translate(w - 82, 82);
    ctx.rotate(-0.28);
    ctx.fillRect(-24, -6, 48, 11);
    ctx.restore();
  } else {
    ctx.fillRect(58, 76, 48, 10);
    ctx.fillRect(w - 106, 76, 48, 10);
  }

  if (skin.furry) {
    // Big bright blue expressive eyes with white glint
    ctx.fillStyle = '#f8fbff';
    ctx.beginPath();
    ctx.ellipse(82, 114, 23, 24, 0, 0, Math.PI * 2);
    ctx.ellipse(w - 82, 114, 23, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.arc(82, 116, 15, 0, Math.PI * 2);
    ctx.arc(w - 82, 116, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0e2845';
    ctx.beginPath();
    ctx.arc(82, 116, 7, 0, Math.PI * 2);
    ctx.arc(w - 82, 116, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(76, 109, 5, 0, Math.PI * 2);
    ctx.arc(w - 88, 109, 5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = eyeColor;
    ctx.fillRect(66, 98, 32, 30);
    ctx.fillRect(w - 98, 98, 32, 30);
    // Tiny eye glint
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(71, 102, 8, 8);
    ctx.fillRect(w - 93, 102, 8, 8);
  }

  // Mouth (opens when talking)
  ctx.fillStyle = '#2d1414';
  if (talking) {
    ctx.beginPath();
    ctx.roundRect(w / 2 - 26, 162, 52, 30, 12);
    ctx.fill();
  } else if (skin.furry) {
    // Cute subtle cat smile
    ctx.strokeStyle = '#331c12';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 20, 168);
    ctx.quadraticCurveTo(w / 2 - 10, 180, w / 2, 170);
    ctx.quadraticCurveTo(w / 2 + 10, 180, w / 2 + 20, 168);
    ctx.stroke();
  } else {
    ctx.fillRect(w / 2 - 28, 170, 56, 11);
  }
}

export function createCharacterRig(player: PlayerState, contactShadow: THREE.Texture): CharacterRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const seed = hashString(player.id);
  const skinColor = SKIN_TONES[seed % SKIN_TONES.length];

  const root = new THREE.Group();
  root.position.set(player.x, player.y, player.z);
  root.rotation.y = player.yaw;

  // Ground contact shadow
  const shadowPlane = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.95, 0.95)),
    track(
      new THREE.MeshBasicMaterial({
        map: contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.65,
      })
    )
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  root.add(shadowPlane);

  // Positional voice speaking ring at feet
  const speakingRing = new THREE.Mesh(
    track(new THREE.RingGeometry(0.46, 0.56, 28)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0xd4a24c,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      })
    )
  );
  speakingRing.rotation.x = -Math.PI / 2;
  speakingRing.position.y = 0.04;
  root.add(speakingRing);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const jacketMat = track(
    new THREE.MeshStandardMaterial({
      color: player.role === 'judge' ? 0x171618 : new THREE.Color(player.outfitColor),
      roughness: 0.72,
      metalness: 0.04,
    })
  );
  const pantsMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x26262b,
      roughness: 0.8,
      metalness: 0.02,
    })
  );
  const skinMat = track(
    new THREE.MeshStandardMaterial({
      color: skinColor,
      roughness: 0.64,
      metalness: 0.02,
    })
  );
  const shirtMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf2ece1,
      roughness: 0.78,
    })
  );
  const tieMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(ROLE_COLORS[player.role]),
      roughness: 0.5,
      metalness: 0.08,
    })
  );
  const shoeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1a1412,
      roughness: 0.35,
      metalness: 0.15,
    })
  );
  const plushBrownMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x73482b,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  const plushCreamMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe8d9c5,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const earPinkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe89eb0,
      roughness: 0.86,
      metalness: 0.0,
    })
  );
  const bowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc94f6d,
      roughness: 0.55,
      metalness: 0.05,
    })
  );

  // Legs (pivot at hip y = 0.76)
  const makeLeg = (sx: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(sx, 0.76, 0);
    const thigh = new THREE.Mesh(track(new THREE.BoxGeometry(0.19, 0.66, 0.21)), pantsMat);
    thigh.position.y = -0.33;
    thigh.castShadow = true;
    leg.add(thigh);
    const shoe = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.11, 0.3)), shoeMat);
    shoe.position.set(0, -0.7, 0.05);
    shoe.castShadow = true;
    leg.add(shoe);
    bodyGroup.add(leg);
    return leg;
  };
  const leftLeg = makeLeg(-0.14);
  const rightLeg = makeLeg(0.14);

  // Torso
  const torsoMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 0.68, 0.31)), jacketMat);
  torsoMesh.position.y = 1.09;
  torsoMesh.castShadow = true;
  bodyGroup.add(torsoMesh);

  // Shirt front & tie
  const shirtFront = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.34, 0.03)), shirtMat);
  shirtFront.position.set(0, 1.24, 0.155);
  bodyGroup.add(shirtFront);

  const suitTie = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.38, 0.04)), tieMat);
  suitTie.position.set(0, 1.18, 0.168);
  bodyGroup.add(suitTie);

  // Judge Robe trim
  const judgeRobeTrim = new THREE.Group();
  const robeSkirt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.36, 0.56, 12)), jacketMat);
  robeSkirt.position.set(0, 0.56, 0);
  robeSkirt.castShadow = true;
  judgeRobeTrim.add(robeSkirt);
  const collarTabL = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.18, 0.03)), shirtMat);
  collarTabL.position.set(-0.045, 1.32, 0.175);
  collarTabL.rotation.z = 0.08;
  judgeRobeTrim.add(collarTabL);
  const collarTabR = collarTabL.clone();
  collarTabR.position.x = 0.045;
  collarTabR.rotation.z = -0.08;
  judgeRobeTrim.add(collarTabR);
  judgeRobeTrim.visible = player.role === 'judge';
  bodyGroup.add(judgeRobeTrim);

  // Girl outfit extras (pleated courtroom skirt + bouncy hair ribbons)
  const girlExtras = new THREE.Group();
  const pleatedSkirt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.24, 0.35, 0.36, 14)), jacketMat);
  pleatedSkirt.position.set(0, 0.72, 0);
  pleatedSkirt.castShadow = true;
  girlExtras.add(pleatedSkirt);
  girlExtras.visible = player.skin.gender === 'girl' && player.role !== 'judge';
  bodyGroup.add(girlExtras);

  // Hidden Furry outfit extras (cozy plush collar, cream belly trim, fluffy tail)
  const furryExtras = new THREE.Group();
  const fluffCollar = new THREE.Mesh(track(new THREE.TorusGeometry(0.24, 0.085, 10, 18)), plushCreamMat);
  fluffCollar.rotation.x = Math.PI / 2;
  fluffCollar.position.set(0, 1.4, 0);
  furryExtras.add(fluffCollar);
  const bellyPatch = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.42, 0.06)), plushCreamMat);
  bellyPatch.position.set(0, 1.06, 0.155);
  furryExtras.add(bellyPatch);
  const furryTail = new THREE.Group();
  furryTail.position.set(0, 0.78, -0.18);
  const tailSeg1 = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.065, 0.34, 6, 10)), plushBrownMat);
  tailSeg1.rotation.x = -1.05;
  tailSeg1.position.set(0, 0.06, -0.2);
  furryTail.add(tailSeg1);
  const tailTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.075, 10, 10)), plushCreamMat);
  tailTip.position.set(0, 0.17, -0.38);
  furryTail.add(tailTip);
  furryExtras.add(furryTail);
  furryExtras.visible = player.skin.furry;
  bodyGroup.add(furryExtras);

  // Arms
  const makeArm = (sx: number): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(sx, 1.34, 0);
    const sleeve = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.54, 0.18)), jacketMat);
    sleeve.position.y = -0.24;
    sleeve.castShadow = true;
    arm.add(sleeve);
    const hand = new THREE.Mesh(track(new THREE.SphereGeometry(0.085, 10, 10)), skinMat);
    hand.position.y = -0.54;
    arm.add(hand);
    bodyGroup.add(arm);
    return arm;
  };
  const leftArm = makeArm(-0.36);
  const rightArm = makeArm(0.36);

  // Expressive Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.62, 0);
  bodyGroup.add(headGroup);

  const headMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.36, 0.34)), skinMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Dynamic Face Canvas Overlay (supports Normal, Cry, Laugh, UwU, Furry blue eyes!)
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 256;
  faceCanvas.height = 256;
  drawCharacterFace(faceCanvas, player.activeEmote, false, false, player.skin);
  const faceTex = track(new THREE.CanvasTexture(faceCanvas));
  faceTex.colorSpace = THREE.SRGBColorSpace;
  const faceMat = track(
    new THREE.MeshBasicMaterial({
      map: faceTex,
      transparent: true,
    })
  );
  const facePlane = new THREE.Mesh(track(new THREE.PlaneGeometry(0.34, 0.34)), faceMat);
  facePlane.position.set(0, 0, 0.172);
  headGroup.add(facePlane);

  // Floating tear droplets visible during Cry emote
  const tearMat = track(new THREE.MeshBasicMaterial({ color: 0x5cc4ff, transparent: true, opacity: 0.9 }));
  const tearGeo = track(new THREE.SphereGeometry(0.024, 8, 8));
  const tearLeft = new THREE.Mesh(tearGeo, tearMat);
  const tearRight = new THREE.Mesh(tearGeo, tearMat);
  tearLeft.visible = false;
  tearRight.visible = false;
  headGroup.add(tearLeft, tearRight);

  // Customizable Hair
  const hairMat = track(
    new THREE.MeshStandardMaterial({
      color: player.skin.furry ? HAIR_COLOR_HEX.brown : HAIR_COLOR_HEX[player.skin.hairColor],
      roughness: 0.84,
    })
  );
  const hairCap = new THREE.Mesh(track(new THREE.BoxGeometry(0.395, 0.12, 0.375)), hairMat);
  hairCap.position.set(0, 0.16, -0.01);
  headGroup.add(hairCap);

  // Girl bouncy cartoon twin ponytails & bows (funny spring physics!)
  const makePonytail = (sx: number): THREE.Group => {
    const pt = new THREE.Group();
    pt.position.set(sx * 0.21, 0.12, -0.04);
    const bow = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.055, 0.05)), bowMat);
    bow.position.set(sx * 0.02, 0.01, 0);
    pt.add(bow);
    const tuft = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.058, 0.22, 6, 10)), hairMat);
    tuft.position.set(sx * 0.06, -0.14, -0.02);
    tuft.rotation.z = sx * -0.25;
    tuft.castShadow = true;
    pt.add(tuft);
    return pt;
  };
  const girlPonytailL = makePonytail(-1);
  const girlPonytailR = makePonytail(1);
  girlPonytailL.visible = player.skin.gender === 'girl';
  girlPonytailR.visible = player.skin.gender === 'girl';
  headGroup.add(girlPonytailL, girlPonytailR);

  // Hidden Furry Cat Ears (attached to headGroup so they bounce with emotes!)
  const furryHeadEars = new THREE.Group();
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(track(new THREE.ConeGeometry(0.078, 0.18, 4)), plushBrownMat);
    ear.position.set(sx * 0.13, 0.27, 0.01);
    ear.rotation.y = Math.PI / 4;
    ear.rotation.z = sx * -0.18;
    ear.castShadow = true;
    furryHeadEars.add(ear);
    const inner = new THREE.Mesh(track(new THREE.ConeGeometry(0.044, 0.11, 4)), earPinkMat);
    inner.position.set(sx * 0.128, 0.255, 0.048);
    inner.rotation.y = Math.PI / 4;
    inner.rotation.z = sx * -0.18;
    furryHeadEars.add(inner);
  }
  furryHeadEars.visible = player.skin.furry;
  headGroup.add(furryHeadEars);

  // Attach cat ears visibility toggle smoothly to furryExtras by putting reference via userData
  furryExtras.userData.headEars = furryHeadEars;

  // Powdered Judge Wig
  const judgeWig = new THREE.Group();
  const wigMat = track(new THREE.MeshStandardMaterial({ color: 0xe9e3d5, roughness: 0.86 }));
  const wigTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.43, 0.14, 0.4)), wigMat);
  wigTop.position.set(0, 0.17, -0.01);
  judgeWig.add(wigTop);
  for (const sx of [-0.21, 0.21]) {
    const curl = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.09, 0.34, 10)), wigMat);
    curl.position.set(sx, 0.01, -0.02);
    judgeWig.add(curl);
  }
  judgeWig.visible = player.role === 'judge';
  headGroup.add(judgeWig);

  // Nameplate Sprite
  const nameCanvas = document.createElement('canvas');
  nameCanvas.width = 360;
  nameCanvas.height = 96;
  drawNameplate(nameCanvas, player.name, player.role, player.isSpeaking, player.mutedByJudge);
  const nameTex = track(new THREE.CanvasTexture(nameCanvas));
  nameTex.colorSpace = THREE.SRGBColorSpace;
  const nameSprite = new THREE.Sprite(
    track(new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthTest: false }))
  );
  nameSprite.scale.set(1.42, 0.38, 1);
  nameSprite.position.set(0, 2.28, 0);
  nameSprite.renderOrder = 10;
  root.add(nameSprite);

  // Cartoon Ceiling Horseshoe Magnet + Tractor Beam (visible when suspended by Judge!)
  const magnetRig = new THREE.Group();
  magnetRig.position.set(0, 2.25, 0);
  magnetRig.visible = player.magnetSuspended;
  root.add(magnetRig);

  const magRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.35 });
  const magTipMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.85 });
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ringHaloMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
  });

  const magArch = new THREE.Mesh(track(new THREE.TorusGeometry(0.24, 0.068, 12, 22, Math.PI)), magRedMat);
  magArch.position.set(0, 0.48, 0);
  magnetRig.add(magArch);
  for (const sx of [-0.24, 0.24]) {
    const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.068, 0.068, 0.22, 12)), magRedMat);
    leg.position.set(sx, 0.37, 0);
    magnetRig.add(leg);
    const tip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.072, 0.072, 0.12, 12)), magTipMat);
    tip.position.set(sx, 0.21, 0);
    magnetRig.add(tip);
  }
  const tractorCone = new THREE.Mesh(track(new THREE.ConeGeometry(0.58, 2.15, 20, 1, true)), beamMat);
  tractorCone.position.set(0, -0.95, 0);
  magnetRig.add(tractorCone);
  const beamHalo = new THREE.Mesh(track(new THREE.RingGeometry(0.32, 0.42, 24)), ringHaloMat);
  beamHalo.rotation.x = Math.PI / 2;
  beamHalo.position.set(0, -0.15, 0);
  beamHalo.name = 'magnetHalo';
  magnetRig.add(beamHalo);

  // Speech Bubble Sprite
  const speechCanvas = document.createElement('canvas');
  speechCanvas.width = 440;
  speechCanvas.height = 120;
  const speechTex = track(new THREE.CanvasTexture(speechCanvas));
  speechTex.colorSpace = THREE.SRGBColorSpace;
  const speechSprite = new THREE.Sprite(
    track(new THREE.SpriteMaterial({ map: speechTex, transparent: true, depthTest: false }))
  );
  speechSprite.scale.set(1.9, 0.52, 1);
  speechSprite.position.set(0, 2.78, 0);
  speechSprite.visible = false;
  speechSprite.renderOrder = 11;
  root.add(speechSprite);

  const skinKey = `${player.skin.gender}|${player.skin.hairColor}|${player.skin.furry ? 1 : 0}`;
  return {
    root,
    bodyGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    speakingRing,
    judgeWig,
    judgeRobeTrim,
    suitTie,
    shirtFront,
    torsoMesh,
    hairCap,
    hairMat,
    girlExtras,
    girlPonytailL,
    girlPonytailR,
    furryExtras,
    furryTail,
    magnetRig,
    faceMat,
    faceCanvas,
    faceTex,
    tearLeft,
    tearRight,
    nameSprite,
    speechSprite,
    jacketMat,
    tieMat,
    lastRole: player.role,
    lastName: player.name,
    lastSpeechText: null,
    lastSpeaking: player.isSpeaking,
    lastMuted: player.mutedByJudge,
    lastSkinKey: skinKey,
    lastFaceKey: 'init',
    walkPhase: 0,
    bouncePos: 0,
    bounceVel: 0,
    currentX: player.x,
    currentY: player.y,
    currentZ: player.z,
    currentYaw: player.yaw,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}

export function syncCharacterAppearance(rig: CharacterRig, player: PlayerState, now: number): void {
  const skinKey = `${player.skin.gender}|${player.skin.hairColor}|${player.skin.furry ? 1 : 0}`;
  const skinChanged = skinKey !== rig.lastSkinKey;

  const needsNameRedraw =
    rig.lastRole !== player.role ||
    rig.lastName !== player.name ||
    rig.lastSpeaking !== player.isSpeaking ||
    rig.lastMuted !== player.mutedByJudge;

  if (needsNameRedraw || skinChanged) {
    rig.lastRole = player.role;
    rig.lastName = player.name;
    rig.lastSpeaking = player.isSpeaking;
    rig.lastMuted = player.mutedByJudge;
    rig.lastSkinKey = skinKey;

    const isJudge = player.role === 'judge';
    const isFurry = player.skin.furry;
    const isGirl = player.skin.gender === 'girl';

    rig.judgeWig.visible = isJudge;
    rig.judgeRobeTrim.visible = isJudge;
    rig.girlExtras.visible = isGirl && !isJudge;
    rig.girlPonytailL.visible = isGirl;
    rig.girlPonytailR.visible = isGirl;
    rig.furryExtras.visible = isFurry;
    const ears = rig.furryExtras.userData.headEars as THREE.Object3D | undefined;
    if (ears) ears.visible = isFurry;

    rig.hairMat.color.setHex(isFurry ? HAIR_COLOR_HEX.brown : HAIR_COLOR_HEX[player.skin.hairColor]);
    rig.torsoMesh.scale.set(isGirl ? 0.88 : 1.0, 1.0, isGirl ? 0.92 : 1.0);
    rig.jacketMat.color.set(isJudge ? '#171618' : isFurry ? '#73482b' : player.outfitColor);
    rig.tieMat.color.set(ROLE_COLORS[player.role]);
    rig.shirtFront.visible = !isFurry;
    rig.suitTie.visible = !isFurry;

    if (needsNameRedraw) {
      const nameMat = rig.nameSprite.material as THREE.SpriteMaterial;
      const canvas = (nameMat.map as THREE.CanvasTexture).image as HTMLCanvasElement;
      drawNameplate(canvas, player.name, player.role, player.isSpeaking, player.mutedByJudge);
      if (nameMat.map) nameMat.map.needsUpdate = true;
    }
  }

  const activeSpeech = player.lastSpeechText && player.lastSpeechUntil > now ? player.lastSpeechText : null;
  if (activeSpeech !== rig.lastSpeechText) {
    rig.lastSpeechText = activeSpeech;
    if (activeSpeech) {
      const mat = rig.speechSprite.material as THREE.SpriteMaterial;
      const canvas = (mat.map as THREE.CanvasTexture).image as HTMLCanvasElement;
      drawSpeechBubble(canvas, activeSpeech);
      if (mat.map) mat.map.needsUpdate = true;
      rig.speechSprite.visible = true;
    } else {
      rig.speechSprite.visible = false;
    }
  }

  // Update dynamic face expression texture only when state changes
  const activeEmote = player.activeEmote && player.emoteUntil > now ? player.activeEmote : null;
  const talking = player.isSpeaking || Boolean(activeSpeech);
  const objecting = Boolean(activeSpeech && activeSpeech.startsWith('OBJECTION'));
  const faceKey = `${activeEmote ?? 'none'}|${talking ? 1 : 0}|${objecting ? 1 : 0}|${player.skin.furry ? 1 : 0}`;
  if (faceKey !== rig.lastFaceKey) {
    rig.lastFaceKey = faceKey;
    drawCharacterFace(rig.faceCanvas, activeEmote, talking, objecting, player.skin);
    rig.faceTex.needsUpdate = true;
  }
}

export function animateCharacterRig(
  rig: CharacterRig,
  player: PlayerState,
  dt: number,
  now: number,
  elapsed: number
): void {
  const eliminated = player.eliminatedUntil > now;
  rig.root.visible = !eliminated;
  if (eliminated) return;

  if (player.isRagdoll) {
    rig.bodyGroup.rotation.x = THREE.MathUtils.damp(rig.bodyGroup.rotation.x, -Math.PI * 0.48, 8, dt);
    rig.bodyGroup.rotation.z = THREE.MathUtils.damp(rig.bodyGroup.rotation.z, 0.35 * Math.sin(elapsed * 14), 8, dt);
    rig.bodyGroup.position.y = THREE.MathUtils.damp(rig.bodyGroup.position.y, 0.25, 8, dt);
    rig.leftArm.rotation.x = -2.1;
    rig.rightArm.rotation.x = -1.9;
    return;
  }

  const activeEmote = player.activeEmote && player.emoteUntil > now ? player.activeEmote : null;
  let targetBodyY = 0;
  let targetBodyRotX = 0;
  let targetBodyRotZ = 0;
  let targetHeadRotX = 0;
  let targetHeadRotZ = 0;

  const armHoldAngle = player.megaphoneActive ? -1.52 : -1.15;

  if (player.seatedSeatId) {
    targetBodyY = -0.22;
    rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, -1.45, 10, dt);
    rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, -1.45, 10, dt);
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.55, 8, dt);
    rig.rightArm.rotation.x = THREE.MathUtils.damp(
      rig.rightArm.rotation.x,
      player.heldPropId ? armHoldAngle : -0.55,
      8,
      dt
    );
  } else if (player.isMoving) {
    const freq = player.isSprinting ? 14 : 9.5;
    rig.walkPhase += dt * freq;
    const swing = Math.sin(rig.walkPhase) * (player.isSprinting ? 0.72 : 0.48);
    targetBodyY = Math.abs(Math.cos(rig.walkPhase)) * 0.065;
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    rig.leftArm.rotation.x = -swing * 0.75;
    rig.rightArm.rotation.x = player.heldPropId ? armHoldAngle : swing * 0.75;
  } else {
    targetBodyY = Math.sin(elapsed * 2.2 + rig.walkPhase) * 0.012;
    rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0, 10, dt);
    rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0, 10, dt);
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, 0, 8, dt);
    rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, player.heldPropId ? armHoldAngle : 0, 8, dt);
  }

  // Emote comedy poses & tear drops!
  if (activeEmote === 'cry') {
    targetHeadRotX = 0.28 + Math.sin(elapsed * 18) * 0.06;
    targetBodyRotX = 0.14;
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -2.05 + Math.sin(elapsed * 14) * 0.12, 12, dt);
    rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -2.05 - Math.sin(elapsed * 14) * 0.12, 12, dt);
    rig.tearLeft.visible = true;
    rig.tearRight.visible = true;
    const tDropL = (elapsed * 2.4) % 1;
    const tDropR = (elapsed * 2.4 + 0.5) % 1;
    rig.tearLeft.position.set(-0.09 - tDropL * 0.08, 0.03 - tDropL * 0.28, 0.19);
    rig.tearRight.position.set(0.09 + tDropR * 0.08, 0.03 - tDropR * 0.28, 0.19);
  } else {
    rig.tearLeft.visible = false;
    rig.tearRight.visible = false;
  }

  if (activeEmote === 'laugh') {
    targetBodyY += Math.abs(Math.sin(elapsed * 15)) * 0.11;
    targetBodyRotX = -0.18;
    targetHeadRotX = -0.25 + Math.sin(elapsed * 18) * 0.1;
    targetBodyRotZ = Math.sin(elapsed * 9) * 0.09;
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.85 + Math.sin(elapsed * 14) * 0.4, 12, dt);
    rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.85 - Math.sin(elapsed * 14) * 0.4, 12, dt);
  } else if (activeEmote === 'uwu') {
    targetHeadRotZ = Math.sin(elapsed * 5.2) * 0.22;
    targetBodyY += Math.abs(Math.sin(elapsed * 4.5)) * 0.04;
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -1.65, 12, dt);
    rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -1.65, 12, dt);
  }

  const objecting = Boolean(rig.lastSpeechText && rig.lastSpeechText.startsWith('OBJECTION'));
  if (objecting) {
    rig.rightArm.rotation.x = -2.25;
  }

  rig.magnetRig.visible = Boolean(player.magnetSuspended);
  if (player.magnetSuspended) {
    // Floating spinning near the ceiling chandelier with cartoon horseshoe magnet overhead!
    const bob = Math.sin(elapsed * 2.8) * 0.14;
    rig.bodyGroup.position.y = bob;
    rig.bodyGroup.rotation.y = (rig.bodyGroup.rotation.y + dt * 2.4) % (Math.PI * 2);
    rig.bodyGroup.rotation.z = Math.sin(elapsed * 3.1) * 0.22;
    rig.bodyGroup.rotation.x = Math.cos(elapsed * 2.4) * 0.16;
    rig.headGroup.rotation.z = Math.sin(elapsed * 6.5) * 0.25;
    rig.leftArm.rotation.x = -2.35 + Math.sin(elapsed * 9.5) * 0.45;
    rig.rightArm.rotation.x = -2.35 - Math.sin(elapsed * 9.5) * 0.45;
    rig.leftLeg.rotation.x = Math.sin(elapsed * 11) * 0.55;
    rig.rightLeg.rotation.x = -Math.sin(elapsed * 11) * 0.55;
    rig.magnetRig.rotation.y = -elapsed * 1.8;
    const halo = rig.magnetRig.getObjectByName('magnetHalo');
    if (halo) {
      halo.position.y = -0.18 - Math.abs(Math.sin(elapsed * 5)) * 0.55;
    }
    const ringMat = rig.speakingRing.material as THREE.MeshBasicMaterial;
    ringMat.opacity = THREE.MathUtils.damp(ringMat.opacity, 0, 10, dt);
    return;
  }

  // Smoothly settle yaw back to 0 after dropping from magnet
  if (Math.abs(rig.bodyGroup.rotation.y) > 0.005) {
    let ry = rig.bodyGroup.rotation.y;
    if (ry > Math.PI) ry -= Math.PI * 2;
    rig.bodyGroup.rotation.y = THREE.MathUtils.damp(ry, 0, 12, dt);
  } else {
    rig.bodyGroup.rotation.y = 0;
  }

  const prevY = rig.bodyGroup.position.y;
  rig.bodyGroup.position.y = THREE.MathUtils.damp(rig.bodyGroup.position.y, targetBodyY, 12, dt);
  rig.bodyGroup.rotation.x = THREE.MathUtils.damp(rig.bodyGroup.rotation.x, targetBodyRotX, 10, dt);
  rig.bodyGroup.rotation.z = THREE.MathUtils.damp(rig.bodyGroup.rotation.z, targetBodyRotZ, 10, dt);
  rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, targetHeadRotX, 10, dt);
  rig.headGroup.rotation.z = THREE.MathUtils.damp(rig.headGroup.rotation.z, targetHeadRotZ, 10, dt);

  // Funny second-order spring bounce physics on ponytails & fluffy cat tail!
  const bodyAccelY = (rig.bodyGroup.position.y - prevY) / Math.max(0.004, dt);
  const stiffness = 135;
  const damping = 7.5;
  const springForce = -stiffness * rig.bouncePos - damping * rig.bounceVel - bodyAccelY * 1.15;
  rig.bounceVel += springForce * dt;
  rig.bouncePos = THREE.MathUtils.clamp(rig.bouncePos + rig.bounceVel * dt, -0.35, 0.35);

  if (player.skin.gender === 'girl') {
    const sway = Math.sin(elapsed * (player.isMoving ? 10 : 3.2)) * (player.isMoving ? 0.16 : 0.04);
    rig.girlPonytailL.rotation.x = rig.bouncePos * 1.65;
    rig.girlPonytailR.rotation.x = rig.bouncePos * 1.65;
    rig.girlPonytailL.rotation.z = -Math.abs(rig.bouncePos) * 0.55 - sway;
    rig.girlPonytailR.rotation.z = Math.abs(rig.bouncePos) * 0.55 + sway;
  }

  if (player.skin.furry) {
    rig.furryTail.rotation.y = Math.sin(elapsed * (activeEmote === 'uwu' ? 11 : 4.5)) * 0.42;
    rig.furryTail.rotation.x = rig.bouncePos * 0.85;
  }

  // Speaking brass foot ring
  const ringMat = rig.speakingRing.material as THREE.MeshBasicMaterial;
  ringMat.opacity = THREE.MathUtils.damp(ringMat.opacity, player.isSpeaking ? 0.72 : 0, 10, dt);
}
