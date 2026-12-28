// Films the features in a real VS Code with the real engine, for the announcement video.
import { execFile, spawn } from 'child_process';
import { mkdirSync, writeFileSync } from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import type { Api } from '../../src/extension';

type Wait = (what: string, cond: () => boolean, timeoutMs?: number) => Promise<void>;
type Op = string | { cmd: string } | { pair: [string, string] } | { right: number } | { wait: number };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const body = (s: string) => String.raw`\documentclass[11pt]{ltjsarticle}
\usepackage[paperwidth=120mm,paperheight=150mm,margin=9mm,top=6mm,nohead,nofoot]{geometry}
\usepackage{amsmath,bm}
\begin{document}
` + s + '\n\\end{document}\n';

const LIVE = body(String.raw`\section{収束の速さ}
共役勾配法の誤差は、
\[  \]
で押さえられる。`);
const MATRIX = body(String.raw`係数行列は、次のとおり。
\[
  A = \begin{pmatrix}
    1 & 0 \\
    0 & 1
  \end{pmatrix}
\]`);
const ERROR = body(String.raw`\section{残差}
反復ごとに残差を測る。

残差ノルムは単調に減るとは限らない。`);
const CHECK = body(String.raw`\section{実験結果}
残差の変化を第\ref{sec:zu}節に示す。
提案手法は、反復回数が少ない。

TODO: 考察を書く

\section{残差のグラフ}
反復ごとの残差を描いた。`);

