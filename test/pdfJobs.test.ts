import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import { test } from 'node:test';
import { bibliographyFailed, due, namesFail, type Job, PdfJobs } from '../src/pdfJobs';

const node = (code: string) => (): ChildProcess => spawn(process.execPath, ['-e', code], { stdio: 'ignore', detached: true });
const job = {} as Job;

test('names Biber cannot open', () => {
  assert.equal(namesFail('win32', ['C:\\Users\\a\\課題', 'main'], ''), true);
  assert.equal(namesFail('win32', ['C:\\Users\\a\\課題', 'main'], '[0] Config.pm:1> INFO - This is Biber'), false, 'it ran');
  assert.equal(namesFail('win32', ['C:\\Users\\a b', 'main'], ''), false);
  assert.equal(namesFail('darwin', ['/課題', 'main'], ''), false);
  const lost = "[59] Utils.pm:399> ERROR - Cannot find 'è.bcf'!";
  assert.equal(namesFail('win32', ['C:\\a', '課題'], lost), true);
  assert.equal(namesFail('linux', ['/a', 'main'], lost), false);
});

test('exit codes become results', async () => {
  assert.equal(await new PdfJobs(node('process.exit(0)')).run(job), 'ok');
  assert.equal(await new PdfJobs(node('process.exit(2)')).run(job), 'problems');
  assert.equal(await new PdfJobs(node('process.exit(1)')).run(job), 'failed');
});

test('a failed bibliography run is noticed', () => {
  assert.equal(bibliographyFailed('', "[129] Utils.pm:399> ERROR - Cannot find 'ref.bib'!\n"), true);
  assert.equal(bibliographyFailed('Package biblatex Warning: Please (re)run Biber on the file:\n', ''), true);
  assert.equal(bibliographyFailed("LaTeX Warning: Reference `sec:x' undefined", '[1] Biber.pm:1> INFO - Output to main.bbl\n[2] Biber.pm:113> WARN - x\n'), false);
});

test('a newer build replaces the running one', async () => {
  const children: ChildProcess[] = [];
  const codes = ['setTimeout(() => {}, 60000)', 'process.exit(0)'];
  const jobs = new PdfJobs(() => {
    const c = node(codes[children.length])();
    children.push(c);
    return c;
  });
  const first = jobs.run(job);
  assert.equal(jobs.busy, true);
  assert.equal(await jobs.run(job), 'ok');
  assert.equal(await first, undefined);
  assert.equal(jobs.busy, false);
});

test('when a build is due', () => {
  const s = { now: 1_000_000, delayMs: 20_000, intervalMs: 300_000, lastBuild: 900_000, lastEdit: 975_000, errors: 0, unsaved: false, busy: false };
  assert.equal(due(s), true, 'typing paused');
  assert.equal(due({ ...s, lastEdit: 985_000 }), false, 'pause too short');
  assert.equal(due({ ...s, lastEdit: 996_000, lastBuild: 600_000 }), true, 'long since the last build');
  assert.equal(due({ ...s, lastEdit: 999_000, lastBuild: 600_000 }), false, 'in the middle of a word');
  assert.equal(due({ ...s, lastEdit: 890_000 }), false, 'not edited since');
  assert.equal(due({ ...s, errors: 1 }), false, 'half typed');
  assert.equal(due({ ...s, errors: 1, lastEdit: 930_000 }), true, 'an error that stays');
  assert.equal(due({ ...s, unsaved: true }), false);
  assert.equal(due({ ...s, busy: true }), false);
  assert.equal(due({ ...s, delayMs: 0, intervalMs: 0 }), false, 'turned off');
});
