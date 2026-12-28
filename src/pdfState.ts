// Whether the PDF file on disk shows the text as it is now. Pure module.
import { sameFiles, type Snapshot } from './inputFiles';
import type { Result } from './pdfJobs';

/** What dist/pdf-job.js leaves in its build directory. `source`: when it read the text; the PDF
 * gets that time as its modification time, which also tells it from a PDF another tool wrote. */
export interface LastBuild {
  result: Result;
  source: number;
  /** The modification time the PDF got: some disks (USB sticks) keep it to 2 s only. */
  pdf?: number;
  /** References that print as ??, missing characters (texLog.ts). */
  flaws?: number;
  /** Why it failed, in the words of the engine. */
  reason?: string;
  /** The document's files as the build found them. */
  files?: Snapshot;
}

/** `other`: as new as the text, but written by another tool, so nothing is known about it. */
export type PdfState = 'current' | 'other' | 'flaws' | 'problems' | 'bibliography' | 'stale' | 'failed' | 'missing';

/** File systems and utimes round differently. */
export const near = (a: number, b: number): boolean => Math.abs(a - b) <= 10;

/** Why a PDF is stale. */
export type Why = 'unsaved' | 'changed';

export function pdfState(s: { pdfTime: number | undefined; files: Snapshot; unsaved: boolean; last?: LastBuild }): { state: PdfState; why?: Why } {
  const { last } = s;
  if (s.unsaved && s.pdfTime !== undefined) return { state: 'stale', why: 'unsaved' };
  // the last try failed on this very text, and no other tool has written a PDF since: whatever
  // the times say, the file on disk is not known to show it
  if (last?.result === 'failed' && last.files && sameFiles(last.files, s.files) && (s.pdfTime ?? 0) <= last.source) return { state: 'failed' };
  if (s.pdfTime === undefined) return { state: 'missing' };
  if (last && last.result !== 'failed' && near(last.pdf ?? last.source, s.pdfTime)) {
    if (!last.files || !sameFiles(last.files, s.files)) return { state: 'stale', why: 'changed' };
    if (last.result !== 'ok') return { state: last.result };
    return { state: last.flaws ? 'flaws' : 'current' };
  }
  if (Object.values(s.files).some(([time]) => time > s.pdfTime!)) return { state: 'stale', why: 'changed' };
  return { state: 'other' };
}
