import { existsSync, readdirSync } from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Shorter than the time limit in src/selfUpdate.ts: giving up is no success. */
const LIMIT_MS = 90_000;

export async function run(): Promise<void> {
  const home = process.env.RTEX_E2E_EXTENSIONS!;
  const ours = () => (existsSync(home) ? readdirSync(home) : []).filter((n) => n.startsWith('hinatori8.realtime-tex-plus-'));
  const ext = vscode.extensions.getExtension('hinatori8.realtime-tex-plus')!;
  const before = ours();
  console.log(`[update] VS Code ${vscode.version}, starting from ${ext.packageJSON.version}: ${before.join(', ')}`);
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(path.join(vscode.workspace.workspaceFolders![0].uri.fsPath, 'main.tex')));
  await ext.activate();
  await sleep(2000);
  await vscode.commands.executeCommand('notifications.clearAll');
  let ended = false;
  void vscode.commands.executeCommand('realtimeTex.checkForUpdate').then(() => (ended = true));
  await sleep(6000);
  if (ended) throw new Error('no update was offered');
  await vscode.commands.executeCommand('notification.acceptPrimaryAction'); // Update Now
  const t0 = Date.now();
  const fresh = () => ours().filter((n) => !before.includes(n));
  while (!fresh().length) {
    if (Date.now() - t0 > LIMIT_MS) throw new Error(`nothing was installed: ${readdirSync(home).join(', ')}`);
    await sleep(200);
  }
  console.log(`[update] ${fresh().join(', ')} is there after ${Date.now() - t0} ms`);
  // the progress ends, and the offer to reload can be dismissed
  while (!ended) {
    if (Date.now() - t0 > LIMIT_MS) throw new Error('installed, but the progress notification stays');
    await sleep(1000);
    await vscode.commands.executeCommand('notifications.clearAll');
  }
  console.log(`[update] ✓ done after ${Date.now() - t0} ms`);
}
