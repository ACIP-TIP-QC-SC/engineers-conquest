import * as THREE from 'three';
import { MAP_TILES } from '../sim/world';

/**
 * 3D view. Draws every unit with one InstancedMesh (one draw call), which is
 * how the iPad can show hundreds of units at once. Placeholder shapes only;
 * real models arrive in the art phase.
 */
export class BattleScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private units: THREE.InstancedMesh;
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3(1, 1, 1);
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    // The iPad screen is 2x; cap at 2 so the GPU never renders more than it shows.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new THREE.Color(0x1c1f1a);

    this.camera = new THREE.PerspectiveCamera(40, 1, 1, 600);
    this.camera.position.set(MAP_TILES / 2, 95, MAP_TILES / 2 + 85);
    this.camera.lookAt(MAP_TILES / 2, 0, MAP_TILES / 2);

    this.scene.add(new THREE.HemisphereLight(0xdfe8d8, 0x2a2f24, 1.6));
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.4);
    sun.position.set(40, 80, 20);
    this.scene.add(sun);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(MAP_TILES, MAP_TILES, 1, 1),
      new THREE.MeshLambertMaterial({ color: 0x4a5a3c }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(MAP_TILES / 2, 0, MAP_TILES / 2);
    this.scene.add(ground);

    const grid = new THREE.GridHelper(MAP_TILES, MAP_TILES / 8, 0x5e6e4e, 0x55644a);
    grid.position.set(MAP_TILES / 2, 0.02, MAP_TILES / 2);
    this.scene.add(grid);

    this.units = this.makeUnits(0);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Places units between two rules snapshots; t is 0..1 through the current update. */
  updateUnits(prev: Float32Array, next: Float32Array, headings: Float32Array, t: number): void {
    const count = headings.length;
    if (count > this.units.instanceMatrix.count) {
      this.scene.remove(this.units);
      this.units.dispose();
      this.units = this.makeUnits(Math.max(count, 64));
    }
    const sameLength = prev.length === next.length;
    for (let i = 0; i < count; i++) {
      const nx = next[i * 2]!;
      const ny = next[i * 2 + 1]!;
      const px = sameLength ? prev[i * 2]! : nx;
      const py = sameLength ? prev[i * 2 + 1]! : ny;
      this.pos.set(px + (nx - px) * t, 0.5, py + (ny - py) * t);
      this.quat.setFromAxisAngle(this.up, -headings[i]!);
      this.matrix.compose(this.pos, this.quat, this.scale);
      this.units.setMatrixAt(i, this.matrix);
    }
    this.units.count = count;
    this.units.instanceMatrix.needsUpdate = true;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private makeUnits(capacity: number): THREE.InstancedMesh {
    // A simple wedge so you can see which way each unit faces.
    const body = new THREE.BoxGeometry(1.6, 0.8, 1.0);
    const mesh = new THREE.InstancedMesh(body, new THREE.MeshLambertMaterial({ color: 0xe0a43a }), capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }
}
