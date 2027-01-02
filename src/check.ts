// The checks before handing a document in. Pure module.
import * as path from 'path';
import { memoIn } from './memo';
import { KEPT, LOCKED, NAMES } from './pdfJobs';
import type { PdfState } from './pdfState';
import type { Source } from './sources';
import { cut, mm, overfullSpot, spotAt, words as boxWords } from './logPlaces';
import type { LogReport } from './texLog';
import { tr } from './i18n';

export interface Place {
  file: string;
  /** 1-based. */
  line: number;
  /** The last line, when it is one of several. */
  end?: number;
  text: string;
  /** What is to know about this place. */
  note?: string;
  /** For places the user may exclude from the check. */
  id?: string;
}

/** stop: do not hand it in. warn: look at it. info: good to know. */
export interface Finding {
  level: 'stop' | 'warn' | 'info';
  title: string;
  detail?: string;
  places: Place[];
  /** The places the user excluded. */
  excluded?: boolean;
}

export const LEFTOVERS = ['TODO', 'FIXME', 'XXX', 'TBD', '要記入', '要確認', '要修正', '要追記', '未記入', 'あとで書く', '後で書く', '仮置き', 'ダミー', '???', '？？？', '○○○', 'Lorem ipsum', 'ドレミファ', 'テストテスト', 'あああ', 'asdf'];

/** Overfull lines from this many pt on are visible in the margin. */
const OVERFULL_PT = 10;

/** Why there is no new PDF. */
export function failure(reason: string | undefined): string | undefined {
  if (reason === LOCKED) return tr('Another program has the PDF open. Close it there, then check again.');
  if (reason === KEPT) return tr('LaTeX reported errors here, so the PDF another tool made of the same text was left as it is.');
  return reason || undefined;
}

