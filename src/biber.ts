// Biber 2.19 and 2.20 (TeX Live 2023 and 2024) cannot find their own control file when the
// document's name is not ASCII: `biber 自由レポート` ends with "Cannot find '….bcf'!". So for such a
// document a small script goes before Biber on the PATH, which tries again under an ASCII name.
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import * as path from 'path';

export const nonAscii = (s: string): boolean => /[^\x00-\x7f]/.test(s);

/** Called as rtex does: --output-directory=DIR NAME. Anything else goes to Biber as it is. */
const SCRIPT = `#!/bin/sh
# Written by Realtime TeX Plus (src/biber.ts).
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
real=
old=$IFS
IFS=:
for d in $PATH; do
  if [ -f "$d/biber" ] && [ -x "$d/biber" ] && [ "$(CDPATH= cd -- "$d" && pwd -P)" != "$here" ]; then
    real=$d/biber
    break
  fi
done
IFS=$old
if [ -z "$real" ]; then
  echo "biber: not found" >&2
  exit 127
fi
case "$#:$1" in
  2:--output-directory=*) ;;
  *) exec "$real" "$@" ;;
esac
out=\${1#--output-directory=}
# 2.20 garbles the name of its log, too: the one of the run before must not be taken for it
rm -f "$out/$2.blg"
"$real" "$@"
code=$?
if [ $code -eq 0 ] || [ ! -f "$out/$2.bcf" ]; then exit $code; fi
# an error in the .bib file stays one
if [ -f "$out/$2.blg" ] && ! LC_ALL=C grep -q "Cannot find '.*[.]bcf'" "$out/$2.blg"; then exit $code; fi
tmp=rtex-bib-$$
cp "$out/$2.bcf" "$out/$tmp.bcf" || exit $code
"$real" "$1" "$tmp"
code=$?
for e in bbl blg; do
  if [ -f "$out/$tmp.$e" ]; then mv -f "$out/$tmp.$e" "$out/$2.$e"; fi
done
rm -f "$out/$tmp.bcf"
exit $code
`;

/** The folder with the script, below `storage`; undefined where it is not possible or not needed. */
export function biberDir(storage: string, mainFile: string, platform: string = process.platform): string | undefined {
  if (platform === 'win32' || !nonAscii(path.basename(mainFile))) return undefined;
  const dir = path.join(storage, 'biber');
  const file = path.join(dir, 'biber');
  try {
    if (!existsSync(file) || readFileSync(file, 'utf8') !== SCRIPT) {
      mkdirSync(dir, { recursive: true });
      // another window may be running it
      const part = `${file}.${process.pid}`;
      writeFileSync(part, SCRIPT);
      chmodSync(part, 0o755);
      renameSync(part, file);
    }
    return dir;
  } catch {
    return undefined;
  }
}
