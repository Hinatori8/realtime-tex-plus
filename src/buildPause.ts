// Turns another extension's auto build off while the live preview runs, and puts the user's
// setting back afterwards. No vscode imports: the settings and the memory are passed in.
//
// The setting is changed where it is defined, so a project's settings file is only touched when
// the project itself sets the value. What was there is remembered before the change: if the
// window closes before it is put back, the next start does it (`recover`).

export type Where = 'user' | 'project';

export interface Setting {
  /** The value written at `where`; undefined when there is none. */
  get(where: Where): string | undefined;
  /** undefined removes the value. */
  set(where: Where, value: string | undefined): Promise<void>;
}

export interface Memory {
  get(where: Where): { value: string | null } | undefined;
  set(where: Where, saved: { value: string | null } | undefined): Promise<void>;
}

export const OFF = 'never';
const PLACES: readonly Where[] = ['user', 'project'];

export class BuildPause {
  private live = false;
  private readonly paused = new Set<Where>();
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly setting: Setting,
    private readonly memory: Memory,
    private readonly log: (message: string) => void,
  ) {}

  /** Put back what an earlier window left changed. */
  recover(): Promise<void> {
    return this.run(async () => {
      for (const where of PLACES) await this.putBack(where);
    });
  }

  /** `live`: whether a preview runs and the user wants the auto build off meanwhile. */
  update(live: boolean): Promise<void> {
    this.live = live;
    return this.run(() => this.apply());
  }

  /** The setting changed (another window may have put it back while this one is live). */
  recheck(): Promise<void> {
    return this.run(() => this.apply());
  }

  private async apply(): Promise<void> {
    if (!this.live) {
      for (const where of this.paused) await this.putBack(where);
      this.paused.clear();
      return;
    }
    const where: Where = this.setting.get('project') !== undefined ? 'project' : 'user';
    const now = this.setting.get(where);
    if (now === OFF) return; // off already: by the user, by another window or by us
    await this.memory.set(where, { value: now ?? null });
    await this.setting.set(where, OFF);
    this.paused.add(where);
    this.log('[build] LaTeX Workshop auto build is off while the live preview runs');
  }

  private async putBack(where: Where): Promise<void> {
    const saved = this.memory.get(where);
    if (!saved) return;
    // a value the user chose in the meantime stays
    if (this.setting.get(where) === OFF) {
      await this.setting.set(where, saved.value ?? undefined);
      this.log('[build] LaTeX Workshop auto build setting is back as it was');
    }
    await this.memory.set(where, undefined);
  }

  /** One change at a time, in order. */
  private run(step: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(step).catch((e) => this.log(`[build] could not change the LaTeX Workshop setting: ${String(e)}`));
    return this.queue;
  }
}
