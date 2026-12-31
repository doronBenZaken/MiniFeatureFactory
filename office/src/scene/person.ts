import * as THREE from 'three';
import type { Role } from '../../../src/mastra/office/protocol';
import { Kit } from './kit';
import type { Point, Spot } from './plan';

const SKIN = ['#f3c9a5', '#c98d61', '#8a5a3c', '#e8b48c', '#a8704a', '#fad7bd'];
const HAIR = ['#2b1d16', '#5a3420', '#141414', '#a4622c', '#d9a957', '#6d6a68'];
const TROUSERS: Record<Role, string> = {
  product: '#26304a', ux: '#efe6d6', testing: '#5b6470', coder: '#33373d', reviewer: '#4b3d34', docs: '#6b5a48',
};

const HIP = 0.44;
const WALK_SPEED = 2.5;

/** Clothes say the team (shirt colour) and the extras say the job, so you can read both from afar. */
export class Person {
  readonly root = new THREE.Group();
  private readonly hips = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly arms: [THREE.Group, THREE.Group];
  private readonly legs: [Leg, Leg];
  private readonly cup: THREE.Object3D;
  private readonly page: THREE.Object3D;
  private route: Point[] = [];
  private spot: Spot;
  private readonly phase: number;
  /** Set by the office from the agent's status. */
  waving = false;
  busy = false;

  constructor(
    readonly app: string,
    readonly role: Role,
    seed: number,
    shirt: string,
    start: Spot,
  ) {
    this.phase = seed * 1.7;
    this.spot = start;
    const skin = SKIN[(seed * 5 + 1) % SKIN.length]!;
    const hair = HAIR[(seed * 7 + 2) % HAIR.length]!;
    this.hips.add(torso(role, shirt, skin));
    this.head.position.y = 0.6;
    this.head.add(headOf(role, skin, hair, shirt));
    this.hips.add(this.head);
    this.arms = [armOf(role, shirt, skin, -1), armOf(role, shirt, skin, 1)];
    this.legs = [new Leg(TROUSERS[role], -1), new Leg(TROUSERS[role], 1)];
    this.hips.add(...this.arms, ...this.legs.map((leg) => leg.thigh));
    this.cup = new Kit().cyl(0.045, 0.035, 0.1, '#ffffff', 0, 0, 0).ring(0.03, 0.009, '#ffffff', 0.05, 0, 0).build();
    this.page = new Kit().box(0.2, 0.27, 0.02, '#fbfaf6', 0, 0, 0).box(0.14, 0.02, 0.022, shirt, 0, 0.08, 0).build();
    for (const held of [this.cup, this.page]) {
      held.position.set(0, -0.33, 0.05);
      held.visible = false;
      this.arms[1].add(held);
    }
    this.page.rotation.x = -1.2;
    this.root.add(this.hips);
    this.root.traverse((node) => (node.userData.person = this));
    this.settle();
  }

  get place(): Spot {
    return this.spot;
  }

  get walking(): boolean {
    return this.route.length > 0;
  }

  goTo(spot: Spot, route: Point[]): void {
    this.spot = spot;
    this.route = route;
  }

  /** Jumps straight to the current place. */
  settle(): void {
    this.route = [];
    this.root.position.set(this.spot.x, 0, this.spot.z);
    this.root.rotation.y = this.spot.face;
  }

  update(time: number, dt: number): void {
    if (this.walking) this.walk(time, dt);
    else this.rest(time, dt);
  }

