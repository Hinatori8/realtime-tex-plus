// The matrix table: cells to type in, rows and columns, brackets, paste from a spreadsheet.
import { cellOk, ENVS, MAX, parsePaste, typingCommand } from '../src/matrix';
import { type Lang, setLang, tr } from '../src/i18n';

declare function acquireVsCodeApi(): { postMessage(m: unknown): void };
const vs = acquireVsCodeApi();
setLang(document.body.dataset.lang as Lang);

const LABEL: Record<string, string> = { pmatrix: '( )', bmatrix: '[ ]', vmatrix: '| |', Vmatrix: '‖ ‖', Bmatrix: '{ }', matrix: '—' };

/** What is typed, and the last of it that could go into the source. */
interface Cell {
  text: string;
  good: string;
}
/** An input holds one line; a line break in a cell is a space to TeX. */
const make = (source = ''): Cell => {
  const text = source.replace(/\s*\r?\n\s*/g, ' ');
  return { text, good: cellOk(text) ? text : '' };
};

let id = 0;
let env = 'pmatrix';
let rows: Cell[][] = [[make()]];
let focus: [number, number] = [0, 0];

const el = <K extends 'button' | 'div' | 'input' | 'span'>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};
const button = (text: string, run: () => void, className = '', title = '') => {
  const b = el('button', { type: 'button', className, title }, text);
  if (title) b.setAttribute('aria-label', title);
  b.addEventListener('click', run);
  return b;
};

const size = el('span', { className: 'size' });
const note = el('span', { className: 'note' });
note.setAttribute('role', 'status');
const brackets = el('div', { className: 'group' });
brackets.setAttribute('role', 'group');
brackets.setAttribute('aria-label', tr('Brackets'));
const table = el('div', { className: 'table' });
const bar = el(
  'div',
  { className: 'bar' },
  size,
  brackets,
  el('div', { className: 'group' }, button(tr('Transpose'), () => set(rows[0].map((_, j) => rows.map((r) => r[j])))), button(tr('Identity'), () => set(rows.map((r, i) => r.map((_, j) => make(i === j ? '1' : '0'))))), button(tr('Fill blanks with 0'), () => set(rows.map((r) => r.map((c) => (c.text ? c : make('0'))))))),
  el('span', { className: 'spacer' }),
  button(tr('Done'), finish, 'primary'),
);
document.body.append(bar, el('div', { className: 'area' }, table), el('div', { className: 'foot' }, note, el('span', { className: 'hint' }, tr('Tab / Enter: next cell · paste from Excel or MATLAB'))));

function set(next: Cell[][]): void {
  const n = Math.max(...next.map((r) => r.length));
  rows = next.map((r) => [...r, ...Array.from({ length: n - r.length }, () => make())]);
  focus = [Math.min(focus[0], rows.length - 1), Math.min(focus[1], n - 1)];
  draw();
  changed();
}

const tell = (text: string, bad = false) => {
  note.textContent = text;
  note.classList.toggle('bad', bad);
};

/** Send the cells to the source. An unfinished one keeps what it had there before, so that it
 * holds up no other. */
function changed(): void {
  let ok = true;
  for (const input of inputs()) {
    const [i, j] = input.dataset.at!.split(',').map(Number);
    const c = rows[i][j];
    const good = cellOk(c.text);
    input.classList.toggle('bad', !good);
    input.setAttribute('aria-invalid', String(!good));
    ok &&= good;
    if (good && !(input === document.activeElement && typingCommand(c.text))) c.good = c.text;
  }
  tell(tr(ok ? 'Written to the source as you type' : 'Not written yet: this cell is unfinished'), !ok);
  vs.postMessage({ type: 'change', id, env, rows: rows.map((r) => r.map((c) => c.good)) });
}

const inputs = () => [...table.querySelectorAll('input')];
const cell = (i: number, j: number) => table.querySelector<HTMLInputElement>(`input[data-at="${i},${j}"]`);

function go(i: number, j: number): void {
  const c = cell(i, j);
  if (!c) return;
  focus = [i, j];
  c.focus();
  c.select();
}

