/**
 * Shared Concert Arena dimensions, walkable heightmap, seat banks, and clustered audience allocator.
 * Zero browser-only or Three.js imports so Node server and client share identical coordinates.
 */

export const CONCERT_ARENA_BOUNDS = {
  minX: -36.5,
  maxX: 36.5,
  minZ: -38.5,
  maxZ: 38.5,
  ceilingY: 26,
  stageY: 2.2,
  stageMinX: -16,
  stageMaxX: 16,
  stageMinZ: -37.5,
  stageMaxZ: -20,
  rampMinX: -3.2,
  rampMaxX: 3.2,
  rampStartZ: -20,
  rampEndZ: -15.5,
};

export const CONCERT_STAGE_SPOT = {
  x: 0,
  y: CONCERT_ARENA_BOUNDS.stageY,
  z: -26.2,
  yaw: 0, // Facing +Z out across the entire huge arena
};

export function getConcertArenaFloorY(x: number, z: number): number {
  const b = CONCERT_ARENA_BOUNDS;
  if (x >= b.stageMinX && x <= b.stageMaxX && z >= b.stageMinZ && z <= b.stageMaxZ) {
    return b.stageY;
  }
  // Center front ramp down from stage
  if (x >= b.rampMinX && x <= b.rampMaxX && z > b.rampStartZ && z <= b.rampEndZ) {
    const t = Math.max(0, Math.min(1, (b.rampEndZ - z) / (b.rampEndZ - b.rampStartZ)));
    return b.stageY * t;
  }
  // Side wing ramps
  if (
    ((x >= -15.6 && x <= -12.6) || (x >= 12.6 && x <= 15.6)) &&
    z > -20 &&
    z <= -16.5
  ) {
    const t = Math.max(0, Math.min(1, (-16.5 - z) / 3.5));
    return b.stageY * t;
  }
  return 0;
}

