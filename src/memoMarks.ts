// Memos in the editor (memo.ts): written and changed in an input box, and marked in the source.
import * as vscode from 'vscode';
import { isTexDocument } from './config';
import { getLang, tr } from './i18n';
import { memoComment, memoPlace, memos } from './memo';

/** Write a memo about the line of the selection, or change the one it has. `at`: the memo's line. */
export async function editMemo(at?: number): Promise<void> {
  const ed = vscode.window.activeTextEditor;
  if (!ed || !isTexDocument(ed.document)) {
    void vscode.window.showWarningMessage(tr('Select a line in a .tex file first.'));
    return;
  }
  const doc = ed.document;
  const { version } = doc;
  const line = at ?? ed.selection.start.line;
  const all = memos(doc.getText());
  // the memo above a line is the one about it
  const on = all.has(line) ? line : all.get(line - 1)?.alone ? line - 1 : undefined;
  const old = on === undefined ? undefined : all.get(on);
  const about = doc.lineAt(line).text.trim().slice(0, 40);
  const text = await vscode.window.showInputBox({
    title: old ? tr('Change the note') : `${tr('Note on line {0}', line + 1)}${about ? `: ${about}` : ''}`,
    prompt: old ? tr('Empty it to delete the note.') : tr('It is not printed. The check before handing in shows it until you delete it.'),
    placeHolder: tr('Fill in the value after the experiment'),
    value: old?.text,
    ignoreFocusOut: true,
  });
  if (text === undefined || (!old && !text.trim())) return;
  const comment = memoComment(text, getLang());
  const done =
    doc.version === version &&
    (await ed
      .edit((e) => {
        if (!old || on === undefined) {
          const to = memoPlace(doc.getText(), line);
          e.insert(new vscode.Position(to, 0), `${/^[ \t]*/.exec(doc.lineAt(to).text)![0]}${comment}\n`);
        } else if (text.trim()) e.replace(new vscode.Range(on, old.start, on, doc.lineAt(on).text.length), comment);
        else if (old.alone) e.delete(doc.lineAt(on).rangeIncludingLineBreak);
        // the % stays: without it the end of the line would print a space
        else e.replace(new vscode.Range(on, old.start, on, doc.lineAt(on).text.length), '%');
      })
      .then((ok) => ok, () => false));
  if (!done) void vscode.window.showWarningMessage(tr('The text changed meanwhile, so the note was not written: {0}', text));
}

/** Marks the memos of the visible editors. */
export class MemoMarks implements vscode.Disposable {
  private readonly type = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: 'rgba(255, 200, 0, 0.18)',
    overviewRulerColor: 'rgba(230, 170, 0, 0.9)',
    overviewRulerLane: vscode.OverviewRulerLane.Right,
  });
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly subs: vscode.Disposable[];

  constructor() {
    this.subs = [
      vscode.window.onDidChangeVisibleTextEditors(() => this.draw()),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (!isTexDocument(e.document)) return;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.draw(), 100);
      }),
    ];
    this.draw();
  }

  private draw(): void {
    for (const ed of vscode.window.visibleTextEditors) {
      if (!isTexDocument(ed.document)) continue;
      const marks = [...memos(ed.document.getText())].map(([line, m]) => {
        const hoverMessage = new vscode.MarkdownString(`${tr('The check before handing in shows this note until you delete it.')} [${tr('Change or delete')}](command:realtimeTex.memo?${encodeURIComponent(JSON.stringify([line]))})`);
        hoverMessage.isTrusted = { enabledCommands: ['realtimeTex.memo'] };
        return { range: new vscode.Range(line, m.start, line, ed.document.lineAt(line).text.length), hoverMessage };
      });
      ed.setDecorations(this.type, marks);
    }
  }

  dispose(): void {
    clearTimeout(this.timer);
    for (const s of this.subs) s.dispose();
    this.type.dispose();
  }
}
