import * as THREE from 'three';
import { ROLES, type Role } from '../../../src/mastra/office/protocol';
import { Kit, floor, pattern } from './kit';
import {
  ARCADE, ARMCHAIRS, BEANBAGS, COLUMNS, DOOR, HALL, HIGH_TABLES, LOUNGE, PINGPONG, PLANTERS, ROOM, SOFAS, TABLES,
  type Plan, type RoomPlan,
} from './plan';
import { Screen, floorText } from './screens';

/** Everything that doesn't move. All furniture is modelled here in code, so there are no asset files or asset licences. */

const OAK = '#c99a66';
const OAK_LIGHT = '#dcb888';
const WHITE = '#f7f5f0';
const DARK = '#2a2d33';
const WALL = '#f1ede4';
const LEAF = ['#3f7d4f', '#5a9a5e', '#2f6644'];

export interface RoomFixtures {
  board?: Screen;
  monitors: Partial<Record<Role, Screen[]>>;
}

export interface Building {
  group: THREE.Group;
  rooms: RoomFixtures[];
  ball: THREE.Object3D;
  arcade: Screen;
  /** Where evening lamps go. */
  lamps: THREE.Vector3[];
}

export function build(plan: Plan, names: readonly string[], colors: readonly string[]): Building {
  const group = new THREE.Group();
  const kit = new Kit();
  const lamps: THREE.Vector3[] = [];
  shell(plan, group, kit);
  const rooms = plan.rooms.map((room) => {
    const color = colors[room.index]!;
    glazing(room, group, kit);
    if (!room.app) {
      spare(room, group, kit);
      return { monitors: {} };
    }
    lamps.push(new THREE.Vector3(room.x + 5, 2.6, room.z + 4));
    return office(room, names[room.index]!, color, group, kit);
  });
  lounge(kit, lamps);
  group.add(kit.build());
  const ball = new Kit().ball(0.05, '#ff7a1a', 0, 0, 0).build();
  const arcade = new Screen(0.52, 0.42, 128);
  arcade.mesh.position.set(ARCADE.x, 1.27, ARCADE.z + 0.235);
  arcade.mesh.rotation.x = -0.25;
  group.add(ball, arcade.mesh);
  return { group, rooms, ball, arcade, lamps };
}

function shell(plan: Plan, group: THREE.Group, kit: Kit): void {
  const planks = pattern(2.4, (g, px) => {
    const tones = ['#d8b386', '#cfa777', '#dcba90', '#d2ab7c', '#c9a070'];
    const rows = 12;
    for (let row = 0; row < rows; row++) {
      const shift = ((row * 5) % 7) / 7;
      for (let i = -1; i < 2; i++) {
        g.fillStyle = tones[(row * 3 + i + 6) % tones.length]!;
        g.fillRect((i + shift) * px, (row * px) / rows, px, px / rows);
        g.fillStyle = '#0000001c';
        g.fillRect((i + shift) * px, (row * px) / rows, 2, px / rows);
      }
      g.fillRect(0, (row * px) / rows, px, 1.5);
    }
  });
  const terrazzo = pattern(2, (g, px) => {
    g.fillStyle = '#e6e1d8';
    g.fillRect(0, 0, px, px);
    const chips = ['#c7bfb1', '#b8a58e', '#d6cfc3', '#9fa4a3', '#cbb7a1'];
    for (let i = 0; i < 420; i++) {
      const n = (k: number) => Math.abs(Math.sin(i * k) * 43758.5453) % 1;
      g.fillStyle = chips[i % chips.length]!;
      g.beginPath();
      g.ellipse(n(12.98) * px, n(78.23) * px, 2 + n(3.1) * 5, 1.5 + n(9.7) * 3, n(5.5) * 3, 0, Math.PI * 2);
      g.fill();
    }
  });
  const tiles = pattern(1.2, (g, px) => {
    for (let x = 0; x < 2; x++) {
      for (let y = 0; y < 2; y++) {
        g.fillStyle = (x + y) % 2 ? '#e9e4da' : '#7fa39a';
        g.fillRect((x * px) / 2, (y * px) / 2, px / 2, px / 2);
      }
    }
  });
  const depth = LOUNGE.d - plan.north;
  kit.box(plan.east + 0.6, 0.5, depth + 0.6, '#b9b2a5', plan.east / 2, -0.26, plan.north + depth / 2, { r: 0.08 });
  group.add(floor(0, plan.north, plan.east, depth, terrazzo));
  for (const room of plan.rooms) if (room.app) group.add(floor(room.x, room.z, ROOM.w, ROOM.d, planks, 0.02));
  group.add(floor(12.1, 0.3, LOUNGE.w - 12.1, LOUNGE.d - 0.3, planks, 0.02));
  group.add(floor(0, 0.3, 12.1, LOUNGE.d - 0.3, tiles, 0.02));

  // Outer walls: tall behind, low in front, so the office reads like a cutaway model.
  kit.box(plan.east + 0.5, 2.9, 0.25, WALL, plan.east / 2, 1.45, plan.north - 0.12);
  kit.box(0.25, 2.9, depth, WALL, -0.12, 1.45, plan.north + depth / 2);
  kit.box(plan.east + 0.5, 0.34, 0.2, WALL, plan.east / 2, 0.17, LOUNGE.d + 0.1);
  kit.box(0.2, 0.34, depth, WALL, plan.east + 0.1, 0.17, plan.north + depth / 2);
}

