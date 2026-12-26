import { FACTIONS, UNITS } from '../sim/catalog';
import { shortName } from './players';

/** How long a loading screen shows at least, from when its picture is there (milliseconds). */
const LEAST_MS = 3000;
/** Without a picture for this long, the time counts all the same. */
const PICTURE_MS = 2000;
/** The vehicles of `public/loading/1.webp` and on: two for each faction, in the order of the factions. */
const VEHICLES = ['compactor', 'tunnelBoringMachine', 'bulwark', 'colossusWalker', 'stormcoilTank', 'railgunCarriage', 'corroder', 'cropDuster'];

/**
 * The drawing of a vehicle that covers the screen while the app or a match gets ready. The one for the
 * start of the app is picked in index.html, so that it shows before the game's code is read.
 */
export class LoadingScreen {
  private readonly el = document.querySelector<HTMLElement>('#loading')!;
  private readonly picture = this.el.querySelector('img')!;
  private readonly name = this.el.querySelector('p')!;
  private readonly waiting: (() => void)[] = [];
  /** Counts the screens shown, so that a late timer of an earlier one does nothing. */
  private round = 0;
  private longEnough = false;
  private isReady = false;
  /** Which of its two vehicles each faction shows next. */
  private readonly turn = FACTIONS.map(() => 0);

  /** `off`: never shows, for browser tests and the tank tests. */
  constructor(private readonly off: boolean) {
    if (off) this.el.hidden = true;
    else this.begin(Number(this.el.dataset.picture));
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  /** Covers the screen with one of a faction's vehicles until `ready` is called, and for three seconds at least. */
  show(faction: number): void {
    if (this.off) return;
    const second = this.turn[faction]!;
    this.turn[faction] = 1 - second;
    const n = faction * 2 + second + 1;
    this.el.dataset.picture = String(n);
    this.picture.src = `./loading/${n}.webp`;
    this.el.hidden = false;
    this.begin(n);
  }

  /** What is behind the screen can be seen now. */
  ready(): void {
    this.isReady = true;
    this.close();
  }

  /** Runs `fn` when the screen is gone, or at once if there is none. */
  then(fn: () => void): void {
    if (this.open) this.waiting.push(fn);
    else fn();
  }

  private begin(n: number): void {
    const round = ++this.round;
    this.longEnough = this.isReady = false;
    this.el.classList.remove('runs');
    const unit = UNITS.find((u) => u.id === VEHICLES[n - 1]);
    if (unit) {
      const side = document.createElement('span');
      side.textContent = shortName(unit.faction);
      this.name.replaceChildren(unit.name, side);
    }
    const shown = Promise.race([this.picture.decode().catch(() => {}), new Promise((done) => setTimeout(done, PICTURE_MS))]);
    void shown.then(() => {
      if (round !== this.round) return;
      this.el.classList.add('runs');
      setTimeout(() => {
        if (round !== this.round) return;
        this.longEnough = true;
        this.close();
      }, LEAST_MS);
    });
  }

  private close(): void {
    if (!this.open || !this.longEnough || !this.isReady) return;
    this.el.hidden = true;
    for (const fn of this.waiting.splice(0)) fn();
  }
}
