// Keeps the PDF file next to the main file current while and after a live preview (pdfJobs.ts),
// and says in the status bar and the preview whether it is (pdfState.ts).
import { existsSync, promises as fs } from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { buildDirFor, cfg, exportPathFor, isTexDocument, processEnv, resolveServer } from './config';
import { tr } from './i18n';
import { due, type Job, PdfJobs, type Result } from './pdfJobs';
import { type Inputs, inputsOf } from './inputFiles';
import { type LastBuild, type PdfState, pdfState, type Why } from './pdfState';
import type { Session } from './session';
import { failure } from './check';
import { key, type Source } from './sources';

const LOOK_MS = 5000;
/** Looking at the files on disk at most this often while typing. */
const LOOK_AGAIN_MS = 700;

interface Doc {
  jobs: PdfJobs;
  lastBuild: number;
  lastEdit: number;
  /** Builds in a row that no edit asked for: files that keep changing must not build for ever. */
  unasked: number;
  /** The document's files when last looked at. */
  files: Set<string>;
  /** The state of its PDF when it was last looked at. */
  state?: PdfState;
}

/** What the status bar and the preview's button show. */
export interface PdfInfo {
  main: string;
  state: PdfState;
  building: boolean;
  text: string;
  tooltip: string;
  /** The button always reads the same; this is its mark. `calm`: nothing to do about the file now,
   * such as while typing, when it is made again by itself. */
  tone: 'ok' | 'calm' | 'look' | 'warn';
  unsaved: boolean;
}

