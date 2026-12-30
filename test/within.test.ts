import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TooLong, within } from '../src/within';

test('work that ends in time keeps its result, work that does not is given up', async () => {
  assert.equal(await within(Promise.resolve(3), 1000), 3);
  await assert.rejects(within(Promise.reject(new Error('own')), 1000), /own/);
  await assert.rejects(within(new Promise(() => undefined), 10), TooLong);
});
