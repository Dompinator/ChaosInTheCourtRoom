import * as THREE from 'three';
import { COURTROOM_BOUNDS, type PaparazziEventState } from './types';

interface PaparazzoActor {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  flashBulb: THREE.Mesh;
  flashMat: THREE.MeshBasicMaterial;
  angle: number;
  ringRadius: number;
  spawnDelay: number;
  bobPhase: number;
  runSpeed: number;
  nextFlashAt: number;
  flashPower: number;
  laneX: number;
}

interface BooSprite {
  sprite: THREE.Sprite;
  baseAngle: number;
  radius: number;
  phase: number;
  speed: number;
  heightOffset: number;
}

const BOO_WORDS = ['BOO!!', 'SHAME!', 'SCANDAL!', 'GUILTY!', 'BOOOOO!', 'EXPOSED!', 'CRY!'];

function makeBooTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.strokeStyle = '#140c08';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(8, 12, 240, 72, 18);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.font = '900 42px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PaparazziEventController {
  private scene: THREE.Scene;
  private actors: PaparazzoActor[] = [];
  private booSprites: BooSprite[] = [];
  private booTextures: THREE.CanvasTexture[] = [];
  private flashLight: THREE.PointLight;
  private event: PaparazziEventState | null = null;
  private serverOffsetMs = 0;
  private booStarted = false;
  private doorAngle = 0;
  private screenFlash = 0;
  private shakeBoost = 0;
  private disposables: Array<{ dispose: () => void }> = [];

  public onCameraShutter?: () => void;
  public onBooChorus?: () => void;
  public onPanicBuild?: (intensity: number) => void;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.flashLight = new THREE.PointLight(0xffffff, 0, 22, 1.3);
    this.flashLight.position.set(0, 2.2, 0);
    this.scene.add(this.flashLight);

    const track = <T extends { dispose: () => void }>(d: T): T => {
      this.disposables.push(d);
      return d;
    };

    const coatColors = [0x262930, 0x3b2f26, 0x1d2633, 0x363636, 0x42352c, 0x252d29];
    const skinColors = [0xf0c7a4, 0xd9a077, 0xb87a56, 0xe8be98, 0xc78f69];
    const hatColors = [0x1c1b1d, 0x453528, 0x2b3648, 0x5c2424, 0x2d2d2a];

    const bodyGeo = track(new THREE.BoxGeometry(0.46, 0.72, 0.28));
    const headGeo = track(new THREE.BoxGeometry(0.32, 0.32, 0.30));
    const legGeo = track(new THREE.BoxGeometry(0.16, 0.62, 0.16));
    const armGeo = track(new THREE.BoxGeometry(0.13, 0.48, 0.13));
    const cameraBodyGeo = track(new THREE.BoxGeometry(0.24, 0.15, 0.14));
    const lensGeo = track(new THREE.CylinderGeometry(0.055, 0.065, 0.16, 12));
    lensGeo.rotateX(Math.PI / 2);
    const flashGeo = track(new THREE.SphereGeometry(0.095, 10, 10));
    const badgeGeo = track(new THREE.BoxGeometry(0.11, 0.13, 0.02));
    const shadesGeo = track(new THREE.BoxGeometry(0.28, 0.075, 0.06));
    const brimGeo = track(new THREE.CylinderGeometry(0.27, 0.27, 0.03, 14));
    const crownGeo = track(new THREE.CylinderGeometry(0.17, 0.19, 0.16, 12));

    const lensMat = track(new THREE.MeshStandardMaterial({ color: 0x0f1218, metalness: 0.9, roughness: 0.16 }));
    const badgeMat = track(new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0x6b5800, emissiveIntensity: 0.35, roughness: 0.4 }));
    const shadesMat = track(new THREE.MeshStandardMaterial({ color: 0x0b0b0c, metalness: 0.8, roughness: 0.12 }));
    const pantsMat = track(new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.82 }));
    const camMat = track(new THREE.MeshStandardMaterial({ color: 0x17181c, metalness: 0.6, roughness: 0.38 }));

    for (let i = 0; i < 10; i++) {
      const root = new THREE.Group();
      root.visible = false;

      const coatMat = track(new THREE.MeshStandardMaterial({ color: coatColors[i % coatColors.length], roughness: 0.78 }));
      const skinMat = track(new THREE.MeshStandardMaterial({ color: skinColors[i % skinColors.length], roughness: 0.68 }));
      const hatMat = track(new THREE.MeshStandardMaterial({ color: hatColors[i % hatColors.length], roughness: 0.72 }));

      // Legs
      const leftLeg = new THREE.Mesh(legGeo, pantsMat);
      leftLeg.position.set(-0.12, 0.31, 0);
      leftLeg.castShadow = true;
      root.add(leftLeg);

      const rightLeg = new THREE.Mesh(legGeo, pantsMat);
      rightLeg.position.set(0.12, 0.31, 0);
      rightLeg.castShadow = true;
      root.add(rightLeg);

      // Trench coat torso
      const torso = new THREE.Mesh(bodyGeo, coatMat);
      torso.position.set(0, 0.96, 0);
      torso.castShadow = true;
      root.add(torso);

      // PRESS lanyard badge
      const badge = new THREE.Mesh(badgeGeo, badgeMat);
      badge.position.set(-0.12, 1.05, 0.15);
      root.add(badge);

      // Head + sunglasses + fedora/press hat
      const head = new THREE.Mesh(headGeo, skinMat);
      head.position.set(0, 1.49, 0);
      head.castShadow = true;
      root.add(head);

      const shades = new THREE.Mesh(shadesGeo, shadesMat);
      shades.position.set(0, 1.52, 0.15);
      root.add(shades);

      const brim = new THREE.Mesh(brimGeo, hatMat);
      brim.position.set(0, 1.65, 0.01);
      brim.rotation.x = i % 2 === 0 ? -0.1 : 0.08;
      root.add(brim);

      const crown = new THREE.Mesh(crownGeo, hatMat);
      crown.position.set(0, 1.73, 0);
      root.add(crown);

      // Arms holding chunky DSLR camera aimed straight ahead (+Z)
      const leftArm = new THREE.Group();
      leftArm.position.set(-0.29, 1.24, 0.06);
      const lMesh = new THREE.Mesh(armGeo, coatMat);
      lMesh.position.set(0, -0.1, 0.18);
      lMesh.rotation.x = Math.PI * 0.42;
      leftArm.add(lMesh);
      root.add(leftArm);

      const rightArm = new THREE.Group();
      rightArm.position.set(0.29, 1.24, 0.06);
      const rMesh = new THREE.Mesh(armGeo, coatMat);
      rMesh.position.set(0, -0.1, 0.18);
      rMesh.rotation.x = Math.PI * 0.42;
      rightArm.add(rMesh);
      root.add(rightArm);

      // DSLR camera right in front of face
      const camGroup = new THREE.Group();
      camGroup.position.set(0, 1.40, 0.34);
      camGroup.add(new THREE.Mesh(cameraBodyGeo, camMat));
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(0, -0.01, 0.13);
      camGroup.add(lens);

      const flashMat = track(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0,
        })
      );
      const flashBulb = new THREE.Mesh(flashGeo, flashMat);
      flashBulb.position.set(0.09, 0.11, 0.09);
      camGroup.add(flashBulb);
      root.add(camGroup);

      this.scene.add(root);

      // Tight chaotic semicircle/ring around the Guilty player
      const spreadAngle = ((i / 10) * Math.PI * 1.75) - Math.PI * 0.375;
      this.actors.push({
        root,
        leftLeg,
        rightLeg,
        leftArm,
        rightArm,
        flashBulb,
        flashMat,
        angle: spreadAngle,
        ringRadius: 1.85 + (i % 3) * 0.55,
        spawnDelay: 0.25 + i * 0.16,
        bobPhase: Math.random() * Math.PI * 2,
        runSpeed: 5.5 + (i % 4) * 0.55,
        nextFlashAt: 2.2 + Math.random() * 1.2,
        flashPower: 0,
        laneX: ((i % 5) - 2) * 0.42,
      });
    }

    // Floating comic "BOO!" / "SHAME!" sprites shown at 20s-30s
    const palettes: Array<[string, string]> = [
      ['#dc2626', '#fff8e1'],
      ['#facc15', '#17100c'],
      ['#ef4444', '#ffffff'],
      ['#fb923c', '#1c0f08'],
    ];
    for (let i = 0; i < 8; i++) {
      const [bg, fg] = palettes[i % palettes.length];
      const tex = makeBooTexture(BOO_WORDS[i % BOO_WORDS.length], bg, fg);
      this.booTextures.push(tex);
      const mat = track(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false }));
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(1.45, 0.54, 1);
      sprite.visible = false;
      this.scene.add(sprite);
      this.booSprites.push({
        sprite,
        baseAngle: (i / 8) * Math.PI * 2,
        radius: 1.65 + (i % 2) * 0.75,
        phase: Math.random() * Math.PI * 2,
        speed: 1.0 + Math.random() * 0.8,
        heightOffset: 2.15 + (i % 3) * 0.52,
      });
    }
  }

  public start(event: PaparazziEventState, serverTime?: number): void {
    if (typeof serverTime === 'number') {
      this.serverOffsetMs = serverTime - Date.now();
    }
    if (this.event && this.event.startedAt === event.startedAt && this.event.targetId === event.targetId) {
      return;
    }
    this.event = { ...event };
    this.booStarted = false;
    this.shakeBoost = 1.25;
    this.screenFlash = 0.25;
    for (const a of this.actors) {
      a.root.visible = true;
      a.root.position.set(a.laneX, 0, 12.6 + a.spawnDelay * 2.5);
      a.nextFlashAt = 1.9 + Math.random() * 1.3;
      a.flashPower = 0;
      a.flashMat.opacity = 0;
    }
    for (const b of this.booSprites) {
      b.sprite.visible = false;
    }
  }

  public triggerExplode(): void {
    if (!this.event) return;
    this.event.exploded = true;
    this.shakeBoost = 1.5;
    this.screenFlash = 0.6;
    for (const b of this.booSprites) {
      b.sprite.visible = false;
    }
  }

  public clear(): void {
    this.event = null;
    this.booStarted = false;
    this.screenFlash = 0;
    this.shakeBoost = 0;
    this.flashLight.intensity = 0;
    for (const a of this.actors) {
      a.root.visible = false;
    }
    for (const b of this.booSprites) {
      b.sprite.visible = false;
    }
  }

  public getDoorAngle(): number {
    return this.doorAngle;
  }

  public getScreenFlash(): number {
    return this.screenFlash;
  }

  public getShakeBoost(): number {
    return this.shakeBoost;
  }

  public getActiveTargetId(): string | null {
    return this.event && !this.event.exploded ? this.event.targetId : null;
  }

  public getPanicShakeAmount(): number {
    if (!this.event || this.event.exploded) return 0;
    const elapsedSec = (Date.now() + this.serverOffsetMs - this.event.startedAt) / 1000;
    if (elapsedSec < 12) return Math.max(0, (elapsedSec - 3) * 0.008);
    if (elapsedSec < 20) return 0.07 + ((elapsedSec - 12) / 8) * 0.08;
    return 0.15 + Math.min(1, (elapsedSec - 20) / 10) * 0.22;
  }

  public update(dt: number, elapsed: number, targetPos?: { x: number; y: number; z: number } | null): void {
    this.screenFlash = Math.max(0, this.screenFlash - dt * 2.6);
    this.shakeBoost = THREE.MathUtils.damp(this.shakeBoost, 0, 5.5, dt);
    this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 240);

    if (!this.event) {
      this.doorAngle = THREE.MathUtils.damp(this.doorAngle, 0, 3.2, dt);
      return;
    }

    const ev = this.event;
    const evElapsedMs = Math.max(0, Date.now() + this.serverOffsetMs - ev.startedAt);
    const evSec = evElapsedMs / 1000;
    const durationSec = ev.durationMs / 1000;
    const booSec = ev.booAtMs / 1000;

    // Doors BOOM open immediately and stay blasted open until paparazzi finish fleeing!
    if (evSec < durationSec + 3.2) {
      const targetDoor = evSec < 0.25 ? 1.68 : 1.48;
      this.doorAngle = THREE.MathUtils.damp(this.doorAngle, targetDoor, evSec < 0.35 ? 24 : 5, dt);
    } else {
      this.doorAngle = THREE.MathUtils.damp(this.doorAngle, 0, 3.0, dt);
    }

    // Trigger crowd BOOO! chorus at 20s mark
    if (!ev.exploded && evSec >= booSec && !this.booStarted) {
      this.booStarted = true;
      this.onBooChorus?.();
    }

    const tx = targetPos?.x ?? ev.x;
    const ty = targetPos?.y ?? ev.y;
    const tz = targetPos?.z ?? ev.z;
    const isBooing = !ev.exploded && evSec >= booSec;

    if (isBooing) {
      this.onPanicBuild?.(Math.min(1, (evSec - booSec) / 10));
    }

    // Animate all 10 paparazzi characters
    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];

      if (ev.exploded) {
        // Scatter wildly back out the open door!
        const fleeX = a.laneX;
        const fleeZ = 13.8;
        const dx = fleeX - a.root.position.x;
        const dz = fleeZ - a.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.25) {
          const step = Math.min(dist, (a.runSpeed + 2.4) * dt);
          a.root.position.x += (dx / dist) * step;
          a.root.position.z += (dz / dist) * step;
          a.root.rotation.y = Math.atan2(dx, dz);
          a.root.position.y = Math.abs(Math.sin(elapsed * 18 + a.bobPhase)) * 0.22;
          a.leftLeg.rotation.x = Math.sin(elapsed * 19 + a.bobPhase) * 0.8;
          a.rightLeg.rotation.x = -Math.sin(elapsed * 19 + a.bobPhase) * 0.8;
        } else {
          a.root.visible = false;
        }
        a.flashMat.opacity = 0;
        continue;
      }

      if (evSec < a.spawnDelay) {
        a.root.visible = false;
        continue;
      }
      a.root.visible = true;

      // Dynamic swarming ring around the Guilty player
      const tighten = isBooing ? 0.80 : 1.0;
      const orbitSpeed = isBooing ? 0.65 : 0.28;
      const liveAngle = a.angle + elapsed * orbitSpeed * (i % 2 === 0 ? 1 : -1) + Math.sin(elapsed * 1.9 + a.bobPhase) * 0.2;
      const desiredX = THREE.MathUtils.clamp(
        tx + Math.cos(liveAngle) * a.ringRadius * tighten,
        COURTROOM_BOUNDS.minX + 0.55,
        COURTROOM_BOUNDS.maxX - 0.55
      );
      const desiredZ = THREE.MathUtils.clamp(
        tz + Math.sin(liveAngle) * a.ringRadius * tighten,
        COURTROOM_BOUNDS.minZ + 0.65,
        COURTROOM_BOUNDS.maxZ - 0.65
      );

      // Run down center aisle through doorway first if still near back wall
      const goalX = a.root.position.z > 8.6 ? a.laneX : desiredX;
      const goalZ = a.root.position.z > 8.6 ? 7.8 : desiredZ;
      const dx = goalX - a.root.position.x;
      const dz = goalZ - a.root.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.16) {
        const move = Math.min(dist, a.runSpeed * dt);
        a.root.position.x += (dx / dist) * move;
        a.root.position.z += (dz / dist) * move;
        a.root.position.y = THREE.MathUtils.damp(a.root.position.y, Math.max(0, ty * 0.15) + Math.abs(Math.sin(elapsed * 16 + a.bobPhase)) * 0.18, 12, dt);
        a.leftLeg.rotation.x = Math.sin(elapsed * 18 + a.bobPhase) * 0.72;
        a.rightLeg.rotation.x = -Math.sin(elapsed * 18 + a.bobPhase) * 0.72;
      } else {
        a.root.position.y = Math.max(0, ty * 0.15) + Math.abs(Math.sin(elapsed * (isBooing ? 12 : 7) + a.bobPhase)) * (isBooing ? 0.14 : 0.08);
        a.leftLeg.rotation.x = THREE.MathUtils.damp(a.leftLeg.rotation.x, 0, 10, dt);
        a.rightLeg.rotation.x = THREE.MathUtils.damp(a.rightLeg.rotation.x, 0, 10, dt);
      }

      // Always stare & aim camera straight at the Guilty player!
      a.root.rotation.y = Math.atan2(tx - a.root.position.x, tz - a.root.position.z);

      // Nonstop blinding camera flashes!
      if (evSec >= a.nextFlashAt && dist < 5.5) {
        a.flashPower = 1.0;
        const gap = isBooing ? 0.35 + Math.random() * 0.55 : 0.65 + Math.random() * 1.1;
        a.nextFlashAt = evSec + gap;
        this.flashLight.position.set(
          a.root.position.x + Math.sin(a.root.rotation.y) * 0.45,
          a.root.position.y + 1.55,
          a.root.position.z + Math.cos(a.root.rotation.y) * 0.45
        );
        this.flashLight.intensity = isBooing ? 44 : 34;
        this.screenFlash = Math.min(0.45, this.screenFlash + (isBooing ? 0.18 : 0.12));
        this.onCameraShutter?.();
      }
      a.flashPower = Math.max(0, a.flashPower - dt * 9.0);
      a.flashMat.opacity = a.flashPower;
      a.flashBulb.scale.setScalar(0.85 + a.flashPower * 2.2);
    }

    // Pop floating "BOO!" / "SHAME!" comic signs during final 10s
    for (let i = 0; i < this.booSprites.length; i++) {
      const b = this.booSprites[i];
      if (!isBooing) {
        b.sprite.visible = false;
        continue;
      }
      b.sprite.visible = true;
      const a = b.baseAngle + elapsed * b.speed;
      const pop = 0.75 + Math.sin(elapsed * 7.5 + b.phase) * 0.25;
      b.sprite.position.set(
        tx + Math.cos(a) * b.radius,
        ty + b.heightOffset + Math.abs(Math.sin(elapsed * 5.2 + b.phase)) * 0.42,
        tz + Math.sin(a) * b.radius
      );
      b.sprite.scale.set(1.45 * pop, 0.54 * pop, 1);
      (b.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, (evSec - booSec) * 2.5);
    }

    if (ev.exploded && evSec >= durationSec + 4.4) {
      this.clear();
    }
  }

  public dispose(): void {
    this.clear();
    this.scene.remove(this.flashLight);
    for (const a of this.actors) this.scene.remove(a.root);
    for (const b of this.booSprites) this.scene.remove(b.sprite);
    for (const tex of this.booTextures) tex.dispose();
    for (const d of this.disposables) d.dispose();
    this.actors = [];
    this.booSprites = [];
    this.booTextures = [];
    this.disposables = [];
  }
}
