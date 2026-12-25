import * as THREE from 'three';
import type { CourtroomTextureSet } from './proceduralTextures';
import { COURTROOM_BOUNDS } from './types';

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

const MAX_DROPS = 260;
const MAX_DECALS = 38;
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();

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
  private paperMat: THREE.MeshStandardMaterial;
  private goldMat: THREE.MeshStandardMaterial;
  private decalGeo: THREE.PlaneGeometry;
  private puffGeo: THREE.SphereGeometry;
  private bloodEnabled = true;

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
    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    this.puffGeo = new THREE.SphereGeometry(0.18, 8, 8);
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

  public spawnDynamiteExplosion(x: number, y: number, z: number): void {
    this.shakeAmount = 0.82;

    // Intense brief warm blast flash light
    if (!this.flashLight) {
      this.flashLight = new THREE.PointLight(0xffaa44, 0, 22, 1.4);
      this.scene.add(this.flashLight);
    }
    this.flashLight.position.set(x, Math.max(0.6, y + 0.5), z);
    this.flashLight.intensity = 65;
    this.flashTimer = 0.35;

    // Expanding dust shockwave ring on the floor
    const ringGeo = new THREE.RingGeometry(0.25, 0.52, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe6d2b3,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, Math.max(0.06, y + 0.08), z);
    this.scene.add(ring);
    this.rings.push({ mesh: ring, age: 0, life: 0.55, maxScale: 10.5 });

    // Realistic fiery core + rising dark charcoal smoke plumes (non-graphic!)
    for (let i = 0; i < 34; i++) {
      const isFire = i < 12;
      const isSpark = i >= 12 && i < 22;
      const mat = new THREE.MeshStandardMaterial({
        color: isFire ? 0xff9b2f : isSpark ? 0xffdd73 : 0x2f2a27,
        emissive: isFire ? 0xff4c00 : isSpark ? 0xffa600 : 0x000000,
        emissiveIntensity: isFire ? 1.8 : isSpark ? 2.4 : 0,
        roughness: isFire || isSpark ? 0.35 : 0.96,
        transparent: true,
        opacity: isFire ? 0.92 : isSpark ? 1.0 : 0.82,
      });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      mesh.position.set(
        x + (Math.random() - 0.5) * 0.55,
        Math.max(0.18, y + (Math.random() - 0.5) * 0.4),
        z + (Math.random() - 0.5) * 0.55
      );
      const a = Math.random() * Math.PI * 2;
      if (isSpark) {
        mesh.scale.setScalar(0.18 + Math.random() * 0.14);
        const spd = 4.5 + Math.random() * 8.5;
        this.puffs.push({
          mesh,
          vx: Math.cos(a) * spd,
          vy: 3.5 + Math.random() * 7.5,
          vz: Math.sin(a) * spd,
          grow: -0.1,
          age: 0,
          life: 0.7 + Math.random() * 0.5,
          gravity: 14,
        });
      } else if (isFire) {
        mesh.scale.setScalar(0.9 + Math.random() * 1.1);
        const spd = 1.2 + Math.random() * 3.8;
        this.puffs.push({
          mesh,
          vx: Math.cos(a) * spd,
          vy: 2.2 + Math.random() * 4.5,
          vz: Math.sin(a) * spd,
          grow: 2.6,
          age: 0,
          life: 0.45 + Math.random() * 0.3,
          gravity: -2.0,
        });
      } else {
        mesh.scale.setScalar(1.1 + Math.random() * 1.3);
        const spd = 0.8 + Math.random() * 3.4;
        this.puffs.push({
          mesh,
          vx: Math.cos(a) * spd,
          vy: 1.8 + Math.random() * 3.2,
          vz: Math.sin(a) * spd,
          grow: 2.2,
          age: 0,
          life: 2.2 + Math.random() * 1.6,
          gravity: -0.9,
        });
      }
      this.scene.add(mesh);
    }

    // Scorch mark decal on the floor
    while (this.decals.length >= MAX_DECALS) {
      const oldest = this.decals.shift()!;
      this.scene.remove(oldest.mesh);
      (oldest.mesh.material as THREE.Material).dispose();
    }
    const tex = this.textures.splatterTextures[Math.floor(Math.random() * this.textures.splatterTextures.length)];
    const sMat = new THREE.MeshStandardMaterial({
      map: tex,
      color: 0x1a1512,
      transparent: true,
      opacity: 0.85,
      roughness: 0.96,
      metalness: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const scorch = new THREE.Mesh(this.decalGeo, sMat);
    scorch.position.set(x, 0.032, z);
    scorch.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
    scorch.scale.set(2.9, 2.9, 1);
    this.scene.add(scorch);
    this.decals.push({ mesh: scorch, age: 0, maxLife: 28, baseOpacity: 0.85 });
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
      });
    }
    while (this.papers.length > 90) {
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
        p.vy -= 3.2 * dt;
        p.vy = Math.max(p.vy, -0.85); // Aerodynamic float!
        p.vx *= 0.96;
        p.vz *= 0.96;
        p.mesh.position.x += (p.vx + Math.sin(elapsed * 4 + p.wobblePhase) * 0.6) * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += (p.vz + Math.cos(elapsed * 3.5 + p.wobblePhase) * 0.5) * dt;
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
      this.flashLight.intensity = 65 * Math.pow(this.flashTimer / 0.35, 2.2);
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
  }

  public dispose(): void {
    this.clearBlood();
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
    this.paperMat.dispose();
    this.goldMat.dispose();
    this.decalGeo.dispose();
    this.puffGeo.dispose();
  }
}
