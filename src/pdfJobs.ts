// When the PDF file of a previewed document is built: every few minutes while it is edited, and
// always when its preview ends. No vscode imports; pdfJob.ts does the building.
import { type ChildProcess, spawn } from 'child_process';
import { nonAscii } from './biber';

export const EXIT = { ok: 0, failed: 1, problems: 2, bibliography: 3 } as const;
export type Result = keyof typeof EXIT;

/** Reason of a failure: another program has the PDF open and does not let it be replaced. */
export const LOCKED = 'locked';

export interface Job {
  /** Path of dist/pdf-job.js. */
  script: string;
  server: string;
  projectRoot: string;
  mainRel: string;
  buildDir: string;
  out: string;
  /** Other folders with build output, which are no part of the document. */
  ignore: string[];
  env: NodeJS.ProcessEnv;
}

/** Start the process of `job`. It is not tied to this one, so closing the window lets it finish. */
export function spawnJob(job: Job): ChildProcess {
  const child = spawn(process.execPath, [job.script, job.server, job.projectRoot, job.mainRel, job.buildDir, job.out, ...job.ignore], {
    cwd: job.projectRoot,
    env: { ...job.env, ELECTRON_RUN_AS_NODE: '1' },
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
  return child;
}

/** End a job and the engine and TeX it started. */
function kill(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else process.kill(-child.pid, 'SIGKILL');
  } catch {
    /* gone already */
  }
}

/** The builds of one document: at most one runs, and the newest request wins. */
export class PdfJobs {
  private running: { child: ChildProcess; done: Promise<Result | undefined> } | undefined;

  constructor(private readonly start: (job: Job) => ChildProcess = spawnJob) {}

  get busy(): boolean {
    return this.running !== undefined;
  }

  /** Resolves to undefined when a newer request replaced this one. */
  run(job: Job): Promise<Result | undefined> {
    if (this.running) kill(this.running.child);
    const child = this.start(job);
    const done = new Promise<Result | undefined>((resolve) => {
      const end = (r: Result) => {
        if (this.running?.child !== child) return resolve(undefined);
        this.running = undefined;
        resolve(r);
      };
      child.once('error', () => end('failed'));
      child.once('exit', (code) => end((Object.keys(EXIT) as Result[]).find((r) => EXIT[r] === code) ?? 'failed'));
    });
    this.running = { child, done };
    return done;
  }
}

/** Whether the PDF was made without an up-to-date bibliography. rtex reports such an export as
 * converged when Biber or BibTeX ran and failed (a missing .bib file, a syntax error in it), so
 * look at what they and biblatex wrote. */
export function bibliographyFailed(texLog: string, blg: string): boolean {
  return /Please \(re\)run (?:Biber|BibTeX) on the file/.test(texLog) || /^\[\d+\] \S+ ERROR - /m.test(blg) || /^I couldn't open database file/m.test(blg);
}

/** Reason of a failure: LaTeX reported errors here, and a PDF of the same text by another tool
 * exists. A document this engine cannot typeset (upLaTeX) keeps its good PDF. */
export const KEPT = 'kept';

/** Reason of a failed bibliography: Biber could not open a file because of its name. */
export const NAMES = 'names';

/** Biber on Windows opens only names made of the characters of the system's code page: Japanese
 * ones with Japanese as the system language, not with English. It then ends before its log.
 * Some versions do not find their control file under such a name on any system (biber.ts). */
export function namesFail(platform: string, paths: readonly string[], blg: string): boolean {
  return paths.some(nonAscii) && ((platform === 'win32' && !blg) || /ERROR - Cannot find '[^\n]*\.bcf'/.test(blg));
}

/** With errors in the text, wait longer: it is probably half typed. Errors that stay do not keep
 * the PDF old for ever. */
const ERRORS_IDLE_MS = 60_000;

/** Whether a document is due for a build: once typing has paused for `delayMs`, and at the
 * latest `intervalMs` after the last build. Times in ms; 0 turns either rule off. */
export function due(s: { now: number; delayMs: number; intervalMs: number; lastBuild: number; lastEdit: number; errors: number; unsaved: boolean; busy: boolean }): boolean {
  if (s.busy || s.unsaved) return false; // at the next look
  if (s.lastEdit <= s.lastBuild) return false; // nothing new
  const idle = s.now - s.lastEdit;
  if (s.delayMs > 0 && idle >= (s.errors > 0 ? Math.max(s.delayMs, ERRORS_IDLE_MS) : s.delayMs)) return true;
  return s.intervalMs > 0 && s.errors === 0 && idle >= 3000 && s.now - s.lastBuild >= s.intervalMs;
}
