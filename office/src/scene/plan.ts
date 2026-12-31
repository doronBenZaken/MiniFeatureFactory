import { ROLES, type Role } from '../../../src/mastra/office/protocol';

/**
 * The floor plan as plain numbers, in metres: x runs east, z runs south, y is up.
 * Rooms stand in rows of three behind a corridor, and the shared room fills the south side.
 * The scene builder draws from this and the walkers find their way with it.
 */

export const ROOM = { w: 10, d: 8 };
export const COLUMNS = 3;
export const HALL = 2.6;
export const LOUNGE = { w: ROOM.w * COLUMNS, d: 8.6 };
/** Side corridor that links the rows, present when there is more than one. */
export const AISLE = 2.4;
export const DOOR = { from: 7.7, to: 9.2 };

export interface Point {
  x: number;
  z: number;
}

/** Where a person can settle. `face` is the heading in radians, 0 looks south. */
export interface Spot extends Point {
  id: string;
  face: number;
  pose: 'sit' | 'stand';
  seat: number;
  doing: 'work' | 'present' | 'eat' | 'coffee' | 'relax' | 'read' | 'pingpong' | 'arcade';
}

export interface RoomPlan extends Point {
  index: number;
  row: number;
  /** Undefined for a spare office. */
  app?: string;
  desks: Record<Role, Spot>;
  board: Spot;
}

