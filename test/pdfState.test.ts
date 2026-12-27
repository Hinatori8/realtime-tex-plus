import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { inputsOf, sameFiles } from '../src/inputFiles';
import { pdfState } from '../src/pdfState';

const files = { '/a.tex': [500, 3] as [number, number], '/b.png': [900, 7] as [number, number] };

test('a PDF of ours is current while its files are as the build found them', () => {
  const s = { pdfTime: 1000, files, unsaved: false, last: { result: 'ok' as const, source: 1000, files } };
  assert.equal(pdfState(s).state, 'current');
  assert.deepEqual(pdfState({ ...s, files: { ...files, '/b.png': [100, 9] } }), { state: 'stale', why: 'changed' }, 'replaced by an older file');
  assert.equal(pdfState({ ...s, files: { '/a.tex': files['/a.tex'] } }).state, 'stale', 'a file is gone');
  assert.deepEqual(pdfState({ ...s, unsaved: true }), { state: 'stale', why: 'unsaved' });
  assert.equal(pdfState({ ...s, last: { ...s.last, flaws: 2 } }).state, 'flaws');
  assert.equal(pdfState({ ...s, last: { ...s.last, result: 'problems' } }).state, 'problems');
  assert.equal(pdfState({ ...s, pdfTime: undefined }).state, 'missing');
});

test('a disk that rounds times', () => {
  assert.equal(pdfState({ pdfTime: 2000, files, unsaved: false, last: { result: 'ok', source: 1234, pdf: 2000, files } }).state, 'current');
  assert.equal(pdfState({ pdfTime: 4000, files, unsaved: false, last: { result: 'ok', source: 1234, pdf: 2000, files } }).state, 'other');
});

test('a PDF of another tool is never called checked', () => {
  const last = { result: 'ok' as const, source: 1000, files };
  assert.equal(pdfState({ pdfTime: 5000, files, unsaved: false, last }).state, 'other');
  assert.equal(pdfState({ pdfTime: 5000, files, unsaved: false }).state, 'other');
  assert.equal(pdfState({ pdfTime: 700, files, unsaved: false }).state, 'stale');
});

test('a build that failed is said, however new the PDF on disk is', () => {
  const last = { result: 'failed' as const, source: 2000, files };
  assert.equal(pdfState({ pdfTime: 700, files, unsaved: false, last }).state, 'failed');
  assert.equal(pdfState({ pdfTime: 1500, files, unsaved: false, last }).state, 'failed', 'newer than the text, from before the failure');
  assert.equal(pdfState({ pdfTime: undefined, files, unsaved: false, last }).state, 'failed');
  assert.equal(pdfState({ pdfTime: 2500, files, unsaved: false, last }).state, 'other', 'another tool managed since');
  assert.deepEqual(pdfState({ pdfTime: 700, files: { ...files, '/a.tex': [3000, 3] }, unsaved: false, last }), { state: 'stale', why: 'changed' }, 'edited since: worth another try');
});

test('the files of a document on disk', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'rtex-in-'));
  t.after(() => rmSync(root, { recursive: true }));
  const dir = path.join(root, 'doc');
  const put = (f: string, text = 'x') => {
    mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    writeFileSync(path.join(dir, f), text);
  };
  put('main.tex', '\\input{../common}\\import{ch/}{one}\\includegraphics{fig}\\lstinputlisting{code.py}\\input{t.tikz}\\includegraphics{../pics/p}\\addplot table{data.csv};\\input{2}');
  for (const f of ['../common.tex', '../pics/p.png', 'fig.tex', 'fig.pdf', 'code.py', 't.tikz', 'data.csv', '2.tex', '2.pdf', 'main.pdf', 'notes_old.tex', 'build/x/main.tex', '_minted/a.tex', 'other.csv']) put(f);
  put('ch/one.tex', '\\includegraphics{deep}');
  put('ch/deep.png');
  const main = path.join(dir, 'main.tex');
  const look = async () => (await inputsOf(main, path.join(dir, 'main.pdf'), [path.join(dir, 'build')])).files;
  const a = await look();
  assert.deepEqual(
    Object.keys(a).map((f) => path.relative(dir, f).replace(/\\/g, '/')).sort(),
    ['../common.tex', '../pics/p.png', '2.tex', 'ch/deep.png', 'ch/one.tex', 'code.py', 'data.csv', 'fig.pdf', 'fig.tex', 'main.tex', 't.tikz'].sort(),
  );
  assert.ok(sameFiles(a, await look()));
  utimesSync(path.join(dir, 'fig.pdf'), 1, 1);
  assert.ok(!sameFiles(a, await look()));
});

test('files named in other ways: \\graphicspath, links, other capitals', async (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'rtex-in2-'));
  t.after(() => rmSync(root, { recursive: true }));
  const put = (f: string, text = 'x') => {
    mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    writeFileSync(path.join(root, f), text);
  };
  put('doc/main.tex', '\\graphicspath{{../figs/}}\\includegraphics{plot}\\includegraphics{shared/map}\\input{Chapter1}\\includegraphics{Fig1}');
  for (const f of ['figs/plot.png', 'figs/unused.png', 'far/map.pdf', 'doc/fig1.png', 'doc/deep.png']) put(f);
  put('doc/chapter1.tex', '\\includegraphics{deep}');
  symlinkSync(path.join(root, 'far'), path.join(root, 'doc', 'shared'), 'junction');
  symlinkSync(path.join(root, 'doc'), path.join(root, 'doc', 'loop'), 'junction');
  const { files, sources } = await inputsOf(path.join(root, 'doc', 'main.tex'), path.join(root, 'doc', 'main.pdf'), []);
  const names = Object.keys(files).map((f) => path.relative(root, f).replace(/\\/g, '/').toLowerCase());
  assert.deepEqual([...new Set(names)].sort(), ['doc/chapter1.tex', 'doc/deep.png', 'doc/fig1.png', 'doc/main.tex', 'doc/shared/map.pdf', 'figs/plot.png']);
  assert.equal(sources.length, 2);
});

test('Japanese names in either spelling are one name', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'rtex-nfd-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const nfd = (x: string) => path.join(dir, x.normalize('NFD'));
  writeFileSync(path.join(dir, 'レポート.tex'), '\\includegraphics{グラフ}');
  writeFileSync(nfd('グラフ.png'), 'x');
  writeFileSync(nfd('レポート.pdf'), 'x');
  const { files } = await inputsOf(path.join(dir, 'レポート.tex'), path.join(dir, 'レポート.pdf'), []);
  assert.deepEqual(Object.keys(files).map((f) => path.basename(f)).sort(), ['グラフ.png', 'レポート.tex'].sort());
});
