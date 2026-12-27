// Its own process (dist/pdf-job.js): builds the PDF of the files on disk with a second rtex and
// ends. The live engine keeps all its time for the preview, and the build finishes even when
// the VS Code window that started it is closed.
//
// argv: server, projectRoot, mainRel, buildDir, out, other folders with build output. Exit code: see EXIT.
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'fs';
import * as path from 'path';
import type { PdfExportedEvent, RtexEvent } from './protocol';
import { inputsOf, type Snapshot } from './inputFiles';
import { bibliographyFailed, EXIT, KEPT, LOCKED, NAMES, namesFail, type Result } from './pdfJobs';
import { type LastBuild, near } from './pdfState';
import { flaws, parseLog } from './texLog';
import { RtexProcess } from './rtexProcess';

const TIMEOUT_MS = 15 * 60_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function read(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Two jobs of one document share a build directory: wait for one another window started. */
async function lock(file: string): Promise<void> {
  const until = Date.now() + TIMEOUT_MS;
  for (;;) {
    try {
      writeFileSync(file, String(process.pid), { flag: 'wx' });
      return;
    } catch {
      let pid = 0;
      try {
        pid = Number(readFileSync(file, 'utf8'));
      } catch {
        /* just removed */
      }
      if (!pid || !alive(pid) || Date.now() > until) rmSync(file, { force: true });
      else await sleep(500);
    }
  }
}

/** Put the finished PDF where it belongs. Windows refuses while a viewer such as Acrobat has the
 * old one open; a virus scanner lets go after a moment. */
async function place(from: string, to: string): Promise<boolean> {
  for (let i = 0; i < 8; i++) {
    try {
      copyFileSync(from, to);
      return true;
    } catch (e) {
      if (!['EBUSY', 'EPERM', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
      await sleep(500);
    }
  }
  return false;
}

/** Whether `out` is a PDF of the text as it is now that another tool made. */
function othersPdf(out: string, lastFile: string, files: Snapshot): boolean {
  let time: number;
  try {
    time = statSync(out).mtimeMs;
  } catch {
    return false;
  }
  try {
    const last = JSON.parse(readFileSync(lastFile, 'utf8')) as LastBuild;
    if (last.result !== 'failed' && near(last.pdf ?? last.source, time)) return false;
  } catch {
    /* none of ours yet */
  }
  return Object.values(files).every(([t]) => t <= time);
}

async function main(): Promise<number> {
  const [server, projectRoot, mainFile, buildDir, out, ...ignore] = process.argv.slice(2);
  mkdirSync(buildDir, { recursive: true });
  mkdirSync(path.dirname(out), { recursive: true });
  const lockFile = path.join(buildDir, 'job.pid');
  await lock(lockFile);
  // rtex reads the text after this
  const source = Date.now();
  const { files } = await inputsOf(path.join(projectRoot, mainFile), out, [buildDir, ...ignore]);
  const name = path.join(buildDir, 'export', path.basename(mainFile, path.extname(mainFile)));
  const finish = (result: Result, reason?: string): number => {
    let pdf: number | undefined;
    if (result !== 'failed') {
      utimesSync(out, source / 1000, source / 1000);
      pdf = statSync(out).mtimeMs;
    }
    writeFileSync(path.join(buildDir, 'last.json'), JSON.stringify({ result, source, pdf, reason, flaws: flaws(parseLog(read(`${name}.log`))), files } satisfies LastBuild));
    return EXIT[result];
  };
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const proc = new RtexProcess({ serverPath: server, projectRoot, mainFile, buildDir, extraArgs: [], env });
  const said: string[] = [];
  proc.on('stderr', (line: string) => line.trim() && said.push(line.trim()));
  let ended = false;
  try {
    const done = new Promise<PdfExportedEvent | undefined>((resolve) => {
      proc.on('event', (ev: RtexEvent) => ev.event === 'PdfExported' && resolve(ev));
      proc.on('exit', () => {
        ended = true;
        setTimeout(() => resolve(undefined), 100); // its last words
      });
      setTimeout(() => resolve(undefined), TIMEOUT_MS).unref();
    });
    proc.start();
    const made = path.join(buildDir, 'made.pdf');
    void proc.request({ cmd: 'export_pdf', out: made }).catch(() => undefined);
    const ev = await done;
    // an engine that ends by itself says why; else the log of LaTeX does
    if (!ev?.path) return finish('failed', ended ? said.slice(0, 5).join('\n') || 'The engine ended without a message.' : undefined);
    if (ev.status.state !== 'Ok' && othersPdf(out, path.join(buildDir, 'last.json'), files)) return finish('failed', KEPT);
    if (!(await place(made, out))) return finish('failed', LOCKED);
    if (bibliographyFailed(read(`${name}.log`), read(`${name}.blg`))) return finish('bibliography', namesFail(process.platform, [projectRoot, name, buildDir], read(`${name}.blg`)) ? NAMES : undefined);
    return finish(ev.converged ? 'ok' : 'problems');
  } finally {
    await proc.stop(1000);
    rmSync(lockFile, { force: true });
  }
}

main().then(
  (code) => process.exit(code),
  () => process.exit(EXIT.failed),
);