export function check(q: { state: PdfState; log: LogReport; sources: readonly Source[]; words?: readonly string[]; reason?: string; excluded?: readonly string[] }): Finding[] {
  const { log } = q;
  // chapters left out by \includeonly are not in the PDF: that they are missing is all there is to say
  const sources = q.sources.filter((s) => !s.out);
  const out: Finding[] = [];
  const add = (level: Finding['level'], title: string, detail?: string, places: Place[] = []) => out.push({ level, title, detail, places });

  /** Where keys are used. With a command of the user's own around one, only LaTeX can tell. */
  const missing = (keys: readonly string[], detail: string, re: RegExp): [string, Place[]] => {
    const nowhere: string[] = [];
    const places = keys.flatMap((k) => {
      const found = find(sources, k, re);
      const at = found.length ? found : same(log.spots.filter((s) => s.key === k).flatMap((s) => spotAt(sources, s.file, s.line) ?? [])).slice(0, 5);
      // LaTeX does not always name it
      if (!at.length && k !== '?') nowhere.push(k);
      return at.map((p) => ({ ...p, note: k }));
    });
    return [nowhere.length ? `${detail}\n${tr('Not found in the source: {0}', nowhere.slice(0, 10).join(', '))}` : detail, places];
  };

  if (q.state === 'failed') add('stop', tr('The PDF could not be made'), failure(q.reason) ?? tr('The PDF file is from before. Fix the errors in the Problems panel first.'));
  // without a log of the PDF on disk nothing below means anything
  else if (q.state === 'other' || (log.pages === undefined && q.state !== 'missing' && q.state !== 'stale')) add('stop', tr('The PDF could not be checked'), tr('Another tool wrote it in the meantime. Check again.'));
  if (q.state === 'missing') add('stop', tr('There is no PDF yet'), tr('LaTeX did not produce a PDF. Fix the errors in the Problems panel first.'));
  if (q.state === 'stale') add('stop', tr('The PDF is older than the text'), tr('It could not be brought up to date. Fix the errors in the Problems panel first.'));
  if (q.state === 'bibliography') add('stop', tr('The bibliography is not up to date'), q.reason === NAMES ? tr('Biber could not open the document, probably because of its name. Move it to a folder and a file name of letters and digits only.') : tr('Biber or BibTeX failed. Check the .bib file.'));
  if (log.errors.length) {
    add('stop', tr('LaTeX reported {0} error(s)', log.errors.length), [...new Set(log.errors.map((e) => e.message))].slice(0, 5).join('\n'), same(log.errors.flatMap((e) => spotAt(sources, e.file, e.line) ?? [])).slice(0, 5));
  }
  if (q.state === 'problems' && !log.errors.length) add('stop', tr('Page or reference numbers have not settled'), tr('They changed with every compile, so some may be wrong. Check again; if it stays, look for a reference that moves its own page.'));
  if (log.undefinedRefs.length) {
    add('warn', tr('{0} reference(s) print as ??', log.undefinedRefs.length), ...missing(log.undefinedRefs, tr('No \\label with this name exists in the document.'), REF));
  }
  if (log.undefinedCites.length) {
    add('warn', tr('{0} citation(s) are not in the bibliography', log.undefinedCites.length), ...missing(log.undefinedCites, tr('Check the key in the .bib file.'), CITE));
  }
  if (log.missingChars.length) {
    add('warn', tr('Characters are missing in the PDF: {0}', log.missingChars.slice(0, 12).join(' ')), tr('The font has no glyph for them, so they are left out.'), log.missingChars.slice(0, 5).flatMap((c) => lines(sources, (s) => s.includes(c), 3)));
  }
  if (log.duplicateLabels.length) {
    add('warn', tr('{0} label(s) are defined twice', log.duplicateLabels.length), tr('References to them may show the wrong number.'), log.duplicateLabels.flatMap((k) => lines(sources, (s) => s.includes(`\\label{${k}}`), 4)));
  }
  const words = q.words ?? LEFTOVERS;
  const own = remarks(sources, words);
  const skip = new Set(q.excluded);
  const open = (kind: Remark) => own[kind].filter((p) => !skip.has(p.id!));
  const list = (level: Finding['level'], places: Place[], title: string, detail: string) => {
    if (places.length) add(level, tr(title, places.length), places.length > MAX_PLACES ? `${tr(detail)}\n${tr('The first {0} are shown.', MAX_PLACES)}` : tr(detail), places.slice(0, MAX_PLACES));
  };
  list('warn', open('memo'), '{0} note(s) are still open', 'Delete the note once it is done, or exclude it with ×.');
  list('warn', open('left'), '{0} line(s) look like notes left behind', 'They are printed in the PDF.');
  list('warn', open('input'), '{0} input(s) are commented out', 'The file, figure or bibliography of these lines is not read in. Exclude those you mean to leave out with ×.');
  const left = sources.find((s) => s.only)?.only?.left ?? [];
  if (open('only').length) add('warn', tr('{0} chapter(s) are left out by \\includeonly', left.length), `${left.slice(0, 20).join(', ')}${left.length > 20 ? ', …' : ''}\n${tr('They are not in the PDF. If that is what you want, exclude the line with ×.')}`, open('only'));
  const wide = log.overfull.filter((o) => o.pt >= OVERFULL_PT);
  if (wide.length) {
    const max = Math.max(...wide.map((o) => o.pt));
    const places: Place[] = [];
    const lost: string[] = [];
    for (const o of wide) {
      const at = overfullSpot(sources, o);
      if (at) places.push({ ...at, note: mm(o.pt) });
      else lost.push(cut(boxWords(o.text ?? '').join(' ')).slice(0, 60));
    }
    const detail = [tr('The widest by {0} mm.', (max * 0.3515).toFixed(1))];
    if (lost.length) detail.push(tr('LaTeX does not say where {0} of them are.', lost.length), ...lost.filter(Boolean).slice(0, 5).map((t) => tr('Printed there: {0}', t)));
    if (places.length > MAX_PLACES) detail.push(tr('The first {0} are shown.', MAX_PLACES));
    add('warn', tr('{0} line(s) run into the margin', wide.length), detail.join('\n'), places.slice(0, MAX_PLACES));
  }
  list('info', open('note'), '{0} note(s) to yourself in comments', 'They are not printed.');
  const gone = Object.values(own).flatMap((all) => all.filter((p) => skip.has(p.id!)));
  if (gone.length) out.push({ level: 'info', title: tr('{0} line(s) are excluded from the check', gone.length), places: gone, excluded: true });
  return out;
}