/** Room walls: solid at the back for the screen, glass at the sides and front, with a doorway. */
function glazing(room: RoomPlan, group: THREE.Group, kit: Kit): void {
  const { x, z } = room;
  const top = 2.1;
  const glass = new THREE.MeshPhysicalMaterial({ color: '#dff0f2', transparent: true, opacity: 0.16, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide });
  const pane = (w: number, cx: number, cz: number, turn: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, top - 0.1), glass);
    mesh.position.set(cx, top / 2, cz);
    mesh.rotation.y = turn;
    group.add(mesh);
  };
  const post = (px: number, pz: number) => kit.box(0.06, top, 0.06, DARK, px, top / 2, pz, { r: 0 });
  const front = z + ROOM.d;
  kit.box(ROOM.w, 2.6, 0.16, WALL, x + ROOM.w / 2, 1.3, z + 0.08);
  for (const side of room.index % COLUMNS === COLUMNS - 1 ? [0, ROOM.w] : [0]) {
    if (side === 0 && x === 0) continue;
    pane(ROOM.d - 0.2, x + side, z + ROOM.d / 2, Math.PI / 2);
    for (const y of [top, 0.05]) kit.box(0.07, 0.07, ROOM.d, DARK, x + side, y, z + ROOM.d / 2, { r: 0 });
    for (const dz of [ROOM.d / 3, (ROOM.d * 2) / 3, ROOM.d]) post(x + side, z + dz);
  }
  pane(DOOR.from, x + DOOR.from / 2, front, 0);
  pane(ROOM.w - DOOR.to, x + (DOOR.to + ROOM.w) / 2, front, 0);
  kit.box(ROOM.w, 0.07, 0.07, DARK, x + ROOM.w / 2, top, front, { r: 0 });
  kit.box(DOOR.from, 0.07, 0.07, DARK, x + DOOR.from / 2, 0.05, front, { r: 0 });
  for (const dx of [2.57, 5.13, DOOR.from, DOOR.to]) post(x + dx, front);
}

