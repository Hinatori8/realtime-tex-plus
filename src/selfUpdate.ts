// New versions of this extension. It is not on the Marketplace, so VS Code does not update it:
// ask GitHub after every start, say so, and install the new .vsix when the user wants it.
import { promises as fs } from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { cfg } from './config';
import { tr } from './i18n';
import { download, getText, latestTagOf, sha256File } from './prebuilt';
import { isNewer, sha256For } from './release';
import { answered, mayTell, watch } from './updateLook';
import { TooLong, within } from './within';

const REPO = 'Hinatori8/realtime-tex-plus';
const LAST = 'realtimeTex.self.lastCheck';
const SKIP = 'realtimeTex.self.skip';
const SEEN = 'realtimeTex.self.version';

const versionOf = (ctx: vscode.ExtensionContext): string => String(ctx.extension.packageJSON.version);
const page = (tag: string): vscode.Uri => vscode.Uri.parse(`https://github.com/${REPO}/releases/tag/${encodeURIComponent(tag)}`);

export function watchForUpdates(ctx: vscode.ExtensionContext, log: (message: string) => void): vscode.Disposable {
  void sayUpdated(ctx);
  return watch(
    {
      store: ctx.globalState,
      key: LAST,
      enabled: () => cfg().get<string>('extensionUpdateCheck', 'notify') !== 'off',
      newest: async () => {
        const tag = await latestTagOf(REPO);
        return isNewer(tag, versionOf(ctx)) && ctx.globalState.get<string>(SKIP) !== tag ? { id: tag, text: tag } : undefined;
      },
      offer: ({ id }) => void offer(ctx, id, log),
    },
    20_000,
  );
}

/** The command: the user wants an answer in any case. */
export async function checkForUpdate(ctx: vscode.ExtensionContext, log: (message: string) => void): Promise<void> {
  let tag: string;
  try {
    tag = await latestTagOf(REPO);
  } catch (e) {
    void vscode.window.showErrorMessage(tr('Could not reach GitHub to look for a new version: {0}', message(e)));
    return;
  }
  const now = Date.now();
  await answered(ctx.globalState, LAST, now);
  const have = versionOf(ctx);
  if (!isNewer(tag, have)) {
    void vscode.window.showInformationMessage(tr('Realtime TeX Plus is up to date ({0}).', have));
    return;
  }
  await mayTell(ctx.globalState, LAST, tag, now);
  await offer(ctx, tag, log);
}

async function offer(ctx: vscode.ExtensionContext, tag: string, log: (message: string) => void): Promise<void> {
  const have = versionOf(ctx);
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
  const open = tr('Open the Download Page');
  const reload = tr('Reload Window');
  let pick: string | undefined;
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: tr('Updating Realtime TeX Plus to {0}…', tag.replace(/^v/, '')) }, (progress) =>
      installVersion(ctx.globalStorageUri.fsPath, tag, (message) => {
        log(`[update] ${message}`);
        progress.report({ message });
      }),
    );
    log('[update] installed');
    pick = await vscode.window.showInformationMessage(tr('The new version starts when the window is reloaded.'), reload);
  } catch (e) {
    log(`[update] failed: ${message(e)}`);
    pick =
      e instanceof TooLong
        ? await vscode.window.showWarningMessage(tr('VS Code has not finished installing the update. Reload the window. If you still have the old version then, install the .vsix file from the download page.'), reload, open)
        : await vscode.window.showErrorMessage(tr('The update failed: {0}', message(e)), open);
  }
  if (pick === open) await vscode.env.openExternal(page(tag));
  if (pick === reload) await vscode.commands.executeCommand('workbench.action.reloadWindow');
}

/** VS Code installs a .vsix in seconds, but has no time limit of its own. */
const INSTALL_MS = 2 * 60_000;

/** Download the .vsix of release `tag`, check it against its published SHA-256 and install it.
 * Throws TooLong when VS Code does not finish. */
export async function installVersion(dir: string, tag: string, say: (message: string) => void = () => undefined): Promise<void> {
  const name = `realtime-tex-plus-${tag.replace(/^v/, '')}.vsix`;
  const url = `https://github.com/${REPO}/releases/download/${encodeURIComponent(tag)}/${name}`;
  await fs.mkdir(dir, { recursive: true });
  // left by an installation that did not finish
  for (const f of await fs.readdir(dir)) if (/^realtime-tex-plus-.*\.vsix$/.test(f)) await fs.rm(path.join(dir, f), { force: true }).catch(() => undefined);
  const file = path.join(dir, name);
  let reading = false;
  try {
    say(tr('Downloading…'));
    await download(url, file, () => undefined);
    const expected = sha256For(await getText(`${url}.sha256`), name);
    if (!expected || expected !== (await sha256File(file))) throw new Error(tr('The download does not match its published checksum.'));
    say(tr('Installing…'));
    await within(vscode.commands.executeCommand('workbench.extensions.installExtension', vscode.Uri.file(file)), INSTALL_MS);
  } catch (e) {
    reading = e instanceof TooLong;
    throw e;
  } finally {
    // VS Code may still get to it
    if (!reading) await fs.rm(file, { force: true }).catch(() => undefined);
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
