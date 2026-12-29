import {
  COURTROOM_BOUNDS,
  COURTROOM_SEATS,
  computeBribeSpot,
  computeLieDetectorPlacement,
  resolveRolePlacement,
  type BoomboxState,
  type BribeState,
  type ChatFeedItem,
  type ClientMessage,
  type ConcertArenaState,
  type CourtRole,
  type CourtroomFireState,
  type EvidenceItem,
  type EvidencePropKind,
  type LawsuitState,
  type LieDetectorState,
  type ObjectionEvent,
  type PaparazziEventState,
  type PhysicsPropKind,
  type PhysicsPropState,
  type PlayerState,
  type RoomSnapshot,
  type ServerMessage,
  type SmokeBombEventState,
  type VerdictRecord,
  type WitnessSide,
} from './types';
import {
  CONCERT_ARENA_BOUNDS,
  CONCERT_ARENA_SEATS,
  CONCERT_STAGE_SPOT,
  assignClusteredArenaSeats,
  getConcertArenaFloorY,
} from './concertArenaLayout';
import { getBundledSongs, pickRandomSongEntry } from './concertSongs';
import { getBundledWallPictures, pickRandomWallPictures } from './wallPictures';

const OUTFIT_PALETTE = [
  '#354f6b',
  '#5e3a32',
  '#3f5946',
  '#5a4766',
  '#7a5a32',
  '#3b4752',
  '#6e3f4b',
  '#465b5e',
];

const GRAVITY = -16.5;

function makeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${rand}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function normalizeQuat(prop: PhysicsPropState): void {
  const len = Math.hypot(prop.qx, prop.qy, prop.qz, prop.qw);
  if (len > 1e-6) {
    prop.qx /= len;
    prop.qy /= len;
    prop.qz /= len;
    prop.qw /= len;
  } else {
    prop.qx = 0;
    prop.qy = 0;
    prop.qz = 0;
    prop.qw = 1;
  }
}

function integrateAngularVelocity(prop: PhysicsPropState, dt: number): void {
  const { avx, avy, avz, qx, qy, qz, qw } = prop;
  if (Math.abs(avx) + Math.abs(avy) + Math.abs(avz) < 0.001) return;
  const halfDt = 0.5 * dt;
  const dqX = (avx * qw + avy * qz - avz * qy) * halfDt;
  const dqY = (avy * qw + avz * qx - avx * qz) * halfDt;
  const dqZ = (avz * qw + avx * qy - avy * qx) * halfDt;
  const dqW = (-avx * qx - avy * qy - avz * qz) * halfDt;
  prop.qx += dqX;
  prop.qy += dqY;
  prop.qz += dqZ;
  prop.qw += dqW;
  normalizeQuat(prop);
}

export function createInitialCourtProps(): Map<string, PhysicsPropState> {
  const map = new Map<string, PhysicsPropState>();
  const add = (
    id: string,
    kind: PhysicsPropKind,
    label: string,
    x: number,
    y: number,
    z: number,
    radius: number,
    halfHeight: number,
    mass: number,
    canPickUp: boolean,
    canKnock: boolean
  ) => {
    map.set(id, {
      id,
      kind,
      label,
      x,
      y,
      z,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      vx: 0,
      vy: 0,
      vz: 0,
      avx: 0,
      avy: 0,
      avz: 0,
      heldById: null,
      knockedOver: false,
      mass,
      radius,
      halfHeight,
      homeX: x,
      homeY: y,
      homeZ: z,
      canPickUp,
      canKnock,
    });
  };

  add('prop_book_judge', 'book', 'Supreme Rulebook', -0.95, 1.56, -6.62, 0.18, 0.07, 1.1, true, true);
  add('prop_mug_judge', 'mug', 'Judge’s Coffee Mug', 1.12, 1.56, -6.65, 0.09, 0.09, 0.5, true, true);

  add('prop_papers_p1', 'paper_stack', 'Plaintiff Briefs', -2.55, 0.88, -2.58, 0.2, 0.08, 0.7, true, true);
  add('prop_briefcase_p', 'briefcase', 'Plaintiff Briefcase', -4.05, 0.96, -2.62, 0.26, 0.16, 1.6, true, true);
  add('prop_mug_p', 'mug', 'Courtroom Coffee', -3.3, 0.89, -2.42, 0.09, 0.09, 0.5, true, true);
  add('prop_sandwich_exhibit', 'sandwich', 'Suspicious Sandwich', -2.95, 0.88, -2.35, 0.14, 0.07, 0.35, true, true);

  add('prop_papers_d1', 'paper_stack', 'Defense Motions', 2.55, 0.88, -2.58, 0.2, 0.08, 0.7, true, true);
  add('prop_briefcase_d', 'briefcase', 'Defense Briefcase', 4.05, 0.96, -2.62, 0.26, 0.16, 1.6, true, true);
  add('prop_pitcher_d', 'pitcher', 'Water Pitcher', 3.25, 0.95, -2.48, 0.12, 0.14, 0.9, true, true);
  add('prop_stamp_d', 'stamp', 'Official Stamp', 2.9, 0.89, -2.35, 0.09, 0.09, 0.45, true, true);

  add('prop_chair_p1', 'chair', 'Wooden Chair', -1.15, 0.44, -1.35, 0.32, 0.44, 2.2, true, true);
  add('prop_chair_d1', 'chair', 'Wooden Chair', 1.15, 0.44, -1.35, 0.32, 0.44, 2.2, true, true);
  add('prop_chair_p2', 'chair', 'Counsel Chair', -6.35, 0.44, -1.8, 0.32, 0.44, 2.2, true, true);
  add('prop_chair_d2', 'chair', 'Counsel Chair', 6.35, 0.44, -1.8, 0.32, 0.44, 2.2, true, true);

  add('prop_plant_left', 'plant', 'Courtroom Fern', -7.2, 0.55, -7.8, 0.34, 0.55, 2.6, false, true);
  add('prop_plant_right', 'plant', 'Courtroom Fern', 7.2, 0.55, -7.8, 0.34, 0.55, 2.6, false, true);
  add('prop_trash_left', 'trash_can', 'Trash Can', -6.9, 0.32, 1.6, 0.24, 0.32, 1.2, true, true);
  add('prop_trash_right', 'trash_can', 'Trash Can', 6.9, 0.32, 1.6, 0.24, 0.32, 1.2, true, true);
  add('prop_mic_stand', 'mic_stand', 'Spare Mic Stand', 0, 0.72, -3.55, 0.16, 0.72, 1.4, true, true);
  add('prop_book_floor', 'book', 'Tax Code Vol. IX', 0.55, 0.08, 0.15, 0.2, 0.08, 1.1, true, true);
  add('prop_folder_spare', 'folder', 'Mystery Dossier', -0.65, 0.06, -0.2, 0.18, 0.06, 0.5, true, true);

  return map;
}

export interface RoomTransportCallbacks {
  sendTo: (playerId: string, msg: ServerMessage) => void;
  broadcast: (msg: ServerMessage) => void;
  broadcastExcept: (excludeId: string, msg: ServerMessage) => void;
}

/**
 * Pure TypeScript authoritative courtroom simulation.
 * Runs identically inside the browser Host for GitHub Pages PeerJS P2P rooms.
 */
export class BrowserRoomSimulation {
  public readonly roomCode: string;
  public readonly roomName: string;
  private hostId: string | null = null;
  private judgeId: string | null = null;
  private lobbyStarted = false;
  private suerId: string | null = null;
  private orderLockActive = false;
  private nextCaseNumber = 1;
  private players = new Map<string, PlayerState>();
  private activeLawsuit: LawsuitState | null = null;
  private lawsuitQueue: LawsuitState[] = [];
  private pastVerdicts: VerdictRecord[] = [];
  private objections: ObjectionEvent[] = [];
  private props: Map<string, PhysicsPropState> = createInitialCourtProps();
  private feed: ChatFeedItem[] = [];
  private lieDetector: LieDetectorState | null = null;
  private lieDetectorPending: 'truth' | 'lie' | null = null;
  private bribe: BribeState | null = null;
  private fire: CourtroomFireState | null = null;
  private paparazzi: PaparazziEventState | null = null;
  private boombox: BoomboxState | null = null;
  private smokeBomb: SmokeBombEventState | null = null;
  private concertArena: ConcertArenaState | null = null;
  private savedPreConcert = new Map<
    string,
    {
      role: CourtRole;
      witnessSide: WitnessSide;
      seatedSeatId: string | null;
      x: number;
      y: number;
      z: number;
      yaw: number;
      canWalk: boolean;
      magnetSuspended: boolean;
    }
  >();
  private judgeWalkGoal: {
    judgeId: string;
    startX: number;
    startY: number;
    startZ: number;
    goalX: number;
    goalY: number;
    goalZ: number;
    goalYaw: number;
    startedAt: number;
    durationMs: number;
    seatId?: string | null;
  } | null = null;
  private wallPictures: string[] = [];
  private controlledBySender = new Map<string, string>();
  private transport: RoomTransportCallbacks;
  private tickTimer: ReturnType<typeof setInterval>;
  private lastTick = Date.now();
  private tickCounter = 0;

  constructor(roomCode: string, roomName: string, transport: RoomTransportCallbacks) {
    this.roomCode = roomCode;
    this.roomName = sanitizeText(roomName, 36) || `Courtroom ${roomCode}`;
    this.transport = transport;
    this.wallPictures = pickRandomWallPictures(getBundledWallPictures(), 3);
    this.tickTimer = setInterval(() => this.tick(), 50);
  }

  public dispose(): void {
    clearInterval(this.tickTimer);
  }

  private pickNonSpectatorJoinRole(): CourtRole {
    const counts = { witness: 0, lawyer_plaintiff: 0, lawyer_defendant: 0 };
    for (const p of this.players.values()) {
      if (p.role === 'witness') counts.witness++;
      else if (p.role === 'lawyer_plaintiff') counts.lawyer_plaintiff++;
      else if (p.role === 'lawyer_defendant') counts.lawyer_defendant++;
    }
    const entries: Array<[CourtRole, number]> = [
      ['witness', counts.witness],
      ['lawyer_plaintiff', counts.lawyer_plaintiff],
      ['lawyer_defendant', counts.lawyer_defendant],
    ];
    entries.sort((a, b) => a[1] - b[1]);
    const min = entries[0][1];
    const tied = entries.filter((e) => e[1] === min).map((e) => e[0]);
    return tied[Math.floor(Math.random() * tied.length)];
  }

  public addPlayer(id: string, rawName: string): PlayerState {
    if (!this.lobbyStarted && this.players.size > 0) {
      let clearedAny = false;
      for (const [pid, p] of this.players.entries()) {
        if (p.ownerId && p.ownerId !== p.id) {
          this.players.delete(pid);
          clearedAny = true;
        }
      }
      if (clearedAny) {
        this.broadcastSnapshot();
      }
    }

    const cleanName = sanitizeText(rawName, 24) || `Citizen ${Math.floor(Math.random() * 900 + 100)}`;
    const isFirst = this.players.size === 0;
    const role: CourtRole = isFirst ? 'judge' : this.pickNonSpectatorJoinRole();

    let placement = resolveRolePlacement(role, id, this.players.values());
    if (this.concertArena?.active) {
      const occupied = new Set(
        Array.from(this.players.values())
          .map((p) => p.seatedSeatId)
          .filter((sid): sid is string => Boolean(sid))
      );
      const freeSeat =
        CONCERT_ARENA_SEATS.find((s) => !occupied.has(s.id)) ??
        CONCERT_ARENA_SEATS[this.players.size % CONCERT_ARENA_SEATS.length];
      this.savedPreConcert.set(id, {
        role,
        witnessSide:
          role === 'lawyer_plaintiff' ? 'plaintiff' : role === 'lawyer_defendant' ? 'defendant' : 'neutral',
        seatedSeatId: placement.seatId,
        x: placement.x,
        y: placement.y,
        z: placement.z,
        yaw: placement.yaw,
        canWalk: false,
        magnetSuspended: false,
      });
      placement = {
        seatId: freeSeat.id,
        x: freeSeat.x,
        y: freeSeat.y,
        z: freeSeat.z,
        yaw: freeSeat.yaw,
      };
    }

    const player: PlayerState = {
      id,
      ownerId: id,
      name: cleanName,
      role,
      witnessSide: role === 'lawyer_plaintiff' ? 'plaintiff' : role === 'lawyer_defendant' ? 'defendant' : 'neutral',
      x: placement.x,
      y: placement.y,
      z: placement.z,
      yaw: placement.yaw,
      vy: 0,
      isMoving: false,
      isSprinting: false,
      seatedSeatId: placement.seatId,
      heldPropId: null,
      isRagdoll: false,
      ragdollUntil: 0,
      ragdollVx: 0,
      ragdollVz: 0,
      eliminatedUntil: 0,
      mutedByJudge: false,
      isSpeaking: false,
      speechLevel: 0,
      outfitColor: OUTFIT_PALETTE[this.players.size % OUTFIT_PALETTE.length],
      wins: 0,
      losses: 0,
      guiltyCount: 0,
      lastSpeechText: null,
      lastSpeechUntil: 0,
      dynamiteCooldownUntil: 0,
      molotovCooldownUntil: 0,
      canWalk: false,
      activeEmote: null,
      emoteUntil: 0,
      skin: { gender: 'boy', hairColor: 'brown', furry: false },
      megaphoneActive: false,
      magnetSuspended: false,
      joinedAt: Date.now(),
    };

    this.players.set(id, player);
    if (!this.hostId) this.hostId = id;
    if (!this.judgeId && !this.lobbyStarted) this.judgeId = id;

    this.transport.sendTo(id, {
      type: 'welcome',
      playerId: id,
      snapshot: this.buildSnapshot(),
    });
    this.transport.broadcastExcept(id, { type: 'player:joined', player });
    this.pushFeed({
      id: makeId('msg'),
      senderName: 'Court Clerk',
      senderRole: 'system',
      text: `${player.name} joined as ${role.replace('_', ' ')}.`,
      kind: 'system',
      timestamp: Date.now(),
    });
    return player;
  }

