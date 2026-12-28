import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { biberDir } from '../src/biber';

test('only for a name that is not ASCII, and not on Windows', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'biber '));
  assert.equal(biberDir(dir, '/課題/main.tex'), undefined);
  assert.equal(biberDir(dir, 'C:\\a\\課題.tex', 'win32'), undefined);
  assert.deepEqual(readdirSync(dir), []);
});

test('Biber that loses its control file is run again under an ASCII name', { skip: process.platform === 'win32' }, () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'biber '));
  const [bin, out] = [path.join(root, 'tex bin'), path.join(root, 'out 課題')];
  for (const d of [bin, out]) mkdirSync(d);
  // as Biber 2.19: an empty .bbl and an error for other names. A .bcf with "bad" is a .bib error
  writeFileSync(path.join(bin, 'biber'), `#!/bin/sh
echo "$2" >> "${root}/runs"
d=\${1#--output-directory=}
case "$1" in --version) echo 2.19; exit 0;; esac
if [ "$2" = "\${2#rtex}" ] && [ ! -f "${root}/fixed" ]; then
  : > "$d/$2.bbl"
  if [ -f "${root}/garbled" ]; then exit 2; fi
  echo "ERROR - Cannot find 'x.bcf'!" > "$d/$2.blg"; exit 2
fi
if grep -q bad "$d/$2.bcf"; then echo "ERROR - syntax" > "$d/$2.blg"; exit 2; fi
cp "$d/$2.bcf" "$d/$2.bbl"; echo INFO > "$d/$2.blg"
`);
  chmodSync(path.join(bin, 'biber'), 0o755);
  const shim = biberDir(path.join(root, 'storage'), '自由レポート.tex')!;
  const run = (...args: string[]) => {
    writeFileSync(path.join(root, 'runs'), '');
    const r = spawnSync('biber', args, { env: { ...process.env, PATH: [shim, bin, process.env.PATH].join(path.delimiter) }, encoding: 'utf8' });
    return { code: r.status, out: r.stdout, runs: readFileSync(path.join(root, 'runs'), 'utf8').trim().split('\n').length };
  };
  const at = (e: string) => path.join(out, `自由レポート.${e}`);
  const args = [`--output-directory=${out}`, '自由レポート'];
  writeFileSync(at('bcf'), 'good');
  assert.deepEqual(run(...args), { code: 0, out: '', runs: 2 });
  assert.equal(readFileSync(at('bbl'), 'utf8'), 'good');
  assert.equal(readFileSync(at('blg'), 'utf8').trim(), 'INFO');
  assert.equal(readdirSync(out).length, 3, 'nothing left behind');
  // as Biber 2.20: its log has another name, and the good one of the last run is still there
  writeFileSync(path.join(root, 'garbled'), '');
  assert.deepEqual(run(...args), { code: 0, out: '', runs: 2 });
  assert.equal(readFileSync(at('bbl'), 'utf8'), 'good');
  // an error in the .bib file is still one, with its log
  writeFileSync(at('bcf'), 'bad');
  assert.equal(run(...args).code, 2);
  assert.match(readFileSync(at('blg'), 'utf8'), /syntax/);
  // a Biber that works is run once
  writeFileSync(path.join(root, 'fixed'), '');
  writeFileSync(at('bcf'), 'good');
  assert.deepEqual(run(...args), { code: 0, out: '', runs: 1 });
  writeFileSync(at('bcf'), 'bad');
  assert.deepEqual([run(...args)].map((r) => [r.code, r.runs]), [[2, 1]]);
  assert.equal(run('--version').out.trim(), '2.19');
  assert.ok(existsSync(path.join(shim, 'biber')));
});
