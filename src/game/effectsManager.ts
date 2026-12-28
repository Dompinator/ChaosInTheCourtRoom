import * as THREE from 'three';
import type { CourtroomTextureSet } from './proceduralTextures';
import { COURTROOM_BOUNDS, type CourtroomFireState } from './types';

interface LiquidDrop {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  age: number;
  life: number;
}

interface FlyingPaper {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rotSpeedX: number;
  rotSpeedY: number;
  age: number;
  life: number;
  wobblePhase: number;
  gravity: number;
  maxFallSpeed: number;
  drag: number;
  swayAmp: number;
  ownsMaterial?: boolean;
}

interface SplatterDecal {
  mesh: THREE.Mesh;
  age: number;
  maxLife: number;
  baseOpacity: number;
}

interface PuffParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  grow: number;
  age: number;
  life: number;
  gravity: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  maxScale: number;
}

interface FireEmitter {
  x: number;
  y: number;
  z: number;
  baseScale: number;
  heightScale: number;
  phase: number;
  distNorm: number; // 0 = origin, 1 = farthest corner
}

interface FireEmber {
  x: number;
  y: number;
  z: number;
  vy: number;
  driftPhase: number;
  emitterIdx: number;
  age: number;
  life: number;
}

const MAX_DROPS = 260;
const MAX_DECALS = 38;
const MAX_FIRE_FLAMES = 176;
const MAX_FIRE_EMBERS = 96;
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();

/**
 * Manages dramatic visual effects:
 * - Exaggerated non-graphic dark-red liquid explosion on Guilty verdict
 * - Temporary floor/wall/furniture splatter decals (fade & auto-cleanup)
 * - Flying fluttering legal papers when stacks are knocked or thrown
 * - Subtle golden celebratory confetti on Not Guilty verdict
 */
export class CourtroomEffects {
  private scene: THREE.Scene;
  private textures: CourtroomTextureSet;
  private dropMesh: THREE.InstancedMesh;
  private dropMat: THREE.MeshStandardMaterial;
  private drops: LiquidDrop[] = [];
  private papers: FlyingPaper[] = [];
  private decals: SplatterDecal[] = [];
  private puffs: PuffParticle[] = [];
  private rings: ShockwaveRing[] = [];
  private flashLight: THREE.PointLight | null = null;
  private flashTimer = 0;
  private paperGeo: THREE.PlaneGeometry;
  private confettiGeo: THREE.PlaneGeometry;
  private paperMat: THREE.MeshStandardMaterial;
  private goldMat: THREE.MeshStandardMaterial;
  private confettiMats: THREE.MeshStandardMaterial[] = [];
  private decalGeo: THREE.PlaneGeometry;
  private puffGeo: THREE.SphereGeometry;
  private bloodEnabled = true;

  // Spreading courtroom Molotov fire system
  private fireState: CourtroomFireState | null = null;
  private fireServerOffsetMs = 0;
  private fireIntensity = 0;
  private fireOuterMesh: THREE.InstancedMesh;
  private fireCoreMesh: THREE.InstancedMesh;
  private fireEmberMesh: THREE.InstancedMesh;
  private fireOuterMat: THREE.MeshBasicMaterial;
  private fireCoreMat: THREE.MeshBasicMaterial;
  private fireEmberMat: THREE.MeshBasicMaterial;
  private fireLights: THREE.PointLight[] = [];
  private fireEmitters: FireEmitter[] = [];
  private fireEmbers: FireEmber[] = [];
  private fireGlowDecal: THREE.Mesh | null = null;

  public shakeAmount = 0;

