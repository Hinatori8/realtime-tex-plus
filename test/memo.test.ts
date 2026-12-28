import assert from 'node:assert/strict';
import * as path from 'node:path';
import { test } from 'node:test';
import { check, type Finding, verdict } from '../src/check';
import { memoComment, memoPlace, memos } from '../src/memo';
import { parseLog } from '../src/texLog';
import { visible } from '../src/visible';

const P = (f: string) => path.resolve('/p', f);
const src = (text: string, file = P('main.tex')) => ({ file, text, shown: visible(text) });
const log = parseLog('Output written on main.pdf (3 pages, 9 bytes).');
const run = (texts: ReturnType<typeof src>[], excluded: string[] = []) => check({ state: 'current', log, sources: texts, excluded });
const at = (f: Finding[], title: RegExp) => f.find((x) => title.test(x.title))?.places.map((p) => p.line) ?? [];
const MEMO = /still open/;
const INPUT = /commented out/;
const GONE = /excluded/;

test('memos are found in comments only', () => {
  const t = 'a % メモ: 値\r\n  %% MEMO：x\r\n%メモ:\n50\\%メモ: no\nメモ: no\n% このメモ: no\n\\begin{lstlisting}\n% メモ: printed\n\\end{lstlisting}\n% \\begin{comment}\n\\begin{comment}\n% memo: in\n\\end{comment}';
  assert.deepEqual([...memos(t)].map(([l, m]) => [l, m.start, m.text, m.alone]), [[0, 2, '値', false], [1, 2, 'x', true], [2, 0, '', true], [11, 0, 'in', true]]);
});

test('a memo goes above its line, never into a listing', () => {
  const t = ['a', '\\begin{verbatim}', 'x', '% y', '\\end{verbatim}', 'b'].join('\n');
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((l) => memoPlace(t, l)), [0, 1, 1, 1, 1, 5]);
  assert.equal(memoComment(' a\n b ', 'ja'), '% メモ: a b');
  assert.deepEqual([...memos(memoComment('v', 'en')).values()].map((m) => m.text), ['v']);
});

test('the check lists memos until they are deleted or excluded', () => {
  const f = run([src('a\n% メモ: TODO 値を書く\nb')]);
  assert.deepEqual(at(f, MEMO), [2]);
  assert.equal(f.length, 1, 'not a note in a comment as well');
  assert.equal(verdict(f), 'look');
  const id = f[0].places[0].id!;
  const g = run([src('new line\na\n% メモ: TODO 値を書く\nb')], [id]);
  assert.deepEqual([at(g, MEMO), at(g, GONE)], [[], [3]], 'it stays excluded when it moves');
  assert.equal(verdict(g), 'ready');
  assert.deepEqual(at(run([src('% メモ: other')], [id]), MEMO), [1], 'a changed memo is shown again');
  assert.equal(verdict(run([src('a\nb')], [id])), 'ready');
});

test('commented-out inputs are pointed out', () => {
  const t = [
    '\\input{a} % why',
    '% \\input{b}',
    'x % \\include{c}',
    '%\\includegraphics[width=3cm]{d}',
    '% \\includeonly{e} \\inputencoding{f}',
    '\\begin{comment}',
    '\\input{g}',
    '\\end{comment}',
    '\\iffalse \\input{h}\\fi',
    '\\begin{verbatim}',
    '% \\input{i}',
    '\\end{verbatim}',
    '% \\printbibliography',
    '% TODO \\input{j}',
  ].join('\n');
  const f = run([src(t)]);
  assert.deepEqual(at(f, INPUT), [2, 3, 4, 7, 9, 13, 14]);
  assert.equal(f.length, 1);
  assert.deepEqual(at(run([src('\\input{a}\r\n% \\input{b}\r\n')]), INPUT), [2], 'CRLF');
});

test('excluding one line never hides another', () => {
  const two = '% \\input{a}\nx\n% \\input{a}';
  const ids = run([src(two)])[0].places.map((p) => p.id!);
  assert.equal(new Set(ids).size, 2);
  assert.deepEqual(at(run([src(two)], [ids[0]]), INPUT), [3]);
  assert.deepEqual(at(run([src('x\n% \\input{a}')], [ids[0]]), INPUT), [2], 'the other one, alone now');
  const other = run([src('ok'), src('% \\input{a}', P('ch/b.tex'))], ids);
  assert.deepEqual(at(other, INPUT), [1], 'the same line in another file');
});

test('all of many are counted', () => {
  const f = run([src(Array.from({ length: 60 }, (_, i) => `% メモ: ${i}`).join('\n'))]);
  assert.match(f[0].title, /^60 /);
  assert.equal(f[0].places.length, 50);
  assert.match(f[0].detail!, /first 50/);
});