export async function promo(api: Api, folder: string, waitFor: Wait): Promise<void> {
  const out = process.env.RTEX_E2E_OUT!;
  mkdirSync(out, { recursive: true });
  const sh = (cmd: string, ...a: string[]) => new Promise<void>((done) => execFile(cmd, a, (e) => (e && console.log(`${cmd}: ${e.message}`), done())));
  const shot = (name: string) => sh('import', '-window', 'root', path.join(out, name));
  const run = (id: string, ...a: unknown[]) => vscode.commands.executeCommand(id, ...a).then(undefined, (e) => console.log(`${id}: ${e}`));
  const film = async (name: string, f: () => Promise<void>) => {
    await run('notifications.clearAll');
    const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', '30', '-video_size', process.env.RTEX_E2E_SCREEN!, '-i', process.env.DISPLAY!, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '8', '-pix_fmt', 'yuv444p', path.join(out, `${name}.mkv`)], { stdio: ['pipe', 'inherit', 'inherit'] });
    await sleep(1500);
    try {
      await f();
    } finally {
      p.stdin!.write('q');
      await new Promise((r) => p.once('exit', r));
    }
    console.log(`[promo] ${name}`);
  };
  const cfg = (k: string, v: unknown) => vscode.workspace.getConfiguration().update(k, v, vscode.ConfigurationTarget.Global);
  const main = path.join(folder, 'main.tex');
  writeFileSync(main, LIVE);
  const doc = await vscode.workspace.openTextDocument(main);
  const show = () => vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
  const at = (needle: string, plus = needle.length) => {
    const k = doc.getText().indexOf(needle);
    if (k < 0) throw new Error(`no ${needle}`);
    return doc.positionAt(k + plus);
  };
  const put = (p: vscode.Position) => (vscode.window.activeTextEditor!.selection = new vscode.Selection(p, p));
  const insert = async (text: string, back = 0) => {
    const p = vscode.window.activeTextEditor!.selection.active;
    await vscode.window.activeTextEditor!.edit((e) => e.insert(p, text), { undoStopBefore: false, undoStopAfter: false });
    put(doc.positionAt(doc.offsetAt(p) + text.length - back));
  };
  // a steady hand with small differences, the same in every run
  let n = 0;
  const beat = (ms: number) => sleep(ms * (0.75 + 0.5 * Math.abs(Math.sin(++n * 12.9898))));
  const times: Record<string, number[]> = {};
  let t0 = 0;
  let clip = '';
  const key = () => (times[clip] ??= []).push(Date.now() - t0);
  const type = async (ops: Op[], ms: number) => {
    for (const op of ops) {
      if (typeof op === 'string') for (const c of Array.from(op)) await insert(c), key(), await beat(ms);
      else if ('cmd' in op) await insert(op.cmd), key(), await beat(ms * 1.6);
      else if ('pair' in op) await insert(op.pair[0] + op.pair[1], op.pair[1].length), key(), await beat(ms * 1.3);
      else if ('right' in op) put(doc.positionAt(doc.offsetAt(vscode.window.activeTextEditor!.selection.active) + op.right)), await beat(ms);
      else await sleep(op.wait);
    }
  };
  const s = () => api.session()!;
  const settled = () => waitFor('the layout', () => s().status.phase === 'live' && s().model.hasLayout && s().status.convergence?.state === 'Converged' && !s().status.pending, 240000);
  const load = async (text: string, top: string) => {
    const ed = await show();
    await ed.edit((e) => e.replace(new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), text));
    await sleep(3000);
    await settled();
    const p = at(top, 0);
    put(p);
    vscode.window.activeTextEditor!.revealRange(new vscode.Range(p, p), vscode.TextEditorRevealType.AtTop);
    await sleep(2500);
  };
  const begin = (name: string) => ((clip = name), (t0 = Date.now()));

  await run('workbench.action.toggleFullScreen');
  for (const c of ['workbench.action.closeAuxiliaryBar', 'workbench.action.closeSidebar', 'workbench.action.closePanel']) await run(c);
  await show();
  await run('realtimeTex.openPreview');
  await waitFor('a session', () => api.session()?.mainFile === main, 20000);
  await run('vscode.setEditorLayout', { orientation: 1, groups: [{ size: 0.44 }, { size: 0.56 }] });
  await cfg('realtimeTex.pdf.delay', 0);
  await settled();
  await sleep(3000);

  // 1. typing
  await load(LIVE, '\\section');
  put(at('\\[ '));
  await sleep(500);
  await shot('live0.png');
  const B: Op = { pair: ['{', '}'] };
  if (Date.now() < 0) await film('live', async () => {
    begin('live');
    const c = (cmd: string): Op => ({ cmd });
    const p2 = (a: string, b: string): Op => ({ pair: [a, b] });
    await type([c('\\|'), p2('\\bm{', '}'), 'e', { right: 1 }, c('_k'), c('\\|'), c('_A'), ' ', c('\\le'), ' 2 ', p2('\\left( ', ' \\right)'), p2('\\frac{', '}{}'), p2('\\sqrt{', '}'), c('\\kappa'), { right: 1 }, '-1', { right: 2 }, p2('\\sqrt{', '}'), c('\\kappa'), { right: 1 }, '+1', { right: 9 }, c('^k'), ' ', c('\\|'), p2('\\bm{', '}'), 'e', { right: 1 }, c('_0'), c('\\|'), c('_A'), { wait: 450 }], 130);
    put(at('で押さえられる。'));
    await sleep(300);
    await type(['条件数 ', c('$\\kappa$'), ' が小さいほど、速く収束する。'], 95);
    await sleep(1800);
  });
  await shot('live1.png');

  // 2. a matrix as a table
  await load(MATRIX, '係数行列');
  put(at('1 & 0'));
  await run('realtimeTex.editMatrix');
  await sleep(4000);
  await shot('matrix0.png');
  await vscode.env.clipboard.writeText('[4 -1 0; -1 4 -1; 0 -1 4]');
  await film('matrix', async () => {
    begin('matrix');
    for (const k of ['4', 'Tab', 'minus', '1', 'Tab', 'minus', '1', 'Tab', '4']) await sh('xdotool', 'key', k), key(), await beat(k === 'Tab' ? 260 : 200);
    await sleep(1100);
    for (let i = 0; i < 3; i++) await sh('xdotool', 'key', 'shift+Tab');
    await sleep(500);
    await sh('xdotool', 'key', 'ctrl+v');
    key();
    await sleep(3000);
  });
  await shot('matrix1.png');
  await run('workbench.action.closePanel');

  if (Date.now() > 0) return;
  // 3. an error, explained
  await load(ERROR, '\\section');
  put(at('残差ノルム'));
  await film('error', async () => {
    begin('error');
    await type([' $\\nrm', B, '\\bm', B, 'r', { right: 1 }, '_k', { right: 1 }, '$ '], 95);
    await waitFor('the error', () => vscode.languages.getDiagnostics(doc.uri).some((d) => d.severity === vscode.DiagnosticSeverity.Error), 60000);
    await sleep(700);
    put(at('\\nrm', 2));
    await run('editor.action.showHover');
    await sleep(3000);
  });
  await shot('error1.png');
  await run('workbench.actions.view.problems');
  await show();
  await sleep(2000);
  await shot('error2.png');
  await run('workbench.action.closePanel');

  await run('editor.action.hideHover');
  // 4. the check
  await run('vscode.setEditorLayout', { orientation: 1, groups: [{ size: 0.38 }, { size: 0.62 }] });
  await load(CHECK, '\\section');
  let state = '';
  const poll = setInterval(() => void api.pdf(main).then((x) => (state = x.state), () => undefined), 300);
  await shot('check0.png');
  await film('check', async () => {
    begin('check');
    await run('realtimeTex.check', main);
    await waitFor('the check', () => state === 'flaws', 240000);
    await sleep(3000);
  });
  await shot('check1.png');
  const edit = new vscode.WorkspaceEdit();
  edit.replace(doc.uri, new vscode.Range(at('TODO: 考察を書く\n\n', 0), at('TODO: 考察を書く\n\n')), '');
  edit.insert(doc.uri, at('\\section{残差のグラフ}'), '\\label{sec:zu}');
  await vscode.workspace.applyEdit(edit);
  await sleep(3000);
  await film('ready', async () => {
    begin('ready');
    await run('realtimeTex.check', main);
    await waitFor('the check', () => state === 'current', 240000);
    await sleep(3500);
  });
  await shot('ready1.png');
  clearInterval(poll);
  writeFileSync(path.join(out, 'times.json'), JSON.stringify(times));
}
