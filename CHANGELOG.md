# Changelog

This is the changelog of Realtime TeX Plus, an unofficial fork. Versions 0.0.x are those of the
original [Realtime TeX](https://github.com/HenryXiaoYang/realtime-tex-vsc-plugin).

## 0.3.4

- **数式などを書いている途中に、エラーを出さないようにしました。** 書きかけの `\frac{` は必ずエラーになるためです。段落からカーソルが離れるか、10秒手が止まると出ます。全体コンパイルのエラーと「コンパイル失敗」の表示も同じです（これまでは待たずに出ていました）。その間、プレビューの状態は「入力中」になります。直したエラーはすぐに消え、書いている段落より前のエラーはすぐに出ます。秒数は `realtimeTex.editor.errorDelay` で変えられます。
- **提出前チェックが、余白へのはみ出しの場所を示すようになりました。** ファイル名、行番号、はみ出している長さ（mm）が1行ずつ並び、押すとその行に移ります。段落の途中なら、印刷された文字を手がかりに行まで絞ります。絞れないときは段落や数式の範囲を示します。目次や参考文献の中なら、それを出すコマンドの行を示します。
- **「??」になる参照と、参考文献にない引用の場所が、出ないことがある問題を直しました。** `\thmref{…}` のように自分で作ったコマンドや、`\hyperref[…]` の中で使っていても、場所と名前が出ます。
- LaTeXのエラーも、場所を示します。
- 場所を押して移ると、その行がしばらく光ります。

English: errors of the paragraph or formula you are writing, also those of full compiles, wait until the cursor leaves it or you pause for 10 seconds. Check Before Handing In shows where lines run into the margin, each with its file, line and width; it also finds undefined references and citations used through commands of your own, and the places of LaTeX errors. The lines light up for a moment when you go to them.

## 0.3.3

- **拡張の更新が終わらないとき、「更新しています…」の表示が残り続けないようにしました。** VSCodeへのインストールが2分で終わらなければ、表示を消して、再読み込みと手動での入れ方を案内します。今どの段階か（ダウンロード中、インストール中）も表示します。この版を入れた後の更新から効きます。

English: when VS Code does not finish installing an update of the extension within 2 minutes, the notification ends and says what to do; it also shows the current step. This applies to updates made from this version on.

## 0.3.2

- **TeX Live 2023・2024・2025 でも使えます。** これまでは2026以降が必要と案内していましたが、2023から2025でも、2026と同じ結果になることを確かめました。Ubuntu 24.04 の `apt` の TeX Live も使えます。
- **日本語の名前の文書で、biblatex の参考文献が出ない問題を避けます（macOS・Linux）。** TeX Live 2023・2024 の Biber は、日本語のファイル名だと失敗します。そのときは、英数字の名前で自動的にやり直します。

English: TeX Live 2023, 2024 and 2025 work too, such as the one of Ubuntu 24.04; they gave the same results as 2026. On macOS and Linux, a document whose name is not ASCII gets its biblatex bibliography with their Biber, too.

## 0.3.1

- **新しい版に、次に起動したときに気づけます。** これまでは1日1回の確認でしたが、起動のたびに確認します。同じ版の通知は1日1回までです。オフラインで起動したときは、つながってから確認します。
- エンジン（rtex）の更新も、同じ動きにしました。VSCodeを開いたままでも、約1日ごとに確認します。
- **提出前チェックが、`\includeonly` で外した章の中を調べなくなりました。** PDFに入らない章の問題は並べず、外れている章があることだけを1行で知らせます。コメントアウトした `\input` の先は、これまでどおり中を調べません。どちらも、元に戻すと中の問題が出ます。

English: new versions of the extension and of the engine are looked for at every start (once online) instead of once a day; the same version is offered at most once a day. Check Before Handing In names the chapters left out by `\includeonly` instead of looking into them.

## 0.3.0

- **行にメモを付けられます。** 行を選んで **Ctrl+Alt+U**（Macは Cmd+Alt+U）、または右クリックの「この行にメモを付ける・直す」。「ここに実験のあと値を書く」のようなメモが、その行の上に `% メモ: …` というコメントで入り、黄色で表示されます。PDFには印刷されません。
- メモは、消すまで提出前チェックに出ます。同じ操作でメモを直せて、空にすると消えます。自分で `% メモ: …` と書いても同じです。
- **コメントアウトされた読み込みも指摘します。** `% \input{…}` のほか、`\include`、`\includegraphics`、参考文献などのコマンドが対象です。
- 提出前チェックのメモ、コメントアウト、消し忘れの行は、**×** で1行ずつ除外できます。除外した行は一番下にまとまり、「戻す」で元に戻せます。行の内容を書き換えると、また出ます。

English: notes on lines (Ctrl+Alt+U, Cmd+Alt+U), kept as `% MEMO: …` comments and listed by Check Before Handing In until deleted; it also points out commented-out `\input`, `\includegraphics` and the like; × excludes a line from the check, and Put back undoes it.

## 0.2.2

- 「PDF 古い」などの表示をやめ、ボタンの文字を常に **「提出前チェック」** にしました。プレビューが古いように見えてしまうためです。PDFファイルの状態は、印の色と、カーソルを合わせたときの説明で分かります。
- 打っている途中は、黄色の警告を出しません。自動で更新されないときだけ黄色になります。

English: the PDF button always reads Check Before Handing In; its mark is green when the PDF file is current and yellow only when there is something to look at.

## 0.2.1

- **はじめて使うときの案内を、日本語で分かりやすくしました。** 準備の一覧は「やること」と「準備できているもの」に分かれ、次に選ぶ行が一番上に出ます。Enterを押すだけで進めます。
- 「使い始める」の画面を、4つの手順に整理しました。
- 2025年以前の TeX Live は、「準備できている」とは表示しません（ライブ表示には2026以降が必要です）。

English: the setup list and the Get Started page say what to do next, first in the list; an older TeX Live is no longer called ready.

## 0.2.0

- **新しい版を知らせます。** オンラインのとき1日1回GitHubを確認し、新しい版があれば通知します。「更新する」を押すと、ダウンロードして確認し、インストールします。止めるには `realtimeTex.extensionUpdateCheck` を `off` にします。
- 更新後に、変更点へのリンクを1度だけ表示します。

English: new versions are announced in VS Code (once a day while online) and installed with one click; `realtimeTex.extensionUpdateCheck` turns it off.

## 0.1.0

First release of the fork, from Realtime TeX 0.0.7 and the changes after it.

- **Check Before Handing In** (click the PDF state in the preview or the status bar): brings the PDF up to date and lists what a reader would see as a mistake, with a click to each place: ??, missing characters, notes left behind (`realtimeTex.check.words`), lines in the margin, a failed bibliography. It copies the PDF under the name to hand in and says later when that copy is old.
- **Edit Matrix as a Table** (Ctrl+Alt+M, Cmd+Alt+M): cells, rows and columns, brackets, transpose, paste from a spreadsheet or MATLAB; the source and the live preview follow as you type, and unfinished cells are held back.
- Errors are marked at the command they are about instead of the whole line, with a short explanation in Japanese.
- Japanese texts (`realtimeTex.language`), larger buttons, and a toolbar that keeps the engine's and the PDF's state in view in narrow panels.
- The PDF file is kept current: it is built in the background once typing pauses for 20 s (`realtimeTex.pdf.delay`), at least every 5 minutes (`realtimeTex.pdf.interval`), and always when the preview ends or its window closes (`realtimeTex.pdf.onClose`), in a process of its own so the live preview does not wait. The status bar and the preview say whether the PDF file shows the current text.
- While the live preview runs, LaTeX Workshop's auto build is off and comes back when the preview closes (`realtimeTex.pauseLatexWorkshop`), and edited files are saved 3 s after typing stops (`realtimeTex.autoSaveDelay`).
- A half-typed command (`\frac{`) no longer flashes errors in the Problems panel and the status bar on every key: errors of live edits are shown once typing pauses for `realtimeTex.editor.errorDelay` (500 ms), and disappear at once when fixed.
- Windows: a PDF that another program (Acrobat) has open no longer breaks the build; the check says so. Linux: copies go to the downloads folder under its own name (`ダウンロード`). WSL and SSH: files are shown in VS Code instead of the system's programs.
- A PDF is not made again when it is current, and errors here never replace the PDF another tool made of the same text. Input files count also through `\graphicspath`, links and other capitals.
- Says so when Biber on Windows fails because of a name; TeX Live installs without `unzip` there.
- Errors of live edits are marked in the right file, at the command they are about.
- Says so when the original Realtime TeX is installed too, instead of failing on the commands both have.

## Realtime TeX after 0.0.7

- Sharper text in the preview: OpenType and TrueType glyphs are drawn by the browser's own text renderer at their on-screen size (still at the glyphs and positions TeX chose), and each page's canvas matches the device pixels it is shown on, so it is no longer stretched by a pixel at fractional display scales. Thanks to @yimchn (#49).
- Pages drawn from the PDF (TikZ, todonotes and other content the live renderer cannot draw) no longer stay "approximate" until Recompile after the preview starts a session: closing one PDF no longer shuts down the PDF reader that the next PDF needs. Thanks to @Steve-Li-1998 (#52).
- Cursor sync reaches a breakable box (tcolorbox) that is split over pages. Needs the next rtex release (#51, reported by @PengLeyi).
- A figure that another program overwrites in place (a `.pdf`, `.png` or `.jpg` exported again by MATLAB or Python) is drawn again by itself. Before, a changed `.pdf` started no compile, and even **Recompile** kept showing the old image (#55, reported by @EvanMa1).
- Live edits on pages with TikZ and other PDF-drawn content show much sooner: the preview keeps the page's picture between edits and draws only the edited paragraph, instead of drawing the whole page again on every key.
- Selected text in the preview stays selected while you edit another paragraph: a live edit updates only the changed words of the selectable text instead of the whole page's.
- A new layout of a long document reaches the preview faster, and VS Code no longer stalls on it: pages are sent as bytes and decoded when they are drawn, instead of all at once (37 MB for a 300-page book). The extension also needs less memory.

## 0.0.7

- A live compile that fails while you type (a half-typed `\frac`) keeps the paragraph's last good result on screen instead of blanking it; the error still shows in the Problems panel and the status bar. Thanks to @dfshfghj (#43, #44).
- Fonts from TrueType and OpenType collections (`.ttc`, `.otc`, such as many system CJK fonts) are drawn in the preview: the face the document uses is taken out of the collection. Thanks to @dfshfghj (#45, #46).
- A `standalone` document's edits are explained as waiting for the full compile because the class sizes the page to its content. Needs rtex 0.0.9, which stops restarting the engine on each such edit (engine issue #62, reported by @dfshfghj).
- Files loaded with `\subfile` or `\subimport` get cursor sync, and their unsaved text reaches the full compile. Needs rtex 0.0.9 (#40, reported by @PengLeyi).
- The cursor's place in math is shown on the symbol it is on, and a click on a math symbol puts the cursor on the command that prints it: `\alpha`, `\sum`, `\leq` and other symbol commands are matched with the symbols in the preview (read from the fonts' glyph names), and a paragraph that runs onto the next page is matched with its source as a whole, so a repeated equation is no longer taken for its other copy. Reported by @dfshfghj (#41).
- Images a package writes while the document compiles (ltmermaid diagrams, the svg package's converted files) are drawn in the preview instead of grey placeholders: they are looked up in the build directories too, and an image that was missing is looked for again on the next update. Thanks to @Steve-Li-1998 (#37, #38).

## 0.0.6

- Math copied from the preview reads as the symbols it shows: `\to` copies as →, `\in` as ∈, Greek letters and `\leftarrow` as themselves, instead of `!`, `2` or nothing. The text layer reads glyph names from TeX's glyph lists. Thanks to @dfshfghj (#19, #36).
- Two-column documents: a live edit to a paragraph that runs from one column into the next stays where the column puts it after the next layout arrives. Before, its rows in the second column were redrawn under the first column. Needs rtex 0.0.8 for the edit to be shown live at all (engine issue #47, reported by @Asianfleet).
- The preview can open to the left of the source (or above or below it): set `realtimeTex.preview.editorGroup`, like LaTeX Workshop's `latex-workshop.view.pdf.tab.editorGroup`. The editor title bar button now shows the preview's own icon, a page with a yellow lightning bolt, so it no longer looks like LaTeX Workshop's View LaTeX PDF button. Suggested by @pasiooooo (#32).
- Several documents can be previewed at once: opening the preview of another main file opens a second preview tab with its own engine instead of replacing the first, so switching between them needs no recompile. Commands (Export PDF, Recompile, the status bar) act on the preview of the active editor's document, or on the focused preview. Closing a preview stops only its engine, and VS Code restores each preview to its own document. Suggested by @emberrolland (#22).
- Jumping from the preview into a file no editor had open no longer leaves the status saying "A full compile is running because unchanged": rtex schedules no compile when the text it gets is the same as what it has. Thanks to @Steve-Li-1998 (#27, #28).
- The preview toolbar gets its buttons and labels back when a panel that was very narrow is made wider again. Before, Recompile stayed hidden until the window was reloaded. A shorter status text also brings back the items a longer one hid. Thanks to @Steve-Li-1998 (#30, #31).

## 0.0.5

- **Install rtex** and **Update rtex Engine** no longer fail with HTTP 404 in the minutes after an engine release is published, while its archives are still being built: they take the newest release that already has this machine's archive and checksum.
- A live update draws into the page's canvas instead of a new one: the redraw after a keystroke takes about one frame instead of two (16 ms instead of 31 ms from the update to the drawn page, 300-page book at a 2x display).
- Long documents scroll without running out of memory: pages more than a screen away from the view give their canvas and text layer back and are drawn again when they come near. Before, every page scrolled past kept its canvas, about 17 MB each at a 2x display, and the preview of a 300-page book grew past 10 GB.
- A full compile redraws only the pages it changed. Before, every page on screen was drawn again after each compile, about 75 ms of work per compile at a 2x display (now 17 ms when no page changed).
- The editor's cursor shows in the preview: a blinking caret on the character it is at, including in tables, footnotes and margin notes, and it follows as you move or type. Ctrl+Alt+J scrolls there as before. Text only the PDF has (TikZ labels) gets no caret; the preview scrolls to its paragraph instead.
- Jump to source is exact: double-clicking (or Ctrl/Cmd+clicking) a word in the preview puts the cursor on that character in the source, not at the start of the paragraph's line. Text printed by a macro (`\ref`, `\cite`, `\today`) puts it just after the text before the macro. On pages drawn from the PDF, text the display list does not have, such as TikZ labels, is matched with the PDF's own text. Footnote text maps to the `\footnote` it comes from, in tables the cell under the pointer counts, and the E2E suite checks every character of a document of tables, TikZ, floats, footnotes, lists, math, minipages, multicolumn text, margin notes, hyphenated and repeated words. A first step toward editing in the preview (#11).

## 0.0.4

- Text in the preview can be selected and copied: each page carries an invisible text layer over the words the canvas draws, including paragraphs updated live. Suggested by @EvanMa1 (#19).
- New `realtimeTex.env` setting: environment variables for rtex and TeX, with `${mainDir}` and `${workspaceFolder}`. Set the `TEXMFHOME` or `TEXINPUTS` your own build uses (LaTeX Workshop's tools, a `.latexmkrc`) so the preview and **Export PDF** read the project's own `texmf` folder too (#14).
- The build files no longer fill the drive VS Code keeps them on: from rtex 0.0.7 they link to the files of the main file's folder instead of copying the whole folder, three times over (#13, #15). Run **Realtime TeX: Update rtex Engine** once it is released.
- Internal link navigation keeps up to 50 previous positions. Use the mouse back button to return; positions adapt to zoom changes and are cleared when the document resets.
- Hyperlinks in the preview: the link annotations of the background PDF (`\href`, `\url`, `\ref`, table of contents, …) are laid over the pages. Clicking one opens the URL or jumps within the document. Works on pages drawn from display lists too, and links under a paragraph being edited stay hidden until the next full compile so they cannot point at moved text.
- PDF links are parsed in a worker from the displayed layout's PDF snapshot. Link areas and destinations account for page rotation and cropping; visible link nodes are reused to preserve keyboard focus.

## 0.0.3

- The extension is now called **Realtime TeX**, and new releases are published to the VS Code Marketplace.
- **Preview This File Only** previews one file of a project on its own. A file with its own `\documentclass` is previewed as it is; a file without one is wrapped in the new `realtimeTex.previewTemplate` setting (a plain `article` by default), with its paths resolved from the main file's folder. Suggested by @EvanMa1 (#9).

## 0.0.2

- Double-clicking the preview now jumps to the source even when that paragraph comes from a file no editor has open, such as an `\include`d chapter. Before, it said "No source paragraph found". Thanks to @Steve-Li-1998 (#7).

## 0.0.1

First release.

- Live preview that re-typesets the edited paragraph through rtex's fast path and installs background layouts as they arrive.
- Native display-list renderer for OpenType/TrueType fonts (glyph indices) and Type1/TFM fonts (through `pdftex.map`), with colors, rules, images and graphicx transforms. Pages it cannot draw exactly fall back to the background PDF, rendered by pdf.js.
- Live markers next to the line numbers: a solid green bar beside the parts that update live as you type, a dotted amber bar beside the parts that wait for the full compile, with the reason on hover (`realtimeTex.editor.liveMarkers`).
- **Install rtex** downloads the prebuilt engine of the latest realtime-tex release (v0.0.2 and later) for Linux (x86_64, arm64), macOS (arm64, x86_64) or Windows (x86_64), checks its SHA-256 and unpacks it into the extension's storage; no Rust needed. **Install rtex (Build from Source)** still builds realtime-tex `main` with `cargo`, and `realtimeTex.installFrom` picks the default. Updates follow the way the rtex in use was installed (a newer release, or new commits on `main`). **Install TeX Live** downloads realtime-tex's installer script instead of cloning the repository.
- `realtimeTex.engine.fastBudgetMs` defaults to 50 ms, rtex's own default since 0.0.2.
- Windows support (realtime-tex `3741920`): the preview runs rtex natively on Windows. **Install rtex** and **Install TeX Live** run their scripts in Git Bash, the managed binary is `rtex.exe`, and lualatex is found as `lualatex.exe`. CI runs the integration suite on Linux, macOS and Windows.
- Two-way navigation: the preview follows the cursor, and a double-click in the preview jumps to the source.
- LaTeX errors and warnings in the Problems panel; a status pill and status bar entry that explain what the engine is doing.
- Export PDF, recompile, restart and stop commands; automatic main-file detection.
- Guided setup: walkthrough, **Check Setup**, one-click **Install rtex** (build from source) and an optional minimal TeX Live install.
- A first compile that fails or takes long explains itself (with the LaTeX log one click away) instead of waiting silently.
- Keep rtex up to date: **Update rtex Engine** pulls the latest realtime-tex, rebuilds it and restarts the engine; the `realtimeTex.updateCheck` setting (`notify` / `auto` / `off`) checks once a day.
- Follows realtime-tex `e5cab6a`: a full compile that produces no pages (`compile: Failed`) keeps the previous pages on screen with a banner (before the first layout it explains the failure); paragraphs rtex reports as `removed` are cleared; TikZ pictures reused from the picture cache are drawn from the PDF; new routing reasons are explained in plain words.
- Engine settings: `realtimeTex.engine.eligibility`, `realtimeTex.engine.fastBudgetMs`, `realtimeTex.engine.pictureCache` (passed to `rtex serve` only when changed, so older rtex builds still start); changing them restarts the engine.
- Removed the workaround for projects with subfolders: rtex creates them itself since `e324bef` (update rtex with **Update rtex Engine**).
- Debugging: `realtimeTex.debug.enabled` (and `realtimeTex.debug.directory`) makes rtex save a bundle for every live-engine failure; the extension announces each bundle with **Reveal Bundle** / **Copy Path**. **Open Debug Folder** opens the folder.