  private walk(time: number, dt: number): void {
    let left = WALK_SPEED * dt;
    const at = this.root.position;
    while (left > 0 && this.route.length > 0) {
      const next = this.route[0]!;
      const dx = next.x - at.x;
      const dz = next.z - at.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 0.01) this.turn(Math.atan2(dx, dz), dt * 10);
      if (distance <= left) {
        at.set(next.x, 0, next.z);
        this.route.shift();
      } else {
        at.x += (dx / distance) * left;
        at.z += (dz / distance) * left;
      }
      left -= distance;
    }
    const swing = Math.sin(time * 10 + this.phase);
    this.hips.position.set(0, HIP + Math.abs(swing) * 0.03, 0);
    this.head.rotation.set(0, 0, swing * 0.03);
    this.legs[0].bend(-swing * 0.65, Math.max(0, swing) * 0.7);
    this.legs[1].bend(swing * 0.65, Math.max(0, -swing) * 0.7);
    this.arms[0].rotation.set(swing * 0.6, 0, -0.1);
    this.arms[1].rotation.set(-swing * 0.6, 0, 0.1);
    this.cup.visible = this.page.visible = false;
  }

  private rest(time: number, dt: number): void {
    const { pose, seat, face, doing } = this.spot;
    const t = time + this.phase;
    const breath = Math.sin(t * 1.8) * 0.008;
    this.turn(face, dt * 8);
    if (pose === 'sit') {
      const low = seat < 0.4;
      this.hips.position.set(0, seat + 0.07 + breath, low ? -0.12 : -0.05);
      const splay = low ? 0.25 : 1.5;
      this.legs.forEach((leg) => leg.bend(-1.5, seat > 0.6 ? 1.2 : splay));
    } else {
      this.hips.position.set(0, HIP + breath, 0);
      this.legs.forEach((leg) => leg.bend(0, 0));
    }
    this.cup.visible = doing === 'coffee' || (doing === 'eat' && this.phase % 2 < 1);
    this.page.visible = doing === 'read' || (doing === 'present' && !this.waving);
    const [left, right] = this.arms;
    this.head.rotation.set(0.05, Math.sin(t * 0.5) * 0.25, 0);
    if (doing === 'work') {
      const speed = this.busy ? 16 : 0;
      left.rotation.set(-1.05 + Math.sin(t * speed) * 0.09, 0, 0.14);
      right.rotation.set(-1.05 + Math.sin(t * speed + 2) * 0.09, 0, -0.14);
      this.head.rotation.set(this.busy ? 0.14 : 0, Math.sin(t * (this.busy ? 0.9 : 0.4)) * (this.busy ? 0.1 : 0.4), 0);
    } else if (doing === 'present') {
      left.rotation.set(0.05, 0, -0.15);
      if (this.waving) right.rotation.set(0, 0, 2.65 + Math.sin(t * 7) * 0.28);
      else right.rotation.set(-0.9, 0, 0.1);
    } else if (doing === 'pingpong') {
      const hit = Math.sin(time * 4.2 + (face > 0 ? 0 : Math.PI));
      left.rotation.set(-0.4, 0, -0.35);
      right.rotation.set(-1.1 + hit * 0.6, 0.3, 0.25);
      this.head.rotation.set(0.05, hit * 0.15, 0);
    } else if (doing === 'arcade') {
      left.rotation.set(-1.15 + Math.sin(t * 9) * 0.08, 0, 0.1);
      right.rotation.set(-1.15 + Math.sin(t * 13) * 0.08, 0, -0.1);
    } else {
      const sip = Math.max(0, Math.sin(t * 0.8)) ** 6;
      left.rotation.set(-0.55, 0, 0.1);
      right.rotation.set(-0.75 - sip * 1.15, 0, -0.1 - sip * 0.35);
      if (doing === 'read') {
        left.rotation.set(-1, 0, 0.3);
        right.rotation.set(-1.05, 0, -0.3);
        this.head.rotation.set(0.3, 0, 0);
      }
    }
  }

  private turn(to: number, amount: number): void {
    const from = this.root.rotation.y;
    const gap = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    this.root.rotation.y = from + gap * Math.min(1, amount);
  }
}

class Leg {
  readonly thigh = new THREE.Group();
  private readonly shin = new THREE.Group();

  constructor(color: string, side: number) {
    this.thigh.position.set(side * 0.085, 0, 0);
    this.thigh.add(new Kit().pill(0.075, 0.15, color, 0, -0.1, 0).build());
    this.shin.position.y = -0.2;
    this.shin.add(new Kit().pill(0.066, 0.12, color, 0, -0.08, 0).box(0.13, 0.08, 0.22, '#f4f1ea', 0, -0.2, 0.035, { r: 0.035 }).build());
    this.thigh.add(this.shin);
  }

  bend(hip: number, knee: number): void {
    this.thigh.rotation.x = hip;
    this.shin.rotation.x = knee;
  }
}

function torso(role: Role, shirt: string, skin: string): THREE.Group {
  const kit = new Kit();
  kit.pill(0.165, 0.06, TROUSERS[role], 0, 0.04, 0, { sz: 0.82 });
  kit.pill(0.18, 0.22, shirt, 0, 0.27, 0, { sz: 0.8 });
  kit.cyl(0.06, 0.07, 0.1, skin, 0, 0.5, 0);
  if (role === 'product') {
    kit.box(0.05, 0.2, 0.02, '#1f2433', 0, 0.32, 0.145, { r: 0.01 });
    kit.box(0.12, 0.05, 0.05, '#ffffff', 0, 0.45, 0.1, { r: 0.015 });
  } else if (role === 'ux') {
    kit.ring(0.1, 0.045, '#f6c945', 0, 0.47, 0, { rx: Math.PI / 2 });
    kit.box(0.07, 0.2, 0.03, '#f6c945', 0.07, 0.36, 0.14, { r: 0.012, rz: 0.15 });
  } else if (role === 'testing') {
    // Lab coat: an open white shell over the team shirt.
    for (const side of [-1, 1]) kit.pill(0.1, 0.34, '#fdfdfb', side * 0.115, 0.22, -0.005, { sz: 1.42 });
    kit.pill(0.17, 0.32, '#fdfdfb', 0, 0.22, -0.045, { sz: 0.72 });
    kit.box(0.06, 0.05, 0.01, '#2c7be5', 0.12, 0.32, 0.142, { r: 0.004 });
  } else if (role === 'coder') {
    kit.ring(0.12, 0.05, shirt, 0, 0.47, -0.04, { rx: Math.PI / 2 - 0.3 });
    kit.box(0.2, 0.09, 0.04, '#2a2c31', 0, 0.2, 0.13, { r: 0.018 });
  } else if (role === 'reviewer') {
    kit.pill(0.183, 0.18, '#3d3a45', 0, 0.25, -0.012, { sz: 0.8 });
    kit.box(0.11, 0.26, 0.02, shirt, 0, 0.32, 0.138, { r: 0.008 });
  } else {
    kit.box(0.24, 0.3, 0.03, '#f3ead8', 0, 0.2, 0.14, { r: 0.012 });
    kit.box(0.12, 0.08, 0.01, '#c9b792', 0, 0.16, 0.16, { r: 0.004 });
  }
  return kit.build();
}

