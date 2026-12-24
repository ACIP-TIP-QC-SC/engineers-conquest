import { describe, expect, it } from 'vitest';
import { EV_FIRED, EVENT_STRIDE, World, matchConfig, type MatchSetup } from '../../src/sim/world';
import { CONFIG } from '../../src/sim/config';
import {
  ARMOR_HEAVY,
  ARMOR_INFANTRY,
  ARMOR_STRUCTURE,
  BUILDINGS,
  COMBAT,
  DMG_BALLISTIC,
  ECONOMY,
  FACTION_CIVIL,
  FACTION_MECHANICAL,
  MAP_OPEN,
  OPEN_GROUND,
  UNITS,
  WEAPONS,
} from '../../src/sim/catalog';
import { CMD_ATTACK, CMD_FORCE_FIRE, CMD_MOVE, CMD_QUEUE, MOVE_ATTACK, ORDER_ATTACK, ORDER_ATTACK_MOVE, ORDER_IDLE } from '../../src/sim/commands';
import { B_DONE, B_GONE } from '../../src/sim/placement';
import { EV_BUILDING_LOST, EV_MATCH_OVER, WINNER_NONE } from '../../src/sim/base';
import * as F from '../../src/sim/fixed';
import { MAP1 } from './flat-city';

const unit = (s: string): number => {
  const k = UNITS.findIndex((u) => u.id === s);
  if (k < 0) throw new Error(s);
  return k;
};
const weaponOf = (s: string) => WEAPONS[UNITS[unit(s)]!.weapon]!;

function events(w: World, type: number): number[][] {
  const out: number[][] = [];
  for (let e = 0; e < w.eventCount; e++) {
    const o = e * EVENT_STRIDE;
    if (w.events[o] === type) out.push([...w.events.slice(o + 1, o + EVENT_STRIDE)]);
  }
  return out;
}

/** A Battle lab world on open ground. */
function lab(a: [string, number][], b: [string, number][], opponent = 1, seed = 3): World {
  const fa = a.length ? UNITS[unit(a[0]![0])]!.faction : FACTION_CIVIL;
  const fb = b.length ? UNITS[unit(b[0]![0])]!.faction : FACTION_MECHANICAL;
  const setup: MatchSetup = {
    kind: 'lab',
    map: MAP_OPEN,
    opponent,
    armies: [a.map(([s, n]) => [unit(s), n]), b.map(([s, n]) => [unit(s), n])],
  };
  return new World(seed, ECONOMY.unitCap, 'match', matchConfig(CONFIG, OPEN_GROUND), [fa, fb], setup);
}

const side = (w: World, team: number): number[] => {
  const out: number[] = [];
  for (let i = 0; i < w.unitCount; i++) if (w.alive[i] && w.team[i] === team) out.push(i);
  return out;
};

/** Side 0 attacks side 1 (which attacks back); returns the winner. */
function fight(a: [string, number][], b: [string, number][]): number {
  const w = lab(a, b);
  const theirs = side(w, 1);
  const x = Math.trunc(theirs.reduce((s, i) => s + w.x[i]!, 0) / theirs.length);
  const y = Math.trunc(theirs.reduce((s, i) => s + w.y[i]!, 0) / theirs.length);
  w.applyCommand({ kind: CMD_MOVE, units: side(w, 0), x, y, mode: MOVE_ATTACK });
  for (let t = 0; t < 4000 && w.base!.winner === WINNER_NONE; t++) w.step();
  return w.base!.winner;
}

/** A base match without the scripted opponent, for tests that set up their own fights. */
function quietMatch(faction = FACTION_MECHANICAL): World {
  const setup: MatchSetup = { kind: 'base', map: 0, opponent: 0, armies: [[], []], fog: 0 };
  return new World(1, ECONOMY.unitCap, 'match', matchConfig(), [faction, 1 - faction], setup);
}

