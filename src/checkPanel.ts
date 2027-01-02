// "Check before handing in": brings the PDF up to date, lists what a reader would see as a
// mistake (check.ts), and hands out the file or a copy that it keeps an eye on.
import { createHash, randomBytes } from 'crypto';
import { existsSync, promises as fs, readFileSync } from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { check, type Finding, LEFTOVERS, type Place, type Verdict, verdict } from './check';
import { cfg, exportPathFor } from './config';
import { getLang, tr } from './i18n';
import type { PdfKeeper } from './pdfKeeper';
import type { PdfState } from './pdfState';
import { parseLog } from './texLog';

const COPIES = 'realtimeTex.copies';
/** By main file, the ids (check.ts) of the lines the user excluded. */
const EXCLUDED = 'realtimeTex.excluded';

interface Copy {
  main: string;
  path: string;
}

interface Message {
  cmd: string;
  file?: string;
  line?: number;
  end?: number;
  id?: string;
}

export class CheckPanel implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private main: string | undefined;
  private turn = 0;
  /** The text changed after the check on screen. */
  private outdated = false;
  private state: PdfState | undefined;
  private busy = false;
  private readonly sub: vscode.Disposable;

  constructor(
    private readonly ctx: vscode.ExtensionContext,
    private readonly pdfs: PdfKeeper,
    /** The column of the preview, so that the source stays in view. */
    private readonly column: () => vscode.ViewColumn | undefined,
  ) {
    // a result on screen must not outlive the text it is about
    this.sub = pdfs.onInfo((i) => {
      if (!this.panel || i.main !== this.main || this.busy) return;
      // after a build that failed the state stays "stale", which is what the panel already says
      if (i.building || i.unsaved || ((i.state === 'stale' || i.state === 'missing' || i.state === 'failed') && i.state !== this.state)) {
        if (!this.outdated) void this.panel.webview.postMessage('outdated');
        this.outdated = true;
      } else if (this.outdated) void this.run();
    });
  }

  async open(of?: string): Promise<void> {
    const main = of ?? (await this.pdfs.activeMain()) ?? (this.panel?.active ? this.main : undefined);
    if (!main) {
      void vscode.window.showWarningMessage(tr('Open a .tex file of the document first.'));
      return;
    }
    this.main = main;
    if (!this.panel) {
      this.panel = vscode.window.createWebviewPanel('realtimeTex.check', tr('Check Before Handing In'), { viewColumn: this.column() ?? vscode.ViewColumn.Beside, preserveFocus: true }, { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.ctx.extensionUri, 'media')] });
      this.panel.iconPath = new vscode.ThemeIcon('checklist');
      this.panel.onDidDispose(() => {
        this.panel = undefined;
        this.turn++;
      });
      this.panel.webview.onDidReceiveMessage((m: Message) => void this.onMessage(m));
    } else this.panel.reveal(undefined, true);
    await this.run();
  }

  /** The document shown, while the panel has the focus. */
  get focused(): string | undefined {
    return this.panel?.active ? this.main : undefined;
  }

  dispose(): void {
    this.sub.dispose();
    this.panel?.dispose();
  }

  /** `update`: make the PDF first when it is not current. */
  private async run(update = true): Promise<void> {
    this.outdated = false;
    this.busy = true;
    try {
      await this.look(this.main!, ++this.turn, update);
    } finally {
      this.busy = false;
    }
  }

  private async look(main: string, turn: number, update: boolean): Promise<void> {
    let { state, last } = await this.pdfs.state(main);
    // what the check says comes from the log of our own build, so there must be one
    const build = update && (state === 'stale' || state === 'missing' || state === 'other' || state === 'failed' || !(await this.pdfs.texLog(main)));
    if (build) this.show(`<div class="head busy"><span class="spin"></span><h1>${esc(tr('Updating the PDF and checking it…'))}</h1></div>`);
    if (build) {
      // once more when a build of another tool, under way since before, wrote over ours
      for (let i = 0; i < 2 && (i === 0 || state === 'other'); i++) {
        await this.pdfs.buildNow(main, 'check', true);
        ({ state, last } = await this.pdfs.state(main));
      }
    }
    const [log, sources] = await Promise.all([this.pdfs.texLog(main), this.pdfs.sources(main)]);
    if (turn !== this.turn || !this.panel) return;
    this.state = state;
    const report = parseLog(log);
    const extra = cfg(vscode.Uri.file(main)).get<string[]>('check.words', []);
    const findings = check({ state, log: report, sources, words: [...LEFTOVERS, ...extra], reason: last?.reason, excluded: this.excluded(main) });
    const out = exportPathFor(main);
    const st = await fs.stat(out).catch(() => undefined);
    const facts: [string, string][] = [[tr('File'), path.basename(out)]];
    // of a PDF from before, its pages and date would only mislead
    if (st && state !== 'failed') {
      if (report.pages) facts.push([tr('Pages'), String(report.pages)]);
      facts.push([tr('Size'), st.size > 1e6 ? `${(st.size / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(st.size / 1000))} KB`], [tr('Text as of'), st.mtime.toLocaleString(getLang() === 'ja' ? 'ja-JP' : undefined, { dateStyle: 'medium', timeStyle: 'short' })]);
    }
    this.show(body(verdict(findings), findings, facts, await this.copies(main, out), path.dirname(main)));
  }

  private async onMessage(m: Message): Promise<void> {
    const out = this.main && exportPathFor(this.main);
    if (!out) return;
    switch (m.cmd) {
      case 'again':
        return this.run();
      case 'folder':
        return void show(vscode.Uri.file(out));
      case 'open':
        // over WSL or SSH the system's viewer cannot reach the file
        return void (vscode.env.remoteName ? vscode.commands.executeCommand('vscode.open', vscode.Uri.file(out)) : vscode.env.openExternal(vscode.Uri.file(out)));
      case 'copy':
        return this.copy(out);
      case 'refresh':
        if (m.file && !(await this.copyTo(out, m.file))) return;
        return this.run();
      case 'exclude':
      case 'restore':
        if (!m.id) return;
        await this.exclude(m.id, m.cmd === 'exclude');
        // a check of the new text is on its way and will take it into account
        if (!this.outdated && !this.busy) await this.run(false);
        return;
      case 'goto': {
        if (!m.file || !m.line) return;
        const pos = new vscode.Position(m.line - 1, 0);
        const shown = vscode.window.visibleTextEditors.find((e) => isIn(e.document.fileName, path.dirname(this.main!)))?.viewColumn;
        const ed = await vscode.window.showTextDocument(vscode.Uri.file(m.file), { viewColumn: shown ?? vscode.ViewColumn.One, selection: new vscode.Range(pos, pos) });
        const range = new vscode.Range(pos, new vscode.Position((m.end ?? m.line) - 1, 0));
        ed.revealRange(range, vscode.TextEditorRevealType.InCenter);
        this.point(ed, range);
      }
    }
  }

  /** Light up the lines for a moment: a selection would be typed over. */
  private point(ed: vscode.TextEditor, range: vscode.Range): void {
    const light = vscode.window.createTextEditorDecorationType({ isWholeLine: true, backgroundColor: new vscode.ThemeColor('editor.findMatchHighlightBackground') });
    ed.setDecorations(light, [range]);
    setTimeout(() => light.dispose(), 2500);
  }

  /** Copy the PDF; says so when that is not possible, since the old copy stays then. */
  private async copyTo(out: string, target: string): Promise<boolean> {
    try {
      await fs.copyFile(out, target);
      return true;
    } catch (e) {
      const locked = ['EBUSY', 'EPERM', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '');
      void vscode.window.showErrorMessage(`${tr('{0} was NOT updated.', path.basename(target))} ${locked ? tr('Close it if another program has it open, or choose another folder.') : e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }

  private async copy(out: string): Promise<void> {
    const before = this.all().find((c) => c.main === this.main);
    const target = await vscode.window.showSaveDialog({
      title: tr('Copy the PDF for handing in'),
      saveLabel: tr('Copy'),
      defaultUri: vscode.Uri.file(before?.path ?? path.join(downloads() ?? path.dirname(out), path.basename(out).replace(/\.pdf$/i, (e) => (downloads() ? e : `_copy${e}`)))),
      filters: { PDF: ['pdf'] },
    });
    if (!target || target.fsPath === out) return;
    if (!(await this.copyTo(out, target.fsPath))) return;
    const rest = this.all().filter((c) => c.path !== target.fsPath);
    await this.ctx.globalState.update(COPIES, [{ main: this.main!, path: target.fsPath }, ...rest].slice(0, 50));
    await show(target);
    await this.run();
  }

  private excluded(main: string): string[] {
    return this.ctx.globalState.get<Record<string, string[]>>(EXCLUDED, {})[main] ?? [];
  }

  private async exclude(id: string, on: boolean): Promise<void> {
    const main = this.main!;
    const { [main]: ids = [], ...rest } = this.ctx.globalState.get<Record<string, string[]>>(EXCLUDED, {});
    const now = [...(on ? [id] : []), ...ids.filter((x) => x !== id)].slice(0, 1000);
    await this.ctx.globalState.update(EXCLUDED, Object.fromEntries([[main, now], ...Object.entries(rest)].slice(0, 100)));
  }

  private all(): Copy[] {
    return this.ctx.globalState.get<Copy[]>(COPIES, []);
  }

  private async copies(main: string, out: string): Promise<{ path: string; state: 'current' | 'older' | 'gone' }[]> {
    const hash = (f: string) => fs.readFile(f).then((b) => createHash('sha1').update(b).digest('hex'), () => undefined);
    const now = await hash(out);
    return Promise.all(
      this.all()
        .filter((c) => c.main === main)
        .slice(0, 5)
        .map(async (c) => {
          const h = await hash(c.path);
          return { path: c.path, state: h === undefined ? ('gone' as const) : h === now ? ('current' as const) : ('older' as const) };
        }),
    );
  }

  private show(html: string): void {
    if (!this.panel) return;
    const w = this.panel.webview;
    const nonce = randomBytes(16).toString('base64');
    const css = w.asWebviewUri(vscode.Uri.joinPath(this.ctx.extensionUri, 'media', 'check.css'));
    w.html = `<!DOCTYPE html>
<html lang="${getLang()}">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${w.cspSource}; script-src 'nonce-${nonce}'">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${css}">
</head>
<body>${html}
<script nonce="${nonce}">
const vs = acquireVsCodeApi();
window.addEventListener('message', (e) => { if (e.data === 'outdated') document.body.classList.add('outdated'); });
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-cmd]');
  if (!b) return;
  if (b.dataset.id) vs.setState({ y: scrollY });
  vs.postMessage({ cmd: b.dataset.cmd, file: b.dataset.file, line: Number(b.dataset.line) || undefined, end: Number(b.dataset.end) || undefined, id: b.dataset.id });
});
// excluding a line draws the page again: stay where the list was
if (vs.getState()?.y) scrollTo(0, vs.getState().y);
vs.setState({});
</script>
</body>
</html>`;
  }
}

/** Show a file in the system's file manager; over WSL or SSH, in VS Code's explorer. */
const show = (uri: vscode.Uri) => vscode.commands.executeCommand(vscode.env.remoteName ? 'revealInExplorer' : 'revealFileInOS', uri);

/** The downloads folder; Linux names it in the user's language. */
function downloads(): string | undefined {
  const home = os.homedir();
  let named: string | undefined;
  try {
    named = /^XDG_DOWNLOAD_DIR="(.*)"/m.exec(readFileSync(path.join(home, '.config', 'user-dirs.dirs'), 'utf8'))?.[1].replace('$HOME', home);
  } catch {
    /* not Linux */
  }
  return [named, path.join(home, 'Downloads')].find((d) => d && d !== home && existsSync(d));
}

const isIn = (file: string, dir: string) => file.startsWith(dir + path.sep);

function body(v: Verdict, findings: readonly Finding[], facts: [string, string][], copies: { path: string; state: 'current' | 'older' | 'gone' }[], root: string): string {
  const warn = findings.filter((f) => f.level !== 'info').length;
  const [title, sub, mark] = {
    ready: [tr('Ready to hand in'), tr('No problems were found by the checks below.'), '✓'],
    look: [tr('Please look at {0} point(s)', warn), tr('The PDF can be handed in once these are as you want them.'), '!'],
    stop: [tr('Do not hand it in yet'), tr('Fix these first, then check again.'), '✕'],
  }[v];
  const button = (cmd: string, label: string, cls = '', file = '') => `<button class="${cls}" data-cmd="${cmd}"${file ? ` data-file="${esc(file)}"` : ''}>${esc(label)}</button>`;
  const side = (p: Place, back?: boolean) => (p.id ? `<button class="side" data-cmd="${back ? 'restore' : 'exclude'}" data-id="${esc(p.id)}" title="${esc(tr(back ? 'Check this line again' : 'Exclude this line from the check'))}" aria-label="${esc(tr(back ? 'Check this line again' : 'Exclude this line from the check'))}">${back ? esc(tr('Put back')) : '×'}</button>` : '');
  const places = (f: Finding) => f.places
    .map((p) => `<div class="row"><button class="place" data-cmd="goto" data-file="${esc(p.file)}" data-line="${p.line}"${p.end ? ` data-end="${p.end}"` : ''}><span class="where">${esc(path.relative(root, p.file))} ${esc(p.end ? tr('lines {0}–{1}', p.line, p.end) : tr('line {0}', p.line))}</span>${p.note ? `<span class="note" title="${esc(p.note)}">${esc(p.note)}</span>` : ''}<span class="text">${esc(p.text)}</span></button>${side(p, f.excluded)}</div>`)
    .join('');
  const item = (f: Finding) => (f.excluded ? `<li class="excluded"><details><summary>${esc(f.title)}</summary>${places(f)}</details></li>` : `<li class="${f.level}"><div class="title">${esc(f.title)}</div>${f.detail ? `<div class="detail">${esc(f.detail)}</div>` : ''}${places(f)}</li>`);
  const has = (re: RegExp) => findings.some((f) => re.test(f.title));
  const ok = (
    [
      ['PDF up to date', !has(re('There is no PDF yet')) && !has(re('The PDF is older than the text'))],
      ['LaTeX errors', !has(re('LaTeX reported {0} error(s)'))],
      ['references (??)', !has(re('{0} reference(s) print as ??'))],
      ['bibliography', !has(re('The bibliography is not up to date')) && !has(re('{0} citation(s) are not in the bibliography'))],
      ['missing characters', !has(re('Characters are missing in the PDF: {0}'))],
      ['notes left behind', !has(re('{0} line(s) look like notes left behind')) && !has(re('{0} note(s) are still open'))],
      ['commented-out inputs', !has(re('{0} input(s) are commented out')) && !has(re('{0} chapter(s) are left out by \\includeonly'))],
    ] as [string, boolean][]
  ).map(([t, good]) => `<li class="${good ? 'good' : 'bad'}"><b>${good ? '✓' : '!'}</b> ${esc(tr(t))}</li>`);
  // nothing was looked at, so claim nothing
  const unknown = has(re('The PDF could not be made')) || has(re('The PDF could not be checked')) || has(re('There is no PDF yet'));
  const label = { current: tr('current'), older: tr('older'), gone: tr('not found') };
  return `
