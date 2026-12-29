import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { WebSocket } from 'ws';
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
  type LobbySummary,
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
} from '../src/game/types.ts';
import {
  CONCERT_ARENA_BOUNDS,
  CONCERT_ARENA_SEATS,
  CONCERT_STAGE_SPOT,
  assignClusteredArenaSeats,
  getConcertArenaFloorY,
} from '../src/game/concertArenaLayout.ts';
import { formatSongTitle, PROCEDURAL_CONCERT_TRACKS } from '../src/game/concertTracks.ts';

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

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_IDLE_CLEANUP_MS = 1000 * 60 * 30;
const GRAVITY = -16.5;

interface ConnectedClient {
  id: string;
  controlledPlayerId: string;
  ws: WebSocket;
  roomCode: string | null;
}

interface SavedConcertPlayerState {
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

interface RoomState {
  roomCode: string;
  roomName: string;
  createdAt: number;
  lastActivityAt: number;
  hostId: string | null;
  judgeId: string | null;
  lobbyStarted: boolean;
  suerId: string | null;
  orderLockActive: boolean;
  nextCaseNumber: number;
  clients: Map<string, ConnectedClient>;
  players: Map<string, PlayerState>;
  activeLawsuit: LawsuitState | null;
  lawsuitQueue: LawsuitState[];
  pastVerdicts: VerdictRecord[];
  objections: ObjectionEvent[];
  props: Map<string, PhysicsPropState>;
  feed: ChatFeedItem[];
  lieDetector: LieDetectorState | null;
  lieDetectorPending: 'truth' | 'lie' | null;
  bribe: BribeState | null;
  fire: CourtroomFireState | null;
  paparazzi: PaparazziEventState | null;
  boombox: BoomboxState | null;
  smokeBomb: SmokeBombEventState | null;
  concertArena: ConcertArenaState | null;
  savedPreConcert: Map<string, SavedConcertPlayerState>;
  judgeWalkGoal: {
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
  } | null;
  wallPictures: string[];
}

function listSongsFromDisk(): string[] {
  try {
    const songsDir = path.resolve(process.cwd(), 'songs');
    if (!fs.existsSync(songsDir)) return [];
    return fs
      .readdirSync(songsDir)
      .filter((f) => /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(f) && !f.startsWith('.'))
      .sort()
      .map((f) => `songs/${encodeURIComponent(f)}`);
  } catch {
    return [];
  }
}

function pickRandomConcertSong(excludePath?: string | null): { songPath: string; songTitle: string } {
  const disk = listSongsFromDisk();
  const pool = disk.length > 0 ? disk : PROCEDURAL_CONCERT_TRACKS.map((t) => t.path);
  const filtered = pool.length > 1 && excludePath ? pool.filter((p) => p !== excludePath) : pool;
  const chosen = filtered[Math.floor(Math.random() * filtered.length)] ?? pool[0];
  return {
    songPath: chosen,
    songTitle: formatSongTitle(chosen),
  };
}

function pickRandomWallPicturesFromDisk(count = 3): string[] {
  try {
    const picsDir = path.resolve(process.cwd(), 'pictures');
    if (!fs.existsSync(picsDir)) return [];
    const files = fs
      .readdirSync(picsDir)
      .filter((f) => /\.(png|jpe?g)$/i.test(f) && !f.startsWith('.'))
      .sort()
      .map((f) => `pictures/${encodeURIComponent(f)}`);
    if (files.length === 0) return [];
    const shuffled = [...files];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (shuffled.length >= count) return shuffled.slice(0, count);
    const out: string[] = [];
    for (let i = 0; i < count; i++) out.push(shuffled[i % shuffled.length]);
    return out;
  } catch {
    return [];
  }
}

function makeId(prefix = 'id'): string {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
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

function createInitialProps(): Map<string, PhysicsPropState> {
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

  // Bench legal books & mug (the physical Judge's hammer is fixed to the bench and cannot be picked up)
  add('prop_book_judge', 'book', 'Supreme Rulebook', -0.95, 1.56, -6.62, 0.18, 0.07, 1.1, true, true);
  add('prop_mug_judge', 'mug', 'Judge’s Coffee Mug', 1.12, 1.56, -6.65, 0.09, 0.09, 0.5, true, true);

  // Plaintiff table props (table top y ~ 0.80)
  add('prop_papers_p1', 'paper_stack', 'Plaintiff Briefs', -2.55, 0.88, -2.58, 0.2, 0.08, 0.7, true, true);
  add('prop_briefcase_p', 'briefcase', 'Plaintiff Briefcase', -4.05, 0.96, -2.62, 0.26, 0.16, 1.6, true, true);
  add('prop_mug_p', 'mug', 'Courtroom Coffee', -3.3, 0.89, -2.42, 0.09, 0.09, 0.5, true, true);
  add('prop_sandwich_exhibit', 'sandwich', 'Suspicious Sandwich', -2.95, 0.88, -2.35, 0.14, 0.07, 0.35, true, true);

  // Defendant table props (table top y ~ 0.80)
  add('prop_papers_d1', 'paper_stack', 'Defense Motions', 2.55, 0.88, -2.58, 0.2, 0.08, 0.7, true, true);
  add('prop_briefcase_d', 'briefcase', 'Defense Briefcase', 4.05, 0.96, -2.62, 0.26, 0.16, 1.6, true, true);
  add('prop_pitcher_d', 'pitcher', 'Water Pitcher', 3.25, 0.95, -2.48, 0.12, 0.14, 0.9, true, true);
  add('prop_stamp_d', 'stamp', 'Official Stamp', 2.9, 0.89, -2.35, 0.09, 0.09, 0.45, true, true);

  // Floor knockable wooden chairs & courtroom chaos props
  add('prop_chair_p1', 'chair', 'Wooden Chair', -1.15, 0.44, -1.35, 0.32, 0.44, 2.2, true, true);
  add('prop_chair_d1', 'chair', 'Wooden Chair', 1.15, 0.44, -1.35, 0.32, 0.44, 2.2, true, true);
  add('prop_chair_p2', 'chair', 'Counsel Chair', -6.35, 0.44, -1.8, 0.32, 0.44, 2.2, true, true);
  add('prop_chair_d2', 'chair', 'Counsel Chair', 6.35, 0.44, -1.8, 0.32, 0.44, 2.2, true, true);

  // Decorative knockable props
  add('prop_plant_left', 'plant', 'Courtroom Fern', -7.2, 0.55, -7.8, 0.34, 0.55, 2.6, false, true);
  add('prop_plant_right', 'plant', 'Courtroom Fern', 7.2, 0.55, -7.8, 0.34, 0.55, 2.6, false, true);
  add('prop_trash_left', 'trash_can', 'Trash Can', -6.9, 0.32, 1.6, 0.24, 0.32, 1.2, true, true);
  add('prop_trash_right', 'trash_can', 'Trash Can', 6.9, 0.32, 1.6, 0.24, 0.32, 1.2, true, true);
  add('prop_mic_stand', 'mic_stand', 'Spare Mic Stand', 0, 0.72, -3.55, 0.16, 0.72, 1.4, true, true);
  add('prop_book_floor', 'book', 'Tax Code Vol. IX', 0.55, 0.08, 0.15, 0.2, 0.08, 1.1, true, true);
  add('prop_folder_spare', 'folder', 'Mystery Dossier', -0.65, 0.06, -0.2, 0.18, 0.06, 0.5, true, true);

  return map;
}

export class CourtroomServer {
  private rooms = new Map<string, RoomState>();
  private clients = new Map<string, ConnectedClient>();
  private physicsTimer: ReturnType<typeof setInterval>;
  private lastTickTime = Date.now();
  private tickCounter = 0;

  constructor() {
    this.physicsTimer = setInterval(() => this.tick(), 50); // 20 Hz server physics tick
  }

  public dispose(): void {
    clearInterval(this.physicsTimer);
  }

  public getPublicLobbies(): LobbySummary[] {
    const out: LobbySummary[] = [];
    for (const room of this.rooms.values()) {
      out.push({
        roomCode: room.roomCode,
        roomName: room.roomName,
        playerCount: room.players.size,
        activeCase: room.activeLawsuit
          ? `${room.activeLawsuit.plaintiffName} vs ${room.activeLawsuit.defendantName}`
          : null,
        createdAt: room.createdAt,
      });
    }
    return out.sort((a, b) => b.playerCount - a.playerCount || b.createdAt - a.createdAt);
  }

  public handleConnection(ws: WebSocket): void {
    const id = makeId('p');
    const client: ConnectedClient = {
      id,
      controlledPlayerId: id,
      ws,
      roomCode: null,
    };
    this.clients.set(client.id, client);

    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientMessage;
      } catch {
        this.send(client, { type: 'error', message: 'Invalid message format.' });
        return;
      }
      this.handleMessage(client, msg);
    });

    ws.on('close', () => {
      this.removeClientFromRoom(client);
      this.clients.delete(client.id);
    });

