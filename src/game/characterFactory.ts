import * as THREE from 'three';
import { ROLE_COLORS, ROLE_LABELS, type CourtRole, type PlayerState } from './types';

export interface CharacterRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  mouth: THREE.Mesh;
  speakingRing: THREE.Mesh;
  judgeWig: THREE.Group;
  judgeRobeTrim: THREE.Group;
  suitTie: THREE.Mesh;
  nameSprite: THREE.Sprite;
  speechSprite: THREE.Sprite;
  jacketMat: THREE.MeshStandardMaterial;
  tieMat: THREE.MeshStandardMaterial;
  lastRole: CourtRole;
  lastName: string;
  lastSpeechText: string | null;
  lastSpeaking: boolean;
  lastMuted: boolean;
  walkPhase: number;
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
  ctx.fillStyle = isObj ? '#7d1b1b' : '#f5efe4';
  ctx.strokeStyle = isObj ? '#f5d27a' : '#2c221b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(10, 10, canvas.width - 20, canvas.height - 34, 16);
  ctx.fill();
  ctx.stroke();

  // Bubble tail
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2 - 14, canvas.height - 24);
  ctx.lineTo(canvas.width / 2, canvas.height - 6);
  ctx.lineTo(canvas.width / 2 + 14, canvas.height - 24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isObj ? '#fff4da' : '#1b1410';
  ctx.font = isObj
    ? 'bold 24px "Plus Jakarta Sans", system-ui, sans-serif'
    : '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Wrap into up to 2 lines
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
  const darkMat = track(new THREE.MeshStandardMaterial({ color: 0x1e1916, roughness: 0.7 }));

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

  // Torso (broad expressive cartoon-realistic silhouette)
  const torso = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 0.68, 0.31)), jacketMat);
  torso.position.y = 1.09;
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Crisp shirt V-front & tie
  const shirt = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.34, 0.03)), shirtMat);
  shirt.position.set(0, 1.24, 0.155);
  bodyGroup.add(shirt);

  const suitTie = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.38, 0.04)), tieMat);
  suitTie.position.set(0, 1.18, 0.168);
  bodyGroup.add(suitTie);

  // Judge Robe extra collar tabs & skirt extension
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

  // Arms (pivot at shoulder y = 1.34)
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

  // Hair cap
  const hairColors = [0x2c1d13, 0x5c3a21, 0x1e1d20, 0x8f6b43, 0x5d2e20];
  const hairMat = track(
    new THREE.MeshStandardMaterial({
      color: hairColors[(seed >> 2) % hairColors.length],
      roughness: 0.85,
    })
  );
  const hair = new THREE.Mesh(track(new THREE.BoxGeometry(0.39, 0.12, 0.37)), hairMat);
  hair.position.set(0, 0.16, -0.01);
  headGroup.add(hair);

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

  // Eyes & Expressive Eyebrows
  const eyeGeo = track(new THREE.BoxGeometry(0.055, 0.055, 0.03));
  const leftEye = new THREE.Mesh(eyeGeo, darkMat);
  leftEye.position.set(-0.085, 0.03, 0.168);
  const rightEye = new THREE.Mesh(eyeGeo, darkMat);
  rightEye.position.set(0.085, 0.03, 0.168);
  headGroup.add(leftEye, rightEye);

  const browGeo = track(new THREE.BoxGeometry(0.095, 0.025, 0.032));
  const leftBrow = new THREE.Mesh(browGeo, darkMat);
  leftBrow.position.set(-0.085, 0.095, 0.172);
  const rightBrow = new THREE.Mesh(browGeo, darkMat);
  rightBrow.position.set(0.085, 0.095, 0.172);
  headGroup.add(leftBrow, rightBrow);

  // Animated Mouth (scales vertically when talking!)
  const mouth = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.03, 0.03)), darkMat);
  mouth.position.set(0, -0.08, 0.172);
  headGroup.add(mouth);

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
  nameSprite.position.set(0, 2.25, 0);
  nameSprite.renderOrder = 10;
  root.add(nameSprite);

  // Speech Bubble Sprite (shown temporarily on speech / Objection / Testimony)
  const speechCanvas = document.createElement('canvas');
  speechCanvas.width = 440;
  speechCanvas.height = 120;
  const speechTex = track(new THREE.CanvasTexture(speechCanvas));
  speechTex.colorSpace = THREE.SRGBColorSpace;
  const speechSprite = new THREE.Sprite(
    track(new THREE.SpriteMaterial({ map: speechTex, transparent: true, depthTest: false }))
  );
  speechSprite.scale.set(1.9, 0.52, 1);
  speechSprite.position.set(0, 2.75, 0);
  speechSprite.visible = false;
  speechSprite.renderOrder = 11;
  root.add(speechSprite);

  const rig: CharacterRig = {
    root,
    bodyGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    leftBrow,
    rightBrow,
    mouth,
    speakingRing,
    judgeWig,
    judgeRobeTrim,
    suitTie,
    nameSprite,
    speechSprite,
    jacketMat,
    tieMat,
    lastRole: player.role,
    lastName: player.name,
    lastSpeechText: null,
    lastSpeaking: player.isSpeaking,
    lastMuted: player.mutedByJudge,
    walkPhase: 0,
    currentX: player.x,
    currentY: player.y,
    currentZ: player.z,
    currentYaw: player.yaw,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };

  return rig;
}

