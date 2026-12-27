// Holds back errors from live compiles until typing pauses. Pure module.
//
// While a command is half typed (`\frac{`), every keystroke is a TeX error. Showing each one
// makes the Problems panel, the squiggles and the error count flicker. Errors therefore wait
// until no newer result has come for `delayMs`; a result without errors is shown at once.

export class ErrorDelay<T extends { severity: string }> {
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly show: (items: T[]) => void,
    private readonly delayMs: () => number,
  ) {}

  /** The diagnostics of the newest live compile. They replace any that are still waiting. */
  update(items: T[]): void {
    this.cancel();
    const delay = this.delayMs();
    if (delay <= 0 || !items.some((d) => d.severity === 'error')) {
      this.show(items);
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.show(items);
    }, delay);
  }

  /** Drop waiting errors: the text they are about was typeset again, or the session ended. */
  cancel(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}
