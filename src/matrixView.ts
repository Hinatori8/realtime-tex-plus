// The matrix table in the bottom panel (webview/matrix.ts): shows the matrix at the cursor and
// writes every change to the source, so that the live preview follows.
import { randomBytes } from 'crypto';
import * as vscode from 'vscode';
import { isTexDocument } from './config';
import { getLang, tr } from './i18n';
import { findMatrix, inMath, type Matrix, matrixNear, writeMatrix } from './matrix';

const OPEN = 'realtimeTex.matrixOpen';
export const MATRIX_VIEW = 'realtimeTex.matrix';

type FromTable = { type: 'ready' } | { type: 'change'; id: number; env: string; rows: string[][] } | { type: 'done' };

export class MatrixView implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | undefined;
  private at: { doc: vscode.TextDocument; matrix: Matrix; column: vscode.ViewColumn | undefined; id: number; /** The matrix as it stands in the source. */ text: string; /** What was put around a new one. */ around?: [string, string] } | undefined;
  private ids = 0;
  /** Our own edit under way: what it puts where. */
  private own: { offset: number; text: string } | undefined;
  private first = true;
  /** The bottom panel was closed before; close it again afterwards. */
  private hidePanel = false;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly subs: vscode.Disposable[] = [];

  constructor(private readonly ctx: vscode.ExtensionContext) {
    this.subs.push(
      vscode.window.registerWebviewViewProvider(MATRIX_VIEW, this, { webviewOptions: { retainContextWhenHidden: true } }),
      vscode.workspace.onDidChangeTextDocument((e) => this.onEdit(e)),
      vscode.workspace.onDidCloseTextDocument((d) => d === this.at?.doc && this.close()),
    );
    void vscode.commands.executeCommand('setContext', OPEN, false);
  }

  /** Edit the matrix at the cursor, or put a new one there. */
  async open(panel?: { shown: boolean }): Promise<void> {
    const ed = vscode.window.activeTextEditor;
    if (!ed || !isTexDocument(ed.document)) {
      void vscode.window.showWarningMessage(tr('Put the cursor in a matrix, or where a new one should go.'));
      return;
    }
    const doc = ed.document;
    let offset = doc.offsetAt(ed.selection.active);
    let found = matrixNear(doc.getText(), offset);
    let around: [string, string] | undefined;
    if (found && 'refused' in found) {
      const why = {
        comment: 'This matrix has comments in it. Edit it in the source, so that none is lost.',
        special: 'This matrix uses rules, row spacing or merged cells, which the table cannot show. Edit it in the source.',
        size: 'This matrix is too large for the table. Edit it in the source.',
        columns: 'This array has rules or special columns, which the table cannot show. Edit it in the source.',
      }[found.refused];
      void vscode.window.showWarningMessage(tr(why));
      return;
    }
    if (!found) {
      const eol = doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
      const empty = writeMatrix({ env: 'pmatrix', opts: '', rows: [['', ''], ['', '']], style: { multiline: true, indent: '  ', endIndent: '', tight: false, trailing: false, eol } });
      const math = inMath(doc.getText(), offset);
      const lineEmpty = doc.lineAt(ed.selection.active).isEmptyOrWhitespace;
      const [before, after] = math ? ['', ''] : [`${lineEmpty ? '' : eol}\\[${eol}`, `${eol}\\]${lineEmpty ? '' : eol}`];
      const ok = await ed.edit((e) => e.insert(ed.selection.active, before + empty + after));
      if (!ok) return;
      around = [before, after];
      offset += before.length + 1;
      found = findMatrix(doc.getText(), offset);
      if (!found || !('matrix' in found)) return;
      found.matrix.style.indent = '  '; // empty cells look like more of it
    }
    this.at = { doc, matrix: found.matrix, column: ed.viewColumn, id: ++this.ids, text: doc.getText().slice(found.matrix.start, found.matrix.end), around };
    this.hidePanel = panel?.shown === false;
    this.first = true;
    await vscode.commands.executeCommand('setContext', OPEN, true);
    // VS Code needs a moment to make the tab once the context allows it, and ignores a focus before
    for (let i = 0; i < 30; i++) {
      await vscode.commands.executeCommand(`${MATRIX_VIEW}.focus`);
      if (this.view?.visible) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    this.send(true);
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.title = tr('Matrix');
    const w = view.webview;
    w.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.ctx.extensionUri, 'dist'), vscode.Uri.joinPath(this.ctx.extensionUri, 'media')] };
    const nonce = randomBytes(16).toString('base64');
    const uri = (...p: string[]) => w.asWebviewUri(vscode.Uri.joinPath(this.ctx.extensionUri, ...p));
    w.html = `<!DOCTYPE html>
<html lang="${getLang()}">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${w.cspSource}; script-src 'nonce-${nonce}'">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${uri('media', 'matrix.css')}">
</head>
<body data-lang="${getLang()}"><script nonce="${nonce}" src="${uri('dist', 'matrix.js')}"></script></body>
</html>`;
    w.onDidReceiveMessage((m: FromTable) => {
      if (m.type === 'ready') this.send(true);
      else if (m.type === 'done') void this.done();
      else if (m.id === this.at?.id) this.queue = this.queue.then(() => this.write(m.id, m.env, m.rows)).catch(() => undefined);
    });
    view.onDidDispose(() => (this.view = undefined));
  }

  dispose(): void {
    for (const s of this.subs) s.dispose();
  }

  /** `focus`: the user came to edit here. Never take the focus while they type in the source. */
  private send(focus = false): void {
    if (this.at) void this.view?.webview.postMessage({ type: 'matrix', focus, id: this.at.id, env: this.at.matrix.env, rows: this.at.matrix.rows });
  }

  private async write(id: number, env: string, rows: string[][]): Promise<void> {
    const at = this.at;
    if (!at || at.id !== id) return; // about another matrix, or an older state of this one
    const text = writeMatrix({ ...at.matrix, env, rows });
    if (text === at.text) return;
    const range = new vscode.Range(at.doc.positionAt(at.matrix.start), at.doc.positionAt(at.matrix.end));
    // never write over anything but the matrix as it was read or last written
    if (at.doc.getText(range) !== at.text) return this.follow();
    this.own = { offset: at.matrix.start, text };
    try {
      const ed = vscode.window.visibleTextEditors.find((e) => e.document === at.doc);
      let ok: boolean;
      // one step back undoes the whole visit to the table
      if (ed) ok = await ed.edit((e) => e.replace(range, text), { undoStopBefore: this.first, undoStopAfter: false });
      else {
        const edit = new vscode.WorkspaceEdit();
        edit.replace(at.doc.uri, range, text);
        ok = await vscode.workspace.applyEdit(edit);
      }
      if (!ok) return;
      this.first = false;
      at.matrix = { ...at.matrix, env, rows };
    } finally {
      this.own = undefined;
    }
  }

  private onEdit(e: vscode.TextDocumentChangeEvent): void {
    const at = this.at;
    if (!at || e.document !== at.doc || !e.contentChanges.length) return;
    for (const c of e.contentChanges) {
      if (this.own && c.rangeOffset === this.own.offset && c.text === this.own.text) {
        at.text = c.text;
        at.matrix.end = at.matrix.start + c.text.length;
        this.own = undefined;
      } else if (c.rangeOffset + c.rangeLength <= at.matrix.start) {
        const by = c.text.length - c.rangeLength;
        at.matrix.start += by;
        at.matrix.end += by;
      }
    }
    if (at.doc.getText().slice(at.matrix.start, at.matrix.end) !== at.text) this.follow();
  }

  /** The matrix itself was changed in the source (typing there, an undo): show that. */
  private follow(): void {
    const at = this.at;
    if (!at) return;
    const found = findMatrix(at.doc.getText(), at.matrix.start + 1);
    if (!found || !('matrix' in found) || found.matrix.start !== at.matrix.start) {
      void vscode.window.showInformationMessage(tr('The matrix was changed or removed in the source, so the table was closed.'));
      this.close();
      return;
    }
    at.matrix = found.matrix;
    at.text = at.doc.getText().slice(found.matrix.start, found.matrix.end);
    at.id = ++this.ids; // what the table had in flight is about the old text
    this.send();
  }

  private async done(): Promise<void> {
    await this.queue;
    const at = this.at;
    this.close();
    if (!at) return;
    const end = at.doc.positionAt(at.matrix.end);
    const ed = await vscode.window.showTextDocument(at.doc, { viewColumn: at.column, selection: new vscode.Range(end, end) });
    // a new matrix nothing was put in: leave no empty one behind
    if (at.around && at.matrix.rows.every((r) => r.every((c) => !c))) {
      const [before, after] = at.around;
      const all = new vscode.Range(at.doc.positionAt(at.matrix.start - before.length), at.doc.positionAt(at.matrix.end + after.length));
      if (at.doc.getText(all) === before + at.text + after) await ed.edit((e) => e.delete(all));
    }
  }

  private close(): void {
    this.at = undefined;
    if (this.hidePanel) void vscode.commands.executeCommand('workbench.action.closePanel');
    this.hidePanel = false;
    void vscode.commands.executeCommand('setContext', OPEN, false);
  }
}

/** "Edit matrix as a table" in the lightbulb menu of a matrix. */
export const matrixActions: vscode.CodeActionProvider = {
  provideCodeActions(doc, range) {
    const found = matrixNear(doc.getText(), doc.offsetAt(range.start));
    if (!found || !('matrix' in found)) return [];
    const a = new vscode.CodeAction(tr('Edit matrix as a table'), vscode.CodeActionKind.RefactorRewrite);
    a.command = { command: 'realtimeTex.editMatrix', title: a.title };
    return [a];
  },
};
