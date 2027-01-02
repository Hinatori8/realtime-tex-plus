# Realtime TeX Plus

[日本語](README.md) | English | [Releases](https://github.com/Hinatori8/realtime-tex-plus/releases)

[![latest](https://img.shields.io/github/v/release/Hinatori8/realtime-tex-plus?label=latest)](https://github.com/Hinatori8/realtime-tex-plus/releases/latest) [![released](https://img.shields.io/github/release-date/Hinatori8/realtime-tex-plus?label=released)](https://github.com/Hinatori8/realtime-tex-plus/releases) [![E2E](https://github.com/Hinatori8/realtime-tex-plus/actions/workflows/e2e.yml/badge.svg)](https://github.com/Hinatori8/realtime-tex-plus/actions/workflows/e2e.yml)

A live LaTeX preview for VS Code that follows every keystroke, plus what helps before handing a
document in.

**This is an unofficial fork of [Realtime TeX](https://github.com/HenryXiaoYang/realtime-tex-vsc-plugin)
by Henry Yang**, also the author of the engine underneath,
[realtime-tex (rtex)](https://github.com/HenryXiaoYang/realtime-tex). The live preview is their work.
Please report problems of this fork [here](https://github.com/Hinatori8/realtime-tex-plus/issues), not to them.

![Typing on the left; the typeset page on the right follows every keystroke](docs/typing.gif)

## What this fork adds

- **Check Before Handing In** makes the PDF again and lists ??, missing characters, forgotten notes, lines in the margin and a failed bibliography.
- **The PDF file stays current**: built in the background while you write (Biber included) and when the preview closes. The mark on the check button says whether it shows the current text.
- **Edit Matrix as a Table**, with paste from a spreadsheet or MATLAB.
- **Errors are marked at the command they are about**, and half-typed commands do not flash them; edited files are saved by themselves; LaTeX Workshop's auto build pauses while the preview runs and comes back afterwards.
- **Japanese interface.** It is the default: set `realtimeTex.language` to `en` (or `auto`) and reload the window for English.

![The check: a reference that prints as ??, and a TODO left in the text, each with its line](docs/check.png)

![A matrix as a table below; the source and the preview follow](docs/matrix.png)

*(Screenshots in Japanese; the interface is also in English.)*

## Install

Not on the Marketplace; from 0.2.0 on, the extension says when a new version is out (it looks at every start while online) and installs it with one click. Download the `.vsix` from [Releases](https://github.com/Hinatori8/realtime-tex-plus/releases/latest),
then run **Extensions: Install from VSIX…** in VS Code. Uninstall the original Realtime TeX first: both use the same commands.

1. Open a folder with a LaTeX project and a `.tex` file in it.
2. Press **Ctrl+Alt+V** (**Cmd+Alt+V** on a Mac) and type.
3. The first time, the preview says that the engine is missing: press the blue button, **Install rtex**. The other buttons are for special cases.

If the setup list opens (**Realtime TeX: Check Setup**), select only the rows under **To do**; the ones with a check mark are ready.

![The preview without an engine: press the blue button](docs/install-engine.png)


| | |
|---|---|
| **System** | macOS, Windows (x64), Linux (x64, arm64). On Windows, installing TeX Live from the extension also needs [Git for Windows](https://git-scm.com/download/win). |
| **LuaLaTeX** | **TeX Live 2023 or newer**, such as the one of Ubuntu 24.04. If yours is older, the extension can install a minimal TeX Live 2026 of its own (about 1 GB, no admin rights; on Ubuntu run `sudo apt install curl` first). It holds common packages only (LuaTeX-ja, but not jlreq); for more, install the full TeX Live. |
| **Engine** | rtex, downloaded by **Install rtex** from its author's releases and checked against their SHA-256. |

pLaTeX and upLaTeX documents are not supported. On Windows, Biber opens only file and folder names made of the
characters of the system's language; use letters and digits if the bibliography fails.

## Using the preview

| | |
|---|---|
| **Toolbar** | Status pill · zoom − / + · **Fit width** · **Follow cursor** · **Recompile** |
| **Status pill** | **Live · 0.8 ms** means the paragraph was re-typeset that fast. **Updating layout…** means a full compile is placing pages, references and floats. **Up to date** means everything matches. **N errors** opens the Problems panel. |
| **Live markers** | A bar next to the line numbers shows how each part of your source updates: **solid green** updates live as you type, **dotted amber** waits for the full compile (the preamble, TikZ, …). Hover over a part that went to the full compile to see why. |
| **Follow cursor** | The preview scrolls to the paragraph you are editing and shows a caret on the character your cursor is at. **Ctrl+Alt+J** jumps there on demand. |
| **Links** | Click a link made by `hyperref` (`\href`, `\url`, `\ref`, a table of contents entry, …) to open it or jump within the document. Use the mouse back button to return after an internal jump (up to 50 positions). Links match the displayed layout; a link inside a paragraph you are editing reappears when the full compile catches up. |
| **Jump to source** | Double-click (or Ctrl/Cmd+click) a word in the preview: the cursor lands on that character in the source. |
| **Zoom** | Ctrl + mouse wheel, Ctrl + = / − / 0 |
| **Check Before Handing In** | Makes `main.pdf` again and checks it (also **Ctrl+Alt+E**). Its mark is green when the file shows the text as it is now, and yellow when there is something to look at. It also lists notes on lines and commented-out `\input`, `\includegraphics` and the like, and chapters left out by `\includeonly`, without looking into files that are not read; × excludes a line, **Put back** undoes that. |
| **Notes on lines** | **Ctrl+Alt+U** (**Cmd+Alt+U**) writes a note about the selected line above it, as a `% MEMO: …` comment that is not printed. The check lists it until you delete it; the same keys change it, and emptying it deletes it. |
| **Edit matrix** | **Ctrl+Alt+M** (**Cmd+Alt+M**) in or next to a matrix opens it as a table. |
| **Errors** | LaTeX errors and warnings appear in the Problems panel and as squiggles. |

The **main file** is found automatically. The extension looks for, in order:

1. a `% !TEX root = main.tex` comment;
2. the file with `\documentclass`;
3. the file that `\input`s or `\include`s the one you are editing.

If it is ambiguous, the preview asks you to choose. The choice is saved in `realtimeTex.mainFile`.

To look at one part of a project on its own, run **Preview This File Only** (editor or explorer
context menu). A file with its own `\documentclass` is previewed as it is. A file without one (a
chapter, a section) is wrapped in `realtimeTex.previewTemplate`, by default a plain `article`;
add the packages and macros your parts need there. Its paths resolve from the main file's folder,
as in the whole document. While that preview runs, the wrapper is a hidden `.rtex-preview.tex` in
that folder.

### What updates instantly

Body text, inline and display math, `\ref`/`\eqref`/`\cite` (with the numbers from the last
full compile), lists, theorems, figures and tables (content), and headings all update with each
keystroke. Everything else updates with the next full compile, typically a second or two later:

- preamble changes;
- TikZ;
- moved floats;
- footnote text at the bottom of the page;
- new page breaks.

The pill says when this is happening. See rtex's
[live editing guide](https://github.com/HenryXiaoYang/realtime-tex/blob/main/docs/live-editing.md) for details.

For the fastest updates, use TFM fonts (the default, `lmodern`, …) or OpenType fonts loaded with
`Renderer=Basic`. fontspec's default node mode works, but each keystroke takes longer.

### How pages are drawn

The preview draws rtex's display lists itself, so a keystroke repaints a single paragraph without a
PDF round trip. It supports:

- OpenType/TrueType fonts, by glyph index;
- Type1 fonts, such as Computer Modern math and `lmodern`, found through TeX's `pdftex.map`;
- colors, rules, PNG/JPEG/PDF images and graphicx scaling;
- hyperlink annotations from the background PDF (`\href`, `\url`, `\ref`, …), over pages drawn
  either from display lists or from the PDF. Their hotspots use the same fit as the canvas and
  the PDF snapshot of that layout.

Some pages cannot be drawn this way, for example TikZ drawings or `\special`s. Those are shown
from the background PDF, marked with a small **from PDF** badge, and edits on them still appear
live on top.

## Settings

| Setting | Default | |
|---|---|---|
| `realtimeTex.serverPath` | *(auto)* | rtex binary. Empty means the one installed by **Install rtex**, then `rtex` on `PATH`. |
| `realtimeTex.texliveBin` | *(PATH)* | Folder containing `lualatex`. |
| `realtimeTex.texDir` | *(auto)* | rtex's `tex/` support files. Only needed if you moved the binary away from them. |
| `realtimeTex.installFrom` | `release` | What **Install rtex** does: `release` downloads the prebuilt engine, `source` builds realtime-tex `main` with `cargo`. |
| `realtimeTex.extensionUpdateCheck` | `notify` | Look for new versions of this extension at every start while online: `notify` (the same version at most once a day) or `off`. |
| `realtimeTex.updateCheck` | `notify` | At every start while online, check for a newer engine (a new release, or new commits on `main` for a source build): `notify` offers the update (the same one at most once a day), `auto` updates by itself, `off` never checks. The setting has an **Update rtex now** link. |
| `realtimeTex.engine.eligibility` | `probe` | How rtex picks the parts that update live: `probe` (compare a live result with the last full compile) or `allowlist` (only known-safe commands). |
| `realtimeTex.engine.fastBudgetMs` | `50` | Time budget for re-typesetting one part live; a part that takes longer three times in a row waits for the full compile. |
| `realtimeTex.engine.pictureCache` | `true` | Reuse unchanged TikZ pictures from the previous full compile. |
| `realtimeTex.debug.enabled` | `false` | rtex saves a debug bundle (source, context, trace, TeX log) whenever the live engine hangs or crashes, and lists every live compile in `requests.log`. **Open Debug Folder** shows them. |
| `realtimeTex.debug.directory` | *(storage)* | Where debug bundles go. |
| `realtimeTex.mainFile` | *(auto)* | Main file, relative to the workspace folder. |
| `realtimeTex.previewTemplate` | *(article)* | The document **Preview This File Only** wraps around a file without `\documentclass`; `${file}` is the file's path. |
| `realtimeTex.buildDir` | *(storage)* | Where rtex keeps build files. Empty keeps them out of your project. |
| `realtimeTex.env` | `{}` | Environment variables for rtex and TeX, such as `TEXMFHOME` or `TEXINPUTS`; `${mainDir}` and `${workspaceFolder}` can be used. |
| `realtimeTex.exportPath` | `${mainDir}/${mainName}.pdf` | Where the PDF file goes. |
| `realtimeTex.syncCursor` | `true` | Preview follows the cursor. |
| `realtimeTex.editor.liveMarkers` | `true` | Live/full-compile bars next to the line numbers. |
| `realtimeTex.language` | `ja` | Language of the preview, the checks and the messages: `ja`, `en` or `auto` (VS Code's). |
| `realtimeTex.check.words` | `[]` | More words **Check Before Handing In** reports as notes left behind. |
| `realtimeTex.autoSaveDelay` | `3000` | While the preview runs, save an edited file after this many milliseconds without typing; `0` turns it off. |
| `realtimeTex.pauseLatexWorkshop` | `true` | Turn LaTeX Workshop's auto build off while the preview runs, and put it back afterwards. |
| `realtimeTex.pdf.delay` | `20` | While the preview runs, build the PDF file in the background after this many seconds without typing; `0` turns it off. |
| `realtimeTex.pdf.interval` | `5` | The same at least every this many minutes when you type without such a pause. |
| `realtimeTex.pdf.onClose` | `true` | Build the PDF file when the preview ends. |
| `realtimeTex.editor.errorDelay` | `10000` | Errors of the paragraph or formula you are writing are shown once the cursor leaves it, or after this many milliseconds without typing; `0` shows them on every keystroke. |
| `realtimeTex.autoStart` | `false` | Start the engine when a LaTeX file opens, without waiting for the preview. |
| `realtimeTex.stopWhenPreviewCloses` | `true` | Stop the engine when the preview closes. |
| `realtimeTex.preview.zoom` | `fitWidth` | Initial zoom. |
| `realtimeTex.preview.editorGroup` | `right` | Side the preview opens on: `right`, `left`, `above` or `below` the source. |
| `realtimeTex.preview.invertInDarkTheme` | `false` | Dark pages in dark themes. |

## Commands

All commands are under **Realtime TeX:** in the command palette:

- **Open Live Preview to the Side**
- **Preview This File Only**
- **Check Before Handing In** (also **Export PDF**)
- **Add or Change Note**
- **Edit Matrix as a Table**
- **Recompile Whole Document**
- **Show Cursor Position in Preview**
- **Restart Engine**
- **Stop Engine**
- **Show Log**
- **Open LaTeX Log**
- **Open Debug Folder**
- **Check Setup**
- **Install rtex**
- **Install rtex (Build from Source)**
- **Check for Extension Update**
- **Update rtex Engine**
- **Locate rtex Binary…**
- **Choose Main File…**
- **Get Started**

## Development

```bash
npm ci
npm test             # unit tests
npm run typecheck
npm run package      # .vsix
```

The integration suite drives a real VS Code with the real engine and TeX Live; see
`.github/workflows/e2e.yml`, which runs it on Ubuntu, macOS and Windows. To release, set `version` in
`package.json`, add a `## <version>` section to `CHANGELOG.md` and push to `main`: once the tests have passed,
the release is made by itself.

## License

MIT. Copyright (c) 2026 Henry Yang (original); changes in this fork by Hinatori8.