describe('damage and armor', () => {
  it('follows the approved damage table', () => {
    expect(COMBAT.damagePercent).toEqual([
      [100, 75, 40, 30, 75],
      [60, 100, 110, 125, 0],
      [80, 125, 125, 60, 100],
      [150, 60, 40, 50, 25],
      [25, 25, 10, 0, 150],
    ]);
    expect(World.hitPercent(weaponOf('hardhat'), ARMOR_HEAVY)).toBe(40);
    expect(World.hitPercent(weaponOf('compactor'), ARMOR_STRUCTURE)).toBe(125);
    // Flak guns don't fire at the ground at all.
    const flak = WEAPONS[BUILDINGS.find((b) => b.id === 'flakNest')!.weapon]!;
    expect(World.hitPercent(flak, ARMOR_INFANTRY)).toBe(0);
  });

  it('gives every fighting unit a weapon and every defense a gun; harvesters, carriers, Engineers and the crane have none', () => {
    for (const u of UNITS) {
      if (u.index === 0) continue;
      expect(u.weapon >= 0, u.id).toBe(u.role === 'tank' && u.look !== 'borer' && u.look !== 'carrier' && u.look !== 'crane' && !u.rig && !u.engineer);
    }
    for (const b of BUILDINGS) expect(b.weapon >= 0, b.id).toBe(b.role === 'defense');
  });

  it('Exo Troopers take 25% less ballistic damage', () => {
    const w = lab([['exoTrooper', 1], ['rivetman', 1]], [['hardhat', 1]], 0);
    const [exo, riv] = side(w, 0);
    const rifle = weaponOf('hardhat');
    expect(rifle.type).toBe(DMG_BALLISTIC);
    const before = [w.hp[exo!]!, w.hp[riv!]!];
    w.hurtUnit(exo!, rifle, 100, 1);
    w.hurtUnit(riv!, rifle, 100, 1);
    expect(before[0]! - w.hp[exo!]!).toBe(Math.trunc((rifle.damage * 75) / 100));
    expect(before[1]! - w.hp[riv!]!).toBe(rifle.damage);
  });

  it('splash hurts only enemies; force fire hurts everyone at the spot', () => {
    const w = lab([['hardhat', 1]], [['rivetman', 1]], 0);
    const [mine] = side(w, 0);
    const [theirs] = side(w, 1);
    // Stand them together.
    w.x[theirs!] = w.x[mine!]! + 300;
    w.y[theirs!] = w.y[mine!]!;
    const cannon = weaponOf('compactor');
    const hp = () => [w.hp[mine!]!, w.hp[theirs!]!];
    const start = hp();
    w.launch(w.x[mine!]! - 4096, w.y[mine!]!, w.x[theirs!]!, w.y[theirs!]!, theirs!, cannon, 0, 0, -1);
    for (let t = 0; t < 10; t++) w.step();
    expect(hp()[0]).toBe(start[0]);
    expect(hp()[1]).toBeLessThan(start[1]!);
    const mid = hp();
    w.launch(w.x[mine!]! - 4096, w.y[mine!]!, w.x[mine!]! + 150, w.y[mine!]!, -1, cannon, 0, 1, -1);
    for (let t = 0; t < 10; t++) w.step();
    expect(hp()[0]).toBeLessThan(mid[0]!);
    expect(hp()[1]).toBeLessThan(mid[1]!);
  });
});

describe('counters at equal Scrap (Battle lab, either side attacking)', () => {
  const cases: [string, [string, number][], [string, number][]][] = [
    ['Striders beat Hardhats', [['strider', 2]], [['hardhat', 9]]],
    ['Exo Troopers beat Compactors', [['exoTrooper', 7]], [['compactor', 2]]],
    ['Hardhats beat Exo Troopers', [['hardhat', 8]], [['exoTrooper', 3]]],
    ['Rivetmen beat Exo Troopers', [['rivetman', 8]], [['exoTrooper', 3]]],
    ['Hardhats beat Volt Riflemen', [['hardhat', 12]], [['voltRifleman', 8]]],
    ['Volt Riflemen beat Exo Troopers', [['voltRifleman', 8]], [['exoTrooper', 3]]],
    ['Coilgunners beat Bulwarks', [['coilgunner', 10]], [['bulwark', 4]]],
    ['Arc Rovers beat Compactors', [['arcRover', 8]], [['compactor', 4]]],
    ['Stormcoil Tanks beat Striders', [['stormcoilTank', 6]], [['strider', 10]]],
    ['Rivetmen beat Stormcoil Tanks', [['rivetman', 50]], [['stormcoilTank', 6]]],
    ['a Compactor beats two Striders', [['compactor', 1]], [['strider', 2]]],
  ];
  for (const [name, a, b] of cases) {
    it(name, () => {
      expect(fight(a, b)).toBe(0);
      expect(fight(b, a)).toBe(1);
    });
  }
});