export interface Rect {
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface Plan {
  rooms: RoomPlan[];
  rows: number;
  /** North edge of the building. */
  north: number;
  east: number;
  breaks: Spot[];
  grid: Grid;
}

const SOUTH = 0;
const NORTH = Math.PI;
const EAST = Math.PI / 2;
const WEST = -Math.PI / 2;

/** Desk places inside a room. The first three face you, the others show you their screens. */
export const DESK_X = [2.7, 5, 7.3] as const;
const FACING_YOU: readonly Role[] = ['product', 'ux', 'docs'];
const SCREENS_TO_YOU: readonly Role[] = ['testing', 'coder', 'reviewer'];

export const TABLES: readonly Point[] = [
  { x: 5.2, z: 2.35 },
  { x: 5.2, z: 6.15 },
];
export const HIGH_TABLES: readonly Point[] = [
  { x: 10, z: 2.1 },
  { x: 10, z: 6.4 },
];
export const PINGPONG: Point = { x: 14.7, z: 4.3 };
export const ARCADE: Point = { x: 18.4, z: 1.1 };
export const SOFAS = [
  { x: 23, z: 1.6, face: SOUTH, seats: 3 },
  { x: 20.2, z: 4.6, face: EAST, seats: 2 },
] as const;
export const BEANBAGS: readonly (Point & { face: number })[] = [
  { x: 25.7, z: 3.7, face: WEST },
  { x: 25.4, z: 5.9, face: NORTH + 0.7 },
  { x: 23, z: 7.1, face: NORTH },
];
export const ARMCHAIRS: readonly (Point & { face: number })[] = [
  { x: 28.7, z: 2.6, face: WEST },
  { x: 28.7, z: 5.6, face: WEST },
];

function breakSpots(): Spot[] {
  const spots: Spot[] = [];
  const add = (doing: Spot['doing'], x: number, z: number, face: number, seat: number) =>
    spots.push({ id: `${doing}-${spots.length}`, x, z, face, seat, pose: seat > 0 ? 'sit' : 'stand', doing });

  for (const table of TABLES) {
    for (const dx of [-1.1, 0, 1.1]) {
      add('eat', table.x + dx, table.z - 0.86, SOUTH, 0.46);
      add('eat', table.x + dx, table.z + 0.86, NORTH, 0.46);
    }
  }
  for (const table of HIGH_TABLES) {
    add('coffee', table.x - 0.72, table.z, EAST, 0.7);
    add('coffee', table.x + 0.72, table.z, WEST, 0.7);
  }
  add('pingpong', PINGPONG.x - 1.9, PINGPONG.z, EAST, 0);
  add('pingpong', PINGPONG.x + 1.9, PINGPONG.z, WEST, 0);
  add('arcade', ARCADE.x, ARCADE.z + 0.75, NORTH, 0);
  for (const sofa of SOFAS) {
    for (let i = 0; i < sofa.seats; i++) {
      const along = (i - (sofa.seats - 1) / 2) * 0.82;
      if (sofa.face === SOUTH) add('relax', sofa.x + along, sofa.z + 0.1, SOUTH, 0.42);
      else add('relax', sofa.x + 0.1, sofa.z + along, EAST, 0.42);
    }
  }
  for (const bag of BEANBAGS) add('relax', bag.x, bag.z, bag.face, 0.3);
  for (const chair of ARMCHAIRS) add('read', chair.x - 0.05, chair.z, chair.face, 0.42);
  add('coffee', 1.35, 2.5, WEST, 0);
  add('coffee', 1.35, 4.4, WEST, 0);
  add('coffee', 12.2, 7.9, NORTH, 0);
  add('relax', 17, 7.6, NORTH, 0);
  add('relax', 18, 7.5, NORTH - 0.4, 0);
  return spots;
}

/** Orders break spots so that any small group still fills both the dining and the chill side. */
export function spreadOut(spots: readonly Spot[]): Spot[] {
  const kinds = new Map<string, Spot[]>();
  for (const spot of spots) kinds.set(spot.doing, [...(kinds.get(spot.doing) ?? []), spot]);
  const order: Spot['doing'][] = ['pingpong', 'pingpong', 'eat', 'relax', 'eat', 'coffee', 'relax', 'eat', 'read', 'coffee', 'eat', 'relax', 'arcade'];
  const result: Spot[] = [];
  while (result.length < spots.length) {
    for (const kind of order) {
      const next = kinds.get(kind)?.shift();
      if (next) result.push(next);
    }
  }
  return result;
}

function roomPlan(index: number, app?: string): RoomPlan {
  const row = Math.floor(index / COLUMNS);
  const x = (index % COLUMNS) * ROOM.w;
  const z = -(row + 1) * (HALL + ROOM.d);
  const desk = (role: Role, dx: number, dz: number, face: number): Spot => ({
    id: `desk-${index}-${role}`,
    x: x + dx,
    z: z + dz,
    face,
    seat: 0.46,
    pose: 'sit',
    doing: 'work',
  });
  const desks = Object.fromEntries(
    ROLES.map((role) => {
      const front = FACING_YOU.indexOf(role);
      if (front >= 0) return [role, desk(role, DESK_X[front]!, 2.75, SOUTH)];
      return [role, desk(role, DESK_X[SCREENS_TO_YOU.indexOf(role)]!, 5.35, NORTH)];
    }),
  ) as Record<Role, Spot>;
  const board: Spot = { id: `board-${index}`, x: x + 7.5, z: z + 0.95, face: SOUTH, seat: 0, pose: 'stand', doing: 'present' };
  return { index, row, app, x, z, desks, board };
}

export function makePlan(apps: readonly string[]): Plan {
  const rows = Math.max(1, Math.ceil(apps.length / COLUMNS));
  const rooms = Array.from({ length: rows * COLUMNS }, (_, i) => roomPlan(i, apps[i]));
  const north = -rows * (HALL + ROOM.d);
  const east = LOUNGE.w + (rows > 1 ? AISLE : 0);
  return { rooms, rows, north, east, breaks: spreadOut(breakSpots()), grid: new Grid(north, east, obstacles(rooms)) };
}

function obstacles(rooms: readonly RoomPlan[]): Rect[] {
  const blocked: Rect[] = [];
  const centred = ({ x, z }: Point, w: number, d: number) => blocked.push({ x: x - w / 2, z: z - d / 2, w, d });
  for (const room of rooms) {
    blocked.push({ x: room.x, z: room.z - 0.1, w: ROOM.w, d: 0.4 });
    blocked.push({ x: room.x - 0.12, z: room.z, w: 0.3, d: ROOM.d });
    blocked.push({ x: room.x + ROOM.w - 0.12, z: room.z, w: 0.3, d: ROOM.d });
    blocked.push({ x: room.x, z: room.z + ROOM.d - 0.15, w: DOOR.from, d: 0.3 });
    blocked.push({ x: room.x + DOOR.to, z: room.z + ROOM.d - 0.15, w: ROOM.w - DOOR.to, d: 0.3 });
    if (room.app) blocked.push({ x: room.x + 1.6, z: room.z + 2.5, w: 6.8, d: 3.1 });
  }
  for (const table of TABLES) centred(table, 3.8, 2.2);
  for (const table of HIGH_TABLES) centred(table, 1.7, 0.8);
  centred(PINGPONG, 3, 1.7);
  centred(ARCADE, 0.9, 0.9);
  for (const sofa of SOFAS) centred(sofa, sofa.face === SOUTH ? 2.9 : 1, sofa.face === SOUTH ? 1 : 2.1);
  for (const bag of [...BEANBAGS, ...ARMCHAIRS]) centred(bag, 1, 1);
  centred({ x: 23, z: 4.4 }, 1.5, 0.9);
  blocked.push({ x: 0, z: 0.4, w: 0.9, d: 6.6 });
  for (const planter of PLANTERS) centred(planter, 2.6, 0.5);
  return blocked;
}

/** Low planters between the corridor and the shared room, with gaps to walk through. */
export const PLANTERS: readonly Point[] = [2.2, 6.2, 12, 16.2, 22.4, 26.6].map((x) => ({ x, z: 0.1 }));

const CELL = 0.3;

/** Walkable cells with A* over them. Seats sit inside furniture, so a path ends beside its seat. */
export class Grid {
  private readonly cols: number;
  private readonly rows: number;
  private readonly blocked: Uint8Array;