function office(room: RoomPlan, name: string, color: string, group: THREE.Group, kit: Kit): RoomFixtures {
  const { x, z } = room;
  const monitors: RoomFixtures['monitors'] = {};
  // A band of team colour along the back wall and a rug under the desks.
  kit.box(ROOM.w - 0.3, 0.5, 0.02, color, x + ROOM.w / 2, 0.28, z + 0.175, { r: 0 });
  kit.box(7.6, 0.02, 4.7, tint(color, 0.72), x + 5, 0.03, z + 4.05, { r: 0 });
  kit.box(7.2, 0.022, 4.3, tint(color, 0.8), x + 5, 0.032, z + 4.05, { r: 0 });

  const board = new Screen(3.7, 1.75, 1024);
  board.mesh.position.set(x + 4.6, 1.62, z + 0.235);
  kit.box(3.84, 1.89, 0.06, '#101216', x + 4.6, 1.62, z + 0.195);
  group.add(board.mesh);

  const lettering = floorText(name, color, 5, 1.25);
  lettering.position.set(x + 3.1, 0.025, z + ROOM.d + HALL / 2);
  group.add(lettering);

  for (const role of ROLES) {
    const spot = room.desks[role];
    const front = spot.face === 0;
    kit.at(spot.x, 0, spot.z, spot.face, () => desk(kit, role, color));
    const sizes = role === 'coder' ? [-0.36, 0.36] : [0];
    monitors[role] = sizes.map((dx) => {
      const screen = new Screen(sizes.length > 1 ? 0.62 : 0.78, sizes.length > 1 ? 0.4 : 0.46, 256);
      const holder = new THREE.Group();
      holder.position.set(spot.x + (front ? dx : -dx), 1.16, spot.z + (front ? 1 : -1) * 1.022);
      holder.rotation.y = front ? Math.PI : 0;
      holder.add(screen.mesh);
      group.add(holder);
      return screen;
    });
  }

  // Shelf on the west wall.
  kit.at(x + 0.42, 0, z + 4, Math.PI / 2, () => {
    kit.box(2.4, 1.5, 0.36, OAK_LIGHT, 0, 0.75, 0);
    for (const y of [0.42, 0.92]) kit.box(2.28, 0.42, 0.05, '#a87c4d', 0, y, 0.17, { r: 0 });
    const spines = [color, '#e8e2d5', '#3c4654', tint(color, 0.4), '#d9a441', '#8d5a44'];
    for (let i = 0; i < 22; i++) {
      const tall = 0.24 + ((i * 7) % 5) * 0.025;
      if (i % 9 === 8) continue;
      kit.box(0.07, tall, 0.2, spines[(i * 5) % spines.length]!, -1.02 + (i % 11) * 0.2, (i < 11 ? 0.22 : 0.72) + tall / 2, 0.14, { r: 0.006 });
    }
    kit.at(-0.8, 1.5, 0, 0, () => plant(kit, 0.55, false));
    kit.ball(0.13, color, 0.75, 1.63, 0, { finish: 'gloss' });
  });
  kit.at(x + 0.75, 0, z + 0.85, 0, () => plant(kit, 1.25));
  kit.at(x + 9.3, 0, z + 0.8, 0, () => plant(kit, 1));
  // Low side table with two stools for quick chats.
  kit.at(x + 9.1, 0, z + 3.1, 0, () => {
    kit.cyl(0.4, 0.4, 0.05, WHITE, 0, 0.5, 0).cyl(0.04, 0.04, 0.48, DARK, 0, 0.25, 0).cyl(0.22, 0.24, 0.03, DARK, 0, 0.03, 0);
    for (const dz of [-0.75, 0.75]) kit.cyl(0.22, 0.18, 0.4, tint(color, 0.25), 0, 0.22, dz);
    kit.box(0.3, 0.02, 0.22, DARK, 0.03, 0.54, 0.02, { ry: 0.4 });
  });
  return { board, monitors };
}

