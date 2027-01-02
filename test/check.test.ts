import assert from 'node:assert/strict';
import * as path from 'node:path';
import { afterEach, test } from 'node:test';
import { check, verdict } from '../src/check';
import { setLang, tr } from '../src/i18n';
import { JA } from '../src/ja';
import { readSources, relevant } from '../src/sources';
import { errorLine, errorRange, explainJa, shownContext } from '../src/texHelp';
import { flaws, parseLog } from '../src/texLog';
import { visible } from '../src/visible';

afterEach(() => setLang('en'));
/** A path of this system: C:\\p\\a.tex on Windows. */
const P = (f: string) => path.resolve('/p', f);
const src = (text: string, file = P('main.tex')) => ({ file, text, shown: visible(text) });
const none = parseLog('Output written on main.pdf (3 pages, 9 bytes).');

test('what TeX skips is blanked, offsets stay', () => {
  const t = 'a % c\n50\\% b\n\\begin{comment}\nx\n\\end{comment} y\n\\iffalse z\\fi w\n\\begin{verbatim}\n% kept\n\\end{verbatim}\n\\end{document}\nafter';
  const v = visible(t);
  assert.equal(v.length, t.length);
  assert.deepEqual(v.split('\n').map((l) => l.trim()), ['a', '50\\% b', '', '', 'y', 'w', '\\begin{verbatim}', '% kept', '\\end{verbatim}', '\\end{document}', '']);
});

test('a comment environment opened in a comment is no environment', () => {
  assert.equal(visible('% \\begin{comment}\nshown').split('\n')[1], 'shown');
});

test('the files of a document', async () => {
  const files: Record<string, string> = { [P('main.tex')]: '\\input{a}\\include{ch/b}\n% \\input{old}\n\\input c.tex\n\\includegraphics{fig}\\addbibresource{ref.bib}', [P('a.tex')]: 'A', [P('ch/b.tex')]: '\\input{ch/d}', [P('ch/d.tex')]: 'D', [P('c.tex')]: 'C' };
  const s = await readSources(P('main.tex'), async (f) => files[f]);
  assert.deepEqual(s.map((x) => x.file), [P('main.tex'), P('a.tex'), P('ch/b.tex'), P('ch/d.tex'), P('c.tex')]);
  const all = [P('main.tex'), P('a.tex'), P('old_backup.tex'), P('fig.pdf'), P('ref.bib'), P('my.sty'), P('unused.png')];
  assert.deepEqual(relevant(all, s), [P('main.tex'), P('a.tex'), P('fig.pdf'), P('ref.bib'), P('my.sty')]);
  const loop = await readSources(P('main.tex'), async () => '\\foreach \\i in {1,2}{\\includegraphics{x\\i}}');
  assert.deepEqual(relevant(all, loop), all, 'names from a loop: every file counts');
});

test('a log becomes a report', () => {
  const r = parseLog(
    [
      "LaTeX Warning: Reference `sec:x' on page 1 undefined on input line 8.",
      "LaTeX Warning: Reference `sec:x' on page 2 undefined on input line 9.",
      "LaTeX Warning: Citation 'k' on page 1 undefined on input line 6.",
      "LaTeX Warning: Label `a' multiply defined.",
      'Missing character: There is no ☃ (U+2603) in font [lmroman10-regular]:!',
      'Overfull \\hbox (23.4pt too wide) in paragraph at lines 10--12',
      '! Undefined control sequence.',
      'l.12 foo \\bar',
      './2.tex:5: Missing $ inserted.',
      'Output written on main.pdf (12 pages, 100 bytes).',
    ].join('\n'),
  );
  assert.deepEqual([r.undefinedRefs, r.undefinedCites, r.duplicateLabels, r.missingChars, r.pages], [['sec:x'], ['k'], ['a'], ['☃'], 12]);
  assert.deepEqual(r.errors, [{ message: 'Undefined control sequence.', line: 12 }, { message: 'Missing $ inserted.', line: 5, file: './2.tex' }]);
  assert.deepEqual(r.overfull, [{ pt: 23.4, line: 10, end: 12 }]);
  assert.equal(flaws(r), 3);
});