  public removePlayer(id: string): void {
    const player = this.players.get(id);
    if (!player) return;
    this.controlledBySender.delete(id);
    const ownedIds = new Set<string>([id]);
    for (const [pid, p] of this.players.entries()) {
      if (p.ownerId === id) ownedIds.add(pid);
    }
    for (const pid of ownedIds) {
      const op = this.players.get(pid);
      if (op?.heldPropId) {
        const prop = this.props.get(op.heldPropId);
        if (prop) prop.heldById = null;
      }
      this.players.delete(pid);
    }
    if (this.lieDetector && ownedIds.has(this.lieDetector.targetId)) {
      this.lieDetector = null;
      this.lieDetectorPending = null;
    }
    if (
      this.bribe &&
      (ownedIds.has(this.bribe.targetId) || ownedIds.has(this.bribe.judgeId))
    ) {
      this.bribe = null;
      this.fire = null;
      this.paparazzi = null;
      this.judgeWalkGoal = null;
    }
    if (this.players.size === 0) return;

    if (this.hostId && ownedIds.has(this.hostId)) {
      this.hostId = this.players.keys().next().value ?? null;
    }
    if (this.judgeId && ownedIds.has(this.judgeId)) {
      if (!this.lobbyStarted || this.activeLawsuit) {
        const remaining = Array.from(this.players.values());
        const preferred = this.activeLawsuit
          ? remaining.filter(
              (p) => p.id !== this.activeLawsuit!.plaintiffId && p.id !== this.activeLawsuit!.defendantId
            )
          : remaining;
        const pool = preferred.length > 0 ? preferred : remaining;
        const nextJudge = pool[Math.floor(Math.random() * pool.length)] ?? null;
        this.judgeId = nextJudge ? nextJudge.id : null;
        if (nextJudge) {
          nextJudge.role = 'judge';
          nextJudge.canWalk = false;
          nextJudge.magnetSuspended = false;
          this.movePlayerToRoleSpot(nextJudge, 'judge');
        }
      } else {
        this.judgeId = null;
      }
    }
    if (this.players.size < 3 && !this.activeLawsuit) {
      this.lobbyStarted = false;
      this.suerId = null;
      if (!this.judgeId) {
        const first = this.players.values().next().value as PlayerState | undefined;
        if (first) {
          this.judgeId = first.id;
          first.role = 'judge';
          first.canWalk = false;
          first.magnetSuspended = false;
          this.movePlayerToRoleSpot(first, 'judge');
        }
      }
    } else if (this.suerId && ownedIds.has(this.suerId)) {
      const nextSuer = this.pickNextSuer();
      this.suerId = nextSuer?.id ?? null;
      if (nextSuer) {
        nextSuer.role = 'plaintiff';
        nextSuer.magnetSuspended = false;
        this.movePlayerToRoleSpot(nextSuer, 'plaintiff');
      }
    }
    if (this.concertArena?.active) {
      if (this.judgeId) {
        const currentJudge = this.players.get(this.judgeId);
        if (currentJudge) {
          this.concertArena.judgeId = currentJudge.id;
          this.concertArena.judgeName = currentJudge.name;
        }
      } else {
        const first = this.players.values().next().value as PlayerState | undefined;
        if (first) {
          this.judgeId = first.id;
          first.role = 'judge';
          this.concertArena.judgeId = first.id;
          this.concertArena.judgeName = first.name;
        }
      }
    }
    this.transport.broadcast({
      type: 'player:left',
      playerId: id,
      newJudgeId: this.judgeId,
      newHostId: this.hostId,
    });
    this.broadcastSnapshot();
    this.pushFeed({
      id: makeId('msg'),
      senderName: 'Court Clerk',
      senderRole: 'system',
      text: `${player.name} left the courtroom.`,
      kind: 'system',
      timestamp: Date.now(),
    });
  }

