// Which files a document is made of. Pure module.
import * as path from 'path';
import { visible } from './visible';

export interface Source {
  file: string;
  text: string;
  /** See `visible`. */
  shown: string;
  /** Not in the PDF: only read by chapters that \includeonly leaves out. Such files stay in the
   * list, since whether a PDF is current must not hang on how \includeonly was understood. */
  out?: boolean;
  /** The \includeonly of this file, when it leaves chapters out. */
  only?: { line: number; text: string; left: string[] };
}

const INPUT = /\\(?:(input|include|subfile|subfileinclude)(?![A-Za-z])|(sub)?(?:import|includefrom|inputfrom)\*?\s*\{([^}]*)\})\s*(?:\{([^}]*)\}|([^\s{}\\]+))/g;
const ONLY = /\\includeonly\s*\{([^{}]*)\}/g;
const chapter = (name: string): string => name.replace(/\s+/g, '').replace(/^\.\//, '').replace(/\.tex$/i, '').toLowerCase();

/** The main file and the files it reads with \input and the like, in reading order. */
export async function readSources(main: string, read: (file: string) => Promise<string | undefined>): Promise<Source[]> {
  const out: Source[] = [];
  const seen = new Map<string, Source>();
  const reads: { from: Source; to: Source; chapter?: string }[] = [];
  let only: { in: Source; line: number; text: string; names: string[] } | undefined;
  /** The file, if there is one. `preamble`: it is read before \begin{document}. */
  const visit = async (file: string, base: string, preamble: boolean): Promise<Source | undefined> => {
    const known = seen.get(file);
    if (known) return known;
    if (seen.size > 500) return undefined;
    const text = await read(file);
    if (text === undefined) return undefined;
    const shown = visible(text);
    const source: Source = { file, text, shown };
    seen.set(file, source);
    out.push(source);
    const begin = /\\begin\s*\{document\}/.exec(shown)?.index ?? shown.length;
    // \includeonly works in the preamble only, and the last one counts
    if (preamble) {
      for (const m of shown.slice(0, begin).matchAll(ONLY)) {
        only = /[\\#]/.test(m[1]) ? undefined : { in: source, line: shown.slice(0, m.index).split('\n').length, text: m[0].replace(/\s+/g, ' '), names: m[1].split(',').map(chapter) };
      }
    }
    for (const m of shown.matchAll(INPUT)) {
      const name = (m[4] ?? m[5]).trim();
      if (!name || /[\\#]/.test(name + (m[3] ?? ''))) continue;
      // \import and \subimport change the folder names are read from
      const dir = m[3] === undefined ? base : path.resolve(m[2] ? path.dirname(file) : base, m[3].trim());
      const full = path.resolve(dir, name);
      const go = (f: string) => visit(f, dir, preamble && m.index < begin);
      // TeX tries name.tex first, also for \input{chap.01}
      const to = /\.tex$/i.test(name) ? await go(full) : ((await go(`${full}.tex`)) ?? (/\.\w+$/.test(name) ? await go(full) : undefined));
      if (to) reads.push({ from: source, to, chapter: m[1] === 'include' ? name : undefined });
    }
    return source;
  };
  const first = await visit(main, path.dirname(main), true);
  if (!first || !only) return out;
  const { names, in: where, line, text } = only;
  const leaves = (r: { chapter?: string }) => r.chapter !== undefined && !names.includes(chapter(r.chapter));
  const inPdf = new Set([first]);
  // a Set also goes through what is added on the way
  for (const s of inPdf) for (const r of reads) if (r.from === s && !leaves(r)) inPdf.add(r.to);
  for (const s of out) if (!inPdf.has(s)) s.out = true;
  const left = [...new Set(reads.filter((r) => inPdf.has(r.from) && r.to.out).map((r) => r.chapter!))];
  if (left.length) where.only = { line, text, left };
  return out;
}

/** One spelling for names that look the same: macOS may give ポ as ホ and ゜. */
export const nfc = (s: string): string => s.normalize('NFC');

/** A path as a key: macOS and Windows take capitals and small letters for the same, and so does
 * TeX Live everywhere when it looks for a file. */
export const key = (file: string): string => nfc(file).toLowerCase();

/** Extensions LaTeX lets one leave out. */
const IMPLIED = /\.(?:tex|bib|png|jpe?g|pdf|eps|svg|mps)$/i;

/** The files of `files` that may take part in the document. A file is left out only when its
 * name is nowhere in the typeset text: missing one would call an old PDF current. */
export function relevant(files: readonly string[], sources: readonly Source[]): string[] {
  const own = new Set(sources.map((s) => key(s.file)));
  const text = nfc(sources.map((s) => s.shown).join('\n'));
  // names put together by macros, arguments or loops cannot be read off the text
  const open = !sources.length || /\\foreach(?![A-Za-z])|\\(?:input|include|includegraphics|includepdf|import|subimport|lstinputlisting|inputminted|verbatiminput)\*?\s*(?:\[[^\]]*\]\s*)?(?:\{[^{}]*\}\s*)?\{[^{}]*[\\#]/.test(text);
  const all = text.toLowerCase();
  return files.filter((f) => {
    if (own.has(key(f)) || /\.(?:sty|cls|bst)$/i.test(f)) return true;
    const base = key(path.basename(f));
    if (IMPLIED.test(base)) return open || all.includes(base.replace(/\.[^.]*$/, ''));
    return all.includes(base);
  });
}

/** Paths above the main file's folder that the text names, with the extensions left out tried. */
export function outside(sources: readonly Source[], dir: string): string[] {
  const out = new Set<string>();
  for (const s of sources) {
    for (const m of s.shown.matchAll(/\{([^{}]*)\}/g)) {
      for (const part of m[1].split(',')) {
        const name = part.trim();
        if (!(/^\.\.[\\/]/.test(name) || path.isAbsolute(name)) || /[\\#]/.test(name.replace(/^\.\.\\/, ''))) continue;
        const full = path.resolve(dir, name);
        out.add(full);
        for (const ext of ['tex', 'bib', 'sty', 'pdf', 'png', 'jpg', 'jpeg', 'eps', 'svg']) out.add(`${full}.${ext}`);
      }
    }
  }
  return [...out];
}