/** Drawn in the sitter's frame: the person faces +z, the desk is in front of them. */
function desk(kit: Kit, role: Role, color: string): void {
  kit.box(2.1, 0.06, 0.78, OAK_LIGHT, 0, 0.74, 0.86, { r: 0.025 });
  for (const side of [-0.95, 0.95]) kit.box(0.06, 0.72, 0.62, WHITE, side, 0.36, 0.86);
  kit.box(0.42, 0.5, 0.5, WHITE, 0.66, 0.42, 0.88).box(0.12, 0.02, 0.02, DARK, 0.66, 0.55, 0.62, { r: 0 }).box(0.12, 0.02, 0.02, DARK, 0.66, 0.35, 0.62, { r: 0 });
  for (const dx of role === 'coder' ? [-0.36, 0.36] : [0]) {
    const w = role === 'coder' ? 0.66 : 0.82;
    kit.box(w, role === 'coder' ? 0.44 : 0.5, 0.04, '#14161a', dx, 1.16, 1.045, { r: 0.015 });
    kit.box(0.06, 0.2, 0.04, '#9aa0a8', dx, 0.86, 1.08, { finish: 'metal' }).box(0.26, 0.02, 0.18, '#9aa0a8', dx, 0.78, 1.06, { finish: 'metal', r: 0.008 });
  }
  kit.box(0.46, 0.025, 0.15, '#eceae4', 0, 0.785, 0.64, { r: 0.01 }).ball(0.04, '#eceae4', 0.34, 0.785, 0.64, { sy: 0.5, sz: 1.4 });
  chair(kit, color);

  if (role === 'product') {
    const notes = ['#ffe26b', '#ff9f8a', '#a8dcc0', '#9fc6f5'];
    for (let i = 0; i < 6; i++) kit.box(0.11, 0.012, 0.11, notes[i % 4]!, -0.8 + (i % 3) * 0.14, 0.777, 0.72 + Math.floor(i / 3) * 0.15, { ry: (i % 3) * 0.12, r: 0 });
    mug(kit, color, 0.62, 0.72);
  } else if (role === 'ux') {
    kit.box(0.42, 0.02, 0.28, '#24272d', -0.62, 0.785, 0.72, { ry: 0.15, r: 0.008 });
    ['#ff6b57', '#ffc93c', '#36b37e', '#3b82f6', '#a35bd6'].forEach((c, i) => kit.box(0.07, 0.012, 0.2, c, 0.55 + i * 0.075, 0.777 + i * 0.003, 0.72, { ry: -0.4 + i * 0.2, r: 0 }));
    kit.cyl(0.05, 0.045, 0.12, WHITE, -0.86, 0.83, 1.05);
    for (let i = 0; i < 4; i++) kit.cyl(0.008, 0.008, 0.2, LEAF[i % 3]!, -0.88 + i * 0.015, 0.93, 1.04 + i * 0.01, { rz: (i - 1.5) * 0.15, sides: 6 });
  } else if (role === 'docs') {
    ['#c24d3a', '#e8c15a', '#3d6b8f', '#e9e4d8'].forEach((c, i) => kit.box(0.36, 0.06, 0.26, c, -0.72, 0.8 + i * 0.06, 0.9, { ry: i * 0.13, r: 0.008 }));
    kit.box(0.3, 0.02, 0.36, '#fdfcf8', 0.62, 0.78, 0.74, { ry: -0.2, r: 0 });
  } else if (role === 'testing') {
    kit.box(0.36, 0.05, 0.12, DARK, -0.72, 0.795, 0.82);
    [-0.12, 0, 0.12].forEach((dx, i) => kit.box(0.09, 0.18, 0.015, i === 1 ? '#43c878' : '#ff6b57', -0.72 + dx, 0.9, 0.83, { rx: 0.2, finish: 'gloss', r: 0.006 }));
    kit.cyl(0.02, 0.09, 0.17, '#9ad7ee', 0.72, 0.86, 0.95, { finish: 'gloss' });
  } else if (role === 'coder') {
    mug(kit, '#24272d', -0.82, 0.68);
    kit.cyl(0.035, 0.035, 0.13, '#e53935', 0.82, 0.835, 0.7, { finish: 'gloss' });
    kit.ball(0.07, '#ffd43b', 0.86, 0.83, 0.92, { finish: 'gloss' }).ball(0.045, '#ffd43b', 0.86, 0.92, 0.9, { finish: 'gloss' });
  } else {
    kit.ring(0.09, 0.014, DARK, -0.68, 0.8, 0.74, { rx: Math.PI / 2 }).cyl(0.012, 0.012, 0.17, OAK, -0.55, 0.8, 0.82, { rz: Math.PI / 2, ry: -0.7, sides: 8 });
    kit.box(0.26, 0.1, 0.34, '#fdfcf8', 0.66, 0.82, 0.86, { r: 0.004 }).box(0.27, 0.012, 0.06, '#ff6b57', 0.66, 0.876, 0.78, { r: 0 });
  }
}

function chair(kit: Kit, color: string): void {
  const seat = tint(color, 0.12);
  kit.box(0.5, 0.08, 0.48, seat, 0, 0.44, 0, { r: 0.04 }).box(0.46, 0.46, 0.07, seat, 0, 0.78, -0.27, { r: 0.035, rx: -0.1 });
  kit.box(0.05, 0.3, 0.04, DARK, 0, 0.52, -0.26, { r: 0.01 }).cyl(0.03, 0.03, 0.3, '#8c9198', 0, 0.27, 0, { finish: 'metal' });
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    kit.box(0.05, 0.035, 0.28, DARK, Math.sin(a) * 0.14, 0.1, Math.cos(a) * 0.14, { ry: a, r: 0.012 }).ball(0.035, '#111317', Math.sin(a) * 0.27, 0.045, Math.cos(a) * 0.27);
  }
}

