// Notes to oneself in the source, kept as comments: "% メモ: …" or "% MEMO: …" on the line above
// the one they are about. In the source they move, are renamed and copied with it. Pure module.
import { visible } from './visible';

const MEMO = /%[%\s]*(?:メモ|memo)\s*[:：][ \t]*(.*)$/i;

export interface Memo {
  /** Where the comment starts in its line. */
  start: number;
  text: string;
  /** Nothing else is on the line. */
  alone: boolean;
}

/** The memo in a line, given what TeX sees of that line (`visible`): one in a listing is printed, so it is none. */
export function memoIn(line: string, shown: string): Memo | undefined {
  const m = MEMO.exec(line.replace(/\r$/, ''));
  if (!m || shown[m.index] === '%') return undefined;
  return { start: m.index, text: m[1].trim(), alone: !line.slice(0, m.index).trim() };
}

/** All memos of a text, by 0-based line. */
export function memos(text: string): Map<number, Memo> {
  const out = new Map<number, Memo>();
  if (!/%[%\s]*(?:メモ|memo)/i.test(text)) return out;
  const shown = visible(text).split('\n');
  text.split('\n').forEach((l, i) => {
    const m = memoIn(l, shown[i]);
    if (m) out.set(i, m);
  });
  return out;
}

/** The line to put a memo about `line` above: that line, or the start of the listing it is in,
 * where a comment would be printed. */
export function memoPlace(text: string, line: number): number {
  // a comment before every line tells at once where one is skipped
  const probe = visible(text.split('\n').map((l) => `%\n${l}`).join('\n')).split('\n');
  let i = line;
  while (i > 0 && probe[2 * i].includes('%')) i--;
  return i;
}

export const memoComment = (text: string, lang: 'ja' | 'en'): string => `% ${lang === 'ja' ? 'メモ' : 'MEMO'}: ${text.replace(/\s*[\r\n]+\s*/g, ' ').trim()}`;