export interface ConcertSeatDef {
  id: string;
  bankId: string;
  indexInBank: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const yawTowardStage = (x: number, z: number): number =>
  Math.atan2(0 - x, -26.5 - z);

function buildConcertArenaSeats(): ConcertSeatDef[] {
  const seats: ConcertSeatDef[] = [];

  // Floor rows left & right of center runway (5 seats per bank)
  const floorZs = [-11.5, -7.0, -2.5, 2.0, 6.5, 11.0];
  const leftXs = [-12.6, -11.3, -10.0, -8.7, -7.4];
  const rightXs = [7.4, 8.7, 10.0, 11.3, 12.6];

  floorZs.forEach((z, zi) => {
    const bankL = `floor_l_${zi}`;
    leftXs.forEach((x, idx) => {
      seats.push({
        id: `arena_${bankL}_${idx}`,
        bankId: bankL,
        indexInBank: idx,
        x,
        y: 0,
        z,
        yaw: yawTowardStage(x, z),
      });
    });

    const bankR = `floor_r_${zi}`;
    rightXs.forEach((x, idx) => {
      seats.push({
        id: `arena_${bankR}_${idx}`,
        bankId: bankR,
        indexInBank: idx,
        x,
        y: 0,
        z,
        yaw: yawTowardStage(x, z),
      });
    });
  });

  // Raised stadium back risers (4 elevations x 2 sides)
  const tierDefs = [
    { z: 17.0, y: 0.9 },
    { z: 21.2, y: 1.85 },
    { z: 25.4, y: 2.8 },
    { z: 29.6, y: 3.75 },
  ];
  const tierLeftXs = [-9.6, -8.3, -7.0, -5.7, -4.4];
  const tierRightXs = [4.4, 5.7, 7.0, 8.3, 9.6];

  tierDefs.forEach((tier, ti) => {
    const bankL = `tier_l_${ti}`;
    tierLeftXs.forEach((x, idx) => {
      seats.push({
        id: `arena_${bankL}_${idx}`,
        bankId: bankL,
        indexInBank: idx,
        x,
        y: tier.y,
        z: tier.z,
        yaw: yawTowardStage(x, tier.z),
      });
    });

    const bankR = `tier_r_${ti}`;
    tierRightXs.forEach((x, idx) => {
      seats.push({
        id: `arena_${bankR}_${idx}`,
        bankId: bankR,
        indexInBank: idx,
        x,
        y: tier.y,
        z: tier.z,
        yaw: yawTowardStage(x, tier.z),
      });
    });
  });

  // Side balcony wings angled toward stage
  const sideZsA = [-9.0, -7.6, -6.2, -4.8, -3.4];
  const sideZsB = [2.4, 3.8, 5.2, 6.6, 8.0];
  [
    { bank: 'wing_l_low', x: -22.8, y: 1.25, zs: sideZsA },
    { bank: 'wing_l_high', x: -26.5, y: 2.45, zs: sideZsB },
    { bank: 'wing_r_low', x: 22.8, y: 1.25, zs: sideZsA },
    { bank: 'wing_r_high', x: 26.5, y: 2.45, zs: sideZsB },
  ].forEach((wing) => {
    wing.zs.forEach((z, idx) => {
      seats.push({
        id: `arena_${wing.bank}_${idx}`,
        bankId: wing.bank,
        indexInBank: idx,
        x: wing.x,
        y: wing.y,
        z,
        yaw: yawTowardStage(wing.x, z),
      });
    });
  });

  return seats;
}

export const CONCERT_ARENA_SEATS: ConcertSeatDef[] = buildConcertArenaSeats();

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Seats all audience members (including Judge during performance) across random spots
 * in the huge Concert Arena: mostly pairs (2 next to each other) and trios (3 next to
 * each other), with occasional solo people sitting by themselves.
 */
export function assignClusteredArenaSeats(
  playerIds: string[]
): Map<string, ConcertSeatDef> {
  const assignments = new Map<string, ConcertSeatDef>();
  if (playerIds.length === 0) return assignments;

  const shuffledPlayers = shuffle(playerIds);
  const groups: string[][] = [];
  let cursor = 0;

  while (cursor < shuffledPlayers.length) {
    const rem = shuffledPlayers.length - cursor;
    let size: number;
    if (rem === 1) {
      size = 1;
    } else if (rem === 2) {
      size = Math.random() < 0.78 ? 2 : 1;
    } else if (rem === 3) {
      size = Math.random() < 0.65 ? 3 : 2;
    } else if (rem === 4) {
      size = Math.random() < 0.62 ? 2 : 3;
    } else {
      const r = Math.random();
      if (r < 0.42) size = 2;
      else if (r < 0.80) size = 3;
      else size = 1;
    }
    groups.push(shuffledPlayers.slice(cursor, cursor + size));
    cursor += size;
  }

  // Group seats by bankId
  const bankMap = new Map<string, ConcertSeatDef[]>();
  for (const s of CONCERT_ARENA_SEATS) {
    let arr = bankMap.get(s.bankId);
    if (!arr) {
      arr = [];
      bankMap.set(s.bankId, arr);
    }
    arr.push(s);
  }
  for (const arr of bankMap.values()) {
    arr.sort((a, b) => a.indexInBank - b.indexInBank);
  }

  const unusedBanks = shuffle(Array.from(bankMap.keys()));
  const usedSeatIds = new Set<string>();

  for (const group of groups) {
    const gLen = group.length;
    let placed = false;

    const bankIdx = unusedBanks.findIndex((bId) => (bankMap.get(bId)?.length ?? 0) >= gLen);
    if (bankIdx !== -1) {
      const bankId = unusedBanks.splice(bankIdx, 1)[0];
      const bankSeats = bankMap.get(bankId)!;
      const maxStart = bankSeats.length - gLen;
      const start = Math.floor(Math.random() * (maxStart + 1));
      for (let i = 0; i < gLen; i++) {
        const seat = bankSeats[start + i];
        assignments.set(group[i], seat);
        usedSeatIds.add(seat.id);
      }
      placed = true;
    }

    if (!placed) {
      const fallbackSeats = shuffle(CONCERT_ARENA_SEATS.filter((s) => !usedSeatIds.has(s.id)));
      for (let i = 0; i < gLen; i++) {
        const seat = fallbackSeats[i] ?? CONCERT_ARENA_SEATS[i % CONCERT_ARENA_SEATS.length];
        assignments.set(group[i], seat);
        usedSeatIds.add(seat.id);
      }
    }
  }

  return assignments;
}
