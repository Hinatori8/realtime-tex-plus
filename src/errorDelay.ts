// Holds back what LaTeX says against a text that is still being written. Pure module.
//
// A formula is wrong until its last bracket: `\frac{` is an error on every key, in live compiles
// and in full ones. So new errors wait while the user is at the place of the last edit, until
// the cursor leaves it or typing pauses for `delayMs`. Errors that are gone disappear at once,
// and those above the edited part are shown at once: what is half typed below cannot cause them.

export interface Item {
  severity: string;
  message: string;
  file?: string | null;
  line?: number | null;
}

/** What found the errors: a compile of the edited part, or of the whole document. */
export type Found = 'live' | 'background';

/** After the cursor has left, the results of the last keys still come in. */
const SETTLE_MS = 500;

export class ErrorHold<T extends Item> {
  private latest = new Map<Found, { items: T[]; at: number }>();
  private shown = new Map<Found, T[]>();
  private failure: (() => void) | undefined;
  private lastEdit: number | undefined;
  private gone = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly on: {
      show(found: Found, items: T[]): void;
      /** The number of errors held back, or whether there are any, may have changed. */
      changed(): void;
      delayMs(): number;
      /** A full compile is under way, so what the last one said may be out of date. */
      busy(): boolean;
      /** Whether the error is above the part being edited. */
      above(item: T): boolean;
    },
  ) {}

  /** Errors found but not shown. */
  get count(): number {
    let n = 0;
    for (const [found, { items }] of this.latest) n += Math.max(0, errors(items).length - errors(this.shown.get(found) ?? []).length);
    return n;
  }

  get holding(): boolean {
    return this.count > 0 || this.failure !== undefined;
  }

  /** Whether the newest full compile found errors, shown or not. */
  get full(): boolean {
    return errors(this.latest.get('background')?.items ?? []).length > 0;
  }

  /** The text changed. */
  edited(): void {
    this.lastEdit = Date.now();
    this.gone = false;
    this.arm();
  }

  /** The cursor left the part that was edited. */
  left(): void {
    if (this.lastEdit === undefined || this.gone) return;
    this.gone = true;
    this.flush();
  }

  /** The newest result; it replaces the one before, shown or not. */
  update(found: Found, items: T[]): void {
    this.latest.set(found, { items, at: Date.now() });
    this.flush(found);
  }

  /** The full compile ended without pages. `tell` is called when it is time to say so. */
  failed(tell: () => void): void {
    this.failure = tell;
    this.flush();
  }

  /** The full compile made pages, so an earlier failure is no news. */
  passed(): void {
    this.failure = undefined;
    this.flush();
  }

  clear(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.latest.clear();
    this.shown.clear();
    this.failure = undefined;
    this.lastEdit = undefined;
  }

  /** Look again: time has passed, or the full compile has ended. `fresh`: show it in any case. */
  flush(fresh?: Found): void {
    for (const [found, { items, at }] of this.latest) {
      const before = this.shown.get(found) ?? [];
      const now = this.visible(found, items, at, before);
      if (found !== fresh && now.length === before.length && now.every((d, i) => d === before[i])) continue;
      this.shown.set(found, now);
      this.on.show(found, now);
    }
    if (this.failure && this.quiet) {
      const tell = this.failure;
      this.failure = undefined;
      tell();
    }
    this.arm();
    this.on.changed();
  }

  private visible(found: Found, items: T[], at: number, before: readonly T[]): T[] {
    if (!errors(items).length) return items;
    const current = found === 'live' || this.lastEdit === undefined || !this.on.busy() || Date.now() >= this.overdue(at);
    if (this.quiet && current) return items;
    // those on screen stay as long as they are found
    const known = before.filter((d) => d.severity === 'error').map(name);
    return items.filter((d) => {
      if (d.severity !== 'error') return true;
      const i = known.indexOf(name(d));
      if (i >= 0) known.splice(i, 1);
      return i >= 0 || (current && this.on.above(d));
    });
  }

  /** Nobody is writing where the errors may come from. */
  private get quiet(): boolean {
    return Date.now() >= this.until;
  }

  private get until(): number {
    if (this.lastEdit === undefined) return 0;
    const delay = this.on.delayMs();
    return this.lastEdit + (this.gone ? Math.min(SETTLE_MS, delay) : delay);
  }

  /** From here on, errors are shown even if the full compile has not ended. */
  private overdue(at: number): number {
    return Math.max(at, this.lastEdit ?? 0) + this.on.delayMs();
  }

  private arm(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.holding) return;
    const now = Date.now();
    const at = now < this.until ? this.until : Math.min(...[...this.latest.values()].map((l) => this.overdue(l.at)));
    this.timer = setTimeout(() => this.flush(), Math.max(20, at - now));
  }
}

const errors = <T extends Item>(items: readonly T[]): T[] => items.filter((d) => d.severity === 'error');
const name = (d: Item): string => `${d.file ?? ''}\n${d.message}`;

/** The first and last line (0-based) of the paragraph around `line`: up to the empty lines. */
export function paragraphAt(text: (line: number) => string, count: number, line: number): [number, number] {
  const empty = (i: number) => !text(i).trim();
  let from = Math.min(line, count - 1);
  let to = from;
  if (from < 0 || empty(from)) return [from, to];
  while (from > 0 && !empty(from - 1)) from--;
  while (to < count - 1 && !empty(to + 1)) to++;
  return [from, to];
}
