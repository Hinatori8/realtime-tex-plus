# Realtime TeX Plus

日本語 | [English](README.en.md) | [更新情報](https://github.com/Hinatori8/realtime-tex-plus/releases)

[![最新版](https://img.shields.io/github/v/release/Hinatori8/realtime-tex-plus?label=%E6%9C%80%E6%96%B0%E7%89%88)](https://github.com/Hinatori8/realtime-tex-plus/releases/latest) [![公開日](https://img.shields.io/github/release-date/Hinatori8/realtime-tex-plus?label=%E5%85%AC%E9%96%8B%E6%97%A5)](https://github.com/Hinatori8/realtime-tex-plus/releases) [![E2E](https://github.com/Hinatori8/realtime-tex-plus/actions/workflows/e2e.yml/badge.svg)](https://github.com/Hinatori8/realtime-tex-plus/actions/workflows/e2e.yml)

打つそばから組版されるLaTeXプレビューに、**提出前のミスを防ぐ機能**を加えたVSCode拡張です。

> **[Realtime TeX](https://github.com/HenryXiaoYang/realtime-tex-vsc-plugin)（Henry Yang 氏作）の非公式フォークです。**
> ライブプレビューの本体と、組版エンジン [realtime-tex (rtex)](https://github.com/HenryXiaoYang/realtime-tex) は氏の成果です。
> このフォークの不具合は、氏ではなく[こちら](https://github.com/Hinatori8/realtime-tex-plus/issues)へお願いします。

![左で文章と数式を打つと、右の組版結果がすぐに変わる](docs/typing.gif)

左で打つと、右の組版結果がすぐに変わります。画面下の「TeX: ライブ 1.9 ms」は、組版にかかった時間です。

## 使い始める

### 1. 拡張を入れる

1. [Releases](https://github.com/Hinatori8/realtime-tex-plus/releases/latest) から `.vsix` をダウンロードする。
2. VSCodeのコマンドパレット（**Ctrl+Shift+P**、Macは **Cmd+Shift+P**）で **「VSIX からのインストール…」（Extensions: Install from VSIX…）** を選び、そのファイルを指定する。

元の Realtime TeX が入っている場合は、先にアンインストールしてください（コマンドが重なるため、同時には使えません）。

### 2. プレビューを開き、エンジンを入れる

1. `.tex` ファイルを開き、**Ctrl+Alt+V**（Macは **Cmd+Alt+V**）を押す。
2. 右に「rtexエンジンが入っていません」と出たら、青い **「rtexを入れる」** を押す（初回だけ）。ほかの3つのボタンは押さなくて大丈夫です。
3. 右下に「rtex … が入りました」と出て、プレビューが始まれば完了です。左で何か打つと、右がすぐ変わります。

![「rtexエンジンが入っていません」の画面。青い「rtexを入れる」ボタンを押す](docs/install-engine.png)

### 「準備を確かめる（Check Setup）」の一覧が出たら

**「やること」の行だけ**を選びます。✓ の付いた行は準備できているので、選ばなくて大丈夫です。

![準備の一覧。いちばん上の「組版エンジン（rtex）→ インストールする」を選ぶ](docs/setup.png)

| 「やること」に出ているもの | すること |
|---|---|
| **組版エンジン（rtex）** | その行を選ぶ。自動で入ります |
| **LuaLaTeX（TeX Live）**<br>TeX Live 2023 以降が入っている | 行を選び、「binフォルダを指定する」で `…/texlive/（年）/bin/（OSの名前）` を選ぶ |
| **LuaLaTeX（TeX Live）**<br>入っていない、または古い | 行を選び、「この拡張専用の小さな TeX Live 2026 を入れる」を選ぶ（約15分・約1GB） |
| 何もない（「準備ができました」と出る） | 「ライブプレビューを開く」を選ぶ |

この一覧は、コマンドパレットの「Realtime TeX: Check Setup」でいつでも出せます。

## 必要なもの

| | |
|---|---|
| **OS** | macOS、Windows（x64）、Linux（x64・arm64） |
| **LuaLaTeX** | **TeX Live 2023 以降**。pLaTeX・upLaTeX の文書には使えません |
| **エンジン（rtex）** | プレビュー画面のボタンから自動で入ります（作者の配布物をSHA-256で確認します） |

- **Ubuntu 24.04 以降**: `apt` の TeX Live が使えます（`sudo apt install texlive-luatex texlive-lang-japanese texlive-latex-extra texlive-bibtex-extra biber`）。
- **Ubuntu 22.04 以前**: `apt` の TeX Live は古くて使えません。先に `sudo apt install curl` を実行し、拡張の「Check Setup」から専用の最小構成（約1GB、管理者権限不要）を入れてください。
- **Windows**: 拡張から TeX Live を入れる場合は [Git for Windows](https://git-scm.com/download/win) も必要です。TeX Live 2023 以降が既にあれば不要です。
- **最小構成に入っているもの**: LuaTeX-ja（`ltjsarticle` など）と主なパッケージです。`jlreq` などは入っていないので、必要なら [TeX Live の完全版](https://www.tug.org/texlive/) を入れてください。
- **Windows のユーザー名が日本語の場合**: TeX Live は公式のインストーラで `C:\texlive` など英数字だけの場所に入れるほうが確実です。
- **Windows で Biber を使う場合**: Windows のシステム言語が日本語でない場合や、TeX Live 2023・2024 の場合は、Biber が日本語の名前のフォルダやファイルを開けないことがあります。英数字の名前にしてください。
- エンジンと TeX Live を入れたあとは、オフラインで使えます。

## 更新

新しい版が出ると、VSCodeに通知が出ます（起動のたびに、オンラインなら確認します。同じ版の通知は1日1回までです）。**「更新する」** を押すと入れ替わります。

![新しい版があることを知らせる通知と「更新する」ボタン](docs/update.png)

- 今すぐ確かめる: コマンドパレットの「拡張の更新を確認」
- 通知を止める: 設定 `realtimeTex.extensionUpdateCheck` を `off` にする
- 各版の変更点: [Releases](https://github.com/Hinatori8/realtime-tex-plus/releases)。このページ右上の **Watch → Custom → Releases** を選ぶと、GitHubからも通知が届きます。

## 元の Realtime TeX に加えたもの

### 提出前チェック

画面下か、プレビューの上にある **「提出前チェック」** を押すと、PDFを最新の本文で作り直してから、次を調べます。

- `??` になった参照や引用、参考文献（Biber）の失敗
- 文字の抜け、余白へのはみ出し（行ごとに何mmかも表示）
- 「TODO」「要記入」などの消し忘れ（言葉は `realtimeTex.check.words` で追加できます）
- コメントアウトしたままの `\input`、`\includegraphics`、参考文献など
- `\includeonly` で外したままの章
- 行に付けたメモ（下の「行にメモを付ける」）

コメントアウトした `\input` の先や、`\includeonly` で外した章は、中までは調べません。元に戻すと、その中の問題も出ます。

そのままでよいコメントアウトやメモ、消し忘れの行は、右の **×** で除外できます。除外した行は一番下に残り、「戻す」で元に戻せます。

提出用の名前でコピーすると、あとで本文を直したとき「コピーが古い」と知らせます。

![提出前チェックの画面。「2点、確かめてください」と出て、??になる参照と消し忘れのTODOを行番号つきで示している](docs/check.png)

### 行にメモを付ける

行を選んで **Ctrl+Alt+U**（Macは **Cmd+Alt+U**）を押すと、「ここに実験のあと値を書く」のようなメモを付けられます。右クリックのメニューからも使えます。

- メモは、その行の上に `% メモ: …` というコメントで入り、黄色で表示されます。PDFには印刷されません。
- **消すまで、提出前チェックに出ます。** 行ごと消すか、メモの上でもう一度同じキーを押して空にすると消えます。
- `.tex` の中にあるので、フォルダ名を変えても、Gitで別のパソコンに移しても残ります。

### PDFを最新に保つ

- 手が止まって20秒後、打ち続けている間も5分ごとに、裏でPDFを作ります。プレビューを閉じたときにも作ります。
- 「提出前チェック」ボタンの印で、PDFファイルの状態が分かります。**緑**は今の本文と同じ、**色なし**は打っている途中など（自動で更新されます）、**黄色**は見てほしいことがあるときです。カーソルを合わせると、くわしい説明が出ます。
- 別のアプリがPDFを開いていて上書きできないときは、そう表示します。

### 行列を表で編集

行列の中で **Ctrl+Alt+M**（Macは **Cmd+Alt+M**）を押すと、表で編集できます。ExcelやMATLABの `[1 2; 3 4]` を貼り付けられます。

![下の表で行列の成分を編集すると、左のソースと右のプレビューも変わる](docs/matrix.png)

下の表の内容が、左のソースと右のプレビューに反映されます。

### エラーを日本語で説明

間違えた命令のところに下線を引き、直し方を日本語で添えます。書いている途中の数式や段落では、エラーを出しません。段落からカーソルが離れるか、10秒手が止まると出ます（秒数は `realtimeTex.editor.errorDelay` で変えられます）。

![存在しない命令に下線が付き、下に日本語の説明が出ている](docs/error.png)

### そのほか

- 打ち終えて3秒後に自動保存します。
- プレビュー中は LaTeX Workshop の自動ビルドを止め、閉じると元に戻します。
- 画面の表示が日本語です。

## よく変える設定

| 設定 | 初期値 | |
|---|---|---|
| `realtimeTex.language` | `ja` | 表示の言語。`en`、`auto` も選べます |
| `realtimeTex.autoSaveDelay` | `3000` | 自動保存までのミリ秒。`0` で切 |
| `realtimeTex.pdf.delay` | `20` | 裏でPDFを作るまでの秒数。`0` で切 |
| `realtimeTex.pdf.interval` | `5` | 打ち続けているときにPDFを作る間隔（分） |
| `realtimeTex.pdf.onClose` | `true` | プレビューを閉じたときにPDFを作る |
| `realtimeTex.pauseLatexWorkshop` | `true` | プレビュー中は LaTeX Workshop の自動ビルドを止める |
| `realtimeTex.exportPath` | `${mainDir}/${mainName}.pdf` | PDFの保存先 |

すべての設定と操作は [English README](README.en.md#settings) にあります。

## ライセンス

MIT License。元の著作権は Henry Yang 氏にあります（[LICENSE](LICENSE)）。
