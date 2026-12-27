// The files on disk a document is made of, and what they looked like when its PDF was built.
// Shared by the extension and the build process; no vscode imports.
import { promises as fs } from 'fs';
import * as path from 'path';
import { key, nfc, outside, readSources, relevant, type Source } from './sources';

/** Modification time and size by path (see `nfc`). */
export type Snapshot = Record<string, [number, number]>;

const SKIP = /^(?:\..*|node_modules|_minted.*)$/;
const MAX_FILES = 5000;

async function walk(dir: string, ignore: readonly string[], out: string[], depth = 0, seen = new Set<string>()): Promise<void> {
  if (depth > 8 || out.length > MAX_FILES || ignore.includes(dir)) return;
  // links can lead back up
  const real = await fs.realpath(dir).catch(() => dir);
  if (seen.has(real)) return;
  seen.add(real);
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (SKIP.test(e.name)) continue;
    const full = path.join(dir, e.name);
    const isDir = e.isDirectory() || (e.isSymbolicLink() && (await fs.stat(full).catch(() => undefined))?.isDirectory());
    if (isDir) await walk(full, ignore, out, depth + 1, seen);
    else out.push(full);
  }
}

/** The file `file` names when only capitals differ, as TeX Live finds it. */
async function sameLetters(file: string): Promise<string | undefined> {
  const names = await fs.readdir(path.dirname(file)).catch(() => [] as string[]);
  const name = names.find((n) => key(n) === key(path.basename(file)));
  return name && path.join(path.dirname(file), name);
}

export interface Inputs {
  files: Snapshot;
  sources: Source[];
}

/** `ignore`: folders with build output. `read`: a file's text (the editor's, or the disk's). */
export async function inputsOf(main: string, out: string, ignore: readonly string[], read = (f: string) => fs.readFile(f, 'utf8').catch(() => undefined) as Promise<string | undefined>): Promise<Inputs> {
  const actual = new Map<string, string>();
  const sources = await readSources(main, async (f) => {
    const text = await read(f);
    if (text !== undefined) return text;
    const other = await sameLetters(f);
    if (!other || other === f) return undefined;
    actual.set(f, other);
    return read(other);
  });
  for (const s of sources) s.file = actual.get(s.file) ?? s.file;
  const all: string[] = [];
  const seen = new Set<string>();
  await walk(path.dirname(main), ignore, all, 0, seen);
  // folders elsewhere, such as \graphicspath{{../figs/}}
  const named = outside(sources, path.dirname(main));
  for (const f of named) if ((await fs.stat(f).catch(() => undefined))?.isDirectory()) await walk(f, ignore, all, 6, seen);
  // the PDF of a chapter that was compiled on its own is no input
  const outputs = new Set([out, ...sources.filter((s) => /\.tex$/i.test(s.file)).map((s) => `${s.file.slice(0, -4)}.pdf`)].map(key));
  const wanted = new Set([...relevant(all, sources), ...sources.map((s) => s.file), ...named].filter((f) => !outputs.has(key(f))));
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
