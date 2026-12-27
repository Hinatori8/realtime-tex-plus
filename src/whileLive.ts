// What changes in the editor while a live preview runs: LaTeX Workshop's auto build is off
// (buildPause.ts) and edited files are saved when typing pauses (autoSave.ts).
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { AutoSave } from './autoSave';
import { BuildPause, type Memory, type Setting, type Where } from './buildPause';
import { cfg } from './config';

const LATEX_WORKSHOP = 'James-Yu.latex-workshop';
const KEY = 'latex.autoBuild.run';
const MEMORY = 'saved-auto-build.json';
/** An engine restart stops and starts within this time; the setting is left alone meanwhile. */
const SETTLE_MS = 1500;

export class WhileLive implements vscode.Disposable {
  private readonly pause: BuildPause;
  private readonly saver = new AutoSave<vscode.TextDocument>((doc) => void save(doc));
  private readonly subs: vscode.Disposable[] = [];
  private settle: ReturnType<typeof setTimeout> | undefined;
  private live = false;

  constructor(
    ctx: vscode.ExtensionContext,
    log: (message: string) => void,
    private readonly isLive: () => boolean,
  ) {
    const folder = () => vscode.workspace.workspaceFolders?.[0]?.uri;
    const config = () => vscode.workspace.getConfiguration('latex-workshop', folder());
    const setting: Setting = {
      get: (where) => {
        const v = config().inspect<string>(KEY);
        return where === 'user' ? v?.globalValue : v?.workspaceValue;
      },
      set: async (where, value) => {
        await config().update(KEY, value, where === 'user' ? vscode.ConfigurationTarget.Global : vscode.ConfigurationTarget.Workspace);
      },
    };
    // a file, written before the setting changes: VS Code keeps its own storage in memory for a
    // while, and a crash would leave the auto build off for good
    const file = (where: Where) => path.join((where === 'user' ? ctx.globalStorageUri : (ctx.storageUri ?? ctx.globalStorageUri)).fsPath, `${where}-${MEMORY}`);
    const memory: Memory = {
      get: (where) => {
        try {
          return JSON.parse(readFileSync(file(where), 'utf8')) as { value: string | null };
        } catch {
          return undefined;
        }
      },
      set: async (where, saved) => {
        if (!saved) return rmSync(file(where), { force: true });
        mkdirSync(path.dirname(file(where)), { recursive: true });
        writeFileSync(file(where), JSON.stringify(saved));
      },
    };
    this.pause = new BuildPause(setting, memory, log);
    if (installed()) void this.pause.recover();
    this.subs.push(
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('realtimeTex.pauseLatexWorkshop')) void this.apply();
        else if (e.affectsConfiguration(`latex-workshop.${KEY}`) && this.live) void this.pause.recheck();
      }),
      vscode.workspace.onDidSaveTextDocument((d) => this.saver.cancel(d.uri.toString())),
      vscode.workspace.onDidCloseTextDocument((d) => this.saver.cancel(d.uri.toString())),
    );
  }

  /** A preview started, stopped or changed its state. */
  async changed(): Promise<void> {
    clearTimeout(this.settle);
    if (this.isLive()) await this.set(true);
    else if (this.live) this.settle = setTimeout(() => void this.set(this.isLive()), SETTLE_MS);
  }

  /** A document shown in a running preview was edited. */
  edited(doc: vscode.TextDocument): void {
    // isDirty is not looked at yet: VS Code sets it after the event of the first edit
    if (doc.uri.scheme !== 'file') return;
    // VS Code's own delayed auto save does the same
    if (vscode.workspace.getConfiguration('files', doc).get<string>('autoSave') === 'afterDelay') return;
    this.saver.edited(doc.uri.toString(), doc, cfg(doc.uri).get<number>('autoSaveDelay', 3000));
  }

  /** The window closes: put the setting back now. */
  async stop(): Promise<void> {
    clearTimeout(this.settle);
    this.live = false;
    await this.pause.update(false);
  }

  dispose(): void {
    clearTimeout(this.settle);
    this.saver.dispose();
    for (const d of this.subs) d.dispose();
  }

  private async set(live: boolean): Promise<void> {
    if (live === this.live) return;
    this.live = live;
    await this.apply();
  }

  private async apply(): Promise<void> {
    if (!installed()) return;
    await this.pause.update(this.live && cfg().get<boolean>('pauseLatexWorkshop', true));
  }
}

function installed(): boolean {
  return vscode.extensions.getExtension(LATEX_WORKSHOP) !== undefined;
}

async function save(doc: vscode.TextDocument): Promise<void> {
  // a file deleted meanwhile must not come back
  if (doc.isClosed || !doc.isDirty || !existsSync(doc.fileName)) return;
  // like VS Code's delayed auto save, do not run formatters on a paragraph being written
  const tab = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (tab instanceof vscode.TabInputText && tab.uri.toString() === doc.uri.toString()) {
    await vscode.commands.executeCommand('workbench.action.files.saveWithoutFormatting');
  } else await doc.save();
}
