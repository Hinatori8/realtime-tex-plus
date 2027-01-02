// What a finished LaTeX run says about the document, from its log. Pure module.

/** A line of text running out of the margin. */
export interface Overfull {
  pt: number;
  line?: number;
  /** The last line, for a paragraph. */
  end?: number;
  /** The file being read, as the log spells it. */
  file?: string;
  /** What is printed there, in the spelling of the log. */
  text?: string;
}

export interface LogReport {
  errors: { message: string; line?: number; file?: string }[];
  /** Keys that print as ?? or in bold. */
  undefinedRefs: string[];
  undefinedCites: string[];
  duplicateLabels: string[];
  /** Characters no font of the document has: they are missing in the PDF. */
  missingChars: string[];
  /** Text running out of the margin, in pt. */
  overfull: Overfull[];
  /** Where the references and citations without a target are. */
  spots: { key: string; file?: string; line: number }[];
  pages?: number;
}

/** ./ch/1.tex:5: Missing $ inserted. */
const ERROR = /^((?:\.\/|\/|[A-Za-z]:[\\/])?[^:\n]*\.\w+):(\d+): (.+)/;
/** The name after the bracket that opens a file. */
const FILE = /(?:[^()]|\([^()]*\))*?\.[A-Za-z]\w*(?=[\s()]|$)/y;

/** A message that quotes the document in the lines after it. */
const starts = (l: string): boolean => /^(?:(?:Over|Under)full \\[hv]box|! |Runaway )/.test(l) || ERROR.test(l);

export function parseLog(log: string): LogReport {
  const r: LogReport = { errors: [], undefinedRefs: [], undefinedCites: [], duplicateLabels: [], missingChars: [], overfull: [], spots: [] };
  const lines = log.split(/\r?\n/);
  const add = (list: string[], v: string) => void (list.includes(v) || list.push(v));
  // "(./ch/1.tex" opens a file and ")" closes it; other brackets are kept too, so that they pair
  const open: (string | undefined)[] = [];
  const scan = (l: string) => {
    for (let i = 0; i < l.length; i++) {
      if (l[i] === ')') open.pop();
      if (l[i] !== '(') continue;
      FILE.lastIndex = i + 1;
      const name = FILE.exec(l)?.[0];
      open.push(name);
      i += name?.length ?? 0;
    }
  };
  /** Text of the document follows, up to an empty line; its brackets mean nothing. */
  let quoted = false;
  let context = 0;
  lines.forEach((l, i) => {
    let m: RegExpExecArray | null;
    if (!l.trim()) quoted = false;
    // the line of an error is shown in two halves
    if (/^l\.\d+ /.test(l)) context = 2;
    const source = context-- > 0;
    if (starts(l)) quoted = true;
    if (!quoted && !source && !/^(?:\*\*|Missing character|(?:LaTeX|Package \w+) Warning: (?:\w+ reference|Reference|Citation|Label) )/.test(l)) scan(l);
    const file = open.filter((f) => f !== undefined).pop();
    const here = file === undefined ? {} : { file };
    const spot = (key: string) => {
      const line = /on input line (\d+)/.exec(l)?.[1];
      if (line) r.spots.push({ key, line: Number(line), ...here });
    };
    if ((m = /^(?:LaTeX|Package \w+) Warning: (?:Hyper r|R)eference [`']([^']*)' on page .* undefined/.exec(l))) {
      add(r.undefinedRefs, m[1]);
      spot(m[1]);
    }
    else if ((m = /^(?:LaTeX|Package \w+) Warning: Citation [`']([^']*)' (?:on page .* )?(?:on input line \d+ )?undefined/.exec(l))) {
      add(r.undefinedCites, m[1]);
      spot(m[1]);
    }
    else if ((m = /^LaTeX Warning: Label [`']([^']*)' multiply defined/.exec(l))) add(r.duplicateLabels, m[1]);
    else if ((m = /^Missing character: There is no (\S+)/.exec(l))) add(r.missingChars, m[1]);
    else if ((m = /^Overfull \\hbox \(([\d.]+)pt too wide\)(?:.*?lines? (\d+)(?:--(\d+))?)?/.exec(l))) {
      const text: string[] = [];
      for (let j = i + 1; j < lines.length && lines[j].trim() && lines[j] !== ' []' && !starts(lines[j]); j++) text.push(lines[j]);
      r.overfull.push({ pt: Number(m[1]), line: m[2] ? Number(m[2]) : undefined, ...(m[3] ? { end: Number(m[3]) } : {}), ...here, ...(text.length ? { text: text.join('') } : {}) });
    }
    else if ((m = /^Output written on .*\((\d+) pages?/.exec(l))) r.pages = Number(m[1]);
    else if (l.startsWith('! ')) r.errors.push({ message: l.slice(2), line: lineAfter(lines, i), ...here });
    else if ((m = ERROR.exec(l)) && !/Fatal error occurred/.test(l)) r.errors.push({ message: m[3], line: Number(m[2]), file: m[1] });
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
