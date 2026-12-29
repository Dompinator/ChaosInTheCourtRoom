/**
 * Shared types for Chaotic Courtroom client and authoritative WebSocket server.
 * Zero browser-only or image imports so Node/tsx can import cleanly.
 */

export type CourtRole =
  | 'judge'
  | 'plaintiff'
  | 'defendant'
  | 'lawyer_plaintiff'
  | 'lawyer_defendant'
  | 'witness'
  | 'spectator';

export type WitnessSide = 'plaintiff' | 'defendant' | 'neutral';

export type EmoteKind = 'cry' | 'laugh' | 'uwu';

export type PlayerGender = 'boy' | 'girl';

export type HairColorOption = 'grey' | 'brown' | 'blond' | 'orange';

export interface PlayerSkin {
  gender: PlayerGender;
  hairColor: HairColorOption;
  furry: boolean;
}

export const HAIR_COLOR_HEX: Record<HairColorOption, number> = {
  grey: 0x90959c,
  brown: 0x5c3820,
  blond: 0xe6c366,
  orange: 0xd96b27,
};

export type EvidencePropKind =
  | 'sandwich'
  | 'briefcase'
  | 'mug'
  | 'folder'
  | 'book'
  | 'stamp'
  | 'shoe'
  | 'pitcher';

