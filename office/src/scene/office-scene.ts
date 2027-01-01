import { N8AOPass } from 'n8ao';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ROLES, ROLE_NAMES, type AgentState, type AppState, type Role } from '../../../src/mastra/office/protocol';
import { build, type Building } from './build';
import { Kit } from './kit';
import { Person } from './person';
import { LOUNGE, PINGPONG, ROOM, makePlan, type Plan, type Spot } from './plan';
import { paintBoard, paintMonitor } from './screens';

const TEAM_COLORS = ['#e5533d', '#2f66e0', '#2f9464', '#c4841d', '#8a4fc4', '#0e8a94', '#c43d7a', '#5c6b2f', '#7a5236'];

export const teamColor = (index: number): string => TEAM_COLORS[index % TEAM_COLORS.length]!;

/** 'all', 'lounge' or an app id. */
export type View = string;

interface Worker {
  person: Person;
  state: AgentState;
  label: HTMLElement;
  /** When to swap one break spot for another. */
  moveAt: number;
}

interface Flying {
  mesh: THREE.Object3D;
  from: THREE.Vector3;
  to: THREE.Vector3;
  age: number;
}

const DAY = { sky: '#cfe3ea', sun: '#fff1da', sunPower: 2.5, fill: 0.62, env: 0.22, lamps: 0, exposure: 1 };
const EVENING = { sky: '#3a4160', sun: '#93a6ff', sunPower: 0.5, fill: 0.3, env: 0.08, lamps: 15, exposure: 1.1 };

/**
 * The running office. React owns the page around it and calls three things:
 * update() with new state, focus() to look somewhere, and setEvening().
 */
