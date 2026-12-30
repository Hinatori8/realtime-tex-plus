// An installed copy of this extension updates itself to the latest release, in a real VS Code.
// argv: the .vsix to start from; its version must be older than the latest release.
import { downloadAndUnzipVSCode, resolveCliArgsFromVSCodeExecutablePath, runTests } from '@vscode/test-electron';
import { spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import * as os from 'os';
import * as path from 'path';

function logs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? logs(path.join(dir, d.name)) : d.name.endsWith('.log') ? [path.join(dir, d.name)] : []));
}

async function main(): Promise<void> {
  const from = path.resolve(process.argv[2]);
  const work = mkdtempSync(path.join(os.tmpdir(), 'rtex-up-'));
  const [userData, extensions, workspace, dev] = ['user-data', 'extensions', 'report', 'dev'].map((d) => path.join(work, d));
  for (const d of [path.join(userData, 'User'), extensions, workspace, dev]) mkdirSync(d, { recursive: true });
  writeFileSync(path.join(userData, 'User', 'settings.json'), JSON.stringify({ 'realtimeTex.language': 'en', 'realtimeTex.extensionUpdateCheck': 'off', 'chat.disableAIFeatures': true, 'workbench.startupEditor': 'none', 'security.workspace.trust.enabled': false }));
  writeFileSync(path.join(workspace, 'main.tex'), '\\documentclass{article}\n\\begin{document}\nText.\n\\end{document}\n');
  // the tests need an extension under development; the real one is installed
  writeFileSync(path.join(dev, 'package.json'), JSON.stringify({ name: 'update-test', publisher: 'test', version: '0.0.1', engines: { vscode: '^1.85.0' } }));
  const vscodeExecutablePath = await downloadAndUnzipVSCode();
  const where = ['--user-data-dir', userData, '--extensions-dir', extensions];
  const [cli] = resolveCliArgsFromVSCodeExecutablePath(vscodeExecutablePath);
  const r = spawnSync(cli, [...where, '--install-extension', from], { encoding: 'utf8', shell: process.platform === 'win32' });
  console.log(r.stdout, r.stderr);
  if (r.status !== 0) throw new Error(`could not install ${from}`);
  try {
    await runTests({
      vscodeExecutablePath,
      extensionDevelopmentPath: dev,
      extensionTestsPath: path.resolve(__dirname, 'updateSuite.js'),
      launchArgs: [workspace, ...where, '--disable-gpu'],
      extensionTestsEnv: { RTEX_E2E_EXTENSIONS: extensions },
    });
  } catch (e) {
    for (const log of logs(path.join(userData, 'logs')).filter((f) => /Realtime TeX|sharedprocess|exthost\.log|renderer|main\.log/.test(f))) console.error(`----- ${log}\n${readFileSync(log, 'utf8').split('\n').slice(-60).join('\n')}`);
    throw e;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