function draw(): void {
  const [m, n] = [rows.length, rows[0].length];
  size.textContent = tr('{0} × {1}', m, n);
  brackets.replaceChildren(
    ...(ENVS.includes(env) ? ENVS : []).map((e) => {
      const b = button(
        LABEL[e],
        () => {
          env = e;
          draw();
          changed();
        },
        e === env ? 'active' : '',
        `\\begin{${e}}`,
      );
      b.setAttribute('aria-pressed', String(e === env));
      return b;
    }),
  );
  table.style.gridTemplateColumns = `repeat(${n}, max-content) 36px`;
  const kids: HTMLElement[] = [];
  rows.forEach((r, i) => {
    r.forEach((v, j) => {
      const c = el('input', { value: v.text, spellcheck: false, autocomplete: 'off' });
      c.dataset.at = `${i},${j}`;
      c.setAttribute('aria-label', tr('Row {0}, column {1}', i + 1, j + 1));
      c.addEventListener('input', () => {
        rows[i][j].text = c.value.trim();
        changed();
      });
      c.addEventListener('focus', () => (focus = [i, j]));
      c.addEventListener('blur', () => typingCommand(c.value) && setTimeout(changed));
      kids.push(c);
    });
    kids.push(m > 1 ? button('−', () => set(rows.filter((_, k) => k !== i)), 'cut', `${tr('Remove row')} ${i + 1}`) : el('span'));
  });
  rows[0].forEach((_, j) => kids.push(n > 1 ? button('−', () => set(rows.map((r) => r.filter((_, k) => k !== j))), 'cut', `${tr('Remove column')} ${j + 1}`) : el('span')));
  kids.push(el('span'));
  table.replaceChildren(...kids);
  const addCol = button(`＋ ${tr('Add column')}`, () => add(0, 1), 'add col');
  const addRow = button(`＋ ${tr('Add row')}`, () => add(1, 0), 'add row');
  document.querySelector('.area')!.replaceChildren(table, addCol, addRow);
}

function add(r: number, c: number): void {
  if (rows.length + r > MAX || rows[0].length + c > MAX) return;
  const next = rows.map((x) => [...x, ...Array.from({ length: c }, () => make())]);
  if (r) next.push(rows[0].map(() => make()));
  focus = r ? [rows.length, 0] : [focus[0], rows[0].length];
  set(next);
  go(...focus);
}

function finish(): void {
  (document.activeElement as HTMLElement | null)?.blur();
  changed();
  const bad = table.querySelector<HTMLInputElement>('input.bad');
  if (bad) {
    bad.focus();
    bad.select(); // what is typed next takes its place
    tell(tr('Finish or empty the red cell first'), true);
    return;
  }
  vs.postMessage({ type: 'done' });
}

table.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  const c = e.target as HTMLInputElement;
  if (!c.dataset?.at) return;
  const [i, j] = c.dataset.at.split(',').map(Number);
  const n = rows[0].length;
  const atStart = c.selectionStart === 0 && c.selectionEnd === 0;
  const atEnd = c.selectionStart === c.value.length && c.selectionEnd === c.value.length;
  if (e.key === 'Enter') (e.metaKey || e.ctrlKey ? finish() : i + 1 < rows.length ? go(i + 1, j) : go(0, (j + 1) % n));
  else if (e.key === 'ArrowDown') go(i + 1, j);
  else if (e.key === 'ArrowUp') go(i - 1, j);
  else if (e.key === 'ArrowLeft' && atStart) go(i, j - 1);
  else if (e.key === 'ArrowRight' && atEnd) go(i, j + 1);
  else if (e.key === 'Tab' && !e.shiftKey && j + 1 === n && i + 1 < rows.length) go(i + 1, 0);
  else if (e.key === 'Tab' && !e.shiftKey && j + 1 < n) go(i, j + 1);
  else if (e.key === 'Tab' && e.shiftKey && i + j > 0) (j > 0 ? go(i, j - 1) : go(i - 1, n - 1));
  else return;
  e.preventDefault();
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.isComposing) finish();
});
table.addEventListener('paste', (e) => {
  const cells = parsePaste(e.clipboardData?.getData('text/plain') ?? '');
  if (!cells) return;
  e.preventDefault();
  const [i, j] = focus;
  const next = rows.map((r) => [...r]);
  let cut = false;
  cells.forEach((r, a) =>
    r.forEach((v, b) => {
      if (i + a >= MAX || j + b >= MAX) {
        cut = true;
        return;
      }
      while (next.length <= i + a) next.push([]);
      while (next[i + a].length < j + b) next[i + a].push(make());
      next[i + a][j + b] = make(v);
    }),
  );
  set(next);
  go(i, j);
  if (cut) tell(tr('Only {0} rows and columns fit; the rest was not pasted', MAX), true);
});

window.addEventListener('message', (e: MessageEvent<{ type: string; focus: boolean; id: number; env: string; rows: string[][] }>) => {
  if (e.data.type !== 'matrix') return;
  ({ id, env } = e.data);
  // what the source has goes back as it is, also if the table would not take it from the user
  rows = e.data.rows.map((r) => r.map((text) => ({ text, good: text })));
  if (e.data.focus) focus = [0, 0];
  draw();
  tell(tr('Written to the source as you type'));
  if (e.data.focus) go(0, 0);
});
vs.postMessage({ type: 'ready' });
