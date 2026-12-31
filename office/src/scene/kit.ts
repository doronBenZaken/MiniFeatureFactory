import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Collects simple coloured shapes and merges them into one mesh per material, so a whole
 * room of furniture costs a few draw calls. Every model in the office is made with this.
 */

type Finish = 'matte' | 'gloss' | 'metal' | 'glow';

const materials: Record<Finish, THREE.Material> = {
  matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }),
  gloss: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32 }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.75 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
};

export interface Placement {
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  finish?: Finish;
}

export class Kit {
  private readonly parts = new Map<Finish, THREE.BufferGeometry[]>();
  private readonly frames: THREE.Matrix4[] = [new THREE.Matrix4()];

  /** Runs `draw` with its shapes placed relative to a point and heading. */
  at(x: number, y: number, z: number, heading: number, draw: () => void): this {
    const frame = new THREE.Matrix4().makeRotationY(heading).setPosition(x, y, z);
    this.frames.push(this.frames.at(-1)!.clone().multiply(frame));
    draw();
    this.frames.pop();
    return this;
  }

  /** Box with softened edges. The position is its centre. */
  box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, p: Placement & { r?: number } = {}): this {
    const radius = Math.min(p.r ?? 0.02, Math.min(w, h, d) / 2 - 1e-4);
    const geometry = radius > 0.004 ? new RoundedBoxGeometry(w, h, d, 2, radius) : new THREE.BoxGeometry(w, h, d);
    return this.add(geometry, color, x, y, z, p);
  }

  cyl(top: number, bottom: number, h: number, color: string, x: number, y: number, z: number, p: Placement & { sides?: number } = {}): this {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, p.sides ?? 20), color, x, y, z, p);
  }

  ball(r: number, color: string, x: number, y: number, z: number, p: Placement & { cap?: number } = {}): this {
    return this.add(new THREE.SphereGeometry(r, 20, 14, 0, Math.PI * 2, 0, p.cap ?? Math.PI), color, x, y, z, p);
  }

  pill(r: number, length: number, color: string, x: number, y: number, z: number, p: Placement = {}): this {
    return this.add(new THREE.CapsuleGeometry(r, length, 5, 14), color, x, y, z, p);
  }

  ring(r: number, tube: number, color: string, x: number, y: number, z: number, p: Placement & { arc?: number } = {}): this {
    return this.add(new THREE.TorusGeometry(r, tube, 8, 24, p.arc ?? Math.PI * 2), color, x, y, z, p);
  }

  private add(source: THREE.BufferGeometry, color: string, x: number, y: number, z: number, p: Placement): this {
    const geometry = source.index ? source.toNonIndexed() : source;
    for (const name of Object.keys(geometry.attributes)) {
      if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
    }
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0)),
      new THREE.Vector3(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1),
    );
    geometry.applyMatrix4(this.frames.at(-1)!.clone().multiply(local));
    const { r, g, b } = new THREE.Color(color);
    const count = geometry.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const finish = p.finish ?? 'matte';
    this.parts.set(finish, [...(this.parts.get(finish) ?? []), geometry]);
    return this;
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    for (const [finish, geometries] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), materials[finish]);
      mesh.castShadow = finish !== 'glow';
      mesh.receiveShadow = finish !== 'glow';
      group.add(mesh);
    }
    return group;
  }
}

/** Repeating floor and wall patterns drawn on a canvas. `size` is the metres one tile covers. */
export function pattern(size: number, draw: (g: CanvasRenderingContext2D, px: number) => void): THREE.CanvasTexture {
  const px = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  draw(canvas.getContext('2d')!, px);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.setScalar(1 / size);
  texture.anisotropy = 8;
  return texture;
}

/** A flat floor whose texture coordinates are metres, to go with `pattern`. */
export function floor(x: number, z: number, w: number, d: number, texture: THREE.Texture, y = 0.01): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: texture, roughness: 0.7 }));
  mesh.position.set(x + w / 2, y, z + d / 2);
  mesh.receiveShadow = true;
  return mesh;
}
