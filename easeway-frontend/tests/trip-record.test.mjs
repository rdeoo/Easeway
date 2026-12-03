import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findTripEstimate, tripTimesError, tripPayload, tripWallTimes } from '../src/utils/trip-record.ts';
import { vancouverInstant, vancouverPickerDate } from '../src/utils/commute-time.ts';

test('logging an overnight trip selects the latest pre-departure estimate for its arrival occurrence', () => {
  const departure = Date.parse('2026-12-03T23:46:00-07:00');
  const arrival_at = '2026-12-04T00:00:00-07:00';
  const before = { arrival_at, leave_at: new Date(departure).toISOString(),
    fetchedAt: departure - 60_000, google_eta_minutes: 7, predicted_minutes: 9 };
  const after = { ...before, fetchedAt: departure + 60_000, google_eta_minutes: 10 };
  const wrongOccurrence = { ...before, arrival_at: '2026-12-05T00:00:00-07:00' };
  const tooOld = { ...before, fetchedAt: departure - 61 * 60_000 };
  const unusable = { ...before, google_eta_minutes: 0 };
  const estimate = findTripEstimate([after, wrongOccurrence, unusable, before, tooOld], Date.parse(arrival_at), departure);
  const payload = tripPayload('37', { departure: new Date(departure).toISOString(),
    arrival: '2026-12-04T00:01:00-07:00', google: estimate?.google_eta_minutes ?? null,
    predicted: estimate?.predicted_minutes ?? null });
  assert.equal(payload.api_eta_minutes, 7);
  assert.equal(payload.predicted_minutes, 9);
  assert.equal(findTripEstimate([after, wrongOccurrence, tooOld, unusable], Date.parse(arrival_at), departure), undefined);
});

test('Vancouver picker values become UTC timestamps and roll an earlier arrival into the next day', () => {
  const selectedDay = vancouverPickerDate(new Date('2026-12-04T06:30:00Z'));
  const { start, end } = tripWallTimes(selectedDay, 23 * 60 + 55, 15);
  const departure = vancouverInstant(start).toISOString();
  const arrival = vancouverInstant(end).toISOString();
  assert.equal(departure, '2026-12-04T06:55:00.000Z');
  assert.equal(arrival, '2026-12-04T07:15:00.000Z');
  assert.equal(tripTimesError(departure, arrival, Date.parse(arrival)), null);
  const sameTime = tripWallTimes(selectedDay, 60, 60);
  assert.equal(+sameTime.start, +sameTime.end);
});
test('trip limits use actual instants across midnight and explicit offsets', () => {
 const start = '2026-12-01T23:59:00-08:00', end = '2026-12-02T08:00:00Z', now = Date.parse(end);
 assert.equal(tripTimesError(start,end,now),null);
 for(const invalid of ['2026-12-02T07:59:59Z','2026-12-03T08:00:01Z','2026-12-02T08:10:00Z','08:00']) assert.ok(tripTimesError(start,invalid,now));
 assert.deepEqual(tripPayload('19',{departure:start,arrival:end,google:7,predicted:9}),{commute_id:19,departure_time:start,arrival_time:end,api_eta_minutes:7,predicted_minutes:9});
});

test('manual logging rejects normalized impossible dates and omits historical estimates', () => {
 assert.ok(tripTimesError('2026-02-30T12:00Z','2026-03-02T12:05Z',Date.parse('2026-03-03T12:00Z')));
 const manual = tripPayload('19',{departure:'2026-03-01T12:00Z',arrival:'2026-03-01T12:05Z',google:null,predicted:null});
 assert.equal(manual.api_eta_minutes,null);
 assert.equal(manual.predicted_minutes,null);
});
