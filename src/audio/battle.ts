/** What each weapon, hit and engine sounds like. Rules in, names of sounds out: nothing here touches the speakers. */
import { BUILDINGS, DMG_BALLISTIC, DMG_CHEMICAL, DMG_ELECTRIC, DMG_FLAK, UNITS, type UnitLook, type WEAPONS } from '../sim/catalog';
import type { SoundName } from './synth';

export type Weapon = (typeof WEAPONS)[number];
/** A sound and how loud it is (1 is full). */
export type Heard = readonly [SoundName, number];

/** Where something can be heard; `delay` in ms from now. */
export type Hear = (name: SoundName, x: number, z: number, loud: number, delay?: number) => void;

/** Weapons with a sound of their own, by who carries them. */
const OWN: Readonly<Record<string, Heard>> = {
  rivetman: ['rivet', 0.6],
  maskedTrooper: ['carbine', 0.55],
  stormcoilTank: ['thunder', 0.8],
  arcTower: ['thunder', 0.75],
};
const own = new Map<number, Heard>();
for (const t of [...UNITS, ...BUILDINGS]) if (t.weapon >= 0 && OWN[t.id]) own.set(t.weapon, OWN[t.id]!);

/** A shot leaving the barrel. */
export function shotSound(w: Weapon): Heard | null {
  const special = own.get(w.index);
  if (special) return special;
  if (w.fuse > 0) return ['charge', 0.8];
  if (w.pierce > 0) return ['rail', 1];
  if (w.slow > 0) return ['pump', 0.7];
  if (w.cone > 0) return ['spray', 0.6];
  if (w.melee > 0) return null;
  if (w.chain > 0) return ['zap', 0.45 + Math.min(0.4, w.damage / 150)];
  switch (w.type) {
    case DMG_BALLISTIC:
      return w.reload <= 6 ? ['rotary', 0.4] : ['rifle', w.damage > 15 ? 0.6 : 0.42];
    case DMG_FLAK:
      return ['flakGun', 0.6];
    case DMG_ELECTRIC:
      return ['coil', 0.7];
    case DMG_CHEMICAL:
      return w.reload <= 6 ? ['spray', 0.45] : ['acidShot', 0.45 + Math.min(0.4, w.damage / 300)];
  }
  if (w.damage >= 140 || w.splash > 1024) return ['howitzer', 0.95];
  return ['cannon', 0.45 + Math.min(0.4, w.damage / 250)];
}

/** Where it lands. */
export function hitSound(w: Weapon): Heard {
  if (w.fuse > 0) return ['bigBlast', 0.8];
  if (w.pierce > 0) return ['blast', 0.6];
  if (w.melee > 0) return ['punch', 0.8];
  if (w.slow > 0) return ['thud', 0.4];
  if (w.cone > 0 || w.chain > 0) return ['ping', 0];
  if (w.type === DMG_BALLISTIC) return ['ping', 0.35];
  if (w.type === DMG_FLAK) return ['flakBurst', 0.5];
  if (w.type === DMG_ELECTRIC) return ['pulse', 0.35];
  if (w.type === DMG_CHEMICAL) return ['acidSplash', w.reload <= 6 ? 0.25 : 0.6];
  return w.damage >= 80 || w.splash > 0 ? ['blast', 0.4 + Math.min(0.5, w.damage / 350)] : ['clang', 0.55];
}

export type Engine = 'treads' | 'wheels' | 'steps' | 'rotors';

/** What moving sounds like; soldiers walk too softly to be heard from up here. */
export function engineOf(look: UnitLook): Engine | null {
  switch (look) {
    case 'infantry':
      return null;
    case 'mech':
    case 'artilleryMech':
    case 'colossus':
      return 'steps';
    case 'gyro':
    case 'drone':
    case 'duster':
    case 'crane':
      return 'rotors';
    case 'harvester':
    case 'carrier':
    case 'artillery':
      return 'wheels';
    default:
      return 'treads';
  }
}

/** Where the player looks: the middle of the view in tiles, and how far away the camera is. */
export interface Ear {
  x: number;
  z: number;
  far: number;
}

/** How loud (0..1) and how far left or right (-1..1) something at (x, z) is. Beyond two and a half screens there is nothing. */
export function placeSound(ear: Ear, x: number, z: number): { loud: number; side: number } {
  // About half of what the screen shows, side to side.
  const half = Math.max(8, ear.far * 0.62);
  const dx = (x - ear.x) / half;
  const dz = ((z - ear.z) / half) * 1.3;
  const d = Math.hypot(dx, dz);
  if (d >= 2.5) return { loud: 0, side: 0 };
  const fade = Math.min(1, (2.5 - d) / 0.8);
  // From high up everything is a little farther away.
  const height = Math.min(1, 1.15 - ear.far / 130);
  return { loud: (fade * height) / (1 + d * d * 1.1), side: Math.max(-0.8, Math.min(0.8, dx * 0.6)) };
}

/** Adds up what hums, burns and drives around the view: many of a kind are one louder sound, from where most of it is. */
export class Around {
  private readonly sums = new Map<string, { power: number; side: number }>();

  constructor(private readonly ear: Ear) {}

  add(name: string, x: number, z: number, loud: number): void {
    const at = placeSound(this.ear, x, z);
    const power = (at.loud * loud) ** 2;
    if (power < 1e-5) return;
    const s = this.sums.get(name);
    if (s) {
      s.power += power;
      s.side += at.side * power;
    } else this.sums.set(name, { power, side: at.side * power });
  }

  result(): Record<string, { loud: number; side: number }> {
    const out: Record<string, { loud: number; side: number }> = {};
    for (const [name, s] of this.sums) out[name] = { loud: Math.min(0.8, Math.sqrt(s.power)), side: s.side / s.power };
    return out;
  }
}
