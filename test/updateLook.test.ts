import { strict as assert } from 'assert';
import { test } from 'node:test';
import { looker, type Newer, type Store } from '../src/updateLook';

const HOUR = 60 * 60 * 1000;

/** VS Code's storage outlives a window; `start()` is a new window on the same storage. */
function setup() {
  const kept = new Map<string, unknown>();
  const store: Store = { get: <T>(k: string) => kept.get(k) as T | undefined, update: async (k, v) => void kept.set(k, v) };
  const s = { online: true, enabled: true, newest: undefined as string | undefined, asked: 0, offered: [] as string[], now: 1000 * HOUR };
  const start = () => {
    const look = looker({
      store,
      key: 'last',
      enabled: () => s.enabled,
      newest: async (): Promise<Newer | undefined> => {
        s.asked++;
        if (!s.online) throw new Error('offline');
        return s.newest ? { id: s.newest, text: s.newest } : undefined;
      },
      offer: (n) => void s.offered.push(n.id),
    });
    return () => look(() => s.now);
  };
  return { s, start };
}

test('every start looks, and a version out since the last start is offered at once', async () => {
  const { s, start } = setup();
  await start()();
  assert.deepEqual([s.asked, s.offered], [1, []]);
  s.now += HOUR;
  s.newest = 'v2';
  await start()();
  assert.deepEqual([s.asked, s.offered], [2, ['v2']]);
});

test('the same version is offered once a day, another one at once', async () => {
  const { s, start } = setup();
  s.newest = 'v2';
  await start()();
  s.now += HOUR;
  await start()();
  assert.deepEqual([s.asked, s.offered], [2, ['v2']]);
  s.newest = 'v3';
  await start()();
  assert.deepEqual(s.offered, ['v2', 'v3']);
  s.now += 24 * HOUR;
  await start()();
  assert.deepEqual(s.offered, ['v2', 'v3', 'v3']);
});

test('started offline: looks again until there is an answer, even on the day of another look', async () => {
  const { s, start } = setup();
  await start()();
  s.now += HOUR;
  s.newest = 'v2';
  s.online = false;
  const look = start();
  await look();
  assert.deepEqual(s.offered, []);
  s.online = true;
  s.now += HOUR / 2;
  await look();
  assert.deepEqual(s.offered, ['v2']);
});

test('a window that stays open looks once a day', async () => {
  const { s, start } = setup();
  const look = start();
  for (let i = 0; i < 96; i++, s.now += HOUR / 2) await look();
  assert.equal(s.asked, 2);
});

test('off: never looks', async () => {
  const { s, start } = setup();
  s.enabled = false;
  await start()();
  assert.equal(s.asked, 0);
});