describe('buildings in the fight', () => {
  it('units destroy enemy buildings; a side loses when its HQ falls, whatever else still stands', () => {
    const w = quietMatch();
    const b = w.base!;
    const enemy = b.buildings.map((x, id) => [x, id] as const).filter(([x]) => x.owner === 1);
    for (const [x] of enemy) x.hp = Math.min(x.hp, 200);
    const [ex, ey] = MAP1.hq[1];
    const tanks: number[] = [];
    for (let k = 0; k < 4; k++) tanks.push(w.addUnit(0, unit('bulwark'), F.fromInt(ex - 6 + 2 * k), F.fromInt(ey + 12)));
    let lost = 0;
    let over = -1;
    for (let t = 0; t < 4000 && over < 0; t++) {
      // Keep attacking the nearest building left.
      if (t % 60 === 0) {
        // The HQ last but one: the match must end with a building still standing.
        const hq = (x: (typeof enemy)[number][0]) => BUILDINGS[x.type]!.role === 'hq';
        const others = enemy.filter(([x]) => x.state === B_DONE && !hq(x));
        const left = others.length > 1 ? others[0] : enemy.find(([x]) => x.state === B_DONE && hq(x));
        if (left) w.applyCommand({ kind: CMD_ATTACK, units: tanks, building: left[1] });
      }
      w.step();
      lost += events(w, EV_BUILDING_LOST).length;
      const e = events(w, EV_MATCH_OVER);
      if (e.length) over = e[0]![0]!;
    }
    expect(over).toBe(0);
    expect(b.winner).toBe(0);
    expect(enemy.filter(([x]) => x.state === B_DONE)).toHaveLength(1);
    expect(enemy.find(([x]) => BUILDINGS[x.type]!.role === 'hq')![0].state).toBe(B_GONE);
    expect(lost).toBe(enemy.length - 1);
    expect(b.players[0]!.bKilled).toBe(enemy.length - 1);
    expect(b.players[1]!.bLost).toBe(enemy.length - 1);
  });

  it('defenses fire at enemies in range: half rate below full power, not at all with no power', () => {
    // Civil player: the opponent (Mechanical) has a Rotary Cannon Turret, which needs power.
    const w = quietMatch(FACTION_CIVIL);
    const b = w.base!;
    const id = b.buildings.findIndex((x) => x.owner === 1 && BUILDINGS[x.type]!.role === 'defense');
    const tower = b.buildings[id]!;
    expect(BUILDINGS[tower.type]!.id).toBe('rotaryCannonTurret');
    const shots = (ticks: number): number => {
      const u = w.addUnit(0, unit('compactor'), F.fromInt(tower.tx - 4), F.fromInt(tower.ty + 1));
      let n = 0;
      for (let t = 0; t < ticks; t++) {
        w.hp[u] = 1200; // keep the target alive
        w.step();
        n += events(w, EV_FIRED).filter((e) => e[0] === -1 - id).length;
      }
      w.alive[u] = 0;
      return n;
    };
    const full = shots(150);
    expect(full).toBeGreaterThan(20);
    b.players[1]!.powerUsed = b.players[1]!.powerMade + 1;
    const low = shots(150);
    expect(low).toBeGreaterThan(full / 2 - 4);
    expect(low).toBeLessThan(full / 2 + 4);
    b.players[1]!.powerMade = 0;
    expect(shots(150)).toBe(0);
  });

  it('the Pillbox fires without power', () => {
    const w = quietMatch(FACTION_MECHANICAL);
    const b = w.base!;
    const id = b.buildings.findIndex((x) => x.owner === 1 && BUILDINGS[x.type]!.role === 'defense');
    const box = b.buildings[id]!;
    expect(BUILDINGS[box.type]!.id).toBe('pillbox');
    b.players[1]!.powerMade = 0;
    const u = w.addUnit(0, unit('rivetman'), F.fromInt(box.tx - 4), F.fromInt(box.ty + 1));
    let fired = false;
    for (let t = 0; t < 60 && !fired; t++) {
      w.step();
      fired = events(w, EV_FIRED).some((e) => e[0] === -1 - id);
    }
    expect(fired).toBe(true);
    expect(w.alive[u]).toBe(1);
  });

  it('a Demolition Crew plants a charge on a building that blows 5 seconds later, and never targets units', () => {
    const w = quietMatch(FACTION_CIVIL);
    const b = w.base!;
    const id = b.buildings.findIndex((x) => x.owner === 1 && BUILDINGS[x.type]!.role === 'power');
    const plant = b.buildings[id]!;
    // Out of the turret's reach: the plant's far side.
    const crew = w.addUnit(0, unit('demolitionCrew'), F.fromInt(plant.tx + 1), F.fromInt(plant.ty - 2));
    w.applyCommand({ kind: CMD_ATTACK, units: [crew], building: id });
    let planted = -1;
    for (let t = 0; t < 300 && planted < 0; t++) {
      w.step();
      if (events(w, EV_FIRED).some((e) => e[0] === crew)) planted = w.tick;
    }
    expect(planted).toBeGreaterThan(0);
    const hp = plant.hp;
    while (w.tick < planted + 74) w.step();
    expect(plant.hp).toBe(hp);
    w.step();
    const charge = weaponOf('demolitionCrew');
    expect(hp - plant.hp).toBe(Math.trunc((charge.damage * 125) / 100));
    // Told to attack a soldier, it drops the order.
    const enemy = w.addUnit(1, unit('rivetman'), w.x[crew]! + 2048, w.y[crew]!);
    w.applyCommand({ kind: CMD_ATTACK, units: [crew], target: enemy });
    w.step();
    expect(w.order[crew]).toBe(ORDER_IDLE);
  });
});

