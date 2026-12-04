import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notificationCommuteId } from '../src/utils/notification-route.ts';
test('accepts backend integer ID, rejects arbitrary route payloads', () => {
  assert.equal(notificationCommuteId(19), '19');
  for (const invalid of [0, -1, '/login', {}, null, 1.5, Infinity, '19']) assert.equal(notificationCommuteId(invalid), null);
});
