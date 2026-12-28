// Which files a document is made of. Pure module.
import * as path from 'path';
import { visible } from './visible';

export interface Source {
  file: string;
  text: string;
  /** See `visible`. */
  shown: string;
}

const INPUT = /\\(?:input|include|subfile|subfileinclude|(sub)?(?:import|includefrom|inputfrom)\*?\s*\{([^}]*)\})\s*(?:\{([^}]*)\}|([^\s{}\\]+))/g;

/** The main file and the files it reads with \input and the like, in reading order. */
export async function readSources(main: string, read: (file: string) => Promise<string | undefined>): Promise<Source[]> {
  const out: Source[] = [];
  const seen = new Set<string>();
  /** Whether there is such a file. */
  const visit = async (file: string, base: string): Promise<boolean> => {
    if (seen.has(file)) return true;
    if (seen.size > 500) return false;
    const text = await read(file);
    if (text === undefined) return false;
    seen.add(file);
    const shown = visible(text);
    out.push({ file, text, shown });
    for (const m of shown.matchAll(INPUT)) {
      const name = (m[3] ?? m[4]).trim();
      if (!name || /[\\#]/.test(name + (m[2] ?? ''))) continue;
      // \import and \subimport change the folder names are read from
      const dir = m[2] === undefined ? base : path.resolve(m[1] ? path.dirname(file) : base, m[2].trim());
      const full = path.resolve(dir, name);
      // TeX tries name.tex first, also for \input{chap.01}
      if (/\.tex$/i.test(name)) await visit(full, dir);
      else if (!(await visit(`${full}.tex`, dir)) && /\.\w+$/.test(name)) await visit(full, dir);
    }
    return true;
  };
  await visit(main, path.dirname(main));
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
