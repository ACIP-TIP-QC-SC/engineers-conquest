import type { MapDef } from '../sim/catalog';
import { FOG_CLEAR, FOG_SEEN } from '../sim/fog';

/**
 * The minimap in the bottom-left corner: the ground, buildings, units and the
 * part of the map on screen. Drawn on a 2D canvas a few times a second. It goes
 * dark without a finished minimap tower, or during a power shortage.
 */

export interface MinimapBuilding {
  tx: number;
  ty: number;
  w: number;
  h: number;
  /** Colour to fill it with. */
  colour: string;
}

export interface MinimapState {
  /** Why the minimap is dark, or '' when it is on. */
  dark: string;
  buildings: readonly MinimapBuilding[];
  /** Unit positions in tiles, x, y pairs, the player's first then the others'. */
  mine: readonly number[];
  theirs: readonly number[];
  /** Corners of the view on the ground in tiles (x, y pairs), or empty. */
  view: readonly number[];
}

export class Minimap {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly ground: HTMLCanvasElement;
  /** The fog as one pixel per tile, painted when it changes. */
  private readonly fog: HTMLCanvasElement;
  private foggy = false;
  private tiles = 1;
  private size = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.ground = document.createElement('canvas');
    this.fog = document.createElement('canvas');
  }

  /** The player's fog of war (a FOG_ value per tile), or null for none. */
  setFog(tiles: Uint8Array | null): void {
    this.foggy = tiles !== null;
    if (!tiles) return;
    this.fog.width = this.tiles;
    this.fog.height = this.tiles;
    const g = this.fog.getContext('2d')!;
    const img = g.createImageData(this.tiles, this.tiles);
    for (let c = 0; c < tiles.length; c++) img.data[4 * c + 3] = tiles[c] === FOG_CLEAR ? 0 : tiles[c] === FOG_SEEN ? 105 : 225;
    g.putImageData(img, 0, 0);
  }

  /** Paints the ground once per map: snow, city blocks, forest and salvage fields. */
  setMap(map: MapDef): void {
    this.tiles = map.tiles;
    this.ground.width = map.tiles;
    this.ground.height = map.tiles;
    const g = this.ground.getContext('2d')!;
    g.fillStyle = '#c9cfd1';
    g.fillRect(0, 0, map.tiles, map.tiles);
    g.fillStyle = '#3d6b3f';
    for (const [x, y, w, h] of map.forests) g.fillRect(x, y, w, h);
    g.fillStyle = '#5a5f66';
    for (const [x, y, w, h] of map.blocks) g.fillRect(x, y, w, h);
    g.fillStyle = '#8a7350';
    for (const f of map.fields) {
      g.beginPath();
      g.arc(f.x + 0.5, f.y + 0.5, f.radius + 0.5, 0, Math.PI * 2);
      g.fill();
    }
  }

  /** Map tile under a point on the minimap (page coordinates). */
  tileAt(clientX: number, clientY: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const x = ((clientX - r.left) / Math.max(1, r.width)) * this.tiles;
    const y = ((clientY - r.top) / Math.max(1, r.height)) * this.tiles;
    return [Math.max(0, Math.min(this.tiles, x)), Math.max(0, Math.min(this.tiles, y))];
  }

  draw(state: MinimapState): void {
    const c = this.canvas;
    const css = c.getBoundingClientRect().width || 160;
    const px = Math.round(css * Math.min(2, window.devicePixelRatio || 1));
    if (px !== this.size) {
      this.size = px;
      c.width = px;
      c.height = px;
    }
    const ctx = this.ctx;
    const k = px / this.tiles;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (state.dark) {
      ctx.fillStyle = '#0c0e0b';
      ctx.fillRect(0, 0, px, px);
      ctx.fillStyle = '#9aa294';
      ctx.font = `${Math.round(px / 13)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const words = state.dark.split('\n');
      words.forEach((line, i) => ctx.fillText(line, px / 2, px / 2 + (i - (words.length - 1) / 2) * (px / 10)));
      return;
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.ground, 0, 0, px, px);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    for (const b of state.buildings) {
      ctx.fillStyle = b.colour;
      ctx.fillRect(b.tx, b.ty, b.w, b.h);
    }
    if (this.foggy) ctx.drawImage(this.fog, 0, 0, this.tiles, this.tiles);
    const dot = Math.max(1.2, 2.4 / k);
    ctx.fillStyle = '#ff5a4a';
    for (let i = 0; i + 1 < state.theirs.length; i += 2) ctx.fillRect(state.theirs[i]! - dot / 2, state.theirs[i + 1]! - dot / 2, dot, dot);
    ctx.fillStyle = '#7dff8a';
    for (let i = 0; i + 1 < state.mine.length; i += 2) ctx.fillRect(state.mine[i]! - dot / 2, state.mine[i + 1]! - dot / 2, dot, dot);
    if (state.view.length === 8) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5 / k;
      ctx.beginPath();
      ctx.moveTo(state.view[0]!, state.view[1]!);
      for (let i = 2; i < 8; i += 2) ctx.lineTo(state.view[i]!, state.view[i + 1]!);
      ctx.closePath();
      ctx.stroke();
    }
  }
}
