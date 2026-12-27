// Reading a matrix out of LaTeX source and writing it back. Pure module, shared by the
// extension and the matrix table (webview/matrix.ts).
import { visible } from './visible';

export interface Matrix {
  /** Offsets of \begin{…} and the end of \end{…}. */
  start: number;
  end: number;
  env: string;
  /** Options after \begin{…}: `[r]` or, for array, `{ccc}`. */
  opts: string;
  rows: string[][];
  style: Style;
}

/** How the source was laid out, to write it back the same way. */
export interface Style {
  multiline: boolean;
  indent: string;
  endIndent: string;
  /** `3\\` rather than `3 \\`. */
  tight: boolean;
  trailing: boolean;
  eol: string;
}

export type Refusal = 'comment' | 'special' | 'columns' | 'size';

/** Rows and columns the table takes. */
export const MAX = 30;
export type Found = { matrix: Matrix } | { refused: Refusal } | undefined;

export const ENVS = ['pmatrix', 'bmatrix', 'vmatrix', 'Vmatrix', 'Bmatrix', 'matrix'];
const BEGIN = /\\(begin|end)\{((?:[pbvVB]|small)?matrix\*?|array)\}/g;

/** The innermost matrix around `offset`. */
export function findMatrix(text: string, offset: number): Found {
  const shown = visible(text);
  const open: { env: string; at: number; body: number }[] = [];
  let best: { env: string; at: number; body: number; bodyEnd: number; end: number } | undefined;
  for (const m of shown.matchAll(BEGIN)) {
    if (m[1] === 'begin') {
      open.push({ env: m[2], at: m.index, body: m.index + m[0].length });
      continue;
    }
    const o = open.pop();
    if (!o || o.env !== m[2]) return undefined; // half typed
    const end = m.index + m[0].length;
    if (o.at <= offset && offset <= end) {
      best = { ...o, bodyEnd: m.index, end };
      break; // inner ones end first
    }
  }
  if (!best) return undefined;
  let body = text.slice(best.body, best.bodyEnd);
  if (body !== shown.slice(best.body, best.bodyEnd)) return { refused: 'comment' };
  let opts = '';
  const o = best.env === 'array' ? /^\s*(?:\[[^\]]*\]\s*)?\{[^{}]*\}/.exec(body) : best.env.endsWith('*') ? /^\s*\[[^\]]*\]/.exec(body) : null;
  if (o) {
    opts = o[0];
    body = body.slice(opts.length);
  }
  if (best.env === 'array' && !/^\s*(?:\[[^\]]*\]\s*)?\{\s*[lcr]*\s*\}$/.test(opts)) return { refused: 'columns' };
  if (/\\(?:hline|cline|multicolumn|hdotsfor|noalign|tag|label|intertext)(?![A-Za-z])/.test(body)) return { refused: 'special' };
  const split = splitBody(body);
  if (!split) return { refused: 'special' };
  const { rows, trailing } = split;
  if (rows.length > MAX || rows[0].length > MAX) return { refused: 'size' };
  const multiline = body.includes('\n');
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const lineStart = text.lastIndexOf('\n', best.at - 1) + 1;
  const outer = /^[ \t]*/.exec(text.slice(lineStart, best.at))![0];
  return {
    matrix: {
      start: best.at,
      end: best.end,
      env: best.env,
      opts,
      rows,
      style: {
        multiline,
        eol,
        trailing,
        tight: /[^\s\\]\\\\/.test(body),
        indent: multiline ? (/\n([ \t]*)\S/.exec(body)?.[1] ?? `${outer}  `) : '',
        endIndent: multiline ? (/\n([ \t]*)$/.exec(body)?.[1] ?? outer) : '',
      },
    },
  };
}

/** The matrix at `offset`, else the nearest one that begins on the same line. */
export function matrixNear(text: string, offset: number): Found {
  const at = findMatrix(text, offset);
  if (at) return at;
  const from = text.lastIndexOf('\n', offset - 1) + 1;
  const to = text.indexOf('\n', offset);
  const line = visible(text).slice(from, to < 0 ? undefined : to);
  const begins = [...line.matchAll(BEGIN)].filter((m) => m[1] === 'begin').map((m) => from + m.index);
  begins.sort((a, b) => Math.abs(a - offset) - Math.abs(b - offset));
  return begins.length ? findMatrix(text, begins[0]) : undefined;
}