export class OfficeScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly ao: N8AOPass;
  /** Draws the scene when the AO pass, which normally does it, is off. */
  private readonly plain: RenderPass;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 1, 250);
  private readonly controls: OrbitControls;
  private readonly sun = new THREE.DirectionalLight();
  private readonly fill = new THREE.HemisphereLight('#ffffff', '#c9b59a');
  private readonly lamps: THREE.PointLight[] = [];
  private readonly timer = new THREE.Timer();
  private readonly labels: HTMLElement;
  private readonly workers = new Map<string, Worker>();
  private readonly flying: Flying[] = [];
  private readonly resizer: ResizeObserver;
  private plan!: Plan;
  private building!: Building;
  private apps: AppState[] = [];
  private view: View = 'all';
  private glide?: { position: THREE.Vector3; target: THREE.Vector3 };
  private hovered?: Person;
  private pressed = { x: 0, y: 0 };
  private lastPaint = 0;
  private slowFrames = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly onPick: (app: string, role: Role) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    container.append(this.renderer.domElement);
    this.labels = document.createElement('div');
    this.labels.className = 'labels';
    container.append(this.labels);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.add(this.sun, this.sun.target, this.fill);

    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    this.ao = new N8AOPass(this.scene, this.camera, 1, 1);
    Object.assign(this.ao.configuration, { aoRadius: 0.9, distanceFalloff: 0.6, intensity: 2.6, color: new THREE.Color('#2a1a10'), gammaCorrection: false });
    this.ao.setQualityMode('Medium');
    this.plain = new RenderPass(this.scene, this.camera);
    this.plain.enabled = false;
    this.composer.addPass(this.plain);
    this.composer.addPass(this.ao);
    this.composer.addPass(new OutputPass());

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, minDistance: 9, maxDistance: 90, maxPolarAngle: 1.35, minPolarAngle: 0.15, minAzimuthAngle: -0.7, maxAzimuthAngle: 1.5 });
    this.controls.addEventListener('start', () => (this.glide = undefined));

    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(container);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerdown', ({ clientX: x, clientY: y }) => (this.pressed = { x, y }));
    this.renderer.domElement.addEventListener('click', this.onClick);
    this.setEvening(false);
    this.renderer.setAnimationLoop((now) => this.frame(now));
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.resizer.disconnect();
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.container.replaceChildren();
  }

  update(apps: AppState[]): void {
    const first = this.apps.length === 0;
    if (first || apps.map((a) => a.id).join() !== this.apps.map((a) => a.id).join()) this.construct(apps);
    apps.forEach((app, index) => {
      const before = this.apps.find((other) => other.id === app.id);
      this.building.rooms[index]!.board?.draw(paintBoard(app, teamColor(index)));
      this.handOver(before, app, index);
      for (const agent of app.agents) this.direct(app.id, index, agent, first);
    });
    this.apps = apps;
    this.paintMonitors(true);
  }

  focus(view: View, instant = false): void {
    this.view = view;
    if (!this.plan) return;
    const narrow = this.camera.aspect < 1;
    const target = new THREE.Vector3();
    let distance: number;
    const room = this.plan.rooms.find((r) => r.app === view);
    if (room) {
      target.set(room.x + ROOM.w / 2, 0.6, room.z + ROOM.d / 2 + 0.4);
      distance = narrow ? 34 : 21;
    } else if (view === 'lounge') {
      target.set(LOUNGE.w / 2 + 0.6, 0, LOUNGE.d / 2 - 2.6);
      distance = this.fit(LOUNGE.w * 1.06);
    } else {
      target.set(this.plan.east / 2, 0, (this.plan.north + LOUNGE.d) / 2 + 0.4);
      distance = this.fit(this.plan.east * 1.24 + (this.plan.rows - 1) * 8);
    }
    const angle = view === 'lounge' ? 0.22 : 0.42;
    const rise = view === 'all' ? 0.74 : 0.62;
    const position = new THREE.Vector3(Math.sin(angle) * Math.cos(rise), Math.sin(rise), Math.cos(angle) * Math.cos(rise)).multiplyScalar(distance).add(target);
    if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      this.controls.update();
    } else this.glide = { position, target };
  }

  setEvening(evening: boolean): void {
    const mood = evening ? EVENING : DAY;
    this.scene.background = new THREE.Color(mood.sky);
    this.scene.environmentIntensity = mood.env;
    this.sun.color.set(mood.sun);
    this.sun.intensity = mood.sunPower;
    this.fill.intensity = mood.fill;
    this.renderer.toneMappingExposure = mood.exposure;
    for (const lamp of this.lamps) lamp.intensity = mood.lamps;
    this.container.dataset.evening = String(evening);
  }

  /** Distance at which `width` metres fill the view. */
  private fit(width: number): number {
    const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return width / (2 * half * Math.min(this.camera.aspect, 1.75));
  }

  private construct(apps: AppState[]): void {
    if (this.building) this.scene.remove(this.building.group);
    for (const { person, label } of this.workers.values()) {
      this.scene.remove(person.root);
      label.remove();
    }
    for (const lamp of this.lamps.splice(0)) this.scene.remove(lamp);
    this.workers.clear();
    this.plan = makePlan(apps.map((app) => app.id));
    this.building = build(this.plan, apps.map((app) => app.name), this.plan.rooms.map((r) => teamColor(r.index)));
    this.scene.add(this.building.group);
    for (const at of this.building.lamps) {
      const lamp = new THREE.PointLight('#ffc987', 0, 14, 1.6);
      lamp.position.copy(at);
      this.lamps.push(lamp);
      this.scene.add(lamp);
    }
    this.setEvening(this.container.dataset.evening === 'true');
    this.placeSun();
    this.focus(this.view, true);
  }

  private placeSun(): void {
    const middle = new THREE.Vector3(this.plan.east / 2, 0, (this.plan.north + LOUNGE.d) / 2);
    const reach = Math.hypot(this.plan.east, LOUNGE.d - this.plan.north) / 2 + 2;
    this.sun.target.position.copy(middle);
    this.sun.position.copy(middle).add(new THREE.Vector3(14, 26, 17));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(4096);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 80 });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  /** Sends one agent where their status says they should be. */
  private direct(app: string, index: number, state: AgentState, instant: boolean): void {
    const key = `${app}/${state.role}`;
    const room = this.plan.rooms[index]!;
    let worker = this.workers.get(key);
    const onBreak = state.status === 'idle';
    if (!worker) {
      const seed = index * ROLES.length + ROLES.indexOf(state.role);
      const start = onBreak ? this.freeBreakSpot() : this.workSpot(room.index, state);
      const person = new Person(app, state.role, seed, teamColor(index), start);
      this.scene.add(person.root);
      const label = document.createElement('div');
      label.className = 'tag';
      this.labels.append(label);
      worker = { person, state, label, moveAt: 25 + seed * 4 };
      this.workers.set(key, worker);
    }
    const { person } = worker;
    const wasOnBreak = this.plan.breaks.includes(person.place);
    const spot = onBreak ? (wasOnBreak ? person.place : this.freeBreakSpot()) : this.workSpot(room.index, state);
    if (spot !== person.place) this.send(person, spot);
    if (instant) person.settle();
    person.busy = state.status === 'working';
    person.waving = state.status === 'waiting' || state.status === 'blocked';
    worker.state = state;
    this.writeLabel(worker);
  }

  private workSpot(index: number, state: AgentState): Spot {
    const room = this.plan.rooms[index]!;
    return state.status === 'waiting' ? room.board : room.desks[state.role];
  }

  private freeBreakSpot(kind?: Spot['doing']): Spot {
    const taken = new Set([...this.workers.values()].map(({ person }) => person.place));
    const free = this.plan.breaks.filter((spot) => !taken.has(spot));
    return free.find((spot) => spot.doing === kind) ?? free[0] ?? this.plan.breaks.at(-1)!;
  }

  private send(person: Person, spot: Spot): void {
    const { x, z } = person.root.position;
    person.goTo(spot, this.plan.grid.path({ x, z }, spot));
  }

  /** A page flies from one desk to the next when the work changes hands. */
  private handOver(before: AppState | undefined, now: AppState, index: number): void {
    const doing = (app: AppState | undefined) => app?.run?.stages.find((s) => s.status === 'active' || s.status === 'waiting');
    const from = doing(before)?.role;
    const to = doing(now)?.role;
    if (!from || !to || from === to || before?.run?.id !== now.run?.id) return;
    const room = this.plan.rooms[index]!;
    const above = (spot: Spot) => new THREE.Vector3(spot.x, 1.1, spot.z + (spot.face === 0 ? 0.8 : -0.8));
    const mesh = new Kit().box(0.34, 0.03, 0.44, '#ffffff', 0, 0, 0).box(0.24, 0.032, 0.05, teamColor(index), 0, 0, -0.12, { r: 0 }).build();
    this.scene.add(mesh);
    this.flying.push({ mesh, from: above(room.desks[from]), to: above(room.desks[to]), age: 0 });
  }

  private writeLabel({ state, label }: Worker): void {
    label.dataset.status = state.status;
    const name = document.createElement('b');
    name.textContent = ROLE_NAMES[state.role];
    const detail = document.createElement('span');
    detail.textContent = state.status === 'idle' && state.joins ? state.joins : state.activity;
    label.replaceChildren(name, detail);
  }

  private frame(now: number): void {
    this.timer.update(now);
    const time = this.timer.getElapsed();
    const dt = Math.min(this.timer.getDelta(), 0.1);
    if (!this.plan) return;
    if (this.glide) {
      const ease = 1 - Math.exp(-dt * 4);
      this.camera.position.lerp(this.glide.position, ease);
      this.controls.target.lerp(this.glide.target, ease);
      if (this.camera.position.distanceTo(this.glide.position) < 0.05) this.glide = undefined;
    }
    this.controls.update();
    for (const worker of this.workers.values()) {
      worker.person.update(time, dt);
      if (worker.state.status === 'idle' && time > worker.moveAt) this.changeBreak(worker, time);
    }
    this.movePages(dt);
    this.playPingPong(time);
    if (time - this.lastPaint > 0.2) {
      this.lastPaint = time;
      this.paintMonitors(false);
      this.building.arcade.draw((g, w, h) => paintArcade(g, w, h, time));
    }
    this.placeLabels();
    this.composer.render(dt);
    this.easeOff(this.timer.getDelta());
  }

  private changeBreak(worker: Worker, time: number): void {
    worker.moveAt = time + 35 + Math.random() * 40;
    if (worker.person.walking) return;
    const kinds: Spot['doing'][] = ['eat', 'coffee', 'relax', 'read', 'pingpong', 'arcade'];
    const others = kinds.filter((kind) => kind !== worker.person.place.doing);
    this.send(worker.person, this.freeBreakSpot(others[Math.floor(Math.random() * others.length)]));
  }

  private movePages(dt: number): void {
    for (const page of [...this.flying]) {
      page.age += dt / 1.3;
      if (page.age >= 1) {
        this.scene.remove(page.mesh);
        this.flying.splice(this.flying.indexOf(page), 1);
        continue;
      }
      page.mesh.position.lerpVectors(page.from, page.to, page.age);
      page.mesh.position.y += Math.sin(page.age * Math.PI) * 1.1;
      page.mesh.rotation.set(0.3, page.age * Math.PI * 2, 0);
    }
  }

  private playPingPong(time: number): void {
    const players = [...this.workers.values()].filter(({ person }) => person.place.doing === 'pingpong' && !person.walking);
    const { ball } = this.building;
    if (players.length < 2) return void ball.position.set(PINGPONG.x + 0.5, 0.83, PINGPONG.z + 0.3);
    const swing = Math.sin(time * 4.2);
    ball.position.set(PINGPONG.x + swing * 1.45, 0.85 + Math.abs(Math.cos(time * 4.2 + 0.5)) * 0.42, PINGPONG.z + Math.sin(time * 1.9) * 0.4);
  }

  private paintMonitors(all: boolean): void {
    const time = this.timer.getElapsed();
    this.apps.forEach((app, index) => {
      for (const { role, status } of app.agents) {
        const on = status === 'working';
        if (!on && !all) continue;
        for (const screen of this.building.rooms[index]!.monitors[role] ?? []) {
          screen.draw(paintMonitor(role, teamColor(index), on, time));
        }
      }
    });
  }

  private placeLabels(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    const point = new THREE.Vector3();
    const near = this.camera.position.distanceTo(this.controls.target) < 30;
    // On a phone, three teams' full labels would cover each other, so wide views show names only.
    const roomy = w > 600 || this.plan.rooms.some((room) => room.app === this.view);
    for (const { person, state, label } of this.workers.values()) {
      const active = state.status !== 'idle' && state.status !== 'ready';
      const inView = this.view === person.app && state.status === 'ready' && near;
      const show = active || inView || person === this.hovered;
      label.hidden = !show;
      if (!show) continue;
      label.classList.toggle('full', (active && roomy) || person === this.hovered);
      const top = person.root.position;
      point.set(top.x, person.place.pose === 'sit' && !person.walking ? 1.5 : person.waving ? 1.72 : 1.5, top.z).project(this.camera);
      label.style.transform = `translate(${((point.x + 1) / 2) * w}px, ${((1 - point.y) / 2) * h}px) translate(-50%, -100%)`;
      label.style.zIndex = person === this.hovered ? '10001' : String(Math.round((1 - point.z) * 10000));
    }
  }

  private pick(event: MouseEvent): Person | undefined {
    const box = this.renderer.domElement.getBoundingClientRect();
    const at = new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(at, this.camera);
    const people = [...this.workers.values()].map(({ person }) => person.root);
    return ray.intersectObjects(people)[0]?.object.userData.person as Person | undefined;
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.buttons) return;
    this.hovered = this.pick(event);
    this.renderer.domElement.style.cursor = this.hovered ? 'pointer' : 'grab';
  };

  private readonly onClick = (event: MouseEvent): void => {
    const dragged = Math.hypot(event.clientX - this.pressed.x, event.clientY - this.pressed.y) > 5;
    const person = dragged ? undefined : this.pick(event);
    if (person) this.onPick(person.app, person.role);
  };

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.focus(this.view, true);
  }

  /** On slow machines, give up soft contact shadows first, then sharpness. */
  private easeOff(dt: number): void {
    this.slowFrames = dt > 0.045 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 2);
    if (this.slowFrames < 60 || document.hidden) return;
    this.slowFrames = 0;
    if (this.ao.enabled) {
      this.ao.enabled = false;
      this.plain.enabled = true;
    } else if (this.renderer.getPixelRatio() > 1) {
      this.renderer.setPixelRatio(1);
      this.resize();
    }
  }
}

function paintArcade(g: CanvasRenderingContext2D, w: number, h: number, t: number): void {
  g.fillStyle = '#0d0b1e';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#6ef3a5';
  for (let i = 0; i < 12; i++) g.fillRect(w * (0.12 + (i % 6) * 0.12) + Math.sin(t) * w * 0.07, h * (0.18 + Math.floor(i / 6) * 0.17), w * 0.07, h * 0.08);
  g.fillStyle = '#ffe600';
  g.fillRect(w * (0.45 + Math.sin(t * 1.7) * 0.3), h * 0.84, w * 0.12, h * 0.06);
  g.fillRect(w * (0.5 + Math.sin(t * 1.7) * 0.3), h * (0.8 - ((t * 0.9) % 0.7)), w * 0.02, h * 0.07);
}
