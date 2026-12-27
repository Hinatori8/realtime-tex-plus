// LaTeX's error messages made easier: where in the line, and what to do. Pure module.

/** The part of `line` an error is about, as [start, end): the command or name LaTeX names, else
 * the line without its indentation. */
export function errorRange(line: string, message: string, context: string | null | undefined): [number, number] {
  const at = (s: string | undefined): [number, number] | undefined => {
    const i = s ? line.lastIndexOf(s) : -1;
    return i < 0 ? undefined : [i, i + s!.length];
  };
  const named = /(?:Environment|File|environment) [`']?([^\s'`]+)'? (?:undefined|not found)/.exec(message);
  let r = at(named?.[1]);
  if (!r && /Undefined control sequence|while scanning|was complete|Misplaced|allowed only in math/.test(message)) {
    const said = [...`${message}\n${context ?? ''}`.matchAll(/\\[A-Za-z@]+/g)].map((m) => m[0]).filter((c) => c !== '\\par');
    for (const c of said.reverse()) {
      const m = new RegExp(`${c.replace(/\\/g, '\\\\')}(?![A-Za-z@])`).exec(line);
      if (m) {
        r = [m.index, m.index + c.length];
        break;
      }
    }
  }
  if (r) return r;
  const start = line.length - line.trimStart().length;
  const end = line.trimEnd().length;
  return end > start ? [start, end] : [0, Math.max(1, line.length)];
}

const JA: [RegExp, string][] = [
  [/Undefined control sequence/, 'このコマンドはありません。綴りの間違いか、\\usepackage の不足です'],
  [/Missing \$ inserted/, '数式の外で数式用の記号を使っています。$…$ で囲むか、閉じ忘れの $ を探してください'],
  [/(?:Paragraph ended|File ended) (?:before|while)/, '{ } の閉じ忘れか、コマンドの引数が足りません'],
  [/Missing \} inserted|Too many \}|Extra \}/, '{ と } の数が合っていません'],
  [/Missing \{ inserted/, '{ が足りません'],
  [/Extra alignment tab/, '& が多すぎます。列の数か、行末の \\\\ を確かめてください'],
  [/Misplaced alignment tab/, '表や行列の外に & があります。文字として出すなら \\& と書きます'],
  [/Missing \\right|Extra \\right/, '\\left と \\right の組が合っていません'],
  [/\\begin\{([^}]*)\}.* ended by \\end\{([^}]*)\}/, '\\begin と \\end の名前が違うか、どちらかが抜けています'],
  [/Environment (\S+) undefined/, 'この環境はありません。綴りの間違いか、\\usepackage の不足です'],
  [/File [`']([^']+)' not found|Unable to load picture/, 'ファイルが見つかりません。名前と置き場所を確かめてください'],
  [/There's no line here to end/, '改行する文字がない所に \\\\ があります。空行に変えてください'],
  [/Something's wrong--perhaps a missing \\item/, '箇条書きの中に \\item のない文があります'],
  [/Bad space factor/, '文章の直後に \\begin{comment} があります。間に空行を1つ入れてください'],
  [/Double (?:super|sub)script/, '上付き・下付きが2回続いています。{ } でまとめてください'],
  [/Illegal parameter number|You can't use `macro parameter character #'/, '# を文字として出すなら \\# と書きます'],
  [/Option clash/, '同じパッケージを違うオプションで2回読み込んでいます'],
  [/Command (\S+) already defined/, 'この名前のコマンドはすでにあります。別の名前にするか \\renewcommand を使います'],
  [/allowed only in math mode/, '数式の中でしか使えないコマンドです。$…$ で囲んでください'],
  [/Emergency stop|Fatal error/, 'エラーのため、ここで処理が止まりました'],
];

/** A short explanation in Japanese, if there is one. */
export function explainJa(message: string): string | undefined {
  return JA.find(([re]) => re.test(message))?.[1];
}
