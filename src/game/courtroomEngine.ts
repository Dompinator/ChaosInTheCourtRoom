import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CourtroomAudio } from './audioEngine';
import { animateCharacterRig, createCharacterRig, syncCharacterAppearance, type CharacterRig } from './characterFactory';
import { buildCourtroom, type CourtroomBuildResult } from './courtroomBuilder';
import { buildConcertArena, type ConcertArenaBuildResult } from './concertArenaBuilder';
import { CourtroomEffects } from './effectsManager';
import { createCourtroomTextures, type CourtroomTextureSet } from './proceduralTextures';
import { createLieDetectorVisual, type LieDetectorVisual } from './lieDetectorVisual';
import { PaparazziEventController } from './paparazziEvent';
import { SmokeBombEventController } from './smokeBombEvent';
import { buildPropMesh } from './propFactory';
import type {
  BoomboxState,
  ClientMessage,
  ConcertArenaState,
  EmoteKind,
  LieDetectorState,
  PaparazziEventState,
  PhysicsPropState,
  PlayerState,
  RoomSnapshot,
  CourtroomFireState,
  SmokeBombEventState,
} from './types';
import { COURTROOM_BOUNDS } from './types';
import { CONCERT_ARENA_BOUNDS, getConcertArenaFloorY } from './concertArenaLayout';
import type { VoiceChatManager } from './voiceChat';
import { getBundledWallPictures, pickRandomWallPictures, resolveWallPictureUrl } from './wallPictures';

const FeverTripShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    intensity: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float intensity;
    varying vec2 vUv;

    vec3 hueRotate(vec3 col, float angle) {
      vec3 k = vec3(0.57735026919);
      float cosA = cos(angle);
      return col * cosA + cross(k, col) * sin(angle) + k * dot(k, col) * (1.0 - cosA);
    }

    void main() {
      if (intensity <= 0.001) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      vec2 centered = vUv - 0.5;
      float r = length(centered);

      // Goofy rubbery barrel/pincushion breathing + liquid sine ripple
      float fish = 1.0 + sin(time * 2.2) * 0.22 * intensity * (r * r);
      vec2 waveUv = centered * fish + 0.5;
      waveUv.x += sin(waveUv.y * 11.0 + time * 3.8) * 0.022 * intensity;
      waveUv.y += cos(waveUv.x * 9.0 - time * 3.2) * 0.020 * intensity;
      waveUv = clamp(waveUv, vec2(0.002), vec2(0.998));

      // Chromatic aberration RGB split
      vec2 chromaShift = normalize(centered + vec2(0.0001)) * (0.011 * intensity * (0.35 + r));
      float red = texture2D(tDiffuse, clamp(waveUv + chromaShift, vec2(0.002), vec2(0.998))).r;
      float green = texture2D(tDiffuse, waveUv).g;
      float blue = texture2D(tDiffuse, clamp(waveUv - chromaShift, vec2(0.002), vec2(0.998))).b;
      vec3 col = vec3(red, green, blue);

      // Wrong colors: wild rotating hue shift + acid saturation & channel swap accents
      float hueAngle = time * 1.65 + sin(r * 7.0 - time * 2.4) * 1.4;
      vec3 shifted = hueRotate(col, hueAngle);
      vec3 swapped = vec3(shifted.b * 0.9 + col.g * 0.1, shifted.r, shifted.g * 0.85 + col.b * 0.15);
      vec3 finalCol = mix(col, mix(shifted, swapped, 0.35 + 0.25 * sin(time * 1.4)), intensity);

      // Punchy saturation boost while keeping courtroom faces readable
      float luma = dot(finalCol, vec3(0.299, 0.587, 0.114));
      finalCol = mix(vec3(luma), finalCol, 1.0 + 0.55 * intensity);

      gl_FragColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
    }
  `,
};

export interface EngineCallbacks {
  send: (msg: ClientMessage) => void;
  onPromptChange: (prompt: string | null) => void;
  onTargetPropChange?: (label: string | null) => void;
  onScreenFlashChange?: (alpha: number) => void;
  onRedButtonClick: () => void;
  onGavelClick: () => void;
  onBlueButtonClick?: () => void;
  onPlayerClick?: (playerId: string) => void;
  onToggleJudgeActions?: () => void;
  onToggleDrawer: () => void;
  onToggleEmoteWheel?: () => void;
  onToggleSkinMenu?: () => void;
  onUnlockFurry?: () => void;
  onAddLocalPlayer?: () => void;
  onSwitchLocalPlayer?: (dir: -1 | 1) => void;
  onPointerLockChange?: (locked: boolean) => void;
  onContextLost?: () => void;
}

interface PropVisual {
  group: THREE.Group;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetQuat: THREE.Quaternion;
  state: PhysicsPropState;
  dispose: () => void;
}

// Reusable math objects (zero GC in render loop)
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _targetPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _quatTmp = new THREE.Quaternion();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class CourtroomEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  public audio: CourtroomAudio;
  private voiceChat: VoiceChatManager | null = null;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: CourtroomTextureSet;
  private courtroom: CourtroomBuildResult;
  private effects: CourtroomEffects;

  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private elapsed = 0;

  private inRoom = false;
  private localPlayerId: string | null = null;
  private players = new Map<string, PlayerState>();
  private rigs = new Map<string, CharacterRig>();
  private props = new Map<string, PropVisual>();
  private activeCalledWitnessId: string | null = null;
  private lieDetectorState: LieDetectorState | null = null;
  private lieDetectorVisual: LieDetectorVisual;
  private paparazzi: PaparazziEventController;
  private smokeBomb: SmokeBombEventController;
  private composer: EffectComposer | null = null;
  private feverTripPass: ShaderPass | null = null;
  private wasTripActive = false;
  private wasBaseFovModified = false;
  private boomboxState: BoomboxState | null = null;
  private boomboxEqLevels: number[] = [0, 0, 0, 0, 0, 0, 0];
  private boomboxDiscoColor = new THREE.Color();
  private courtroomLights: THREE.Light[] = [];
  private concertArenaVisual: ConcertArenaBuildResult;
  private concertArenaState: ConcertArenaState | null = null;
  private concertEqLevels: number[] = new Array(16).fill(0.16);
  private lastConcertSongKey: string | null = null;
  private lastScreenFlash = 0;

  // Local player physics / camera state (zoomed-in by default!)
  private camYaw = 0; // looking toward -Z (Judge)
  private camPitch = -0.14;
  private cameraMode: 'third' | 'first' = 'first';
  private mouseSensitivity = 0.0042;
  private isPointerLocked = false;
  private overlayOpen = false;
  private isDragging = false;
  private dragMoved = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private keys = new Set<string>();
  private moveSendTimer = 0;
  private gavelAnimTimer = 0;
  private gavelIntensity: 'normal' | 'heavy' = 'normal';
  private buttonPressTimer = 0;
  private hoveredInteractable: 'red_button' | 'gavel' | 'blue_button' | null = null;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private lastPrompt: string | null = null;
  private resizeObserver: ResizeObserver;

  private nearestProp: PropVisual | null = null;
  private targetedProp: PropVisual | null = null;
  private lastTargetPropLabel: string | null = null;
  private camInitialized = false;
  private lastConfettiFireAt = 0;
  private cannonRecoil = 0;
  private equipAnim = 0;
  private lastHeldId: string | null = null;

  // 3rd-person Orbiting Camera (toggled with X, starts in front of player and lets player rotate around)
  private orbitCamActive = false;
  private orbitCamYaw = 0;
  private orbitCamPitch = -0.14;
  private textureLoader = new THREE.TextureLoader();
  private wallPictureLoadSeq = 0;

  constructor(container: HTMLElement, callbacks: EngineCallbacks, audio: CourtroomAudio) {
    this.container = container;
    this.callbacks = callbacks;
    this.audio = audio;

    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x211710);
    this.scene.fog = new THREE.FogExp2(0x211710, 0.017);

    this.camera = new THREE.PerspectiveCamera(50, w / h, 0.08, 180);
    this.camera.position.set(2.4, 2.55, 1.8);
    this.camera.lookAt(0, 1.45, -6.2);

    // Procedural studio environment map for crisp brass & leather PBR reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Warm golden-hour key light streaming through left arched windows + cool Hemisphere fill
    const hemi = new THREE.HemisphereLight(0xe6edf7, 0x573822, 0.88);
    this.scene.add(hemi);

    const sunKey = new THREE.DirectionalLight(0xffdfb0, 2.38);
    sunKey.position.set(-10.5, 8.2, 2.2);
    sunKey.castShadow = !this.isSoftwareGl;
    sunKey.shadow.mapSize.set(2048, 2048);
    sunKey.shadow.radius = 2.8;
    sunKey.shadow.camera.near = 1;
    sunKey.shadow.camera.far = 32;
    sunKey.shadow.camera.left = -12;
    sunKey.shadow.camera.right = 12;
    sunKey.shadow.camera.top = 12;
    sunKey.shadow.camera.bottom = -12;
    sunKey.shadow.bias = -0.0004;
    sunKey.shadow.normalBias = 0.018;
    this.scene.add(sunKey);

    const rimFill = new THREE.DirectionalLight(0x90aed8, 0.62);
    rimFill.position.set(8.5, 5.2, -7);
    this.scene.add(rimFill);
    this.courtroomLights = [hemi, sunKey, rimFill];

    this.textures = createCourtroomTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.courtroom = buildCourtroom(this.textures);
    this.scene.add(this.courtroom.group);
    this.concertArenaVisual = buildConcertArena();
    this.scene.add(this.concertArenaVisual.group);
    this.lieDetectorVisual = createLieDetectorVisual();
    this.scene.add(this.lieDetectorVisual.group);
    this.paparazzi = new PaparazziEventController(this.scene);
    this.paparazzi.onCameraShutter = () => this.audio.playCameraShutter();
    this.paparazzi.onBooChorus = () => this.audio.playCrowdBoo();
    this.smokeBomb = new SmokeBombEventController(this.scene);
    this.smokeBomb.onDetonate = (x, y, z) => {
      this.audio.playSmokeBombPop();
      this.effects.spawnSmokeBombCloud(x, y, z);
      this.effects.shakeAmount = Math.max(this.effects.shakeAmount, 1.35);
    };
    this.smokeBomb.onGremlinLaugh = () => {
      this.audio.playGremlinLaugh();
    };
    this.effects = new CourtroomEffects(this.scene, this.textures);
    // Show 3 random pictures from /pictures on the live main menu courtroom immediately
    this.syncWallPictures(pickRandomWallPictures(getBundledWallPictures(), 3));

    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.composer.setSize(w, h);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new OutputPass());
      this.feverTripPass = new ShaderPass(FeverTripShader);
      this.composer.addPass(this.feverTripPass);
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTime = performance.now();
    this.tick();
  }

  public setVoiceChat(vc: VoiceChatManager | null): void {
    this.voiceChat = vc;
  }

  public setCameraMode(mode: 'third' | 'first'): void {
    this.cameraMode = mode;
  }

  public setMouseSensitivity(s: number): void {
    this.mouseSensitivity = Math.max(0.001, Math.min(0.012, s));
  }

  public setBloodEnabled(enabled: boolean): void {
    this.effects.setBloodEnabled(enabled);
  }

  public setInRoom(inRoom: boolean, localPlayerId: string | null): void {
    this.inRoom = inRoom;
    this.localPlayerId = localPlayerId;
    if (!inRoom) {
      this.orbitCamActive = false;
      this.unlockPointer();
      this.clearEntities();
      this.setPrompt(null);
      this.camInitialized = false;
    }
  }

  public setActiveLocalPlayerId(playerId: string): void {
    if (!playerId || this.localPlayerId === playerId) return;
    this.localPlayerId = playerId;
    this.lastHeldId = null;
    const p = this.players.get(playerId);
    if (p) {
      this.camYaw = p.yaw + Math.PI;
      this.camPitch = p.seatedSeatId === 'judge_throne' ? -0.22 : -0.08;
      this.camInitialized = true;
      if (this.orbitCamActive) {
        this.orbitCamYaw = p.yaw;
      }
    }
  }

  public setOverlayOpen(open: boolean): void {
    this.overlayOpen = open;
    if (open) {
      this.isDragging = false;
      this.keys.clear();
      this.unlockPointer();
    }
  }

  public unlockPointer(): void {
    try {
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // Ignore environments where pointer lock is restricted
    }
  }

  public lockPointer(): void {
    if (!this.inRoom || this.overlayOpen) return;
    try {
      const el = this.renderer.domElement;
      if (document.pointerLockElement !== el && typeof el.requestPointerLock === 'function') {
        const maybePromise = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {});
        }
      }
    } catch {
      // Graceful fallback to drag-to-look
    }
  }

  public applySnapshot(snapshot: RoomSnapshot): void {
    this.activeCalledWitnessId = snapshot.activeLawsuit?.calledWitnessId ?? null;
    this.lieDetectorState = snapshot.lieDetector ?? null;
    if (snapshot.fire && snapshot.fire.active) {
      this.effects.startMolotovFire(snapshot.fire, false, snapshot.serverTime);
    } else {
      this.effects.clearFire();
    }
    if (snapshot.paparazzi && snapshot.paparazzi.active) {
      this.paparazzi.start(snapshot.paparazzi, snapshot.serverTime);
    } else {
      this.paparazzi.clear();
    }
    if (snapshot.smokeBomb && snapshot.smokeBomb.active) {
      this.smokeBomb.start(snapshot.smokeBomb, snapshot.serverTime);
    } else {
      this.smokeBomb.clear();
    }
    this.syncBoombox(snapshot.boombox ?? null);
    this.syncConcertArena(snapshot.concertArena ?? null);
    if (Array.isArray(snapshot.wallPictures)) {
      this.syncWallPictures(snapshot.wallPictures);
    }

    // Sync players
    const aliveIds = new Set<string>();
    for (const p of snapshot.players) {
      aliveIds.add(p.id);
      this.upsertPlayer(p);
    }
    for (const id of Array.from(this.players.keys())) {
      if (!aliveIds.has(id)) {
        this.removePlayer(id);
      }
    }

    // Sync props
    const propIds = new Set<string>();
    for (const prop of snapshot.props) {
      propIds.add(prop.id);
      this.upsertProp(prop);
    }
    for (const id of Array.from(this.props.keys())) {
      if (!propIds.has(id)) {
        this.removeProp(id);
      }
    }

    // Orient camera to match the player's seat facing when first entering the room
    const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
    if (local && !this.camInitialized) {
      this.camInitialized = true;
      this.camYaw = local.yaw + Math.PI;
      this.camPitch = local.seatedSeatId === 'judge_throne' ? -0.22 : -0.08;
    }
  }

  public upsertPlayer(player: PlayerState): void {
    const existing = this.players.get(player.id);
    if (!existing) {
      const rig = createCharacterRig(player, this.textures.contactShadow);
      rig.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.userData.playerId = player.id;
        }
      });
      this.scene.add(rig.root);
      this.rigs.set(player.id, rig);
      this.players.set(player.id, { ...player });
    } else {
      // For local player, server is authoritative for fixed seat/standing spot; preserve user's look yaw unless relocated
      if (player.id === this.localPlayerId) {
        const dist = Math.hypot(player.x - existing.x, player.z - existing.z);
        const canWalkChanged = player.canWalk !== existing.canWalk;
        const relocated =
          canWalkChanged ||
          player.seatedSeatId !== existing.seatedSeatId ||
          Math.abs(player.y - existing.y) > 0.1 ||
          player.eliminatedUntil !== existing.eliminatedUntil ||
          (!player.canWalk && dist > 0.25) ||
          (player.canWalk && dist > 1.8);
        if (relocated || !player.canWalk) {
          existing.x = player.x;
          existing.y = player.y;
          existing.z = player.z;
        }
        if (relocated && !player.canWalk) {
          existing.yaw = player.yaw;
          this.camYaw = player.yaw + Math.PI;
          if (player.seatedSeatId === 'judge_throne') {
            this.camPitch = -0.22;
          } else {
            this.camPitch = -0.08;
          }
        }
        existing.role = player.role;
        existing.witnessSide = player.witnessSide;
        existing.seatedSeatId = player.seatedSeatId;
        existing.canWalk = player.canWalk;
        existing.activeEmote = player.activeEmote;
        existing.emoteUntil = player.emoteUntil;
        existing.skin = player.skin;
        existing.megaphoneActive = player.megaphoneActive;
        existing.magnetSuspended = player.magnetSuspended;
        existing.heldPropId = player.heldPropId;
        existing.dynamiteCooldownUntil = player.dynamiteCooldownUntil;
        existing.molotovCooldownUntil = player.molotovCooldownUntil;
        existing.isRagdoll = player.isRagdoll;
        existing.ragdollUntil = player.ragdollUntil;
        existing.ragdollVx = 0;
        existing.ragdollVz = 0;
        existing.eliminatedUntil = player.eliminatedUntil;
        existing.mutedByJudge = player.mutedByJudge;
        existing.isSpeaking = player.isSpeaking;
        existing.speechLevel = player.speechLevel;
        existing.lastSpeechText = player.lastSpeechText;
        existing.lastSpeechUntil = player.lastSpeechUntil;
        existing.name = player.name;
      } else {
        Object.assign(existing, player);
      }
    }
  }

  private serverWalkUntil = 0;

  public updateRemotePlayerMove(
    id: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    vy: number,
    isMoving: boolean,
    isSprinting: boolean
  ): void {
    const p = this.players.get(id);
    if (!p) return;
    if (id === this.localPlayerId) {
      if (isMoving && !p.canWalk) {
        p.x = x;
        p.y = y;
        p.z = z;
        p.vy = vy;
        p.isMoving = true;
        p.isSprinting = false;
        this.serverWalkUntil = performance.now() + 260;
      }
      return;
    }
    p.x = x;
    p.y = y;
    p.z = z;
    p.yaw = yaw;
    p.vy = vy;
    p.isMoving = isMoving;
    p.isSprinting = isSprinting;
  }

  public triggerRagdoll(id: string, _vx: number, _vz: number, until: number): void {
    const p = this.players.get(id);
    if (!p) return;
    p.isRagdoll = true;
    p.ragdollVx = 0;
    p.ragdollVz = 0;
    p.ragdollUntil = until;
    this.audio.playWoodClatter(0.95);
    if (id === this.localPlayerId) {
      this.effects.shakeAmount = Math.max(this.effects.shakeAmount, 0.28);
    }
  }

  public removePlayer(id: string): void {
    const rig = this.rigs.get(id);
    if (rig) {
      this.scene.remove(rig.root);
      rig.dispose();
      this.rigs.delete(id);
    }
    this.players.delete(id);
  }

  public upsertProp(prop: PhysicsPropState): void {
    const existing = this.props.get(prop.id);
    if (!existing) {
      const built = buildPropMesh(prop.kind, this.textures);
      built.group.position.set(prop.x, prop.y, prop.z);
      built.group.quaternion.set(prop.qx, prop.qy, prop.qz, prop.qw);
      this.scene.add(built.group);
      this.props.set(prop.id, {
        group: built.group,
        targetX: prop.x,
        targetY: prop.y,
        targetZ: prop.z,
        targetQuat: new THREE.Quaternion(prop.qx, prop.qy, prop.qz, prop.qw),
        state: { ...prop },
        dispose: built.dispose,
      });
    } else {
      Object.assign(existing.state, prop);
      existing.targetX = prop.x;
      existing.targetY = prop.y;
      existing.targetZ = prop.z;
      existing.targetQuat.set(prop.qx, prop.qy, prop.qz, prop.qw);
    }
  }

  public applyPropsTick(
    updates: Array<Pick<PhysicsPropState, 'id' | 'x' | 'y' | 'z' | 'qx' | 'qy' | 'qz' | 'qw' | 'vx' | 'vy' | 'vz' | 'heldById' | 'knockedOver'>>
  ): void {
    for (const u of updates) {
      const pv = this.props.get(u.id);
      if (!pv) continue;
      // Trigger wood clatter sound when a fast prop hits floor
      if (pv.state.vy < -3.2 && u.vy >= -0.2) {
        this.audio.playWoodClatter(Math.min(1, Math.abs(pv.state.vy) / 8));
      }
      pv.state.heldById = u.heldById;
      pv.state.knockedOver = u.knockedOver;
      pv.state.vx = u.vx;
      pv.state.vy = u.vy;
      pv.state.vz = u.vz;
      pv.targetX = u.x;
      pv.targetY = u.y;
      pv.targetZ = u.z;
      pv.targetQuat.set(u.qx, u.qy, u.qz, u.qw);
    }
  }

  public replaceAllProps(props: PhysicsPropState[]): void {
    for (const pv of this.props.values()) {
      this.scene.remove(pv.group);
      pv.dispose();
    }
    this.props.clear();
    for (const p of props) this.upsertProp(p);
  }

  public removeProp(propId: string): void {
    const pv = this.props.get(propId);
    if (!pv) return;
    this.scene.remove(pv.group);
    pv.dispose();
    this.props.delete(propId);
  }

  public triggerGavelEffect(intensity: 'normal' | 'heavy'): void {
    this.gavelIntensity = intensity;
    this.gavelAnimTimer = intensity === 'heavy' ? 0.62 : 0.34;
    this.effects.shakeAmount = Math.max(this.effects.shakeAmount, intensity === 'heavy' ? 0.28 : 0.14);
    this.audio.playGavel(intensity === 'heavy');
  }

  public triggerRedButtonPress(): void {
    this.buttonPressTimer = 0.42;
    this.effects.shakeAmount = Math.max(this.effects.shakeAmount, 0.12);
    this.audio.playRedButtonClick();
  }

  public triggerVerdictEffect(
    verdict: 'guilty' | 'not_guilty',
    pos: { x: number; y: number; z: number },
    skipGuiltyExplosion = false
  ): void {
    this.gavelIntensity = 'heavy';
    this.gavelAnimTimer = 0.65;
    if (verdict === 'guilty') {
      if (!skipGuiltyExplosion) {
        this.audio.playGuiltyExplosion();
        this.effects.spawnGuiltyExplosion(pos.x, pos.y, pos.z);
      }
    } else {
      this.audio.playNotGuiltyFanfare();
      this.effects.spawnNotGuiltyConfetti(pos.x, pos.y, pos.z);
    }
  }

  public triggerPaparazziStart(event: PaparazziEventState): void {
    this.audio.playDoorBoom();
    this.effects.spawnPaperBurst(0, 1.4, 9.6, 26);
    this.effects.shakeAmount = Math.max(this.effects.shakeAmount, 1.25);
    this.paparazzi.start(event);
  }

  public triggerPaparazziExplode(x: number, y: number, z: number): void {
    this.paparazzi.triggerExplode();
    this.audio.playGuiltyExplosion();
    this.audio.playDynamiteExplosion();
    this.effects.spawnGuiltyExplosion(x, y, z);
    this.effects.spawnDynamiteExplosion(x, y, z);
    this.effects.shakeAmount = Math.max(this.effects.shakeAmount, 1.85);
  }

  public triggerPaperBurst(x: number, y: number, z: number): void {
    this.audio.playPaperScatter();
    this.effects.spawnPaperBurst(x, y, z, 20);
  }

  public triggerTomatoSplash(x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
    this.audio.playTomatoSplat();
    this.effects.spawnTomatoSplash(x, y, z, nx, ny, nz);
  }

  public triggerDynamiteExplosion(x: number, y: number, z: number): void {
    this.audio.playDynamiteExplosion();
    this.effects.spawnDynamiteExplosion(x, y, z);
    this.effects.shakeAmount = Math.max(this.effects.shakeAmount, 1.45);
  }

  public triggerMolotovFire(fire: CourtroomFireState, playBurst = true): void {
    if (playBurst) {
      this.audio.playMolotovShatter();
    }
    this.effects.startMolotovFire(fire, playBurst);
  }

  public triggerConfettiBlast(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirY: number,
    dirZ: number
  ): void {
    this.audio.playConfettiCannon();
    this.effects.spawnConfettiBlast(x, y, z, dirX, dirY, dirZ);
  }

  public triggerEmoteSound(emote: EmoteKind): void {
    if (emote === 'cry') this.audio.playEmoteCry();
    else if (emote === 'laugh') this.audio.playEmoteLaugh();
    else if (emote === 'uwu') this.audio.playEmoteUwu();
  }

  public triggerLieDetectorEffect(phase: 'scan' | 'truth' | 'lie'): void {
    if (phase === 'scan') {
      this.lieDetectorVisual.triggerPressAnim();
      this.audio.playLieDetectorScan();
    } else {
      this.audio.playLieDetectorResult(phase);
    }
  }

  public triggerMagnetEffect(active: boolean): void {
    this.audio.playMagnetZap(active);
  }

  public triggerBribeEffect(x: number, y: number, z: number): void {
    const dx = x - this.camera.position.x;
    const dy = y - this.camera.position.y;
    const dz = z - this.camera.position.z;
    const dist = Math.hypot(dx, dy, dz);
    const distScale = THREE.MathUtils.clamp(1.15 - dist / 16.5, 0.28, 1.0);

    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const toSrc = new THREE.Vector3(dx, 0, dz);
    const pan = toSrc.lengthSq() > 0.001 ? THREE.MathUtils.clamp(right.dot(toSrc.normalize()), -0.9, 0.9) : 0;

    this.audio.playBribeKaching(pan, distScale);
  }

  public syncBoombox(boombox: BoomboxState | null): void {
    const wasActive = Boolean(this.boomboxState?.active);
    const nowActive = Boolean(boombox?.active);
    this.boomboxState = boombox ? { ...boombox } : null;
    this.courtroom.boomboxGroup.visible = nowActive;
    if (nowActive && !wasActive) {
      this.audio.startBoombox();
      this.effects.shakeAmount = Math.max(this.effects.shakeAmount, 0.35);
    } else if (!nowActive && wasActive) {
      this.audio.stopBoombox();
      this.courtroom.boomboxLight.intensity = 0;
    }
  }

  public triggerBoombox(boombox: BoomboxState | null): void {
    this.syncBoombox(boombox);
  }

  public triggerHugeFart(x: number, y: number, z: number, yaw: number): void {
    this.audio.playHugeFart();
    this.effects.spawnFartCloud(x, y, z, yaw);
  }

  public triggerSmokeBomb(event: SmokeBombEventState): void {
    this.audio.playDoorBoom();
    this.effects.spawnPaperBurst(0, 1.2, 9.6, 14);
    this.effects.shakeAmount = Math.max(this.effects.shakeAmount, 1.05);
    this.smokeBomb.start(event);
  }

  public syncConcertArena(state: ConcertArenaState | null): void {
    const wasActive = Boolean(this.concertArenaState?.active);
    const nowActive = Boolean(state?.active);
    this.concertArenaState = state ? { ...state } : null;

    this.concertArenaVisual.group.visible = nowActive;
    this.courtroom.group.visible = !nowActive;
    for (const light of this.courtroomLights) {
      light.visible = !nowActive;
    }

    if (nowActive && state) {
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(0x090b18);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0x090b18);
        this.scene.fog.density = 0.0085;
      }

      if (state.phase === 'intro') {
        this.concertArenaVisual.setBannerText(
          'JUDGE ON STAGE',
          `${state.judgeName} has the mic — press START when ready`,
          '#fbbf24'
        );
        if (this.lastConcertSongKey !== null) {
          this.audio.stopConcertSong();
          this.lastConcertSongKey = null;
        }
      } else {
        this.concertArenaVisual.setBannerText(
          `ON STAGE: ${state.performerName ?? 'PERFORMER'}`,
          `♪ ${state.songTitle ?? 'Concert Track'}`,
          '#38bdf8'
        );
        const songKey = `${state.songPath ?? ''}@${state.songStartedAt}`;
        if (state.songPath && songKey !== this.lastConcertSongKey) {
          this.lastConcertSongKey = songKey;
          this.audio.startConcertSong(state.songPath, state.songStartedAt);
        }
      }

      if (!wasActive) {
        this.hoveredInteractable = null;
        const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
        if (local) {
          this.camYaw = local.yaw + Math.PI;
          this.camPitch = -0.05;
        }
      }
    } else {
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(0x211710);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0x211710);
        this.scene.fog.density = 0.017;
      }
      if (this.lastConcertSongKey !== null || wasActive) {
        this.audio.stopConcertSong();
        this.lastConcertSongKey = null;
      }
      if (wasActive) {
        const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
        if (local) {
          this.camYaw = local.yaw + Math.PI;
          this.camPitch = local.seatedSeatId === 'judge_throne' ? -0.22 : -0.08;
        }
      }
    }
  }

  public triggerConcertEffect(state: ConcertArenaState | null): void {
    this.syncConcertArena(state);
  }

  private touchMoveF = 0;
  private touchMoveR = 0;

  public setTouchMove(fwd: number, right: number): void {
    this.touchMoveF = fwd;
    this.touchMoveR = right;
  }

  public toggleOrbitCam(): void {
    this.orbitCamActive = !this.orbitCamActive;
    if (this.orbitCamActive) {
      const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
      this.orbitCamYaw = local ? local.yaw : this.camYaw + Math.PI;
      this.orbitCamPitch = -0.14;
    }
  }

  public equipItem(kind: 'tomato' | 'dynamite' | 'molotov' | 'confetti_cannon' | 'megaphone'): void {
    this.audio.unlock();
    this.callbacks.send({ type: 'item:equip', kind });
  }

  public clearBlood(): void {
    this.effects.clearBlood();
  }

  public triggerInteract(): void {
    const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
    if (!local || local.eliminatedUntil > Date.now()) return;

    if (local.heldPropId) {
      const held = this.props.get(local.heldPropId);
      if (held?.state.kind === 'confetti_cannon') {
        const now = Date.now();
        if (now - this.lastConfettiFireAt < 800) return;
        this.lastConfettiFireAt = now;
        this.cannonRecoil = 1.0;
        this.audio.unlock();
        this.camera.getWorldDirection(_camForward);
        this.callbacks.send({
          type: 'item:fireConfetti',
          dirX: _camForward.x,
          dirY: Math.max(-0.5, _camForward.y + 0.14),
          dirZ: _camForward.z,
        });
        return;
      }
      if (held?.state.kind === 'megaphone') {
        const nextActive = !local.megaphoneActive;
        this.audio.playMegaphoneClick(nextActive);
        this.callbacks.send({ type: 'item:toggleMegaphone', active: nextActive });
        return;
      }
      this.callbacks.send({ type: 'prop:drop' });
      return;
    }
    const pickTarget = this.targetedProp ?? this.nearestProp;
    if (pickTarget && pickTarget.state.canPickUp && !pickTarget.state.heldById) {
      this.callbacks.send({ type: 'prop:pickup', propId: pickTarget.state.id });
    }
  }

  public triggerThrow(): void {
    const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
    if (!local || !local.heldPropId) return;
    this.camera.getWorldDirection(_camForward);
    this.callbacks.send({
      type: 'prop:throw',
      dirX: _camForward.x,
      dirY: Math.max(-0.85, _camForward.y + 0.12),
      dirZ: _camForward.z,
      power: 12.2,
    });
  }

  public triggerKnock(): void {
    const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
    if (!local) return;
    this.camera.getWorldDirection(_camForward);
    const target = this.findNearestProp(local, 2.75, true);
    if (target) {
      this.callbacks.send({
        type: 'prop:knock',
        propId: target.state.id,
        dirX: _camForward.x,
        dirZ: _camForward.z,
        power: 8.5,
      });
      this.audio.playWoodClatter(0.75);
    }
  }

  private clearEntities(): void {
    this.lieDetectorState = null;
    for (const rig of this.rigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.rigs.clear();
    this.players.clear();
    for (const pv of this.props.values()) {
      this.scene.remove(pv.group);
      pv.dispose();
    }
    this.props.clear();
    this.effects.clearBlood();
    this.smokeBomb.clear();
    this.audio.setPitchOctaveUp(false);
    this.voiceChat?.setOctaveUp(false);
    this.wasTripActive = false;
    this.renderer.domElement.style.filter = '';
    this.syncBoombox(null);
    this.syncConcertArena(null);
  }

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.style.touchAction = 'none';

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.callbacks.onContextLost?.();
    };
    el.addEventListener('webglcontextlost', onContextLost);

    const getInteractableMeshes = (): THREE.Object3D[] => {
      if (this.concertArenaState?.active) return [];
      const list: THREE.Object3D[] = [
        ...this.courtroom.redButtonInteractMeshes,
        ...this.courtroom.gavelInteractMeshes,
      ];
      if (this.lieDetectorState?.active) {
        list.push(...this.lieDetectorVisual.blueButtonInteractMeshes);
      }
      return list;
    };

    const raycastCenter = (): 'red_button' | 'gavel' | 'blue_button' | null => {
      this.pointerNdc.set(0, 0);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(getInteractableMeshes(), false);
      if (hits.length > 0) {
        const tag = hits[0].object.userData.interactable;
        if (tag === 'red_button' || tag === 'gavel' || tag === 'blue_button') return tag;
      }
      return null;
    };

    const raycastBench = (clientX: number, clientY: number): 'red_button' | 'gavel' | 'blue_button' | null => {
      if (this.isPointerLocked) return raycastCenter();
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(getInteractableMeshes(), false);
      if (hits.length > 0) {
        const tag = hits[0].object.userData.interactable;
        if (tag === 'red_button' || tag === 'gavel' || tag === 'blue_button') return tag;
      }
      return null;
    };

    const raycastRemotePlayer = (clientX: number, clientY: number): string | null => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const targets: THREE.Object3D[] = [];
      for (const [id, rig] of this.rigs.entries()) {
        if (id !== this.localPlayerId && rig.root.visible) {
          targets.push(rig.root);
        }
      }
      if (targets.length === 0) return null;
      const hits = this.raycaster.intersectObjects(targets, true);
      for (const h of hits) {
        const pid = h.object.userData.playerId;
        if (typeof pid === 'string' && pid !== this.localPlayerId) {
          return pid;
        }
      }
      return null;
    };

    const triggerBenchHit = (hit: 'red_button' | 'gavel' | 'blue_button' | null): boolean => {
      if (hit === 'red_button') {
        this.triggerRedButtonPress();
        this.callbacks.onRedButtonClick();
        return true;
      }
      if (hit === 'gavel') {
        this.callbacks.onGavelClick();
        return true;
      }
      if (hit === 'blue_button') {
        this.lieDetectorVisual.triggerPressAnim();
        this.callbacks.onBlueButtonClick?.();
        return true;
      }
      return false;
    };

    const onPointerLockChange = () => {
      this.isPointerLocked = document.pointerLockElement === el;
      this.keys.clear();
      if (this.isPointerLocked) {
        this.isDragging = false;
        el.style.cursor = 'none';
      } else {
        el.style.cursor = this.hoveredInteractable ? 'pointer' : 'grab';
      }
      this.callbacks.onPointerLockChange?.(this.isPointerLocked);
    };

    const onMouseDownWindow = (e: MouseEvent) => {
      if (e.button === 1 && this.inRoom) {
        e.preventDefault();
        if (this.isPointerLocked) {
          this.unlockPointer();
        } else {
          this.lockPointer();
        }
      }
    };

    const onAuxClick = (e: MouseEvent) => {
      if (e.button === 1 && this.inRoom) {
        e.preventDefault();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      this.audio.unlock();
      // Always keep mic live once user interacts with the page
      this.voiceChat?.setMode('open');
      if (!this.inRoom) return;

      if (e.button === 1) {
        e.preventDefault();
        return;
      }

      if (this.isPointerLocked) {
        if (e.button === 0) {
          const hit = raycastCenter();
          if (!triggerBenchHit(hit)) {
            const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
            if (local?.heldPropId) {
              this.triggerThrow();
            }
          }
        }
        return;
      }

      if (e.button === 0 || e.button === 2) {
        this.isDragging = true;
        this.dragMoved = 0;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!this.inRoom) return;
      if (this.isPointerLocked) {
        if (this.orbitCamActive) {
          this.orbitCamYaw -= e.movementX * this.mouseSensitivity;
          this.orbitCamPitch = THREE.MathUtils.clamp(
            this.orbitCamPitch - e.movementY * this.mouseSensitivity,
            -0.95,
            0.55
          );
        } else {
          this.camYaw -= e.movementX * this.mouseSensitivity;
          this.camPitch = THREE.MathUtils.clamp(
            this.camPitch - e.movementY * this.mouseSensitivity,
            -1.05,
            0.78
          );
        }
        this.hoveredInteractable = raycastCenter();
      } else if (this.isDragging) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.dragMoved += Math.abs(dx) + Math.abs(dy);
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        const sens = e.pointerType === 'touch' ? this.mouseSensitivity * 1.9 : this.mouseSensitivity;
        if (this.orbitCamActive) {
          this.orbitCamYaw -= dx * sens;
          this.orbitCamPitch = THREE.MathUtils.clamp(
            this.orbitCamPitch - dy * sens,
            -0.95,
            0.55
          );
        } else {
          this.camYaw -= dx * sens;
          this.camPitch = THREE.MathUtils.clamp(this.camPitch - dy * sens, -1.05, 0.78);
        }
      } else {
        const hit = raycastBench(e.clientX, e.clientY);
        this.hoveredInteractable = hit;
        const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
        const hoveringPlayer =
          !hit && local?.role === 'judge' && Boolean(raycastRemotePlayer(e.clientX, e.clientY));
        el.style.cursor = hit || hoveringPlayer ? 'pointer' : 'grab';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (this.isPointerLocked || e.button === 1) {
        this.isDragging = false;
        return;
      }
      const wasClick = this.isDragging && this.dragMoved < (e.pointerType === 'touch' ? 14 : 8);
      this.isDragging = false;
      if (wasClick && this.inRoom && !this.overlayOpen) {
        const hit = raycastBench(e.clientX, e.clientY);
        if (!triggerBenchHit(hit)) {
          if (e.button === 0 || e.pointerType === 'touch') {
            const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
            const clickedPlayerId =
              local?.role === 'judge' ? raycastRemotePlayer(e.clientX, e.clientY) : null;
            if (clickedPlayerId) {
              this.callbacks.onPlayerClick?.(clickedPlayerId);
              return;
            }
            if (e.pointerType !== 'touch') {
              this.lockPointer();
            }
          }
        }
      }
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('mousedown', onMouseDownWindow);
    window.addEventListener('auxclick', onAuxClick);
    el.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    el.addEventListener('contextmenu', onContextMenu);

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const code = e.code;
      this.keys.add(code);
      if (!this.inRoom) return;

      // Secret B + E chord unlocks the hidden Furry skin inside the Z Skin Menu (only blocks B/E, never 1/2/3/X!)
      if ((code === 'KeyB' || code === 'KeyE') && this.keys.has('KeyB') && this.keys.has('KeyE')) {
        if (!e.repeat) {
          this.callbacks.onUnlockFurry?.();
        }
        return;
      }

      if (code === 'KeyB' && !e.repeat) {
        this.callbacks.onToggleEmoteWheel?.();
      } else if (code === 'KeyZ' && !e.repeat) {
        this.callbacks.onToggleSkinMenu?.();
      } else if ((code === 'KeyX' || e.key === 'x' || e.key === 'X') && !e.repeat) {
        this.orbitCamActive = !this.orbitCamActive;
        if (this.orbitCamActive) {
          const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
          this.orbitCamYaw = local ? local.yaw : this.camYaw + Math.PI;
          this.orbitCamPitch = -0.14;
        }
      } else if (code === 'Digit1' || code === 'Numpad1' || e.key === '1') {
        if (document.querySelector('[data-emote-wheel]')) return;
        this.audio.unlock();
        this.callbacks.send({ type: 'item:equip', kind: 'tomato' });
      } else if (code === 'Digit2' || code === 'Numpad2' || e.key === '2') {
        if (document.querySelector('[data-emote-wheel]')) return;
        this.audio.unlock();
        this.callbacks.send({ type: 'item:equip', kind: 'dynamite' });
      } else if (code === 'Digit3' || code === 'Numpad3' || e.key === '3') {
        if (document.querySelector('[data-emote-wheel]')) return;
        this.audio.unlock();
        this.callbacks.send({ type: 'item:equip', kind: 'confetti_cannon' });
      } else if (code === 'Digit4' || code === 'Numpad4' || e.key === '4') {
        if (document.querySelector('[data-emote-wheel]')) return;
        this.audio.unlock();
        this.callbacks.send({ type: 'item:equip', kind: 'megaphone' });
      } else if (code === 'Digit5' || code === 'Numpad5' || e.key === '5') {
        if (document.querySelector('[data-emote-wheel]')) return;
        this.audio.unlock();
        this.callbacks.send({ type: 'item:equip', kind: 'molotov' });
      } else if (code === 'KeyE') {
        this.triggerInteract();
      } else if (code === 'KeyF') this.triggerThrow();
      else if (code === 'KeyQ' && !e.repeat) {
        const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
        if (local?.role === 'judge') {
          this.callbacks.onToggleJudgeActions?.();
        } else {
          this.triggerKnock();
        }
      } else if (code === 'KeyL' && !e.repeat) {
        this.callbacks.onAddLocalPlayer?.();
      } else if ((code === 'Comma' || e.key === ',' || e.key === '<') && !e.repeat) {
        this.callbacks.onSwitchLocalPlayer?.(-1);
      } else if ((code === 'Period' || e.key === '.' || e.key === '>') && !e.repeat) {
        this.callbacks.onSwitchLocalPlayer?.(1);
      } else if (code === 'Tab') {
        e.preventDefault();
        this.callbacks.onToggleDrawer();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };
    const onBlur = () => {
      this.keys.clear();
      this.isDragging = false;
    };
    const onVisibility = () => {
      if (document.hidden) {
        this.keys.clear();
        this.isDragging = false;
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);

    // Store cleanup on instance
    this.cleanupEvents = () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('mousedown', onMouseDownWindow);
      window.removeEventListener('auxclick', onAuxClick);
      el.removeEventListener('webglcontextlost', onContextLost);
      el.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }

  private cleanupEvents: () => void = () => {};

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.composer.setSize(w, h);
    }
  }

  private findNearestProp(local: PlayerState, maxDist: number, knockOnly = false): PropVisual | null {
    let best: PropVisual | null = null;
    let bestD = maxDist;
    for (const pv of this.props.values()) {
      if (pv.state.heldById) continue;
      if (knockOnly ? !pv.state.canKnock : !pv.state.canPickUp) continue;
      const d = Math.hypot(local.x - pv.group.position.x, local.z - pv.group.position.z);
      if (d < bestD && Math.abs(local.y + 0.8 - pv.group.position.y) < 1.8) {
        bestD = d;
        best = pv;
      }
    }
    return best;
  }

  private findCrosshairProp(maxDist = 4.2): PropVisual | null {
    this.camera.getWorldDirection(_camForward);
    const camPos = this.camera.position;
    let best: PropVisual | null = null;
    let bestScore = Infinity;
    for (const pv of this.props.values()) {
      if (pv.state.heldById || !pv.state.canPickUp) continue;
      const toX = pv.group.position.x - camPos.x;
      const toY = pv.group.position.y - camPos.y;
      const toZ = pv.group.position.z - camPos.z;
      const proj = toX * _camForward.x + toY * _camForward.y + toZ * _camForward.z;
      if (proj < 0.25 || proj > maxDist) continue;
      const perpSq = toX * toX + toY * toY + toZ * toZ - proj * proj;
      const pickRadius = Math.max(0.42, pv.state.radius * 2.15);
      if (perpSq <= pickRadius * pickRadius) {
        const score = Math.sqrt(Math.max(0, perpSq)) + proj * 0.08;
        if (score < bestScore) {
          bestScore = score;
          best = pv;
        }
      }
    }
    return best;
  }

  private setTargetPropLabel(label: string | null): void {
    if (label !== this.lastTargetPropLabel) {
      this.lastTargetPropLabel = label;
      this.callbacks.onTargetPropChange?.(label);
    }
  }

  private setPrompt(text: string | null): void {
    if (text !== this.lastPrompt) {
      this.lastPrompt = text;
      this.callbacks.onPromptChange(text);
    }
  }

  private updateLocalPlayer(dt: number, now: number): void {
    const local = this.localPlayerId ? this.players.get(this.localPlayerId) : null;
    if (!local) return;

    const eliminated = local.eliminatedUntil > now;
    if (performance.now() > this.serverWalkUntil) {
      local.isMoving = false;
      local.isSprinting = false;
    }
    local.vy = 0;

    const inArena = Boolean(this.concertArenaState?.active);
    const activeBounds = inArena ? CONCERT_ARENA_BOUNDS : COURTROOM_BOUNDS;

    if (!eliminated && !local.isRagdoll) {
      local.yaw = this.camYaw + Math.PI;

      // Acquitted / stage performer stands up and can freely walk around the courtroom or arena!
      if (local.canWalk && !this.overlayOpen) {
        let moveF = this.touchMoveF;
        let moveR = this.touchMoveR;
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveF += 1;
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveF -= 1;
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveR += 1;
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveR -= 1;
        if (moveF !== 0 || moveR !== 0) {
          const len = Math.hypot(moveF, moveR);
          moveF /= len;
          moveR /= len;
          const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
          const speed = sprinting ? (inArena ? 9.5 : 6.6) : inArena ? 6.2 : 4.2;
          const fwdX = -Math.sin(this.camYaw);
          const fwdZ = -Math.cos(this.camYaw);
          const rightX = Math.cos(this.camYaw);
          const rightZ = -Math.sin(this.camYaw);
          local.x = THREE.MathUtils.clamp(
            local.x + (fwdX * moveF + rightX * moveR) * speed * dt,
            activeBounds.minX + 0.45,
            activeBounds.maxX - 0.45
          );
          local.z = THREE.MathUtils.clamp(
            local.z + (fwdZ * moveF + rightZ * moveR) * speed * dt,
            activeBounds.minZ + 0.45,
            activeBounds.maxZ - 0.45
          );
          local.y = inArena ? getConcertArenaFloorY(local.x, local.z) : 0;
          local.seatedSeatId = null;
          local.isMoving = true;
          local.isSprinting = sprinting;
        }
      }

      // Update contextual prompt (only shows physical object hints)
      if (this.hoveredInteractable === 'red_button') {
        this.setPrompt('Click RED button · Choose Verdict');
      } else if (this.hoveredInteractable === 'blue_button') {
        this.setPrompt('Click BLUE button · Run Lie Detector Test');
      } else if (this.hoveredInteractable === 'gavel') {
        this.setPrompt(
          local.role === 'judge' ? 'Click Hammer · Deafening Slam' : 'Judge Hammer · Judge only'
        );
      } else if (local.heldPropId) {
        this.targetedProp = null;
        this.setTargetPropLabel(null);
        const held = this.props.get(local.heldPropId);
        if (held?.state.kind === 'tomato') {
          this.setPrompt('Click / F · Throw Tomato   |   E · Drop');
        } else if (held?.state.kind === 'dynamite') {
          this.setPrompt('Click / F · Throw Dynamite   |   E · Drop');
        } else if (held?.state.kind === 'molotov') {
          this.setPrompt('Click / F · Throw Molotov!   |   E · Drop');
        } else if (held?.state.kind === 'confetti_cannon') {
          this.setPrompt('E · BLAST Confetti!   |   Click / F · Throw Cannon');
        } else if (held?.state.kind === 'megaphone') {
          this.setPrompt(
            local.megaphoneActive
              ? 'SPEAKING LOUD TO ENTIRE ROOM · E · Lower Megaphone   |   Click / F · Throw'
              : 'E · Put to Mouth (LOUD Room Voice!)   |   Click / F · Throw'
          );
        } else {
          this.setPrompt(`Click / F · Throw ${held?.state.label ?? 'prop'}   |   E · Drop`);
        }
      } else {
        this.nearestProp = this.findNearestProp(local, 2.25, false);
        this.targetedProp = this.findCrosshairProp(4.2);
        const activePick = this.targetedProp ?? this.nearestProp;
        this.setTargetPropLabel(this.targetedProp ? this.targetedProp.state.label : null);
        if (local.magnetSuspended) {
          this.setTargetPropLabel(null);
          this.setPrompt('🧲 Trapped in the Judge’s Ceiling Magnet! Waiting for release...');
        } else if (activePick) {
          this.setPrompt(`E · Pick up ${activePick.state.label}   |   Q · Knock over`);
        } else if (this.orbitCamActive) {
          this.setPrompt('Orbit Camera · Move/drag mouse to rotate · Press X to exit');
        } else {
          this.setPrompt(null);
        }
      }
    } else if (local.isRagdoll) {
      this.setTargetPropLabel(null);
      this.setPrompt('Ouch! Recovering...');
    } else {
      this.setTargetPropLabel(null);
      this.setPrompt('You were exploded out of court! Returning shortly...');
    }

    // Track held item equip pop & recoil decay
    if (local.heldPropId !== this.lastHeldId) {
      this.lastHeldId = local.heldPropId;
      if (local.heldPropId) this.equipAnim = 1.0;
    }
    this.equipAnim = THREE.MathUtils.damp(this.equipAnim, 0, 12, dt);
    this.cannonRecoil = THREE.MathUtils.damp(this.cannonRecoil, 0, 10, dt);

    // Throttled look/walk emit (20 Hz)
    this.moveSendTimer += dt;
    if (this.moveSendTimer >= 0.05) {
      this.moveSendTimer = 0;
      this.callbacks.send({
        type: 'player:move',
        x: local.x,
        y: local.y,
        z: local.z,
        yaw: local.yaw,
        vy: 0,
        isMoving: local.isMoving,
        isSprinting: local.isSprinting,
      });
    }

    // Camera follow
    const shakeX = (Math.random() - 0.5) * this.effects.shakeAmount;
    const shakeY = (Math.random() - 0.5) * this.effects.shakeAmount;
    if (this.orbitCamActive && !eliminated) {
      // 3rd-person Orbiting Camera (X key): starts in front of player and rotates freely around!
      const dist = 2.15;
      const desiredX = THREE.MathUtils.clamp(
        local.x + Math.sin(this.orbitCamYaw) * Math.cos(this.orbitCamPitch) * dist,
        activeBounds.minX + 0.45,
        activeBounds.maxX - 0.45
      );
      const desiredZ = THREE.MathUtils.clamp(
        local.z + Math.cos(this.orbitCamYaw) * Math.cos(this.orbitCamPitch) * dist,
        activeBounds.minZ + 0.45,
        activeBounds.maxZ - 0.45
      );
      const desiredY = THREE.MathUtils.clamp(
        local.y + 1.58 - Math.sin(this.orbitCamPitch) * dist,
        Math.max(0.75, local.y + 0.55),
        activeBounds.ceilingY - 0.7
      );
      _targetPos.set(desiredX + shakeX, desiredY + shakeY, desiredZ);
      this.camera.position.lerp(_targetPos, 1 - Math.exp(-12 * dt));
      _lookTarget.set(local.x, local.y + (local.seatedSeatId ? 1.25 : 1.38), local.z);
      this.camera.lookAt(_lookTarget);
      const localRig = this.rigs.get(local.id);
      if (localRig) localRig.root.visible = true;
    } else if (this.cameraMode === 'first' && !eliminated) {
      _targetPos.set(local.x + shakeX, local.y + (local.seatedSeatId ? 1.52 : 1.68) + shakeY, local.z);
      this.camera.position.lerp(_targetPos, 1 - Math.exp(-18 * dt));
      _lookTarget.set(
        local.x - Math.sin(this.camYaw) * Math.cos(this.camPitch) * 6,
        this.camera.position.y + Math.sin(this.camPitch) * 6,
        local.z - Math.cos(this.camYaw) * Math.cos(this.camPitch) * 6
      );
      this.camera.lookAt(_lookTarget);
      const localRig = this.rigs.get(local.id);
      if (localRig) localRig.root.visible = false;
    } else {
      const dist = 2.35; // Zoomed-in close-up camera even in 3rd-person!
      const desiredX = THREE.MathUtils.clamp(
        local.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * dist,
        activeBounds.minX + 0.45,
        activeBounds.maxX - 0.45
      );
      const desiredZ = THREE.MathUtils.clamp(
        local.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * dist,
        activeBounds.minZ + 0.45,
        activeBounds.maxZ - 0.45
      );
      const desiredY = THREE.MathUtils.clamp(
        local.y + 1.85 - Math.sin(this.camPitch) * dist,
        Math.max(0.95, local.y + 0.65),
        activeBounds.ceilingY - 0.7
      );
      _targetPos.set(desiredX + shakeX, desiredY + shakeY, desiredZ);
      this.camera.position.lerp(_targetPos, 1 - Math.exp(-10 * dt));
      _lookTarget.set(local.x, local.y + 1.25, local.z);
      this.camera.lookAt(_lookTarget);
    }

    // Update WebRTC positional audio listener
    this.camera.getWorldDirection(_camForward);
    this.voiceChat?.updateSpatialListener(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      _camForward.x,
      _camForward.y,
      _camForward.z
    );
    this.voiceChat?.sampleLocalMic(now);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const nowPerf = performance.now();
    const dt = Math.min(0.06, Math.max(0.001, (nowPerf - this.lastTime) / 1000));
    this.lastTime = nowPerf;
    this.elapsed += dt;
    const nowEpoch = Date.now();

    if (this.inRoom) {
      this.updateLocalPlayer(dt, nowEpoch);
    } else {
      // Smooth warm cinematic courtroom showcase orbit on main menu
      const orbitA = Math.sin(this.elapsed * 0.14) * 0.65;
      this.camera.position.set(Math.sin(orbitA) * 7.2, 3.85 + Math.sin(this.elapsed * 0.25) * 0.25, 5.2 + Math.cos(orbitA) * 1.4);
      this.camera.lookAt(0, 1.5, -4.6);
    }

    // Animate Judge Gavel slam
    if (this.gavelAnimTimer > 0) {
      this.gavelAnimTimer = Math.max(0, this.gavelAnimTimer - dt);
      const wave =
        this.gavelIntensity === 'heavy'
          ? Math.abs(Math.sin(this.gavelAnimTimer * 21))
          : Math.sin((this.gavelAnimTimer / 0.34) * Math.PI);
      this.courtroom.gavelPivot.rotation.z = wave * 0.88 - 0.16;
    } else {
      const localRole = this.localPlayerId ? this.players.get(this.localPlayerId)?.role : null;
      const hoverLift = this.hoveredInteractable === 'gavel' && localRole === 'judge' ? 0.36 : 0.22;
      this.courtroom.gavelPivot.rotation.z = THREE.MathUtils.damp(this.courtroom.gavelPivot.rotation.z, hoverLift, 10, dt);
    }

    // Animate physical 3D RED button press & hover glow
    if (this.buttonPressTimer > 0) {
      this.buttonPressTimer = Math.max(0, this.buttonPressTimer - dt);
      const pressed = this.buttonPressTimer > 0.18;
      this.courtroom.redButtonCap.position.y = THREE.MathUtils.damp(
        this.courtroom.redButtonCap.position.y,
        pressed ? 0.18 : 0.255,
        24,
        dt
      );
      this.courtroom.redButtonMat.emissiveIntensity = pressed ? 1.45 : 0.65;
    } else {
      this.courtroom.redButtonCap.position.y = THREE.MathUtils.damp(
        this.courtroom.redButtonCap.position.y,
        0.255,
        14,
        dt
      );
      this.courtroom.redButtonMat.emissiveIntensity = THREE.MathUtils.damp(
        this.courtroom.redButtonMat.emissiveIntensity,
        this.hoveredInteractable === 'red_button' ? 0.88 : 0.42,
        10,
        dt
      );
    }

    // Gentle highlight on witness stand when a witness is called
    const wMat = this.courtroom.witnessHighlight.material as THREE.MeshBasicMaterial;
    const targetOpacity = this.activeCalledWitnessId ? 0.52 + Math.sin(this.elapsed * 4) * 0.18 : 0;
    wMat.opacity = THREE.MathUtils.damp(wMat.opacity, targetOpacity, 6, dt);

    // Subtle warm chandelier shimmer
    for (let i = 0; i < this.courtroom.chandelierLights.length; i++) {
      const light = this.courtroom.chandelierLights[i];
      light.intensity =
        16.2 +
        Math.sin(this.elapsed * 2.1 + i * 1.9) * 0.45 +
        Math.sin(this.elapsed * 5.3 + i * 0.7) * 0.22;
    }

    // Gentle sunlit golden dust mote drift (zero allocations)
    const dustPosAttr = this.courtroom.dustMotes.geometry.getAttribute('position') as THREE.BufferAttribute;
    const base = this.courtroom.dustBasePositions;
    const arr = dustPosAttr.array as Float32Array;
    for (let i = 0; i < base.length; i += 3) {
      const phase = i * 0.13;
      arr[i] = base[i] + Math.sin(this.elapsed * 0.28 + phase) * 0.26;
      arr[i + 1] = base[i + 1] + Math.sin(this.elapsed * 0.19 + phase * 1.4) * 0.18;
      arr[i + 2] = base[i + 2] + Math.cos(this.elapsed * 0.22 + phase * 0.9) * 0.22;
    }
    dustPosAttr.needsUpdate = true;

    // Update all character rigs & remote voice positions
    for (const [id, player] of this.players.entries()) {
      const rig = this.rigs.get(id);
      if (!rig) continue;

      if (id === this.localPlayerId) {
        rig.currentX = player.x;
        rig.currentY = player.y;
        rig.currentZ = player.z;
        rig.currentYaw = player.yaw;
        rig.root.position.set(player.x, player.y, player.z);
        rig.root.rotation.y = player.yaw;
      } else {
        rig.currentX = THREE.MathUtils.damp(rig.currentX, player.x, 12, dt);
        rig.currentY = THREE.MathUtils.damp(rig.currentY, player.y, 12, dt);
        rig.currentZ = THREE.MathUtils.damp(rig.currentZ, player.z, 12, dt);
        rig.root.position.set(rig.currentX, rig.currentY, rig.currentZ);
        // Smooth yaw angle wrap
        let deltaYaw = player.yaw - rig.currentYaw;
        while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
        rig.currentYaw += deltaYaw * (1 - Math.exp(-12 * dt));
        rig.root.rotation.y = rig.currentYaw;

        const isStageSpeaker =
          Boolean(this.concertArenaState?.active) &&
          ((this.concertArenaState?.phase === 'intro' && id === this.concertArenaState.judgeId) ||
            (this.concertArenaState?.phase === 'performing' && id === this.concertArenaState.performerId));

        this.voiceChat?.updatePeerPosition(
          id,
          rig.currentX,
          rig.currentY,
          rig.currentZ,
          player.mutedByJudge,
          player.megaphoneActive || isStageSpeaker
        );
      }

      syncCharacterAppearance(rig, player, nowEpoch);
      animateCharacterRig(rig, player, dt, nowEpoch, this.elapsed);
      if (this.paparazzi.getActiveTargetId() === id) {
        const panic = this.paparazzi.getPanicShakeAmount();
        if (panic > 0.002) {
          rig.root.position.x += (Math.random() - 0.5) * panic;
          rig.root.position.z += (Math.random() - 0.5) * panic;
        }
      }
      if (
        id === this.localPlayerId &&
        this.cameraMode === 'first' &&
        !this.orbitCamActive &&
        player.eliminatedUntil <= nowEpoch
      ) {
        rig.root.visible = false;
      }
    }

    const inArenaNow = Boolean(this.concertArenaState?.active);
    // Interpolate physics props (with crisp first-person held viewmodel for local player)
    for (const pv of this.props.values()) {
      pv.group.visible = !inArenaNow || Boolean(pv.state.heldById);
      if (!pv.group.visible) continue;
      if (pv.state.heldById) {
        const holder = this.players.get(pv.state.heldById);
        if (holder) {
          if (
            pv.state.heldById === this.localPlayerId &&
            this.cameraMode === 'first' &&
            !this.orbitCamActive &&
            holder.eliminatedUntil <= nowEpoch
          ) {
            this.camera.getWorldDirection(_camForward);
            _camRight.crossVectors(_camForward, this.camera.up).normalize();
            _camUp.crossVectors(_camRight, _camForward).normalize();
            const bob = Math.sin(this.elapsed * 3.2) * 0.011;
            const recoilBack = pv.state.kind === 'confetti_cannon' ? this.cannonRecoil * 0.11 : 0;
            const dropIn = this.equipAnim * 0.14;
            if (pv.state.kind === 'megaphone' && holder.megaphoneActive) {
              // Held right up to mouth, hilariously blocking first-person center/lower view!
              pv.group.position
                .copy(this.camera.position)
                .addScaledVector(_camForward, 0.30)
                .addScaledVector(_camRight, 0.025)
                .addScaledVector(_camUp, -0.055 + bob * 0.5);
              pv.group.quaternion.copy(this.camera.quaternion);
              pv.group.rotateY(Math.PI + 0.06);
              pv.group.rotateX(0.06);
            } else {
              pv.group.position
                .copy(this.camera.position)
                .addScaledVector(_camForward, 0.52 - recoilBack)
                .addScaledVector(_camRight, 0.25)
                .addScaledVector(_camUp, -0.155 - dropIn + bob);
              pv.group.quaternion.copy(this.camera.quaternion);
              if (pv.state.kind === 'dynamite') {
                pv.group.rotateZ(-0.28);
                pv.group.rotateX(0.35);
              } else if (pv.state.kind === 'molotov') {
                pv.group.rotateZ(-0.18);
                pv.group.rotateX(0.24);
              } else if (pv.state.kind === 'confetti_cannon') {
                pv.group.rotateY(Math.PI + 0.06);
                pv.group.rotateX(-0.08 + this.cannonRecoil * 0.28);
              } else if (pv.state.kind === 'megaphone') {
                pv.group.rotateY(Math.PI + 0.14);
                pv.group.rotateX(-0.18);
              }
            }
            continue;
          }
          if (pv.state.kind === 'megaphone' && holder.megaphoneActive) {
            pv.group.position.set(
              holder.x + Math.sin(holder.yaw) * 0.36,
              holder.y + (holder.seatedSeatId ? 1.38 : 1.56),
              holder.z + Math.cos(holder.yaw) * 0.36
            );
          } else {
            pv.group.position.set(
              holder.x + Math.sin(holder.yaw) * 0.62,
              holder.y + 1.18,
              holder.z + Math.cos(holder.yaw) * 0.62
            );
          }
          pv.group.rotation.set(0, holder.yaw, 0);
          continue;
        }
      }
      const lerpF = 1 - Math.exp(-14 * dt);
      pv.group.position.x = THREE.MathUtils.lerp(pv.group.position.x, pv.targetX, lerpF);
      pv.group.position.y = THREE.MathUtils.lerp(pv.group.position.y, pv.targetY, lerpF);
      pv.group.position.z = THREE.MathUtils.lerp(pv.group.position.z, pv.targetZ, lerpF);
      _quatTmp.copy(pv.group.quaternion).slerp(pv.targetQuat, lerpF);
      pv.group.quaternion.copy(_quatTmp);
    }

    if (inArenaNow && this.concertArenaState) {
      this.lieDetectorVisual.group.visible = false;
      const performing = this.concertArenaState.phase === 'performing';
      const beat = performing ? this.audio.getConcertBeatStrength() : 0;
      if (performing) {
        this.audio.fillConcertEqBands(this.concertEqLevels);
      } else {
        this.concertEqLevels.fill(0.15);
      }
      this.concertArenaVisual.update(dt, this.elapsed, beat, performing, this.concertEqLevels);
    } else {
      this.lieDetectorVisual.update(
        this.lieDetectorState,
        dt,
        this.elapsed,
        nowEpoch,
        this.hoveredInteractable === 'blue_button'
      );
    }

    const papTargetId = this.paparazzi.getActiveTargetId();
    const papTarget = papTargetId ? this.players.get(papTargetId) : null;
    this.paparazzi.update(
      dt,
      this.elapsed,
      papTarget ? { x: papTarget.x, y: papTarget.y, z: papTarget.z } : null
    );
    this.smokeBomb.update(dt, this.elapsed);

    if (!inArenaNow) {
      const doorAng = Math.max(this.paparazzi.getDoorAngle(), this.smokeBomb.getDoorAngle());
      this.courtroom.doorLeftPivot.rotation.y = doorAng;
      this.courtroom.doorRightPivot.rotation.y = -doorAng;
    }
    const papShake = this.paparazzi.getShakeBoost();
    const sbShake = this.smokeBomb.getShakeBoost();
    const maxEventShake = Math.max(papShake, sbShake);
    if (maxEventShake > 0.01) {
      this.effects.shakeAmount = Math.max(this.effects.shakeAmount, maxEventShake);
    }
    const flash = this.paparazzi.getScreenFlash();
    if (Math.abs(flash - this.lastScreenFlash) > 0.012 || (flash === 0 && this.lastScreenFlash !== 0)) {
      this.lastScreenFlash = flash;
      this.callbacks.onScreenFlashChange?.(flash);
    }

    // Smoke Bomb 1-minute fever trip: +1 octave voices/SFX + goofy FOV/roll wobble + wrong color distortion
    const tripIntensity = this.smokeBomb.getTripIntensity();
    const tripActive = tripIntensity > 0.02;
    if (tripActive !== this.wasTripActive) {
      this.wasTripActive = tripActive;
      this.audio.setPitchOctaveUp(tripActive);
      this.voiceChat?.setOctaveUp(tripActive);
    }
    if (tripIntensity > 0.005) {
      this.camera.fov = 50 + Math.sin(this.elapsed * 3.1) * 7.5 * tripIntensity;
      this.camera.updateProjectionMatrix();
      this.camera.rotateZ(Math.sin(this.elapsed * 2.4) * 0.055 * tripIntensity);
      this.wasBaseFovModified = true;
    } else if (this.wasBaseFovModified) {
      this.wasBaseFovModified = false;
      this.camera.fov = 50;
      this.camera.updateProjectionMatrix();
    }

    // BoomBoxBlast 3D speaker thump, EQ bounce, disco light & beat-synced building shake
    if (!inArenaNow && this.boomboxState?.active) {
      this.courtroom.boomboxGroup.visible = true;
      const beat = this.audio.getBoomboxBeatStrength();
      this.audio.fillBoomboxEqBands(this.boomboxEqLevels);
      this.courtroom.boomboxGroup.scale.setScalar(1 + beat * 0.11);
      this.courtroom.boomboxGroup.rotation.z = Math.sin(this.elapsed * 22) * beat * 0.04;
      for (const woofer of this.courtroom.boomboxWoofers) {
        woofer.scale.set(1 + beat * 0.16, 1 + beat * 0.28, 1 + beat * 0.16);
      }
      for (let i = 0; i < this.courtroom.boomboxEqBars.length; i++) {
        const bar = this.courtroom.boomboxEqBars[i];
        const lvl = this.boomboxEqLevels[i] ?? 0.2;
        bar.scale.y = 0.22 + lvl * 2.15;
      }
      this.boomboxDiscoColor.setHSL((this.elapsed * 0.6) % 1, 0.92, 0.56);
      this.courtroom.boomboxLight.color.copy(this.boomboxDiscoColor);
      this.courtroom.boomboxLight.intensity = 2.8 + beat * 22;
      this.effects.shakeAmount = Math.max(this.effects.shakeAmount, 0.08 + beat * 1.18);
    } else if (this.courtroom.boomboxGroup.visible) {
      this.courtroom.boomboxGroup.visible = false;
      this.courtroom.boomboxLight.intensity = 0;
    }

    // Physical building tremor when heavy blast, fart quake, or BoomBoxBlast beat hits
    if (!inArenaNow && this.effects.shakeAmount > 0.05) {
      const buildingShake = Math.min(0.24, this.effects.shakeAmount * 0.14);
      this.courtroom.group.position.set(
        (Math.random() - 0.5) * buildingShake,
        (Math.random() - 0.5) * buildingShake * 0.85,
        (Math.random() - 0.5) * buildingShake
      );
      this.courtroom.group.rotation.z = (Math.random() - 0.5) * buildingShake * 0.035;
    } else if (
      this.courtroom.group.position.x !== 0 ||
      this.courtroom.group.position.y !== 0 ||
      this.courtroom.group.rotation.z !== 0
    ) {
      this.courtroom.group.position.set(0, 0, 0);
      this.courtroom.group.rotation.z = 0;
    }

    this.effects.update(dt, this.elapsed);
    this.audio.updateFireAmbience(this.effects.getFireIntensity());
    if (tripIntensity > 0.005 && this.composer && this.feverTripPass && !this.isSoftwareGl) {
      this.feverTripPass.uniforms.time.value = this.elapsed;
      this.feverTripPass.uniforms.intensity.value = tripIntensity;
      this.composer.render();
    } else {
      if (this.isSoftwareGl) {
        this.renderer.domElement.style.filter =
          tripIntensity > 0.005
            ? `hue-rotate(${Math.round((this.elapsed * 110) % 360)}deg) saturate(${(1 + tripIntensity * 0.9).toFixed(2)})`
            : '';
      }
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    this.audio.stopBoombox();
    this.audio.stopConcertSong();
    this.audio.setPitchOctaveUp(false);
    this.voiceChat?.setOctaveUp(false);
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.cleanupEvents();
    this.clearEntities();
    this.paparazzi.dispose();
    this.smokeBomb.dispose();
    this.composer?.dispose();
    this.composer = null;
    this.feverTripPass = null;
    this.lieDetectorVisual.dispose();
    this.concertArenaVisual.dispose();
    for (const slot of this.courtroom.wallPictureSlots) {
      if (slot.activeTexture) {
        slot.activeTexture.dispose();
        slot.activeTexture = null;
      }
    }
    this.effects.dispose();
    this.courtroom.disposables.forEach((d) => d.dispose());
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }

  public syncWallPictures(entries: string[]): void {
    const seq = ++this.wallPictureLoadSeq;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.courtroom.wallPictureSlots.forEach((slot, idx) => {
      const entry = entries[idx];
      const nextUrl = entry ? resolveWallPictureUrl(entry) : null;
      if (!nextUrl || nextUrl === slot.currentUrl) return;
      slot.currentUrl = nextUrl;
      this.textureLoader.load(
        nextUrl,
        (tex) => {
          if (this.disposed || slot.currentUrl !== nextUrl || seq > this.wallPictureLoadSeq) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = Math.min(8, maxAniso);
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          // Aspect-preserving cover crop so any portrait, square, or wide image never stretches
          const img = tex.image as HTMLImageElement | undefined;
          const imgW = img?.naturalWidth || img?.width || 4;
          const imgH = img?.naturalHeight || img?.height || 3;
          const imgAspect = imgW / Math.max(1, imgH);
          const frameAspect = slot.aspect;
          if (imgAspect > frameAspect) {
            const repeatX = frameAspect / imgAspect;
            tex.repeat.set(repeatX, 1);
            tex.offset.set((1 - repeatX) * 0.5, 0);
          } else {
            const repeatY = imgAspect / frameAspect;
            tex.repeat.set(1, repeatY);
            tex.offset.set(0, (1 - repeatY) * 0.5);
          }
          if (slot.activeTexture) {
            slot.activeTexture.dispose();
          }
          slot.activeTexture = tex;
          slot.material.map = tex;
          slot.material.needsUpdate = true;
        },
        undefined,
        () => {
          // Keep current/placeholder canvas quietly if an image fails to load
        }
      );
    });
  }
}
