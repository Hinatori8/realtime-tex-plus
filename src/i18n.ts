// The language of the preview, the checks and the messages. Pure module. Strings are written in
// English where they are used; `tr` looks up the Japanese (ja.ts).
import { JA } from './ja';

export type Lang = 'en' | 'ja';
let lang: Lang = 'en';

export function setLang(l: Lang): void {
  lang = l;
}
export const getLang = (): Lang => lang;

/** `text` in the chosen language, with {0}, {1}… replaced by `args`. */
export function tr(text: string, ...args: (string | number)[]): string {
  const t = lang === 'ja' ? (JA[text] ?? text) : text;
  return t.replace(/\{(\d)\}/g, (m, i) => (args[Number(i)] === undefined ? m : String(args[Number(i)])));
}