function mug(kit: Kit, color: string, x: number, z: number): void {
  kit.cyl(0.045, 0.04, 0.1, color, x, 0.82, z, { finish: 'gloss' }).ring(0.03, 0.009, color, x + 0.05, 0.82, z, { finish: 'gloss' });
}

function plant(kit: Kit, height: number, pot = true): void {
  const base = pot ? 0.36 : 0.12;
  kit.cyl(pot ? 0.24 : 0.09, pot ? 0.18 : 0.07, base, WHITE, 0, base / 2, 0, { finish: 'gloss' }).cyl(pot ? 0.21 : 0.08, pot ? 0.21 : 0.08, 0.02, '#5b4030', 0, base - 0.005, 0);
  const leaves = pot ? 15 : 8;
  for (let i = 0; i < leaves; i++) {
    const a = i * 2.399;
    const lean = 0.18 + (i / leaves) * 0.75;
    const long = (height - base) * (1 - (i / leaves) * 0.35);
    const r = Math.sin(lean) * long * 0.52;
    kit.ball(1, LEAF[i % 3]!, Math.sin(a) * r, base + Math.cos(lean) * long * 0.52, Math.cos(a) * r, { ry: a, rx: lean, sx: long * 0.13, sy: long * 0.52, sz: long * 0.035 });
  }
}

/** An office with no app yet: moving boxes, a paint ladder and a sign on the floor. */
function spare(room: RoomPlan, group: THREE.Group, kit: Kit): void {
  const { x, z } = room;
  const sign = floorText('Next app', '#8d867a', 5, 1.1, 0.8);
  sign.position.set(x + 4.2, 0.025, z + 5.9);
  group.add(sign);
  const boxes = [[2, 1.6, 0.8], [2.9, 1.5, 0.6], [2.2, 1.55, 0.55, 0.8], [7.6, 1.8, 0.7], [8.4, 2.3, 0.5]] as const;
  for (const [dx, dz, size, y = 0] of boxes) {
    kit.box(size, size * 0.8, size * 0.9, '#c79d6b', x + dx, y * 0.8 + size * 0.4, z + dz, { ry: dx * 0.7 });
    kit.box(0.09, 0.005, size * 0.9, '#e9d9b8', x + dx, y * 0.8 + size * 0.8, z + dz, { ry: dx * 0.7, r: 0 });
  }
  for (const side of [-0.28, 0.28]) for (const lean of [-0.22, 0.22]) kit.box(0.05, 1.7, 0.05, '#e2b33c', x + 5.2 + side, 0.83, z + 2 + lean * 1.6, { rx: -lean, r: 0 });
  for (let i = 1; i < 5; i++) kit.box(0.56, 0.04, 0.07, '#e2b33c', x + 5.2, i * 0.33, z + 2.36 - (i * 0.33) * 0.2, { r: 0 });
}

