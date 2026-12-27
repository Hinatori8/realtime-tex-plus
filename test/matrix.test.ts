import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cellOk, findMatrix, inMath, type Matrix, matrixNear, parsePaste, transpose, typingCommand, writeMatrix } from '../src/matrix';

const get = (t: string, at = t.indexOf('|')): Matrix => {
  const f = findMatrix(t.replace('|', ''), at < 0 ? 3 : at);
  assert.ok(f && 'matrix' in f, JSON.stringify(f));
  return f.matrix;
};

test('a matrix is read and written back as it was', () => {
  for (const t of [
    '\\begin{pmatrix}\n1 & 2 & 3\\\\\n4 & 5 & 6\n\\end{pmatrix}',
    '\\begin{bmatrix}\n  1 & 2 \\\\\n  3 & 4 \\\\\n\\end{bmatrix}',
    '\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}',
    '\\begin{array}{cc} a & b \\\\ c & d \\end{array}',
    '\\begin{pmatrix*}[r]\n  1 & -2 \\\\\n  \\frac{a & b}{2} & 4\n\\end{pmatrix*}',
    '\\begin{pmatrix}\r\n1 & 2\\\\\r\n3 & 4\r\n\\end{pmatrix}',
  ]) {
    const m = get(t);
    assert.equal(writeMatrix(m), t);
  }
});

test('the innermost matrix at the cursor', () => {
  const t = 'x \\begin{pmatrix} \\begin{bmatrix} 1 \\end{bmatrix} & 2 \\end{pmatrix} y \\begin{vmatrix} 3 \\end{vmatrix}';
  assert.equal(get(t, t.indexOf('1')).env, 'bmatrix');
  const outer = get(t, t.indexOf('2'));
  assert.deepEqual(outer.rows, [['\\begin{bmatrix} 1 \\end{bmatrix}', '2']]);
  assert.equal(get(t, t.indexOf('3')).env, 'vmatrix');
  assert.equal(findMatrix(t, 0), undefined);
  assert.equal(findMatrix('\\begin{pmatrix} 1 & 2', 17), undefined, 'half typed');
});

test('what the table cannot show is refused, not lost', () => {
  const why = (t: string) => (findMatrix(t, 20) as { refused: string }).refused;
  assert.equal(why('\\begin{pmatrix}\n1 & 2 % note\\\\\n3 & 4\n\\end{pmatrix}'), 'comment');
  assert.equal(why('\\begin{array}{c|c} 1 & 2 \\end{array}'), 'columns');
  assert.equal(why('\\begin{pmatrix} 1 \\\\[2pt] 2 \\end{pmatrix}'), 'special');
  assert.equal(why('\\begin{array}{cc} \\hline 1 & 2 \\end{array}'), 'special');
});

test('changing the size', () => {
  const m = get('\\begin{array}{lr} a & b \\\\ c & d \\end{array}');
  assert.equal(writeMatrix({ ...m, rows: m.rows.map((r) => [...r, '0']) }), '\\begin{array}{lrr} a & b & 0 \\\\ c & d & 0 \\end{array}');
  assert.equal(writeMatrix({ ...m, rows: [['a']] }), '\\begin{array}{l} a \\end{array}');
  assert.deepEqual(get('\\begin{pmatrix} 1 & 2 \\\\ 3 \\end{pmatrix}').rows, [['1', '2'], ['3', '']]);
  assert.deepEqual(transpose([['1', '2', '3'], ['4', '5', '6']]), [['1', '4'], ['2', '5'], ['3', '6']]);
});

test('unfinished cells are held back', () => {
  for (const c of ['', '1', '-\\frac{1}{2}', '\\sqrt[3]{x}', 'a_{ij}', '\\frac12', '\\lambda_1', '\\&', '\\text{if } x', '\\left( x \\right)', 'x^2']) assert.ok(cellOk(c), c);
  for (const c of ['\\', '\\frac{1}', '\\frac{1}{', 'a_', 'x^', '1 & 2', '1 \\\\ 2', '}', '$x', '50%', '\\left( x', '\\sqrt', '\\begin{matrix}']) assert.ok(!cellOk(c), c);
});

test('paste from elsewhere', () => {
  assert.deepEqual(parsePaste('1\t2\n3\t4\n'), [['1', '2'], ['3', '4']]);
  assert.deepEqual(parsePaste('A = [1 2 3; 4 5 6];'), [['1', '2', '3'], ['4', '5', '6']]);
  assert.deepEqual(parsePaste('[1, -2; 3, 4]'), [['1', '-2'], ['3', '4']]);
  assert.deepEqual(parsePaste('1,2\n3,4'), [['1', '2'], ['3', '4']]);
  assert.deepEqual(parsePaste('     1     2\n     3     4'), [['1', '2'], ['3', '4']]);
  assert.deepEqual(parsePaste('\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}'), [['1', '2'], ['3', '4']]);
  assert.equal(parsePaste('\\frac{1}{2}'), undefined);
});

test('in math or not', () => {
  const at = (t: string) => inMath(t.replace('|', ''), t.indexOf('|'));
  assert.equal(at('text | here'), false);
  assert.equal(at('text $a | b$'), true);
  assert.equal(at('$a$ | b'), false);
  assert.equal(at('\\[ A=| \\]'), true);
  assert.equal(at('\\begin{align} a &= 1 \\\\ | \\end{align}'), true);
  assert.equal(at('costs \\$5 | x'), false);
  assert.equal(at('open $x\n\nnew paragraph |'), false);
});

test('a command name being typed is not written yet', () => {
  for (const c of ['\\fra', '1+\\sq', '\\lamb']) assert.ok(typingCommand(c), c);
  for (const c of ['\\lambda', '\\frac{1}{2}', 'x', '\\cdots', '', '\\\\ab']) assert.ok(!typingCommand(c), c);
});

test('a [ that LaTeX would take for something else', () => {
  const m = get('\\begin{array}{c} a \\\\ b \\end{array}');
  assert.equal(writeMatrix({ ...m, rows: [['a'], ['[0,1]']] }), '\\begin{array}{c} a \\\\ {}[0,1] \\end{array}');
  const p = get('\\begin{pmatrix} a \\\\ b \\end{pmatrix}');
  assert.equal(writeMatrix({ ...p, rows: [['a'], ['[0,1]']] }), '\\begin{pmatrix} a \\\\ [0,1] \\end{pmatrix}');
});

test('a matrix too large for the table is left alone', () => {
  const t = `\\begin{pmatrix} ${Array(40).fill('1').join(' \\\\ ')} \\end{pmatrix}`;
  assert.deepEqual(findMatrix(t, 3), { refused: 'size' });
});

test('a matrix elsewhere on the line is meant, not a new one', () => {
  const t = 'x\nb=\\begin{bmatrix} 1 \\end{bmatrix}, c=\\begin{pmatrix} 2 \\end{pmatrix}\ny';
  const at = (i: number) => {
    const f = matrixNear(t, i);
    return f && 'matrix' in f ? f.matrix.rows[0][0] : undefined;
  };
  assert.equal(at(2), '1');
  assert.equal(at(t.length - 2), '2');
  assert.equal(at(0), undefined);
  assert.equal(at(t.length), undefined);
});