    ws.on('error', () => {
      this.removeClientFromRoom(client);
      this.clients.delete(client.id);
    });
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 40; attempt++) {
      let code = '';
      for (let i = 0; i < 5; i++) {
        code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return makeId('R').slice(-5).toUpperCase();
  }

  private createRoom(roomName: string): RoomState {
    const roomCode = this.generateRoomCode();
    const room: RoomState = {
      roomCode,
      roomName: sanitizeText(roomName, 36) || `Courtroom ${roomCode}`,
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
      hostId: null,
      judgeId: null,
      lobbyStarted: false,
      suerId: null,
      orderLockActive: false,
      nextCaseNumber: 1,
      clients: new Map(),
      players: new Map(),
      activeLawsuit: null,
      lawsuitQueue: [],
      pastVerdicts: [],
      objections: [],
      props: createInitialProps(),
      feed: [],
      lieDetector: null,
      lieDetectorPending: null,
      bribe: null,
      fire: null,
      paparazzi: null,
      boombox: null,
      smokeBomb: null,
      concertArena: null,
      savedPreConcert: new Map(),
      judgeWalkGoal: null,
      wallPictures: pickRandomWallPicturesFromDisk(3),
    };
    this.rooms.set(roomCode, room);
    return room;
  }

  private handleMessage(client: ConnectedClient, msg: ClientMessage): void {
    switch (msg.type) {
      case 'room:create': {
        this.removeClientFromRoom(client);
        const room = this.createRoom(msg.roomName || '');
        this.joinRoom(client, room, msg.playerName);
        return;
      }
      case 'room:join': {
        const code = sanitizeText(msg.roomCode, 10).toUpperCase();
        const room = this.rooms.get(code);
        if (!room) {
          this.send(client, { type: 'error', message: `No courtroom found with code "${code}".` });
          return;
        }
        this.removeClientFromRoom(client);
        this.joinRoom(client, room, msg.playerName);
        return;
      }
      case 'room:leave': {
        this.removeClientFromRoom(client);
        return;
      }
      default:
        break;
    }

    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    if (!room) return;
    const activeId = client.controlledPlayerId || client.id;
    const player = room.players.get(activeId) ?? room.players.get(client.id);
    if (!player) return;
    room.lastActivityAt = Date.now();

    switch (msg.type) {
      case 'local:add': {
        const hasRemoteHumans = Array.from(room.players.values()).some(
          (p) => (p.ownerId ?? p.id) !== client.id
        );
        if (hasRemoteHumans) {
          this.send(client, {
            type: 'error',
            message: 'Solo local players can only be added when you are alone in the room.',
          });
          return;
        }
        if (room.players.size >= 8) {
          this.send(client, { type: 'error', message: 'Maximum 8 local players in court.' });
          return;
        }
        const RANDOM_LOCAL_NAMES = [
          'Alex', 'Jamie', 'Sam', 'Riley', 'Casey', 'Jordan', 'Morgan', 'Taylor',
          'Quinn', 'Drew', 'Parker', 'Rowan', 'Charlie', 'Avery', 'Frankie', 'Jules',
          'Scout', 'Sky', 'Max', 'Leo', 'Kai', 'Milo', 'Ezra', 'Remy',
        ];
        const usedNames = new Set(Array.from(room.players.values()).map((p) => p.name.toLowerCase()));
        const freeNames = RANDOM_LOCAL_NAMES.filter((n) => !usedNames.has(n.toLowerCase()));
        const pickedName =
          freeNames.length > 0
            ? freeNames[Math.floor(Math.random() * freeNames.length)]
            : `Citizen ${Math.floor(Math.random() * 900 + 100)}`;
        const role: CourtRole =
          !room.lobbyStarted && !room.judgeId ? 'judge' : this.pickNonSpectatorJoinRole(room);
        const localId = makeId('loc');
        let placement: { seatId: string | null; x: number; y: number; z: number; yaw: number };
        if (room.concertArena?.active) {
          const occupied = new Set(
            Array.from(room.players.values())
              .map((p) => p.seatedSeatId)
              .filter((sid): sid is string => Boolean(sid)),
          );
          const freeSeat =
            CONCERT_ARENA_SEATS.find((s) => !occupied.has(s.id)) ??
            CONCERT_ARENA_SEATS[room.players.size % CONCERT_ARENA_SEATS.length];
          placement = {
            seatId: freeSeat.id,
            x: freeSeat.x,
            y: freeSeat.y,
            z: freeSeat.z,
            yaw: freeSeat.yaw,
          };
          room.savedPreConcert.set(localId, {
            role,
            witnessSide:
              role === 'lawyer_plaintiff' ? 'plaintiff' : role === 'lawyer_defendant' ? 'defendant' : 'neutral',
            seatedSeatId: resolveRolePlacement(role, localId, room.players.values()).seatId,
            x: resolveRolePlacement(role, localId, room.players.values()).x,
            y: resolveRolePlacement(role, localId, room.players.values()).y,
            z: resolveRolePlacement(role, localId, room.players.values()).z,
            yaw: resolveRolePlacement(role, localId, room.players.values()).yaw,
            canWalk: false,
            magnetSuspended: false,
          });
        } else {
          placement = resolveRolePlacement(role, localId, room.players.values());
        }
        const botPlayer: PlayerState = {
          id: localId,
          ownerId: client.id,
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
          outfitColor: OUTFIT_PALETTE[room.players.size % OUTFIT_PALETTE.length],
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
        room.players.set(localId, botPlayer);
        this.broadcast(room, { type: 'player:joined', player: botPlayer });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: `${botPlayer.name} added (${room.players.size} local players · Solo audio muted).`,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'local:switch': {
        const target = room.players.get(msg.targetId);
        if (!target || (target.ownerId ?? target.id) !== client.id) return;
        client.controlledPlayerId = target.id;
        this.send(client, { type: 'local:switched', playerId: target.id });
        return;
      }

      case 'lobby:start': {
        if (player.id !== room.hostId && client.id !== room.hostId) {
          this.send(client, { type: 'error', message: 'Only the host can start the court.' });
          return;
        }
        if (room.players.size < 3) {
          this.send(client, {
            type: 'error',
            message: `Need at least 3 players to start (${room.players.size}/3).`,
          });
          return;
        }
        room.lobbyStarted = true;
        room.activeLawsuit = null;
        room.objections = [];
        room.lieDetector = null;
        room.lieDetectorPending = null;
        room.bribe = null;
        room.fire = null;
        room.paparazzi = null;
        room.boombox = null;
        room.smokeBomb = null;
        room.concertArena = null;
        room.savedPreConcert.clear();
        room.judgeWalkGoal = null;
        room.judgeId = null;

        // 1. Choose ONE random player as the Suer FIRST so they can sue anyone except themselves!
        const allPlayers = Array.from(room.players.values());
        const suer = allPlayers[Math.floor(Math.random() * allPlayers.length)] ?? null;
        room.suerId = suer ? suer.id : null;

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
          this.movePlayerToRoleSpot(room, p, p.role);
        }

        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: suer
            ? `Court is in session! ${suer.name} was chosen as the Suer — pick anyone to sue! Judge & court roles will be assigned once the lawsuit is filed.`
            : 'Court is now in session!',
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'room:pickMidJoinRole': {
        if (!room.lobbyStarted) return;
        const choice = msg.role === 'judge' ? 'judge' : 'witness';
        player.needsRoleChoice = false;
        if (choice === 'judge') {
          const prevJudge = room.judgeId ? room.players.get(room.judgeId) : null;
          if (prevJudge && prevJudge.id !== player.id) {
            prevJudge.role = 'witness';
            prevJudge.canWalk = false;
            prevJudge.needsRoleChoice = false;
            this.movePlayerToRoleSpot(room, prevJudge, 'witness');
          }
          room.judgeId = player.id;
          player.role = 'judge';
          player.canWalk = false;
          this.movePlayerToRoleSpot(room, player, 'judge');
          if (room.suerId === player.id) {
            const nextSuer = this.pickNextSuer(room);
            room.suerId = nextSuer?.id ?? null;
            if (nextSuer) {
              nextSuer.role = 'plaintiff';
              nextSuer.canWalk = false;
              nextSuer.needsRoleChoice = false;
              this.movePlayerToRoleSpot(room, nextSuer, 'plaintiff');
            }
          }
          this.pushFeed(room, {
            id: makeId('msg'),
            senderName: 'Court Clerk',
            senderRole: 'system',
            text: `${player.name} joined mid-session and took the bench as Judge!`,
            kind: 'system',
            timestamp: Date.now(),
          });
        } else {
          if (room.judgeId === player.id) {
            const replacement = Array.from(room.players.values()).find((p) => p.id !== player.id);
            if (replacement) {
              replacement.role = 'judge';
              replacement.canWalk = false;
              replacement.needsRoleChoice = false;
              room.judgeId = replacement.id;
              this.movePlayerToRoleSpot(room, replacement, 'judge');
            }
          }
          player.role = 'witness';
          player.witnessSide = 'neutral';
          player.canWalk = false;
          this.movePlayerToRoleSpot(room, player, 'witness');
          this.pushFeed(room, {
            id: makeId('msg'),
            senderName: 'Court Clerk',
            senderRole: 'system',
            text: `${player.name} joined mid-session as a Witness.`,
            kind: 'system',
            timestamp: Date.now(),
          });
        }
        this.broadcastSnapshot(room);
        return;
      }

      case 'role:choose': {
        const lawsuit = room.activeLawsuit;
        if (!lawsuit) return;
        if (
          player.id === room.judgeId ||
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
        this.movePlayerToRoleSpot(room, player, chosenRole);

        const feedText =
          chosenRole === 'lawyer_plaintiff'
            ? `${player.name} chose to be a Lawyer for ${lawsuit.plaintiffName}${player.seatedSeatId ? '' : ' (standing nearby)'}.`
            : chosenRole === 'lawyer_defendant'
              ? `${player.name} chose to be a Lawyer for ${lawsuit.defendantName}${player.seatedSeatId ? '' : ' (standing nearby)'}.`
              : `${player.name} chose to be a Witness.`;
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: feedText,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'player:move': {
        if (player.eliminatedUntil > Date.now()) return;
        player.yaw = Number.isFinite(msg.yaw) ? msg.yaw : player.yaw;

        if (player.canWalk && !player.isRagdoll && !player.magnetSuspended) {
          if (room.concertArena?.active) {
            player.x = clamp(
              Number.isFinite(msg.x) ? msg.x : player.x,
              CONCERT_ARENA_BOUNDS.minX + 0.45,
              CONCERT_ARENA_BOUNDS.maxX - 0.45
            );
            player.z = clamp(
              Number.isFinite(msg.z) ? msg.z : player.z,
              CONCERT_ARENA_BOUNDS.minZ + 0.45,
              CONCERT_ARENA_BOUNDS.maxZ - 0.45
            );
            player.y = getConcertArenaFloorY(player.x, player.z);
          } else {
            player.x = clamp(
              Number.isFinite(msg.x) ? msg.x : player.x,
              COURTROOM_BOUNDS.minX + 0.35,
              COURTROOM_BOUNDS.maxX - 0.35
            );
            player.z = clamp(
              Number.isFinite(msg.z) ? msg.z : player.z,
              COURTROOM_BOUNDS.minZ + 0.35,
              COURTROOM_BOUNDS.maxZ - 0.35
            );
            player.y = 0;
          }
          player.seatedSeatId = null;
          player.isMoving = Boolean(msg.isMoving);
          player.isSprinting = Boolean(msg.isSprinting);
        } else {
          player.isMoving = false;
          player.isSprinting = false;
          player.vy = 0;
        }

        if (player.heldPropId) {
          const prop = room.props.get(player.heldPropId);
          if (prop && prop.heldById === player.id) {
            prop.x = player.x + Math.sin(player.yaw) * 0.62;
            prop.y = player.y + 1.25;
            prop.z = player.z + Math.cos(player.yaw) * 0.62;
            prop.vx = 0;
            prop.vy = 0;
            prop.vz = 0;
          }
        }

        this.broadcastExcept(room, client.id, {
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

      case 'player:role': {
        this.changePlayerRole(room, player, msg.role, msg.witnessSide);
        return;
      }

      case 'player:sit': {
        // Players stay fixed at their role location; ignore manual walking/unseating requests.
        return;
      }

      case 'player:speech': {
        const text = sanitizeText(msg.text, 180);
        if (!text) return;
        if (player.mutedByJudge && player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'The Judge has silenced your speaking permission.' });
          return;
        }
        player.lastSpeechText = text;
        player.lastSpeechUntil = Date.now() + 5500;
        this.broadcast(room, { type: 'player:updated', player });
        this.pushFeed(room, {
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
        this.broadcast(room, { type: 'player:updated', player });
        return;
      }

      case 'lawsuit:file': {
        if (room.concertArena?.active) {
          this.send(client, {
            type: 'error',
            message: 'Return to the Courtroom before filing a lawsuit.',
          });
          return;
        }
        if (room.players.size < 3) {
          this.send(client, {
            type: 'error',
            message: `Need at least 3 players in court to start a lawsuit (${room.players.size}/3).`,
          });
          return;
        }
        if (!room.lobbyStarted) {
          this.send(client, {
            type: 'error',
            message: 'Wait for the host to start the court before filing a lawsuit.',
          });
          return;
        }
        if (room.activeLawsuit) {
          this.send(client, {
            type: 'error',
            message: 'Finish the current trial before choosing the next lawsuit.',
          });
          return;
        }
        if (room.suerId && room.suerId !== player.id) {
          const suer = room.players.get(room.suerId);
          this.send(client, {
            type: 'error',
            message: `Only ${suer?.name ?? 'the Suer'} can choose the lawsuit right now.`,
          });
          return;
        }
        const accusation = sanitizeText(msg.accusation, 200);
        if (!accusation) {
          this.send(client, { type: 'error', message: 'Please write an accusation.' });
          return;
        }
        const defendant = room.players.get(msg.defendantId);
        if (!defendant) {
          this.send(client, { type: 'error', message: 'Select a valid player to sue.' });
          return;
        }
        if (defendant.id === player.id) {
          this.send(client, { type: 'error', message: 'You cannot sue yourself.' });
          return;
        }
        const lawsuit: LawsuitState = {
          id: makeId('case'),
          caseNumber: room.nextCaseNumber++,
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
        room.activeLawsuit = lawsuit;
        room.suerId = player.id;
        // Reset free-roam walking, magnet suspension, and stale role choices on new lawsuit
        for (const p of room.players.values()) {
          p.canWalk = false;
          p.magnetSuspended = false;
          p.needsRoleChoice = false;
        }
        this.assignLawsuitRoles(room, lawsuit);
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: `Case #${lawsuit.caseNumber} filed: ${lawsuit.plaintiffName} vs ${lawsuit.defendantName} — "${lawsuit.accusation}" (Others: pick Witness or Lawyer!)`,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'lawsuit:activateNext': {
        if (player.id !== room.judgeId && player.id !== room.hostId && client.id !== room.hostId) return;
        if (room.lawsuitQueue.length === 0) return;
        const next = room.lawsuitQueue.shift()!;
        next.status = 'active';
        room.activeLawsuit = next;
        room.objections = [];
        this.assignLawsuitRoles(room, next);
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: `Now calling Case #${next.caseNumber}: ${next.plaintiffName} vs ${next.defendantName}.`,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'lawsuit:close': {
        if (player.id !== room.judgeId && player.id !== room.hostId && client.id !== room.hostId) return;
        if (!room.activeLawsuit) return;
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: `Case #${room.activeLawsuit.caseNumber} dismissed without verdict.`,
          kind: 'system',
          timestamp: Date.now(),
        });
        room.activeLawsuit = null;
        room.objections = [];
        this.promoteNextLawsuit(room);
        this.broadcastSnapshot(room);
        return;
      }

      case 'evidence:submit': {
        if (!room.activeLawsuit) {
          this.send(client, { type: 'error', message: 'Start or select a lawsuit before submitting evidence.' });
          return;
        }
        const title = sanitizeText(msg.title, 60);
        const description = sanitizeText(msg.description, 180);
        if (!title) {
          this.send(client, { type: 'error', message: 'Evidence needs a title.' });
          return;
        }
        const validKinds: EvidencePropKind[] = [
          'sandwich',
          'briefcase',
          'mug',
          'folder',
          'book',
          'stamp',
          'shoe',
          'pitcher',
        ];
        const kind: EvidencePropKind = validKinds.includes(msg.propKind) ? msg.propKind : 'folder';

        // Actually spawn the physical evidence prop in the center well!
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
        room.props.set(propId, evProp);
        this.broadcast(room, { type: 'prop:spawned', prop: evProp });

        const item: EvidenceItem = {
          id: makeId('ev'),
          lawsuitId: room.activeLawsuit.id,
          submittedById: player.id,
          submittedByName: player.name,
          title,
          description: description || 'No further explanation provided.',
          propKind: kind,
          status: 'pending',
          propId,
          createdAt: Date.now(),
        };
        room.activeLawsuit.evidence.unshift(item);
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: player.name,
          senderRole: player.role,
          text: `Submitted evidence: "${title}"`,
          kind: 'evidence',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'evidence:review': {
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge can accept or reject evidence.' });
          return;
        }
        if (!room.activeLawsuit) return;
        const ev = room.activeLawsuit.evidence.find((e) => e.id === msg.evidenceId);
        if (!ev) return;
        ev.status = msg.status === 'accepted' ? 'accepted' : 'rejected';
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: player.name,
          senderRole: 'judge',
          text: `${ev.status === 'accepted' ? 'Accepted' : 'Rejected'} evidence "${ev.title}".`,
          kind: 'evidence',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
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
        room.objections.unshift(obj);
        if (room.objections.length > 16) room.objections.pop();
        player.lastSpeechText = `OBJECTION! ${reason}`;
        player.lastSpeechUntil = Date.now() + 4500;
        this.broadcast(room, { type: 'player:updated', player });
        this.broadcast(room, { type: 'effect:objection', objection: obj });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: player.name,
          senderRole: player.role,
          text: `OBJECTION: ${reason}`,
          kind: 'objection',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'objection:rule': {
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge can rule on objections.' });
          return;
        }
        const obj = room.objections.find((o) => o.id === msg.objectionId);
        if (!obj) return;
        obj.status = msg.status === 'sustained' ? 'sustained' : 'overruled';
        this.broadcast(room, { type: 'effect:gavel', judgeId: player.id, intensity: 'normal' });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: player.name,
          senderRole: 'judge',
          text: `Objection ${obj.status === 'sustained' ? 'SUSTAINED' : 'OVERRULED'} (${obj.playerName}).`,
          kind: 'objection',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'witness:call': {
        if (player.id !== room.judgeId && player.role !== 'plaintiff' && player.role !== 'defendant' && player.role !== 'lawyer_plaintiff' && player.role !== 'lawyer_defendant') {
          this.send(client, { type: 'error', message: 'Only the Judge, Plaintiff, Defendant, or Lawyers can call a witness.' });
          return;
        }
        const witness = room.players.get(msg.witnessId);
        if (!witness) return;
        if (witness.id !== room.judgeId && witness.role !== 'plaintiff' && witness.role !== 'defendant') {
          witness.role = 'witness';
        }
        const standSeat = COURTROOM_SEATS.find((s) => s.id === 'witness_stand')!;
        // Free witness stand if someone else is sitting there -> move them to standing overflow spot
        for (const p of room.players.values()) {
          if (p.seatedSeatId === 'witness_stand' && p.id !== witness.id) {
            p.seatedSeatId = null;
            this.movePlayerToRoleSpot(room, p, 'witness');
          }
        }
        witness.seatedSeatId = standSeat.id;
        witness.x = standSeat.x;
        witness.y = standSeat.y;
        witness.z = standSeat.z;
        witness.yaw = standSeat.yaw;
        if (room.activeLawsuit) {
          room.activeLawsuit.calledWitnessId = witness.id;
        }
        this.broadcast(room, { type: 'player:updated', player: witness });
        this.broadcast(room, {
          type: 'effect:witnessCalled',
          witnessId: witness.id,
          witnessName: witness.name,
          x: standSeat.x,
          y: standSeat.y,
          z: standSeat.z,
        });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: `${witness.name} has been called to the witness stand.`,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'witness:testify': {
        const text = sanitizeText(msg.text, 220);
        if (!text) return;
        if (msg.side) {
          player.witnessSide = msg.side;
        }
        player.lastSpeechText = text;
        player.lastSpeechUntil = Date.now() + 6500;
        if (room.activeLawsuit) {
          room.activeLawsuit.testimonies.unshift({
            id: makeId('test'),
            witnessId: player.id,
            witnessName: player.name,
            side: player.witnessSide,
            text,
            createdAt: Date.now(),
          });
          if (room.activeLawsuit.testimonies.length > 40) {
            room.activeLawsuit.testimonies.pop();
          }
        }
        this.broadcast(room, { type: 'player:updated', player });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: `${player.name} (Witness)`,
          senderRole: 'witness',
          text,
          kind: 'speech',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'judge:gavel': {
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge can use the hammer!' });
          return;
        }
        this.broadcast(room, {
          type: 'effect:gavel',
          judgeId: player.id,
          intensity: msg.intensity === 'heavy' ? 'heavy' : 'normal',
        });
        if (msg.intensity === 'heavy') {
          this.pushFeed(room, {
            id: makeId('msg'),
            senderName: player.name,
            senderRole: 'judge',
            text: 'ORDER IN THE COURT!',
            kind: 'system',
            timestamp: Date.now(),
          });
        }
        return;
      }

      case 'judge:orderLock': {
        if (player.id !== room.judgeId) return;
        room.orderLockActive = Boolean(msg.active);
        this.broadcast(room, { type: 'effect:gavel', judgeId: player.id, intensity: 'heavy' });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: player.name,
          senderRole: 'judge',
          text: room.orderLockActive
            ? 'Called order in the courtroom.'
            : 'Released courtroom speaking order.',
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'judge:mutePlayer': {
        if (player.id !== room.judgeId) return;
        const target = room.players.get(msg.targetId);
        if (!target || target.id === room.judgeId) return;
        target.mutedByJudge = Boolean(msg.muted);
        if (target.mutedByJudge) target.isSpeaking = false;
        this.broadcast(room, { type: 'player:updated', player: target });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: player.name,
          senderRole: 'judge',
          text: target.mutedByJudge ? `Muted ${target.name}.` : `Unmuted ${target.name}.`,
          kind: 'system',
          timestamp: Date.now(),
        });
        return;
      }

      case 'judge:transfer': {
        if (player.id !== room.judgeId) return;
        const target = room.players.get(msg.targetId);
        if (!target || target.id === player.id) return;
        player.role = 'witness';
        player.seatedSeatId = null;
        target.role = 'judge';
        room.judgeId = target.id;
        this.movePlayerToRoleSpot(room, player, 'witness');
        this.movePlayerToRoleSpot(room, target, 'judge');
        if (room.suerId === target.id) {
          const nextSuer = this.pickNextSuer(room);
          room.suerId = nextSuer?.id ?? null;
          if (nextSuer) {
            nextSuer.role = 'plaintiff';
            this.movePlayerToRoleSpot(room, nextSuer, 'plaintiff');
          }
        }
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: `${player.name} passed the gavel to ${target.name}.`,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'judge:clearBlood': {
        if (player.id !== room.judgeId && player.id !== room.hostId) return;
        this.broadcast(room, { type: 'effect:clearBlood' });
        return;
      }

      case 'judge:verdict': {
        if (room.concertArena?.active) {
          this.send(client, {
            type: 'error',
            message: 'Return to the Courtroom before declaring a verdict.',
          });
          return;
        }
        if (!room.lobbyStarted || room.players.size < 3) {
          this.send(client, {
            type: 'error',
            message: `Need at least 3 players and started court to declare a verdict (${room.players.size}/3).`,
          });
          return;
        }
        // Strict authoritative validation: only the REAL Judge player can issue a verdict.
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge can declare a verdict.' });
          return;
        }
        const lawsuit = room.activeLawsuit;
        if (!lawsuit) {
          this.send(client, { type: 'error', message: 'There is no active lawsuit to rule on.' });
          return;
        }
        const defendant = room.players.get(lawsuit.defendantId);
        const plaintiff = room.players.get(lawsuit.plaintiffId);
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
            this.broadcast(room, { type: 'player:updated', player: defendant });
            if (plaintiff) {
              plaintiff.wins += 1;
              this.broadcast(room, { type: 'player:updated', player: plaintiff });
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
            room.paparazzi = papEvent;
            this.broadcast(room, { type: 'effect:paparazziStart', event: papEvent });
          } else {
            if (defendant) {
              eliminatedUntil = Date.now() + 4500;
              defendant.eliminatedUntil = eliminatedUntil;
              defendant.seatedSeatId = null;
              defendant.losses += 1;
              defendant.guiltyCount += 1;
              if (defendant.heldPropId) {
                const held = room.props.get(defendant.heldPropId);
                if (held) held.heldById = null;
                defendant.heldPropId = null;
              }
              defendant.megaphoneActive = false;
              this.broadcast(room, { type: 'player:updated', player: defendant });
            }
            if (plaintiff) {
              plaintiff.wins += 1;
              this.broadcast(room, { type: 'player:updated', player: plaintiff });
            }
            // Blast nearby physics props outward from the dramatic explosion!
            for (const prop of room.props.values()) {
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
            this.broadcast(room, { type: 'effect:paperBurst', x: defendantPos.x, y: defendantPos.y + 0.5, z: defendantPos.z });
          }
        } else {
          // Defendant & their defense lawyers win! Stand up and walk around freely while the Suer stays seated.
          if (defendant) {
            defendant.wins += 1;
            defendant.canWalk = true;
            defendant.seatedSeatId = null;
            this.broadcast(room, { type: 'player:updated', player: defendant });
          }
          for (const p of room.players.values()) {
            if (p.role === 'lawyer_defendant' && p.id !== defendant?.id) {
              p.wins += 1;
              p.canWalk = true;
              p.seatedSeatId = null;
              this.broadcast(room, { type: 'player:updated', player: p });
            }
          }
          if (plaintiff) {
            plaintiff.losses += 1;
            plaintiff.canWalk = false;
            this.broadcast(room, { type: 'player:updated', player: plaintiff });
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
        room.pastVerdicts.unshift(record);
        if (room.pastVerdicts.length > 30) room.pastVerdicts.pop();

        this.broadcast(room, {
          type: 'effect:verdict',
          record,
          defendantId: lawsuit.defendantId,
          defendantPos,
          eliminatedUntil,
          paparazzi: isPaparazzi,
        });
        this.pushFeed(room, {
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

        // Continuous gameplay — release Judge & reset roles so the next Suer can sue anyone!
        const prevPlaintiffId = lawsuit.plaintiffId;
        room.activeLawsuit = null;
        room.objections = [];
        room.lieDetector = null;
        room.lieDetectorPending = null;
        room.bribe = null;
        room.judgeWalkGoal = null;
        room.judgeId = null;

        for (const p of room.players.values()) {
          p.needsRoleChoice = false;
          if (p.magnetSuspended) {
            p.magnetSuspended = false;
            const walksFree =
              verdict === 'not_guilty' &&
              (p.id === defendant?.id || p.role === 'lawyer_defendant');
            if (!walksFree) {
              this.movePlayerToRoleSpot(room, p, p.role);
            }
          }
        }

        // Former Judge steps down into the gallery so they can be sued or picked as next Suer
        player.role = 'witness';
        player.witnessSide = 'neutral';
        player.canWalk = false;
        player.magnetSuspended = false;
        this.movePlayerToRoleSpot(room, player, 'witness');

        if (!isPaparazzi && verdict === 'guilty' && defendant && defendant.eliminatedUntil <= Date.now()) {
          defendant.role = 'witness';
          defendant.witnessSide = 'neutral';
          defendant.canWalk = false;
          this.movePlayerToRoleSpot(room, defendant, 'witness');
        }
        if (plaintiff) {
          plaintiff.role = 'witness';
          plaintiff.witnessSide = 'neutral';
          plaintiff.canWalk = false;
          this.movePlayerToRoleSpot(room, plaintiff, 'witness');
        }

        const avoidIds = new Set<string>([prevPlaintiffId]);
        if (isPaparazzi && defendant) {
          avoidIds.add(defendant.id);
        }
        if (verdict === 'not_guilty') {
          if (defendant) avoidIds.add(defendant.id);
          for (const p of room.players.values()) {
            if (p.role === 'lawyer_defendant') avoidIds.add(p.id);
          }
        }
        const allCandidates = Array.from(room.players.values());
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
          room.suerId = nextSuer.id;
          nextSuer.role = 'plaintiff';
          nextSuer.witnessSide = 'plaintiff';
          nextSuer.canWalk = false;
          nextSuer.magnetSuspended = false;
          this.movePlayerToRoleSpot(room, nextSuer, 'plaintiff');
          this.pushFeed(room, {
            id: makeId('msg'),
            senderName: 'Court Clerk',
            senderRole: 'system',
            text: `Next up: ${nextSuer.name} is the Suer — pick anyone to sue!`,
            kind: 'system',
            timestamp: Date.now(),
          });
        }
        this.broadcastSnapshot(room);
        return;
      }

      case 'player:reenter': {
        player.eliminatedUntil = 0;
        player.magnetSuspended = false;
        if (room.concertArena?.active) {
          const isOnStage =
            (room.concertArena.phase === 'intro' && player.id === room.judgeId) ||
            (room.concertArena.phase === 'performing' && player.id === room.concertArena.performerId);
          if (isOnStage) {
            player.seatedSeatId = null;
            player.canWalk = room.concertArena.phase === 'performing';
            player.x = CONCERT_STAGE_SPOT.x;
            player.y = CONCERT_STAGE_SPOT.y;
            player.z = CONCERT_STAGE_SPOT.z;
            player.yaw = CONCERT_STAGE_SPOT.yaw;
          } else {
            const occupied = new Set(
              Array.from(room.players.values())
                .filter((p) => p.id !== player.id)
                .map((p) => p.seatedSeatId)
                .filter((sid): sid is string => Boolean(sid)),
            );
            const seat =
              CONCERT_ARENA_SEATS.find((s) => !occupied.has(s.id)) ?? CONCERT_ARENA_SEATS[0];
            player.seatedSeatId = seat.id;
            player.canWalk = false;
            player.x = seat.x;
            player.y = seat.y;
            player.z = seat.z;
            player.yaw = seat.yaw;
          }
          this.broadcast(room, { type: 'player:updated', player });
          this.pushFeed(room, {
            id: makeId('msg'),
            senderName: 'Stage Crew',
            senderRole: 'system',
            text: `${player.name} returned to the Concert Arena.`,
            kind: 'system',
            timestamp: Date.now(),
          });
          return;
        }
        this.movePlayerToRoleSpot(room, player, player.role);
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: `${player.name} returned to their seat.`,
          kind: 'system',
          timestamp: Date.now(),
        });
        return;
      }

      case 'prop:pickup': {
        const prop = room.props.get(msg.propId);
        if (!prop || !prop.canPickUp || prop.kind === 'gavel') return;
        if (prop.heldById && prop.heldById !== player.id) return;
        // Drop any currently held prop first
        if (player.heldPropId && player.heldPropId !== prop.id) {
          const prev = room.props.get(player.heldPropId);
          if (prev) prev.heldById = null;
        }
        prop.heldById = player.id;
        prop.knockedOver = false;
        prop.vx = prop.vy = prop.vz = 0;
        prop.avx = prop.avy = prop.avz = 0;
        player.heldPropId = prop.id;
        this.broadcast(room, { type: 'player:updated', player });
        return;
      }

      case 'prop:drop': {
        if (!player.heldPropId) return;
        const prop = room.props.get(player.heldPropId);
        if (prop) {
          prop.heldById = null;
          prop.vx = Math.sin(player.yaw) * 1.2;
          prop.vy = 0.5;
          prop.vz = Math.cos(player.yaw) * 1.2;
        }
        player.heldPropId = null;
        player.megaphoneActive = false;
        this.broadcast(room, { type: 'player:updated', player });
        return;
      }

      case 'prop:throw': {
        if (!player.heldPropId) return;
        const prop = room.props.get(player.heldPropId);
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
          this.broadcast(room, { type: 'effect:paperBurst', x: prop.x, y: prop.y, z: prop.z });
        }
        player.heldPropId = null;
        player.megaphoneActive = false;
        this.broadcast(room, { type: 'player:updated', player });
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
            this.send(client, {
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
            this.send(client, {
              type: 'error',
              message: `Molotov on cooldown — ${m}:${String(s).padStart(2, '0')} left.`,
            });
            return;
          }
          player.molotovCooldownUntil = now + 300_000; // 5-minute cooldown
        }
        // Cleanly replace any currently held item
        if (player.heldPropId) {
          const prev = room.props.get(player.heldPropId);
          if (prev) {
            if (
              prev.kind === 'tomato' ||
              prev.kind === 'dynamite' ||
              prev.kind === 'molotov' ||
              prev.kind === 'confetti_cannon' ||
              prev.kind === 'megaphone'
            ) {
              room.props.delete(prev.id);
              this.broadcast(room, { type: 'prop:removed', propId: prev.id });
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
        room.props.set(propId, prop);
        player.heldPropId = propId;
        this.broadcast(room, { type: 'prop:spawned', prop });
        this.broadcast(room, { type: 'player:updated', player });
        return;
      }

      case 'item:toggleMegaphone': {
        if (player.eliminatedUntil > Date.now() || !player.heldPropId) return;
        const prop = room.props.get(player.heldPropId);
        if (!prop || prop.kind !== 'megaphone') return;
        player.megaphoneActive = typeof msg.active === 'boolean' ? msg.active : !player.megaphoneActive;
        this.broadcast(room, { type: 'player:updated', player });
        return;
      }

      case 'item:fireConfetti': {
        if (player.eliminatedUntil > Date.now() || !player.heldPropId) return;
        const prop = room.props.get(player.heldPropId);
        if (!prop || prop.kind !== 'confetti_cannon') return;
        const dx = Number.isFinite(msg.dirX) ? msg.dirX : Math.sin(player.yaw);
        const dy = Number.isFinite(msg.dirY) ? msg.dirY : 0.18;
        const dz = Number.isFinite(msg.dirZ) ? msg.dirZ : Math.cos(player.yaw);
        const len = Math.hypot(dx, dy, dz) || 1;
        const fx = dx / len;
        const fy = dy / len;
        const fz = dz / len;
        this.broadcast(room, {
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
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge can run a Lie Detector test.' });
          return;
        }
        const target = room.players.get(msg.targetId);
        if (!target || target.id === player.id) return;

        const placement = computeLieDetectorPlacement(target);
        // INSTANTLY teleport Judge right in front of the target facing them!
        player.seatedSeatId = null;
        player.canWalk = false;
        player.x = placement.judgeX;
        player.y = placement.judgeY;
        player.z = placement.judgeZ;
        player.yaw = placement.judgeYaw;
        player.isMoving = false;
        player.isSprinting = false;

        room.lieDetectorPending = null;
        room.bribe = null;
        room.judgeWalkGoal = null;
        room.lieDetector = {
          active: true,
          targetId: target.id,
          targetName: target.name,
          x: placement.machineX,
          y: placement.machineY,
          z: placement.machineZ,
          yaw: placement.machineYaw,
          onDesk: placement.onDesk,
          result: null,
          rollId: (room.lieDetector?.rollId ?? 0) + 1,
          testingUntil: 0,
        };

        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text: `Brought out the Lie Detector for ${target.name}!`,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'lieDetector:trigger': {
        if (!room.lieDetector || !room.lieDetector.active) return;
        const now = Date.now();
        if (room.lieDetector.testingUntil > now) return;
        const outcome: 'truth' | 'lie' = Math.random() < 0.5 ? 'truth' : 'lie';
        room.lieDetectorPending = outcome;
        room.lieDetector.result = null;
        room.lieDetector.rollId += 1;
        room.lieDetector.testingUntil = now + 900;

        this.broadcast(room, {
          type: 'effect:lieDetector',
          phase: 'scan',
          x: room.lieDetector.x,
          y: room.lieDetector.y,
          z: room.lieDetector.z,
          targetName: room.lieDetector.targetName,
          rollId: room.lieDetector.rollId,
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'lieDetector:dismiss': {
        if (player.id !== room.judgeId) return;
        room.lieDetector = null;
        room.lieDetectorPending = null;
        this.broadcastSnapshot(room);
        return;
      }

      case 'bribe:start': {
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge can ask for a bribe!' });
          return;
        }
        const target = room.players.get(msg.targetId);
        if (!target || target.id === player.id) return;

        room.lieDetector = null;
        room.lieDetectorPending = null;
        const spot = computeBribeSpot(target);
        const now = Date.now();
        const dist = Math.hypot(spot.judgeX - player.x, spot.judgeZ - player.z);
        const durationMs = clamp(Math.round((dist / 3.9) * 1000), 650, 2200);

        player.seatedSeatId = null;
        player.canWalk = false;
        player.isMoving = true;
        player.isSprinting = false;
        room.judgeWalkGoal = {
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
        room.bribe = {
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

        this.broadcast(room, { type: 'player:updated', player });
        this.broadcastSnapshot(room);
        return;
      }

      case 'bribe:submit': {
        if (!room.bribe || !room.bribe.active || room.bribe.amount !== null) return;
        if (player.id !== room.bribe.targetId) return;
        const rawAmount = Number(msg.amount);
        const amount = clamp(Math.round(Number.isFinite(rawAmount) ? rawAmount : 100), 1, 10_000_000);
        const judge = room.players.get(room.bribe.judgeId);
        const sx = judge ? (judge.x + player.x) * 0.5 : player.x;
        const sy = judge ? Math.max(judge.y, player.y) + 1.2 : player.y + 1.2;
        const sz = judge ? (judge.z + player.z) * 0.5 : player.z;
        const judgeName = judge?.name ?? room.bribe.judgeName;

        room.bribe.amount = amount;
        room.bribe.completedAt = Date.now();
        room.bribe.active = false;

        if (judge) {
          this.startJudgeReturnWalk(room, judge);
        }

        this.broadcast(room, {
          type: 'effect:bribe',
          targetId: player.id,
          targetName: player.name,
          judgeId: room.bribe.judgeId,
          judgeName,
          amount,
          x: sx,
          y: sy,
          z: sz,
        });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: 'Court Clerk',
          senderRole: 'system',
          text: `💰 Someone slipped Judge ${judgeName} a quiet envelope… ($${amount.toLocaleString()})`,
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'bribe:cancel': {
        if (!room.bribe) return;
        if (player.id !== room.bribe.targetId && player.id !== room.judgeId) return;
        const judge = room.players.get(room.bribe.judgeId);
        room.bribe = null;
        if (judge) {
          this.startJudgeReturnWalk(room, judge);
        }
        this.broadcastSnapshot(room);
        return;
      }

      case 'judge:returnBench': {
        if (player.id !== room.judgeId) return;
        room.lieDetector = null;
        room.lieDetectorPending = null;
        room.bribe = null;
        room.judgeWalkGoal = null;
        player.canWalk = false;
        this.movePlayerToRoleSpot(room, player, 'judge');
        this.broadcastSnapshot(room);
        return;
      }

      case 'judge:toggleMagnet': {
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge can use the Ceiling Magnet!' });
          return;
        }
        const target = room.players.get(msg.targetId);
        if (!target || target.id === room.judgeId) return;
        if (
          target.role !== 'witness' &&
          target.role !== 'lawyer_plaintiff' &&
          target.role !== 'lawyer_defendant'
        ) {
          this.send(client, {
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
          this.broadcast(room, { type: 'player:updated', player: target });
          this.broadcast(room, {
            type: 'effect:magnet',
            targetId: target.id,
            active: true,
            x: target.x,
            y: target.y,
            z: target.z,
          });
          this.pushFeed(room, {
            id: makeId('msg'),
            senderName: `Judge ${player.name}`,
            senderRole: 'judge',
            text: `🧲 Zapped ${target.name} onto the Ceiling Magnet!`,
            kind: 'system',
            timestamp: Date.now(),
          });
        } else {
          this.movePlayerToRoleSpot(room, target, target.role);
          this.broadcast(room, {
            type: 'effect:magnet',
            targetId: target.id,
            active: false,
            x: target.x,
            y: target.y,
            z: target.z,
          });
          this.pushFeed(room, {
            id: makeId('msg'),
            senderName: `Judge ${player.name}`,
            senderRole: 'judge',
            text: `🧲 Released ${target.name} from the Ceiling Magnet.`,
            kind: 'system',
            timestamp: Date.now(),
          });
        }
        this.broadcastSnapshot(room);
        return;
      }

      case 'judge:toggleBoombox': {
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge can blast the BoomBox!' });
          return;
        }
        const nextActive = !room.boombox?.active;
        room.boombox = nextActive
          ? {
              active: true,
              startedAt: Date.now(),
              judgeId: player.id,
              judgeName: player.name,
            }
          : null;
        this.broadcast(room, { type: 'effect:boombox', boombox: room.boombox });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text: nextActive
            ? '📻 Blasted the BOOMBOX on the Judge bench at MAX VOLUME!!'
            : '📻 Turned off the Judge bench Boombox.',
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'judge:fart': {
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge can trigger Huge Fart!' });
          return;
        }
        const target = room.players.get(msg.targetId);
        if (!target || target.id === room.judgeId) return;
        target.lastSpeechText = '💨 *PRRRT!!*';
        target.lastSpeechUntil = Date.now() + 2600;
        this.broadcast(room, { type: 'player:updated', player: target });
        this.broadcast(room, {
          type: 'effect:fart',
          targetId: target.id,
          targetName: target.name,
          x: target.x,
          y: target.y,
          z: target.z,
          yaw: target.yaw,
        });
        this.pushFeed(room, {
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
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge can summon the Smoke Bomb Guy!' });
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
        room.smokeBomb = event;
        this.broadcast(room, { type: 'effect:smokeBomb', event });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text: '💨🤪 A chaotic stranger BURST THROUGH the doors, threw a MYSTERY SMOKE BOMB, went "heheheh", and bolted out! (60s Fever Trip!)',
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'judge:startConcert': {
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge can start the Concert Arena!' });
          return;
        }
        if (room.concertArena?.active) return;

        // Save every player's exact pre-concert courtroom state so Return to Courtroom restores everything
        room.savedPreConcert.clear();
        for (const p of room.players.values()) {
          room.savedPreConcert.set(p.id, {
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

        // Clear transient bench / courtroom states cleanly
        room.lieDetector = null;
        room.lieDetectorPending = null;
        room.bribe = null;
        room.judgeWalkGoal = null;
        if (room.boombox?.active) {
          room.boombox = null;
          this.broadcast(room, { type: 'effect:boombox', boombox: null });
        }

        // Place Judge on the Concert Stage so the Judge can speak to the arena first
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

        // Seat all other players in random clustered arena spots (2s, 3s, and occasional 1s)
        const otherIds = Array.from(room.players.keys()).filter((id) => id !== player.id);
        const seatMap = assignClusteredArenaSeats(otherIds);
        for (const pid of otherIds) {
          const op = room.players.get(pid);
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
        room.concertArena = concertArena;
        this.broadcast(room, { type: 'effect:concert', concertArena });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text: '🏟️ Teleported everyone to the CONCERT ARENA! Judge has the mic — press START when ready!',
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'judge:concertStartShow':
      case 'judge:concertSkip': {
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge controls the Concert Stage!' });
          return;
        }
        if (!room.concertArena?.active) return;

        const keepPerformer =
          msg.type === 'judge:concertSkip' &&
          Boolean(msg.keepPerformer) &&
          room.concertArena.phase === 'performing' &&
          Boolean(room.concertArena.performerId && room.players.has(room.concertArena.performerId));

        let performer: PlayerState | undefined;
        if (keepPerformer && room.concertArena.performerId) {
          performer = room.players.get(room.concertArena.performerId);
        } else {
          const allPlayers = Array.from(room.players.values());
          const nonJudges = allPlayers.filter((p) => p.id !== room.judgeId);
          const basePool = nonJudges.length > 0 ? nonJudges : allPlayers;
          const prevId = room.concertArena.performerId;
          const pool =
            basePool.length > 1 && prevId ? basePool.filter((p) => p.id !== prevId) : basePool;
          performer = pool[Math.floor(Math.random() * pool.length)];
        }
        if (!performer) return;

        const song = pickRandomConcertSong(room.concertArena.songPath);
        const isFirstStart = msg.type === 'judge:concertStartShow' || room.concertArena.phase === 'intro';

        // Only move & re-seat crowd if performer changed or starting from intro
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

          // Everyone else (INCLUDING THE JUDGE) sits in random clustered audience seats
          const audienceIds = Array.from(room.players.keys()).filter((id) => id !== performer!.id);
          const seatMap = assignClusteredArenaSeats(audienceIds);
          for (const pid of audienceIds) {
            const ap = room.players.get(pid);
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
          startedAt: room.concertArena.startedAt,
          judgeId: player.id,
          judgeName: player.name,
          performerId: performer.id,
          performerName: performer.name,
          songPath: song.songPath,
          songTitle: song.songTitle,
          songStartedAt: now,
        };
        room.concertArena = concertArena;
        this.broadcast(room, { type: 'effect:concert', concertArena });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text: keepPerformer
            ? `⏭️ Switched song to "${song.songTitle}" for ${performer.name}!`
            : isFirstStart
              ? `🎤 SHOWTIME! ${performer.name} takes the stage performing "${song.songTitle}"!`
              : `⏭️ SKIPPED! ${performer.name} is up next performing "${song.songTitle}"!`,
          kind: 'system',
          timestamp: now,
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'judge:endConcert': {
        if (player.id !== room.judgeId) {
          this.send(client, { type: 'error', message: 'Only the Judge can return everyone to the Courtroom!' });
          return;
        }
        if (!room.concertArena?.active) return;

        room.concertArena = null;
        for (const p of room.players.values()) {
          const saved = room.savedPreConcert.get(p.id);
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
            this.movePlayerToRoleSpot(room, p, p.role);
          }
        }
        room.savedPreConcert.clear();
        this.broadcast(room, { type: 'effect:concert', concertArena: null });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: `Judge ${player.name}`,
          senderRole: 'judge',
          text: '⚖️ Returned everyone to the Courtroom! Everything is back to normal.',
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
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
        this.broadcast(room, { type: 'player:updated', player });
        this.broadcast(room, { type: 'effect:emote', playerId: player.id, emote: valid, until });
        return;
      }

      case 'player:skin': {
        const gender = msg.skin?.gender === 'girl' ? 'girl' : 'boy';
        const allowedHair = new Set(['grey', 'brown', 'blond', 'orange']);
        const hairColor = allowedHair.has(msg.skin?.hairColor) ? msg.skin.hairColor : 'brown';
        const furry = Boolean(msg.skin?.furry);
        player.skin = { gender, hairColor: furry ? 'brown' : hairColor, furry };
        this.broadcast(room, { type: 'player:updated', player });
        return;
      }

      case 'prop:knock': {
        const prop = room.props.get(msg.propId);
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
          this.broadcast(room, { type: 'effect:paperBurst', x: prop.x, y: prop.y + 0.35, z: prop.z });
        }
        return;
      }

      case 'prop:resetAll': {
        for (const p of room.players.values()) {
          p.heldPropId = null;
        }
        room.props = createInitialProps();
        room.wallPictures = pickRandomWallPicturesFromDisk(3);
        this.broadcast(room, { type: 'props:full', props: Array.from(room.props.values()) });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: player.name,
          senderRole: player.role,
          text: 'Reset the courtroom and rotated the 3 wall pictures.',
          kind: 'system',
          timestamp: Date.now(),
        });
        this.broadcastSnapshot(room);
        return;
      }

      case 'rtc:offer': {
        const target = room.clients.get(msg.targetId);
        if (target) this.send(target, { type: 'rtc:offer', fromId: client.id, sdp: msg.sdp });
        return;
      }
      case 'rtc:answer': {
        const target = room.clients.get(msg.targetId);
        if (target) this.send(target, { type: 'rtc:answer', fromId: client.id, sdp: msg.sdp });
        return;
      }
      case 'rtc:ice': {
        const target = room.clients.get(msg.targetId);
        if (target) this.send(target, { type: 'rtc:ice', fromId: client.id, candidate: msg.candidate });
        return;
      }
    }
  }

  private pickNonSpectatorJoinRole(room: RoomState): CourtRole {
    const counts = {
      witness: 0,
      lawyer_plaintiff: 0,
      lawyer_defendant: 0,
    };
    for (const p of room.players.values()) {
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
    // Slight random tie-break among least-populated active roles
    const min = entries[0][1];
    const tied = entries.filter((e) => e[1] === min).map((e) => e[0]);
    return tied[Math.floor(Math.random() * tied.length)];
  }

  private joinRoom(client: ConnectedClient, room: RoomState, rawName: string): void {
    client.controlledPlayerId = client.id;
    // If a real remote player joins before court starts, clear any solo local puppets
    if (!room.lobbyStarted && room.players.size > 0) {
      let clearedAny = false;
      for (const [pid, p] of room.players.entries()) {
        if (p.ownerId && p.ownerId !== p.id) {
          room.players.delete(pid);
          clearedAny = true;
        }
      }
      if (clearedAny) {
        this.broadcastSnapshot(room);
      }
    }

    const cleanName = sanitizeText(rawName, 24) || `Citizen ${Math.floor(Math.random() * 900 + 100)}`;
    const isFirst = room.players.size === 0;
    // Nobody ever spectates — joiners jump straight in as a Witness or Lawyer!
    const role: CourtRole = isFirst ? 'judge' : this.pickNonSpectatorJoinRole(room);

    const placement = resolveRolePlacement(role, client.id, room.players.values());

    let spawnSeatId = placement.seatId;
    let spawnX = placement.x;
    let spawnY = placement.y;
    let spawnZ = placement.z;
    let spawnYaw = placement.yaw;

    if (room.concertArena?.active) {
      const usedIds = new Set(
        Array.from(room.players.values())
          .map((p) => p.seatedSeatId)
          .filter((s): s is string => Boolean(s))
      );
      const freeSeats = CONCERT_ARENA_SEATS.filter((s) => !usedIds.has(s.id));
      const seat =
        freeSeats[Math.floor(Math.random() * freeSeats.length)] ??
        CONCERT_ARENA_SEATS[0];
      if (seat) {
        spawnSeatId = seat.id;
        spawnX = seat.x;
        spawnY = seat.y;
        spawnZ = seat.z;
        spawnYaw = seat.yaw;
      }
    }

    const player: PlayerState = {
      id: client.id,
      ownerId: client.id,
      name: cleanName,
      role,
      witnessSide: role === 'lawyer_plaintiff' ? 'plaintiff' : role === 'lawyer_defendant' ? 'defendant' : 'neutral',
      x: spawnX,
      y: spawnY,
      z: spawnZ,
      yaw: spawnYaw,
      vy: 0,
      isMoving: false,
      isSprinting: false,
      seatedSeatId: spawnSeatId,
      heldPropId: null,
      isRagdoll: false,
      ragdollUntil: 0,
      ragdollVx: 0,
      ragdollVz: 0,
      eliminatedUntil: 0,
      mutedByJudge: false,
      isSpeaking: false,
      speechLevel: 0,
      outfitColor: OUTFIT_PALETTE[room.players.size % OUTFIT_PALETTE.length],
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

    client.roomCode = room.roomCode;
    room.clients.set(client.id, client);
    room.players.set(client.id, player);
    if (!room.hostId) room.hostId = client.id;
    if (!room.judgeId && !room.lobbyStarted) room.judgeId = client.id;
    room.lastActivityAt = Date.now();

    this.send(client, {
      type: 'welcome',
      playerId: client.id,
      snapshot: this.buildSnapshot(room),
    });

    this.broadcastExcept(room, client.id, { type: 'player:joined', player });
    this.pushFeed(room, {
      id: makeId('msg'),
      senderName: 'Court Clerk',
      senderRole: 'system',
      text: `${player.name} joined as ${role.replace('_', ' ')}.`,
      kind: 'system',
      timestamp: Date.now(),
    });
  }

  private removeClientFromRoom(client: ConnectedClient): void {
    const code = client.roomCode;
    if (!code) return;
    client.roomCode = null;
    client.controlledPlayerId = client.id;
    const room = this.rooms.get(code);
    if (!room) return;

    const player = room.players.get(client.id);
    const ownedIds = new Set<string>([client.id]);
    for (const [pid, p] of room.players.entries()) {
      if (p.ownerId === client.id) ownedIds.add(pid);
    }

    for (const pid of ownedIds) {
      const ownedPlayer = room.players.get(pid);
      if (ownedPlayer?.heldPropId) {
        const prop = room.props.get(ownedPlayer.heldPropId);
        if (prop) prop.heldById = null;
      }
      room.players.delete(pid);
    }

    room.clients.delete(client.id);
    if (room.lieDetector && ownedIds.has(room.lieDetector.targetId)) {
      room.lieDetector = null;
      room.lieDetectorPending = null;
    }
    if (
      room.bribe &&
      (ownedIds.has(room.bribe.targetId) || ownedIds.has(room.bribe.judgeId))
    ) {
      room.bribe = null;
      room.judgeWalkGoal = null;
    }

    if (room.players.size === 0) {
      this.rooms.delete(code);
      return;
    }

    if (room.hostId && ownedIds.has(room.hostId)) {
      room.hostId = room.players.keys().next().value ?? null;
    }
    if (room.judgeId && ownedIds.has(room.judgeId)) {
      if (!room.lobbyStarted || room.activeLawsuit) {
        const remaining = Array.from(room.players.values());
        const preferred = room.activeLawsuit
          ? remaining.filter(
              (p) => p.id !== room.activeLawsuit!.plaintiffId && p.id !== room.activeLawsuit!.defendantId
            )
          : remaining;
        const pool = preferred.length > 0 ? preferred : remaining;
        const nextJudge = pool[Math.floor(Math.random() * pool.length)] ?? null;
        room.judgeId = nextJudge ? nextJudge.id : null;
        if (nextJudge) {
          nextJudge.role = 'judge';
          nextJudge.canWalk = false;
          nextJudge.magnetSuspended = false;
          this.movePlayerToRoleSpot(room, nextJudge, 'judge');
        }
      } else {
        room.judgeId = null;
      }
    }
    if (room.players.size < 3 && !room.activeLawsuit) {
      room.lobbyStarted = false;
      room.suerId = null;
      if (!room.judgeId) {
        const first = room.players.values().next().value as PlayerState | undefined;
        if (first) {
          room.judgeId = first.id;
          first.role = 'judge';
          first.canWalk = false;
          first.magnetSuspended = false;
          this.movePlayerToRoleSpot(room, first, 'judge');
        }
      }
    } else if (room.suerId && ownedIds.has(room.suerId)) {
      const nextSuer = this.pickNextSuer(room);
      room.suerId = nextSuer?.id ?? null;
      if (nextSuer) {
        nextSuer.role = 'plaintiff';
        nextSuer.magnetSuspended = false;
        this.movePlayerToRoleSpot(room, nextSuer, 'plaintiff');
      }
    }

    if (room.concertArena?.active) {
      if (room.judgeId) {
        const currentJudge = room.players.get(room.judgeId);
        if (currentJudge) {
          room.concertArena.judgeId = currentJudge.id;
          room.concertArena.judgeName = currentJudge.name;
        }
      } else {
        const first = room.players.values().next().value as PlayerState | undefined;
        if (first) {
          room.judgeId = first.id;
          first.role = 'judge';
          room.concertArena.judgeId = first.id;
          room.concertArena.judgeName = first.name;
        }
      }
    }

    this.broadcast(room, {
      type: 'player:left',
      playerId: client.id,
      newJudgeId: room.judgeId,
      newHostId: room.hostId,
    });
    this.broadcastSnapshot(room);

    if (player) {
      this.pushFeed(room, {
        id: makeId('msg'),
        senderName: 'Court Clerk',
        senderRole: 'system',
        text: `${player.name} left the courtroom.`,
        kind: 'system',
        timestamp: Date.now(),
      });
    }
  }

  private changePlayerRole(
    room: RoomState,
    player: PlayerState,
    newRole: CourtRole,
    witnessSide?: WitnessSide
  ): void {
    if (newRole === 'judge') {
      // Only claim Judge if there is no Judge or caller is current Judge
      if (room.judgeId && room.judgeId !== player.id) {
        const currentJudge = room.players.get(room.judgeId);
        if (currentJudge) {
          this.broadcast(room, {
            type: 'feed:item',
            item: {
              id: makeId('msg'),
              senderName: 'Court Clerk',
              senderRole: 'system',
              text: `${currentJudge.name} currently holds the gavel.`,
              kind: 'system',
              timestamp: Date.now(),
            },
          });
          return;
        }
      }
      room.judgeId = player.id;
    } else if (room.judgeId === player.id) {
      // Stepping down as Judge assigns next player automatically so a real Judge remains available
      const replacement = Array.from(room.players.values()).find((p) => p.id !== player.id);
      if (replacement) {
        replacement.role = 'judge';
        room.judgeId = replacement.id;
        this.broadcast(room, { type: 'player:updated', player: replacement });
      } else {
        room.judgeId = null;
      }
    }

    player.role = newRole;
    player.needsRoleChoice = false;
    player.canWalk = false;
    player.magnetSuspended = false;
    if (witnessSide) player.witnessSide = witnessSide;
    this.movePlayerToRoleSpot(room, player, newRole);
    this.pushFeed(room, {
      id: makeId('msg'),
      senderName: 'Court Clerk',
      senderRole: 'system',
      text: `${player.name} is now ${newRole.replace('_', ' ')}${player.seatedSeatId ? '' : ' (standing)'}.`,
      kind: 'system',
      timestamp: Date.now(),
    });
    this.broadcastSnapshot(room);
  }

  private movePlayerToRoleSpot(room: RoomState, player: PlayerState, role: CourtRole): void {
    const placement = resolveRolePlacement(role, player.id, room.players.values());
    player.seatedSeatId = placement.seatId;
    player.x = placement.x;
    player.y = placement.y;
    player.z = placement.z;
    player.yaw = placement.yaw;
    player.isMoving = false;
    player.isSprinting = false;
    player.vy = 0;
    this.broadcast(room, { type: 'player:updated', player });
  }

  private startJudgeReturnWalk(room: RoomState, judge: PlayerState): void {
    const placement = resolveRolePlacement('judge', judge.id, room.players.values());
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
      room.judgeWalkGoal = null;
      this.broadcast(room, { type: 'player:updated', player: judge });
      return;
    }
    const now = Date.now();
    const durationMs = clamp(Math.round((dist / 3.9) * 1000), 650, 2200);
    judge.seatedSeatId = null;
    judge.canWalk = false;
    judge.isMoving = true;
    judge.isSprinting = false;
    room.judgeWalkGoal = {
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
    this.broadcast(room, { type: 'player:updated', player: judge });
  }

  private pickNextSuer(room: RoomState, excludeId?: string, randomPick = false): PlayerState | null {
    const candidates = Array.from(room.players.values()).filter((p) => p.id !== room.judgeId);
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

  private assignLawsuitRoles(room: RoomState, lawsuit: LawsuitState): void {
    room.judgeId = null;
    const allPlayers = Array.from(room.players.values());
    for (const p of allPlayers) {
      p.seatedSeatId = null;
      p.canWalk = false;
      p.magnetSuspended = false;
      p.eliminatedUntil = 0;
      p.witnessSide = 'neutral';
      p.needsRoleChoice = false;
    }

    const plaintiff = room.players.get(lawsuit.plaintiffId);
    const defendant = room.players.get(lawsuit.defendantId);
    if (plaintiff) {
      plaintiff.role = 'plaintiff';
      plaintiff.witnessSide = 'plaintiff';
      this.movePlayerToRoleSpot(room, plaintiff, 'plaintiff');
    }
    if (defendant) {
      defendant.role = 'defendant';
      defendant.witnessSide = 'defendant';
      this.movePlayerToRoleSpot(room, defendant, 'defendant');
    }

    // Assign Judge AFTER the Suer picked the target; remaining players CHOOSE Witness or Lawyer!
    const others = allPlayers.filter((p) => p.id !== plaintiff?.id && p.id !== defendant?.id);
    if (others.length > 0) {
      const jIdx = Math.floor(Math.random() * others.length);
      const chosenJudge = others.splice(jIdx, 1)[0];
      room.judgeId = chosenJudge.id;
      chosenJudge.role = 'judge';
      this.movePlayerToRoleSpot(room, chosenJudge, 'judge');
    }

    for (const extra of others) {
      extra.role = 'witness';
      extra.witnessSide = 'neutral';
      extra.needsRoleChoice = true;
      extra.canWalk = false;
      this.movePlayerToRoleSpot(room, extra, 'witness');
    }
  }

  private promoteNextLawsuit(room: RoomState): void {
    if (room.activeLawsuit || room.lawsuitQueue.length === 0) return;
    const next = room.lawsuitQueue.shift()!;
    next.status = 'active';
    room.activeLawsuit = next;
    this.assignLawsuitRoles(room, next);
  }

  private pushFeed(room: RoomState, item: ChatFeedItem): void {
    room.feed.unshift(item);
    if (room.feed.length > 60) room.feed.pop();
    this.broadcast(room, { type: 'feed:item', item });
  }

  private buildSnapshot(room: RoomState): RoomSnapshot {
    return {
      roomCode: room.roomCode,
      roomName: room.roomName,
      hostId: room.hostId,
      judgeId: room.judgeId,
      lobbyStarted: room.lobbyStarted,
      suerId: room.suerId,
      orderLockActive: room.orderLockActive,
      players: Array.from(room.players.values()),
      activeLawsuit: room.activeLawsuit,
      lawsuitQueue: room.lawsuitQueue,
      pastVerdicts: room.pastVerdicts,
      objections: room.objections,
      props: Array.from(room.props.values()),
      feed: room.feed,
      lieDetector: room.lieDetector,
      bribe: room.bribe,
      fire: room.fire,
      paparazzi: room.paparazzi,
      boombox: room.boombox,
      smokeBomb: room.smokeBomb,
      concertArena: room.concertArena,
      wallPictures: room.wallPictures,
      serverTime: Date.now(),
    };
  }

  private broadcastSnapshot(room: RoomState): void {
    const msg: ServerMessage = { type: 'snapshot', snapshot: this.buildSnapshot(room) };
    this.broadcast(room, msg);
  }

  private send(client: ConnectedClient, msg: ServerMessage): void {
    if (client.ws.readyState === client.ws.OPEN) {
      client.ws.send(JSON.stringify(msg));
    }
  }

  private broadcast(room: RoomState, msg: ServerMessage): void {
    const payload = JSON.stringify(msg);
    for (const client of room.clients.values()) {
      if (client.ws.readyState === client.ws.OPEN) {
        client.ws.send(payload);
      }
    }
  }

  private broadcastExcept(room: RoomState, excludeId: string, msg: ServerMessage): void {
    const payload = JSON.stringify(msg);
    for (const client of room.clients.values()) {
      if (client.id !== excludeId && client.ws.readyState === client.ws.OPEN) {
        client.ws.send(payload);
      }
    }
  }

  private tick(): void {
    const now = Date.now();
    const dt = Math.min(0.08, (now - this.lastTickTime) / 1000);
    this.lastTickTime = now;
    this.tickCounter++;

    for (const [code, room] of this.rooms.entries()) {
      if (room.players.size === 0 && now - room.lastActivityAt > ROOM_IDLE_CLEANUP_MS) {
        this.rooms.delete(code);
        continue;
      }

      if (room.fire) {
        const fireEnd =
          room.fire.startedAt +
          room.fire.spreadDurationMs +
          room.fire.holdDurationMs +
          room.fire.fadeDurationMs;
        if (now >= fireEnd) {
          room.fire = null;
          this.broadcastSnapshot(room);
        }
      }

      if (room.smokeBomb) {
        const smokeEnd =
          room.smokeBomb.startedAt +
          room.smokeBomb.detonateAtMs +
          room.smokeBomb.tripDurationMs;
        if (now >= smokeEnd) {
          room.smokeBomb = null;
          this.broadcastSnapshot(room);
        }
      }

      if (room.paparazzi) {
        const pap = room.paparazzi;
        const elapsed = now - pap.startedAt;
        if (!pap.exploded && elapsed >= pap.durationMs) {
          pap.exploded = true;
          const target = room.players.get(pap.targetId);
          const bx = target ? target.x : pap.x;
          const by = target ? target.y + 1.0 : pap.y + 1.0;
          const bz = target ? target.z : pap.z;
          const eliminatedUntil = now + 4500;
          if (target) {
            target.eliminatedUntil = eliminatedUntil;
            target.seatedSeatId = null;
            target.activeEmote = null;
            if (target.heldPropId) {
              const held = room.props.get(target.heldPropId);
              if (held) held.heldById = null;
              target.heldPropId = null;
            }
            target.megaphoneActive = false;
            this.broadcast(room, { type: 'player:updated', player: target });
          }
          for (const prop of room.props.values()) {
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
          this.broadcast(room, {
            type: 'effect:paparazziExplode',
            targetId: pap.targetId,
            targetName: pap.targetName,
            x: bx,
            y: by,
            z: bz,
            eliminatedUntil,
          });
          this.broadcast(room, { type: 'effect:paperBurst', x: bx, y: by + 0.6, z: bz });
          this.pushFeed(room, {
            id: makeId('msg'),
            senderName: 'Court Clerk',
            senderRole: 'system',
            text: `😭💥 ${pap.targetName} couldn’t take the booing and EXPLODED IN ANXIETY AND PANIC!`,
            kind: 'verdict',
            timestamp: now,
          });
          this.broadcastSnapshot(room);
        } else if (elapsed >= pap.durationMs + 4500) {
          room.paparazzi = null;
          this.broadcastSnapshot(room);
        }
      }

      // Smooth Judge walking animation when walking up to collect a bribe
      if (room.judgeWalkGoal) {
        const wg = room.judgeWalkGoal;
        const judge = room.players.get(wg.judgeId);
        if (!judge) {
          room.judgeWalkGoal = null;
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
          this.broadcast(room, {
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
            room.judgeWalkGoal = null;
            this.broadcast(room, { type: 'player:updated', player: judge });
          }
        }
      }

      if (
        room.lieDetector &&
        room.lieDetector.active &&
        room.lieDetector.testingUntil > 0 &&
        now >= room.lieDetector.testingUntil
      ) {
        const result: 'truth' | 'lie' = room.lieDetectorPending ?? (Math.random() < 0.5 ? 'truth' : 'lie');
        room.lieDetectorPending = null;
        room.lieDetector.testingUntil = 0;
        room.lieDetector.result = result;
        this.broadcast(room, {
          type: 'effect:lieDetector',
          phase: result,
          x: room.lieDetector.x,
          y: room.lieDetector.y,
          z: room.lieDetector.z,
          targetName: room.lieDetector.targetName,
          rollId: room.lieDetector.rollId,
        });
        this.pushFeed(room, {
          id: makeId('msg'),
          senderName: 'Lie Detector',
          senderRole: 'system',
          text: `${room.lieDetector.targetName} result: ${result.toUpperCase()}!`,
          kind: 'system',
          timestamp: now,
        });
        this.broadcastSnapshot(room);
      }

      // Auto re-enter eliminated players after dramatic timeout
      for (const player of room.players.values()) {
        if (player.eliminatedUntil > 0 && now >= player.eliminatedUntil) {
          player.eliminatedUntil = 0;
          this.movePlayerToRoleSpot(room, player, player.role);
        }
        if (player.isRagdoll && now >= player.ragdollUntil) {
          player.isRagdoll = false;
          this.broadcast(room, { type: 'player:updated', player });
        }
      }

      // Simulate physics props
      let anyMoved = false;
      for (const prop of room.props.values()) {
        if (prop.heldById) continue;

        const inArena = Boolean(room.concertArena?.active);
        const bounds = inArena ? CONCERT_ARENA_BOUNDS : COURTROOM_BOUNDS;
        const speedSq = prop.vx * prop.vx + prop.vy * prop.vy + prop.vz * prop.vz;
        const rawFloorY = inArena ? getConcertArenaFloorY(prop.x, prop.z) : this.getFloorHeightAt(prop.x, prop.z);
        const floorY = rawFloorY + prop.halfHeight;
        const aboveFloor = prop.y > floorY + 0.008;

        if (speedSq > 0.0008 || aboveFloor || Math.abs(prop.avx) + Math.abs(prop.avy) + Math.abs(prop.avz) > 0.02) {
          anyMoved = true;
          prop.vy += GRAVITY * dt;
          prop.x += prop.vx * dt;
          prop.y += prop.vy * dt;
          prop.z += prop.vz * dt;
          integrateAngularVelocity(prop, dt);

          // Check desk top resting surface (only in Courtroom)
          const deskSurfaceY = inArena ? -1 : this.getSurfaceHeightAt(prop.x, prop.z, prop.y);
          const nextFloorY = (inArena ? getConcertArenaFloorY(prop.x, prop.z) : this.getFloorHeightAt(prop.x, prop.z)) + prop.halfHeight;
          const targetFloorY = Math.max(nextFloorY, deskSurfaceY + prop.halfHeight);
          let hitSurface = false;
          let hitNx = 0;
          let hitNy = 1;
          let hitNz = 0;

          if (prop.y <= targetFloorY) {
            prop.y = targetFloorY;
            hitSurface = true;
            if (Math.abs(prop.vy) > 1.2) {
              prop.vy = -prop.vy * 0.34;
            } else {
              prop.vy = 0;
            }
            prop.vx *= 0.84;
            prop.vz *= 0.84;
            prop.avx *= 0.78;
            prop.avy *= 0.78;
            prop.avz *= 0.78;
            if (Math.abs(prop.vx) < 0.04) prop.vx = 0;
            if (Math.abs(prop.vz) < 0.04) prop.vz = 0;
          }

          // Room wall bounces
          if (prop.x < bounds.minX + prop.radius) {
            prop.x = bounds.minX + prop.radius;
            prop.vx = Math.abs(prop.vx) * 0.48;
            hitSurface = true;
            hitNx = 1; hitNy = 0; hitNz = 0;
          } else if (prop.x > bounds.maxX - prop.radius) {
            prop.x = bounds.maxX - prop.radius;
            prop.vx = -Math.abs(prop.vx) * 0.48;
            hitSurface = true;
            hitNx = -1; hitNy = 0; hitNz = 0;
          }
          if (prop.z < bounds.minZ + prop.radius) {
            prop.z = bounds.minZ + prop.radius;
            prop.vz = Math.abs(prop.vz) * 0.48;
            hitSurface = true;
            hitNx = 0; hitNy = 0; hitNz = 1;
          } else if (prop.z > bounds.maxZ - prop.radius) {
            prop.z = bounds.maxZ - prop.radius;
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
            for (const p of room.players.values()) {
              if (p.eliminatedUntil > now) continue;
              if (isThrownConsumable && p.id === prop.thrownById && flightMs < 320) continue;
              const dx = p.x - prop.x;
              const dz = p.z - prop.z;
              const dy = p.y + 0.9 - prop.y;
              if (Math.hypot(dx, dz) < prop.radius + 0.52 && Math.abs(dy) < 1.15) {
                hitPlayer = p;
                break;
              }
            }
          }

          if (isThrownConsumable && (hitSurface || hitPlayer) && flightMs > 65) {
            if (prop.kind === 'tomato') {
              room.props.delete(prop.id);
              this.broadcast(room, { type: 'prop:removed', propId: prop.id });
              this.broadcast(room, {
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
                this.broadcast(room, {
                  type: 'player:ragdoll',
                  id: hitPlayer.id,
                  vx: 0,
                  vz: 0,
                  until: hitPlayer.ragdollUntil,
                });
                this.broadcast(room, { type: 'player:updated', player: hitPlayer });
              }
              continue;
            }
            if (prop.kind === 'dynamite') {
              const bx = prop.x;
              const by = Math.max(0.15, prop.y);
              const bz = prop.z;
              room.props.delete(prop.id);
              this.broadcast(room, { type: 'prop:removed', propId: prop.id });
              this.broadcast(room, { type: 'effect:dynamiteExplosion', x: bx, y: by, z: bz });
              this.broadcast(room, { type: 'effect:paperBurst', x: bx, y: by + 0.7, z: bz });
              this.broadcast(room, { type: 'effect:paperBurst', x: bx + 0.6, y: by + 1.1, z: bz - 0.6 });
              // Blast nearby props outward insanely violently across the whole courtroom!
              for (const other of room.props.values()) {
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
              // Shake nearly the entire room violently in place
              for (const p of room.players.values()) {
                if (p.eliminatedUntil > now) continue;
                if (Math.hypot(p.x - bx, p.z - bz) < 11.5) {
                  p.isRagdoll = true;
                  p.ragdollUntil = now + 2200;
                  this.broadcast(room, {
                    type: 'player:ragdoll',
                    id: p.id,
                    vx: 0,
                    vz: 0,
                    until: p.ragdollUntil,
                  });
                  this.broadcast(room, { type: 'player:updated', player: p });
                }
              }
              continue;
            }
            if (prop.kind === 'molotov') {
              const fx = prop.x;
              const fy = Math.max(0.05, Math.min(prop.y, 1.4));
              const fz = prop.z;
              const thrower = prop.thrownById ? room.players.get(prop.thrownById)?.name : undefined;
              room.props.delete(prop.id);
              this.broadcast(room, { type: 'prop:removed', propId: prop.id });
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
              room.fire = fire;
              this.broadcast(room, { type: 'effect:molotovFire', fire });
              this.pushFeed(room, {
                id: makeId('msg'),
                senderName: 'Court Clerk',
                senderRole: 'system',
                text: `🔥 ${thrower ? `${thrower} shattered a Molotov!` : 'A Molotov shattered!'} Flames are spreading across the entire courtroom!`,
                kind: 'system',
                timestamp: now,
              });
              this.broadcastSnapshot(room);
              continue;
            }
          }

          // Flying props wobble players briefly in place
          if (hitPlayer && !hitPlayer.isRagdoll && speedSq > 22) {
            hitPlayer.isRagdoll = true;
            hitPlayer.ragdollUntil = now + 1200;
            hitPlayer.ragdollVx = 0;
            hitPlayer.ragdollVz = 0;
            prop.vx *= -0.35;
            prop.vz *= -0.35;
            this.broadcast(room, {
              type: 'player:ragdoll',
              id: hitPlayer.id,
              vx: 0,
              vz: 0,
              until: hitPlayer.ragdollUntil,
            });
            this.broadcast(room, { type: 'player:updated', player: hitPlayer });
          }
        }
      }

      if (anyMoved || this.tickCounter % 4 === 0) {
        this.broadcast(room, {
          type: 'props:tick',
          props: Array.from(room.props.values()).map((p) => ({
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
  }

  private getFloorHeightAt(x: number, z: number): number {
    if (z < -5.35 && Math.abs(x) < 2.95) return COURTROOM_BOUNDS.daisY;
    if (z < -5.35 && x > -4.6 && x < -2.6) return COURTROOM_BOUNDS.witnessY;
    return 0;
  }

  private getSurfaceHeightAt(x: number, z: number, currentY: number): number {
    // Judge bench top
    if (z > -7.0 && z < -6.15 && Math.abs(x) < 2.2 && currentY > 1.25) return 1.48;
    // Plaintiff table top
    if (z > -3.05 && z < -2.05 && x > -5.5 && x < -1.6 && currentY > 0.65) return 0.80;
    // Defendant table top
    if (z > -3.05 && z < -2.05 && x > 1.6 && x < 5.5 && currentY > 0.65) return 0.80;
    return -1;
  }
}
