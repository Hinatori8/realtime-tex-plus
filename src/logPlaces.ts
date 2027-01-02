// Where in the source a finished LaTeX run found something, from what its log says. Pure module.
import * as path from 'path';
import { tr } from './i18n';
import { key, type Source } from './sources';
import type { Overfull } from './texLog';

export interface Spot {
  file: string;
  /** 1-based. */
  line: number;
  /** The last line, when LaTeX names several and the text does not tell which one. */
  end?: number;
  text: string;
}

const slashes = (f: string) => key(f.replace(/\\/g, '/'));
export const cut = (s: string): string => s.replace(/\s+/g, ' ').trim().slice(0, 120);

/** The source a log means by `name`, such as ./ch/1.tex. */
export function sourceOf(sources: readonly Source[], name: string | undefined): Source | undefined {
  if (!name) return undefined;
  const p = slashes(name).replace(/^(?:\.\/)+/, '');
  const found = sources.filter((s) => slashes(s.file) === p || slashes(s.file).endsWith(`/${p}`));
  if (found.length < 2) return found[0];
  const at = slashes(path.resolve(path.dirname(sources[0].file), p));
  return found.find((s) => slashes(s.file) === at);
}

/** A line the log gives for a message. */
export function spotAt(sources: readonly Source[], file: string | undefined, line: number | undefined): Spot | undefined {
  const s = sourceOf(sources, file) ?? (!file && sources.length === 1 ? sources[0] : undefined);
  const text = line === undefined ? undefined : s?.shown.split('\n')[line - 1];
  return s && text !== undefined ? { file: s.file, line: line!, text: cut(text) } : undefined;
}

/** Commands that print what LaTeX or Biber wrote to a file of its own. */
const MADE: Record<string, RegExp> = {
  toc: /\\tableofcontents(?![A-Za-z])/,
  lof: /\\listoffigures(?![A-Za-z])/,
  lot: /\\listoftables(?![A-Za-z])/,
  bbl: /\\(?:printbibliography|bibliography)(?![A-Za-z])/,
};
const PRINTS = new RegExp(Object.values(MADE).map((r) => r.source).join('|'));

const CJK = '\\u3000-\\u30ff\\u3400-\\u9fff\\uf900-\\ufaff\\uff00-\\uffef';

/** The words of a box as the log shows it: `\JY3/mc/m/n/10 以 |下 |の \TU/lmr/m/n/10 foo []`.
 * Each run of one font is a string of its own. */
export function words(box: string): string[] {
  return box
    .split(/\[\]|\\[A-Za-z0-9]+\/\S*/)
    .map((run) => run.replace(new RegExp(`(?<=[${CJK}]) ?\\|(?=[${CJK}])`, 'g'), '').replace(/\|/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** The last words of the box that are in `text` exactly once: what sticks out is at the end of a
 * line. `to` is where the source goes on with what the box shows after them. */
function anchor(text: string, runs: readonly string[]): { from: number; to: number } | undefined {
  const parts = runs.flatMap((r) => r.match(new RegExp(`[${CJK}]+|[^\\s${CJK}]+`, 'g')) ?? []);
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i].slice(-40);
    if (new RegExp(`^[${CJK}]`).test(part) ? part.length < 3 : !/[A-Za-z0-9]{2}/.test(part) || part.length < 4) continue;
    // hyphens may be places to break the word, and \_ prints as _
    const re = new RegExp([...part].map((c) => (c === '-' ? '-?' : `\\\\?${c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}`)).join('\\n?'), 'g');
    const found = [...text.matchAll(re)];
    if (found.length !== 1) continue;
    const from = found[0].index;
    return { from, to: i === parts.length - 1 && runs.at(-1)!.endsWith(parts[i]) ? from : from + found[0][0].length };
  }
  return undefined;
}

/** The place of a line that runs into the margin. */
export function overfullSpot(sources: readonly Source[], o: Overfull): Spot | undefined {
  const runs = words(o.text ?? '');
  const made = MADE[/\.(\w+)$/.exec(o.file ?? '')?.[1].toLowerCase() ?? ''];
  if (made) {
    for (const s of sources) {
      const i = s.shown.split('\n').findIndex((l) => made.test(l));
      if (i >= 0) return { file: s.file, line: i + 1, text: cut(runs.join(' ')) };
    }
    return undefined;
  }
  if (o.line === undefined) return undefined;
  const s = sourceOf(sources, o.file);
  // the file is known only from the brackets of the log, which a stray one can upset: then the
  // words must be in the lines it names
  if (!s) {
    if (o.file) return undefined; // a package
    const all = sources.map((x) => inLines(x, o, runs)).filter((x) => x?.sure);
    return all.length === 1 ? all[0]!.spot : undefined;
  }
  return inLines(s, o, runs)?.spot;
}

/** From the word at `from` to the end of the line of `to`. */
function excerpt(text: string, from: number, to: number): string {
  const line = text.lastIndexOf('\n', from - 1) + 1;
  const word = from - new RegExp(`[^\\s${CJK}]*$`).exec(text.slice(line, from))![0].length;
  const end = text.indexOf('\n', to);
  return (text.slice(line, word).trim() ? '…' : '') + cut(text.slice(word, end < 0 ? undefined : end));
}

function inLines(s: Source, o: Overfull, runs: readonly string[]): { spot: Spot; sure: boolean } | undefined {
  const lines = s.shown.split('\n');
  if (o.line! > lines.length) return undefined;
  let a = o.line! - 1;
  let b = Math.min((o.end ?? o.line!) - 1, lines.length - 1);
  // a paragraph ends at the empty line after it
  while (b > a && !lines[b].trim()) b--;
  while (a < b && !lines[a].trim()) a++;
  if (a === b) a = opening(lines, a);
  const within = (from: number): Spot | undefined => {
    const text = lines.slice(from, b + 1).join('\n');
    const at = anchor(text, runs);
    if (!at) return undefined;
    const next = text.slice(at.to).search(/\S/);
    const to = at.to + Math.max(0, next);
    return { file: s.file, line: from + text.slice(0, to).split('\n').length, text: excerpt(text, at.from, to) };
  };
  // headings and captions are reported at the line after them
  const spot = within(a) ?? within(Math.max(0, a - 5));
  if (spot) return { spot, sure: true };
  const text = a === b && PRINTS.test(lines[a]) ? runs.join(' ') : lines.slice(a, b + 1).join(' ');
  return { spot: { file: s.file, line: a + 1, ...(b > a ? { end: b + 1 } : {}), text: cut(text) }, sure: false };
}

/** Displays and verbatim text are reported at the line that ends them: the line they begin at. */
function opening(lines: readonly string[], end: number): number {
  const env = /\\end\s*\{([^}]*)\}/.exec(lines[end])?.[1];
  if (env === undefined && !/\\\]/.test(lines[end])) return end;
  let depth = 0;
  for (let i = end; i >= 0; i--) {
    for (const m of [...lines[i].matchAll(/\\(begin|end)\s*\{([^}]*)\}|\\([[\]])/g)].reverse()) {
      if (env === undefined ? !m[3] : m[2] !== env) continue;
      depth += m[1] === 'end' || m[3] === ']' ? 1 : -1;
      if (depth === 0) return i;
    }
  }
  return end;
}

export const mm = (pt: number): string => tr('{0} mm', (pt * 0.3515).toFixed(1));