  constructor(scene: THREE.Scene, textures: CourtroomTextureSet) {
    this.scene = scene;
    this.textures = textures;

    // Realistic dark crimson glossy liquid droplets (non-graphic, no gore/bones/anatomy)
    const dropGeo = new THREE.SphereGeometry(0.065, 8, 8);
    this.dropMat = new THREE.MeshStandardMaterial({
      color: 0x5c0909,
      roughness: 0.14,
      metalness: 0.12,
    });
    this.dropMesh = new THREE.InstancedMesh(dropGeo, this.dropMat, MAX_DROPS);
    this.dropMesh.frustumCulled = false;
    this.dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < MAX_DROPS; i++) {
      this.drops.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        age: 0,
        life: 1,
      });
      _mat4.makeScale(0, 0, 0);
      this.dropMesh.setMatrixAt(i, _mat4);
    }
    this.dropMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.dropMesh);

    this.paperGeo = new THREE.PlaneGeometry(0.24, 0.31);
    this.confettiGeo = new THREE.PlaneGeometry(0.085, 0.14);
    this.paperMat = new THREE.MeshStandardMaterial({
      map: textures.paperTexture,
      side: THREE.DoubleSide,
      roughness: 0.88,
    });
    this.goldMat = new THREE.MeshStandardMaterial({
      color: 0xe3b856,
      metalness: 0.85,
      roughness: 0.25,
      side: THREE.DoubleSide,
    });
    const palette = [0xff3b78, 0x38bdf8, 0xfacc15, 0x4ade80, 0xc084fc, 0xf97316, 0xfef08a];
    this.confettiMats = palette.map(
      (col) =>
        new THREE.MeshStandardMaterial({
          color: col,
          metalness: 0.35,
          roughness: 0.28,
          side: THREE.DoubleSide,
        })
    );
    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    this.puffGeo = new THREE.SphereGeometry(0.18, 8, 8);

    // Instanced spreading courtroom flames (outer orange-red + inner hot yellow core + embers)
    const flameOuterGeo = new THREE.ConeGeometry(0.62, 2.2, 7, 1, false);
    flameOuterGeo.translate(0, 1.0, 0); // Pivot at ground
    this.fireOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff5200,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.fireOuterMesh = new THREE.InstancedMesh(flameOuterGeo, this.fireOuterMat, MAX_FIRE_FLAMES);
    this.fireOuterMesh.frustumCulled = false;
    this.fireOuterMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fireOuterMesh.visible = false;

    const flameCoreGeo = new THREE.ConeGeometry(0.36, 1.48, 6, 1, false);
    flameCoreGeo.translate(0, 0.68, 0);
    this.fireCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffdc6b,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.fireCoreMesh = new THREE.InstancedMesh(flameCoreGeo, this.fireCoreMat, MAX_FIRE_FLAMES);
    this.fireCoreMesh.frustumCulled = false;
    this.fireCoreMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fireCoreMesh.visible = false;

    const emberGeo = new THREE.SphereGeometry(0.055, 5, 5);
    this.fireEmberMat = new THREE.MeshBasicMaterial({
      color: 0xffc44d,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireEmberMesh = new THREE.InstancedMesh(emberGeo, this.fireEmberMat, MAX_FIRE_EMBERS);
    this.fireEmberMesh.frustumCulled = false;
    this.fireEmberMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fireEmberMesh.visible = false;

    _mat4.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_FIRE_FLAMES; i++) {
      this.fireOuterMesh.setMatrixAt(i, _mat4);
      this.fireCoreMesh.setMatrixAt(i, _mat4);
    }
    for (let i = 0; i < MAX_FIRE_EMBERS; i++) {
      this.fireEmberMesh.setMatrixAt(i, _mat4);
    }
    this.scene.add(this.fireOuterMesh);
    this.scene.add(this.fireCoreMesh);
    this.scene.add(this.fireEmberMesh);

    const lightPositions: Array<[number, number, number]> = [
      [0, 2.6, 0],
      [-4.2, 2.2, -5.2],
      [4.2, 2.2, 4.8],
    ];
    for (const [lx, ly, lz] of lightPositions) {
      const pl = new THREE.PointLight(0xff6b1a, 0, 26, 1.4);
      pl.position.set(lx, ly, lz);
      this.scene.add(pl);
      this.fireLights.push(pl);
    }
  }

  public setBloodEnabled(enabled: boolean): void {
    this.bloodEnabled = enabled;
    if (!enabled) this.clearBlood();
  }

  public spawnGuiltyExplosion(x: number, y: number, z: number): void {
    this.shakeAmount = 0.58;
    if (!this.bloodEnabled) {
      // Fallback harmless paper puff if user disabled blood effects
      this.spawnPaperBurst(x, y, z, 36);
      return;
    }

    // Burst 240+ dark-red droplets arcing outward through the courtroom!
    let spawned = 0;
    for (let i = 0; i < this.drops.length && spawned < 240; i++) {
      const d = this.drops[i];
      if (!d.active) {
        const theta = Math.random() * Math.PI * 2;
        const speed = 2.6 + Math.random() * 9.2;
        d.active = true;
        d.x = x + (Math.random() - 0.5) * 0.45;
        d.y = y + (Math.random() - 0.5) * 0.7;
        d.z = z + (Math.random() - 0.5) * 0.45;
        d.vx = Math.cos(theta) * speed;
        d.vy = 2.5 + Math.random() * 8.5;
        d.vz = Math.sin(theta) * speed;
        d.scale = 0.65 + Math.random() * 1.95;
        d.age = 0;
        d.life = 1.6 + Math.random() * 1.4;
        spawned++;
      }
    }

    // Immediate splatter cluster on the surrounding floor & nearby surfaces
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const dist = i < 3 ? Math.random() * 0.9 : 0.7 + Math.random() * 3.8;
      const sx = THREE.MathUtils.clamp(x + Math.cos(a) * dist, COURTROOM_BOUNDS.minX + 0.6, COURTROOM_BOUNDS.maxX - 0.6);
      const sz = THREE.MathUtils.clamp(z + Math.sin(a) * dist, COURTROOM_BOUNDS.minZ + 0.6, COURTROOM_BOUNDS.maxZ - 0.6);
      this.spawnSplatterDecal(sx, 0.028 + i * 0.0005, sz, -Math.PI / 2, 0, 0.85 + Math.random() * 1.5);
    }

    // Wall splatters if defendant was near a wall
    if (x > 4.2) {
      this.spawnSplatterDecal(8.55, 1.4 + Math.random() * 1.4, z + (Math.random() - 0.5) * 2.5, 0, -Math.PI / 2, 1.5 + Math.random() * 1.2);
    }
    if (x < -4.2) {
      this.spawnSplatterDecal(-8.55, 1.4 + Math.random() * 1.4, z + (Math.random() - 0.5) * 2.5, 0, Math.PI / 2, 1.5 + Math.random() * 1.2);
    }
    if (z < -4.2) {
      this.spawnSplatterDecal(x + (Math.random() - 0.5) * 2.4, 1.6 + Math.random() * 1.2, -10.16, 0, 0, 1.6 + Math.random() * 1.1);
    }
  }

  public spawnSplatterDecal(
    x: number,
    y: number,
    z: number,
    rotX: number,
    rotY: number,
    size: number
  ): void {
    // Keep decal count bounded for smooth performance
    while (this.decals.length >= MAX_DECALS) {
      const oldest = this.decals.shift()!;
      this.scene.remove(oldest.mesh);
      (oldest.mesh.material as THREE.Material).dispose();
    }

    const tex = this.textures.splatterTextures[Math.floor(Math.random() * this.textures.splatterTextures.length)];
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      opacity: 0.92,
      roughness: 0.16,
      metalness: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(this.decalGeo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rotX, rotY, Math.random() * Math.PI * 2);
    mesh.scale.set(size, size, 1);
    this.scene.add(mesh);

    this.decals.push({
      mesh,
      age: 0,
      maxLife: 24 + Math.random() * 6, // Temporary decals fade away cleanly
      baseOpacity: 0.92,
    });
  }

  public spawnTomatoSplash(
    x: number,
    y: number,
    z: number,
    nx = 0,
    ny = 1,
    nz = 0
  ): void {
    this.shakeAmount = Math.max(this.shakeAmount, 0.14);

    // Bright juicy tomato pulp & seed flecks bursting outward
    const pulpGeo = this.puffGeo;
    for (let i = 0; i < 18; i++) {
      const isSeed = i >= 13;
      const mat = new THREE.MeshStandardMaterial({
        color: isSeed ? 0xf2d16b : 0xc9261a,
        roughness: isSeed ? 0.5 : 0.18,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(pulpGeo, mat);
      mesh.position.set(x, y + 0.08, z);
      mesh.scale.setScalar(isSeed ? 0.18 : 0.28 + Math.random() * 0.28);
      this.scene.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 4.5;
      this.puffs.push({
        mesh,
        vx: Math.cos(a) * spd + nx * 2.2,
        vy: 1.5 + Math.random() * 4.0 + ny * 1.4,
        vz: Math.sin(a) * spd + nz * 2.2,
        grow: -0.25,
        age: 0,
        life: 0.75 + Math.random() * 0.55,
        gravity: 16,
      });
    }

    // Tomato splash decal oriented to hit surface (floor or wall)
    while (this.decals.length >= MAX_DECALS) {
      const oldest = this.decals.shift()!;
      this.scene.remove(oldest.mesh);
      (oldest.mesh.material as THREE.Material).dispose();
    }
    const tex = this.textures.splatterTextures[Math.floor(Math.random() * this.textures.splatterTextures.length)];
    const dMat = new THREE.MeshStandardMaterial({
      map: tex,
      color: 0xff5a45,
      transparent: true,
      opacity: 0.94,
      roughness: 0.2,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const decal = new THREE.Mesh(this.decalGeo, dMat);
    const isWall = Math.abs(ny) < 0.5;
    decal.position.set(x + nx * 0.03, Math.max(0.032, y + ny * 0.03), z + nz * 0.03);
    if (isWall) {
      if (Math.abs(nx) > 0.5) {
        decal.rotation.set(0, nx > 0 ? Math.PI / 2 : -Math.PI / 2, Math.random() * Math.PI * 2);
      } else {
        decal.rotation.set(0, nz > 0 ? 0 : Math.PI, Math.random() * Math.PI * 2);
      }
    } else {
      decal.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
    }
    const sz = 0.85 + Math.random() * 0.55;
    decal.scale.set(sz, sz, 1);
    this.scene.add(decal);
    this.decals.push({ mesh: decal, age: 0, maxLife: 18, baseOpacity: 0.94 });
  }

  public spawnFartCloud(x: number, y: number, z: number, yaw: number): void {
    // Huge building-wide quake!
    this.shakeAmount = Math.max(this.shakeAmount, 2.25);

    const backX = -Math.sin(yaw);
    const backZ = -Math.cos(yaw);
    const originY = Math.max(0.55, y + 0.72);

    // Dual expanding noxious shockwave rings
    const ringSpecs = [
      { color: 0x84cc16, opacity: 0.82, life: 0.75, maxScale: 13.5, inner: 0.2, outer: 0.52 },
      { color: 0x4d7c0f, opacity: 0.68, life: 1.05, maxScale: 19.5, inner: 0.22, outer: 0.48 },
    ];
    for (const spec of ringSpecs) {
      const ringGeo = new THREE.RingGeometry(spec.inner, spec.outer, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: spec.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: spec.opacity,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x + backX * 0.35, Math.max(0.08, y + 0.14), z + backZ * 0.35);
      this.scene.add(ring);
      this.rings.push({ mesh: ring, age: 0, life: spec.life, maxScale: spec.maxScale });
    }

    // 46 billowing toxic green & swamp-olive fart cloud puffs
    const colors = [0x84cc16, 0x65a30d, 0xa3e635, 0x4d7c0f, 0xbef264];
    for (let i = 0; i < 46; i++) {
      const col = colors[i % colors.length];
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.38,
        roughness: 0.92,
        transparent: true,
        opacity: 0.82,
      });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      mesh.position.set(
        x + backX * 0.32 + (Math.random() - 0.5) * 0.35,
        originY + (Math.random() - 0.5) * 0.32,
        z + backZ * 0.32 + (Math.random() - 0.5) * 0.35
      );
      mesh.scale.setScalar(0.95 + Math.random() * 1.15);
      this.scene.add(mesh);
      const angle = Math.random() * Math.PI * 2;
      const radial = 0.9 + Math.random() * 3.4;
      const jet = 2.6 + Math.random() * 4.4;
      this.puffs.push({
        mesh,
        vx: backX * jet + Math.cos(angle) * radial,
        vy: 0.65 + Math.random() * 2.5,
        vz: backZ * jet + Math.sin(angle) * radial,
        grow: 2.2 + Math.random() * 1.2,
        age: 0,
        life: 2.4 + Math.random() * 1.8,
        gravity: -0.75, // Rises & hangs dramatically in the courtroom
      });
    }
  }

  public spawnSmokeBombCloud(x: number, y: number, z: number): void {
    this.shakeAmount = Math.max(this.shakeAmount, 1.05);

    // Expanding psychedelic shockwave rings across courtroom floor
    const ringSpecs = [
      { color: 0xd946ef, opacity: 0.85, life: 0.72, maxScale: 15.0, inner: 0.2, outer: 0.54 },
      { color: 0x22d3ee, opacity: 0.75, life: 0.96, maxScale: 21.0, inner: 0.22, outer: 0.48 },
    ];
    for (const spec of ringSpecs) {
      const ringGeo = new THREE.RingGeometry(spec.inner, spec.outer, 36);
      const ringMat = new THREE.MeshBasicMaterial({
        color: spec.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: spec.opacity,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, Math.max(0.08, y), z);
      this.scene.add(ring);
      this.rings.push({ mesh: ring, age: 0, life: spec.life, maxScale: spec.maxScale });
    }

    // Thick billowing neon-purple / magenta / acid-green smoke bomb clouds
    const colors = [0xc026d3, 0xa855f7, 0x22d3ee, 0x84cc16, 0xf472b6, 0xe879f9];
    for (let i = 0; i < 68; i++) {
      const col = colors[i % colors.length];
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.52,
        roughness: 0.9,
        transparent: true,
        opacity: 0.88,
      });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      mesh.position.set(
        x + (Math.random() - 0.5) * 0.9,
        Math.max(0.25, y + Math.random() * 0.65),
        z + (Math.random() - 0.5) * 0.9
      );
      mesh.scale.setScalar(1.25 + Math.random() * 1.45);
      this.scene.add(mesh);
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 5.8;
      this.puffs.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: 1.0 + Math.random() * 3.4,
        vz: Math.sin(angle) * spd,
        grow: 2.8 + Math.random() * 1.6,
        age: 0,
        life: 3.4 + Math.random() * 2.4,
        gravity: -0.65,
      });
    }
  }

  public spawnDynamiteExplosion(x: number, y: number, z: number): void {
    this.shakeAmount = 1.45;

    // Intense blinding blast flash light
    if (!this.flashLight) {
      this.flashLight = new THREE.PointLight(0xffaa44, 0, 34, 1.2);
      this.scene.add(this.flashLight);
    }
    this.flashLight.position.set(x, Math.max(0.8, y + 0.7), z);
    this.flashLight.intensity = 135;
    this.flashTimer = 0.55;

    // Triple concentric shockwave rings expanding across the entire courtroom
    const ringSpecs = [
      { color: 0xfff0cc, opacity: 0.88, life: 0.42, maxScale: 10.5, inner: 0.25, outer: 0.6 },
      { color: 0xffa94d, opacity: 0.78, life: 0.58, maxScale: 15.5, inner: 0.22, outer: 0.48 },
      { color: 0xe6d2b3, opacity: 0.68, life: 0.76, maxScale: 21.0, inner: 0.2, outer: 0.44 },
    ];
    for (const spec of ringSpecs) {
      const ringGeo = new THREE.RingGeometry(spec.inner, spec.outer, 36);
      const ringMat = new THREE.MeshBasicMaterial({
        color: spec.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: spec.opacity,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, Math.max(0.06, y + 0.08), z);
      this.scene.add(ring);
      this.rings.push({ mesh: ring, age: 0, life: spec.life, maxScale: spec.maxScale });
    }

    // 84 intense explosion particles: white-hot core, giant fireballs, high-speed embers, towering smoke
    for (let i = 0; i < 84; i++) {
      const isCore = i < 10;
      const isFire = i >= 10 && i < 34;
      const isSpark = i >= 34 && i < 62;
      const mat = new THREE.MeshStandardMaterial({
        color: isCore ? 0xfff7dd : isFire ? 0xff8a1f : isSpark ? 0xffe066 : 0x26211d,
        emissive: isCore ? 0xffea9f : isFire ? 0xff4500 : isSpark ? 0xffaa00 : 0x000000,
        emissiveIntensity: isCore ? 3.4 : isFire ? 2.4 : isSpark ? 2.9 : 0,
        roughness: isCore || isFire || isSpark ? 0.25 : 0.96,
        transparent: true,
        opacity: isCore || isSpark ? 1.0 : isFire ? 0.95 : 0.86,
      });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      mesh.position.set(
        x + (Math.random() - 0.5) * 0.85,
        Math.max(0.18, y + (Math.random() - 0.5) * 0.6),
        z + (Math.random() - 0.5) * 0.85
      );
      const a = Math.random() * Math.PI * 2;
      if (isCore) {
        mesh.scale.setScalar(1.3 + Math.random() * 1.1);
        const spd = 0.6 + Math.random() * 2.2;
        this.puffs.push({
          mesh,
          vx: Math.cos(a) * spd,
          vy: 1.5 + Math.random() * 3.5,
          vz: Math.sin(a) * spd,
          grow: 4.5,
          age: 0,
          life: 0.28 + Math.random() * 0.16,
          gravity: -3.0,
        });
      } else if (isSpark) {
        mesh.scale.setScalar(0.16 + Math.random() * 0.18);
        const spd = 6.5 + Math.random() * 13.0;
        this.puffs.push({
          mesh,
          vx: Math.cos(a) * spd,
          vy: 4.8 + Math.random() * 10.5,
          vz: Math.sin(a) * spd,
          grow: -0.08,
          age: 0,
          life: 0.9 + Math.random() * 0.7,
          gravity: 13.5,
        });
      } else if (isFire) {
        mesh.scale.setScalar(1.25 + Math.random() * 1.6);
        const spd = 1.8 + Math.random() * 6.2;
        this.puffs.push({
          mesh,
          vx: Math.cos(a) * spd,
          vy: 3.0 + Math.random() * 6.5,
          vz: Math.sin(a) * spd,
          grow: 3.4,
          age: 0,
          life: 0.55 + Math.random() * 0.35,
          gravity: -2.4,
        });
      } else {
        mesh.scale.setScalar(1.5 + Math.random() * 1.8);
        const spd = 1.2 + Math.random() * 4.8;
        this.puffs.push({
          mesh,
          vx: Math.cos(a) * spd,
          vy: 2.6 + Math.random() * 4.8,
          vz: Math.sin(a) * spd,
          grow: 2.8,
          age: 0,
          life: 2.8 + Math.random() * 2.0,
          gravity: -1.1,
        });
      }
      this.scene.add(mesh);
    }

    // Multiple overlapping soot scorch craters on the floor
    for (let i = 0; i < 4; i++) {
      while (this.decals.length >= MAX_DECALS) {
        const oldest = this.decals.shift()!;
        this.scene.remove(oldest.mesh);
        (oldest.mesh.material as THREE.Material).dispose();
      }
      const tex = this.textures.splatterTextures[Math.floor(Math.random() * this.textures.splatterTextures.length)];
      const sMat = new THREE.MeshStandardMaterial({
        map: tex,
        color: i === 0 ? 0x120e0b : 0x241d17,
        transparent: true,
        opacity: i === 0 ? 0.92 : 0.72,
        roughness: 0.97,
        metalness: 0.0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      });
      const scorch = new THREE.Mesh(this.decalGeo, sMat);
      const offsetR = i === 0 ? 0 : 0.8 + Math.random() * 1.4;
      const offsetA = (i / 3) * Math.PI * 2 + Math.random() * 0.5;
      scorch.position.set(x + Math.cos(offsetA) * offsetR, 0.032 + i * 0.0004, z + Math.sin(offsetA) * offsetR);
      scorch.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
      const sz = i === 0 ? 4.4 : 2.2 + Math.random() * 1.4;
      scorch.scale.set(sz, sz, 1);
      this.scene.add(scorch);
      this.decals.push({ mesh: scorch, age: 0, maxLife: 30, baseOpacity: sMat.opacity });
    }
  }

  public getFireIntensity(): number {
    return this.fireIntensity;
  }

  public clearFire(): void {
    this.fireState = null;
    this.fireIntensity = 0;
    this.fireOuterMesh.visible = false;
    this.fireCoreMesh.visible = false;
    this.fireEmberMesh.visible = false;
    for (const pl of this.fireLights) pl.intensity = 0;
    if (this.fireGlowDecal) {
      this.scene.remove(this.fireGlowDecal);
      (this.fireGlowDecal.material as THREE.Material).dispose();
      this.fireGlowDecal = null;
    }
    this.fireEmitters = [];
    this.fireEmbers = [];
  }

  public startMolotovFire(fire: CourtroomFireState, playBurst = true, serverTime?: number): void {
    if (typeof serverTime === 'number') {
      this.fireServerOffsetMs = serverTime - Date.now();
    }
    if (
      this.fireState &&
      this.fireState.startedAt === fire.startedAt &&
      this.fireState.originX === fire.originX &&
      this.fireState.originZ === fire.originZ
    ) {
      return;
    }

    this.clearFire();
    this.fireState = { ...fire };

    const ox = fire.originX;
    const oy = Math.max(0.05, fire.originY);
    const oz = fire.originZ;

    // Build emitter layout spanning the entire courtroom floor, furniture, and base of walls
    const emitters: FireEmitter[] = [];
    const pushEmitter = (x: number, y: number, z: number, baseScale: number, heightScale: number) => {
      if (emitters.length >= MAX_FIRE_FLAMES) return;
      emitters.push({
        x,
        y,
        z,
        baseScale,
        heightScale,
        phase: Math.random() * Math.PI * 2,
        distNorm: 0,
      });
    };

    // Always place a tight fiery cluster right at the shatter origin
    pushEmitter(ox, Math.max(0.02, oy - 0.15), oz, 1.35, 1.25);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      pushEmitter(
        THREE.MathUtils.clamp(ox + Math.cos(a) * 0.72, COURTROOM_BOUNDS.minX + 0.35, COURTROOM_BOUNDS.maxX - 0.35),
        0.02,
        THREE.MathUtils.clamp(oz + Math.sin(a) * 0.72, COURTROOM_BOUNDS.minZ + 0.35, COURTROOM_BOUNDS.maxZ - 0.35),
        0.95 + Math.random() * 0.35,
        0.95 + Math.random() * 0.35
      );
    }

    // Main jittered courtroom grid (covers every corner from judge bench to back wall)
    const cols = 10;
    const rows = 12;
    const minX = COURTROOM_BOUNDS.minX + 0.55;
    const maxX = COURTROOM_BOUNDS.maxX - 0.55;
    const minZ = COURTROOM_BOUNDS.minZ + 0.55;
    const maxZ = COURTROOM_BOUNDS.maxZ - 0.55;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const fx = minX + ((c + 0.18 + Math.random() * 0.64) / cols) * (maxX - minX);
        const fz = minZ + ((r + 0.18 + Math.random() * 0.64) / rows) * (maxZ - minZ);
        let fy = 0.02;
        if (Math.abs(fx) < 2.6 && fz < -6.3) fy = 0.48; // Judge dais riser
        else if (fx < -2.4 && fx > -4.6 && fz < -5.2 && fz > -7.2) fy = 0.35; // Witness stand
        pushEmitter(fx, fy, fz, 0.85 + Math.random() * 0.55, 0.75 + Math.random() * 0.68);
      }
    }

    // Elevated flames licking across the Judge's bench, counsel tables, and wall baseboards
    const accentSpots: Array<[number, number, number]> = [
      [-1.3, 1.32, -6.5],
      [0, 1.35, -6.45],
      [1.3, 1.32, -6.5],
      [-3.1, 0.82, -2.5],
      [-2.2, 0.82, -2.5],
      [2.2, 0.82, -2.5],
      [3.1, 0.82, -2.5],
      [-3.5, 1.0, -5.8],
      [-3.2, 0.82, 2.8],
      [0, 0.82, 2.8],
      [3.2, 0.82, 2.8],
      [-3.2, 0.82, 5.8],
      [0, 0.82, 5.8],
      [3.2, 0.82, 5.8],
      [-7.7, 0.4, -5.0],
      [-7.7, 0.4, 0],
      [-7.7, 0.4, 5.0],
      [7.7, 0.4, -5.0],
      [7.7, 0.4, 0],
      [7.7, 0.4, 5.0],
      [-3.5, 0.4, -9.4],
      [3.5, 0.4, -9.4],
      [-3.5, 0.4, 9.6],
      [3.5, 0.4, 9.6],
    ];
    for (const [ax, ay, az] of accentSpots) {
      pushEmitter(ax, ay, az, 0.85 + Math.random() * 0.38, 0.9 + Math.random() * 0.52);
    }

    // Normalize distance so fire reaches the very farthest corner right as spreadProgress hits 1.0 (~60s)
    let maxDist = 1;
    for (const e of emitters) {
      const d = Math.hypot(e.x - ox, e.z - oz);
      if (d > maxDist) maxDist = d;
    }
    for (const e of emitters) {
      e.distNorm = Math.hypot(e.x - ox, e.z - oz) / maxDist;
    }
    this.fireEmitters = emitters;

    // Rising glowing embers recycled across lit zones
    this.fireEmbers = [];
    for (let i = 0; i < MAX_FIRE_EMBERS; i++) {
      const emIdx = Math.floor(Math.random() * emitters.length);
      const em = emitters[emIdx];
      this.fireEmbers.push({
        x: em.x,
        y: em.y + Math.random() * 4.0,
        z: em.z,
        vy: 1.4 + Math.random() * 2.2,
        driftPhase: Math.random() * Math.PI * 2,
        emitterIdx: emIdx,
        age: Math.random() * 3.0,
        life: 1.8 + Math.random() * 2.4,
      });
    }

    // Expanding fiery floor glow pool
    const tex = this.textures.splatterTextures[0];
    const glowMat = new THREE.MeshBasicMaterial({
      map: tex,
      color: 0xff5a14,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const glow = new THREE.Mesh(this.decalGeo, glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(ox, 0.036, oz);
    glow.scale.set(2.2, 2.2, 1);
    this.scene.add(glow);
    this.fireGlowDecal = glow;

    this.fireLights[0].position.set(ox, Math.max(1.8, oy + 1.4), oz);
    this.fireOuterMesh.visible = true;
    this.fireCoreMesh.visible = true;
    this.fireEmberMesh.visible = true;

    // Shatter splash: green glass shards + roaring ignition fireball puffs
    if (playBurst) {
      this.shakeAmount = Math.max(this.shakeAmount, 0.55);
      for (let i = 0; i < 42; i++) {
        const isGlass = i < 14;
        const isCore = i >= 14 && i < 24;
        const mat = new THREE.MeshStandardMaterial({
          color: isGlass ? 0x3ba84b : isCore ? 0xffe47a : 0xff6200,
          emissive: isGlass ? 0x0b3312 : isCore ? 0xffae00 : 0xff2a00,
          emissiveIntensity: isGlass ? 0.4 : isCore ? 3.2 : 2.3,
          roughness: isGlass ? 0.14 : 0.3,
          transparent: true,
          opacity: isGlass ? 0.85 : 0.94,
        });
        const mesh = new THREE.Mesh(this.puffGeo, mat);
        mesh.position.set(ox, oy + 0.15, oz);
        const a = Math.random() * Math.PI * 2;
        const spd = isGlass ? 3.2 + Math.random() * 5.2 : 1.0 + Math.random() * 3.8;
        mesh.scale.setScalar(isGlass ? 0.22 + Math.random() * 0.22 : 0.85 + Math.random() * 0.95);
        this.scene.add(mesh);
        this.puffs.push({
          mesh,
          vx: Math.cos(a) * spd,
          vy: isGlass ? 2.4 + Math.random() * 3.8 : 2.0 + Math.random() * 4.2,
          vz: Math.sin(a) * spd,
          grow: isGlass ? -0.05 : 2.4,
          age: 0,
          life: isGlass ? 0.8 + Math.random() * 0.45 : 0.55 + Math.random() * 0.45,
          gravity: isGlass ? 16.0 : -2.6,
        });
      }
    }
  }

  public spawnConfettiBlast(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirY: number,
    dirZ: number
  ): void {
    this.shakeAmount = Math.max(this.shakeAmount, 0.16);
    const len = Math.hypot(dirX, dirY, dirZ) || 1;
    const fx = dirX / len;
    const fy = dirY / len;
    const fz = dirZ / len;

    // Brief white pressurized smoke puff at cannon muzzle
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xf7f2ea,
        roughness: 0.9,
        transparent: true,
        opacity: 0.72,
      });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      mesh.position.set(x + fx * 0.2, y + fy * 0.2, z + fz * 0.2);
      mesh.scale.setScalar(0.35 + Math.random() * 0.35);
      this.scene.add(mesh);
      this.puffs.push({
        mesh,
        vx: fx * (2.5 + Math.random() * 2.5) + (Math.random() - 0.5) * 1.4,
        vy: fy * (2.5 + Math.random() * 2.0) + 0.5 + (Math.random() - 0.5) * 1.0,
        vz: fz * (2.5 + Math.random() * 2.5) + (Math.random() - 0.5) * 1.4,
        grow: 1.5,
        age: 0,
        life: 0.45 + Math.random() * 0.25,
        gravity: -0.6,
      });
    }

    // 135 colorful confetti ribbons blasted forward, falling slowly & dramatically!
    for (let i = 0; i < 135; i++) {
      const mat = this.confettiMats[i % this.confettiMats.length];
      const mesh = new THREE.Mesh(this.confettiGeo, mat);
      mesh.scale.setScalar(0.75 + Math.random() * 0.75);
      mesh.position.set(
        x + fx * 0.25 + (Math.random() - 0.5) * 0.16,
        y + fy * 0.25 + (Math.random() - 0.5) * 0.16,
        z + fz * 0.25 + (Math.random() - 0.5) * 0.16
      );
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.scene.add(mesh);

      const spreadX = (Math.random() - 0.5) * 0.72;
      const spreadY = (Math.random() - 0.25) * 0.56 + 0.22;
      const spreadZ = (Math.random() - 0.5) * 0.72;
      const speed = 4.2 + Math.random() * 7.8;

      this.papers.push({
        mesh,
        vx: (fx + spreadX) * speed,
        vy: (fy + spreadY) * speed + 1.4,
        vz: (fz + spreadZ) * speed,
        rotSpeedX: (Math.random() - 0.5) * 11,
        rotSpeedY: (Math.random() - 0.5) * 11,
        age: 0,
        life: 8.5 + Math.random() * 4.5,
        wobblePhase: Math.random() * Math.PI * 2,
        gravity: 1.15,
        maxFallSpeed: 0.45,
        drag: 0.935,
        swayAmp: 0.85,
      });
    }

    while (this.papers.length > 260) {
      const old = this.papers.shift()!;
      this.scene.remove(old.mesh);
    }
  }

  public spawnPaperBurst(x: number, y: number, z: number, count = 18): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.paperGeo, this.paperMat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.scene.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 3.8;
      this.papers.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: 2.2 + Math.random() * 3.6,
        vz: Math.sin(a) * spd,
        rotSpeedX: (Math.random() - 0.5) * 6,
        rotSpeedY: (Math.random() - 0.5) * 5,
        age: 0,
        life: 6 + Math.random() * 3,
        wobblePhase: Math.random() * Math.PI * 2,
        gravity: 3.2,
        maxFallSpeed: 0.85,
        drag: 0.96,
        swayAmp: 0.55,
      });
    }
    while (this.papers.length > 260) {
      const old = this.papers.shift()!;
      this.scene.remove(old.mesh);
    }
  }

  public spawnNotGuiltyConfetti(x: number, y: number, z: number): void {
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(this.paperGeo, this.goldMat);
      mesh.scale.setScalar(0.38);
      mesh.position.set(x + (Math.random() - 0.5) * 0.8, y + 1.2, z + (Math.random() - 0.5) * 0.8);
      this.scene.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const spd = 1.0 + Math.random() * 3.0;
      this.papers.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: 2.6 + Math.random() * 3.2,
        vz: Math.sin(a) * spd,
        rotSpeedX: (Math.random() - 0.5) * 9,
        rotSpeedY: (Math.random() - 0.5) * 9,
        age: 0,
        life: 5 + Math.random() * 2,
        wobblePhase: Math.random() * Math.PI * 2,
        gravity: 2.4,
        maxFallSpeed: 0.65,
        drag: 0.955,
        swayAmp: 0.65,
      });
    }
  }

  public clearBlood(): void {
    for (const d of this.decals) {
      this.scene.remove(d.mesh);
      (d.mesh.material as THREE.Material).dispose();
    }
    this.decals = [];
    for (let i = 0; i < this.drops.length; i++) {
      this.drops[i].active = false;
      _mat4.makeScale(0, 0, 0);
      this.dropMesh.setMatrixAt(i, _mat4);
    }
    this.dropMesh.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number, elapsed: number): void {
    // Decay screen shake smoothly
    this.shakeAmount = THREE.MathUtils.damp(this.shakeAmount, 0, 7.5, dt);

    // Update instanced blood droplets
    let dirtyDrops = false;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      if (!d.active) continue;
      dirtyDrops = true;
      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        _mat4.makeScale(0, 0, 0);
        this.dropMesh.setMatrixAt(i, _mat4);
        continue;
      }
      d.vy -= 17.5 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y < 0.04) {
        d.y = 0.04;
        if (Math.abs(d.vy) > 1.5 && Math.random() < 0.2 && this.decals.length < MAX_DECALS) {
          this.spawnSplatterDecal(d.x, 0.029, d.z, -Math.PI / 2, 0, 0.42 + Math.random() * 0.55);
        }
        d.vy = Math.abs(d.vy) * 0.24;
        d.vx *= 0.65;
        d.vz *= 0.65;
      }
      const fade = 1 - Math.max(0, (d.age - d.life * 0.65) / (d.life * 0.35));
      _pos.set(d.x, d.y, d.z);
      _scale.setScalar(d.scale * fade);
      _mat4.compose(_pos, _quat, _scale);
      this.dropMesh.setMatrixAt(i, _mat4);
    }
    if (dirtyDrops) {
      this.dropMesh.instanceMatrix.needsUpdate = true;
    }

    // Update flying papers & confetti
    for (let i = this.papers.length - 1; i >= 0; i--) {
      const p = this.papers[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.scene.remove(p.mesh);
        this.papers.splice(i, 1);
        continue;
      }
      if (p.mesh.position.y > 0.03) {
        p.vy -= p.gravity * dt;
        p.vy = Math.max(p.vy, -p.maxFallSpeed); // Aerodynamic dramatic slow float!
        const frameDrag = Math.pow(p.drag, dt * 60);
        p.vx *= frameDrag;
        p.vz *= frameDrag;
        p.mesh.position.x += (p.vx + Math.sin(elapsed * 3.8 + p.wobblePhase) * p.swayAmp) * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += (p.vz + Math.cos(elapsed * 3.3 + p.wobblePhase) * p.swayAmp) * dt;
        p.mesh.rotation.x += p.rotSpeedX * dt;
        p.mesh.rotation.y += p.rotSpeedY * dt;
      } else {
        p.mesh.position.y = 0.03;
        p.mesh.rotation.x = THREE.MathUtils.damp(p.mesh.rotation.x, -Math.PI / 2, 6, dt);
      }
    }

    // Smoothly fade & auto-remove temporary decals
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const dec = this.decals[i];
      dec.age += dt;
      if (dec.age >= dec.maxLife) {
        this.scene.remove(dec.mesh);
        (dec.mesh.material as THREE.Material).dispose();
        this.decals.splice(i, 1);
      } else if (dec.age > dec.maxLife - 5) {
        const mat = dec.mesh.material as THREE.MeshStandardMaterial;
        mat.opacity = dec.baseOpacity * ((dec.maxLife - dec.age) / 5);
      }
    }

    // Update explosion flash light
    if (this.flashLight && this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      this.flashLight.intensity = 135 * Math.pow(this.flashTimer / 0.55, 2.2);
    }

    // Update shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      if (r.age >= r.life) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const p = r.age / r.life;
      r.mesh.scale.setScalar(1 + p * r.maxScale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.72 * (1 - p);
    }

    // Update puffs, fireballs, sparks, and tomato pulp
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const pf = this.puffs[i];
      pf.age += dt;
      if (pf.age >= pf.life) {
        this.scene.remove(pf.mesh);
        (pf.mesh.material as THREE.Material).dispose();
        this.puffs.splice(i, 1);
        continue;
      }
      pf.vy -= pf.gravity * dt;
      pf.mesh.position.x += pf.vx * dt;
      pf.mesh.position.y += pf.vy * dt;
      pf.mesh.position.z += pf.vz * dt;
      if (pf.mesh.position.y < 0.05) {
        pf.mesh.position.y = 0.05;
        pf.vy = Math.abs(pf.vy) * 0.2;
        pf.vx *= 0.65;
        pf.vz *= 0.65;
      }
      pf.vx *= 0.96;
      pf.vz *= 0.96;
      const nextScale = Math.max(0.05, pf.mesh.scale.x + pf.grow * dt);
      pf.mesh.scale.setScalar(nextScale);
      const t = pf.age / pf.life;
      (pf.mesh.material as THREE.MeshStandardMaterial).opacity = Math.max(0, 1 - t * t);
    }

    // Update spreading courtroom Molotov fire
    if (this.fireState) {
      const f = this.fireState;
      const nowServer = Date.now() + this.fireServerOffsetMs;
      const elapsedMs = Math.max(0, nowServer - f.startedAt);
      const spreadEnd = f.spreadDurationMs;
      const holdEnd = spreadEnd + f.holdDurationMs;
      const totalEnd = holdEnd + f.fadeDurationMs;

      if (elapsedMs >= totalEnd) {
        this.clearFire();
      } else {
        // 0..1 spread across the entire courtroom over ~1 minute
        const spreadProgress = Math.min(1, elapsedMs / Math.max(1, spreadEnd));
        // Slowly lowers and fades away after the entire courtroom is engulfed
        const fadeMultiplier =
          elapsedMs <= holdEnd
            ? 1
            : Math.max(0, 1 - (elapsedMs - holdEnd) / Math.max(1, f.fadeDurationMs));
        const smoothFade = fadeMultiplier * fadeMultiplier * (3 - 2 * fadeMultiplier);

        let litCount = 0;
        for (let i = 0; i < this.fireEmitters.length; i++) {
          const em = this.fireEmitters[i];
          const igniteAt = em.distNorm * 0.90;
          if (spreadProgress < igniteAt) {
            _mat4.makeScale(0, 0, 0);
            this.fireOuterMesh.setMatrixAt(i, _mat4);
            this.fireCoreMesh.setMatrixAt(i, _mat4);
            continue;
          }
          litCount++;
          const localRamp = Math.min(1, (spreadProgress - igniteAt) / 0.085);
          const lifeScale = localRamp * smoothFade;
          const flick1 = 0.84 + Math.sin(elapsed * 9.5 + em.phase) * 0.14 + Math.sin(elapsed * 16.3 + em.phase * 1.7) * 0.08;
          const flick2 = 0.82 + Math.cos(elapsed * 11.2 + em.phase * 2.1) * 0.16;
          const swayX = Math.sin(elapsed * 4.2 + em.phase) * 0.09;
          const swayZ = Math.cos(elapsed * 3.8 + em.phase * 1.3) * 0.09;

          const w = em.baseScale * (0.45 + 0.55 * lifeScale);
          const h = em.heightScale * lifeScale * flick1 * (0.85 + spreadProgress * 0.55);

          _pos.set(em.x, em.y, em.z);
          _euler.set(swayZ, em.phase + Math.sin(elapsed * 2.1 + em.phase) * 0.3, swayX);
          _quat.setFromEuler(_euler);
          _scale.set(w, Math.max(0.001, h), w);
          _mat4.compose(_pos, _quat, _scale);
          this.fireOuterMesh.setMatrixAt(i, _mat4);

          _scale.set(w * 0.86, Math.max(0.001, h * flick2 * 0.94), w * 0.86);
          _mat4.compose(_pos, _quat, _scale);
          this.fireCoreMesh.setMatrixAt(i, _mat4);
        }
        this.fireOuterMesh.instanceMatrix.needsUpdate = true;
        this.fireCoreMesh.instanceMatrix.needsUpdate = true;

        this.fireOuterMat.opacity = 0.78 * Math.min(1, smoothFade * 1.15);
        this.fireCoreMat.opacity = 0.85 * Math.min(1, smoothFade * 1.15);
        this.fireEmberMat.opacity = 0.92 * smoothFade;

        const litFraction = this.fireEmitters.length > 0 ? litCount / this.fireEmitters.length : 0;
        this.fireIntensity = Math.max(0, Math.min(1, litFraction * smoothFade));

        // Update drifting embers rising from lit emitters
        for (let i = 0; i < this.fireEmbers.length; i++) {
          const eb = this.fireEmbers[i];
          eb.age += dt;
          const em = this.fireEmitters[eb.emitterIdx];
          const emLit = em && spreadProgress >= em.distNorm * 0.90;
          if (!emLit || eb.age >= eb.life) {
            if (em && litCount > 0) {
              // Pick a lit emitter to respawn from
              let pick = Math.floor(Math.random() * this.fireEmitters.length);
              for (let tries = 0; tries < 6; tries++) {
                if (spreadProgress >= this.fireEmitters[pick].distNorm * 0.90) break;
                pick = Math.floor(Math.random() * this.fireEmitters.length);
              }
              eb.emitterIdx = pick;
              const src = this.fireEmitters[pick];
              eb.x = src.x + (Math.random() - 0.5) * 0.9;
              eb.y = src.y + 0.35;
              eb.z = src.z + (Math.random() - 0.5) * 0.9;
              eb.age = 0;
              eb.life = 1.6 + Math.random() * 2.2;
            }
            _mat4.makeScale(0, 0, 0);
            this.fireEmberMesh.setMatrixAt(i, _mat4);
            continue;
          }
          eb.y += eb.vy * dt;
          eb.x += Math.sin(elapsed * 3.1 + eb.driftPhase) * 0.55 * dt;
          eb.z += Math.cos(elapsed * 2.7 + eb.driftPhase) * 0.55 * dt;
          const eFade = (1 - eb.age / eb.life) * smoothFade;
          _pos.set(eb.x, eb.y, eb.z);
          _quat.identity();
          _scale.setScalar(Math.max(0.001, (0.65 + 0.65 * eFade) * smoothFade));
          _mat4.compose(_pos, _quat, _scale);
          this.fireEmberMesh.setMatrixAt(i, _mat4);
        }
        this.fireEmberMesh.instanceMatrix.needsUpdate = true;

        // Flickering warm courtroom firelights scaling with engulf progress
        const lightFlick = 0.85 + Math.sin(elapsed * 14.3) * 0.1 + Math.cos(elapsed * 23.7) * 0.06;
        this.fireLights[0].intensity = (24 + litFraction * 44) * smoothFade * lightFlick;
        this.fireLights[1].intensity = litFraction * 36 * smoothFade * (0.9 + Math.sin(elapsed * 12.1 + 1.4) * 0.12);
        this.fireLights[2].intensity = litFraction * 36 * smoothFade * (0.9 + Math.cos(elapsed * 10.8 + 2.3) * 0.12);

        if (this.fireGlowDecal) {
          const glowRadius = 2.6 + spreadProgress * 22.0;
          this.fireGlowDecal.scale.set(glowRadius, glowRadius, 1);
          (this.fireGlowDecal.material as THREE.MeshBasicMaterial).opacity = 0.36 * smoothFade;
        }
      }
    }
  }

  public dispose(): void {
    this.clearBlood();
    this.clearFire();
    this.scene.remove(this.fireOuterMesh);
    this.fireOuterMesh.geometry.dispose();
    this.fireOuterMat.dispose();
    this.scene.remove(this.fireCoreMesh);
    this.fireCoreMesh.geometry.dispose();
    this.fireCoreMat.dispose();
    this.scene.remove(this.fireEmberMesh);
    this.fireEmberMesh.geometry.dispose();
    this.fireEmberMat.dispose();
    for (const pl of this.fireLights) this.scene.remove(pl);
    this.fireLights = [];
    for (const p of this.papers) this.scene.remove(p.mesh);
    this.papers = [];
    for (const pf of this.puffs) {
      this.scene.remove(pf.mesh);
      (pf.mesh.material as THREE.Material).dispose();
    }
    this.puffs = [];
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mesh.geometry.dispose();
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rings = [];
    if (this.flashLight) {
      this.scene.remove(this.flashLight);
      this.flashLight = null;
    }
    this.scene.remove(this.dropMesh);
    this.dropMesh.geometry.dispose();
    this.dropMat.dispose();
    this.paperGeo.dispose();
    this.confettiGeo.dispose();
    this.paperMat.dispose();
    this.goldMat.dispose();
    this.confettiMats.forEach((m) => m.dispose());
    this.decalGeo.dispose();
    this.puffGeo.dispose();
  }
}
