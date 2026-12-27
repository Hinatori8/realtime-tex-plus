// The files on disk a document is made of, and what they looked like when its PDF was built.
// Shared by the extension and the build process; no vscode imports.
import { promises as fs } from 'fs';
import * as path from 'path';
import { nfc, outside, readSources, relevant, type Source } from './sources';

/** Modification time and size by path (see `nfc`). */
export type Snapshot = Record<string, [number, number]>;

const SKIP = /^(?:\..*|node_modules|_minted.*)$/;
const MAX_FILES = 5000;

async function walk(dir: string, ignore: readonly string[], out: string[], depth = 0): Promise<void> {
  if (depth > 8 || out.length > MAX_FILES || ignore.includes(dir)) return;
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (SKIP.test(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await walk(full, ignore, out, depth + 1);
    else out.push(full);
  }
}

export interface Inputs {
  files: Snapshot;
  sources: Source[];
}

/** `ignore`: folders with build output. `read`: a file's text (the editor's, or the disk's). */
export async function inputsOf(main: string, out: string, ignore: readonly string[], read = (f: string) => fs.readFile(f, 'utf8').catch(() => undefined) as Promise<string | undefined>): Promise<Inputs> {
  const sources = await readSources(main, read);
  const all: string[] = [];
  await walk(path.dirname(main), ignore, all);
  // the PDF of a chapter that was compiled on its own is no input
  const outputs = new Set([out, ...sources.filter((s) => /\.tex$/i.test(s.file)).map((s) => `${s.file.slice(0, -4)}.pdf`)].map(nfc));
  const wanted = new Set([...relevant(all, sources), ...sources.map((s) => s.file), ...outside(sources, path.dirname(main))].filter((f) => !outputs.has(nfc(f))));
  const files: Snapshot = {};
  await Promise.all(
    [...wanted].map(async (f) => {
      const st = await fs.stat(f).catch(() => undefined);
      if (st?.isFile()) files[nfc(f)] = [st.mtimeMs, st.size];
    }),
  );
  return { files, sources };
}

export function sameFiles(a: Snapshot, b: Snapshot): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => b[k] !== undefined && b[k][0] === a[k][0] && b[k][1] === a[k][1]);
}