export type PhysicsPropKind =
  | EvidencePropKind
  | 'tomato'
  | 'dynamite'
  | 'molotov'
  | 'confetti_cannon'
  | 'megaphone'
  | 'gavel'
  | 'chair'
  | 'paper_stack'
  | 'plant'
  | 'trash_can'
  | 'mic_stand';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface SeatDef {
  id: string;
  label: string;
  roleHint?: CourtRole;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface PlayerState {
  id: string;
  ownerId?: string;
  name: string;
  role: CourtRole;
  witnessSide: WitnessSide;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vy: number;
  isMoving: boolean;
  isSprinting: boolean;
  seatedSeatId: string | null;
  heldPropId: string | null;
  isRagdoll: boolean;
  ragdollUntil: number;
  ragdollVx: number;
  ragdollVz: number;
  eliminatedUntil: number; // > now means vanished after guilty explosion
  mutedByJudge: boolean;
  isSpeaking: boolean;
  speechLevel: number;
  outfitColor: string;
  wins: number;
  losses: number;
  guiltyCount: number;
  lastSpeechText: string | null;
  lastSpeechUntil: number;
  dynamiteCooldownUntil: number;
  molotovCooldownUntil?: number;
  canWalk: boolean; // True when acquitted (NOT GUILTY) so defendant can stand & walk around freely
  activeEmote: EmoteKind | null;
  emoteUntil: number;
  skin: PlayerSkin;
  megaphoneActive: boolean;
  magnetSuspended: boolean;
  needsRoleChoice?: boolean;
  joinedAt: number;
}

export interface LieDetectorState {
  active: boolean;
  targetId: string;
  targetName: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  onDesk: boolean;
  result: 'truth' | 'lie' | null;
  rollId: number;
  testingUntil: number;
}

export interface BribeState {
  active: boolean;
  targetId: string;
  targetName: string;
  judgeId: string;
  judgeName: string;
  startedAt: number;
  amount: number | null;
  completedAt: number | null;
  goalX: number;
  goalY: number;
  goalZ: number;
  goalYaw: number;
}

export interface EvidenceItem {
  id: string;
  lawsuitId: string;
  submittedById: string;
  submittedByName: string;
  title: string;
  description: string;
  propKind: EvidencePropKind;
  status: 'pending' | 'accepted' | 'rejected';
  propId: string | null;
  createdAt: number;
}

export interface ObjectionEvent {
  id: string;
  playerId: string;
  playerName: string;
  playerRole: CourtRole;
  reason: string;
  status: 'pending' | 'sustained' | 'overruled';
  createdAt: number;
}

export interface TestimonyEntry {
  id: string;
  witnessId: string;
  witnessName: string;
  side: WitnessSide;
  text: string;
  createdAt: number;
}

export interface LawsuitState {
  id: string;
  caseNumber: number;
  plaintiffId: string;
  plaintiffName: string;
  defendantId: string;
  defendantName: string;
  accusation: string;
  status: 'active' | 'queued' | 'concluded';
  verdict: 'guilty' | 'not_guilty' | null;
  calledWitnessId: string | null;
  evidence: EvidenceItem[];
  testimonies: TestimonyEntry[];
  createdAt: number;
  concludedAt: number | null;
}

export interface PhysicsPropState {
  id: string;
  kind: PhysicsPropKind;
  label: string;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  vx: number;
  vy: number;
  vz: number;
  avx: number;
  avy: number;
  avz: number;
  heldById: string | null;
  knockedOver: boolean;
  mass: number;
  radius: number;
  halfHeight: number;
  homeX: number;
  homeY: number;
  homeZ: number;
  canPickUp: boolean;
  canKnock: boolean;
  thrownAt?: number;
  thrownById?: string | null;
}

export interface VerdictRecord {
  id: string;
  caseNumber: number;
  plaintiffName: string;
  defendantName: string;
  accusation: string;
  verdict: 'guilty' | 'not_guilty';
  judgeName: string;
  timestamp: number;
}

export interface ChatFeedItem {
  id: string;
  senderName: string;
  senderRole: CourtRole | 'system';
  text: string;
  kind: 'speech' | 'system' | 'objection' | 'verdict' | 'evidence';
  timestamp: number;
}

export interface RoomSnapshot {
  roomCode: string;
  roomName: string;
  hostId: string | null;
  judgeId: string | null;
  lobbyStarted: boolean;
  suerId: string | null;
  orderLockActive: boolean;
  players: PlayerState[];
  activeLawsuit: LawsuitState | null;
  lawsuitQueue: LawsuitState[];
  pastVerdicts: VerdictRecord[];
  objections: ObjectionEvent[];
  props: PhysicsPropState[];
  feed: ChatFeedItem[];
  lieDetector: LieDetectorState | null;
  bribe?: BribeState | null;
  fire?: CourtroomFireState | null;
  paparazzi?: PaparazziEventState | null;
  boombox?: BoomboxState | null;
  smokeBomb?: SmokeBombEventState | null;
  concertArena?: ConcertArenaState | null;
  wallPictures?: string[];
  serverTime: number;
}

export interface ConcertArenaState {
  active: boolean;
  phase: 'intro' | 'performing';
  startedAt: number;
  judgeId: string;
  judgeName: string;
  performerId: string | null;
  performerName: string | null;
  songPath: string | null;
  songTitle: string | null;
  songStartedAt: number;
}

export interface SmokeBombEventState {
  active: boolean;
  startedAt: number;
  detonateAtMs: number;
  tripDurationMs: number;
  judgeId: string;
  judgeName: string;
}

export interface BoomboxState {
  active: boolean;
  startedAt: number;
  judgeId: string;
  judgeName: string;
}

export interface PaparazziEventState {
  active: boolean;
  targetId: string;
  targetName: string;
  x: number;
  y: number;
  z: number;
  startedAt: number;
  durationMs: number;
  booAtMs: number;
  exploded: boolean;
}

export interface CourtroomFireState {
  active: boolean;
  originX: number;
  originY: number;
  originZ: number;
  startedAt: number;
  spreadDurationMs: number;
  holdDurationMs: number;
  fadeDurationMs: number;
  thrownByName?: string;
}

export interface LobbySummary {
  roomCode: string;
  roomName: string;
  playerCount: number;
  activeCase: string | null;
  createdAt: number;
}

export const ROLE_LABELS: Record<CourtRole, string> = {
  judge: 'Judge',
  plaintiff: 'Plaintiff',
  defendant: 'Defendant',
  lawyer_plaintiff: 'Plaintiff Lawyer',
  lawyer_defendant: 'Defense Lawyer',
  witness: 'Witness',
  spectator: 'Spectator',
};

export const ROLE_COLORS: Record<CourtRole, string> = {
  judge: '#d4a24c',
  plaintiff: '#4d8cd6',
  defendant: '#c75c42',
  lawyer_plaintiff: '#3b6ea5',
  lawyer_defendant: '#b0483a',
  witness: '#6f9c72',
  spectator: '#9c9286',
};

export const ACCUSATION_PRESETS: string[] = [
  'Stealing someone’s sandwich from the break room',
  'Looking deeply suspicious during quiet time',
  'Existing within 12 feet of the Judge’s bench',
  'Refusing to share french fries after saying they weren’t hungry',
  'Knocking over a perfectly good courtroom chair',
  'Sneezing aggressively during closing arguments',
  'Bringing a loud mechanical keyboard into the gallery',
  'Parking diagonally across two imaginary spots',
];

export const COURTROOM_BOUNDS = {
  minX: -8.2,
  maxX: 8.2,
  minZ: -9.8,
  maxZ: 10.1,
  floorY: 0,
  daisY: 0.45,
  witnessY: 0.32,
  ceilingY: 7.4,
};

/**
 * Shared seat coordinates used identically by server validation and 3D courtroom builder.
 */
export const COURTROOM_SEATS: SeatDef[] = [
  // Judge Throne on elevated dais riser (high commanding view over entire courtroom)
  { id: 'judge_throne', label: 'Judge’s Bench', roleHint: 'judge', x: 0, y: 0.88, z: -7.55, yaw: 0 },
  // Witness Stand (left of Judge facing room)
  { id: 'witness_stand', label: 'Witness Stand', roleHint: 'witness', x: -3.55, y: 0.32, z: -6.15, yaw: 0.35 },
  // Plaintiff table (left well, looking toward Judge) — 2 lawyer seats directly next to Plaintiff
  { id: 'plaintiff_seat_0', label: 'Plaintiff Seat', roleHint: 'plaintiff', x: -3.15, y: 0, z: -1.45, yaw: Math.PI },
  { id: 'plaintiff_lawyer_1', label: 'Plaintiff Counsel', roleHint: 'lawyer_plaintiff', x: -4.25, y: 0, z: -1.45, yaw: Math.PI },
  { id: 'plaintiff_lawyer_2', label: 'Plaintiff Co-Counsel', roleHint: 'lawyer_plaintiff', x: -2.05, y: 0, z: -1.45, yaw: Math.PI },
  // Defendant table (right well, looking toward Judge) — 2 lawyer seats directly next to Defendant
  { id: 'defendant_seat_0', label: 'Defendant Seat', roleHint: 'defendant', x: 3.15, y: 0, z: -1.45, yaw: Math.PI },
  { id: 'defendant_lawyer_1', label: 'Defense Counsel', roleHint: 'lawyer_defendant', x: 4.25, y: 0, z: -1.45, yaw: Math.PI },
  { id: 'defendant_lawyer_2', label: 'Defense Co-Counsel', roleHint: 'lawyer_defendant', x: 2.05, y: 0, z: -1.45, yaw: Math.PI },
  // Gallery Pews (Row 1..4, left and right of aisle)
  ...[-4.6, -3.4, -2.2, 2.2, 3.4, 4.6].flatMap((x, xi) =>
    [3.35, 5.1, 6.85, 8.6].map((z, zi) => ({
      id: `pew_${zi}_${xi}`,
      label: `Gallery Pew ${zi + 1}`,
      roleHint: 'spectator' as CourtRole,
      x,
      y: 0,
      z,
      yaw: Math.PI,
    }))
  ),
];

export interface RolePlacement {
  seatId: string | null;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/**
 * Resolves a player's fixed seat (or standing overflow spot when all seats for their role are taken).
 * Keeps seated and standing placement identical across the Node WebSocket server and PeerJS host sim.
 */
export function resolveRolePlacement(
  role: CourtRole,
  playerId: string,
  allPlayers: Iterable<PlayerState>
): RolePlacement {
  const others: PlayerState[] = [];
  const occupiedSeatIds = new Set<string>();
  for (const p of allPlayers) {
    if (p.id === playerId) continue;
    others.push(p);
    if (p.seatedSeatId) occupiedSeatIds.add(p.seatedSeatId);
  }

  const pickSeat = (candidateIds: string[]): SeatDef | null => {
    for (const sid of candidateIds) {
      if (!occupiedSeatIds.has(sid)) {
        const seat = COURTROOM_SEATS.find((s) => s.id === sid);
        if (seat) return seat;
      }
    }
    return null;
  };

  if (role === 'judge') {
    const throne = COURTROOM_SEATS.find((s) => s.id === 'judge_throne')!;
    return { seatId: throne.id, x: throne.x, y: throne.y, z: throne.z, yaw: throne.yaw };
  }

  if (role === 'plaintiff') {
    const seat = pickSeat(['plaintiff_seat_0', 'plaintiff_lawyer_1', 'plaintiff_lawyer_2']);
    if (seat) return { seatId: seat.id, x: seat.x, y: seat.y, z: seat.z, yaw: seat.yaw };
    return { seatId: null, x: -3.15, y: 0, z: -0.25, yaw: Math.PI };
  }

  if (role === 'defendant') {
    const seat = pickSeat(['defendant_seat_0', 'defendant_lawyer_1', 'defendant_lawyer_2']);
    if (seat) return { seatId: seat.id, x: seat.x, y: seat.y, z: seat.z, yaw: seat.yaw };
    return { seatId: null, x: 3.15, y: 0, z: -0.25, yaw: Math.PI };
  }

  const pickStandingAroundClient = (
    side: 'plaintiff' | 'defendant',
    standingIndex: number
  ): RolePlacement => {
    const cx = side === 'plaintiff' ? -3.15 : 3.15;
    const cz = -1.45;
    const dir = side === 'plaintiff' ? 1 : -1;
    // Closest curated standing spots wrapping around the client & their 2 chairs (clear of table)
    const innerRing: Array<[number, number]> = [
      [cx, cz + 1.05],
      [cx - dir * 1.0, cz + 0.98],
      [cx + dir * 1.0, cz + 0.98],
      [cx - dir * 2.15, cz + 0.15],
      [cx + dir * 2.15, cz + 0.15],
      [cx - dir * 2.05, cz + 1.02],
      [cx + dir * 2.05, cz + 1.02],
      [cx - dir * 0.55, cz + 1.85],
      [cx + dir * 0.55, cz + 1.85],
      [cx - dir * 1.55, cz + 1.85],
      [cx + dir * 1.55, cz + 1.85],
    ];
    if (standingIndex < innerRing.length) {
      const [rx, rz] = innerRing[standingIndex];
      return {
        seatId: null,
        x: Math.max(COURTROOM_BOUNDS.minX + 0.65, Math.min(COURTROOM_BOUNDS.maxX - 0.65, rx)),
        y: 0,
        z: Math.max(COURTROOM_BOUNDS.minZ + 0.8, Math.min(COURTROOM_BOUNDS.maxZ - 0.8, rz)),
        yaw: Math.PI,
      };
    }
    // Infinite concentric rings around the client (skipping the counsel table footprint)
    const tableCenterX = side === 'plaintiff' ? -3.55 : 3.55;
    let remaining = standingIndex - innerRing.length;
    for (let ring = 1; ring <= 24; ring++) {
      const radius = 2.45 + ring * 0.78;
      const count = Math.max(10, Math.floor((2 * Math.PI * radius) / 0.82));
      for (let i = 0; i < count; i++) {
        // Start directly behind client (+Z) and alternate outward
        const t = i % 2 === 0 ? i / 2 : -Math.ceil(i / 2);
        const angle = (t / count) * Math.PI * 2;
        const x = cx + Math.sin(angle) * radius * dir;
        const z = cz + Math.cos(angle) * radius;
        const inTable =
          x > tableCenterX - 2.35 &&
          x < tableCenterX + 2.35 &&
          z > -3.45 &&
          z < -1.65;
        if (inTable) continue;
        if (
          x < COURTROOM_BOUNDS.minX + 0.65 ||
          x > COURTROOM_BOUNDS.maxX - 0.65 ||
          z < COURTROOM_BOUNDS.minZ + 0.85 ||
          z > COURTROOM_BOUNDS.maxZ - 0.65
        ) {
          continue;
        }
        if (remaining === 0) {
          return { seatId: null, x, y: 0, z, yaw: Math.PI };
        }
        remaining--;
      }
    }
    // Final fallback keeps every infinite lawyer inside the courtroom around the client
    const angle = standingIndex * 2.39996;
    const x = Math.max(
      COURTROOM_BOUNDS.minX + 0.65,
      Math.min(COURTROOM_BOUNDS.maxX - 0.65, cx + Math.cos(angle) * 2.6)
    );
    const z = Math.max(-1.1, Math.min(COURTROOM_BOUNDS.maxZ - 0.8, cz + Math.abs(Math.sin(angle)) * 3.8 + 0.9));
    return { seatId: null, x, y: 0, z, yaw: Math.PI };
  };

  if (role === 'lawyer_plaintiff') {
    const seat = pickSeat(['plaintiff_lawyer_1', 'plaintiff_lawyer_2']);
    if (seat) return { seatId: seat.id, x: seat.x, y: seat.y, z: seat.z, yaw: seat.yaw };
    const standingCount = others.filter((p) => p.role === 'lawyer_plaintiff' && !p.seatedSeatId).length;
    return pickStandingAroundClient('plaintiff', standingCount);
  }

  if (role === 'lawyer_defendant') {
    const seat = pickSeat(['defendant_lawyer_1', 'defendant_lawyer_2']);
    if (seat) return { seatId: seat.id, x: seat.x, y: seat.y, z: seat.z, yaw: seat.yaw };
    const standingCount = others.filter((p) => p.role === 'lawyer_defendant' && !p.seatedSeatId).length;
    return pickStandingAroundClient('defendant', standingCount);
  }

  if (role === 'witness') {
    const seat = pickSeat(['witness_stand']);
    if (seat) return { seatId: seat.id, x: seat.x, y: seat.y, z: seat.z, yaw: seat.yaw };
    // Witness stand taken -> stand neatly in the waiting witness line on the left wall!
    const standingCount = others.filter((p) => p.role === 'witness' && !p.seatedSeatId).length;
    const col = standingCount % 4;
    const row = Math.floor(standingCount / 4);
    const x = Math.max(-7.4, -5.2 - (col % 3) * 0.82);
    const z = Math.min(-3.6, -6.1 + row * 0.85 + (col === 3 ? 0.45 : 0));
    return { seatId: null, x, y: 0, z, yaw: 0.48 };
  }

  // Spectator: fill gallery pews front-to-back, otherwise stand along back wall
  const pewIds = COURTROOM_SEATS.filter((s) => s.id.startsWith('pew_')).map((s) => s.id);
  const pewSeat = pickSeat(pewIds);
  if (pewSeat) return { seatId: pewSeat.id, x: pewSeat.x, y: pewSeat.y, z: pewSeat.z, yaw: pewSeat.yaw };
  const standingCount = others.filter((p) => p.role === 'spectator' && !p.seatedSeatId).length;
  const x = Math.max(-7.2, Math.min(7.2, -5.4 + (standingCount % 12) * 0.98));
  const z = Math.min(9.55, 9.35);
  return { seatId: null, x, y: 0, z, yaw: Math.PI };
}


export type ClientMessage =
  | { type: 'room:create'; roomName?: string; playerName: string }
  | { type: 'room:join'; roomCode: string; playerName: string }
  | { type: 'room:leave' }
  | { type: 'lobby:start' }
  | { type: 'room:pickMidJoinRole'; role: 'witness' | 'judge' }
  | { type: 'role:choose'; role: 'witness' | 'lawyer_plaintiff' | 'lawyer_defendant' }
  | { type: 'player:move'; x: number; y: number; z: number; yaw: number; vy: number; isMoving: boolean; isSprinting: boolean }
  | { type: 'player:role'; role: CourtRole; witnessSide?: WitnessSide }
  | { type: 'player:sit'; seatId: string | null }
  | { type: 'player:speech'; text: string }
  | { type: 'player:voiceState'; isSpeaking: boolean; speechLevel: number }
  | { type: 'lawsuit:file'; defendantId: string; accusation: string }
  | { type: 'lawsuit:activateNext' }
  | { type: 'lawsuit:close' }
  | { type: 'evidence:submit'; title: string; description: string; propKind: EvidencePropKind }
  | { type: 'evidence:review'; evidenceId: string; status: 'accepted' | 'rejected' }
  | { type: 'objection:shout'; reason?: string }
  | { type: 'objection:rule'; objectionId: string; status: 'sustained' | 'overruled' }
  | { type: 'witness:call'; witnessId: string }
  | { type: 'witness:testify'; text: string; side?: WitnessSide }
  | { type: 'judge:verdict'; verdict: 'guilty' | 'not_guilty' }
  | { type: 'judge:gavel'; intensity?: 'normal' | 'heavy' }
  | { type: 'judge:orderLock'; active: boolean }
  | { type: 'judge:mutePlayer'; targetId: string; muted: boolean }
  | { type: 'judge:transfer'; targetId: string }
  | { type: 'judge:clearBlood' }
  | { type: 'prop:pickup'; propId: string }
  | { type: 'prop:drop' }
  | { type: 'prop:throw'; dirX: number; dirY: number; dirZ: number; power?: number }
  | { type: 'prop:knock'; propId: string; dirX: number; dirZ: number; power?: number }
  | { type: 'prop:resetAll' }
  | { type: 'item:equip'; kind: 'tomato' | 'dynamite' | 'molotov' | 'confetti_cannon' | 'megaphone' }
  | { type: 'item:fireConfetti'; dirX: number; dirY: number; dirZ: number }
  | { type: 'item:toggleMegaphone'; active?: boolean }
  | { type: 'lieDetector:start'; targetId: string }
  | { type: 'lieDetector:trigger' }
  | { type: 'lieDetector:dismiss' }
  | { type: 'bribe:start'; targetId: string }
  | { type: 'bribe:submit'; amount: number }
  | { type: 'bribe:cancel' }
  | { type: 'judge:returnBench' }
  | { type: 'judge:toggleMagnet'; targetId: string }
  | { type: 'judge:toggleBoombox' }
  | { type: 'judge:fart'; targetId: string }
  | { type: 'judge:smokeBomb' }
  | { type: 'judge:startConcert' }
  | { type: 'judge:concertStartShow' }
  | { type: 'judge:concertSkip'; keepPerformer?: boolean }
  | { type: 'judge:endConcert' }
  | { type: 'player:emote'; emote: EmoteKind }
  | { type: 'player:skin'; skin: PlayerSkin }
  | { type: 'player:reenter' }
  | { type: 'local:add' }
  | { type: 'local:switch'; targetId: string }
  | { type: 'rtc:offer'; targetId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'rtc:answer'; targetId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'rtc:ice'; targetId: string; candidate: RTCIceCandidateInit };

export type ServerMessage =
  | { type: 'welcome'; playerId: string; snapshot: RoomSnapshot }
  | { type: 'snapshot'; snapshot: RoomSnapshot }
  | { type: 'error'; message: string }
  | { type: 'player:joined'; player: PlayerState }
  | { type: 'player:left'; playerId: string; newJudgeId: string | null; newHostId: string | null }
  | { type: 'player:moved'; id: string; x: number; y: number; z: number; yaw: number; vy: number; isMoving: boolean; isSprinting: boolean }
  | { type: 'player:updated'; player: PlayerState }
  | { type: 'player:ragdoll'; id: string; vx: number; vz: number; until: number }
  | { type: 'props:tick'; props: Array<Pick<PhysicsPropState, 'id' | 'x' | 'y' | 'z' | 'qx' | 'qy' | 'qz' | 'qw' | 'vx' | 'vy' | 'vz' | 'heldById' | 'knockedOver'>> }
  | { type: 'prop:spawned'; prop: PhysicsPropState }
  | { type: 'prop:removed'; propId: string }
  | { type: 'props:full'; props: PhysicsPropState[] }
  | { type: 'effect:gavel'; judgeId: string; intensity: 'normal' | 'heavy' }
  | { type: 'effect:objection'; objection: ObjectionEvent }
  | { type: 'effect:paperBurst'; x: number; y: number; z: number }
  | { type: 'effect:tomatoSplash'; x: number; y: number; z: number; nx: number; ny: number; nz: number }
  | { type: 'effect:dynamiteExplosion'; x: number; y: number; z: number }
  | { type: 'effect:molotovFire'; fire: CourtroomFireState }
  | { type: 'effect:confettiBlast'; x: number; y: number; z: number; dirX: number; dirY: number; dirZ: number }
  | { type: 'effect:lieDetector'; phase: 'scan' | 'truth' | 'lie'; x: number; y: number; z: number; targetName: string; rollId: number }
  | { type: 'effect:bribe'; targetId: string; targetName: string; judgeId: string; judgeName: string; amount: number; x: number; y: number; z: number }
  | { type: 'effect:magnet'; targetId: string; active: boolean; x: number; y: number; z: number }
  | { type: 'effect:boombox'; boombox: BoomboxState | null }
  | { type: 'effect:fart'; targetId: string; targetName: string; x: number; y: number; z: number; yaw: number }
  | { type: 'effect:smokeBomb'; event: SmokeBombEventState }
  | { type: 'effect:concert'; concertArena: ConcertArenaState | null }
  | { type: 'effect:clearBlood' }
  | { type: 'effect:verdict'; record: VerdictRecord; defendantId: string; defendantPos: Vec3; eliminatedUntil: number; paparazzi?: boolean }
  | { type: 'effect:paparazziStart'; event: PaparazziEventState }
  | { type: 'effect:paparazziExplode'; targetId: string; targetName: string; x: number; y: number; z: number; eliminatedUntil: number }
  | { type: 'effect:witnessCalled'; witnessId: string; witnessName: string; x: number; y: number; z: number }
  | { type: 'effect:emote'; playerId: string; emote: EmoteKind; until: number }
  | { type: 'feed:item'; item: ChatFeedItem }
  | { type: 'local:switched'; playerId: string }
  | { type: 'rtc:offer'; fromId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'rtc:answer'; fromId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'rtc:ice'; fromId: string; candidate: RTCIceCandidateInit };

export function computeLieDetectorPlacement(target: PlayerState): {
  judgeX: number;
  judgeY: number;
  judgeZ: number;
  judgeYaw: number;
  machineX: number;
  machineY: number;
  machineZ: number;
  machineYaw: number;
  onDesk: boolean;
} {
  const clampVal = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

  // Seated at Plaintiff or Defendant counsel table (desk top y = 0.80, z = -2.55)
  if (
    target.seatedSeatId &&
    (target.seatedSeatId.startsWith('plaintiff_') || target.seatedSeatId.startsWith('defendant_'))
  ) {
    const judgeX = clampVal(target.x, -5.2, 5.2);
    const judgeY = 0;
    const judgeZ = -3.45;
    const judgeYaw = Math.atan2(target.x - judgeX, target.z - judgeZ);
    const machineX = clampVal(target.x + (target.x < 0 ? 0.56 : -0.56), -5.2, 5.2);
    const machineY = 0.8;
    const machineZ = -2.42;
    const machineYaw = Math.atan2(judgeX - machineX, judgeZ - machineZ);
    return { judgeX, judgeY, judgeZ, judgeYaw, machineX, machineY, machineZ, machineYaw, onDesk: true };
  }

  // Seated at Witness Stand
  if (target.seatedSeatId === 'witness_stand') {
    const judgeX = -2.85;
    const judgeY = 0;
    const judgeZ = -4.55;
    const judgeYaw = Math.atan2(target.x - judgeX, target.z - judgeZ);
    const machineX = -2.05;
    const machineY = 0;
    const machineZ = -5.75;
    const machineYaw = Math.atan2(judgeX - machineX, judgeZ - machineZ);
    return { judgeX, judgeY, judgeZ, judgeYaw, machineX, machineY, machineZ, machineYaw, onDesk: false };
  }

  // Standing player or gallery pew: stand right in front of them, cart beside them
  const fwdX = Math.sin(target.yaw);
  const fwdZ = Math.cos(target.yaw);
  const judgeX = clampVal(target.x + fwdX * 1.45, COURTROOM_BOUNDS.minX + 0.6, COURTROOM_BOUNDS.maxX - 0.6);
  const judgeZ = clampVal(target.z + fwdZ * 1.45, COURTROOM_BOUNDS.minZ + 0.6, COURTROOM_BOUNDS.maxZ - 0.6);
  const judgeY = Math.abs(judgeX) <= 2.6 && judgeZ <= -6.4 ? COURTROOM_BOUNDS.daisY : 0;
  const judgeYaw = Math.atan2(target.x - judgeX, target.z - judgeZ);

  // Place cart slightly off to target's side (between player and judge)
  const rightX = Math.cos(target.yaw);
  const rightZ = -Math.sin(target.yaw);
  const sideSign = target.x > 4.5 ? -1 : 1;
  const machineX = clampVal(
    target.x + rightX * 0.85 * sideSign + fwdX * 0.35,
    COURTROOM_BOUNDS.minX + 0.6,
    COURTROOM_BOUNDS.maxX - 0.6
  );
  const machineZ = clampVal(
    target.z + rightZ * 0.85 * sideSign + fwdZ * 0.35,
    COURTROOM_BOUNDS.minZ + 0.6,
    COURTROOM_BOUNDS.maxZ - 0.6
  );
  const machineY = 0;
  const machineYaw = Math.atan2(judgeX - machineX, judgeZ - machineZ);

  return { judgeX, judgeY, judgeZ, judgeYaw, machineX, machineY, machineZ, machineYaw, onDesk: false };
}

export function computeBribeSpot(target: PlayerState): {
  judgeX: number;
  judgeY: number;
  judgeZ: number;
  judgeYaw: number;
} {
  const clampVal = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  if (
    target.seatedSeatId &&
    (target.seatedSeatId.startsWith('plaintiff_') || target.seatedSeatId.startsWith('defendant_'))
  ) {
    const judgeX = clampVal(target.x, -5.2, 5.2);
    const judgeY = 0;
    const judgeZ = -3.45;
    const judgeYaw = Math.atan2(target.x - judgeX, target.z - judgeZ);
    return { judgeX, judgeY, judgeZ, judgeYaw };
  }
  if (target.seatedSeatId === 'witness_stand') {
    const judgeX = -2.85;
    const judgeY = 0;
    const judgeZ = -4.55;
    const judgeYaw = Math.atan2(target.x - judgeX, target.z - judgeZ);
    return { judgeX, judgeY, judgeZ, judgeYaw };
  }
  const fwdX = Math.sin(target.yaw);
  const fwdZ = Math.cos(target.yaw);
  const judgeX = clampVal(target.x + fwdX * 1.4, COURTROOM_BOUNDS.minX + 0.6, COURTROOM_BOUNDS.maxX - 0.6);
  const judgeZ = clampVal(target.z + fwdZ * 1.4, COURTROOM_BOUNDS.minZ + 0.6, COURTROOM_BOUNDS.maxZ - 0.6);
  const judgeY = Math.abs(judgeX) <= 2.6 && judgeZ <= -6.4 ? COURTROOM_BOUNDS.daisY : 0;
  const judgeYaw = Math.atan2(target.x - judgeX, target.z - judgeZ);
  return { judgeX, judgeY, judgeZ, judgeYaw };
}
