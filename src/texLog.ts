// What a finished LaTeX run says about the document, from its log. Pure module.

export interface LogReport {
  errors: { message: string; line?: number }[];
  /** Keys that print as ?? or in bold. */
  undefinedRefs: string[];
  undefinedCites: string[];
  duplicateLabels: string[];
  /** Characters no font of the document has: they are missing in the PDF. */
  missingChars: string[];
  /** Text running out of the margin, in pt. */
  overfull: { pt: number; line?: number }[];
  pages?: number;
}

export function parseLog(log: string): LogReport {
  const r: LogReport = { errors: [], undefinedRefs: [], undefinedCites: [], duplicateLabels: [], missingChars: [], overfull: [] };
  const lines = log.split(/\r?\n/);
  const add = (list: string[], v: string) => void (list.includes(v) || list.push(v));
  lines.forEach((l, i) => {
    let m: RegExpExecArray | null;
    if ((m = /^(?:LaTeX|Package \w+) Warning: Reference [`']([^']*)' on page .* undefined/.exec(l))) add(r.undefinedRefs, m[1]);
    else if ((m = /^(?:LaTeX|Package \w+) Warning: Citation [`']([^']*)' (?:on page .* )?(?:on input line \d+ )?undefined/.exec(l))) add(r.undefinedCites, m[1]);
    else if ((m = /^LaTeX Warning: Label [`']([^']*)' multiply defined/.exec(l))) add(r.duplicateLabels, m[1]);
    else if ((m = /^Missing character: There is no (\S+)/.exec(l))) add(r.missingChars, m[1]);
    else if ((m = /^Overfull \\hbox \(([\d.]+)pt too wide\)(?:.*?lines? (\d+))?/.exec(l))) r.overfull.push({ pt: Number(m[1]), line: m[2] ? Number(m[2]) : undefined });
    else if ((m = /^Output written on .*\((\d+) pages?/.exec(l))) r.pages = Number(m[1]);
    else if (l.startsWith('! ')) r.errors.push({ message: l.slice(2), line: lineAfter(lines, i) });
    else if ((m = /^(?:\.\/|\/|[A-Za-z]:[\\/])?[^:\n]*\.\w+:(\d+): (.+)/.exec(l)) && !/Fatal error occurred/.test(l)) r.errors.push({ message: m[2], line: Number(m[1]) });
  });
  // said in words this does not know: still something prints as ?
  if (!r.undefinedRefs.length && !r.undefinedCites.length) {
    if (/There were undefined references/.test(log)) r.undefinedRefs.push('?');
    if (/There were undefined citations/.test(log)) r.undefinedCites.push('?');
  }
  return r;
}

function lineAfter(lines: readonly string[], i: number): number | undefined {
  for (let j = i + 1; j < Math.min(lines.length, i + 12); j++) {
    const m = /^l\.(\d+) /.exec(lines[j]);
    if (m) return Number(m[1]);
  }
  return undefined;
}

/** Things a reader of the PDF would see as mistakes, though LaTeX calls them warnings. */
export const flaws = (r: LogReport): number => r.undefinedRefs.length + r.undefinedCites.length + r.missingChars.length;