test('the check says where', () => {
  const s = [src('第\\ref{sec:x}節\nドレミファ\n% TODO later\n\\mastodon{TODOS}\nTODO: figure')];
  const f = check({ state: 'flaws', log: { ...none, undefinedRefs: ['sec:x'] }, sources: s });
  assert.deepEqual(f.map((x) => [x.level, x.places.map((p) => p.line)]), [['warn', [1]], ['warn', [2, 5]], ['info', [3]]]);
  assert.equal(verdict(f), 'look');
  assert.equal(verdict(check({ state: 'current', log: none, sources: [src('ok')] })), 'ready');
  assert.equal(verdict(check({ state: 'stale', log: none, sources: [] })), 'stop');
  assert.equal(verdict(check({ state: 'bibliography', log: none, sources: [] })), 'stop');
});

test('what natbib says, and numbers that never settle', () => {
  assert.deepEqual(parseLog("Package natbib Warning: Citation `k' on page 1 undefined on input line 6.").undefinedCites, ['k']);
  assert.equal(flaws(parseLog('Package foo Warning: x\nThere were undefined references.')), 1);
  const f = check({ state: 'problems', log: none, sources: [src('ok')] });
  assert.equal(verdict(f), 'stop');
});

test('never ready without a PDF of ours and its log', () => {
  const ok = [src('ok')];
  assert.equal(verdict(check({ state: 'current', log: none, sources: ok })), 'ready');
  assert.equal(verdict(check({ state: 'current', log: parseLog(''), sources: ok })), 'stop', 'no log');
  assert.equal(verdict(check({ state: 'other', log: none, sources: ok })), 'stop', 'a PDF of another tool');
  const f = check({ state: 'failed', log: none, sources: ok, reason: "error: unexpected argument '--x' found" });
  assert.equal(verdict(f), 'stop');
  assert.match(f[0].detail!, /unexpected argument/);
  for (const state of ['stale', 'missing', 'bibliography', 'problems'] as const) assert.equal(verdict(check({ state, log: none, sources: ok })), 'stop', state);
});

test('names with an argument in them: every file counts', async () => {
  const s = await readSources(P('main.tex'), async (f) => (f === P('main.tex') ? '\\newcommand\\pic[1]{\\includegraphics{img_#1}}' : undefined));
  assert.deepEqual(relevant([P('img_a.png'), P('main.tex')], s), [P('img_a.png'), P('main.tex')]);
});

test('where in the line an error is', () => {
  const at = (line: string, m: string, c?: string) => line.slice(...errorRange(line, m, c));
  assert.equal(at('  foo \\badcmd bar', 'Undefined control sequence.', 'l.3 foo \\badcmd'), '\\badcmd');
  assert.equal(at('a \\alphabet b \\alpha', 'Undefined control sequence.', '\\alpha'), '\\alpha');
  assert.equal(at('\\begin{thm}', 'LaTeX Error: Environment thm undefined.'), 'thm');
  assert.equal(at("\\includegraphics{figs/a}", "LaTeX Error: File `figs/a' not found."), 'figs/a');
  assert.equal(at('  x = 1  ', 'Something else'), 'x = 1');
  assert.deepEqual(errorRange('', 'x', null), [0, 1]);
  assert.match(explainJa('Bad space factor (0).')!, /空行/);
});

test('the line of an error of a live compile', () => {
  const lines = ['a', 'b \\nrm{x}', 'c', 'd \\nrm{y}'];
  const undef = 'Undefined control sequence';
  assert.equal(errorLine(lines, 11, undef, '<recently read> \\nrm \n\nl.8 \\loop\\rtexstep\\repeat'), 3);
  assert.equal(errorLine(lines, 1, undef, '\\nrm'), 1);
  assert.equal(errorLine(lines, 3, 'Missing $ inserted', null), 2);
  assert.equal(errorLine(['only'], 9, 'Missing $ inserted', null), 0);
  assert.equal(shownContext('<recently read> \\nrm \n\nl.8 \\loop\\rtexstep'), '<recently read> \\nrm ');
  assert.equal(shownContext(null), undefined);
});

test('every Japanese text keeps the placeholders of the English one', () => {
  for (const [en, ja] of Object.entries(JA)) {
    const marks = (s: string) => [...new Set(s.match(/\{\d\}/g) ?? [])].sort().join();
    assert.equal(marks(ja), marks(en), en);
  }
  setLang('ja');
  assert.equal(tr('Live · {0} ms', 1.2), 'ライブ 1.2 ms');
});

