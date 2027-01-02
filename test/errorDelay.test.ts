import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { ErrorHold, type Found, type Item, paragraphAt } from '../src/errorDelay';

const err = (message: string, line = 10): Item => ({ severity: 'error', message, line });

/** The paragraph being written begins at line 10. */
function setup(t: TestContext, delay = 10_000) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const on = { busy: false };
  const now: Record<Found, string[]> = { live: [], background: [] };
  const log: string[] = [];
  const h = new ErrorHold<Item>({
    show: (found, items) => {
      now[found] = items.map((i) => i.message);
      log.push(`${found}:${now[found].join()}`);
    },
    changed: () => undefined,
    delayMs: () => delay,
    busy: () => on.busy,
    above: (d) => d.line! < 10,
  });
  return { h, now, log, on, tick: (ms: number) => t.mock.timers.tick(ms) };
}

test('a half-typed formula shows no error, from either compile', (t) => {
  const { h, log, tick } = setup(t);
  for (const found of ['live', 'background'] as const) {
    for (let i = 0; i < 20; i++) {
      h.edited();
      tick(300);
      h.update(found, [err(`Missing ${i}`)]);
      tick(4000); // thinking
      assert.equal(h.holding, true);
    }
    h.edited();
    h.update(found, []);
  }
  tick(60_000);
  assert.deepEqual(log.filter((l) => /Missing/.test(l)), []);
  assert.equal(h.holding, false);
});

test('an error that is left is shown after the pause', (t) => {
  const { h, now, tick } = setup(t);
  h.edited();
  h.update('live', [err('a')]);
  tick(9999);
  assert.deepEqual([now.live, h.count], [[], 1]);
  tick(1);
  assert.deepEqual([now.live, h.count], [['a'], 0]);
});

test('… and soon after the cursor has left', (t) => {
  const { h, now, tick } = setup(t);
  h.edited();
  h.update('background', [err('a')]);
  h.left();
  tick(499);
  assert.deepEqual(now.background, []);
  tick(1);
  assert.deepEqual(now.background, ['a']);
});

test('leaving a finished formula does not flash what was wrong before its last key', (t) => {
  const { h, now, log, on, tick } = setup(t);
  h.edited();
  h.update('background', [err('a')]);
  h.edited(); // the last bracket; a full compile of it starts
  on.busy = true;
  h.left();
  tick(5000);
  assert.deepEqual(now.background, []);
  h.update('background', []);
  on.busy = false;
  h.flush();
  tick(60_000);
  assert.deepEqual(log.filter((l) => /a/.test(l.split(':')[1])), []);
});

test('a full compile that never ends does not hide errors for good', (t) => {
  const { h, now, on, tick } = setup(t);
  on.busy = true;
  h.edited();
  h.update('background', [err('a')]);
  tick(10_001);
  assert.deepEqual(now.background, ['a']);
});

test('errors above the part being written are shown at once', (t) => {
  const { h, now } = setup(t);
  h.edited();
  h.update('background', [err('before', 3), err('here', 12)]);
  assert.deepEqual([now.background, h.count], [['before'], 1]);
});

test('errors on screen stay until fixed, and go at once then', (t) => {
  const { h, now } = setup(t);
  h.update('background', [err('a'), err('b')]);
  assert.deepEqual(now.background, ['a', 'b'], 'nobody is typing');
  h.edited();
  h.update('background', [err('b'), err('new')]);
  assert.deepEqual(now.background, ['b']);
  h.update('background', []);
  assert.deepEqual(now.background, []);
});

test('warnings are shown at once, and so are errors with a delay of 0', (t) => {
  const { h, now } = setup(t, 0);
  h.edited();
  h.update('live', [{ severity: 'warning', message: 'w' }]);
  assert.deepEqual(now.live, ['w']);
  h.update('live', [err('e')]);
  assert.deepEqual(now.live, ['e']);
});

test('a compile without pages is told of like an error', (t) => {
  const { h, tick } = setup(t);
  let told = 0;
  h.failed(() => told++);
  assert.equal(told, 1, 'nobody is typing');
  h.edited();
  h.failed(() => told++);
  assert.deepEqual([told, h.holding], [1, true]);
  h.passed();
  tick(60_000);
  assert.deepEqual([told, h.holding], [1, false], 'the next one made pages');
  h.edited();
  h.failed(() => told++);
  tick(10_000);
  assert.equal(told, 2);
});

test('nothing comes after clear', (t) => {
  const { h, log, tick } = setup(t);
  h.edited();
  h.update('live', [err('a')]);
  h.clear();
  const n = log.length;
  tick(60_000);
  assert.equal(log.length, n);
});

test('the paragraph around a line', () => {
  const text = ['a', '', 'b', '\\[', 'x', '\\]', ' ', 'c'];
  const at = (line: number) => paragraphAt((i) => text[i], text.length, line);
  assert.deepEqual([at(4), at(0), at(6), at(7), at(99)], [[2, 5], [0, 0], [6, 6], [7, 7], [7, 7]]);
});
