/**
 * Pictures of units and buildings for the cards, taken from the models of the game itself.
 * One is taken in a frame, after somebody asked for it, and then kept.
 */
import * as THREE from 'three';
import type { ModelMesh } from './kit';

/** Size of a picture in pixels; it is taken twice as large and then halved, for smooth edges. */
const [WIDE, HIGH] = [168, 126];
const TAKEN = 2;
/** From where it is taken: turned to the right of the front, and from above (radians). */
const [TURN, LIFT] = [0.95, 0.52];

export interface Sitter {
  base: ModelMesh;
  top: ModelMesh | null;
  body: THREE.Color;
  trim: THREE.Color;
  /** Soldiers are drawn larger than their models. */
  size: number;
}

export class Portraits {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
  private readonly target = new THREE.WebGLRenderTarget(WIDE * TAKEN, HIGH * TAKEN);
  private readonly done = new Map<string, string>();
  private readonly waiting = new Map<string, ((src: string) => void)[]>();
  private readonly large = document.createElement('canvas');
  private readonly small = document.createElement('canvas');
  /** Brightness as the screen wants it, for the straight values the graphics chip gives. */
  private readonly bright = Uint8ClampedArray.from({ length: 256 }, (_, v) => 255 * (v <= 0.8 ? v / 255 * 12.92 : 1.055 * (v / 255) ** (1 / 2.4) - 0.055));

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const sun = new THREE.DirectionalLight(0xfff1d6, 3.1);
    sun.position.set(-3, 9, 7);
    const back = new THREE.DirectionalLight(0xbcd4ff, 0.9);
    back.position.set(6, 3, -5);
    this.scene.add(sun, back, new THREE.HemisphereLight(0xe8eee2, 0x5a5448, 2.1));
    this.large.width = WIDE * TAKEN;
    this.large.height = HIGH * TAKEN;
    this.small.width = WIDE;
    this.small.height = HIGH;
  }

  /** Gives the picture called `key` to `use`, now or as soon as it is taken. */
  ask(key: string, use: (src: string) => void): void {
    const src = this.done.get(key);
    if (src) use(src);
    else this.waiting.set(key, [...(this.waiting.get(key) ?? []), use]);
  }

  /** Takes the next picture that somebody waits for. The models are borrowed, so call it before they are filled for the frame. */
  takeNext(sitterOf: (key: string) => Sitter): void {
    const [key, uses] = this.waiting.entries().next().value ?? [];
    if (key === undefined || !uses) return;
    this.waiting.delete(key);
    const src = this.take(sitterOf(key));
    this.done.set(key, src);
    for (const use of uses) use(src);
  }

  private take(s: Sitter): string {
    const parts = [s.base, s.top].filter((m) => m !== null);
    const homes = parts.map((m) => m.mesh.parent);
    const box = new THREE.Box3();
    for (const m of parts) {
      m.begin(false);
      const [matrix, k] = m.next(s.body, s.trim);
      new THREE.Matrix4().makeScale(s.size, s.size, s.size).toArray(matrix, k * 16);
      m.end();
      m.mesh.geometry.computeBoundingBox();
      box.union(m.mesh.geometry.boundingBox!);
      this.scene.add(m.mesh);
    }
    box.min.multiplyScalar(s.size);
    box.max.multiplyScalar(s.size);
    this.frame(box);

    const r = this.renderer;
    const clear = r.getClearAlpha();
    const shadows = r.shadowMap.enabled;
    r.setRenderTarget(this.target);
    r.setClearAlpha(0);
    r.shadowMap.autoUpdate = false;
    r.clear();
    r.render(this.scene, this.camera);
    const [w, h] = [WIDE * TAKEN, HIGH * TAKEN];
    const px = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(this.target, 0, 0, w, h, px);
    r.setRenderTarget(null);
    r.setClearAlpha(clear);
    r.shadowMap.autoUpdate = true;
    r.shadowMap.enabled = shadows;
    parts.forEach((m, k) => {
      homes[k]?.add(m.mesh);
      m.begin(false);
      m.end();
    });

    const g = this.large.getContext('2d')!;
    const image = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // The graphics chip counts from the bottom.
        const from = ((h - 1 - y) * w + x) * 4;
        const to = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) image.data[to + c] = this.bright[px[from + c]!]!;
        image.data[to + 3] = px[from + 3]!;
      }
    }
    g.putImageData(image, 0, 0);
    const out = this.small.getContext('2d')!;
    out.clearRect(0, 0, WIDE, HIGH);
    out.imageSmoothingQuality = 'high';
    out.drawImage(this.large, 0, 0, WIDE, HIGH);
    return this.small.toDataURL('image/png');
  }

  /** Points the camera so that the box fills the picture. */
  private frame(box: THREE.Box3): void {
    const c = this.camera;
    const middle = box.getCenter(new THREE.Vector3());
    c.position.set(Math.cos(TURN) * Math.cos(LIFT), Math.sin(LIFT), Math.sin(TURN) * Math.cos(LIFT)).multiplyScalar(30).add(middle);
    c.lookAt(middle);
    c.updateMatrixWorld();
    const seen = new THREE.Box3();
    for (let k = 0; k < 8; k++) {
      seen.expandByPoint(new THREE.Vector3(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).applyMatrix4(c.matrixWorldInverse));
    }
    // The corners of the box are mostly empty, so it may come closer.
    const half = Math.max((seen.max.x - seen.min.x) / WIDE, (seen.max.y - seen.min.y) / HIGH) * 0.41;
    const [x, y] = [(seen.min.x + seen.max.x) / 2, (seen.min.y + seen.max.y) / 2];
    Object.assign(c, { left: x - half * WIDE, right: x + half * WIDE, top: y + half * HIGH, bottom: y - half * HIGH });
    c.updateProjectionMatrix();
  }
}
