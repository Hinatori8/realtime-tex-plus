// New versions of this extension. It is not on the Marketplace, so VS Code does not update it:
// ask GitHub once a day, say so, and install the new .vsix when the user wants it.
import { promises as fs } from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { cfg } from './config';
import { tr } from './i18n';
import { download, getText, latestTagOf, sha256File } from './prebuilt';
import { isNewer, lookDue, sha256For } from './release';

const REPO = 'Hinatori8/realtime-tex-plus';
const LAST = 'realtimeTex.self.lastCheck';
const SKIP = 'realtimeTex.self.skip';
const SEEN = 'realtimeTex.self.version';
/** How often to see whether a check is due; also how soon to try again after being offline. */
const LOOK_MS = 30 * 60_000;

const versionOf = (ctx: vscode.ExtensionContext): string => String(ctx.extension.packageJSON.version);
const page = (tag: string): vscode.Uri => vscode.Uri.parse(`https://github.com/${REPO}/releases/tag/${encodeURIComponent(tag)}`);

export function watchForUpdates(ctx: vscode.ExtensionContext, log: (message: string) => void): vscode.Disposable {
  void sayUpdated(ctx);
  const look = () => {
    if (cfg().get<string>('extensionUpdateCheck', 'notify') !== 'off' && lookDue(Date.now(), ctx.globalState.get<number>(LAST))) void checkForUpdate(ctx, log, false);
  };
  const first = setTimeout(look, 20_000);
  const timer = setInterval(look, LOOK_MS);
  return { dispose: () => (clearTimeout(first), clearInterval(timer)) };
}

/** `asked`: the user wants an answer in any case. */
export async function checkForUpdate(ctx: vscode.ExtensionContext, log: (message: string) => void, asked: boolean): Promise<void> {
  let tag: string;
  try {
    tag = await latestTagOf(REPO);
  } catch (e) {
    // offline: the next look tries again
    if (asked) void vscode.window.showErrorMessage(tr('Could not reach GitHub to look for a new version: {0}', message(e)));
    return;
  }
  // another window may have asked meanwhile
  const due = lookDue(Date.now(), ctx.globalState.get<number>(LAST));
  await ctx.globalState.update(LAST, Date.now());
  const have = versionOf(ctx);
  if (!isNewer(tag, have)) {
    if (asked) void vscode.window.showInformationMessage(tr('Realtime TeX Plus is up to date ({0}).', have));
    return;
  }
  if (!asked && (!due || ctx.globalState.get<string>(SKIP) === tag)) return;
  log(`[update] ${tag} is available (this is ${have})`);
  const [now, what, skip] = [tr('Update Now'), tr("What's New"), tr('Skip This Version')];
  const say = () => vscode.window.showInformationMessage(tr('Realtime TeX Plus {0} is available (you have {1}).', tag.replace(/^v/, ''), have), now, what, skip);
  let pick = await say();
  if (pick === what) {
    await vscode.env.openExternal(page(tag));
    pick = await say();
  }
  if (pick === skip) await ctx.globalState.update(SKIP, tag);
  if (pick === now) await update(ctx, tag, log);
}

async function update(ctx: vscode.ExtensionContext, tag: string, log: (message: string) => void): Promise<void> {
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: tr('Updating Realtime TeX Plus to {0}…', tag.replace(/^v/, '')) }, () => installVersion(ctx.globalStorageUri.fsPath, tag));
  } catch (e) {
    log(`[update] failed: ${message(e)}`);
    const open = tr('Open the Download Page');
    if ((await vscode.window.showErrorMessage(tr('The update failed: {0}', message(e)), open)) === open) await vscode.env.openExternal(page(tag));
    return;
  }
  const reload = tr('Reload Window');
  if ((await vscode.window.showInformationMessage(tr('The new version starts when the window is reloaded.'), reload)) === reload) await vscode.commands.executeCommand('workbench.action.reloadWindow');
}

/** Download the .vsix of release `tag`, check it against its published SHA-256 and install it. */
export async function installVersion(dir: string, tag: string): Promise<void> {
  const name = `realtime-tex-plus-${tag.replace(/^v/, '')}.vsix`;
  const url = `https://github.com/${REPO}/releases/download/${encodeURIComponent(tag)}/${name}`;
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, name);
  try {
    await download(url, file, () => undefined);
    const expected = sha256For(await getText(`${url}.sha256`), name);
    if (!expected || expected !== (await sha256File(file))) throw new Error(tr('The download does not match its published checksum.'));
    await vscode.commands.executeCommand('workbench.extensions.installExtension', vscode.Uri.file(file));
  } finally {
    await fs.rm(file, { force: true }).catch(() => undefined);
  }
}

/** After an update, once: what changed. */
async function sayUpdated(ctx: vscode.ExtensionContext): Promise<void> {
  const have = versionOf(ctx);
  const before = ctx.globalState.get<string>(SEEN);
  if (before === have) return;
  await ctx.globalState.update(SEEN, have);
  if (!before || !isNewer(have, before)) return;
  const what = tr("What's New");
  if ((await vscode.window.showInformationMessage(tr('Realtime TeX Plus was updated to {0}.', have), what)) === what) await vscode.env.openExternal(page(`v${have}`));
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