<div class="old" role="status">${esc(tr('The text has changed since. This is checked again as soon as the PDF is updated.'))}</div>
<div class="head ${v}"><span class="mark" aria-hidden="true">${mark}</span><div><h1>${esc(title)}</h1><p>${esc(sub)}</p></div></div>
<div class="actions">${v === 'stop' ? '' : button('copy', tr('Copy for Handing In…'), v === 'ready' ? 'primary' : '') + button('folder', tr('Show in Folder')) + button('open', tr('Open PDF'))}${button('again', tr('Check Again'), v === 'ready' ? '' : 'primary')}</div>
${findings.length ? `<ul class="findings">${findings.map(item).join('')}</ul>` : ''}
${copies.length ? `<h2>${esc(tr('Copies'))}</h2><ul class="copies">${copies.map((c) => `<li class="${c.state}"><span class="state">${esc(label[c.state])}</span><span class="path" title="${esc(c.path)}">${esc(path.basename(c.path))}</span>${c.state === 'current' || v === 'stop' ? '' : button('refresh', tr('Update'), '', c.path)}</li>`).join('')}</ul>` : ''}
${unknown ? '' : `<h2>${esc(tr('Checked'))}</h2><ul class="checked">${ok.join('')}</ul>`}
<dl>${facts.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('')}</dl>`;
}

/** Matches `tr(text)` with anything for its numbers. */
function re(text: string): RegExp {
  return new RegExp(`^${tr(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{\d\\\}/g, '.*')}$`);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
