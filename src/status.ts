// What the session is doing, in words for the status bar and the preview's status pill.
// Pure module.
import type { PillKind } from './messages';
import type { CompileStatus, Convergence } from './protocol';
import { getLang, tr } from './i18n';

export type Phase = 'idle' | 'starting' | 'compiling' | 'live' | 'stopped' | 'failed';

export interface SessionStatus {
  phase: Phase;
  /** A background pass is scheduled or running. */
  pending: boolean;
  convergence?: Convergence;
  compile?: CompileStatus;
  /** Duration of the last fast update, ms. */
  lastFastMs?: number;
  /** Why the last edit could not be shown instantly. */
  lastBackgroundReason?: string;
  errorCount: number;
  /** Errors not shown because the user is still writing there. */
  heldErrors?: number;
  /** Errors, or a failed compile, are not shown for that reason. */
  held?: boolean;
  pagesTotal: number;
  mainName?: string;
}

export interface StatusText {
  text: string;
  kind: PillKind;
  tooltip: string;
}

const fmtMs = (ms: number) => (ms < 10 ? ms.toFixed(1) : Math.round(ms).toString());

/** Whether a fast-path `ParagraphUpdate` may replace what the preview shows for its paragraph.
 *
 * A live compile that failed carries no display list, so installing it would blank the
 * paragraph; while typing, every intermediate state that does not parse would flash the block
 * away and back. The last good result stays on screen instead, and the error is reported
 * through the diagnostics and the status bar.
 */
export function replacesPreview(status: string): boolean {
  return status !== 'error';
}

/** Plain-language explanation of rtex's reasons for routing an edit to the background path. */
export function explainReasons(reasons: readonly string[]): string {
  if (reasons.length === 0) return tr('the change affects more than one paragraph');
  const r = reasons.join(', ');
  // probe mode: the part was compared with the last full compile and did not match (or could not be)
  if (/unverified:/.test(r)) return tr('this part did not match the last full compile when typeset live, so it waits for the full compile');
  if (/quarantin/i.test(r)) return tr('this part stopped the live engine once, so it waits for the full compile until the preamble changes');
  if (/SetupStatement|setup statement/i.test(r)) return tr('it changes the document setup (handled like a preamble change)');
  if (/leak/i.test(r)) return tr('it changes definitions outside itself');
  const env = /DisallowedEnvironment\("([^"]+)"\)|environment (\S+) is not on/.exec(r);
  if (env) return tr('the {0} environment is not supported by live typesetting yet', env[1] ?? env[2]);
  const macro = /(?:math )?macro (\\\S+)/.exec(r);
  if (macro && !/preamble/i.test(r)) return tr('{0} is not supported by live typesetting yet', `${macro[1]}${/math macro/.test(r) && getLang() === 'en' ? ' inside math' : ''}`);
  const map: [RegExp, string][] = [
    [/StandaloneClass/, 'the standalone class sizes the page to its content'],
    [/preamble/i, 'the preamble changed (the engine reloads it)'],
    [/ParagraphBreak|boundar/i, 'paragraphs were split or merged'],
    [/inserts/i, 'footnote text is placed with the page'],
    [/NoPlacement/i, 'this part has no position from the last full compile yet'],
    [/no ?context|context no longer/i, 'this paragraph is new to the engine'],
    [/budget|slow|over/i, 'this paragraph takes too long to typeset live'],
    [/env/i, 'this environment is updated by the full compile'],
    [/engine restarted/i, 'the engine restarted'],
  ];
  for (const [re, text] of map) if (re.test(r)) return tr(text);
  return r;
}

export function describe(s: SessionStatus, previewKey = 'Ctrl+Alt+V'): StatusText {
  switch (s.phase) {
    case 'idle':
      return { text: tr('Live Preview'), kind: 'idle', tooltip: tr('Open the live preview of this LaTeX document ({0})', previewKey) };
    case 'starting':
      return { text: tr('Starting…'), kind: 'busy', tooltip: tr('Starting LuaLaTeX and loading your preamble. The first start takes a few seconds.') };
    case 'stopped':
      return { text: tr('Stopped'), kind: 'idle', tooltip: tr('The engine is stopped. Open the preview to start it again.') };
    case 'failed':
      return { text: tr('Engine stopped'), kind: 'error', tooltip: tr('The engine stopped unexpectedly. Click to see the log.') };
    case 'compiling':
      return { text: tr('Typesetting…'), kind: 'busy', tooltip: tr('Running the first full compile of the document. Afterwards, edits appear as you type.') };
  }
  // live
  const conv = s.convergence;
  if (s.compile?.state === 'Failed' && !s.held) {
    return { text: tr('Compile failed'), kind: 'error', tooltip: tr('The last full compile produced no pages. Click to see the problems.') };
  }
  if (s.errorCount > 0) {
    return {
      text: getLang() === 'en' ? `${s.errorCount} error${s.errorCount === 1 ? '' : 's'}` : tr('{0} error(s)', s.errorCount),
      kind: 'error',
      tooltip: tr('LaTeX reported errors. The preview shows the best output so far. Click to open the Problems panel.'),
    };
  }
  if (s.held) {
    return { text: tr('Writing…'), kind: 'ok', tooltip: tr('The part you are writing is not finished yet, so the preview shows it as it was before. If an error is left, it is shown once the cursor leaves the paragraph or you pause.') };
  }
  if (s.pending || conv?.state === 'Stale' || conv?.state === 'Converging') {
    const rest = 'It updates page breaks, references and anything the live path cannot change instantly.';
    return {
      text: tr('Updating layout…'),
      kind: 'busy',
      tooltip: s.lastBackgroundReason ? tr(`A full compile is running because {0}. ${rest}`, s.lastBackgroundReason) : tr(`A full compile is running. ${rest}`),
    };
  }
  if (conv?.state === 'PassLimitReached') {
    return {
      text: tr('Not settled'),
      kind: 'warn',
      tooltip: tr('References or page numbers still changed after {0} compiles ({1}). Click to see the problems.', conv.passes, conv.reasons.join(', ') || 'aux files keep changing'),
    };
  }
  if (s.lastFastMs !== undefined) {
    const ms = fmtMs(s.lastFastMs);
    return { text: tr('Live · {0} ms', ms), kind: 'live', tooltip: tr('The paragraph you edited was re-typeset in {0} ms. Everything is up to date.', ms) };
  }
  return { text: tr('Up to date'), kind: 'ok', tooltip: tr('The preview matches your document. Edits appear as you type.') };
}