/** Rows and cells; undefined for row spacing (`\\[2pt]`), which the table cannot show. */
function splitBody(body: string): { rows: string[][]; trailing: boolean } | undefined {
  const rows: string[][] = [[]];
  let cell = '';
  let depth = 0;
  const endCell = () => {
    rows[rows.length - 1].push(cell.trim());
    cell = '';
  };
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\\') {
      const env = /^\\(begin|end)\{/.exec(body.slice(i, i + 8));
      if (env) depth += env[1] === 'begin' ? 1 : -1;
      if (body[i + 1] === '\\' && depth === 0) {
        if (/^\*?\s*\[/.test(body.slice(i + 2))) return undefined;
        i++;
        endCell();
        rows.push([]);
        continue;
      }
      cell += c + (body[i + 1] ?? '');
      i++;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    if (c === '&' && depth === 0) endCell();
    else cell += c;
  }
  endCell();
  const last = rows[rows.length - 1];
  const trailing = rows.length > 1 && last.length === 1 && last[0] === '';
  if (trailing) rows.pop();
  return { rows: square(rows), trailing };
}

/** Every row as long as the longest. */
export function square(rows: readonly (readonly string[])[]): string[][] {
  const n = Math.max(1, ...rows.map((r) => r.length));
  return (rows.length ? rows : [[]]).map((r) => [...r, ...Array<string>(n - r.length).fill('')]);
}

export function writeMatrix(m: Pick<Matrix, 'env' | 'opts' | 'rows' | 'style'>): string {
  const s = m.style;
  const rows = square(m.rows);
  let opts = m.opts;
  if (m.env === 'array') {
    const cols = /\{\s*([lcr]*)\s*\}$/.exec(opts)?.[1] ?? '';
    const want = rows[0].length;
    const now = cols.slice(0, want) + (cols.at(-1) ?? 'c').repeat(Math.max(0, want - cols.length));
    opts = `${opts.replace(/\{[^{}]*\}$/, '')}{${now}}`;
  }
  const br = s.tight ? '\\\\' : ' \\\\';
  const lines = rows.map((r, i) => {
    let line = r.join(' & ');
    // LaTeX would take a [ there for the space between rows, or for options
    if (line.startsWith('[') && (i ? m.env === 'array' : m.env.endsWith('*') && !opts)) line = `{}${line}`;
    if (i === rows.length - 1 && !s.trailing) return line.trimEnd();
    return line.endsWith(' ') ? `${line}\\\\` : line + br; // `3 & \\` when the last cell is empty
  });
  const body = s.multiline ? `${s.eol}${lines.map((l) => s.indent + l).join(s.eol)}${s.eol}${s.endIndent}` : ` ${lines.join(' ')} `;
  return `\\begin{${m.env}}${opts}${body}\\end{${m.env}}`;
}

/** Commands and how many arguments they need. */
const ARGS: Record<string, number> = { frac: 2, dfrac: 2, tfrac: 2, binom: 2, sqrt: 1, overline: 1, underline: 1, hat: 1, bar: 1, vec: 1, tilde: 1, dot: 1, ddot: 1, mathrm: 1, mathbf: 1, boldsymbol: 1, bm: 1, text: 1, operatorname: 1 };

/** Whether `cell` can be put into the source without breaking the document. */
export function cellOk(cell: string): boolean {
  let depth = 0;
  let dollars = 0;
  for (let i = 0; i < cell.length; i++) {
    const c = cell[i];
    if (c === '\\') {
      if (i === cell.length - 1) return false;
      const name = /^[A-Za-z]+/.exec(cell.slice(i + 1))?.[0];
      if (!name) {
        if (cell[i + 1] === '\\' && depth === 0) return false;
        i++;
        continue;
      }
      i += name.length;
      if (name in ARGS && !hasArgs(cell.slice(i + 1), ARGS[name])) return false;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}' && --depth < 0) return false;
    else if (c === '&' && depth === 0) return false;
    else if (c === '%' || c === '#') return false;
    else if (c === '$') dollars++;
  }
  const count = (re: RegExp) => (cell.match(re) ?? []).length;
  if (count(/\\left(?![A-Za-z])/g) !== count(/\\right(?![A-Za-z])/g)) return false;
  if (count(/\\begin\{/g) !== count(/\\end\{/g)) return false;
  return depth === 0 && dollars % 2 === 0 && !/(?:^|[^\\])[\^_]\s*$/.test(cell);
}

const KNOWN = new Set(
  (
    'alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega ' +
    'Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega cdot cdots ldots vdots ddots dots times div pm mp infty partial nabla ell Re Im prime ast star circ bullet ' +
    'sin cos tan cot sec csc sinh cosh tanh exp log ln det dim ker rank max min sup inf lim quad qquad sum prod int in notin subset cup cap to mapsto leq geq le ge neq ne approx equiv sim ' +
    'langle rangle lvert rvert lVert rVert top bot perp oplus otimes dagger emptyset forall exists aleph hbar imath jmath'
  ).split(' '),
);

/** Whether `cell` ends in a command name that may still be being typed (`\\fra`). */
export function typingCommand(cell: string): boolean {
  const m = /(?:^|[^\\])(?:\\\\)*\\([A-Za-z]+)$/.exec(cell);
  return !!m && !KNOWN.has(m[1]);
}

function hasArgs(rest: string, n: number): boolean {
  let s = rest.replace(/^\s*\[[^\]]*\]/, '');
  for (; n > 0; n--) {
    s = s.trimStart();
    if (!s || s[0] === '}') return false;
    if (s[0] !== '{') {
      s = s.replace(/^(?:\\[A-Za-z]+|\\.|.)/s, '');
      continue;
    }
    let d = 0;
    let i = 0;
    for (; i < s.length; i++) {
      if (s[i] === '\\') i++;
      else if (s[i] === '{') d++;
      else if (s[i] === '}' && --d === 0) break;
    }
    if (d !== 0) return false;
    s = s.slice(i + 1);
  }
  return true;
}

/** Cells pasted from a spreadsheet, MATLAB (`[1 2; 3 4]`), CSV or LaTeX; undefined for the text
 * of a single cell. */
export function parsePaste(text: string): string[][] | undefined {
  const t = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  const m = /^\s*(?:[A-Za-z]\w*\s*=\s*)?\[([^[\]]*)\]\s*;?\s*$/.exec(t);
  let rows: string[][];
  if (m) {
    rows = m[1]
      .split(/;|\n/)
      .map((r) => r.trim())
      .filter(Boolean)
      .map((r) => r.split(r.includes(',') ? /\s*,\s*/ : /\s+/));
  } else if (/(?<!\\)&|\\\\/.test(t)) {
    const inner = findMatrix(t, t.indexOf('\\begin') >= 0 ? t.indexOf('\\begin') : 0);
    rows = inner && 'matrix' in inner ? inner.matrix.rows : (splitBody(t)?.rows ?? []);
  } else if (t.includes('\t')) rows = t.split('\n').map((r) => r.split('\t').map((c) => c.trim()));
  else if (t.includes('\n')) {
    const lines = t.split('\n').map((r) => r.trim()).filter(Boolean);
    const cut = lines.every((l) => l.includes(',')) ? /\s*,\s*/ : /\s+/;
    rows = lines.map((l) => l.split(cut));
  } else return undefined;
  rows = square(rows);
  return rows.length > 1 || rows[0].length > 1 ? rows : undefined;
}

export const transpose = (rows: readonly (readonly string[])[]): string[][] => rows[0].map((_, j) => rows.map((r) => r[j]));

const MATH_ENV = /^(?:equation|align|alignat|flalign|gather|multline|eqnarray|displaymath|math|split|aligned|gathered|cases|dmath)\*?$/;

/** Whether `offset` is in math, going by the paragraph around it. */
export function inMath(text: string, offset: number): boolean {
  const shown = visible(text).slice(0, offset);
  let from = 0;
  for (const m of shown.matchAll(/\n[ \t]*\n/g)) from = m.index;
  const s = shown.slice(from);
  let dollar = false;
  let depth = 0;
  for (const m of s.matchAll(/\\\\|\\\$|\$\$?|\\[([]|\\[)\]]|\\(begin|end)\{([^}]*)\}/g)) {
    const t = m[0];
    if (t === '\\\\' || t === '\\$') continue;
    if (t[0] === '$') dollar = !dollar;
    else if (t === '\\(' || t === '\\[') depth++;
    else if (t === '\\)' || t === '\\]') depth--;
    else if (MATH_ENV.test(m[2])) depth += m[1] === 'begin' ? 1 : -1;
  }
  return dollar || depth > 0;
}
