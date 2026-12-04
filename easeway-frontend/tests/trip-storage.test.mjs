import { registerHooks } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('account and commute isolate durable drafts, including a frozen unconfirmed finish', async () => {
  const store = new Map();
  globalThis.tripStorageTest = {
    getItem: key => store.get(key), setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key),
  };
  const hooks = registerHooks({
    resolve(id, ctx, next) {
      return id === './auth-storage' ? { url: 'test:trip-storage', shortCircuit: true } : next(id, ctx);
    },
    load(url, ctx, next) {
      return url === 'test:trip-storage' ? { format:'module', shortCircuit:true, source:'export const authStorage = globalThis.tripStorageTest' } : next(url,ctx);
    },
  });
  try {
    const { rememberTripEstimate, clearTripEstimates, writeTrip, writeTripLoggedDay } = await import('../src/lib/trip-storage.ts');
    const draft = { occurrence:'2026-12-03T08:30:00Z', departure:'2026-12-03T08:05:00Z',
      arrival:'2026-12-03T08:25:00Z', google:21, predicted:20, uncertain:true };
    writeTrip('a','19',draft);
    writeTripLoggedDay('a','20','2026-12-03');
    const snapshot = { arrival_at: draft.occurrence, leave_at: draft.departure,
      fetchedAt: Date.now() - 60_000, google_eta_minutes: 7, predicted_minutes: 9 };
    rememberTripEstimate('a', '19', snapshot);
    rememberTripEstimate('a', '19', { ...snapshot, fetchedAt: Date.now() });
    const { readTrip, readTripEstimates, readTripLoggedDay } = await import('../src/lib/trip-storage.ts?relaunch');
    assert.deepEqual(readTrip('a','19'),draft);
    assert.equal(readTrip('b','19'),null);
    assert.equal(readTrip('a','20'),null);
    assert.equal(readTripLoggedDay('a','20'),'2026-12-03');
    assert.equal(readTripLoggedDay('b','20'),null);
    assert.equal(readTripLoggedDay('a','19'),null);
    assert.deepEqual(readTripEstimates('a','19')[1], snapshot);
    assert.deepEqual(readTripEstimates('b','19'), []);
    assert.deepEqual(readTripEstimates('a','20'), []);
    clearTripEstimates('a','19');
    assert.deepEqual(readTripEstimates('a','19'), []);
    writeTrip('b','19',null);
    assert.deepEqual(readTrip('a','19'),draft);
    writeTrip('a','19',null);
    assert.equal(readTrip('a','19'),null);
  } finally { hooks.deregister(); delete globalThis.tripStorageTest; }
});
