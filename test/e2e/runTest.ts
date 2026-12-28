// Runs the integration suite in a real VS Code with the real rtex engine.
// Needs RTEX_E2E_SERVER (the rtex binary) and RTEX_E2E_TEXLIVE_BIN (folder with lualatex);
// on Linux run it under xvfb-run.
import { runTests } from '@vscode/test-electron';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import * as os from 'os';
import * as path from 'path';

async function main(): Promise<void> {
  const root = path.resolve(__dirname, '..', '..');
  const server = process.env.RTEX_E2E_SERVER;
  const tlbin = process.env.RTEX_E2E_TEXLIVE_BIN ?? '';
  if (!server) throw new Error('set RTEX_E2E_SERVER to the rtex binary');
  const work = mkdtempSync(path.join(os.tmpdir(), 'rtex-e2e-'));
  const workspace = path.join(work, 'report');
  // the full suite deletes files right after closing their preview: nothing may be saved or built then
  const full = !process.env.RTEX_E2E_ONLY;
  const pictures = ['pictures', 'promo'].includes(process.env.RTEX_E2E_ONLY ?? '');
  if (pictures) mkdirSync(workspace);
  else cpSync(path.join(root, 'test', 'e2e', 'fixture'), workspace, { recursive: true });
  const userData = path.join(work, 'user-data');
  const extensions = path.join(work, 'extensions');
  mkdirSync(path.join(userData, 'User'), { recursive: true });
  writeFileSync(
    path.join(userData, 'User', 'settings.json'),
    JSON.stringify({
      'realtimeTex.serverPath': server,
      'realtimeTex.texliveBin': tlbin,
      'realtimeTex.language': pictures ? 'ja' : 'en',
      ...(pictures ? { 'editor.minimap.enabled': false, 'editor.wordWrap': 'on', 'editor.fontSize': 20, 'editor.lineHeight': 1.6, 'editor.fontFamily': "'DejaVu Sans Mono', 'Noto Sans CJK JP'", 'editor.glyphMargin': false, 'editor.folding': false, 'editor.lineNumbersMinChars': 3, 'editor.lineDecorationsWidth': 6, 'editor.scrollBeyondLastLine': true, 'editor.stickyScroll.enabled': false, 'editor.guides.indentation': false, 'editor.renderLineHighlight': 'none', 'editor.quickSuggestions': { other: 'off', comments: 'off', strings: 'off' }, 'editor.suggestOnTriggerCharacters': false, 'editor.occurrencesHighlight': 'off', 'editor.cursorBlinking': 'solid', 'editor.scrollbar.vertical': 'hidden', 'editor.overviewRulerBorder': false, 'editor.hideCursorInOverviewRuler': true, 'scm.diffDecorations': 'none', 'breadcrumbs.enabled': false, 'workbench.editor.showTabs': 'none', 'workbench.activityBar.location': 'hidden', 'workbench.statusBar.visible': false, 'window.menuBarVisibility': 'hidden', 'window.commandCenter': false, 'workbench.layoutControl.enabled': false, 'window.customTitleBarVisibility': 'never', 'window.titleBarStyle': 'native', 'workbench.colorTheme': 'Default Dark Modern' } : {}),
      ...(full ? { 'realtimeTex.autoSaveDelay': 0, 'realtimeTex.pdf.onClose': false, 'realtimeTex.pdf.delay': 0, 'realtimeTex.pdf.interval': 0 } : {}),
      'realtimeTex.extensionUpdateCheck': 'off',
      'chat.disableAIFeatures': true,
      'workbench.secondarySideBar.defaultVisibility': 'hidden',
      'workbench.startupEditor': 'none',
      'security.workspace.trust.enabled': false,
      'window.zoomLevel': pictures ? 1 : 0,
    }),
  );
  try {
    await runTests({
      extensionDevelopmentPath: root,
      extensionTestsPath: path.join(root, 'out', 'e2e', 'suite.js'),
      launchArgs: [workspace, '--user-data-dir', userData, '--extensions-dir', extensions, '--disable-extensions', '--disable-gpu'],
      extensionTestsEnv: { RTEX_E2E_EXTENSIONS: extensions, RTEX_E2E_ONLY: process.env.RTEX_E2E_ONLY ?? '', RTEX_E2E_OUT: process.env.RTEX_E2E_OUT ?? path.join(work, 'shots') },
    });
  } catch (e) {
    // the extension's output channel (what rtex said) is the first thing to read on a failure
    for (const log of findFiles(path.join(userData, 'logs'), /Realtime TeX\.log$/)) {
      console.error(`----- ${log}\n${readFileSync(log, 'utf8').split('\n').slice(-150).join('\n')}`);
    }
    throw e;
  }
}

function findFiles(dir: string, re: RegExp): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? findFiles(p, re) : re.test(d.name) ? [p] : [];
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
