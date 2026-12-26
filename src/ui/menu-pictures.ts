import { FACTIONS } from '../sim/catalog';
import chemicalFilm from './pictures/chemical.mp4';
import chemical from './pictures/chemical.webp';
import civilFilm from './pictures/civil.mp4';
import civil from './pictures/civil.webp';
import allFour from './pictures/default.webp';
import electricalFilm from './pictures/electrical.mp4';
import electrical from './pictures/electrical.webp';
import mechanicalFilm from './pictures/mechanical.mp4';
import mechanical from './pictures/mechanical.webp';

/** For each faction a still picture and the same picture moving. */
const PICTURES: Record<string, { still: string; film: string }> = {
  civil: { still: civil, film: civilFilm },
  mechanical: { still: mechanical, film: mechanicalFilm },
  electrical: { still: electrical, film: electricalFilm },
  chemical: { still: chemical, film: chemicalFilm },
};

/**
 * The picture behind the main menu: of one faction, which moves, or of all four, which stands still.
 * The still one shows until the moving one plays, and stays where it can't: with Reduce Motion on, or
 * when the iPad saves battery.
 */
export class MenuPicture {
  private readonly film = document.createElement('video');
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** The moving picture wanted now. */
  private wanted = '';
  /** Films read so far, as addresses in memory. */
  private readonly read = new Map<string, Promise<string>>();

  constructor(private readonly menu: HTMLElement) {
    const { film } = this;
    film.id = 'mm-film';
    film.muted = film.loop = film.playsInline = true;
    film.disablePictureInPicture = true;
    film.setAttribute('aria-hidden', 'true');
    film.addEventListener('playing', () => film.classList.add('on'));
    menu.prepend(film);
    // Plays only while the menu shows.
    new MutationObserver(() => this.play()).observe(menu, { attributeFilter: ['hidden'] });
    document.addEventListener('visibilitychange', () => this.play());
    this.calm.addEventListener('change', () => this.play());
    // A battery saver lets it start only after a touch.
    menu.addEventListener('pointerup', () => this.play());
  }

  /** Shows a faction's picture, or with null the one of all four. */
  show(faction: number | null): void {
    const p = faction === null ? undefined : PICTURES[FACTIONS[faction]!.id];
    this.menu.dataset.picture = p ? FACTIONS[faction!]!.id : 'default';
    this.menu.style.setProperty('--art', `url("${p?.still ?? allFour}")`);
    const film = p?.film ?? '';
    if (film === this.wanted) return;
    this.wanted = film;
    this.film.classList.remove('on');
    this.film.removeAttribute('src');
    this.film.load();
    this.play();
  }

  private play(): void {
    const { film, wanted } = this;
    if (!wanted || this.menu.hidden || document.hidden || this.calm.matches) {
      film.pause();
      if (this.calm.matches) film.classList.remove('on');
      return;
    }
    if (film.src) {
      if (film.paused) film.play().catch(() => {}); // The still picture stays.
      return;
    }
    // Safari asks for a film in parts, which the offline store can't answer: read it whole.
    let url = this.read.get(wanted);
    if (!url) {
      url = fetch(wanted).then(async (r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'video/mp4' }));
      });
      this.read.set(wanted, url);
    }
    url.then(
      (src) => {
        if (this.wanted !== wanted || film.src) return;
        film.src = src;
        this.play();
      },
      () => this.read.delete(wanted),
    );
  }
}
