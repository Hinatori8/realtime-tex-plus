// Takes the pictures of the READMEs in a real VS Code with the real engine (pictures.yml):
// needs ImageMagick, ffmpeg and a display.
import { execFile, spawn } from 'child_process';
import { mkdirSync, writeFileSync } from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import type { Api } from '../../src/extension';

type Wait = (what: string, cond: () => boolean, timeoutMs?: number) => Promise<void>;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const TEX = String.raw`\documentclass[a4paper,11pt]{ltjsarticle}
\usepackage[margin=22mm]{geometry}
\usepackage{amsmath,bm}
\begin{document}
\section{共役勾配法}
正定値対称行列 $A$ を係数とする連立一次方程式
\begin{equation}\label{eq:ls}
  A\bm{x} = \bm{b}
\end{equation}
を反復法で解く。

初期残差を求める。

\section{数値例}\label{sec:rei}
次の行列で収束の様子を調べる。
\[
  A = \begin{pmatrix}
    4 & 1 & 0 \\
    1 & 4 & 1 \\
    0 & 1 & 4
  \end{pmatrix},\quad
  \bm{b} = \begin{pmatrix} 1 \\ 2 \\ 3 \end{pmatrix}
\]
残差ノルムは単調に減るとは限らない。
\end{document}
`;

export async function pictures(api: Api, folder: string, waitFor: Wait): Promise<void> {
  const out = process.env.RTEX_E2E_OUT!;
  mkdirSync(out, { recursive: true });
  const shot = (name: string) => new Promise<void>((done, fail) => execFile('import', ['-window', 'root', path.join(out, name)], (e) => (e ? fail(e) : done())));
  const run = (id: string, ...a: unknown[]) => vscode.commands.executeCommand(id, ...a).then(undefined, () => undefined);
  const main = path.join(folder, 'main.tex');
  writeFileSync(main, TEX);
  const doc = await vscode.workspace.openTextDocument(main);
  const show = () => vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
  const at = (needle: string, after = true) => {
    const k = doc.getText().indexOf(needle);
    if (k < 0) throw new Error(`no ${needle}`);
    return doc.positionAt(k + (after ? needle.length : 0));
  };
  const type = async (text: string, ms: number) => {
    for (const c of Array.from(text)) {
      const ed = vscode.window.activeTextEditor!;
      const p = ed.selection.active;
      await ed.edit((e) => e.insert(p, c), { undoStopBefore: false, undoStopAfter: false });
      const q = doc.positionAt(doc.offsetAt(p) + c.length);
      ed.selection = new vscode.Selection(q, q);
      await sleep(ms);
    }
  };
  const replace = async (from: string, to: string) => {
    const ed = await show();
    await ed.edit((e) => e.replace(new vscode.Range(at(from, false), at(from)), to));
  };
  for (const c of ['workbench.action.closeAuxiliaryBar', 'workbench.action.closeSidebar', 'workbench.action.closePanel']) await run(c);
  await show();
  await run('realtimeTex.openPreview');
  await waitFor('a session', () => api.session()?.mainFile === main, 20000);
  const s = api.session()!;
  const settled = () => waitFor('the layout', () => s.status.phase === 'live' && s.model.hasLayout && s.status.convergence?.state === 'Converged' && !s.status.pending, 240000);
  await settled();
  let state = '';
  const poll = setInterval(() => void api.pdf(main).then((x) => (state = x.state), () => undefined), 500);
  const pdf = (want: string) => waitFor(`the PDF to be ${want}`, () => state === want, 240000);
  await vscode.workspace.getConfiguration('realtimeTex').update('pdf.delay', 2, vscode.ConfigurationTarget.Global);
  await replace('初期残差を求める', '初期残差を計算する');
  await replace('初期残差を計算する', '初期残差を求める');
  await pdf('current');
  await sleep(2500);
  await run('notifications.clearAll');

  // 1. typing
  const ed = await show();
  const p = at('初期残差を求める。');
  ed.selection = new vscode.Selection(p, p);
  const film = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-framerate', '15', '-video_size', process.env.RTEX_E2E_SCREEN ?? '1440x860', '-i', process.env.DISPLAY!, path.join(out, 'typing.mkv')], { stdio: ['pipe', 'inherit', 'inherit'] });
  await sleep(1200);
  await type('近似解の初期値を', 130);
  await type(' $\\bm{x}_0 = \\bm{0}$ ', 110);
  await type('とすると、', 130);
  await type('$\\bm{r}_0 = \\bm{b} - A\\bm{x}_0 = \\bm{b}$ ', 110);
  await type('となる。', 130);
  await sleep(1500);
  film.stdin!.write('q');
  await new Promise((r) => film.once('exit', r));
  await settled();
  await pdf('current');
  await sleep(2500);
  await shot('live.png');

  // 2. a matrix as a table
  const m = at('4 & 1 & 0');
  (await show()).selection = new vscode.Selection(m, m);
  await run('realtimeTex.editMatrix');
  await sleep(6000);
  await replace('0 & 1 & 4', '0 & 1 & 5');
  await run('realtimeTex.editMatrix');
  await settled();
  await sleep(3000);
  await run('notifications.clearAll');
  await shot('matrix.png');
  await run('workbench.action.closePanel');

  // 3. an error, explained
  await replace('残差ノルムは', '残差ノルム $\\nrm{\\bm{r}_k}$ は');
  await waitFor('the error', () => vscode.languages.getDiagnostics(doc.uri).some((d) => d.severity === vscode.DiagnosticSeverity.Error), 60000);
  await run('workbench.actions.view.problems');
  const bad = at('\\nrm');
  const e3 = await show();
  e3.selection = new vscode.Selection(bad, bad);
  e3.revealRange(new vscode.Range(bad, bad), vscode.TextEditorRevealType.InCenter);
  await sleep(4000);
  await run('notifications.clearAll');
  await shot('error.png');
  await run('workbench.action.closePanel');

  // 4. the check
  await replace('$\\nrm{\\bm{r}_k}$ ', '$\\|\\bm{r}_k\\|_2$ ');
  await replace('とは限らない。', 'とは限らない（第\\ref{sec:kekka}節）。\n\nTODO: 収束のグラフを入れる');
  await settled();
  await run('realtimeTex.check', main);
  await pdf('flaws');
  clearInterval(poll);
  await show();
  await sleep(4000);
  await run('notifications.clearAll');
  await shot('check.png');
}