  public handleMessage(senderId: string, msg: ClientMessage): void {
    const activeId = this.controlledBySender.get(senderId) ?? senderId;
    const player = this.players.get(activeId) ?? this.players.get(senderId);
    if (!player) return;

    switch (msg.type) {
      case 'local:add': {
        const hasRemoteHumans = Array.from(this.players.values()).some(
          (p) => (p.ownerId ?? p.id) !== senderId
        );
        if (hasRemoteHumans) {
          this.transport.sendTo(senderId, {
            type: 'error',
            message: 'Solo local players can only be added when you are alone in the room.',
          });
          return;
        }
        if (this.players.size >= 8) {
          this.transport.sendTo(senderId, { type: 'error', message: 'Maximum 8 local players in court.' });
          return;
        }
        const RANDOM_LOCAL_NAMES = [
          'Alex', 'Jamie', 'Sam', 'Riley', 'Casey', 'Jordan', 'Morgan', 'Taylor',
          'Quinn', 'Drew', 'Parker', 'Rowan', 'Charlie', 'Avery', 'Frankie', 'Jules',
          'Scout', 'Sky', 'Max', 'Leo', 'Kai', 'Milo', 'Ezra', 'Remy',
        ];
        const usedNames = new Set(Array.from(this.players.values()).map((p) => p.name.toLowerCase()));
        const freeNames = RANDOM_LOCAL_NAMES.filter((n) => !usedNames.has(n.toLowerCase()));
        const pickedName =
          freeNames.length > 0
            ? freeNames[Math.floor(Math.random() * freeNames.length)]
            : `Citizen ${Math.floor(Math.random() * 900 + 100)}`;
        const role: CourtRole =
          !this.lobbyStarted && !this.judgeId ? 'judge' : this.pickNonSpectatorJoinRole();
        const localId = makeId('loc');
        let placement = resolveRolePlacement(role, localId, this.players.values());
        if (this.concertArena?.active) {
          const occupied = new Set(
            Array.from(this.players.values())
              .map((p) => p.seatedSeatId)
              .filter((sid): sid is string => Boolean(sid))
          );
          const freeSeat =
            CONCERT_ARENA_SEATS.find((s) => !occupied.has(s.id)) ??
            CONCERT_ARENA_SEATS[this.players.size % CONCERT_ARENA_SEATS.length];
          this.savedPreConcert.set(localId, {
            role,
            witnessSide:
              role === 'lawyer_plaintiff' ? 'plaintiff' : role === 'lawyer_defendant' ? 'defendant' : 'neutral',
            seatedSeatId: placement.seatId,
            x: placement.x,
            y: placement.y,
            z: placement.z,
            yaw: placement.yaw,
            canWalk: false,
            magnetSuspended: false,
          });
          placement = {
            seatId: freeSeat.id,
            x: freeSeat.x,
            y: freeSeat.y,
            z: freeSeat.z,
            yaw: freeSeat.yaw,
          };
        }
        const botPlayer: PlayerState = {
          id: localId,
          ownerId: senderId,
          name: pickedName,
          role,
          witnessSide:
            role === 'lawyer_plaintiff' ? 'plaintiff' : role === 'lawyer_defendant' ? 'defendant' : 'neutral',
          x: placement.x,
          y: placement.y,
          z: placement.z,
          yaw: placement.yaw,
          vy: 0,
          isMoving: false,
          isSprinting: false,
          seatedSeatId: placement.seatId,
          heldPropId: null,
          isRagdoll: false,
          ragdollUntil: 0,
          ragdollVx: 0,
          ragdollVz: 0,
          eliminatedUntil: 0,
          mutedByJudge: false,
          isSpeaking: false,
          speechLevel: 0,
          outfitColor: OUTFIT_PALETTE[this.players.size % OUTFIT_PALETTE.length],
          wins: 0,
          losses: 0,
          guiltyCount: 0,
          lastSpeechText: null,
          lastSpeechUntil: 0,
          dynamiteCooldownUntil: 0,
          molotovCooldownUntil: 0,
          canWalk: false,
          activeEmote: null,
          emoteUntil: 0,
          skin: { gender: 'boy', hairColor: 'brown', furry: false },
          megaphoneActive: false,
          magnetSuspended: false,
          joinedAt: Date.now(),
        };
        this.players.set(localId, botPlayer);
        this.transport.broadcast({ type: 'player:joined', player: botPlayer });
        this.pushFeed({
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: `${botPlayer.name} added (${this.players.size} local players · Solo audio muted).`,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'local:switch': {
        const target = this.players.get(msg.targetId);
        if (!target || (target.ownerId ?? target.id) !== senderId) return;
        this.controlledBySender.set(senderId, target.id);
        this.transport.sendTo(senderId, { type: 'local:switched', playerId: target.id });
        return;
      }

      case 'lobby:start': {
        if (player.id !== this.hostId && senderId !== this.hostId) {
          this.transport.sendTo(senderId, { type: 'error', message: 'Only the host can start the court.' });
          return;
        }
        if (this.players.size < 3) {
          this.transport.sendTo(senderId, {
            type: 'error',
            message: `Need at least 3 players to start (${this.players.size}/3).`,
          });
          return;
        }
        this.lobbyStarted = true;
        this.activeLawsuit = null;
        this.objections = [];
        this.lieDetector = null;
        this.lieDetectorPending = null;
        this.bribe = null;
        this.fire = null;
        this.paparazzi = null;
        this.boombox = null;
        this.smokeBomb = null;
        this.concertArena = null;
        this.savedPreConcert.clear();
        this.judgeWalkGoal = null;
        this.judgeId = null;

        // 1. Pick ONE random player as the Suer FIRST so they can sue anyone except themselves!
        const allPlayers = Array.from(this.players.values());
        const suer = allPlayers[Math.floor(Math.random() * allPlayers.length)] ?? null;
        this.suerId = suer ? suer.id : null;

        for (const p of allPlayers) {
          p.canWalk = false;
          p.magnetSuspended = false;
          p.needsRoleChoice = false;
          p.seatedSeatId = null;
          if (suer && p.id === suer.id) {
            p.role = 'plaintiff';
            p.witnessSide = 'plaintiff';
          } else {
            p.role = 'witness';
            p.witnessSide = 'neutral';
          }
        }
        for (const p of allPlayers) {
          this.movePlayerToRoleSpot(p, p.role);
        }

        this.pushFeed({
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: suer
            ? `Court is in session! ${suer.name} was chosen as the Suer — pick anyone to sue! Judge & court roles will be assigned once the lawsuit is filed.`
            : 'Court is now in session!',
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'room:pickMidJoinRole': {
        if (!this.lobbyStarted) return;
        const choice = msg.role === 'judge' ? 'judge' : 'witness';
        player.needsRoleChoice = false;
        if (choice === 'judge') {
          const prevJudge = this.judgeId ? this.players.get(this.judgeId) : null;
          if (prevJudge && prevJudge.id !== player.id) {
            prevJudge.role = 'witness';
            prevJudge.canWalk = false;
            prevJudge.needsRoleChoice = false;
            this.movePlayerToRoleSpot(prevJudge, 'witness');
          }
          this.judgeId = player.id;
          player.role = 'judge';
          player.canWalk = false;
          this.movePlayerToRoleSpot(player, 'judge');
          if (this.suerId === player.id) {
            const nextSuer = this.pickNextSuer();
            this.suerId = nextSuer?.id ?? null;
            if (nextSuer) {
              nextSuer.role = 'plaintiff';
              nextSuer.canWalk = false;
              nextSuer.needsRoleChoice = false;
              this.movePlayerToRoleSpot(nextSuer, 'plaintiff');
            }
          }
          this.pushFeed({
            id: makeId('msg'),
            senderName: 'Court Clerk',
            senderRole: 'system',
            text: `${player.name} joined mid-session and took the bench as Judge!`,
            kind: 'system',
            timestamp: Date.now(),
          });
        } else {
          if (this.judgeId === player.id) {
            const replacement = Array.from(this.players.values()).find((p) => p.id !== player.id);
            if (replacement) {
              replacement.role = 'judge';
              replacement.canWalk = false;
              replacement.needsRoleChoice = false;
              this.judgeId = replacement.id;
              this.movePlayerToRoleSpot(replacement, 'judge');
            }
          }
          player.role = 'witness';
          player.witnessSide = 'neutral';
          player.canWalk = false;
          this.movePlayerToRoleSpot(player, 'witness');
          this.pushFeed({
            id: makeId('msg'),
            senderName: 'Court Clerk',
            senderRole: 'system',
            text: `${player.name} joined mid-session as a Witness.`,
            kind: 'system',
            timestamp: Date.now(),
          });
        }
        this.broadcastSnapshot();
        return;
      }

      case 'role:choose': {
        const lawsuit = this.activeLawsuit;
        if (!lawsuit) return;
        if (
          player.id === this.judgeId ||
          player.id === lawsuit.plaintiffId ||
          player.id === lawsuit.defendantId
        ) {
          player.needsRoleChoice = false;
          return;
        }
        const chosenRole: CourtRole =
          msg.role === 'lawyer_plaintiff' || msg.role === 'lawyer_defendant'
            ? msg.role
            : 'witness';
        player.role = chosenRole;
        player.witnessSide =
          chosenRole === 'lawyer_plaintiff'
            ? 'plaintiff'
            : chosenRole === 'lawyer_defendant'
              ? 'defendant'
              : 'neutral';
        player.needsRoleChoice = false;
        player.canWalk = false;
        player.magnetSuspended = false;
        player.seatedSeatId = null;
        this.movePlayerToRoleSpot(player, chosenRole);

        const feedText =
          chosenRole === 'lawyer_plaintiff'
            ? `${player.name} chose to be a Lawyer for ${lawsuit.plaintiffName}${player.seatedSeatId ? '' : ' (standing nearby)'}.`
            : chosenRole === 'lawyer_defendant'
              ? `${player.name} chose to be a Lawyer for ${lawsuit.defendantName}${player.seatedSeatId ? '' : ' (standing nearby)'}.`
              : `${player.name} chose to be a Witness.`;
        this.pushFeed({
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: feedText,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'player:move': {
        if (player.eliminatedUntil > Date.now()) return;
        player.yaw = Number.isFinite(msg.yaw) ? msg.yaw : player.yaw;

        if (player.canWalk && !player.isRagdoll && !player.magnetSuspended) {
          const inArena = Boolean(this.concertArena?.active);
          const bounds = inArena ? CONCERT_ARENA_BOUNDS : COURTROOM_BOUNDS;
          player.x = clamp(Number.isFinite(msg.x) ? msg.x : player.x, bounds.minX + 0.45, bounds.maxX - 0.45);
          player.z = clamp(Number.isFinite(msg.z) ? msg.z : player.z, bounds.minZ + 0.45, bounds.maxZ - 0.45);
          player.y = inArena ? getConcertArenaFloorY(player.x, player.z) : 0;
          player.seatedSeatId = null;
          player.isMoving = Boolean(msg.isMoving);
          player.isSprinting = Boolean(msg.isSprinting);
        } else {
          player.isMoving = false;
          player.isSprinting = false;
          player.vy = 0;
        }

        if (player.heldPropId) {
          const prop = this.props.get(player.heldPropId);
          if (prop && prop.heldById === player.id) {
            prop.x = player.x + Math.sin(player.yaw) * 0.62;
            prop.y = player.y + 1.25;
            prop.z = player.z + Math.cos(player.yaw) * 0.62;
            prop.vx = prop.vy = prop.vz = 0;
          }
        }

        this.transport.broadcastExcept(senderId, {
          type: 'player:moved',
          id: player.id,
          x: player.x,
          y: player.y,
          z: player.z,
          yaw: player.yaw,
          vy: 0,
          isMoving: player.isMoving,
          isSprinting: player.isSprinting,
        });
        return;
      }

      case 'player:role':
        this.changePlayerRole(player, msg.role, msg.witnessSide);
        return;

      case 'player:sit': {
        // Players stay fixed at their role location; ignore manual walking/unseating.
        return;
      }

      case 'player:speech': {
        const text = sanitizeText(msg.text, 180);
        if (!text) return;
        if (player.mutedByJudge && player.id !== this.judgeId) {
          this.transport.sendTo(senderId, { type: 'error', message: 'The Judge has silenced your speaking permission.' });
          return;
        }
        player.lastSpeechText = text;
        player.lastSpeechUntil = Date.now() + 5500;
        this.transport.broadcast({ type: 'player:updated', player });
        this.pushFeed({
          id: makeId('msg'),
          senderName: player.name,
          senderRole: player.role,
          text,
          kind: 'speech',
          timestamp: Date.now(),
        });
        return;
      }

      case 'player:voiceState': {
        player.isSpeaking = Boolean(msg.isSpeaking) && !player.mutedByJudge;
        player.speechLevel = clamp(Number(msg.speechLevel) || 0, 0, 1);
        this.transport.broadcast({ type: 'player:updated', player });
        return;
      }

      case 'lawsuit:file': {
        if (this.concertArena?.active) {
          this.transport.sendTo(senderId, {
            type: 'error',
            message: 'Return to the Courtroom before filing a lawsuit.',
          });
          return;
        }
        if (this.players.size < 3) {
          this.transport.sendTo(senderId, {
            type: 'error',
            message: `Need at least 3 players in court to start a lawsuit (${this.players.size}/3).`,
          });
          return;
        }
        if (!this.lobbyStarted) {
          this.transport.sendTo(senderId, {
            type: 'error',
            message: 'Wait for the host to start the court before filing a lawsuit.',
          });
          return;
        }
        if (this.activeLawsuit) {
          this.transport.sendTo(senderId, {
            type: 'error',
            message: 'Finish the current trial before choosing the next lawsuit.',
          });
          return;
        }
        if (this.suerId && this.suerId !== player.id) {
          const suer = this.players.get(this.suerId);
          this.transport.sendTo(senderId, {
            type: 'error',
            message: `Only ${suer?.name ?? 'the Suer'} can choose the lawsuit right now.`,
          });
          return;
        }
        const accusation = sanitizeText(msg.accusation, 200);
        if (!accusation) return;
        const defendant = this.players.get(msg.defendantId);
        if (!defendant || defendant.id === player.id) return;
        const lawsuit: LawsuitState = {
          id: makeId('case'),
          caseNumber: this.nextCaseNumber++,
          plaintiffId: player.id,
          plaintiffName: player.name,
          defendantId: defendant.id,
          defendantName: defendant.name,
          accusation,
          status: 'active',
          verdict: null,
          calledWitnessId: null,
          evidence: [],
          testimonies: [],
          createdAt: Date.now(),
          concludedAt: null,
        };
        this.activeLawsuit = lawsuit;
        this.suerId = player.id;
        for (const p of this.players.values()) {
          p.canWalk = false;
          p.magnetSuspended = false;
          p.needsRoleChoice = false;
        }
        this.assignLawsuitRoles(lawsuit);
        this.pushFeed({
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: `Case #${lawsuit.caseNumber} filed: ${lawsuit.plaintiffName} vs ${lawsuit.defendantName} — "${lawsuit.accusation}" (Others: pick Witness or Lawyer!)`,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'lawsuit:activateNext': {
        if (player.id !== this.judgeId && player.id !== this.hostId && senderId !== this.hostId) return;
        this.promoteNextLawsuit();
        this.broadcastSnapshot();
        return;
      }

      case 'lawsuit:close': {
        if (player.id !== this.judgeId && player.id !== this.hostId && senderId !== this.hostId) return;
        if (!this.activeLawsuit) return;
        this.activeLawsuit = null;
        this.objections = [];
        this.promoteNextLawsuit();
        this.broadcastSnapshot();
        return;
      }

      case 'evidence:submit': {
        if (!this.activeLawsuit) return;
        const title = sanitizeText(msg.title, 60);
        if (!title) return;
        const description = sanitizeText(msg.description, 180) || 'No further explanation provided.';
        const validKinds: EvidencePropKind[] = [
          'sandwich', 'briefcase', 'mug', 'folder', 'book', 'stamp', 'shoe', 'pitcher',
        ];
        const kind: EvidencePropKind = validKinds.includes(msg.propKind) ? msg.propKind : 'folder';
        const propId = makeId('evp');
        const spawnX = (Math.random() - 0.5) * 2.1;
        const spawnZ = -2.75 + (Math.random() - 0.5) * 1.1;
        const evProp: PhysicsPropState = {
          id: propId,
          kind,
          label: title,
          x: spawnX,
          y: 2.2,
          z: spawnZ,
          qx: 0,
          qy: 0,
          qz: 0,
          qw: 1,
          vx: (Math.random() - 0.5) * 1.2,
          vy: 1.5,
          vz: (Math.random() - 0.5) * 1.2,
          avx: (Math.random() - 0.5) * 3,
          avy: (Math.random() - 0.5) * 3,
          avz: (Math.random() - 0.5) * 3,
          heldById: null,
          knockedOver: false,
          mass: 0.7,
          radius: 0.17,
          halfHeight: 0.12,
          homeX: spawnX,
          homeY: 0.25,
          homeZ: spawnZ,
          canPickUp: true,
          canKnock: true,
        };
        this.props.set(propId, evProp);
        this.transport.broadcast({ type: 'prop:spawned', prop: evProp });

        const item: EvidenceItem = {
          id: makeId('ev'),
          lawsuitId: this.activeLawsuit.id,
          submittedById: player.id,
          submittedByName: player.name,
          title,
          description,
          propKind: kind,
          status: 'pending',
          propId,
          createdAt: Date.now(),
        };
        this.activeLawsuit.evidence.unshift(item);
        this.pushFeed({
          id: makeId('msg'),
          senderName: player.name,
          senderRole: player.role,
          text: `Submitted evidence: "${title}"`,
          kind: 'evidence',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'evidence:review': {
        if (player.id !== this.judgeId || !this.activeLawsuit) return;
        const ev = this.activeLawsuit.evidence.find((e) => e.id === msg.evidenceId);
        if (!ev) return;
        ev.status = msg.status === 'accepted' ? 'accepted' : 'rejected';
        this.broadcastSnapshot();
        return;
      }

      case 'objection:shout': {
        if (player.eliminatedUntil > Date.now()) return;
        const reason = sanitizeText(msg.reason, 120) || 'That seems deeply suspicious!';
        const obj: ObjectionEvent = {
          id: makeId('obj'),
          playerId: player.id,
          playerName: player.name,
          playerRole: player.role,
          reason,
          status: 'pending',
          createdAt: Date.now(),
        };
        this.objections.unshift(obj);
        if (this.objections.length > 16) this.objections.pop();
        player.lastSpeechText = `OBJECTION! ${reason}`;
        player.lastSpeechUntil = Date.now() + 4500;
        this.transport.broadcast({ type: 'player:updated', player });
        this.transport.broadcast({ type: 'effect:objection', objection: obj });
        this.pushFeed({
          id: makeId('msg'),
          senderName: player.name,
          senderRole: player.role,
          text: `OBJECTION: ${reason}`,
          kind: 'objection',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'objection:rule': {
        if (player.id !== this.judgeId) return;
        const obj = this.objections.find((o) => o.id === msg.objectionId);
        if (!obj) return;
        obj.status = msg.status === 'sustained' ? 'sustained' : 'overruled';
        this.transport.broadcast({ type: 'effect:gavel', judgeId: player.id, intensity: 'normal' });
        this.broadcastSnapshot();
        return;
      }

      case 'witness:call': {
        const witness = this.players.get(msg.witnessId);
        if (!witness) return;
        if (witness.id !== this.judgeId && witness.role !== 'plaintiff' && witness.role !== 'defendant') {
          witness.role = 'witness';
        }
        const standSeat = COURTROOM_SEATS.find((s) => s.id === 'witness_stand')!;
        for (const p of this.players.values()) {
          if (p.seatedSeatId === 'witness_stand' && p.id !== witness.id) {
            p.seatedSeatId = null;
            this.movePlayerToRoleSpot(p, 'witness');
          }
        }
        witness.seatedSeatId = standSeat.id;
        witness.x = standSeat.x;
        witness.y = standSeat.y;
        witness.z = standSeat.z;
        witness.yaw = standSeat.yaw;
        if (this.activeLawsuit) this.activeLawsuit.calledWitnessId = witness.id;
        this.transport.broadcast({ type: 'player:updated', player: witness });
        this.transport.broadcast({
          type: 'effect:witnessCalled',
          witnessId: witness.id,
          witnessName: witness.name,
          x: standSeat.x,
          y: standSeat.y,
          z: standSeat.z,
        });
        this.broadcastSnapshot();
        return;
      }

      case 'witness:testify': {
        const text = sanitizeText(msg.text, 220);
        if (!text) return;
        if (msg.side) player.witnessSide = msg.side;
        player.lastSpeechText = text;
        player.lastSpeechUntil = Date.now() + 6500;
        if (this.activeLawsuit) {
          this.activeLawsuit.testimonies.unshift({
            id: makeId('test'),
            witnessId: player.id,
            witnessName: player.name,
            side: player.witnessSide,
            text,
            createdAt: Date.now(),
          });
        }
        this.transport.broadcast({ type: 'player:updated', player });
        this.pushFeed({
          id: makeId('msg'),
          senderName: `${player.name} (Witness)`,
          senderRole: 'witness',
          text,
          kind: 'speech',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'judge:gavel': {
        if (player.id !== this.judgeId) {
          this.transport.sendTo(senderId, { type: 'error', message: 'Only the Judge can use the hammer!' });
          return;
        }
        this.transport.broadcast({
          type: 'effect:gavel',
          judgeId: player.id,
          intensity: msg.intensity === 'heavy' ? 'heavy' : 'normal',
        });
        return;
      }

      case 'judge:orderLock': {
        if (player.id !== this.judgeId) return;
        this.orderLockActive = Boolean(msg.active);
        this.transport.broadcast({ type: 'effect:gavel', judgeId: player.id, intensity: 'heavy' });
        this.broadcastSnapshot();
        return;
      }

      case 'judge:mutePlayer': {
        if (player.id !== this.judgeId) return;
        const target = this.players.get(msg.targetId);
        if (!target || target.id === this.judgeId) return;
        target.mutedByJudge = Boolean(msg.muted);
        if (target.mutedByJudge) target.isSpeaking = false;
        this.transport.broadcast({ type: 'player:updated', player: target });
        return;
      }

      case 'judge:transfer': {
        if (player.id !== this.judgeId) return;
        const target = this.players.get(msg.targetId);
        if (!target || target.id === player.id) return;
        player.role = 'witness';
        player.seatedSeatId = null;
        target.role = 'judge';
        this.judgeId = target.id;
        this.movePlayerToRoleSpot(player, 'witness');
        this.movePlayerToRoleSpot(target, 'judge');
        if (this.suerId === target.id) {
          const nextSuer = this.pickNextSuer();
          this.suerId = nextSuer?.id ?? null;
          if (nextSuer) {
            nextSuer.role = 'plaintiff';
            this.movePlayerToRoleSpot(nextSuer, 'plaintiff');
          }
        }
        this.broadcastSnapshot();
        return;
      }

      case 'judge:clearBlood':
        if (player.id !== this.judgeId && player.id !== this.hostId) return;
        this.transport.broadcast({ type: 'effect:clearBlood' });
        return;

      case 'judge:verdict': {
        if (this.concertArena?.active) {
          this.transport.sendTo(senderId, {
            type: 'error',
            message: 'Return to the Courtroom before declaring a verdict.',
          });
          return;
        }
        if (!this.lobbyStarted || this.players.size < 3) {
          this.transport.sendTo(senderId, {
            type: 'error',
            message: `Need at least 3 players and started court to declare a verdict (${this.players.size}/3).`,
          });
          return;
        }
        if (player.id !== this.judgeId || !this.activeLawsuit) return;
        const lawsuit = this.activeLawsuit;
        const defendant = this.players.get(lawsuit.defendantId);
        const plaintiff = this.players.get(lawsuit.plaintiffId);
        const verdict: 'guilty' | 'not_guilty' = msg.verdict === 'guilty' ? 'guilty' : 'not_guilty';
        lawsuit.verdict = verdict;
        lawsuit.status = 'concluded';
        lawsuit.concludedAt = Date.now();
        const defendantPos = defendant
          ? { x: defendant.x, y: defendant.y + 1.0, z: defendant.z }
          : { x: 3.15, y: 1.0, z: -1.45 };

        let eliminatedUntil = 0;
        let isPaparazzi = false;
        if (verdict === 'guilty') {
          isPaparazzi = Math.random() < 0.1;
          if (isPaparazzi && defendant) {
            const now = Date.now();
            defendant.losses += 1;
            defendant.guiltyCount += 1;
            defendant.canWalk = false;
            defendant.activeEmote = 'cry';
            defendant.emoteUntil = now + 30_500;
            this.transport.broadcast({ type: 'player:updated', player: defendant });
            if (plaintiff) {
              plaintiff.wins += 1;
              this.transport.broadcast({ type: 'player:updated', player: plaintiff });
            }
            const papEvent: PaparazziEventState = {
              active: true,
              targetId: defendant.id,
              targetName: defendant.name,
              x: defendant.x,
              y: defendant.y,
              z: defendant.z,
              startedAt: now,
              durationMs: 30_000,
              booAtMs: 20_000,
              exploded: false,
            };
            this.paparazzi = papEvent;
            this.transport.broadcast({ type: 'effect:paparazziStart', event: papEvent });
          } else {
            if (defendant) {
              eliminatedUntil = Date.now() + 4500;
              defendant.eliminatedUntil = eliminatedUntil;
              defendant.seatedSeatId = null;
              defendant.losses += 1;
              defendant.guiltyCount += 1;
              if (defendant.heldPropId) {
                const held = this.props.get(defendant.heldPropId);
                if (held) held.heldById = null;
                defendant.heldPropId = null;
              }
              defendant.megaphoneActive = false;
              this.transport.broadcast({ type: 'player:updated', player: defendant });
            }
            if (plaintiff) {
              plaintiff.wins += 1;
              this.transport.broadcast({ type: 'player:updated', player: plaintiff });
            }
            for (const prop of this.props.values()) {
              if (prop.heldById) continue;
              const dx = prop.x - defendantPos.x;
              const dz = prop.z - defendantPos.z;
              const dist = Math.hypot(dx, dz);
              if (dist < 6.5) {
                const strength = (1 - dist / 6.5) * 9.5;
                const inv = dist > 0.05 ? 1 / dist : 1;
                prop.vx += (dist > 0.05 ? dx * inv : Math.random() - 0.5) * strength;
                prop.vy += 3.5 + strength * 0.55;
                prop.vz += (dist > 0.05 ? dz * inv : Math.random() - 0.5) * strength;
                prop.avx += (Math.random() - 0.5) * 9;
                prop.avz += (Math.random() - 0.5) * 9;
                if (prop.canKnock) prop.knockedOver = true;
              }
            }
            this.transport.broadcast({
              type: 'effect:paperBurst',
              x: defendantPos.x,
              y: defendantPos.y + 0.5,
              z: defendantPos.z,
            });
          }
        } else {
          if (defendant) {
            defendant.wins += 1;
            defendant.canWalk = true;
            defendant.seatedSeatId = null;
            this.transport.broadcast({ type: 'player:updated', player: defendant });
          }
          for (const p of this.players.values()) {
            if (p.role === 'lawyer_defendant' && p.id !== defendant?.id) {
              p.wins += 1;
              p.canWalk = true;
              p.seatedSeatId = null;
              this.transport.broadcast({ type: 'player:updated', player: p });
            }
          }
          if (plaintiff) {
            plaintiff.losses += 1;
            plaintiff.canWalk = false;
            this.transport.broadcast({ type: 'player:updated', player: plaintiff });
          }
        }

        const record: VerdictRecord = {
          id: makeId('vrd'),
          caseNumber: lawsuit.caseNumber,
          plaintiffName: lawsuit.plaintiffName,
          defendantName: lawsuit.defendantName,
          accusation: lawsuit.accusation,
          verdict,
          judgeName: player.name,
          timestamp: Date.now(),
        };
        this.pastVerdicts.unshift(record);
        if (this.pastVerdicts.length > 30) this.pastVerdicts.pop();
        this.transport.broadcast({
          type: 'effect:verdict',
          record,
          defendantId: lawsuit.defendantId,
          defendantPos,
          eliminatedUntil,
          paparazzi: isPaparazzi,
        });
        this.pushFeed({
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text:
            verdict === 'guilty'
              ? isPaparazzi
                ? `🚨 GUILTY! BOOM — the back doors just burst open and 10 PAPARAZZI are storming ${lawsuit.defendantName}!!`
                : `GUILTY! ${lawsuit.defendantName} has been exploded out of court.`
              : `NOT GUILTY! ${lawsuit.defendantName} & defense lawyers stand up and walk free! ${lawsuit.plaintiffName} stays seated.`,
          kind: 'verdict',
          timestamp: Date.now(),
        });
        const prevPlaintiffId = lawsuit.plaintiffId;
        this.activeLawsuit = null;
        this.objections = [];
        this.lieDetector = null;
        this.lieDetectorPending = null;
        this.bribe = null;
        this.judgeWalkGoal = null;
        this.judgeId = null;

        for (const p of this.players.values()) {
          p.needsRoleChoice = false;
          if (p.magnetSuspended) {
            p.magnetSuspended = false;
            const walksFree =
              verdict === 'not_guilty' &&
              (p.id === defendant?.id || p.role === 'lawyer_defendant');
            if (!walksFree) {
              this.movePlayerToRoleSpot(p, p.role);
            }
          }
        }

        player.role = 'witness';
        player.witnessSide = 'neutral';
        player.canWalk = false;
        player.magnetSuspended = false;
        this.movePlayerToRoleSpot(player, 'witness');

        if (!isPaparazzi && verdict === 'guilty' && defendant && defendant.eliminatedUntil <= Date.now()) {
          defendant.role = 'witness';
          defendant.witnessSide = 'neutral';
          defendant.canWalk = false;
          this.movePlayerToRoleSpot(defendant, 'witness');
        }
        if (plaintiff) {
          plaintiff.role = 'witness';
          plaintiff.witnessSide = 'neutral';
          plaintiff.canWalk = false;
          this.movePlayerToRoleSpot(plaintiff, 'witness');
        }

        const avoidIds = new Set<string>([prevPlaintiffId]);
        if (isPaparazzi && defendant) {
          avoidIds.add(defendant.id);
        }
        if (verdict === 'not_guilty') {
          if (defendant) avoidIds.add(defendant.id);
          for (const p of this.players.values()) {
            if (p.role === 'lawyer_defendant') avoidIds.add(p.id);
          }
        }
        const allCandidates = Array.from(this.players.values());
        const preferred = allCandidates.filter((p) => !avoidIds.has(p.id));
        const fallback = allCandidates.filter(
          (p) =>
            !(
              verdict === 'not_guilty' &&
              ((defendant && p.id === defendant.id) || p.role === 'lawyer_defendant')
            )
        );
        const suerPool = preferred.length > 0 ? preferred : fallback.length > 0 ? fallback : allCandidates;
        const nextSuer = suerPool[Math.floor(Math.random() * suerPool.length)] ?? null;
        if (nextSuer) {
          this.suerId = nextSuer.id;
          nextSuer.role = 'plaintiff';
          nextSuer.witnessSide = 'plaintiff';
          nextSuer.canWalk = false;
          nextSuer.magnetSuspended = false;
          this.movePlayerToRoleSpot(nextSuer, 'plaintiff');
          this.pushFeed({
            id: makeId('msg'),
            senderName: 'Court Clerk',
            senderRole: 'system',
            text: `Next up: ${nextSuer.name} is the Suer — pick anyone to sue!`,
            kind: 'system',
            timestamp: Date.now(),
          });
        }
        this.broadcastSnapshot();
        return;
      }

      case 'player:reenter': {
        player.eliminatedUntil = 0;
        player.magnetSuspended = false;
        if (this.concertArena?.active) {
          const isOnStage =
            (this.concertArena.phase === 'intro' && player.id === this.judgeId) ||
            (this.concertArena.phase === 'performing' && player.id === this.concertArena.performerId);
          if (isOnStage) {
            player.seatedSeatId = null;
            player.canWalk = this.concertArena.phase === 'performing';
            player.x = CONCERT_STAGE_SPOT.x;
            player.y = CONCERT_STAGE_SPOT.y;
            player.z = CONCERT_STAGE_SPOT.z;
            player.yaw = CONCERT_STAGE_SPOT.yaw;
          } else {
            const occupied = new Set(
              Array.from(this.players.values())
                .filter((p) => p.id !== player.id)
                .map((p) => p.seatedSeatId)
                .filter((sid): sid is string => Boolean(sid))
            );
            const seat = CONCERT_ARENA_SEATS.find((s) => !occupied.has(s.id)) ?? CONCERT_ARENA_SEATS[0];
            player.seatedSeatId = seat.id;
            player.canWalk = false;
            player.x = seat.x;
            player.y = seat.y;
            player.z = seat.z;
            player.yaw = seat.yaw;
          }
          this.transport.broadcast({ type: 'player:updated', player });
          return;
        }
        this.movePlayerToRoleSpot(player, player.role);
        return;
      }

      case 'prop:pickup': {
        const prop = this.props.get(msg.propId);
        if (!prop || !prop.canPickUp || prop.kind === 'gavel' || (prop.heldById && prop.heldById !== player.id)) return;
        if (player.heldPropId && player.heldPropId !== prop.id) {
          const prev = this.props.get(player.heldPropId);
          if (prev) prev.heldById = null;
        }
        prop.heldById = player.id;
        prop.knockedOver = false;
        prop.vx = prop.vy = prop.vz = 0;
        player.heldPropId = prop.id;
        this.transport.broadcast({ type: 'player:updated', player });
        return;
      }

      case 'prop:drop': {
        if (!player.heldPropId) return;
        const prop = this.props.get(player.heldPropId);
        if (prop) {
          prop.heldById = null;
          prop.vx = Math.sin(player.yaw) * 1.2;
          prop.vy = 0.5;
          prop.vz = Math.cos(player.yaw) * 1.2;
        }
        player.heldPropId = null;
        player.megaphoneActive = false;
        this.transport.broadcast({ type: 'player:updated', player });
        return;
      }

      case 'prop:throw': {
        if (!player.heldPropId) return;
        const prop = this.props.get(player.heldPropId);
        if (!prop) {
          player.heldPropId = null;
          player.megaphoneActive = false;
          return;
        }
        const dx = Number.isFinite(msg.dirX) ? msg.dirX : Math.sin(player.yaw);
        const dy = Number.isFinite(msg.dirY) ? msg.dirY : 0.25;
        const dz = Number.isFinite(msg.dirZ) ? msg.dirZ : Math.cos(player.yaw);
        const len = Math.hypot(dx, dy, dz) || 1;
        const power = clamp(
          Number(msg.power) ||
            (prop.kind === 'tomato' || prop.kind === 'dynamite' || prop.kind === 'molotov' ? 15.8 : 11.5),
          4,
          20
        );
        prop.heldById = null;
        prop.thrownAt = Date.now();
        prop.thrownById = player.id;
        prop.x = player.x + (dx / len) * 0.72;
        prop.y = player.y + (player.seatedSeatId ? 1.45 : 1.58);
        prop.z = player.z + (dz / len) * 0.72;
        prop.vx = (dx / len) * power;
        prop.vy = (dy / len) * power + 2.3;
        prop.vz = (dz / len) * power;
        prop.avx = (Math.random() - 0.5) * 10;
        prop.avy = (Math.random() - 0.5) * 6;
        prop.avz = (Math.random() - 0.5) * 10;
        if (prop.kind === 'paper_stack') {
          this.transport.broadcast({ type: 'effect:paperBurst', x: prop.x, y: prop.y, z: prop.z });
        }
        player.heldPropId = null;
        player.megaphoneActive = false;
        this.transport.broadcast({ type: 'player:updated', player });
        return;
      }

      case 'item:equip': {
        if (player.eliminatedUntil > Date.now()) return;
        const kind =
          msg.kind === 'dynamite'
            ? 'dynamite'
            : msg.kind === 'molotov'
              ? 'molotov'
              : msg.kind === 'confetti_cannon'
                ? 'confetti_cannon'
                : msg.kind === 'megaphone'
                  ? 'megaphone'
                  : 'tomato';
        const now = Date.now();
        if (kind === 'dynamite') {
          if (player.dynamiteCooldownUntil > now) {
            const secs = Math.ceil((player.dynamiteCooldownUntil - now) / 1000);
            const m = Math.floor(secs / 60);
            const s = secs % 60;
            this.transport.sendTo(senderId, {
              type: 'error',
              message: `Dynamite on cooldown — ${m}:${String(s).padStart(2, '0')} left.`,
            });
            return;
          }
          player.dynamiteCooldownUntil = now + 120_000;
        }
        if (kind === 'molotov') {
          const until = player.molotovCooldownUntil ?? 0;
          if (until > now) {
            const secs = Math.ceil((until - now) / 1000);
            const m = Math.floor(secs / 60);
            const s = secs % 60;
            this.transport.sendTo(senderId, {
              type: 'error',
              message: `Molotov on cooldown — ${m}:${String(s).padStart(2, '0')} left.`,
            });
            return;
          }
          player.molotovCooldownUntil = now + 300_000; // 5-minute cooldown
        }
        if (player.heldPropId) {
          const prev = this.props.get(player.heldPropId);
          if (prev) {
            if (
              prev.kind === 'tomato' ||
              prev.kind === 'dynamite' ||
              prev.kind === 'molotov' ||
              prev.kind === 'confetti_cannon' ||
              prev.kind === 'megaphone'
            ) {
              this.props.delete(prev.id);
              this.transport.broadcast({ type: 'prop:removed', propId: prev.id });
            } else {
              prev.heldById = null;
            }
          }
          player.heldPropId = null;
        }
        player.megaphoneActive = false;
        const propId = makeId(
          kind === 'dynamite'
            ? 'dyn'
            : kind === 'molotov'
              ? 'mol'
              : kind === 'confetti_cannon'
                ? 'cnf'
                : kind === 'megaphone'
                  ? 'meg'
                  : 'tom'
        );
        const prop: PhysicsPropState = {
          id: propId,
          kind,
          label:
            kind === 'dynamite'
              ? 'Dynamite Bundle'
              : kind === 'molotov'
                ? 'Molotov Cocktail'
                : kind === 'confetti_cannon'
                  ? 'Confetti Cannon'
                  : kind === 'megaphone'
                    ? 'Megaphone'
                    : 'Fresh Tomato',
          x: player.x + Math.sin(player.yaw) * 0.62,
          y: player.y + (player.seatedSeatId ? 1.32 : 1.48),
          z: player.z + Math.cos(player.yaw) * 0.62,
          qx: 0,
          qy: 0,
          qz: 0,
          qw: 1,
          vx: 0,
          vy: 0,
          vz: 0,
          avx: 0,
          avy: 0,
          avz: 0,
          heldById: player.id,
          knockedOver: false,
          mass:
            kind === 'dynamite'
              ? 1.1
              : kind === 'molotov'
                ? 0.85
                : kind === 'confetti_cannon'
                  ? 0.75
                  : kind === 'megaphone'
                    ? 0.65
                    : 0.25,
          radius:
            kind === 'dynamite' || kind === 'molotov'
              ? 0.14
              : kind === 'confetti_cannon' || kind === 'megaphone'
                ? 0.15
                : 0.11,
          halfHeight:
            kind === 'dynamite'
              ? 0.14
              : kind === 'molotov'
                ? 0.19
                : kind === 'confetti_cannon' || kind === 'megaphone'
                  ? 0.14
                  : 0.1,
          homeX: player.x,
          homeY: player.y + 1.2,
          homeZ: player.z,
          canPickUp: true,
          canKnock: false,
          thrownAt: 0,
          thrownById: null,
        };
        this.props.set(propId, prop);
        player.heldPropId = propId;
        this.transport.broadcast({ type: 'prop:spawned', prop });
        this.transport.broadcast({ type: 'player:updated', player });
        return;
      }

      case 'item:toggleMegaphone': {
        if (player.eliminatedUntil > Date.now() || !player.heldPropId) return;
        const prop = this.props.get(player.heldPropId);
        if (!prop || prop.kind !== 'megaphone') return;
        player.megaphoneActive = typeof msg.active === 'boolean' ? msg.active : !player.megaphoneActive;
        this.transport.broadcast({ type: 'player:updated', player });
        return;
      }

      case 'item:fireConfetti': {
        if (player.eliminatedUntil > Date.now() || !player.heldPropId) return;
        const prop = this.props.get(player.heldPropId);
        if (!prop || prop.kind !== 'confetti_cannon') return;
        const dx = Number.isFinite(msg.dirX) ? msg.dirX : Math.sin(player.yaw);
        const dy = Number.isFinite(msg.dirY) ? msg.dirY : 0.18;
        const dz = Number.isFinite(msg.dirZ) ? msg.dirZ : Math.cos(player.yaw);
        const len = Math.hypot(dx, dy, dz) || 1;
        const fx = dx / len;
        const fy = dy / len;
        const fz = dz / len;
        this.transport.broadcast({
          type: 'effect:confettiBlast',
          x: player.x + fx * 0.65,
          y: player.y + (player.seatedSeatId ? 1.38 : 1.52) + fy * 0.35,
          z: player.z + fz * 0.65,
          dirX: fx,
          dirY: fy,
          dirZ: fz,
        });
        return;
      }

      case 'lieDetector:start': {
        if (player.id !== this.judgeId) {
          this.transport.sendTo(senderId, { type: 'error', message: 'Only the Judge can run a Lie Detector test.' });
          return;
        }
        const target = this.players.get(msg.targetId);
        if (!target || target.id === player.id) return;

        const placement = computeLieDetectorPlacement(target);
        player.seatedSeatId = null;
        player.canWalk = false;
        player.x = placement.judgeX;
        player.y = placement.judgeY;
        player.z = placement.judgeZ;
        player.yaw = placement.judgeYaw;
        player.isMoving = false;
        player.isSprinting = false;

        this.lieDetectorPending = null;
        this.bribe = null;
        this.judgeWalkGoal = null;
        this.lieDetector = {
          active: true,
          targetId: target.id,
          targetName: target.name,
          x: placement.machineX,
          y: placement.machineY,
          z: placement.machineZ,
          yaw: placement.machineYaw,
          onDesk: placement.onDesk,
          result: null,
          rollId: (this.lieDetector?.rollId ?? 0) + 1,
          testingUntil: 0,
        };
        this.pushFeed({
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text: `Brought out the Lie Detector for ${target.name}!`,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'lieDetector:trigger': {
        if (!this.lieDetector || !this.lieDetector.active) return;
        const now = Date.now();
        if (this.lieDetector.testingUntil > now) return;
        const outcome: 'truth' | 'lie' = Math.random() < 0.5 ? 'truth' : 'lie';
        this.lieDetectorPending = outcome;
        this.lieDetector.result = null;
        this.lieDetector.rollId += 1;
        this.lieDetector.testingUntil = now + 900;
        this.transport.broadcast({
          type: 'effect:lieDetector',
          phase: 'scan',
          x: this.lieDetector.x,
          y: this.lieDetector.y,
          z: this.lieDetector.z,
          targetName: this.lieDetector.targetName,
          rollId: this.lieDetector.rollId,
        });
        this.broadcastSnapshot();
        return;
      }

      case 'lieDetector:dismiss': {
        if (player.id !== this.judgeId) return;
        this.lieDetector = null;
        this.lieDetectorPending = null;
        this.broadcastSnapshot();
        return;
      }

      case 'bribe:start': {
        if (player.id !== this.judgeId) {
          this.transport.sendTo(senderId, { type: 'error', message: 'Only the Judge can ask for a bribe!' });
          return;
        }
        const target = this.players.get(msg.targetId);
        if (!target || target.id === player.id) return;

        this.lieDetector = null;
        this.lieDetectorPending = null;
        const spot = computeBribeSpot(target);
        const now = Date.now();
        const dist = Math.hypot(spot.judgeX - player.x, spot.judgeZ - player.z);
        const durationMs = clamp(Math.round((dist / 3.9) * 1000), 650, 2200);

        player.seatedSeatId = null;
        player.canWalk = false;
        player.isMoving = true;
        player.isSprinting = false;
        this.judgeWalkGoal = {
          judgeId: player.id,
          startX: player.x,
          startY: player.y,
          startZ: player.z,
          goalX: spot.judgeX,
          goalY: spot.judgeY,
          goalZ: spot.judgeZ,
          goalYaw: spot.judgeYaw,
          startedAt: now,
          durationMs,
        };
        this.bribe = {
          active: true,
          targetId: target.id,
          targetName: target.name,
          judgeId: player.id,
          judgeName: player.name,
          startedAt: now,
          amount: null,
          completedAt: null,
          goalX: spot.judgeX,
          goalY: spot.judgeY,
          goalZ: spot.judgeZ,
          goalYaw: spot.judgeYaw,
        };

        this.transport.broadcast({ type: 'player:updated', player });
        this.broadcastSnapshot();
        return;
      }

      case 'bribe:submit': {
        if (!this.bribe || !this.bribe.active || this.bribe.amount !== null) return;
        if (player.id !== this.bribe.targetId) return;
        const rawAmount = Number(msg.amount);
        const amount = clamp(Math.round(Number.isFinite(rawAmount) ? rawAmount : 100), 1, 10_000_000);
        const judge = this.players.get(this.bribe.judgeId);
        const sx = judge ? (judge.x + player.x) * 0.5 : player.x;
        const sy = judge ? Math.max(judge.y, player.y) + 1.2 : player.y + 1.2;
        const sz = judge ? (judge.z + player.z) * 0.5 : player.z;
        const judgeName = judge?.name ?? this.bribe.judgeName;

        this.bribe.amount = amount;
        this.bribe.completedAt = Date.now();
        this.bribe.active = false;

        if (judge) {
          this.startJudgeReturnWalk(judge);
        }

        this.transport.broadcast({
          type: 'effect:bribe',
          targetId: player.id,
          targetName: player.name,
          judgeId: this.bribe.judgeId,
          judgeName,
          amount,
          x: sx,
          y: sy,
          z: sz,
        });
        this.pushFeed({
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: `💰 Someone slipped Judge ${judgeName} a quiet envelope… ($${amount.toLocaleString()})`,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'bribe:cancel': {
        if (!this.bribe) return;
        if (player.id !== this.bribe.targetId && player.id !== this.judgeId) return;
        const judge = this.players.get(this.bribe.judgeId);
        this.bribe = null;
        if (judge) {
          this.startJudgeReturnWalk(judge);
        }
        this.broadcastSnapshot();
        return;
      }

      case 'judge:returnBench': {
        if (player.id !== this.judgeId) return;
        this.lieDetector = null;
        this.lieDetectorPending = null;
        this.bribe = null;
        this.judgeWalkGoal = null;
        player.canWalk = false;
        this.movePlayerToRoleSpot(player, 'judge');
        this.broadcastSnapshot();
        return;
      }

      case 'judge:toggleMagnet': {
        if (player.id !== this.judgeId) {
          this.transport.sendTo(senderId, { type: 'error', message: 'Only the Judge can use the Ceiling Magnet!' });
          return;
        }
        const target = this.players.get(msg.targetId);
        if (!target || target.id === this.judgeId) return;
        if (
          target.role !== 'witness' &&
          target.role !== 'lawyer_plaintiff' &&
          target.role !== 'lawyer_defendant'
        ) {
          this.transport.sendTo(senderId, {
            type: 'error',
            message: 'Ceiling Magnet only works on Lawyers and Witnesses!',
          });
          return;
        }
        target.magnetSuspended = !target.magnetSuspended;
        if (target.magnetSuspended) {
          target.seatedSeatId = null;
          target.canWalk = false;
          target.y = 4.55;
          target.vy = 0;
          target.isMoving = false;
          target.isSprinting = false;
          this.transport.broadcast({ type: 'player:updated', player: target });
          this.transport.broadcast({
            type: 'effect:magnet',
            targetId: target.id,
            active: true,
            x: target.x,
            y: target.y,
            z: target.z,
          });
          this.pushFeed({
            id: makeId('msg'),
            senderName: `Judge ${player.name}`,
            senderRole: 'judge',
            text: `🧲 Zapped ${target.name} onto the Ceiling Magnet!`,
            kind: 'system',
            timestamp: Date.now(),
          });
        } else {
          this.movePlayerToRoleSpot(target, target.role);
          this.transport.broadcast({
            type: 'effect:magnet',
            targetId: target.id,
            active: false,
            x: target.x,
            y: target.y,
            z: target.z,
          });
          this.pushFeed({
            id: makeId('msg'),
            senderName: `Judge ${player.name}`,
            senderRole: 'judge',
            text: `🧲 Released ${target.name} from the Ceiling Magnet.`,
            kind: 'system',
            timestamp: Date.now(),
          });
        }
        this.broadcastSnapshot();
        return;
      }

      case 'judge:toggleBoombox': {
        if (player.id !== this.judgeId) {
          this.transport.sendTo(senderId, { type: 'error', message: 'Only the Judge can blast the BoomBox!' });
          return;
        }
        const nextActive = !this.boombox?.active;
        this.boombox = nextActive
          ? {
              active: true,
              startedAt: Date.now(),
              judgeId: player.id,
              judgeName: player.name,
            }
          : null;
        this.transport.broadcast({ type: 'effect:boombox', boombox: this.boombox });
        this.pushFeed({
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text: nextActive
            ? '📻 Blasted the BOOMBOX on the Judge bench at MAX VOLUME!!'
            : '📻 Turned off the Judge bench Boombox.',
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'judge:fart': {
        if (player.id !== this.judgeId) {
          this.transport.sendTo(senderId, { type: 'error', message: 'Only the Judge can trigger Huge Fart!' });
          return;
        }
        const target = this.players.get(msg.targetId);
        if (!target || target.id === this.judgeId) return;
        target.lastSpeechText = '💨 *PRRRT!!*';
        target.lastSpeechUntil = Date.now() + 2600;
        this.transport.broadcast({ type: 'player:updated', player: target });
        this.transport.broadcast({
          type: 'effect:fart',
          targetId: target.id,
          targetName: target.name,
          x: target.x,
          y: target.y,
          z: target.z,
          yaw: target.yaw,
        });
        this.pushFeed({
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text: `💨 ${target.name} just ripped a BUILDING-SHAKING FART!!`,
          kind: 'system',
          timestamp: Date.now(),
        });
        return;
      }

      case 'judge:smokeBomb': {
        if (player.id !== this.judgeId) {
          this.transport.sendTo(senderId, { type: 'error', message: 'Only the Judge can summon the Smoke Bomb Guy!' });
          return;
        }
        const event: SmokeBombEventState = {
          active: true,
          startedAt: Date.now(),
          detonateAtMs: 1800,
          tripDurationMs: 60000,
          judgeId: player.id,
          judgeName: player.name,
        };
        this.smokeBomb = event;
        this.transport.broadcast({ type: 'effect:smokeBomb', event });
        this.pushFeed({
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text: '💨🤪 A chaotic stranger BURST THROUGH the doors, threw a MYSTERY SMOKE BOMB, went "heheheh", and bolted out! (60s Fever Trip!)',
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'judge:startConcert': {
        if (player.id !== this.judgeId) {
          this.transport.sendTo(senderId, { type: 'error', message: 'Only the Judge can start the Concert Arena!' });
          return;
        }
        if (this.concertArena?.active) return;

        this.savedPreConcert.clear();
        for (const p of this.players.values()) {
          this.savedPreConcert.set(p.id, {
            role: p.role,
            witnessSide: p.witnessSide,
            seatedSeatId: p.seatedSeatId,
            x: p.x,
            y: p.y,
            z: p.z,
            yaw: p.yaw,
            canWalk: p.canWalk,
            magnetSuspended: p.magnetSuspended,
          });
        }

        this.lieDetector = null;
        this.lieDetectorPending = null;
        this.bribe = null;
        this.judgeWalkGoal = null;
        if (this.boombox?.active) {
          this.boombox = null;
          this.transport.broadcast({ type: 'effect:boombox', boombox: null });
        }

        player.seatedSeatId = null;
        player.canWalk = false;
        player.magnetSuspended = false;
        player.eliminatedUntil = 0;
        player.x = CONCERT_STAGE_SPOT.x;
        player.y = CONCERT_STAGE_SPOT.y;
        player.z = CONCERT_STAGE_SPOT.z;
        player.yaw = CONCERT_STAGE_SPOT.yaw;
        player.isMoving = false;
        player.isSprinting = false;
        player.vy = 0;

        const otherIds = Array.from(this.players.keys()).filter((id) => id !== player.id);
        const seatMap = assignClusteredArenaSeats(otherIds);
        for (const pid of otherIds) {
          const op = this.players.get(pid);
          const seat = seatMap.get(pid);
          if (!op || !seat) continue;
          op.seatedSeatId = seat.id;
          op.x = seat.x;
          op.y = seat.y;
          op.z = seat.z;
          op.yaw = seat.yaw;
          op.canWalk = false;
          op.magnetSuspended = false;
          op.eliminatedUntil = 0;
          op.isMoving = false;
          op.isSprinting = false;
          op.vy = 0;
        }

        const concertArena: ConcertArenaState = {
          active: true,
          phase: 'intro',
          startedAt: Date.now(),
          judgeId: player.id,
          judgeName: player.name,
          performerId: null,
          performerName: null,
          songPath: null,
          songTitle: null,
          songStartedAt: 0,
        };
        this.concertArena = concertArena;
        this.transport.broadcast({ type: 'effect:concert', concertArena });
        this.pushFeed({
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text: '🏟️ Teleported everyone to the CONCERT ARENA! Judge has the mic — press START when ready!',
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'judge:concertStartShow':
      case 'judge:concertSkip': {
        if (player.id !== this.judgeId) {
          this.transport.sendTo(senderId, { type: 'error', message: 'Only the Judge controls the Concert Stage!' });
          return;
        }
        if (!this.concertArena?.active) return;

        const keepPerformer =
          msg.type === 'judge:concertSkip' &&
          Boolean(msg.keepPerformer) &&
          this.concertArena.phase === 'performing' &&
          Boolean(this.concertArena.performerId && this.players.has(this.concertArena.performerId));

        let performer: PlayerState | undefined;
        if (keepPerformer && this.concertArena.performerId) {
          performer = this.players.get(this.concertArena.performerId);
        } else {
          const allPlayers = Array.from(this.players.values());
          const nonJudges = allPlayers.filter((p) => p.id !== this.judgeId);
          const basePool = nonJudges.length > 0 ? nonJudges : allPlayers;
          const prevId = this.concertArena.performerId;
          const pool = basePool.length > 1 && prevId ? basePool.filter((p) => p.id !== prevId) : basePool;
          performer = pool[Math.floor(Math.random() * pool.length)];
        }
        if (!performer) return;

        const song = pickRandomSongEntry(getBundledSongs(), this.concertArena.songPath);
        const isFirstStart = msg.type === 'judge:concertStartShow' || this.concertArena.phase === 'intro';

        if (!keepPerformer) {
          performer.seatedSeatId = null;
          performer.canWalk = true;
          performer.magnetSuspended = false;
          performer.eliminatedUntil = 0;
          performer.x = CONCERT_STAGE_SPOT.x;
          performer.y = CONCERT_STAGE_SPOT.y;
          performer.z = CONCERT_STAGE_SPOT.z;
          performer.yaw = CONCERT_STAGE_SPOT.yaw;
          performer.isMoving = false;
          performer.isSprinting = false;
          performer.vy = 0;

          const audienceIds = Array.from(this.players.keys()).filter((id) => id !== performer!.id);
          const seatMap = assignClusteredArenaSeats(audienceIds);
          for (const pid of audienceIds) {
            const ap = this.players.get(pid);
            const seat = seatMap.get(pid);
            if (!ap || !seat) continue;
            ap.seatedSeatId = seat.id;
            ap.x = seat.x;
            ap.y = seat.y;
            ap.z = seat.z;
            ap.yaw = seat.yaw;
            ap.canWalk = false;
            ap.magnetSuspended = false;
            ap.eliminatedUntil = 0;
            ap.isMoving = false;
            ap.isSprinting = false;
            ap.vy = 0;
          }
        }

        const now = Date.now();
        const concertArena: ConcertArenaState = {
          active: true,
          phase: 'performing',
          startedAt: this.concertArena.startedAt,
          judgeId: player.id,
          judgeName: player.name,
          performerId: performer.id,
          performerName: performer.name,
          songPath: song.songPath,
          songTitle: song.songTitle,
          songStartedAt: now,
        };
        this.concertArena = concertArena;
        this.transport.broadcast({ type: 'effect:concert', concertArena });
        this.pushFeed({
          id: makeId('msg'),
          senderName: 'Stage Crew',
          senderRole: 'system',
          text: keepPerformer
            ? `⏭️ Song skipped! Now playing "${song.songTitle}" for ${performer.name}!`
            : isFirstStart
              ? `🎤 SHOWTIME! ${performer.name} is ON STAGE — "${song.songTitle}"! Everyone else take a seat!`
              : `⏭️ NEXT UP! ${performer.name} takes the stage — "${song.songTitle}"!`,
          kind: 'system',
          timestamp: now,
        });
        this.broadcastSnapshot();
        return;
      }

      case 'judge:endConcert': {
        if (player.id !== this.judgeId && player.id !== this.hostId) {
          this.transport.sendTo(senderId, { type: 'error', message: 'Only the Judge can return everyone to Court!' });
          return;
        }
        if (!this.concertArena?.active) return;

        for (const p of this.players.values()) {
          const saved = this.savedPreConcert.get(p.id);
          if (saved) {
            p.role = saved.role;
            p.witnessSide = saved.witnessSide;
            p.seatedSeatId = saved.seatedSeatId;
            p.x = saved.x;
            p.y = saved.y;
            p.z = saved.z;
            p.yaw = saved.yaw;
            p.canWalk = saved.canWalk;
            p.magnetSuspended = saved.magnetSuspended;
            p.isMoving = false;
            p.isSprinting = false;
            p.vy = 0;
          } else {
            p.canWalk = false;
            p.magnetSuspended = false;
            this.movePlayerToRoleSpot(p, p.role);
          }
        }
        this.savedPreConcert.clear();
        this.concertArena = null;
        this.transport.broadcast({ type: 'effect:concert', concertArena: null });
        this.pushFeed({
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text: '🏛️ Concert Arena ended — everyone has returned to the Courtroom!',
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot();
        return;
      }

      case 'player:emote': {
        if (player.eliminatedUntil > Date.now()) return;
        const valid = msg.emote === 'cry' || msg.emote === 'laugh' || msg.emote === 'uwu' ? msg.emote : 'laugh';
        const duration = valid === 'uwu' ? 3200 : 4000;
        const until = Date.now() + duration;
        player.activeEmote = valid;
        player.emoteUntil = until;
        if (valid === 'uwu') {
          player.lastSpeechText = 'UWU! ✨';
          player.lastSpeechUntil = until;
        }
        this.transport.broadcast({ type: 'player:updated', player });
        this.transport.broadcast({ type: 'effect:emote', playerId: player.id, emote: valid, until });
        return;
      }

      case 'player:skin': {
        const gender = msg.skin?.gender === 'girl' ? 'girl' : 'boy';
        const allowedHair = new Set(['grey', 'brown', 'blond', 'orange']);
        const hairColor = allowedHair.has(msg.skin?.hairColor) ? msg.skin.hairColor : 'brown';
        const furry = Boolean(msg.skin?.furry);
        player.skin = { gender, hairColor: furry ? 'brown' : hairColor, furry };
        this.transport.broadcast({ type: 'player:updated', player });
        return;
      }

      case 'prop:knock': {
        const prop = this.props.get(msg.propId);
        if (!prop || !prop.canKnock || prop.heldById) return;
        const dx = Number.isFinite(msg.dirX) ? msg.dirX : Math.sin(player.yaw);
        const dz = Number.isFinite(msg.dirZ) ? msg.dirZ : Math.cos(player.yaw);
        const len = Math.hypot(dx, dz) || 1;
        const power = clamp(Number(msg.power) || 6.8, 2, 13);
        prop.vx += (dx / len) * (power / Math.max(0.6, prop.mass * 0.55));
        prop.vy += 3.2;
        prop.vz += (dz / len) * (power / Math.max(0.6, prop.mass * 0.55));
        prop.avx += (dz / len) * 6.5;
        prop.avz -= (dx / len) * 6.5;
        prop.knockedOver = true;
        if (prop.kind === 'paper_stack') {
          this.transport.broadcast({ type: 'effect:paperBurst', x: prop.x, y: prop.y + 0.35, z: prop.z });
        }
        return;
      }

      case 'prop:resetAll': {
        for (const p of this.players.values()) p.heldPropId = null;
        this.props = createInitialCourtProps();
        this.wallPictures = pickRandomWallPictures(getBundledWallPictures(), 3);
        this.transport.broadcast({ type: 'props:full', props: Array.from(this.props.values()) });
        this.broadcastSnapshot();
        return;
      }

      case 'rtc:offer':
        this.transport.sendTo(msg.targetId, { type: 'rtc:offer', fromId: senderId, sdp: msg.sdp });
        return;
      case 'rtc:answer':
        this.transport.sendTo(msg.targetId, { type: 'rtc:answer', fromId: senderId, sdp: msg.sdp });
        return;
      case 'rtc:ice':
        this.transport.sendTo(msg.targetId, { type: 'rtc:ice', fromId: senderId, candidate: msg.candidate });
        return;
    }
  }

  private changePlayerRole(player: PlayerState, newRole: CourtRole, witnessSide?: WitnessSide): void {
    if (newRole === 'judge') {
      if (this.judgeId && this.judgeId !== player.id) return;
      this.judgeId = player.id;
    } else if (this.judgeId === player.id) {
      const replacement = Array.from(this.players.values()).find((p) => p.id !== player.id);
      if (replacement) {
        replacement.role = 'judge';
        this.judgeId = replacement.id;
        this.transport.broadcast({ type: 'player:updated', player: replacement });
      } else {
        this.judgeId = null;
      }
    }
    player.role = newRole;
    player.needsRoleChoice = false;
    player.canWalk = false;
    player.magnetSuspended = false;
    if (witnessSide) player.witnessSide = witnessSide;
    this.movePlayerToRoleSpot(player, newRole);
    this.broadcastSnapshot();
  }

  private movePlayerToRoleSpot(player: PlayerState, role: CourtRole): void {
    const placement = resolveRolePlacement(role, player.id, this.players.values());
    player.seatedSeatId = placement.seatId;
    player.x = placement.x;
    player.y = placement.y;
    player.z = placement.z;
    player.yaw = placement.yaw;
    player.isMoving = false;
    player.isSprinting = false;
    player.vy = 0;
    this.transport.broadcast({ type: 'player:updated', player });
  }

  private startJudgeReturnWalk(judge: PlayerState): void {
    const placement = resolveRolePlacement('judge', judge.id, this.players.values());
    const dist = Math.hypot(placement.x - judge.x, placement.z - judge.z);
    if (dist < 0.08 && Math.abs(placement.y - judge.y) < 0.08) {
      judge.seatedSeatId = placement.seatId;
      judge.x = placement.x;
      judge.y = placement.y;
      judge.z = placement.z;
      judge.yaw = placement.yaw;
      judge.isMoving = false;
      judge.isSprinting = false;
      judge.canWalk = false;
      this.judgeWalkGoal = null;
      this.transport.broadcast({ type: 'player:updated', player: judge });
      return;
    }
    const now = Date.now();
    const durationMs = clamp(Math.round((dist / 3.9) * 1000), 650, 2200);
    judge.seatedSeatId = null;
    judge.canWalk = false;
    judge.isMoving = true;
    judge.isSprinting = false;
    this.judgeWalkGoal = {
      judgeId: judge.id,
      startX: judge.x,
      startY: judge.y,
      startZ: judge.z,
      goalX: placement.x,
      goalY: placement.y,
      goalZ: placement.z,
      goalYaw: placement.yaw,
      startedAt: now,
      durationMs,
      seatId: placement.seatId,
    };
    this.transport.broadcast({ type: 'player:updated', player: judge });
  }

  private pickNextSuer(excludeId?: string, randomPick = false): PlayerState | null {
    const candidates = Array.from(this.players.values()).filter((p) => p.id !== this.judgeId);
    if (candidates.length === 0) return null;
    if (randomPick) {
      const pool = excludeId ? candidates.filter((p) => p.id !== excludeId) : candidates;
      const list = pool.length > 0 ? pool : candidates;
      return list[Math.floor(Math.random() * list.length)];
    }
    if (!excludeId) return candidates[0];
    const idx = candidates.findIndex((p) => p.id === excludeId);
    return candidates[(idx + 1) % candidates.length];
  }

  private assignLawsuitRoles(lawsuit: LawsuitState): void {
    this.judgeId = null;
    const allPlayers = Array.from(this.players.values());
    for (const pl of allPlayers) {
      pl.seatedSeatId = null;
      pl.canWalk = false;
      pl.magnetSuspended = false;
      pl.eliminatedUntil = 0;
      pl.witnessSide = 'neutral';
      pl.needsRoleChoice = false;
    }

    const p = this.players.get(lawsuit.plaintiffId);
    const d = this.players.get(lawsuit.defendantId);
    if (p) {
      p.role = 'plaintiff';
      p.witnessSide = 'plaintiff';
      this.movePlayerToRoleSpot(p, 'plaintiff');
    }
    if (d) {
      d.role = 'defendant';
      d.witnessSide = 'defendant';
      this.movePlayerToRoleSpot(d, 'defendant');
    }

    const others = allPlayers.filter((pl) => pl.id !== p?.id && pl.id !== d?.id);
    if (others.length > 0) {
      const jIdx = Math.floor(Math.random() * others.length);
      const chosenJudge = others.splice(jIdx, 1)[0];
      this.judgeId = chosenJudge.id;
      chosenJudge.role = 'judge';
      this.movePlayerToRoleSpot(chosenJudge, 'judge');
    }

    for (const extra of others) {
      extra.role = 'witness';
      extra.witnessSide = 'neutral';
      extra.needsRoleChoice = true;
      extra.canWalk = false;
      this.movePlayerToRoleSpot(extra, 'witness');
    }
  }

  private promoteNextLawsuit(): void {
    if (this.activeLawsuit || this.lawsuitQueue.length === 0) return;
    const next = this.lawsuitQueue.shift()!;
    next.status = 'active';
    this.activeLawsuit = next;
    this.assignLawsuitRoles(next);
  }

  private pushFeed(item: ChatFeedItem): void {
    this.feed.unshift(item);
    if (this.feed.length > 60) this.feed.pop();
    this.transport.broadcast({ type: 'feed:item', item });
  }

  private buildSnapshot(): RoomSnapshot {
    return {
      roomCode: this.roomCode,
      roomName: this.roomName,
      hostId: this.hostId,
      judgeId: this.judgeId,
      lobbyStarted: this.lobbyStarted,
      suerId: this.suerId,
      orderLockActive: this.orderLockActive,
      players: Array.from(this.players.values()),
      activeLawsuit: this.activeLawsuit,
      lawsuitQueue: this.lawsuitQueue,
      pastVerdicts: this.pastVerdicts,
      objections: this.objections,
      props: Array.from(this.props.values()),
      feed: this.feed,
      lieDetector: this.lieDetector,
      bribe: this.bribe,
      fire: this.fire,
      paparazzi: this.paparazzi,
      boombox: this.boombox,
      smokeBomb: this.smokeBomb,
      concertArena: this.concertArena,
      wallPictures: this.wallPictures,
      serverTime: Date.now(),
    };
  }

  private broadcastSnapshot(): void {
    this.transport.broadcast({ type: 'snapshot', snapshot: this.buildSnapshot() });
  }

  private tick(): void {
    const now = Date.now();
    const dt = Math.min(0.08, (now - this.lastTick) / 1000);
    this.lastTick = now;
    this.tickCounter++;

    if (this.fire) {
      const fireEnd =
        this.fire.startedAt +
        this.fire.spreadDurationMs +
        this.fire.holdDurationMs +
        this.fire.fadeDurationMs;
      if (now >= fireEnd) {
        this.fire = null;
        this.broadcastSnapshot();
      }
    }

    if (this.smokeBomb) {
      const smokeEnd =
        this.smokeBomb.startedAt +
        this.smokeBomb.detonateAtMs +
        this.smokeBomb.tripDurationMs;
      if (now >= smokeEnd) {
        this.smokeBomb = null;
        this.broadcastSnapshot();
      }
    }

    if (this.paparazzi) {
      const pap = this.paparazzi;
      const elapsed = now - pap.startedAt;
      if (!pap.exploded && elapsed >= pap.durationMs) {
        pap.exploded = true;
        const target = this.players.get(pap.targetId);
        const bx = target ? target.x : pap.x;
        const by = target ? target.y + 1.0 : pap.y + 1.0;
        const bz = target ? target.z : pap.z;
        const eliminatedUntil = now + 4500;
        if (target) {
          target.eliminatedUntil = eliminatedUntil;
          target.seatedSeatId = null;
          target.activeEmote = null;
          if (target.heldPropId) {
            const held = this.props.get(target.heldPropId);
            if (held) held.heldById = null;
            target.heldPropId = null;
          }
          target.megaphoneActive = false;
          this.transport.broadcast({ type: 'player:updated', player: target });
        }
        for (const prop of this.props.values()) {
          if (prop.heldById) continue;
          const dx = prop.x - bx;
          const dz = prop.z - bz;
          const dist = Math.hypot(dx, dz);
          if (dist < 7.5) {
            const strength = (1 - dist / 7.5) * 11.5;
            const inv = dist > 0.05 ? 1 / dist : 1;
            prop.vx += (dist > 0.05 ? dx * inv : Math.random() - 0.5) * strength;
            prop.vy += 4.2 + strength * 0.65;
            prop.vz += (dist > 0.05 ? dz * inv : Math.random() - 0.5) * strength;
            prop.avx += (Math.random() - 0.5) * 11;
            prop.avz += (Math.random() - 0.5) * 11;
            if (prop.canKnock) prop.knockedOver = true;
          }
        }
        this.transport.broadcast({
          type: 'effect:paparazziExplode',
          targetId: pap.targetId,
          targetName: pap.targetName,
          x: bx,
          y: by,
          z: bz,
          eliminatedUntil,
        });
        this.transport.broadcast({ type: 'effect:paperBurst', x: bx, y: by + 0.6, z: bz });
        this.pushFeed({
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: `😭💥 ${pap.targetName} couldn’t take the booing and EXPLODED IN ANXIETY AND PANIC!`,
          kind: 'verdict',
          timestamp: now,
        });
        this.broadcastSnapshot();
      } else if (elapsed >= pap.durationMs + 4500) {
        this.paparazzi = null;
        this.broadcastSnapshot();
      }
    }

    if (this.judgeWalkGoal) {
      const wg = this.judgeWalkGoal;
      const judge = this.players.get(wg.judgeId);
      if (!judge) {
        this.judgeWalkGoal = null;
      } else {
        const t = clamp((now - wg.startedAt) / wg.durationMs, 0, 1);
        const smooth = t * t * (3 - 2 * t);
        const prevX = judge.x;
        const prevZ = judge.z;
        judge.x = wg.startX + (wg.goalX - wg.startX) * smooth;
        judge.y = wg.startY + (wg.goalY - wg.startY) * smooth;
        judge.z = wg.startZ + (wg.goalZ - wg.startZ) * smooth;
        const dx = judge.x - prevX;
        const dz = judge.z - prevZ;
        if (t < 0.92 && Math.hypot(dx, dz) > 0.005) {
          judge.yaw = Math.atan2(dx, dz);
        } else {
          judge.yaw = wg.goalYaw;
        }
        judge.isMoving = t < 1;
        judge.isSprinting = false;
        this.transport.broadcast({
          type: 'player:moved',
          id: judge.id,
          x: judge.x,
          y: judge.y,
          z: judge.z,
          yaw: judge.yaw,
          vy: 0,
          isMoving: judge.isMoving,
          isSprinting: false,
        });
        if (t >= 1) {
          judge.isMoving = false;
          if (wg.seatId) {
            judge.seatedSeatId = wg.seatId;
          }
          this.judgeWalkGoal = null;
          this.transport.broadcast({ type: 'player:updated', player: judge });
        }
      }
    }

    if (this.lieDetector && this.lieDetector.active && this.lieDetector.testingUntil > 0 && now >= this.lieDetector.testingUntil) {
      const result: 'truth' | 'lie' = this.lieDetectorPending ?? (Math.random() < 0.5 ? 'truth' : 'lie');
      this.lieDetectorPending = null;
      this.lieDetector.testingUntil = 0;
      this.lieDetector.result = result;
      this.transport.broadcast({
        type: 'effect:lieDetector',
        phase: result,
        x: this.lieDetector.x,
        y: this.lieDetector.y,
        z: this.lieDetector.z,
        targetName: this.lieDetector.targetName,
        rollId: this.lieDetector.rollId,
      });
      this.pushFeed({
        id: makeId('msg'),
        senderName: 'Lie Detector',
        senderRole: 'system',
        text: `${this.lieDetector.targetName} result: ${result.toUpperCase()}!`,
        kind: 'system',
        timestamp: now,
      });
      this.broadcastSnapshot();
    }

    for (const player of this.players.values()) {
      if (player.eliminatedUntil > 0 && now >= player.eliminatedUntil) {
        player.eliminatedUntil = 0;
        this.movePlayerToRoleSpot(player, player.role);
      }
      if (player.isRagdoll && now >= player.ragdollUntil) {
        player.isRagdoll = false;
        this.transport.broadcast({ type: 'player:updated', player });
      }
    }

    let anyMoved = false;
    for (const prop of this.props.values()) {
      if (prop.heldById) continue;
      const speedSq = prop.vx * prop.vx + prop.vy * prop.vy + prop.vz * prop.vz;
      const floorY = this.getFloorHeightAt(prop.x, prop.z) + prop.halfHeight;
      if (speedSq > 0.0008 || prop.y > floorY + 0.008 || Math.abs(prop.avx) + Math.abs(prop.avy) + Math.abs(prop.avz) > 0.02) {
        anyMoved = true;
        prop.vy += GRAVITY * dt;
        prop.x += prop.vx * dt;
        prop.y += prop.vy * dt;
        prop.z += prop.vz * dt;
        integrateAngularVelocity(prop, dt);

        const inArena = Boolean(this.concertArena?.active);
        const arenaBounds = inArena ? CONCERT_ARENA_BOUNDS : COURTROOM_BOUNDS;
        const deskY = inArena ? -1 : this.getSurfaceHeightAt(prop.x, prop.z, prop.y);
        const targetY = Math.max(floorY, deskY + prop.halfHeight);
        let hitSurface = false;
        let hitNx = 0;
        let hitNy = 1;
        let hitNz = 0;
        if (prop.y <= targetY) {
          prop.y = targetY;
          hitSurface = true;
          prop.vy = Math.abs(prop.vy) > 1.2 ? -prop.vy * 0.34 : 0;
          prop.vx *= 0.84;
          prop.vz *= 0.84;
          prop.avx *= 0.78;
          prop.avy *= 0.78;
          prop.avz *= 0.78;
        }
        if (prop.x < arenaBounds.minX + prop.radius) {
          prop.x = arenaBounds.minX + prop.radius;
          prop.vx = Math.abs(prop.vx) * 0.48;
          hitSurface = true;
          hitNx = 1; hitNy = 0; hitNz = 0;
        } else if (prop.x > arenaBounds.maxX - prop.radius) {
          prop.x = arenaBounds.maxX - prop.radius;
          prop.vx = -Math.abs(prop.vx) * 0.48;
          hitSurface = true;
          hitNx = -1; hitNy = 0; hitNz = 0;
        }
        if (prop.z < arenaBounds.minZ + prop.radius) {
          prop.z = arenaBounds.minZ + prop.radius;
          prop.vz = Math.abs(prop.vz) * 0.48;
          hitSurface = true;
          hitNx = 0; hitNy = 0; hitNz = 1;
        } else if (prop.z > arenaBounds.maxZ - prop.radius) {
          prop.z = arenaBounds.maxZ - prop.radius;
          prop.vz = -Math.abs(prop.vz) * 0.48;
          hitSurface = true;
          hitNx = 0; hitNy = 0; hitNz = -1;
        }
        const flightMs = prop.thrownAt ? now - prop.thrownAt : 0;
        const isThrownConsumable =
          (prop.kind === 'tomato' || prop.kind === 'dynamite' || prop.kind === 'molotov') &&
          Boolean(prop.thrownAt);
        let hitPlayer: PlayerState | null = null;
        if (speedSq > 16 || (isThrownConsumable && flightMs > 70)) {
          for (const p of this.players.values()) {
            if (p.eliminatedUntil > now) continue;
            if (isThrownConsumable && p.id === prop.thrownById && flightMs < 320) continue;
            if (Math.hypot(p.x - prop.x, p.z - prop.z) < prop.radius + 0.52 && Math.abs(p.y + 0.9 - prop.y) < 1.15) {
              hitPlayer = p;
              break;
            }
          }
        }
        if (isThrownConsumable && (hitSurface || hitPlayer) && flightMs > 65) {
          if (prop.kind === 'tomato') {
            this.props.delete(prop.id);
            this.transport.broadcast({ type: 'prop:removed', propId: prop.id });
            this.transport.broadcast({
              type: 'effect:tomatoSplash',
              x: prop.x,
              y: prop.y,
              z: prop.z,
              nx: hitPlayer ? 0 : hitNx,
              ny: hitPlayer ? 1 : hitNy,
              nz: hitPlayer ? 0 : hitNz,
            });
            if (hitPlayer && !hitPlayer.isRagdoll) {
              hitPlayer.isRagdoll = true;
              hitPlayer.ragdollUntil = now + 750;
              this.transport.broadcast({
                type: 'player:ragdoll',
                id: hitPlayer.id,
                vx: 0,
                vz: 0,
                until: hitPlayer.ragdollUntil,
              });
              this.transport.broadcast({ type: 'player:updated', player: hitPlayer });
            }
            continue;
          }
          if (prop.kind === 'dynamite') {
            const bx = prop.x;
            const by = Math.max(0.15, prop.y);
            const bz = prop.z;
            this.props.delete(prop.id);
            this.transport.broadcast({ type: 'prop:removed', propId: prop.id });
            this.transport.broadcast({ type: 'effect:dynamiteExplosion', x: bx, y: by, z: bz });
            this.transport.broadcast({ type: 'effect:paperBurst', x: bx, y: by + 0.7, z: bz });
            this.transport.broadcast({ type: 'effect:paperBurst', x: bx + 0.6, y: by + 1.1, z: bz - 0.6 });
            for (const other of this.props.values()) {
              if (other.heldById) continue;
              const dx = other.x - bx;
              const dz = other.z - bz;
              const dist = Math.hypot(dx, dz);
              if (dist < 14.0) {
                const strength = (1 - dist / 14.0) * 25.0;
                const inv = dist > 0.05 ? 1 / dist : 1;
                other.vx += (dist > 0.05 ? dx * inv : Math.random() - 0.5) * strength;
                other.vy += 6.5 + strength * 0.85;
                other.vz += (dist > 0.05 ? dz * inv : Math.random() - 0.5) * strength;
                other.avx += (Math.random() - 0.5) * 20;
                other.avz += (Math.random() - 0.5) * 20;
                if (other.canKnock) other.knockedOver = true;
              }
            }
            for (const p of this.players.values()) {
              if (p.eliminatedUntil > now) continue;
              if (Math.hypot(p.x - bx, p.z - bz) < 11.5) {
                p.isRagdoll = true;
                p.ragdollUntil = now + 2200;
                this.transport.broadcast({
                  type: 'player:ragdoll',
                  id: p.id,
                  vx: 0,
                  vz: 0,
                  until: p.ragdollUntil,
                });
                this.transport.broadcast({ type: 'player:updated', player: p });
              }
            }
            continue;
          }
          if (prop.kind === 'molotov') {
            const fx = prop.x;
            const fy = Math.max(0.05, Math.min(prop.y, 1.4));
            const fz = prop.z;
            const thrower = prop.thrownById ? this.players.get(prop.thrownById)?.name : undefined;
            this.props.delete(prop.id);
            this.transport.broadcast({ type: 'prop:removed', propId: prop.id });
            const fire: CourtroomFireState = {
              active: true,
              originX: fx,
              originY: fy,
              originZ: fz,
              startedAt: now,
              spreadDurationMs: 60_000,
              holdDurationMs: 8_000,
              fadeDurationMs: 18_000,
              thrownByName: thrower,
            };
            this.fire = fire;
            this.transport.broadcast({ type: 'effect:molotovFire', fire });
            this.pushFeed({
              id: makeId('msg'),
              senderName: 'Court Clerk',
              senderRole: 'system',
              text: `🔥 ${thrower ? `${thrower} shattered a Molotov!` : 'A Molotov shattered!'} Flames are spreading across the entire courtroom!`,
              kind: 'system',
              timestamp: now,
            });
            this.broadcastSnapshot();
            continue;
          }
        }
        if (hitPlayer && !hitPlayer.isRagdoll && speedSq > 22) {
          hitPlayer.isRagdoll = true;
          hitPlayer.ragdollUntil = now + 1200;
          hitPlayer.ragdollVx = 0;
          hitPlayer.ragdollVz = 0;
          prop.vx *= -0.35;
          prop.vz *= -0.35;
          this.transport.broadcast({
            type: 'player:ragdoll',
            id: hitPlayer.id,
            vx: 0,
            vz: 0,
            until: hitPlayer.ragdollUntil,
          });
          this.transport.broadcast({ type: 'player:updated', player: hitPlayer });
        }
      }
    }

    if (anyMoved || this.tickCounter % 4 === 0) {
      this.transport.broadcast({
        type: 'props:tick',
        props: Array.from(this.props.values()).map((p) => ({
          id: p.id,
          x: Number(p.x.toFixed(3)),
          y: Number(p.y.toFixed(3)),
          z: Number(p.z.toFixed(3)),
          qx: Number(p.qx.toFixed(3)),
          qy: Number(p.qy.toFixed(3)),
          qz: Number(p.qz.toFixed(3)),
          qw: Number(p.qw.toFixed(3)),
          vx: Number(p.vx.toFixed(2)),
          vy: Number(p.vy.toFixed(2)),
          vz: Number(p.vz.toFixed(2)),
          heldById: p.heldById,
          knockedOver: p.knockedOver,
        })),
      });
    }
  }

  private getFloorHeightAt(x: number, z: number): number {
    if (this.concertArena?.active) return getConcertArenaFloorY(x, z);
    if (z < -5.35 && Math.abs(x) < 2.95) return COURTROOM_BOUNDS.daisY;
    if (z < -5.35 && x > -4.6 && x < -2.6) return COURTROOM_BOUNDS.witnessY;
    return 0;
  }

  private getSurfaceHeightAt(x: number, z: number, currentY: number): number {
    if (z > -7.0 && z < -6.15 && Math.abs(x) < 2.2 && currentY > 1.25) return 1.48;
    if (z > -3.05 && z < -2.05 && x > -5.5 && x < -1.6 && currentY > 0.65) return 0.8;
    if (z > -3.05 && z < -2.05 && x > 1.6 && x < 5.5 && currentY > 0.65) return 0.8;
    return -1;
  }
}