function lounge(kit: Kit, lamps: THREE.Vector3[]): void {
  kitchen(kit);
  for (const table of TABLES) {
    kit.at(table.x, 0, table.z, 0, () => {
      kit.box(3.6, 0.08, 1.05, OAK, 0, 0.74, 0, { r: 0.035 });
      for (const sx of [-1.5, 1.5]) for (const sz of [-0.36, 0.36]) kit.cyl(0.035, 0.028, 0.72, DARK, sx, 0.36, sz);
      for (const dx of [-1.1, 0, 1.1]) {
        for (const side of [-1, 1]) {
          kit.at(dx, 0, side * 0.86, side > 0 ? Math.PI : 0, () => diningChair(kit));
          plate(kit, dx, side * 0.32, Math.round(dx * 3 + side + 9));
        }
      }
      kit.cyl(0.16, 0.12, 0.12, '#e76f51', 0.55, 0.84, 0, { finish: 'gloss' });
      ['#ff9f1c', '#e5383b', '#8ac926', '#ffca3a'].forEach((c, i) => kit.ball(0.07, c, 0.55 + Math.cos(i * 1.6) * 0.07, 0.92, Math.sin(i * 1.6) * 0.07, { finish: 'gloss' }));
      kit.cyl(0.035, 0.05, 0.24, '#7fb7a6', -0.55, 0.9, 0, { finish: 'gloss' });
      for (let i = 0; i < 5; i++) kit.ball(0.05, i % 2 ? '#ffd166' : '#ff8fa3', -0.55 + Math.sin(i * 2.4) * 0.08, 1.12 + (i % 3) * 0.05, Math.cos(i * 2.4) * 0.08);
    });
    lamps.push(new THREE.Vector3(table.x, 1.9, table.z));
  }
  for (const table of HIGH_TABLES) {
    kit.at(table.x, 0, table.z, 0, () => {
      kit.cyl(0.42, 0.42, 0.05, WHITE, 0, 1.02, 0, { sides: 32 }).cyl(0.035, 0.035, 1, DARK, 0, 0.5, 0).cyl(0.26, 0.28, 0.03, DARK, 0, 0.035, 0);
      for (const side of [-0.72, 0.72]) kit.cyl(0.2, 0.2, 0.06, '#d9623f', side, 0.68, 0).cyl(0.025, 0.025, 0.66, DARK, side, 0.33, 0).cyl(0.18, 0.2, 0.025, DARK, side, 0.035, 0).ring(0.13, 0.012, DARK, side, 0.28, 0, { rx: Math.PI / 2 });
      kit.cyl(0.05, 0.04, 0.09, '#3d6b8f', 0.12, 1.09, 0.1, { finish: 'gloss' });
    });
  }
  kit.at(PINGPONG.x, 0, PINGPONG.z, 0, () => {
    kit.box(2.74, 0.05, 1.5, '#1f6f8b', 0, 0.76, 0, { r: 0.01 });
    kit.box(2.74, 0.004, 0.03, '#ffffff', 0, 0.787, 0, { r: 0 });
    for (const sz of [-0.735, 0.735]) kit.box(2.74, 0.004, 0.03, '#ffffff', 0, 0.787, sz, { r: 0 });
    for (const sx of [-1.355, 1.355]) kit.box(0.03, 0.004, 1.5, '#ffffff', sx, 0.787, 0, { r: 0 });
    kit.box(0.015, 0.15, 1.7, '#e9eef0', 0, 0.86, 0, { r: 0 });
    for (const sx of [-1.1, 1.1]) for (const sz of [-0.6, 0.6]) kit.box(0.06, 0.74, 0.06, DARK, sx, 0.37, sz);
  });
  kit.at(ARCADE.x, 0, ARCADE.z, 0, () => {
    kit.box(0.74, 1.75, 0.5, '#5b2a86', 0, 0.875, -0.1).box(0.74, 0.92, 0.75, '#5b2a86', 0, 0.46, 0.05);
    kit.box(0.7, 0.05, 0.34, '#1a1523', 0, 0.96, 0.24, { rx: 0.2 }).cyl(0.015, 0.015, 0.1, DARK, -0.16, 1.03, 0.26).ball(0.035, '#ff4d4d', -0.16, 1.09, 0.26, { finish: 'gloss' });
    for (const dx of [0.08, 0.18, 0.28]) kit.cyl(0.025, 0.025, 0.02, '#ffe600', dx, 0.995, 0.25, { rx: 0.2 });
    kit.box(0.6, 0.18, 0.02, '#ffe600', 0, 1.62, 0.155, { finish: 'glow', r: 0 });
  });
  // Chill corner: rug, sofas, beanbags, reading chairs.
  kit.cyl(3.1, 3.1, 0.02, '#e9c9a8', 23.1, 0.035, 4.5, { sides: 48 }).cyl(2.6, 2.6, 0.022, '#d9784f', 23.1, 0.037, 4.5, { sides: 48 }).cyl(2, 2, 0.024, '#f0d9bf', 23.1, 0.039, 4.5, { sides: 48 });
  for (const s of SOFAS) kit.at(s.x, 0, s.z, s.face, () => sofa(kit, s.seats, s.seats === 3 ? '#2f6f73' : '#37808a'));
  ['#f2b632', '#d9623f', '#7a9e7e'].forEach((c, i) => {
    const bag = BEANBAGS[i]!;
    kit.at(bag.x, 0, bag.z, bag.face, () => kit.ball(0.5, c, 0, 0.2, 0, { sy: 0.5 }).ball(0.36, c, 0, 0.42, -0.24, { sy: 0.75, sz: 0.65 }));
  });
  kit.box(1.4, 0.06, 0.8, OAK, 23, 0.36, 4.4, { r: 0.03 });
  for (const sx of [-0.58, 0.58]) for (const sz of [-0.28, 0.28]) kit.cyl(0.025, 0.02, 0.33, DARK, 23 + sx, 0.17, 4.4 + sz);
  kit.box(0.3, 0.03, 0.22, '#e63946', 22.7, 0.405, 4.3, { ry: 0.3 }).box(0.28, 0.03, 0.2, '#f1faee', 22.72, 0.435, 4.32, { ry: 0.1 }).cyl(0.1, 0.07, 0.08, '#f2b632', 23.35, 0.43, 4.5, { finish: 'gloss' });
  for (const armchair of ARMCHAIRS) kit.at(armchair.x, 0, armchair.z, armchair.face, () => sofa(kit, 1, '#b5563c'));
  kit.at(28.9, 0, 4.1, 0, () => {
    kit.cyl(0.18, 0.2, 0.03, DARK, 0, 0.04, 0).cyl(0.018, 0.018, 1.6, DARK, 0, 0.82, 0).cyl(0.14, 0.24, 0.3, '#ffe9b8', 0, 1.7, 0, { finish: 'glow' });
  });
  lamps.push(new THREE.Vector3(28.6, 1.7, 4.1), new THREE.Vector3(23, 2.3, 4.4), new THREE.Vector3(14.7, 2.3, 4.3));
  for (const planter of PLANTERS) {
    kit.box(2.5, 0.42, 0.42, WHITE, planter.x, 0.21, planter.z, { r: 0.03 });
    for (let i = 0; i < 7; i++) kit.at(planter.x - 1.05 + i * 0.35, 0.3, planter.z, i, () => plant(kit, 0.5 + (i % 3) * 0.08, false));
  }
  for (const [x, z, h] of [[29.3, 7.8, 1.7], [19.4, 7.9, 1.4], [12.3, 0.9, 1.3], [29.3, 0.9, 1.4], [0.6, 7.9, 1.5]] as const) kit.at(x, 0, z, x, () => plant(kit, h));
}