const MAX_PLACES = 50;
/** memo: see memo.ts. left: printed. input: a commented-out \input and the like.
 * only: an \includeonly that leaves chapters out. note: TODO in a comment. */
type Remark = 'memo' | 'left' | 'input' | 'only' | 'note';

/** Commands whose content is missing from the PDF once they are commented out. */
const READS = /\\(?:input|include|subfile|subfileinclude|(?:sub)?(?:import|includefrom|inputfrom)|includegraphics|includepdf|lstinputlisting|inputminted|verbatiminput|VerbatimInput|bibliography|addbibresource|printbibliography)(?![A-Za-z])/;

/** What the user wrote and may have forgotten. Each place has an id that stays when lines move. */
function remarks(sources: readonly Source[], words: readonly string[]): Record<Remark, Place[]> {
  const out: Record<Remark, Place[]> = { memo: [], left: [], input: [], only: [], note: [] };
  const dir = sources.length ? path.dirname(sources[0].file) : '';
  for (const s of sources) {
    const same = new Map<string, Place[]>();
    const put = (kind: Remark, line: number, text: string, about = text) => {
      const p: Place = { file: s.file, line: line + 1, text: text.slice(0, 120) };
      const k = JSON.stringify([kind, path.relative(dir, s.file).replace(/\\/g, '/'), about]);
      same.set(k, [...(same.get(k) ?? []), p]);
      out[kind].push(p);
    };
    const shown = s.shown.split('\n');
    s.text.split('\n').forEach((raw, i) => {
      const seen = shown[i] ?? '';
      const printed = hasWord(seen, words);
      if (printed) put('left', i, raw.trim());
      if (raw === seen) return;
      const memo = memoIn(raw, seen);
      if (memo) put('memo', i, memo.text || raw.trim());
      else if (READS.test(hidden(raw, seen))) put('input', i, raw.trim());
      else if (!printed && hasWord(raw, words)) put('note', i, raw.trim());
    });
    // excluded for these chapters only: when another one is left out, it is shown again
    if (s.only) put('only', s.only.line - 1, s.only.text, s.only.left.join());
    // equal lines are told apart by their order and number: once one comes or goes, all are
    // shown again, so that excluding one never hides another
    for (const [k, places] of same) places.forEach((p, i) => (p.id = `${k}${i + 1}/${places.length}`));
  }
  return out;
}

/** What TeX skips of a line. */
const hidden = (raw: string, seen: string): string => Array.from({ length: raw.length }, (_, i) => (raw[i] === seen[i] ? ' ' : raw[i])).join('');

export type Verdict = 'stop' | 'look' | 'ready';
export const verdict = (f: readonly Finding[]): Verdict => (f.some((x) => x.level === 'stop') ? 'stop' : f.some((x) => x.level === 'warn') ? 'look' : 'ready');

/** Each place once. */
const same = (places: Place[]): Place[] => places.filter((p, i) => places.findIndex((x) => x.file === p.file && x.line === p.line) === i);

const REF = /\\(?:[a-zA-Z]*ref|cref|Cref|hyperref)\*?\s*(?:\[[^\]]*\])?\{([^}]*)\}/g;
const CITE = /\\[a-zA-Z]*cite[a-zA-Z]*\*?\s*(?:\[[^\]]*\]){0,2}\{([^}]*)\}/g;

function find(sources: readonly Source[], key: string, re: RegExp): Place[] {
  return lines(sources, (s) => [...s.matchAll(re)].some((m) => m[1].split(',').some((k) => k.trim() === key)), 5);
}

function lines(sources: readonly Source[], test: (line: string) => boolean, max: number): Place[] {
  const out: Place[] = [];
  for (const s of sources) {
    s.shown.split('\n').forEach((l, i) => {
      if (out.length < max && test(l)) out.push({ file: s.file, line: i + 1, text: l.trim().slice(0, 120) });
    });
  }
  return out;
}

/** Latin words count as whole words only (not the TODO of \mastodon). */
function hasWord(line: string, words: readonly string[]): boolean {
  return words.some((w) => {
    if (!w) return false;
    if (!/^[A-Za-z ]+$/.test(w)) return line.includes(w);
    return new RegExp(`(?<![A-Za-z\\\\])${w}(?![A-Za-z])`).test(line);
  });
}
