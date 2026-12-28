// When to look for a new version, and when to say so: for this extension (selfUpdate.ts) and for
// the engine (setup.ts). No vscode in here, so that the tests can run it.
import { lookDue, tellDue, type Told } from './release';

/** How often to see whether a look is due; also how soon to try again after being offline. */
const LOOK_MS = 30 * 60_000;

/** The part of vscode.Memento used here. */
export interface Store {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Thenable<void>;
}

export interface Newer {
  /** What tells one version from another: a tag or a commit. */
  id: string;
  text: string;
}

export interface Look {
  store: Store;
  /** Where the time of the last answer is kept. */
  key: string;
  enabled(): boolean;
  /** The version to offer, or undefined when up to date. Throws when there is no answer (offline). */
  newest(): Promise<Newer | undefined>;
  /** Not waited for: a notification can stay open for hours. */
  offer(newer: Newer): void;
}

/** Remember that GitHub answered at `now`. */
export const answered = (store: Store, key: string, now: number): Thenable<void> => store.update(key, now);

/** Whether `id` may be offered at `now`; if so, remembers that it was. */
export async function mayTell(store: Store, key: string, id: string, now: number): Promise<boolean> {
  if (!tellDue(now, store.get<Told>(`${key}.told`), id)) return false;
  await store.update(`${key}.told`, { id, at: now } satisfies Told);
  return true;
}

/** Looks once after every start, as soon as there is an answer, then once a day while the window
 * stays open. The same version is offered at most once a day, however often VS Code starts. */
export function looker(o: Look): (now?: () => number) => Promise<void> {
  let sinceStart = false;
  let busy = false;
  return async (now = Date.now) => {
    if (busy || !o.enabled() || (sinceStart && !lookDue(now(), o.store.get<number>(o.key)))) return;
    busy = true;
    try {
      const newer = await o.newest();
      sinceStart = true;
      const at = now();
      await answered(o.store, o.key, at);
      if (newer && (await mayTell(o.store, o.key, newer.id, at))) o.offer(newer);
    } catch {
      /* offline: the next look tries again */
    } finally {
      busy = false;
    }
  };
}

export function watch(o: Look, firstMs: number): { dispose(): void } {
  const look = looker(o);
  const first = setTimeout(() => void look(), firstMs);
  const timer = setInterval(() => void look(), LOOK_MS);
  return { dispose: () => (clearTimeout(first), clearInterval(timer)) };
}