function kitchen(kit: Kit): void {
  // Along the west wall, drawn facing east.
  kit.at(0.42, 0, 3.7, Math.PI / 2, () => {
    kit.box(5.4, 0.86, 0.62, '#2f5d62', 0, 0.45, 0, { r: 0.015 }).box(5.5, 0.05, 0.68, '#f4efe6', 0, 0.91, 0.01, { r: 0.012, finish: 'gloss' });
    for (let i = 0; i < 7; i++) kit.box(0.012, 0.74, 0.01, '#234a4e', -2.3 + i * 0.77, 0.47, 0.312, { r: 0 }).box(0.2, 0.02, 0.025, '#d8b26a', -1.93 + i * 0.77 - 0.01, 0.78, 0.325, { finish: 'metal', r: 0.008 });
    for (const y of [1.62, 2.12]) kit.box(4.2, 0.05, 0.28, OAK, -0.4, y, -0.24);
    const jars = ['#e76f51', '#f4a261', '#e9c46a', '#8ab17d', '#ffffff', '#3d6b8f'];
    for (let i = 0; i < 16; i++) kit.cyl(0.07, 0.065, 0.16 + (i % 3) * 0.05, jars[(i * 5) % 6]!, -2.2 + (i % 8) * 0.5, (i < 8 ? 1.65 : 2.15) + 0.09 + (i % 3) * 0.025, -0.24, { finish: 'gloss' });
    // Coffee machine
    kit.box(0.6, 0.5, 0.42, '#c9ced3', 0.75, 1.19, -0.04, { finish: 'metal', r: 0.03 }).box(0.5, 0.14, 0.05, DARK, 0.75, 1.33, 0.18).box(0.5, 0.03, 0.2, DARK, 0.75, 0.96, 0.2);
    for (const dx of [0.62, 0.88]) kit.cyl(0.03, 0.03, 0.1, DARK, dx, 1.2, 0.2).cyl(0.035, 0.03, 0.07, WHITE, dx, 1.01, 0.22);
    // Sink, toaster and bread
    kit.box(0.7, 0.02, 0.4, '#8f979c', -1.2, 0.935, 0.03, { finish: 'metal' }).cyl(0.02, 0.02, 0.3, '#aeb4b9', -1.2, 1.08, -0.2, { finish: 'metal' }).cyl(0.018, 0.018, 0.2, '#aeb4b9', -1.2, 1.22, -0.11, { rx: Math.PI / 2, finish: 'metal' });
    kit.box(0.36, 0.22, 0.2, '#e76f51', -2.1, 1.05, 0, { r: 0.05, finish: 'gloss' }).pill(0.09, 0.22, '#d59a55', 0.05, 1.02, 0.05, { rz: Math.PI / 2 });
  });
  kit.box(0.76, 1.95, 0.8, '#e9ecec', 0.45, 0.98, 7, { r: 0.05, finish: 'gloss' }).box(0.02, 0.012, 0.78, '#a9b0b3', 0.835, 1.25, 7, { r: 0 }).box(0.03, 0.36, 0.03, '#7d868a', 0.86, 1.5, 6.72, { finish: 'metal' });
  ['#ffe26b', '#ff9f8a', '#9fc6f5'].forEach((c, i) => kit.box(0.012, 0.1, 0.1, c, 0.84, 1.45 + (i % 2) * 0.16, 7 + i * 0.12, { r: 0 }));
}

