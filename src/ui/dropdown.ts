/** A button that opens a list to pick from, large enough for a finger. One is open at a time. */

export interface Choice<T> {
  value: T;
  label: string;
  /** A line under the label in the list. */
  note?: string;
  /** What stands before the label, in the list and on the button. */
  mark?: () => HTMLElement;
}

export interface Dropdown {
  readonly button: HTMLButtonElement;
  /** Shows what is chosen now. */
  refresh: () => void;
}

let shut: (() => void) | null = null;

export function closeDropdown(): void {
  shut?.();
}

/**
 * `name` says what is chosen, for screen readers and tests (data-pick). `face` makes what the
 * button shows out of the choice; left out, its mark and label.
 */
export function dropdown<T extends string | number>(name: string, choices: () => readonly Choice<T>[], chosen: () => T, choose: (v: T) => void, face?: (c: Choice<T>) => (Node | string)[]): Dropdown {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pick';
  button.dataset.pick = name;
  button.setAttribute('aria-haspopup', 'listbox');
  button.setAttribute('aria-expanded', 'false');
  const refresh = (): void => {
    const c = choices().find((o) => o.value === chosen());
    const shown = document.createElement('span');
    shown.className = 'shown';
    if (c) shown.append(...(face ? face(c) : [...(c.mark ? [c.mark()] : []), c.label]));
    button.replaceChildren(shown);
    button.dataset.value = String(chosen());
    button.setAttribute('aria-label', `${name}: ${c?.label ?? ''}`);
  };
  const open = (): void => {
    closeDropdown();
    const list = document.createElement('div');
    list.className = 'pick-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', name);
    for (const c of choices()) {
      const o = document.createElement('button');
      o.type = 'button';
      o.setAttribute('role', 'option');
      o.setAttribute('aria-selected', String(c.value === chosen()));
      o.dataset.value = String(c.value);
      const words = document.createElement('span');
      words.className = 'words';
      words.append(c.label);
      if (c.note) {
        const small = document.createElement('small');
        small.textContent = c.note;
        words.append(small);
      }
      o.append(...(c.mark ? [c.mark()] : []), words);
      o.addEventListener('click', () => {
        close();
        choose(c.value);
      });
      list.append(o);
    }
    const away = (e: Event): void => {
      if (!(e.target instanceof Node) || list.contains(e.target) || button.contains(e.target)) return;
      // The tap only closes the list: it doesn't press what is under it.
      e.preventDefault();
      e.stopPropagation();
      close();
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, true), 400);
    };
    const keys = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
      button.focus();
    };
    const close = (): void => {
      list.remove();
      button.setAttribute('aria-expanded', 'false');
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', keys, true);
      if (shut === close) shut = null;
    };
    shut = close;
    document.body.append(list);
    button.setAttribute('aria-expanded', 'true');
    // Under the button, or over it where there is more room.
    const at = button.getBoundingClientRect();
    list.style.minWidth = `${at.width}px`;
    const [w, h] = [list.offsetWidth, list.offsetHeight];
    const [above, below] = [at.top - 8, window.innerHeight - at.bottom - 8];
    const up = below < h && above > below;
    list.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - w - 8))}px`;
    list.style.maxHeight = `${up ? above : below}px`;
    if (up) list.style.bottom = `${window.innerHeight - at.top + 4}px`;
    else list.style.top = `${at.bottom + 4}px`;
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', keys, true);
  };
  button.addEventListener('click', () => (button.getAttribute('aria-expanded') === 'true' ? closeDropdown() : open()));
  refresh();
  return { button, refresh };
}

function swallow(e: Event): void {
  e.preventDefault();
  e.stopPropagation();
}

/** A slider with fixed stops: tap or drag anywhere on it. (Safari's own only moves by its knob.) */
export function stops(name: string, count: number, chosen: () => number, label: (k: number) => string, choose: (k: number) => void): { root: HTMLElement; refresh: () => void } {
  const root = document.createElement('div');
  root.className = 'stops';
  root.tabIndex = 0;
  root.dataset.pick = name;
  root.setAttribute('role', 'slider');
  root.setAttribute('aria-label', name);
  root.setAttribute('aria-valuemin', '0');
  root.setAttribute('aria-valuemax', String(count - 1));
  const track = document.createElement('i');
  const knob = document.createElement('b');
  root.append(track, knob);
  const refresh = (): void => {
    root.style.setProperty('--at', String(chosen() / (count - 1)));
    root.dataset.value = String(chosen());
    root.setAttribute('aria-valuenow', String(chosen()));
    root.setAttribute('aria-valuetext', label(chosen()));
  };
  root.style.setProperty('--gaps', String(count - 1));
  const set = (k: number): void => {
    const to = Math.max(0, Math.min(count - 1, k));
    if (to === chosen()) return;
    choose(to);
    refresh();
  };
  const at = (e: PointerEvent): void => {
    const r = track.getBoundingClientRect();
    set(Math.round(((e.clientX - r.left) / Math.max(1, r.width)) * (count - 1)));
  };
  let held = -1;
  root.addEventListener('pointerdown', (e) => {
    held = e.pointerId;
    try {
      root.setPointerCapture(e.pointerId);
    } catch {
      // Not a live pointer; taps still work.
    }
    at(e);
  });
  root.addEventListener('pointermove', (e) => {
    if (e.pointerId === held) at(e);
  });
  for (const type of ['pointerup', 'pointercancel'] as const) root.addEventListener(type, () => (held = -1));
  root.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (step) set(chosen() + step);
  });
  refresh();
  return { root, refresh };
}