test('a file whose \\input is commented out is not looked into until it is read again', async () => {
  const found = async (line: string) => {
    const files: Record<string, string> = {
      '/d/main.tex': `\\documentclass{article}\n\\begin{document}\n${line}\n\\end{document}`,
      '/d/1.tex': 'TODO\n% TODO\n% メモ: x\n% \\input{2}\n\\input{3}',
      '/d/3.tex': 'TODO',
    };
    const sources = await readSources(path.resolve('/d/main.tex'), async (f) => files[f.replace(/^[A-Z]:/i, '').replace(/\\/g, '/')]);
    return check({ state: 'current', log: parseLog('Output written on main.pdf (1 page, 9 bytes).'), sources }).flatMap((f) => f.places.map((p) => `${path.basename(p.file)}:${p.line}`));
  };
  for (const off of ['% \\input{1.tex}', '%\\include{1}', 'text % \\input{1}', '\\iffalse \\input{1} \\fi', '\\begin{comment} \\input{1} \\end{comment}']) assert.deepEqual(await found(off), ['main.tex:3'], off);
  assert.deepEqual((await found('\\input{1.tex}')).sort(), ['1.tex:1', '1.tex:2', '1.tex:3', '1.tex:4', '3.tex:1']);
});

test('chapters left out by \\includeonly are named, not looked into', async () => {
  const look = async (pre: string, body: string, excluded: string[] = []) => {
    const files: Record<string, string> = {
      '/d/main.tex': `\\documentclass{book}\n${pre}\n\\begin{document}\n${body}\n\\end{document}`,
      '/d/pre.tex': '\\includeonly{2}',
      '/d/1.tex': 'TODO\n\\input{1a}\n\\input{both}',
      '/d/1a.tex': 'TODO',
      '/d/both.tex': 'TODO',
      '/d/2.tex': 'TODO\n\\input{both}',
      '/d/graphics.tex': 'TODO',
    };
    const sources = await readSources(path.resolve('/d/main.tex'), async (f) => files[f.replace(/^[A-Z]:/i, '').replace(/\\/g, '/')]);
    const found = check({ state: 'current', log: parseLog('Output written on main.pdf (1 page, 9 bytes).'), sources, excluded });
    const only = found.find((f) => /includeonly/.test(f.title));
    return { files: sources.length, only, places: found.filter((f) => f !== only && !f.excluded).flatMap((f) => f.places.map((p) => path.basename(p.file))).sort() };
  };
  const both = '\\include{1}\n\\include{2}';
  const r = await look('\\includeonly{2}', both);
  assert.equal(r.files, 5, 'whether the PDF is current still looks at all of them');
  assert.deepEqual(r.places, ['2.tex', 'both.tex']);
  assert.equal(r.only?.title, '1 chapter(s) are left out by \\includeonly');
  assert.match(r.only!.detail!, /^1\n/);
  assert.deepEqual(r.only!.places.map((p) => [path.basename(p.file), p.line, p.text]), [['main.tex', 2, '\\includeonly{2}']]);
  assert.equal((await look('\\input{pre}', both)).only?.places[0].line, 1, 'in a preamble of its own');
  // on several lines, one of them commented out
  assert.deepEqual((await look('\\includeonly{%\n  2,\n  % 1,\n}', both)).places, ['2.tex', 'both.tex']);
  // excluded: for these chapters only
  const id = r.only!.places[0].id!;
  assert.equal((await look('\\includeonly{2}', both, [id])).only, undefined);
  assert.match((await look('\\includeonly{}', both, [id])).only!.detail!, /^1, 2\n/);
  // everything is read
  for (const pre of ['', '% \\includeonly{2}', '\\includeonly{1,./2.tex}', '\\includeonly{\\chapters}']) {
    const all = await look(pre, both);
    assert.deepEqual([all.places, all.only], [['1.tex', '1a.tex', '2.tex', 'both.tex'], undefined], pre);
  }
  // it is about \include, not \input
  assert.deepEqual((await look('\\includeonly{2}', '\\input{1}')).places, ['1.tex', '1a.tex', 'both.tex']);
  // \includegraphics is no \include of graphics.tex
  assert.deepEqual((await look('', '\\includegraphics{a}')).places, []);
});