function diningChair(kit: Kit): void {
  kit.box(0.44, 0.05, 0.42, OAK_LIGHT, 0, 0.44, 0).box(0.42, 0.22, 0.04, OAK_LIGHT, 0, 0.8, -0.2, { rx: -0.1 });
  for (const sx of [-0.18, 0.18]) for (const sz of [-0.17, 0.17]) kit.cyl(0.02, 0.016, sz < 0 ? 0.82 : 0.43, DARK, sx, sz < 0 ? 0.41 : 0.21, sz, { sides: 8 });
}

function plate(kit: Kit, x: number, z: number, kind: number): void {
  kit.cyl(0.15, 0.1, 0.025, '#ffffff', x, 0.795, z, { finish: 'gloss' });
  if (kind % 3 === 0) kit.ball(0.08, '#8ac926', x - 0.03, 0.82, z, { sy: 0.5 }).ball(0.045, '#e5383b', x + 0.05, 0.83, z + 0.03);
  else if (kind % 3 === 1) kit.box(0.15, 0.05, 0.12, '#e2b06a', x, 0.83, z).box(0.16, 0.015, 0.13, '#8ac926', x, 0.835, z, { r: 0 });
  else kit.cyl(0.11, 0.08, 0.05, '#e76f51', x, 0.82, z).cyl(0.095, 0.095, 0.01, '#f6bd60', x, 0.845, z);
}

function sofa(kit: Kit, seats: number, color: string): void {
  const w = seats * 0.82;
  const light = tint(color, 0.14);
  kit.box(w + 0.36, 0.26, 0.86, color, 0, 0.22, 0, { r: 0.06 }).box(w + 0.36, 0.62, 0.24, color, 0, 0.5, -0.38, { r: 0.1 });
  for (const side of [-1, 1]) kit.box(0.2, 0.46, 0.86, color, side * (w / 2 + 0.1), 0.36, 0, { r: 0.08 });
  for (let i = 0; i < seats; i++) kit.box(0.79, 0.16, 0.64, light, (i - (seats - 1) / 2) * 0.82, 0.39, 0.1, { r: 0.06 });
  if (seats > 1) kit.box(0.36, 0.34, 0.12, '#f2b632', w / 2 - 0.22, 0.6, -0.2, { rx: -0.25, rz: 0.2, r: 0.05 });
}

/** Mixes a colour with white. */
export function tint(color: string, amount: number): string {
  return `#${new THREE.Color(color).lerp(new THREE.Color('#ffffff'), amount).getHexString()}`;
}
