import type { MapDef } from '../sim/catalog';
import { paintGround } from '../render/landscape';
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
  /** Units: each player's colour and their positions in tiles (x, y pairs), drawn from the last to the first. */
  units: readonly { colour: string; spots: readonly number[] }[];
  /** Squares marked for Capstone strikes: top-left tile and size each. */
  strikes?: readonly [number, number, number][];
  /** Crates: positions in tiles (x, y pairs). */
  crates?: readonly number[];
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
  /** The map's size in tiles; the canvas is square, with a shorter map in its middle. */
  private width = 1;
  private height = 1;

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
    this.fog.width = this.width;
    this.fog.height = this.height;
    const g = this.fog.getContext('2d')!;
    const img = g.createImageData(this.width, this.height);
    for (let c = 0; c < tiles.length; c++) img.data[4 * c + 3] = tiles[c] === FOG_CLEAR ? 0 : tiles[c] === FOG_SEEN ? 105 : 225;
    g.putImageData(img, 0, 0);
  }

  /** Paints the ground once per map, one pixel to a tile. */
  setMap(map: MapDef): void {
    this.width = map.width;
    this.height = map.height;
    paintGround(map, this.ground);
  }

  /** The longer side of the map. */
  private get long(): number {
    return Math.max(this.width, this.height);
  }

  /** Map tile under a point on the minimap (page coordinates). */
  tileAt(clientX: number, clientY: number): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const long = this.long;
    const x = ((clientX - r.left) / Math.max(1, r.width)) * long - (long - this.width) / 2;
    const y = ((clientY - r.top) / Math.max(1, r.height)) * long - (long - this.height) / 2;
    return [Math.max(0, Math.min(this.width, x)), Math.max(0, Math.min(this.height, y))];
  }

  draw(state: MinimapState): void {
    const c = this.canvas;
    const css = c.getBoundingClientRect().width || 160;
    const px = Math.round(css * Math.min(2, window.devicePixelRatio || 1));
    if (px !== c.width) {
      c.width = px;
      c.height = px;
    }
    const ctx = this.ctx;
    const k = px / this.long;
    const left = ((this.long - this.width) / 2) * k;
    const top = ((this.long - this.height) / 2) * k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (state.dark) {
      ctx.fillStyle = '#0e1a24';
      ctx.fillRect(0, 0, px, px);
      // Squared paper, like the wells behind the pictures.
      ctx.fillStyle = '#1b2f40';
      for (let line = 1; line < 10; line++) {
        ctx.fillRect(Math.round((line * px) / 10), 0, 1, px);
        ctx.fillRect(0, Math.round((line * px) / 10), px, 1);
      }
      ctx.fillStyle = '#a9c4d6';
      ctx.font = `600 ${Math.round(px / 10)}px 'Barlow Condensed', system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const words = state.dark.split('\n');
      words.forEach((line, i) => ctx.fillText(line, px / 2, px / 2 + (i - (words.length - 1) / 2) * (px / 10)));
      return;
    }
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0e1a24';
    ctx.fillRect(0, 0, px, px);
    ctx.setTransform(k, 0, 0, k, left, top);
    ctx.drawImage(this.ground, 0, 0);
    for (const b of state.buildings) {
      ctx.fillStyle = b.colour;
      ctx.fillRect(b.tx, b.ty, b.w, b.h);
    }
    if (this.foggy) ctx.drawImage(this.fog, 0, 0);
    const dot = Math.max(1.2, 2.4 / k);
    for (let p = state.units.length - 1; p >= 0; p--) {
      const { colour, spots } = state.units[p]!;
      ctx.fillStyle = colour;
      for (let i = 0; i + 1 < spots.length; i += 2) ctx.fillRect(spots[i]! - dot / 2, spots[i + 1]! - dot / 2, dot, dot);
    }
    const box = Math.max(2.4, 5 / k);
    for (let i = 0; i + 1 < (state.crates?.length ?? 0); i += 2) {
      const [x, y] = [state.crates![i]!, state.crates![i + 1]!];
      ctx.fillStyle = '#000';
      ctx.fillRect(x - box / 2 - 1 / k, y - box / 2 - 1 / k, box + 2 / k, box + 2 / k);
      ctx.fillStyle = '#ffb347';
      ctx.fillRect(x - box / 2, y - box / 2, box, box);
    }
    for (const [x, y, n] of state.strikes ?? []) {
      ctx.fillStyle = 'rgb(255 59 38 / 0.45)';
      ctx.fillRect(x, y, n, n);
      ctx.strokeStyle = '#ff3b26';
      ctx.lineWidth = 2 / k;
      ctx.strokeRect(x, y, n, n);
    }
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
