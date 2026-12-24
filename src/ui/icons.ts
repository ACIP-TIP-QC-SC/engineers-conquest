/** Line pictures for the buttons, drawn for this game on a grid of 24 by 24. The button's text stays as it is: the picture sits before it. */

const LINES: Record<string, string> = {
  // Commands
  ability: 'M13 3 5 14h6l-1 7 8-11h-6z',
  guard: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z',
  stop: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM9 9h6v6H9z',
  scatter: 'M10 10 4 4M4 8V4h4M14 10l6-6M16 4h4v4M10 14l-6 6M4 16v4h4M14 14l6 6M20 16v4h-4',
  forceFire: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14M12 2v6M12 16v6M2 12h6M16 12h6',
  forceMove: 'M3 7l6 5-6 5M10 7l6 5-6 5M20 5v14',
  attackMove: 'M3 12h8M8 8l4 4-4 4M17 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M17 5v3M17 16v3M20 12h3',
  moveGuard: 'M2 12h7M6 8l4 4-4 4M17 5l5 2v4c0 3-2 6-5 7-3-1-5-4-5-7V7z',
  queue: 'M4 18a2 2 0 1 0 0 .1M12 9a2 2 0 1 0 0 .1M19 18a2 2 0 1 0 0 .1M5.500 16l4.500-5M14 10.500l4 5.500',
  sameType: 'M3 9h7v7H3zM14 9h7v7h-7zM5 20h14M6 5h12',
  allOnScreen: 'M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4M8 9h3v3H8zM13 9h3v3h-3zM8 14h3v2H8zM13 14h3v2h-3z',
  nextUnit: 'M4 6l8 6-8 6zM15 6l5 6-5 6',
  home: 'M3 11l9-7 9 7M6 9.500V20h12V9.500M10 20v-6h4v6',
  lastAlert: 'M12 3l10 18H2zM12 9v6M12 17.500v1',
  // The left side
  main: 'M4 20V9l5 3V9l5 3V5h6v15zM8 16h2M13 16h2',
  menu: 'M4 6h16M4 12h16M4 18h16M9 4v4M15 10v4M7 16v4',
  view: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12M14.500 14.500 21 21M7.500 10h5M10 7.500v5',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.4-1 .9-1 1.700M12 16.500v.6',
  groups: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M16 7a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5M2.500 19c0-4 2.500-5.500 5.500-5.500s5.500 1.500 5.500 5.500M15.500 14.500c3.500 0 5.500 1.500 5.500 4.500',
  build: 'M5 21V4h13M5 8l4-4M15 4v6M12.500 10h5v4h-5zM2.500 21h7M13 21h8',
  // The four factions
  civil: 'M3 17h18M5 17v-2a7 7 0 0 1 14 0v2M10 8.500V5h4v3.500M10 8.500V13M14 8.500V13M3 17v2h18v-2',
  mechanical: 'M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7M10.500 3h3l.5 2.700 1.900.8 2.200-1.600 2.100 2.100-1.600 2.200.8 1.900 2.600.4v3l-2.600.5-.8 1.900 1.600 2.200-2.100 2.100-2.200-1.600-1.900.8-.5 2.600h-3l-.5-2.600-1.900-.8-2.200 1.600-2.100-2.100 1.600-2.200-.8-1.900L3 13.500v-3l2.600-.4.8-1.900L4.800 6l2.100-2.100 2.200 1.600 1.900-.8z',
  electrical: 'M12 2.500a9.500 9.500 0 1 0 0 19 9.500 9.500 0 0 0 0-19M13 5.500 7.500 13H12l-1 5.500 5.500-7.500H12z',
  chemical: 'M9.500 3h5M10.500 3v6L5 18.500A1.700 1.700 0 0 0 6.500 21h11a1.700 1.700 0 0 0 1.500-2.500L13.500 9V3M7.500 15h9M10 18h.1M13.500 17.500h.1',
  commands: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
};

/** Puts picture `name` on a button. */
export function setIcon(b: HTMLElement, name: string): void {
  const d = LINES[name];
  if (!d) return;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='${d}'/></svg>`;
  b.style.setProperty('--icon', `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
  b.classList.add('icon');
}

export const ICONS: readonly string[] = Object.keys(LINES);
