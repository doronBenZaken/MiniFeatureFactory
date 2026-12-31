import * as THREE from 'three';
import type { AppState, Role, StageStatus } from '../../../src/mastra/office/protocol';

const FONT = '"Hanken Grotesk Variable", "Helvetica Neue", sans-serif';

/** A canvas you can hang on a wall or a monitor. */
export class Screen {
  readonly mesh: THREE.Mesh;
  private readonly g: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;

  constructor(width: number, height: number, pixels: number) {
    const canvas = document.createElement('canvas');
    canvas.width = pixels;
    canvas.height = Math.round((pixels * height) / width);
    this.g = canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false }),
    );
  }

  draw(paint: (g: CanvasRenderingContext2D, w: number, h: number) => void): void {
    this.g.save();
    this.g.clearRect(0, 0, this.g.canvas.width, this.g.canvas.height);
    paint(this.g, this.g.canvas.width, this.g.canvas.height);
    this.g.restore();
    this.texture.needsUpdate = true;
  }
}

/** Text painted on the floor. */
export function floorText(text: string, color: string, width: number, height: number, opacity = 1): THREE.Mesh {
  const screen = new Screen(width, height, 1024);
  screen.draw((g, w, h) => {
    g.fillStyle = color;
    g.font = `800 ${h * 0.8}px ${FONT}`;
    g.textBaseline = 'middle';
    g.fillText(text, 0, h * 0.54, w);
  });
  const map = (screen.mesh.material as THREE.MeshBasicMaterial).map;
  screen.mesh.material = new THREE.MeshStandardMaterial({ map, transparent: true, opacity, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
  screen.mesh.rotation.x = -Math.PI / 2;
  screen.mesh.receiveShadow = true;
  return screen.mesh;
}

/** What each job looks like on a monitor. `t` moves only while the agent works. */
export function paintMonitor(role: Role, color: string, on: boolean, t: number): (g: CanvasRenderingContext2D, w: number, h: number) => void {
  return (g, w, h) => {
    g.fillStyle = on ? '#14171c' : '#20242b';
    g.fillRect(0, 0, w, h);
    if (!on) {
      g.fillStyle = color;
      g.globalAlpha = 0.85;
      g.beginPath();
      g.arc(w / 2, h / 2, h * 0.13, 0, Math.PI * 2);
      g.fill();
      return;
    }
    const u = h / 16;
    const noise = (i: number) => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    if (role === 'coder') {
      const scroll = Math.floor(t * 2);
      const inks = ['#7fd1ff', '#ffd479', '#c792ea', '#9ee493', '#e7e9ee'];
      for (let row = 0; row < 13; row++) {
        const line = row + scroll;
        let x = u * (1.5 + Math.floor(noise(line) * 4) * 1.4);
        for (let word = 0; word < 1 + noise(line + 7) * 4; word++) {
          const length = u * (1.5 + noise(line * 3 + word) * 5);
          g.fillStyle = inks[Math.floor(noise(line + word * 5) * inks.length)]!;
          g.fillRect(x, u * (1.6 + row * 1.05), row === 12 ? length * ((t * 2) % 1) : length, u * 0.5);
          x += length + u * 0.7;
        }
      }
    } else if (role === 'testing') {
      const done = Math.floor(t * 1.6) % 12;
      for (let row = 0; row < 8; row++) {
        const passed = row < done;
        g.fillStyle = passed ? '#43c878' : '#ff6b57';
        g.beginPath();
        g.arc(u * 2, u * (2 + row * 1.7), u * 0.5, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#d9dde5';
        g.fillRect(u * 3.4, u * (1.72 + row * 1.7), u * (6 + noise(row) * 12), u * 0.55);
      }
    } else if (role === 'reviewer') {
      const mark = Math.floor(t * 1.2) % 10;
      for (let row = 0; row < 12; row++) {
        const kind = noise(row + 3);
        g.fillStyle = kind > 0.66 ? '#1d4a33' : kind > 0.4 ? '#5a2626' : '#1b1f26';
        g.fillRect(0, u * (1.4 + row * 1.15), w, u * 1.05);
        g.fillStyle = kind > 0.66 ? '#9ee493' : kind > 0.4 ? '#ffb0a3' : '#8b93a1';
        g.fillRect(u * 1.5, u * (1.7 + row * 1.15), u * (5 + noise(row) * 14), u * 0.45);
      }
      g.strokeStyle = '#ffe600';
      g.lineWidth = u * 0.3;
      g.strokeRect(u * 0.5, u * (1.3 + mark * 1.15), w - u, u * 1.25);
    } else if (role === 'ux') {
      g.fillStyle = '#f3f1ec';
      g.fillRect(0, 0, w, h);
      const card = Math.floor(t) % 3;
      for (let i = 0; i < 3; i++) {
        g.fillStyle = '#ffffff';
        g.fillRect(u * (1.5 + i * 7.6), u * 2, u * 6.4, u * 11.5);
        g.fillStyle = i === card ? color : '#d6d2c8';
        g.fillRect(u * (2.1 + i * 7.6), u * 2.7, u * 5.2, u * 4);
        g.fillStyle = '#b9b4a8';
        for (let row = 0; row < 3; row++) g.fillRect(u * (2.1 + i * 7.6), u * (7.6 + row * 1.5), u * (5 - row), u * 0.6);
      }
    } else {
      g.fillStyle = '#fbfaf6';
      g.fillRect(0, 0, w, h);
      g.fillStyle = color;
      g.fillRect(u * 3, u * 1.8, u * 9, u * 1.1);
      const rows = 1 + (Math.floor(t * 1.5) % 8);
      g.fillStyle = '#77736a';
      for (let row = 0; row < rows; row++) g.fillRect(u * 3, u * (4 + row * 1.3), u * (13 + noise(row) * 6), u * 0.5);
    }
  };
}

const STAGE_FILL: Record<StageStatus, string> = {
  pending: '#3a3f48', active: '', waiting: '#ffe600', done: '#43c878', failed: '#ff5a45', skipped: '#3a3f48',
};

/** The big screen in each room: the app, the current request and where it is in the workflow. */
export function paintBoard(app: AppState, color: string): (g: CanvasRenderingContext2D, w: number, h: number) => void {
  return (g, w, h) => {
    g.fillStyle = '#16191f';
    g.fillRect(0, 0, w, h);
    g.fillStyle = color;
    g.fillRect(0, 0, w, h * 0.34);
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    g.font = `800 ${h * 0.24}px ${FONT}`;
    g.fillText(app.name, h * 0.1, h * 0.18);
    const run = app.run;
    g.fillStyle = '#eef0f4';
    g.font = `600 ${h * 0.085}px ${FONT}`;
    wrap(g, run ? run.request : 'No request right now. The team is on a break.', h * 0.1, h * 0.47, w - h * 0.2, h * 0.11);
    if (!run) return;
    const gap = h * 0.05;
    const width = (w - h * 0.2 - gap * (run.stages.length - 1)) / run.stages.length;
    run.stages.forEach((stage, i) => {
      const x = h * 0.1 + i * (width + gap);
      g.fillStyle = stage.status === 'active' ? color : STAGE_FILL[stage.status];
      g.fillRect(x, h * 0.73, width, h * 0.07);
      g.fillStyle = stage.status === 'active' || stage.status === 'waiting' ? '#fff' : '#a6adb8';
      g.font = `600 ${h * 0.058}px ${FONT}`;
      g.fillText(stage.label, x, h * 0.87, width + gap * 0.6);
    });
  };
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, line: number): void {
  const lines = [''];
  for (const word of text.split(' ')) {
    const next = `${lines.at(-1)} ${word}`.trim();
    if (g.measureText(next).width > width && lines.length < 2) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  lines.forEach((each, i) => g.fillText(each, x, y + i * line, width));
}