export class PdfKeeper implements vscode.Disposable {
  private readonly docs = new Map<string, Doc>();
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly item = vscode.window.createStatusBarItem('realtimeTex.pdf', vscode.StatusBarAlignment.Right, 99);
  private readonly infoEmitter = new vscode.EventEmitter<PdfInfo>();
  /** The state of a document's PDF, whenever it was looked at. */
  readonly onInfo = this.infoEmitter.event;
  private readonly subs: vscode.Disposable[] = [];
  private finishing = 0;
  private refreshing = 0;
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly ctx: vscode.ExtensionContext,
    private readonly log: (message: string) => void,
    private readonly sessions: () => Session[],
    /** The main file of the preview that has the focus. */
    private readonly focused: () => string | undefined,
    /** The main file of the document in the editor. */
    private readonly mainOf: (doc: vscode.Uri) => Promise<string | undefined>,
    /** `busy` changed. Resolves when other builds are held off, or let go again. */
    private readonly onChange: () => Promise<void> | void,
  ) {
    this.item.name = 'Realtime TeX: PDF';
    this.item.command = 'realtimeTex.check';
    this.timer = setInterval(() => this.look(), LOOK_MS);
    const soon = () => this.refreshSoon();
    this.subs.push(
      this.item,
      this.infoEmitter,
      vscode.window.onDidChangeActiveTextEditor(soon),
      vscode.window.tabGroups.onDidChangeTabs(soon),
      vscode.window.tabGroups.onDidChangeTabGroups(soon),
      vscode.workspace.onDidSaveTextDocument(soon),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.contentChanges.length && isTexDocument(e.document)) soon();
      }),
    );
    soon();
  }

  /** A last build runs: nothing else should write the PDF meanwhile. */
  get busy(): boolean {
    return this.finishing > 0;
  }

  edited(s: Session): void {
    const d = this.doc(s.mainFile);
    d.lastEdit = Date.now();
    d.unasked = 0;
  }

  /** The preview of `s` ends: build its PDF from the text as it is now. */
  async finish(s: Session): Promise<void> {
    if (!this.wanted(s)) return;
    // a new file of the same text would make a copy handed in look old
    const { state } = await this.state(s.mainFile);
    if (state === 'current' || state === 'flaws') return;
    const result = await this.buildNow(s.mainFile, 'the preview ended', cfg(vscode.Uri.file(s.mainFile)).get<number>('autoSaveDelay', 3000) > 0);
    this.report(path.basename(exportPathFor(s.mainFile)), result, result === 'failed' ? (await this.state(s.mainFile)).last?.reason : undefined);
  }

  /** The window closes: start the build and leave it running. */
  leave(s: Session): void {
    const d = this.doc(s.mainFile);
    // no time to look again
    const fresh = (d.state === 'current' || d.state === 'flaws') && d.lastEdit <= d.lastBuild;
    if (this.wanted(s) && !fresh) void this.build(s.mainFile, 'the window closed');
  }

  dispose(): void {
    clearInterval(this.timer);
    clearTimeout(this.refreshTimer);
    for (const d of this.subs) d.dispose();
  }

  private look(): void {
    for (const s of this.sessions()) {
      if (!s.running || s.preview) continue;
      const d = this.doc(s.mainFile);
      const c = cfg(vscode.Uri.file(s.mainFile));
      const unsaved = this.unsaved(s.mainFile).length > 0 && c.get<number>('autoSaveDelay', 3000) > 0;
      if (
        due({
          now: Date.now(),
          delayMs: c.get<number>('pdf.delay', 20) * 1000,
          intervalMs: c.get<number>('pdf.interval', 5) * 60_000,
          lastBuild: d.lastBuild,
          lastEdit: d.lastEdit,
          errors: s.status.errorCount + (s.status.heldErrors ?? 0),
          unsaved,
          busy: d.jobs.busy,
        })
      ) {
        void this.build(s.mainFile, 'regular build');
      }
    }
    this.refreshSoon();
  }

  /** Save the document's files and build its PDF. */
  async buildNow(main: string, why: string, save: boolean): Promise<Result | undefined> {
    this.finishing++;
    // before saving: a save starts LaTeX Workshop's auto build, which would write the same PDF
    await Promise.race([this.onChange(), new Promise((r) => setTimeout(r, 1500))]);
    try {
      if (save) await Promise.all(this.unsaved(main).map((d) => d.save()));
      return await this.build(main, why);
    } finally {
      this.finishing--;
      void this.onChange();
    }
  }

  private async build(main: string, why: string): Promise<Result | undefined> {
    const server = resolveServer(this.ctx);
    if (!server) return 'failed';
    const d = this.doc(main);
    d.lastBuild = Date.now();
    const out = exportPathFor(main);
    const job: Job = {
      script: path.join(this.ctx.extensionPath, 'dist', 'pdf-job.js'),
      server: server.path,
      projectRoot: path.dirname(main),
      mainRel: path.basename(main),
      buildDir: this.buildDir(main),
      out,
      ignore: [buildDirFor(this.ctx, main)],
      env: processEnv(this.ctx, server, main),
    };
    this.log(`[pdf] building ${out} (${why})`);
    const done = d.jobs.run(job);
    this.refreshSoon(0);
    const result = await done;
    if (result) this.log(`[pdf] ${path.basename(out)}: ${result}, ${((Date.now() - d.lastBuild) / 1000).toFixed(1)} s`);
    if (result === 'failed') {
      const { last } = await this.state(main);
      if (last?.reason) this.log(`[pdf] ${last.reason}`);
    }
    this.refreshSoon(0);
    return result;
  }

  private report(name: string, result: Result | undefined, reason?: string): void {
    if (!result || result === 'ok') return;
    const open = tr('Check Before Handing In');
    const say = result === 'failed' ? vscode.window.showErrorMessage : vscode.window.showWarningMessage;
    const text = {
      problems: '{0} was updated, but LaTeX reported errors or unsettled references.',
      bibliography: '{0} was updated, but its bibliography is not up to date: Biber or BibTeX failed. Check the .bib file.',
      failed: '{0} was NOT updated: LaTeX did not produce a PDF. The file still shows older text.',
    }[result];
    const why = failure(reason);
    void say(why ? tr('{0} was NOT updated.', name) + ' ' + why : tr(text, name), open).then((pick) => pick && vscode.commands.executeCommand('realtimeTex.check'));
  }

  // -------------------------------------------------------------------------------------------
  // state

  /** Look again after `delay` ms; calls meanwhile are one. */
  refreshSoon(delay = LOOK_AGAIN_MS): void {
    if (delay === 0) clearTimeout(this.refreshTimer);
    else if (this.refreshTimer) return;
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      void this.refresh();
    }, delay);
  }

  private async refresh(): Promise<void> {
    const turn = ++this.refreshing;
    const main = await this.activeMain();
    const infos = await Promise.all([...new Set([main, ...this.sessions().filter((s) => s.running && !s.preview).map((s) => s.mainFile)])].map((m) => (m ? this.info(m) : undefined)));
    if (turn !== this.refreshing) return; // a newer look is under way
    for (const i of infos) if (i) this.infoEmitter.fire(i);
    const info = main ? infos[0] : undefined;
    if (!info) {
      this.item.hide();
      return;
    }
    const icon = { ok: '$(check)', calm: '$(checklist)', look: '$(warning)', warn: '$(warning)' }[info.tone];
    this.item.text = `${icon} ${tr('Check Before Handing In')}`;
    this.item.tooltip = `${info.text}\n${info.tooltip}`;
    this.item.accessibilityInformation = { label: `${tr('Check Before Handing In')}. ${info.text}. ${info.tooltip}` };
    this.item.backgroundColor = info.tone === 'warn' ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
    this.item.color = info.tone === 'look' ? new vscode.ThemeColor('editorWarning.foreground') : undefined;
    this.item.show();
  }

  private async info(main: string): Promise<PdfInfo> {
    const { state, last, why } = await this.state(main);
    const d = this.doc(main);
    d.state = state;
    const building = d.jobs.busy;
    // a figure, a database or a file another program wrote: build for it like for an edit
    if (state === 'stale' && why === 'changed' && !building && d.lastEdit <= d.lastBuild && d.unasked < 3) {
      d.lastEdit = Date.now();
      d.unasked++;
    }
    const show = (text: string, tooltip: string, tone: PdfInfo['tone']): PdfInfo => ({ main, state, building, text: tr(text), tooltip, tone, unsaved: why === 'unsaved' });
    if (building && state !== 'current') return show('PDF file: updating…', tr('Updating {0}…', path.basename(exportPathFor(main))), 'calm');
    switch (state) {
      case 'current':
        return show('PDF file: up to date', tr('The PDF file shows the text as it is now. Click for the check before handing it in.'), 'ok');
      case 'other':
        return show('PDF file: not checked', tr('The PDF file is as new as the text, but another tool made it. Click to check it for ?? and errors.'), 'calm');
      case 'flaws':
        return show('PDF file: check it', tr('The PDF file is current, but {0} place(s) print as ?? or are missing. Click to see them.', last?.flaws ?? 0), 'look');
      case 'problems':
        return show('PDF file: has errors', tr('The PDF file is current, but LaTeX reported errors or unsettled references. Click to see them.'), 'warn');
      case 'bibliography':
        return show('PDF file: bibliography not updated', tr('Biber or BibTeX failed, so the bibliography in the PDF file is not current. Click for details.'), 'warn');
      case 'failed':
        return show('PDF file: failed', failure(last?.reason) ?? tr('The PDF could not be made from the text as it is now, so the file is from before. Click for the reason.'), 'warn');
      case 'stale':
        // while typing in a live preview this is the normal state, not something to look at
        if (this.updatesItself(main, why)) return show('PDF file: updates soon', tr('The preview shows the text as it is now. {0} in the folder gets the last changes by itself shortly after you stop typing. Click to update it now.', path.basename(exportPathFor(main))), 'calm');
        return show('PDF file: not updated', tr('The preview is not affected. {0} in the folder, the file to hand in, does not have the last changes yet. Click to update it.', path.basename(exportPathFor(main))), 'warn');
      case 'missing':
        return show('PDF file: none yet', tr('There is no PDF file of this document. Click to make it.'), 'calm');
    }
  }

  /** Whether the regular build (`look`) will bring the PDF of `main` up to date without a click. */
  private updatesItself(main: string, why: Why | undefined): boolean {
    const s = this.sessions().find((x) => x.mainFile === main && x.running && !x.preview);
    const c = cfg(vscode.Uri.file(main));
    const delay = c.get<number>('pdf.delay', 20) * 1000;
    if (!s || delay <= 0 || s.status.errorCount + (s.status.heldErrors ?? 0) > 0) return false;
    if (why === 'unsaved' && c.get<number>('autoSaveDelay', 3000) <= 0) return false;
    // had it worked, it would be done by now
    return Date.now() - this.doc(main).lastEdit < delay + 60_000;
  }

  /** The main file of what the user looks at: a .tex file, a PDF of a document, or the preview. */
  async activeMain(): Promise<string | undefined> {
    const running = this.sessions().filter((s) => s.running && !s.preview);
    const tab = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
    const uri = tab instanceof vscode.TabInputText || tab instanceof vscode.TabInputCustom ? tab.uri : undefined;
    if (uri && /\.pdf$/i.test(uri.fsPath)) {
      const tex = `${uri.fsPath.slice(0, -4)}.tex`;
      return running.find((s) => exportPathFor(s.mainFile) === uri.fsPath)?.mainFile ?? (existsSync(tex) ? tex : undefined);
    }
    if (tab instanceof vscode.TabInputWebview) {
      const main = this.focused();
      if (main) return main;
    }
    const doc = vscode.window.activeTextEditor?.document;
    if (!doc) return running.length === 1 ? running[0].mainFile : undefined;
    if (!isTexDocument(doc)) return undefined;
    // several documents can share a folder: ask the file itself first
    return (await this.mainFor(doc.uri)) ?? running.find((s) => s.relPath(doc) !== undefined)?.mainFile;
  }

  private readonly mains = new Map<string, { at: number; main: Promise<string | undefined> }>();
  /** `mainOf`, which looks through the folder, asked at most every few seconds per file. */
  private mainFor(uri: vscode.Uri): Promise<string | undefined> {
    const id = uri.toString();
    const known = this.mains.get(id);
    if (known && Date.now() - known.at < 8000) return known.main;
    const main = this.mainOf(uri);
    this.mains.set(id, { at: Date.now(), main });
    return main;
  }

  async state(main: string): Promise<{ state: PdfState; last?: LastBuild; why?: Why }> {
    const pdfTime = await fs.stat(exportPathFor(main)).then((s) => s.mtimeMs, () => undefined);
    let last: LastBuild | undefined;
    try {
      last = JSON.parse(await fs.readFile(path.join(this.buildDir(main), 'last.json'), 'utf8')) as LastBuild;
    } catch {
      /* not built by us yet */
    }
    // unsaved text settles it without looking at the disk
    const unsaved = this.unsaved(main).length > 0;
    const files = unsaved || (pdfTime === undefined && last?.result !== 'failed') ? {} : (await this.inputs(main)).files;
    return { ...pdfState({ pdfTime, files, unsaved, last }), last };
  }

  private async inputs(main: string): Promise<Inputs> {
    const found = await inputsOf(main, exportPathFor(main), [buildDirFor(this.ctx, main), this.buildDir(main)], async (file) => {
      const open = vscode.workspace.textDocuments.find((d) => key(d.fileName) === key(file));
      return open ? open.getText() : fs.readFile(file, 'utf8').catch(() => undefined);
    });
    this.doc(main).files = new Set(Object.keys(found.files).map(key));
    return found;
  }

  /** The files the document is made of, as the editor has them. */
  async sources(main: string): Promise<Source[]> {
    return (await this.inputs(main)).sources;
  }

  /** The log of the last build of the PDF file. */
  texLog(main: string): Promise<string> {
    return fs.readFile(path.join(this.buildDir(main), 'export', `${path.basename(main, path.extname(main))}.log`), 'utf8').catch(() => '');
  }

  // -------------------------------------------------------------------------------------------

  private buildDir(main: string): string {
    return buildDirFor(this.ctx, main) + '-pdf';
  }

  private wanted(s: Session): boolean {
    return s.running && !s.preview && cfg(vscode.Uri.file(s.mainFile)).get<boolean>('pdf.onClose', true);
  }

  private unsaved(main: string): vscode.TextDocument[] {
    const root = key(path.dirname(main) + path.sep);
    return vscode.workspace.textDocuments.filter((d) => d.isDirty && d.uri.scheme === 'file' && existsSync(d.fileName) && (this.docs.get(main)?.files.has(key(d.fileName)) || (key(d.fileName).startsWith(root) && /\.(tex|bib|sty|cls)$/i.test(d.fileName) && !this.docs.get(main)?.files.size)));
  }

  private doc(main: string): Doc {
    let d = this.docs.get(main);
    if (!d) this.docs.set(main, (d = { jobs: new PdfJobs(), lastBuild: Date.now() - 1, lastEdit: 0, unasked: 0, files: new Set() }));
    return d;
  }
}