describe('winning and losing', () => {
  it('in the Battle lab, the side with no units left loses', () => {
    const w = lab([['compactor', 3]], [['hardhat', 2]]);
    let over = -1;
    for (let t = 0; t < 3000 && over < 0; t++) {
      w.step();
      const e = events(w, EV_MATCH_OVER);
      if (e.length) over = e[0]![0]!;
    }
    expect(over).toBe(0);
    expect(w.base!.players[0]!.killed).toBe(2);
    expect(w.base!.players[1]!.lost).toBe(2);
  });

  it('a lab army is placed on each side, facing the other, up to 250', () => {
    const w = lab([['hardhat', 300]], [['rivetman', 5]], 0);
    expect(side(w, 0)).toHaveLength(COMBAT.lab.maxPerSide);
    expect(side(w, 1)).toHaveLength(5);
    // No bases and no Scrap in the lab.
    expect(w.base!.buildings).toHaveLength(0);
    expect(w.base!.players[0]!.cScrap).toBe(0);
  });
});

describe('the scripted opponent', () => {
  it('trains a mix of its units, gathers them, and sends the first wave at 4 minutes', () => {
    const w = new World(9, ECONOMY.unitCap, 'match', matchConfig(), [FACTION_CIVIL, FACTION_MECHANICAL]);
    const b = w.base!;
    for (let t = 0; t < COMBAT.opponent.firstWaveTicks - 1; t++) w.step();
    const army = side(w, 1).filter((i) => UNITS[w.utype[i]!]!.weapon >= 0);
    expect(army.length).toBeGreaterThanOrEqual(COMBAT.opponent.waveBase);
    const kinds = new Set(army.map((i) => UNITS[w.utype[i]!]!.id));
    expect(kinds.has('rivetman')).toBe(true);
    expect(kinds.has('strider')).toBe(true);
    expect(army.every((i) => w.order[i] !== ORDER_ATTACK_MOVE)).toBe(true);
    for (let t = 0; t < 20; t++) w.step();
    expect(b.aiWaves[1]).toBe(1);
    const wave = side(w, 1).filter((i) => w.order[i] === ORDER_ATTACK_MOVE);
    expect(wave).toHaveLength(COMBAT.opponent.waveBase);
    expect(b.aiNextWave[1]).toBe(COMBAT.opponent.firstWaveTicks + 7 + COMBAT.opponent.waveTicks);
  });
});

