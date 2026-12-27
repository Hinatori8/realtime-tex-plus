// The checks before handing a document in. Pure module.
import { KEPT, LOCKED, NAMES } from './pdfJobs';
import type { PdfState } from './pdfState';
import type { Source } from './sources';
import type { LogReport } from './texLog';
import { tr } from './i18n';

export interface Place {
  file: string;
  /** 1-based. */
  line: number;
  text: string;
}

/** stop: do not hand it in. warn: look at it. info: good to know. */
export interface Finding {
  level: 'stop' | 'warn' | 'info';
  title: string;
  detail?: string;
  places: Place[];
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

export function check(q: { state: PdfState; log: LogReport; sources: readonly Source[]; words?: readonly string[]; reason?: string }): Finding[] {
  const { log, sources } = q;
  const out: Finding[] = [];
  const add = (level: Finding['level'], title: string, detail?: string, places: Place[] = []) => out.push({ level, title, detail, places });

  if (q.state === 'failed') add('stop', tr('The PDF could not be made'), failure(q.reason) ?? tr('The PDF file is from before. Fix the errors in the Problems panel first.'));
  // without a log of the PDF on disk nothing below means anything
  else if (q.state === 'other' || (log.pages === undefined && q.state !== 'missing' && q.state !== 'stale')) add('stop', tr('The PDF could not be checked'), tr('Another tool wrote it in the meantime. Check again.'));
  if (q.state === 'missing') add('stop', tr('There is no PDF yet'), tr('LaTeX did not produce a PDF. Fix the errors in the Problems panel first.'));
  if (q.state === 'stale') add('stop', tr('The PDF is older than the text'), tr('It could not be brought up to date. Fix the errors in the Problems panel first.'));
  if (q.state === 'bibliography') add('stop', tr('The bibliography is not up to date'), q.reason === NAMES ? tr('Biber could not open the document, probably because of its name. Move it to a folder and a file name of letters and digits only.') : tr('Biber or BibTeX failed. Check the .bib file.'));
  if (log.errors.length) {
    add('stop', tr('LaTeX reported {0} error(s)', log.errors.length), [...new Set(log.errors.map((e) => e.message))].slice(0, 5).join('\n'));
  }
  if (q.state === 'problems' && !log.errors.length) add('stop', tr('Page or reference numbers have not settled'), tr('They changed with every compile, so some may be wrong. Check again; if it stays, look for a reference that moves its own page.'));
  if (log.undefinedRefs.length) {
    add('warn', tr('{0} reference(s) print as ??', log.undefinedRefs.length), tr('No \\label with this name exists in the document.'), log.undefinedRefs.flatMap((k) => find(sources, k, REF)));
  }
  if (log.undefinedCites.length) {
    add('warn', tr('{0} citation(s) are not in the bibliography', log.undefinedCites.length), tr('Check the key in the .bib file.'), log.undefinedCites.flatMap((k) => find(sources, k, CITE)));
  }
  if (log.missingChars.length) {
    add('warn', tr('Characters are missing in the PDF: {0}', log.missingChars.slice(0, 12).join(' ')), tr('The font has no glyph for them, so they are left out.'), log.missingChars.slice(0, 5).flatMap((c) => lines(sources, (s) => s.includes(c), 3)));
  }
  if (log.duplicateLabels.length) {
    add('warn', tr('{0} label(s) are defined twice', log.duplicateLabels.length), tr('References to them may show the wrong number.'), log.duplicateLabels.flatMap((k) => lines(sources, (s) => s.includes(`\\label{${k}}`), 4)));
  }
  const words = q.words ?? LEFTOVERS;
  const left = lines(sources, (s) => hasWord(s, words), 20);
  if (left.length) add('warn', tr('{0} line(s) look like notes left behind', left.length), tr('They are printed in the PDF.'), left);
  const wide = log.overfull.filter((o) => o.pt >= OVERFULL_PT);
  if (wide.length) {
    const max = Math.max(...wide.map((o) => o.pt));
    add('warn', tr('{0} line(s) run into the margin', wide.length), tr('The widest by {0} mm.', (max * 0.3515).toFixed(1)));
  }
  const notes = sources.flatMap((s) => s.text.split('\n').flatMap((l, i) => (hasWord(l, words) && !hasWord(s.shown.split('\n')[i] ?? '', words) ? [{ file: s.file, line: i + 1, text: l.trim() }] : [])));
  if (notes.length) add('info', tr('{0} note(s) to yourself in comments', notes.length), tr('They are not printed.'), notes.slice(0, 20));
  return out;
}

export type Verdict = 'stop' | 'look' | 'ready';
export const verdict = (f: readonly Finding[]): Verdict => (f.some((x) => x.level === 'stop') ? 'stop' : f.some((x) => x.level === 'warn') ? 'look' : 'ready');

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
