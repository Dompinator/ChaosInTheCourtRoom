import * as THREE from 'three';
import type { SmokeBombEventState } from './types';

function makeSpeechBubbleTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fef08a';
  ctx.strokeStyle = '#1f140d';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(10, 12, 236, 72, 22);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1a0f08';
  ctx.font = '900 40px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class SmokeBombEventController {
  private scene: THREE.Scene;
  private intruderRoot: THREE.Group;
  private leftLeg: THREE.Group;
  private rightLeg: THREE.Group;
  private leftArm: THREE.Group;
  private rightArm: THREE.Group;
  private bodyTiltGroup: THREE.Group;
  private heldBomb: THREE.Group;
  private thrownBomb: THREE.Group;
  private laughSprite: THREE.Sprite;
  private laughTexture: THREE.CanvasTexture;

  private event: SmokeBombEventState | null = null;
  private serverOffsetMs = 0;
  private throwTriggered = false;
  private detonateTriggered = false;
  private laughTriggered = false;
  private doorAngle = 0;
  private tripIntensity = 0;
  private shakeBoost = 0;
  private disposables: Array<{ dispose: () => void }> = [];

  public onDetonate?: (x: number, y: number, z: number) => void;
  public onGremlinLaugh?: () => void;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const track = <T extends { dispose: () => void }>(d: T): T => {
      this.disposables.push(d);
      return d;
    };

    this.intruderRoot = new THREE.Group();
    this.intruderRoot.visible = false;

    const coatMat = track(new THREE.MeshStandardMaterial({ color: 0x4b4a36, roughness: 0.92 }));
    const patchMat = track(new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.95 }));
    const pantsMat = track(new THREE.MeshStandardMaterial({ color: 0x2b2d36, roughness: 0.9 }));
    const skinMat = track(new THREE.MeshStandardMaterial({ color: 0xdab08c, roughness: 0.72 }));
    const beardMat = track(new THREE.MeshStandardMaterial({ color: 0x291f1b, roughness: 0.95 }));
    const beanieMat = track(new THREE.MeshStandardMaterial({ color: 0x7c2d23, roughness: 0.88 }));
    const ropeMat = track(new THREE.MeshStandardMaterial({ color: 0xa6895b, roughness: 0.96 }));
    const shoeMat = track(new THREE.MeshStandardMaterial({ color: 0x1b1a18, roughness: 0.85 }));
    const tapeMat = track(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.55 }));
    const eyeMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const pupilMat = track(new THREE.MeshBasicMaterial({ color: 0x111111 }));

    // Legs pivoted at hip
    this.leftLeg = new THREE.Group();
    this.leftLeg.position.set(-0.13, 0.64, 0);
    const lShin = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.56, 0.18)), pantsMat);
    lShin.position.set(0, -0.28, 0);
    lShin.castShadow = true;
    this.leftLeg.add(lShin);
    const lShoe = new THREE.Mesh(track(new THREE.BoxGeometry(0.20, 0.12, 0.28)), shoeMat);
    lShoe.position.set(0, -0.58, 0.04);
    this.leftLeg.add(lShoe);
    // Duct-tape repair wrap around left sneaker
    const lTape = new THREE.Mesh(track(new THREE.BoxGeometry(0.21, 0.05, 0.14)), tapeMat);
    lTape.position.set(0, -0.56, 0.08);
    this.leftLeg.add(lTape);
    this.intruderRoot.add(this.leftLeg);

    this.rightLeg = new THREE.Group();
    this.rightLeg.position.set(0.13, 0.64, 0);
    const rShin = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.56, 0.18)), pantsMat);
    rShin.position.set(0, -0.28, 0);
    rShin.castShadow = true;
    this.rightLeg.add(rShin);
    const rShoe = new THREE.Mesh(track(new THREE.BoxGeometry(0.20, 0.12, 0.28)), shoeMat);
    rShoe.position.set(0, -0.58, 0.04);
    this.rightLeg.add(rShoe);
    this.intruderRoot.add(this.rightLeg);

    // Hunched goblin upper-body pivot
    this.bodyTiltGroup = new THREE.Group();
    this.bodyTiltGroup.position.set(0, 0.64, 0);
    this.intruderRoot.add(this.bodyTiltGroup);

    // Baggy tattered coat torso + stitched patches + rope belt
    const torso = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.74, 0.36)), coatMat);
    torso.position.set(0, 0.35, 0);
    torso.castShadow = true;
    this.bodyTiltGroup.add(torso);

    const coatSkirt = new THREE.Mesh(track(new THREE.BoxGeometry(0.60, 0.26, 0.40)), coatMat);
    coatSkirt.position.set(0, -0.02, 0);
    this.bodyTiltGroup.add(coatSkirt);

    const patch1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.18, 0.02)), patchMat);
    patch1.position.set(-0.14, 0.38, 0.185);
    patch1.rotation.z = 0.15;
    this.bodyTiltGroup.add(patch1);

    const patch2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.15, 0.15, 0.02)), patchMat);
    patch2.position.set(0.15, 0.20, -0.185);
    patch2.rotation.z = -0.2;
    this.bodyTiltGroup.add(patch2);

    const belt = new THREE.Mesh(track(new THREE.BoxGeometry(0.59, 0.06, 0.39)), ropeMat);
    belt.position.set(0, 0.14, 0);
    this.bodyTiltGroup.add(belt);

    // Head, crazy wide eyes, thick scruffy beard, crooked beanie
    const head = new THREE.Mesh(track(new THREE.BoxGeometry(0.35, 0.35, 0.34)), skinMat);
    head.position.set(0, 0.90, 0.05);
    head.castShadow = true;
    this.bodyTiltGroup.add(head);

    for (const ex of [-0.08, 0.08]) {
      const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.045, 8, 8)), eyeMat);
      eye.position.set(ex, 0.94, 0.22);
      this.bodyTiltGroup.add(eye);
      const pupil = new THREE.Mesh(track(new THREE.SphereGeometry(0.022, 8, 8)), pupilMat);
      pupil.position.set(ex + (ex < 0 ? 0.01 : -0.01), 0.94, 0.255);
      this.bodyTiltGroup.add(pupil);
    }

    const beard = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.20, 0.18)), beardMat);
    beard.position.set(0, 0.77, 0.16);
    this.bodyTiltGroup.add(beard);

    const hairBack = new THREE.Mesh(track(new THREE.BoxGeometry(0.39, 0.24, 0.22)), beardMat);
    hairBack.position.set(0, 0.92, -0.09);
    this.bodyTiltGroup.add(hairBack);

    const beanieGroup = new THREE.Group();
    beanieGroup.position.set(0, 1.07, 0.03);
    beanieGroup.rotation.z = -0.18;
    beanieGroup.rotation.x = -0.12;
    const beanieBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.19, 0.21, 0.18, 12)), beanieMat);
    beanieGroup.add(beanieBase);
    const beanieTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.17, 10, 10)), beanieMat);
    beanieTip.position.set(0.03, 0.11, -0.03);
    beanieGroup.add(beanieTip);
    this.bodyTiltGroup.add(beanieGroup);

    // Arms
    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.34, 0.64, 0.02);
    const lArmMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.48, 0.14)), patchMat);
    lArmMesh.position.set(0, -0.19, 0);
    this.leftArm.add(lArmMesh);
    const lHand = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.12, 0.12)), skinMat);
    lHand.position.set(0, -0.45, 0);
    this.leftArm.add(lHand);
    this.bodyTiltGroup.add(this.leftArm);

    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.34, 0.64, 0.02);
    const rArmMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.48, 0.14)), coatMat);
    rArmMesh.position.set(0, -0.19, 0);
    this.rightArm.add(rArmMesh);
    const rHand = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.12, 0.12)), skinMat);
    rHand.position.set(0, -0.45, 0);
    this.rightArm.add(rHand);
    this.bodyTiltGroup.add(this.rightArm);

    // Smoke bomb builder (one held in hand, one airborne after throw)
    const buildBombMesh = (): THREE.Group => {
      const g = new THREE.Group();
      const canMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x7e22ce,
          emissive: 0x4c1d95,
          emissiveIntensity: 0.6,
          metalness: 0.4,
          roughness: 0.35,
        })
      );
      const stripeMat = track(
        new THREE.MeshBasicMaterial({
          color: 0x84cc16,
        })
      );
      const sparkMat = track(
        new THREE.MeshBasicMaterial({
          color: 0xfacc15,
        })
      );
      const body = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.085, 0.24, 12)), canMat);
      g.add(body);
      const band = new THREE.Mesh(track(new THREE.CylinderGeometry(0.084, 0.084, 0.05, 12)), stripeMat);
      g.add(band);
      const nozzle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.045, 0.06, 10)), stripeMat);
      nozzle.position.y = 0.14;
      g.add(nozzle);
      const spark = new THREE.Mesh(track(new THREE.SphereGeometry(0.05, 8, 8)), sparkMat);
      spark.position.y = 0.19;
      g.add(spark);
      return g;
    };

    this.heldBomb = buildBombMesh();
    this.heldBomb.position.set(0, -0.5, 0.08);
    this.rightArm.add(this.heldBomb);

    this.thrownBomb = buildBombMesh();
    this.thrownBomb.visible = false;
    this.scene.add(this.thrownBomb);

    // Comic "heheheh!" floating sprite above his head
    this.laughTexture = makeSpeechBubbleTexture('heheheh!');
    const laughMat = track(
      new THREE.SpriteMaterial({
        map: this.laughTexture,
        transparent: true,
        opacity: 1,
        depthTest: false,
      })
    );
    this.laughSprite = new THREE.Sprite(laughMat);
    this.laughSprite.scale.set(1.35, 0.5, 1);
    this.laughSprite.position.set(0, 2.25, 0);
    this.laughSprite.visible = false;
    this.intruderRoot.add(this.laughSprite);

    this.scene.add(this.intruderRoot);
  }

  public start(event: SmokeBombEventState, serverTime?: number): void {
    if (typeof serverTime === 'number') {
      this.serverOffsetMs = serverTime - Date.now();
    }
    if (this.event && this.event.startedAt === event.startedAt && this.event.judgeId === event.judgeId) {
      return;
    }
    this.event = { ...event };
    const elapsedSec = Math.max(0, (Date.now() + this.serverOffsetMs - event.startedAt) / 1000);
    const detonateSec = event.detonateAtMs / 1000;
    this.throwTriggered = elapsedSec > 1.15;
    this.detonateTriggered = elapsedSec > detonateSec;
    this.laughTriggered = elapsedSec > detonateSec + 0.15;
    if (elapsedSec < 4.5) {
      this.shakeBoost = 0.95;
      this.intruderRoot.visible = true;
      this.intruderRoot.position.set(0, 0, 12.2);
      this.intruderRoot.rotation.y = Math.PI; // Facing -Z (into courtroom)
      this.heldBomb.visible = !this.throwTriggered;
    } else {
      this.intruderRoot.visible = false;
      this.thrownBomb.visible = false;
    }
  }

  public clear(): void {
    this.event = null;
    this.throwTriggered = false;
    this.detonateTriggered = false;
    this.laughTriggered = false;
    this.tripIntensity = 0;
    this.shakeBoost = 0;
    this.intruderRoot.visible = false;
    this.thrownBomb.visible = false;
    this.laughSprite.visible = false;
  }

  public getDoorAngle(): number {
    return this.doorAngle;
  }

  public getShakeBoost(): number {
    return this.shakeBoost;
  }

  public getTripIntensity(): number {
    return this.tripIntensity;
  }

  public isTripActive(): boolean {
    return this.tripIntensity > 0.02;
  }

  public update(dt: number, elapsed: number): void {
    this.shakeBoost = THREE.MathUtils.damp(this.shakeBoost, 0, 6.0, dt);

    if (!this.event) {
      this.doorAngle = THREE.MathUtils.damp(this.doorAngle, 0, 3.4, dt);
      this.tripIntensity = THREE.MathUtils.damp(this.tripIntensity, 0, 4.0, dt);
      return;
    }

    const ev = this.event;
    const evElapsedMs = Math.max(0, Date.now() + this.serverOffsetMs - ev.startedAt);
    const evSec = evElapsedMs / 1000;
    const detonateSec = ev.detonateAtMs / 1000;
    const throwSec = 1.1;
    const turnSec = detonateSec + 0.35;
    const exitDoneSec = 4.45;
    const totalSec = detonateSec + ev.tripDurationMs / 1000;

    // Doors slam open at burst-in (0s..4.6s), then swing closed
    if (evSec < exitDoneSec + 0.25) {
      const targetDoor = evSec < 0.3 ? 1.72 : 1.48;
      this.doorAngle = THREE.MathUtils.damp(this.doorAngle, targetDoor, evSec < 0.35 ? 26 : 6, dt);
    } else {
      this.doorAngle = THREE.MathUtils.damp(this.doorAngle, 0, 3.2, dt);
    }

    // Animate homeless intruder rushing in, throwing bomb, laughing "heheheh!", and bolting out
    if (evSec < exitDoneSec) {
      this.intruderRoot.visible = true;
      if (evSec < throwSec) {
        // Sprinting through open doorway toward center aisle (z = 12.2 -> 2.1)
        const p = Math.min(1, evSec / throwSec);
        const smooth = 1 - Math.pow(1 - p, 1.5);
        this.intruderRoot.position.set(Math.sin(p * Math.PI) * 0.25, Math.abs(Math.sin(elapsed * 20)) * 0.16, 12.2 - smooth * 10.1);
        this.intruderRoot.rotation.y = Math.PI; // facing -Z into courtroom
        this.bodyTiltGroup.rotation.x = 0.28;
        this.leftLeg.rotation.x = Math.sin(elapsed * 22) * 0.9;
        this.rightLeg.rotation.x = -Math.sin(elapsed * 22) * 0.9;
        this.leftArm.rotation.x = -Math.sin(elapsed * 22) * 0.7;
        // Wind up right arm ready to throw
        this.rightArm.rotation.x = p > 0.7 ? -2.4 * ((p - 0.7) / 0.3) : Math.sin(elapsed * 22) * 0.7;
        this.heldBomb.visible = true;
        this.laughSprite.visible = false;
      } else if (evSec < turnSec) {
        // Follow-through throw pose + hop!
        const p = (evSec - throwSec) / Math.max(0.01, turnSec - throwSec);
        this.intruderRoot.position.set(0, Math.sin(p * Math.PI) * 0.25, 2.1);
        this.intruderRoot.rotation.y = Math.PI + Math.max(0, (p - 0.55) / 0.45) * Math.PI;
        this.bodyTiltGroup.rotation.x = 0.12 - Math.sin(p * Math.PI) * 0.2;
        this.rightArm.rotation.x = -2.4 + Math.min(1, p * 2.5) * 3.1;
        this.leftArm.rotation.x = -0.6;
        this.leftLeg.rotation.x = THREE.MathUtils.damp(this.leftLeg.rotation.x, 0, 12, dt);
        this.rightLeg.rotation.x = THREE.MathUtils.damp(this.rightLeg.rotation.x, 0, 12, dt);
        this.heldBomb.visible = false;
      } else {
        // Laughing "heheheh!" and sprinting wildly back out the open door!
        const outP = Math.min(1, (evSec - turnSec) / Math.max(0.01, exitDoneSec - turnSec));
        this.intruderRoot.position.set(Math.sin(outP * Math.PI * 2) * 0.35, Math.abs(Math.sin(elapsed * 24)) * 0.2, 2.1 + outP * 11.8);
        this.intruderRoot.rotation.y = 0; // facing +Z out the door!
        this.bodyTiltGroup.rotation.x = 0.32;
        this.leftLeg.rotation.x = Math.sin(elapsed * 24) * 0.95;
        this.rightLeg.rotation.x = -Math.sin(elapsed * 24) * 0.95;
        this.leftArm.rotation.x = -Math.sin(elapsed * 24) * 0.85;
        this.rightArm.rotation.x = Math.sin(elapsed * 24) * 0.85;
        this.heldBomb.visible = false;
      }
    } else {
      this.intruderRoot.visible = false;
      this.laughSprite.visible = false;
    }

    // Thrown smoke bomb projectile trajectory (throwSec .. detonateSec)
    if (evSec >= throwSec && evSec < detonateSec) {
      const tp = (evSec - throwSec) / Math.max(0.01, detonateSec - throwSec);
      this.thrownBomb.visible = true;
      this.thrownBomb.position.set(
        THREE.MathUtils.lerp(0.32, 0.0, tp),
        1.25 * (1 - tp) + 0.16 * tp + Math.sin(tp * Math.PI) * 1.45,
        THREE.MathUtils.lerp(1.8, -1.1, tp)
      );
      this.thrownBomb.rotation.x += dt * 14;
      this.thrownBomb.rotation.z += dt * 11;
    } else {
      this.thrownBomb.visible = false;
    }

    // Trigger detonation smoke cloud + "heheheh" laugh right on impact
    if (evSec >= detonateSec && !this.detonateTriggered) {
      this.detonateTriggered = true;
      this.shakeBoost = 1.1;
      this.onDetonate?.(0, 0.2, -1.1);
    }
    if (evSec >= detonateSec + 0.08 && !this.laughTriggered && evSec < exitDoneSec) {
      this.laughTriggered = true;
      this.onGremlinLaugh?.();
    }
    if (evSec >= detonateSec && evSec < exitDoneSec) {
      this.laughSprite.visible = true;
      const bounce = 1 + Math.sin(elapsed * 18) * 0.12;
      this.laughSprite.scale.set(1.38 * bounce, 0.52 * bounce, 1);
      this.laughSprite.position.set(0, 2.28 + Math.abs(Math.sin(elapsed * 12)) * 0.18, 0);
    }

    // 1-minute weird visual distortion + wrong color trip (ramps in after detonation, fades out smoothly at 60s)
    if (evSec < detonateSec) {
      this.tripIntensity = 0;
    } else if (evSec < totalSec) {
      const sinceBoom = evSec - detonateSec;
      const fadeIn = Math.min(1, sinceBoom / 0.85);
      const remain = totalSec - evSec;
      const fadeOut = remain < 2.6 ? Math.max(0, remain / 2.6) : 1;
      this.tripIntensity = fadeIn * fadeOut;
    } else {
      this.clear();
    }
  }

  public dispose(): void {
    this.clear();
    this.scene.remove(this.intruderRoot);
    this.scene.remove(this.thrownBomb);
    this.laughTexture.dispose();
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
  }
}