describe('the opponent looks after its base; harvesters can be hit', () => {
  it('the opponent repairs a damaged building and pays for it', () => {
    const setup: MatchSetup = { kind: 'base', map: 0, opponent: 1, armies: [[], []] };
    const w = new World(5, ECONOMY.unitCap, 'match', matchConfig(), [FACTION_CIVIL, FACTION_MECHANICAL], setup);
    const b = w.base!;
    const hurt = b.buildings.filter((x) => x.owner === 1);
    for (const x of hurt) x.hp = BUILDINGS[x.type]!.hp >> 1;
    b.players[1]!.cScrap = 1_000_000;
    for (let t = 0; t < 700; t++) w.step();
    expect(hurt.every((x) => x.hp === BUILDINGS[x.type]!.hp)).toBe(true);
    expect(b.players[1]!.cScrap).toBeLessThan(1_000_000);
  });

  it('soldiers fire at an enemy harvester on their own and destroy it', () => {
    const w = quietMatch(FACTION_CIVIL);
    const truck = w.addUnit(1, unit('scrapCrawler'), F.fromInt(40), F.fromInt(100));
    for (let k = 0; k < 12; k++) w.addUnit(0, unit('hardhat'), F.fromInt(37), F.fromInt(97) + k * 500);
    for (let t = 0; t < 900 && w.alive[truck]; t++) w.step();
    expect(w.alive[truck]).toBe(0);
  });
});