function armOf(role: Role, shirt: string, skin: string, side: number): THREE.Group {
  const sleeve = role === 'testing' ? '#fdfdfb' : shirt;
  const arm = new THREE.Group();
  arm.position.set(side * 0.215, 0.41, 0);
  arm.add(new Kit().pill(0.056, 0.2, sleeve, 0, -0.11, 0).ball(0.058, skin, 0, -0.29, 0).build());
  return arm;
}

function headOf(role: Role, skin: string, hair: string, shirt: string): THREE.Group {
  const kit = new Kit();
  kit.ball(0.235, skin, 0, 0.18, 0, { sy: 0.96 });
  for (const side of [-1, 1]) {
    kit.ball(0.045, skin, side * 0.23, 0.17, 0);
    kit.ball(0.028, '#1d1a19', side * 0.085, 0.19, 0.213, { sy: 1.35, sz: 0.5, finish: 'gloss' });
    kit.ball(0.034, '#ee8d7c', side * 0.14, 0.12, 0.178, { sy: 0.6, sz: 0.4 });
  }
  kit.ring(0.036, 0.008, '#8e3f35', 0, 0.115, 0.222, { rz: Math.PI, arc: Math.PI });
  // Hair cap, tipped back to leave the face clear.
  const cap = () => kit.ball(0.253, hair, 0, 0.195, -0.014, { cap: Math.PI * 0.56, rx: -0.42 });
  if (role === 'product') {
    cap();
    kit.ball(0.12, hair, 0.08, 0.38, 0.1, { sx: 1.35, sy: 0.6 });
  } else if (role === 'ux') {
    cap();
    for (const side of [-1, 1]) kit.pill(0.07, 0.14, hair, side * 0.2, 0.07, -0.05);
    kit.ball(0.25, '#23262d', 0.03, 0.36, -0.03, { sy: 0.36, rz: -0.18 });
    kit.cyl(0.012, 0.016, 0.06, '#23262d', 0.05, 0.47, -0.03);
  } else if (role === 'testing') {
    cap();
    for (const [x, y, z] of [[-0.12, 0.38, 0.04], [0.1, 0.4, 0.03], [0, 0.42, -0.08], [-0.16, 0.3, -0.1], [0.17, 0.3, -0.1]] as const) {
      kit.ball(0.095, hair, x, y, z);
    }
    kit.box(0.34, 0.09, 0.07, '#8fd0f5', 0, 0.32, 0.18, { r: 0.034, rx: -0.4, finish: 'gloss' });
    kit.ring(0.245, 0.014, '#2b2f36', 0, 0.3, 0, { rx: Math.PI / 2 - 0.25 });
  } else if (role === 'coder') {
    cap();
    kit.ball(0.09, hair, -0.07, 0.4, 0.06, { sx: 1.6, sy: 0.7 });
    kit.ring(0.262, 0.022, '#1f2126', 0, 0.2, 0, { arc: Math.PI });
    for (const side of [-1, 1]) kit.cyl(0.075, 0.075, 0.06, '#1f2126', side * 0.262, 0.17, 0, { rz: Math.PI / 2 }).cyl(0.05, 0.05, 0.064, shirt, side * 0.264, 0.17, 0, { rz: Math.PI / 2 });
  } else if (role === 'reviewer') {
    cap();
    kit.ball(0.1, hair, 0, 0.44, -0.1);
    for (const side of [-1, 1]) kit.ring(0.062, 0.01, '#1b1b1f', side * 0.085, 0.185, 0.226);
    kit.box(0.05, 0.012, 0.012, '#1b1b1f', 0, 0.19, 0.235, { r: 0 });
  } else {
    cap();
    kit.pill(0.17, 0.2, hair, 0, 0.06, -0.11, { sx: 1.15, sz: 0.6 });
    kit.cyl(0.012, 0.012, 0.2, '#f2b632', 0.235, 0.26, 0.04, { rx: 1.2, sides: 6 });
  }
  return kit.build();
}