export function syncCharacterAppearance(rig: CharacterRig, player: PlayerState, now: number): void {
  const needsNameRedraw =
    rig.lastRole !== player.role ||
    rig.lastName !== player.name ||
    rig.lastSpeaking !== player.isSpeaking ||
    rig.lastMuted !== player.mutedByJudge;

  if (needsNameRedraw) {
    rig.lastRole = player.role;
    rig.lastName = player.name;
    rig.lastSpeaking = player.isSpeaking;
    rig.lastMuted = player.mutedByJudge;

    const isJudge = player.role === 'judge';
    rig.judgeWig.visible = isJudge;
    rig.judgeRobeTrim.visible = isJudge;
    rig.jacketMat.color.set(isJudge ? '#171618' : player.outfitColor);
    rig.tieMat.color.set(ROLE_COLORS[player.role]);

    const nameMat = rig.nameSprite.material as THREE.SpriteMaterial;
    const canvas = (nameMat.map as THREE.CanvasTexture).image as HTMLCanvasElement;
    drawNameplate(canvas, player.name, player.role, player.isSpeaking, player.mutedByJudge);
    if (nameMat.map) nameMat.map.needsUpdate = true;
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
}

export function animateCharacterRig(
  rig: CharacterRig,
  player: PlayerState,
  dt: number,
  now: number,
  elapsed: number
): void {
  // Vanish cleanly when exploded out of court by Guilty verdict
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

  rig.bodyGroup.rotation.x = THREE.MathUtils.damp(rig.bodyGroup.rotation.x, 0, 10, dt);
  rig.bodyGroup.rotation.z = THREE.MathUtils.damp(rig.bodyGroup.rotation.z, 0, 10, dt);

  if (player.seatedSeatId) {
    // Crisp seated pose
    rig.bodyGroup.position.y = THREE.MathUtils.damp(rig.bodyGroup.position.y, -0.22, 10, dt);
    rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, -1.45, 10, dt);
    rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, -1.45, 10, dt);
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.55, 8, dt);
    rig.rightArm.rotation.x = THREE.MathUtils.damp(
      rig.rightArm.rotation.x,
      player.heldPropId ? -1.15 : -0.55,
      8,
      dt
    );
  } else if (player.isMoving) {
    const freq = player.isSprinting ? 14 : 9.5;
    rig.walkPhase += dt * freq;
    const swing = Math.sin(rig.walkPhase) * (player.isSprinting ? 0.72 : 0.48);
    rig.bodyGroup.position.y = Math.abs(Math.cos(rig.walkPhase)) * 0.05;
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    rig.leftArm.rotation.x = -swing * 0.75;
    rig.rightArm.rotation.x = player.heldPropId ? -1.15 : swing * 0.75;
  } else {
    rig.bodyGroup.position.y = THREE.MathUtils.damp(
      rig.bodyGroup.position.y,
      Math.sin(elapsed * 2.2 + rig.walkPhase) * 0.012,
      8,
      dt
    );
    rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0, 10, dt);
    rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0, 10, dt);
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, 0, 8, dt);
    rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, player.heldPropId ? -1.15 : 0, 8, dt);
  }

  // Speaking animation (mouth bounce + glowing brass foot ring + subtle head bob)
  const talking = player.isSpeaking || Boolean(rig.lastSpeechText);
  const mouthScale = talking ? 1 + Math.abs(Math.sin(elapsed * 18)) * 2.6 : 1;
  rig.mouth.scale.y = THREE.MathUtils.damp(rig.mouth.scale.y, mouthScale, 16, dt);
  const ringMat = rig.speakingRing.material as THREE.MeshBasicMaterial;
  ringMat.opacity = THREE.MathUtils.damp(ringMat.opacity, player.isSpeaking ? 0.72 : 0, 10, dt);

  // Expressive angry eyebrows during Objection!
  const objecting = Boolean(rig.lastSpeechText && rig.lastSpeechText.startsWith('OBJECTION'));
  const browTilt = objecting ? 0.42 : 0;
  rig.leftBrow.rotation.z = THREE.MathUtils.damp(rig.leftBrow.rotation.z, -browTilt, 12, dt);
  rig.rightBrow.rotation.z = THREE.MathUtils.damp(rig.rightBrow.rotation.z, browTilt, 12, dt);
  if (objecting) {
    rig.rightArm.rotation.x = -2.25; // Iconic dramatic arm raise!
  }
}
