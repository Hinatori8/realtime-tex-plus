import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AutoSave } from '../src/autoSave';
import { BuildPause, type Memory, type Setting, type Where } from '../src/buildPause';

function world(values: Partial<Record<Where, string>>) {
  const saved = new Map<Where, { value: string | null }>();
  const v = { ...values };
  const setting: Setting = {
    get: (w) => v[w],
    set: async (w, x) => {
      if (x === undefined) delete v[w];
      else v[w] = x;
    },
  };
  const memory: Memory = {
    get: (w) => saved.get(w),
    set: async (w, s) => {
      if (s) saved.set(w, s);
      else saved.delete(w);
    },
  };
  return { v, saved, window: () => new BuildPause(setting, memory, () => undefined) };
}

test('the auto build is off while live and comes back', async () => {
  const w = world({ user: 'onSave' });
  const p = w.window();
  await p.update(true);
  assert.deepEqual(w.v, { user: 'never' });
  await p.update(false);
  assert.deepEqual(w.v, { user: 'onSave' });
  assert.equal(w.saved.size, 0);
});

test('a setting that was not written is removed again', async () => {
  const w = world({});
  const p = w.window();
  await p.update(true);
  assert.deepEqual(w.v, { user: 'never' });
  await p.update(false);
  assert.deepEqual(w.v, {});
});

test('a project that sets the value has it changed there only', async () => {
  const w = world({ user: 'onSave', project: 'onFileChange' });
  const p = w.window();
  await p.update(true);
  assert.deepEqual(w.v, { user: 'onSave', project: 'never' });
  await p.update(false);
  assert.deepEqual(w.v, { user: 'onSave', project: 'onFileChange' });
});

test("a user's own never stays never", async () => {
  const w = world({ user: 'never' });
  const p = w.window();
  await p.update(true);
  await p.update(false);
  assert.deepEqual(w.v, { user: 'never' });
});

test('a window that closed while live is made good at the next start', async () => {
  const w = world({ user: 'onSave' });
  await w.window().update(true);
  await w.window().recover();
  assert.deepEqual(w.v, { user: 'onSave' });
});

test('a value chosen meanwhile is not overwritten', async () => {
  const w = world({ user: 'onSave' });
  await w.window().update(true);
  w.v.user = 'onFileChange';
  await w.window().recover();
  assert.deepEqual(w.v, { user: 'onFileChange' });
});

test('two live windows: the last one to close puts it back', async () => {
  const w = world({ user: 'onSave' });
  const [a, b] = [w.window(), w.window()];
  await a.update(true);
  await b.update(true);
  await a.update(false);
  await b.recheck();
  assert.deepEqual(w.v, { user: 'never' });
  await b.update(false);
  assert.deepEqual(w.v, { user: 'onSave' });
});

test('a project value that appears while live: both come back', async () => {
  const w = world({ user: 'onSave' });
  const p = w.window();
  await p.update(true);
  w.v.project = 'onFileChange';
  await p.recheck();
  assert.deepEqual(w.v, { user: 'never', project: 'never' });
  await p.update(false);
  assert.deepEqual(w.v, { user: 'onSave', project: 'onFileChange' });
});

test('fast start and stop end in the last state', async () => {
  const w = world({ user: 'onSave' });
  const p = w.window();
  void p.update(true);
  void p.update(false);
  void p.update(true);
  await p.update(false);
  assert.deepEqual(w.v, { user: 'onSave' });
});

test('a document is saved once, after typing pauses', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const saves: string[] = [];
  const s = new AutoSave<string>((d) => saves.push(d));
  s.edited('a', 'a', 3000);
  t.mock.timers.tick(2900);
  s.edited('a', 'a', 3000);
  s.edited('b', 'b', 3000);
  s.edited('off', 'off', 0);
  t.mock.timers.tick(2999);
  assert.deepEqual(saves, []);
  s.cancel('b');
  t.mock.timers.tick(10000);
  assert.deepEqual(saves, ['a']);
});
