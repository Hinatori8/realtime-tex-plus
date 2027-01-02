import assert from 'node:assert/strict';
import * as path from 'node:path';
import { afterEach, test } from 'node:test';
import { check } from '../src/check';
import { setLang } from '../src/i18n';
import { sourceOf, words } from '../src/logPlaces';
import { parseLog } from '../src/texLog';
import { visible } from '../src/visible';

afterEach(() => setLang('en'));
const P = (f: string) => path.resolve('/p', f);
const src = (file: string, text: string) => ({ file: P(file), text, shown: visible(text) });
/** The places of the findings, as "file:line[-end] note". */
const at = (sources: ReturnType<typeof src>[], log: string) =>
  check({ state: 'flaws', log: parseLog(`${log}\nOutput written on main.pdf (3 pages, 9 bytes).`), sources }).flatMap((f) => f.places.map((p) => `${path.relative(P('.'), p.file).replace(/\\/g, '/')}:${p.line}${p.end ? `-${p.end}` : ''} ${p.note ?? ''}`.trim()));

const main = src('レポート.tex', '\\begin{document}\n\\tableofcontents\n\\include{ch/1}\n\\input{2}\n\\printbibliography\n\\end{document}');
const one = src('ch/1.tex', '\\section{a}\n\\thmref{x}である。\n\n共役勾配法の話をする。\n以下のように\\texttt{long\\_name\\_of\\_a\\_function}を使う。\n次の行。\n');
const two = src('2.tex', 'b\n\\begin{align}\nx &= 1 \\\\\ny &= 2\n\\end{align}\n\\thmref{y}');
const all = [main, one, two];

test('a reference in a command of the user is where LaTeX says', () => {
  const log = "(./レポート.tex (/x/build/レポート.aux)\n (./ch/1.tex(save cache: /tmp/a.lua.gz)\n\nLaTeX Warning: Reference `thm:x' on page 1 undefined on input line 2.\n\n) [1\n\n] (./2.tex\n\nLaTeX Warning: Hyper reference `thm:y' on page 2 undefined on input line 6.\n\n))";
  assert.deepEqual(at(all, log), ['ch/1.tex:2 thm:x', '2.tex:6 thm:y']);
});

test('a line in the margin: the line of the paragraph, by the words the log shows', () => {
  const box = (lines: string, text: string) => `(./レポート.tex (./ch/1.tex\nOverfull \\hbox (30.2499pt too wide) in paragraph at lines ${lines}\n${text}\n []\n\n))`;
  assert.deepEqual(at(all, box('4--7', '[]|\\JY3/mc/m/n/10 以 |下 |の |よ |う |に \\TU/lmtt/m/n/10 long_name_of_a_function')), ['ch/1.tex:5 10.6 mm']);
  assert.deepEqual(at(all, box('4--7', '[][]')), ['ch/1.tex:4-6 10.6 mm'], 'nothing to go by: the paragraph');
});

test('a display is reported at its end, and shown from its beginning', () => {
  assert.deepEqual(at(all, '(./レポート.tex (./2.tex\nOverfull \\hbox (20.0pt too wide) detected at line 5\n[][]\n []\n\n))'), ['2.tex:2-5 7.0 mm']);
});

test('contents and bibliography: the command that prints them', () => {
  const made = (ext: string) => `(./レポート.tex (/x/build/レポート.${ext}\nOverfull \\hbox (20.0pt too wide) in paragraph at lines 3--3\n\\TU/lmr/m/n/10 words\n []\n\n))`;
  assert.deepEqual(at(all, made('toc')), ['レポート.tex:2 7.0 mm']);
  assert.deepEqual(at(all, made('bbl')), ['レポート.tex:5 7.0 mm']);
});

test('brackets in the text do not upset which file is read', () => {
  const log = "(./レポート.tex (./ch/1.tex\nUnderfull \\hbox (badness 10000) in paragraph at lines 4--5\n\\TU/lmr/m/n/10 :-) ) ) (\n []\n\n./ch/1.tex:4: Missing $ inserted.\nl.4 a)\n      b)) c\nhelp)\n\nMissing character: There is no ) in font x!\n\nLaTeX Warning: Reference `q' on page 1 undefined on input line 2.\n\n))";
  assert.deepEqual(at(all, log), ['ch/1.tex:4', 'ch/1.tex:2 q']);
});

test('what cannot be placed is said, not guessed', () => {
  const f = check({ state: 'flaws', log: parseLog("Overfull \\hbox (20.0pt too wide) has occurred while \\output is active\n\\TU/lmr/m/n/10 running head\n []\n\nLaTeX Warning: Reference `q' on page 1 undefined on input line 2.\nOutput written on main.pdf (3 pages, 9 bytes)."), sources: all });
  assert.deepEqual(f.map((x) => x.places.length), [0, 0]);
  assert.match(f[0].detail!, /Not found in the source: q$/);
  assert.match(f[1].detail!, /does not say where 1 of them are\.\nPrinted there: running head$/);
});

test('names of files and words of boxes', () => {
  const s = [src('main.tex', ''), src('a/x.tex', ''), src('x.tex', '')];
  assert.equal(sourceOf(s, './x.tex'), s[2]);
  assert.equal(sourceOf(s, 'a/x.tex'), s[1]);
  assert.equal(sourceOf(s, '/texmf/article.cls'), undefined);
  assert.deepEqual(words('[]|\\JY3/mc/m/n/10 以 |下 |の \\TU/lmr/m/n/10 foo bar[]'), ['以下の', 'foo bar']);
  assert.equal(parseLog('(./レポート (最終).tex\nOverfull \\hbox (20.0pt too wide) detected at line 5').overfull[0].file, './レポート (最終).tex');
});
