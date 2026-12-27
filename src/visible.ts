// What of a LaTeX source TeX typesets. Pure module without node imports (also used in webviews).

const VERBATIM = 'verbatim|Verbatim|lstlisting|minted|alltt';

/** `text` with everything TeX skips (comments, comment environments, \iffalse…\fi, the text
 * after \end{document}) blanked out. Offsets and lines stay as they are. */
export function visible(text: string): string {
  const out: string[] = [];
  let skipTo: RegExp | undefined; // inside something skipped, up to and including this
  let verbatim: string | undefined;
  let ended = false;
  for (const line of text.split('\n')) {
    let s = line;
    if (ended) {
      out.push(blank(s));
      continue;
    }
    let head = '';
    for (;;) {
      if (skipTo) {
        const m = skipTo.exec(s);
        if (!m) {
          head += blank(s);
          s = '';
          break;
        }
        const end = m.index + m[0].length;
        head += blank(s.slice(0, end));
        s = s.slice(end);
        skipTo = undefined;
        continue;
      }
      if (verbatim) {
        const i = s.indexOf(`\\end{${verbatim}}`);
        if (i < 0) {
          head += s;
          s = '';
          break;
        }
        const end = i + verbatim.length + 6;
        head += s.slice(0, end);
        s = s.slice(end);
        verbatim = undefined;
        continue;
      }
      const cut = commentAt(s);
      const code = cut < 0 ? s : s.slice(0, cut);
      const m = new RegExp(`\\\\begin\\s*\\{comment\\}|\\\\iffalse(?![A-Za-z])|\\\\begin\\{(${VERBATIM})\\}|\\\\end\\s*\\{document\\}`).exec(code);
      if (!m) {
        head += code + blank(s.slice(code.length));
        s = '';
        break;
      }
      if (m[1]) {
        head += s.slice(0, m.index + m[0].length);
        verbatim = m[1];
      } else if (m[0].startsWith('\\end')) {
        head += s.slice(0, m.index + m[0].length) + blank(s.slice(m.index + m[0].length));
        s = '';
        ended = true;
        break;
      } else {
        head += s.slice(0, m.index) + blank(m[0]);
        skipTo = m[0].startsWith('\\iffalse') ? /\\(?:fi|else)(?![A-Za-z])/ : /\\end\s*\{comment\}/;
      }
      s = s.slice(m.index + m[0].length);
    }
    out.push(head + s);
  }
  return out.join('\n');
}

const blank = (s: string) => s.replace(/[^\r]/g, ' ');

/** Where the comment of `line` starts, or -1. */
function commentAt(line: string): number {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') i++;
    else if (line[i] === '%') return i;
  }
  return -1;
}