  constructor(
    private readonly north: number,
    east: number,
    rects: readonly Rect[],
  ) {
    this.cols = Math.ceil(east / CELL);
    this.rows = Math.ceil((LOUNGE.d - north) / CELL);
    this.blocked = new Uint8Array(this.cols * this.rows);
    for (let i = 0; i < this.blocked.length; i++) {
      const { x, z } = this.centre(i);
      if (rects.some((r) => x > r.x && x < r.x + r.w && z > r.z && z < r.z + r.d)) this.blocked[i] = 1;
    }
  }

  /** Points to walk through from one place to another, ending exactly at the target. */
  path(from: Point, to: Point): Point[] {
    const start = this.nearestFree(from);
    const goal = this.nearestFree(to);
    const cost = new Float64Array(this.blocked.length).fill(Infinity);
    const came = new Int32Array(this.blocked.length).fill(-1);
    const closed = new Uint8Array(this.blocked.length);
    const guess = (i: number) => {
      const dx = Math.abs((i % this.cols) - (goal % this.cols));
      const dz = Math.abs(Math.floor(i / this.cols) - Math.floor(goal / this.cols));
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
    };
    const open: [number, number][] = [[guess(start), start]];
    cost[start] = 0;
    while (open.length > 0) {
      const current = pop(open);
      if (current === goal) break;
      if (closed[current]) continue;
      closed[current] = 1;
      for (const [next, step] of this.neighbours(current)) {
        const total = cost[current]! + step;
        if (total >= cost[next]!) continue;
        cost[next] = total;
        came[next] = current;
        push(open, [total + guess(next), next]);
      }
    }
    if (cost[goal] === Infinity) return [to];
    const cells: number[] = [];
    for (let i = goal; i !== -1; i = came[i]!) cells.push(i);
    return [...this.straighten(cells.reverse().map((i) => this.centre(i))), { x: to.x, z: to.z }];
  }

  isFree({ x, z }: Point): boolean {
    const i = this.index(x, z);
    return i >= 0 && !this.blocked[i];
  }

  private centre(i: number): Point {
    return { x: ((i % this.cols) + 0.5) * CELL, z: this.north + (Math.floor(i / this.cols) + 0.5) * CELL };
  }

  private index(x: number, z: number): number {
    const col = Math.floor(x / CELL);
    const row = Math.floor((z - this.north) / CELL);
    return col < 0 || row < 0 || col >= this.cols || row >= this.rows ? -1 : row * this.cols + col;
  }

  private nearestFree(point: Point): number {
    let best = 0;
    let distance = Infinity;
    for (let i = 0; i < this.blocked.length; i++) {
      if (this.blocked[i]) continue;
      const { x, z } = this.centre(i);
      const d = (x - point.x) ** 2 + (z - point.z) ** 2;
      if (d < distance) [best, distance] = [i, d];
    }
    return best;
  }

  private *neighbours(i: number): Generator<[number, number]> {
    const col = i % this.cols;
    const row = Math.floor(i / this.cols);
    const free = (c: number, r: number) =>
      c >= 0 && r >= 0 && c < this.cols && r < this.rows && !this.blocked[r * this.cols + c];
    for (const [dx, dz] of STEPS) {
      if (!free(col + dx, row + dz)) continue;
      if (dx && dz && !(free(col + dx, row) && free(col, row + dz))) continue;
      yield [i + dx + dz * this.cols, dx && dz ? 1.414 : 1];
    }
  }

  /** Drops corners that a straight line can skip, so people don't walk in a staircase. */
  private straighten(points: Point[]): Point[] {
    const result = [points[0]!];
    let at = 0;
    while (at < points.length - 1) {
      let far = points.length - 1;
      while (far > at + 1 && !this.clear(points[at]!, points[far]!)) far--;
      result.push(points[far]!);
      at = far;
    }
    return result;
  }

  private clear(a: Point, b: Point): boolean {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL / 3));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (!this.isFree({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })) return false;
    }
    return true;
  }
}

const STEPS = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
] as const;

function push(heap: [number, number][], item: [number, number]): void {
  heap.push(item);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent]![0] <= heap[i]![0]) break;
    [heap[parent], heap[i]] = [heap[i]!, heap[parent]!];
    i = parent;
  }
}

function pop(heap: [number, number][]): number {
  const top = heap[0]!;
  const last = heap.pop()!;
  if (heap.length > 0) {
    heap[0] = last;
    let i = 0;
    for (;;) {
      let least = i;
      for (const child of [2 * i + 1, 2 * i + 2]) {
        if (child < heap.length && heap[child]![0] < heap[least]![0]) least = child;
      }
      if (least === i) break;
      [heap[least], heap[i]] = [heap[i]!, heap[least]!];
      i = least;
    }
  }
  return top[1];
}
