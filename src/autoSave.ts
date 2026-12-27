// Saves a document once typing in it has paused. Pure module.

export class AutoSave<T> {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private readonly save: (doc: T) => void) {}

  /** `doc` was edited: save it after `delayMs` without another edit. 0 or less never saves. */
  edited(key: string, doc: T, delayMs: number): void {
    this.cancel(key);
    if (delayMs <= 0) return;
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        this.save(doc);
      }, delayMs),
    );
  }

  cancel(key: string): void {
    clearTimeout(this.timers.get(key));
    this.timers.delete(key);
  }

  dispose(): void {
    for (const key of [...this.timers.keys()]) this.cancel(key);
  }
}
