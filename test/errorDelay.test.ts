import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ErrorDelay } from '../src/errorDelay';

const err = (message: string) => ({ severity: 'error', message });
const setup = (delay = 500) => {
  const shown: string[][] = [];
  const d = new ErrorDelay<{ severity: string; message: string }>((items) => shown.push(items.map((i) => i.message)), () => delay);
  return { d, shown };
};

test('errors wait until typing pauses, and only the newest is shown', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { d, shown } = setup();
  d.update([err('a')]);
  t.mock.timers.tick(400);
  d.update([err('b')]);
  t.mock.timers.tick(499);
  assert.deepEqual(shown, []);
  t.mock.timers.tick(1);
  assert.deepEqual(shown, [['b']]);
});

test('a finished command shows no error at all', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { d, shown } = setup();
  d.update([err('half-typed')]);
  t.mock.timers.tick(100);
  d.update([]);
  t.mock.timers.tick(5000);
  assert.deepEqual(shown, [[]]);
});

test('warnings are shown at once, and so are errors with a delay of 0', () => {
  const a = setup();
  a.d.update([{ severity: 'warning', message: 'w' }]);
  assert.deepEqual(a.shown, [['w']]);
  const b = setup(0);
  b.d.update([err('e')]);
  assert.deepEqual(b.shown, [['e']]);
});

test('cancel drops waiting errors', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { d, shown } = setup();
  d.update([err('old')]);
  d.cancel();
  t.mock.timers.tick(5000);
  assert.deepEqual(shown, []);
});
