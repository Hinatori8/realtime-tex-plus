// The PDF file in a real VS Code with the released engine, Biber and Japanese names: made, called
// old, made again while typing pauses and when the preview closes.
import { existsSync, readFileSync, writeFileSync } from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import type { Api } from '../../src/extension';

type Wait = (what: string, cond: () => boolean, timeoutMs?: number) => Promise<void>;

export async function handIn(api: Api, folder: string, step: (s: string) => void, waitFor: Wait): Promise<void> {
  // a space and characters macOS may spell in two ways. Biber on Windows opens only names of the
  // system's code page, which is not Japanese on the test machines (pdfJobs.ts namesFail)
  const windows = process.platform === 'win32';
  const dir = path.join(folder, windows ? 'résumé é' : '課題 レポート');
  const main = path.join(dir, windows ? 'é libre.tex' : '自由レポート.tex');
  const pdf = main.replace(/tex$/, 'pdf');
  const tex = [
    '\\documentclass{article}',
    '\\usepackage{luatexja,amsmath}',
    '\\usepackage[backend=biber]{biblatex}',
    '\\addbibresource{ref.bib}',
    '\\begin{document}',
    '\\section{はじめに}\\label{sec:a}',
    '第\\ref{sec:nai}節で文献\\cite{kelley}を引用する。',
    '',
    'もう1つの段落です。',
    '\\printbibliography',
    '\\end{document}',
    '',
  ].join('\n');
  await vscode.workspace.fs.createDirectory(vscode.Uri.file(dir));
  writeFileSync(path.join(dir, 'ref.bib'), '@book{kelley, author={C. T. Kelley}, title={Iterative Methods}, publisher={SIAM}, year={1995}}\n');
  writeFileSync(main, tex);

  let state = '';
  const poll = setInterval(() => void api.pdf(main).then((s) => (state = `${s.state}${s.last?.reason ? ` (${s.last.reason})` : ''}`), (e) => (state = String(e))), 500);
  const reach = async (want: string, timeoutMs = 240000) => {
    try {
      await waitFor(`the PDF to be "${want}"`, () => state === want, timeoutMs);
    } catch (e) {
      throw new Error(`${(e as Error).message}; it is "${state}"`);
    }
  };
  const doc = await vscode.workspace.openTextDocument(main);
  const change = async (from: string, to: string) => {
    const ed = await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
    const at = doc.getText().indexOf(from);
    if (at < 0) throw new Error(`no ${from} in the source`);
    await ed.edit((e) => e.replace(new vscode.Range(doc.positionAt(at), doc.positionAt(at + from.length)), to));
  };
  const cfg = vscode.workspace.getConfiguration('realtimeTex');
  try {
    if (windows) {
      // Japanese names without Biber
      const ja = path.join(folder, '課題 レポート', '自由レポート.tex');
      await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(ja)));
      writeFileSync(ja, '\\documentclass{article}\r\n\\usepackage{luatexja}\r\n\\begin{document}\r\n日本語の名前。\r\n\\end{document}\r\n');
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(ja), vscode.ViewColumn.One);
      await vscode.commands.executeCommand('realtimeTex.check', ja);
      let last = '';
      const look = setInterval(() => void api.pdf(ja).then((s) => (last = s.state), (e) => (last = String(e))), 500);
      try {
        await waitFor('the PDF of a Japanese name', () => last === 'current', 240000);
      } catch (e) {
        throw new Error(`${(e as Error).message}; it is "${last}"`);
      } finally {
        clearInterval(look);
      }
      step('check: Japanese folder and file names, CRLF');
    }
    await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
    await vscode.commands.executeCommand('realtimeTex.check', main);
    await reach('flaws');
    if (!existsSync(pdf) || !readFileSync(pdf).subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new Error('no PDF');
    step('check: PDF made next to the source, ?? noticed');

    await change('sec:nai', 'sec:a');
    await reach('stale');
    await vscode.commands.executeCommand('realtimeTex.check', main);
    await reach('current');
    step('check: old after an edit, current again after the check (Biber and references done)');
    await vscode.commands.executeCommand('workbench.action.closeEditorsInOtherGroups');

    await cfg.update('pdf.delay', 5, vscode.ConfigurationTarget.Global);
    await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
    await vscode.commands.executeCommand('realtimeTex.openPreview');
    await waitFor('its session', () => api.session()?.mainFile === main, 20000);
    const s = api.session()!;
    await waitFor('its layout', () => s.status.phase === 'live' && s.model.hasLayout && s.status.convergence?.state === 'Converged' && !s.status.pending, 180000);
    await change('もう1つの段落', 'もう1つの、直した段落');
    await reach('stale', 20000);
    await waitFor('the edit to be saved', () => !doc.isDirty, 20000);
    await reach('current');
    step('while live: the edit was saved and the PDF made again on its own');

    await cfg.update('pdf.delay', 0, vscode.ConfigurationTarget.Global);
    const errors = () => vscode.languages.getDiagnostics(doc.uri).filter((d) => d.severity === vscode.DiagnosticSeverity.Error);
    const put = (at: number) => {
      const p = doc.positionAt(at);
      vscode.window.visibleTextEditors.find((e) => e.document === doc)!.selection = new vscode.Selection(p, p);
    };
    put(doc.getText().indexOf('直した段落'));
    await change('直した段落', '直した $\\nrm{x}$ 段落');
    await waitFor('the error to be found and held back', () => s.status.heldErrors! > 0, 9000);
    if (errors().length) throw new Error('an error is shown while the formula is being written');
    const t0 = Date.now();
    put(0);
    await waitFor('the error', () => errors().length > 0, 60000);
    step(`while live: an error waits until the cursor leaves the paragraph (${Date.now() - t0} ms)`);
    const marked = doc.getText(errors()[0].range);
    if (marked !== '\\nrm') throw new Error(`the error is shown at "${marked}", line ${errors()[0].range.start.line + 1}`);
    await change('直した $\\nrm{x}$ 段落', '直した段落');
    await waitFor('the error to go', () => !errors().length, 60000);
    step('while live: an error is marked at the command it is about');
    await change('直した段落', '閉じる前に直した段落');
    await reach('stale', 20000);
    api.panel()!.panel.dispose();
    await reach('current');
    if (!readFileSync(main, 'utf8').includes('閉じる前に直した段落')) throw new Error('the last edit was not saved');
    step('closing the preview: the last edit is saved and in the PDF');
  } finally {
    clearInterval(poll);
    await cfg.update('pdf.delay', undefined, vscode.ConfigurationTarget.Global);
  }
}