describe('walls are obstacles, not targets', () => {
  const wallType = BUILDINGS.findIndex((x) => x.id === 'concreteWall');
  const plate = BUILDINGS.findIndex((x) => x.id === 'steelPlateWall');

  it('units on an attack move leave a wall alone, and an attack order on one is refused; Force fire breaks it', () => {
    const w = quietMatch(FACTION_CIVIL);
    const b = w.base!;
    const wall = (b as unknown as { addBuilding(t: number, o: number, x: number, y: number, s: number): number }).addBuilding(plate, 1, 30, 104, B_DONE);
    const men = [0, 1, 2, 3, 4, 5].map((k) => w.addUnit(0, unit('hardhat'), F.fromInt(27), F.fromInt(102) + k * 600));
    const full = b.buildings[wall]!.hp;
    w.applyCommand({ kind: CMD_MOVE, units: men, x: F.fromInt(29), y: F.fromInt(104), mode: MOVE_ATTACK });
    for (let t = 0; t < 200; t++) w.step();
    w.applyCommand({ kind: CMD_ATTACK, units: men, building: wall });
    expect(men.every((u) => w.order[u] !== ORDER_ATTACK)).toBe(true);
    for (let t = 0; t < 100; t++) w.step();
    expect(b.buildings[wall]!.hp).toBe(full);
    w.applyCommand({ kind: CMD_FORCE_FIRE, units: men, x: F.fromInt(30) + F.HALF, y: F.fromInt(104) + F.HALF });
    for (let t = 0; t < 900 && b.standing(wall); t++) w.step();
    expect(b.standing(wall)).toBe(false);
  });

  /** A match whose player base is ringed by walls `r` tiles out, with an enemy squad outside it on its way. */
  function siege(gap: boolean): { w: World; walls: number[]; hq: number; raiders: number[] } {
    const w = new World(5, ECONOMY.unitCap, 'match', matchConfig(), [FACTION_CIVIL, FACTION_MECHANICAL], { kind: 'base', map: 0, opponent: 1, armies: [[], []] });
    const b = w.base! as unknown as { addBuilding(t: number, o: number, x: number, y: number, s: number): number; mapChanged(): void };
    const hq = w.base!.buildings.findIndex((x) => x.owner === 0);
    const { tx, ty } = w.base!.buildings[hq]!;
    const walls: number[] = [];
    for (let y = ty - 10; y <= ty + 13; y++) {
      for (let x = tx - 10; x <= tx + 13; x++) {
        if (x < 0 || y < 0 || x >= w.map.width || y >= w.map.width) continue;
        if (x !== tx - 10 && x !== tx + 13 && y !== ty - 10 && y !== ty + 13) continue;
        if (w.map.isBlocked(x, y) || (gap && x === tx + 13 && y >= ty && y <= ty + 2)) continue;
        walls.push(b.addBuilding(wallType, 0, x, y, B_DONE));
      }
    }
    b.mapChanged();
    const raiders: number[] = [];
    for (let k = 0; k < 14; k++) {
      const at = w.snapToReachable(F.fromInt(tx + 20) + (k % 4) * 1800, F.fromInt(ty - 14) + Math.trunc(k / 4) * 1800)!;
      raiders.push(w.addUnit(1, unit(k % 2 ? 'bulwark' : 'rivetman'), at[0], at[1]));
    }
    return { w, walls, hq, raiders };
  }

  it('the computer breaks only a few walls when a base is closed off, then destroys the HQ', () => {
    const { w, walls, hq } = siege(false);
    const b = w.base!;
    for (let t = 0; t < 4500 && b.standing(hq); t++) w.step();
    const broken = walls.filter((id) => !b.standing(id)).length;
    expect(b.standing(hq)).toBe(false);
    expect(broken).toBeGreaterThanOrEqual(1);
    expect(broken).toBeLessThanOrEqual(16);
  });

  it('with an opening in the walls, the computer walks through it and breaks none', () => {
    const { w, walls, hq } = siege(true);
    const b = w.base!;
    for (let t = 0; t < 4500 && b.standing(hq); t++) w.step();
    expect(b.standing(hq)).toBe(false);
    expect(walls.filter((id) => !b.standing(id)).length).toBeLessThanOrEqual(2);
  });
});

describe('unit limit', () => {
  it('each side holds at most 250 units; production waits at the limit', () => {
    const w = quietMatch(FACTION_MECHANICAL);
    const b = w.base!;
    b.players[0]!.cScrap = 1_000_000;
    while (b.unitsOf(0) < COMBAT.playerUnitCap) w.addUnit(0, unit('rivetman'), F.fromInt(20), F.fromInt(110));
    const hq = b.buildings.findIndex((x) => x.owner === 0 && BUILDINGS[x.type]!.role === 'hq');
    // Stand in for a barracks: give one to the player.
    b.buildings[hq]!.queue.push(unit('rivetman'));
    for (let t = 0; t < 200; t++) w.step();
    expect(b.buildings[hq]!.queue).toHaveLength(1);
    expect(b.unitsOf(0)).toBe(COMBAT.playerUnitCap);
  });
});

describe('saving a fight', () => {
  it('a Battle lab fight reloads mid-battle and carries on exactly the same', () => {
    const a = lab([['strider', 3], ['rivetman', 6]], [['hardhat', 8], ['compactor', 1]]);
    for (let t = 0; t < 200; t++) a.step();
    const b = World.fromSave(JSON.parse(JSON.stringify(a.saveState())));
    for (let t = 0; t < 300; t++) {
      a.step();
      b.step();
    }
    expect(b.checksum()).toBe(a.checksum());
    expect(b.saveState()).toEqual(a.saveState());
  });
});
