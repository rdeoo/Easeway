// These local Date fixtures are in November 2026, after Vancouver adopted UTC-7.
process.env.TZ = 'Etc/GMT+7';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultCommutes } from '../src/constants/default-commutes.ts';
import {
  commuteRows, inRecommendationWindow, departureMinutes, departureToday, formatTime, isInTrafficWindow, nextTrip, stamp, trafficWindowStart,
} from '../src/utils/commute-time.ts';

test('default Work commute departs at 08:00 with Google duration and buffer', () => {
  assert.equal(defaultCommutes[0].estimatedDurationSeconds, 1183);
  assert.equal(departureMinutes(defaultCommutes[0]), 480);
  assert.equal(formatTime(departureMinutes(defaultCommutes[0])), '8:00 AM');
});

test('default class commute rounds 1803 seconds up, departing at 17:19', () => {
  assert.equal(defaultCommutes[1].estimatedDurationSeconds, 1803);
  assert.equal(formatTime(departureMinutes(defaultCommutes[1])), '5:19 PM');
});

test('08:30 arrival minus 50-minute ETA and 10-minute buffer departs at 07:30', () => {
  const commute = {
    ...defaultCommutes[0], arrivalTime: '08:30',
    estimatedDurationSeconds: 50 * 60, bufferMinutes: 10,
  };
  assert.equal(departureMinutes(commute), 450);
  assert.equal(formatTime(departureMinutes(commute)), '7:30 AM');
  assert.deepEqual(nextTrip(commute, monday(7)).departure, monday(7, 30));
});

test('large 120-minute buffer is fully subtracted from the departure recommendation', () => {
  const commute = {
    ...defaultCommutes[0], arrivalTime: '08:30',
    estimatedDurationSeconds: 50 * 60, bufferMinutes: 120,
  };
  assert.equal(departureMinutes(commute), 340);
  assert.equal(formatTime(departureMinutes(commute)), '5:40 AM');
  assert.deepEqual(nextTrip(commute, monday(5)).departure, monday(5, 40));
});

test('zero buffer subtracts only the ETA: 08:30 minus 50 minutes departs at 07:40', () => {
  const commute = {
    ...defaultCommutes[0], arrivalTime: '08:30',
    estimatedDurationSeconds: 50 * 60, bufferMinutes: 0,
  };
  assert.equal(departureMinutes(commute), 460);
  assert.equal(formatTime(departureMinutes(commute)), '7:40 AM');
  assert.deepEqual(nextTrip(commute, monday(7)).departure, monday(7, 40));
});

test('rounds partial minutes up but not exact minutes', () => {
  const commute = { ...defaultCommutes[0], bufferMinutes: 0 };
  assert.equal(departureMinutes({ ...commute, estimatedDurationSeconds: 60 }), 509);
  assert.equal(departureMinutes({ ...commute, estimatedDurationSeconds: 61 }), 508);
  assert.equal(departureMinutes({ ...commute, estimatedDurationSeconds: 0 }), 510);
});

test('missing legacy estimates never produce a fabricated departure', () => {
  const commute = { ...defaultCommutes[0], estimatedDurationSeconds: null };
  assert.equal(departureMinutes(commute), null);
  assert.equal(departureToday(commute, 1, 0), null);
});

test('departures crossing midnight are shown on the previous day, including Sunday', () => {
  const commute = {
    ...defaultCommutes[0], arrivalTime: '00:10', days: [1],
    estimatedDurationSeconds: 1200, bufferMinutes: 10,
  };
  assert.equal(departureMinutes(commute), -20);
  assert.equal(formatTime(departureMinutes(commute)), '11:40 PM');
  assert.equal(departureToday(commute, 7, 1380), 1420);
  assert.equal(departureToday(commute, 7, 1421), null);
  assert.equal(departureToday(commute, 1, 0), null);
  const trip = nextTrip(commute, new Date(2026, 10, 8, 23, 0));
  assert.deepEqual(trip.departure, new Date(2026, 10, 8, 23, 40));
  assert.deepEqual(trip.arrival, new Date(2026, 10, 9, 0, 10));
});

test('upcoming selection excludes passed departures and non-scheduled days', () => {
  assert.equal(departureToday(defaultCommutes[0], 1, 479), 480);
  assert.equal(departureToday(defaultCommutes[0], 1, 481), null);
  assert.equal(departureToday(defaultCommutes[0], 7, 0), null);
});

// Monday 2026-11-09 local time; the Work commute departs 08:00 with a 1183 s estimate.
const monday = (hours, minutes = 0) => new Date(2026, 10, 9, hours, minutes);

test('nextTrip returns today\'s trip until its arrival', () => {
  const work = defaultCommutes[0];
  const trip = nextTrip(work, monday(7, 59));
  assert.deepEqual(trip.departure, monday(8, 0));
  assert.deepEqual(trip.arrival, monday(8, 30));
  assert.deepEqual(nextTrip(work, new Date(2026, 10, 9, 8, 0, 59)).departure, monday(8, 0));
  assert.deepEqual(nextTrip(work, monday(8, 1)).departure, monday(8));
});

test('nextTrip skips non-commute days and wraps the week', () => {
  const work = defaultCommutes[0];
  // Friday after departure -> next Monday.
  assert.deepEqual(nextTrip(work, new Date(2026, 10, 13, 9, 0)).departure, new Date(2026, 10, 16, 8, 0));
  const sundayOnly = { ...work, days: [7] };
  assert.deepEqual(nextTrip(sundayOnly, monday(9)).arrival, new Date(2026, 10, 15, 8, 30));
});

test('nextTrip uses the arrival time when there is no saved estimate', () => {
  const trip = nextTrip({ ...defaultCommutes[0], estimatedDurationSeconds: null }, monday(8, 15));
  assert.equal(trip.departure, null);
  assert.deepEqual(trip.arrival, monday(8, 30));
});

test('traffic window opens at double the no-traffic duration, capped at one hour', () => {
  const departure = monday(8, 0);
  assert.deepEqual(trafficWindowStart(departure, 1183), new Date(departure.getTime() - 2366_000));
  assert.deepEqual(trafficWindowStart(departure, 1800), monday(7, 0));
  assert.deepEqual(trafficWindowStart(departure, 5400), monday(7, 0));
});

test('isInTrafficWindow is only true between window start and departure', () => {
  const work = defaultCommutes[0];
  const at = now => isInTrafficWindow(nextTrip(work, now), work.estimatedDurationSeconds, now);
  assert.equal(at(monday(7, 20)), false); // 40 min before; window is ~39.4 min
  assert.equal(at(monday(7, 21)), true);
  assert.equal(at(monday(8, 0)), true);
  assert.equal(at(monday(8, 1)), false);
  assert.equal(isInTrafficWindow(null, 1183, monday(7, 30)), false);
  const noEstimate = { ...work, estimatedDurationSeconds: null };
  assert.equal(isInTrafficWindow(nextTrip(noEstimate, monday(7, 30)), null, monday(7, 30)), false);
});

test('refresh includes a late departure but stops at arrival and caps the lead', () => {
  assert.equal(inRecommendationWindow(999, 1100, 950, 30), true);
  assert.equal(inRecommendationWindow(1100, 1100, 950, 30), false);
  assert.equal(inRecommendationWindow(0, 5000000, 4000000, 3000000), false);
});

test('Today keeps late arrivals, sorts elapsed last, and ignores old cache entries', () => {
  const base = { ...defaultCommutes[0], days: [1], estimatedDurationSeconds: 1800 };
  const late = { ...base, id: 'late', arrivalTime: '08:30' };
  const elapsed = { ...base, id: 'elapsed', arrivalTime: '07:30' };
  const other = { ...base, id: 'other', days: [2] };
  const rows = commuteRows([elapsed, other, late], {late:{arrival_at:'2025-12-01T08:30:00-08:00'}}, monday(8,10), true, () => false);
  assert.deepEqual(rows.map(r => r.commute.id), ['late','elapsed']);
  assert.equal(rows[0].estimate, undefined);
  assert.equal(commuteRows([other, late], {}, monday(8,10), true, id => id==='other')[0].active,true);
});

test('same-occurrence refresh changes home order without mutating records or applying a second buffer', () => {
  const base = { ...defaultCommutes[0], days:[1], arrivalTime:'08:30', estimatedDurationSeconds:600, bufferMinutes:5 };
  const a={...base,id:'a'}, b={...base,id:'b'};
  const records=[a,b], arrival_at=monday(8,30).toISOString();
  const rows = commuteRows(records,{b:{arrival_at,leave_at:monday(8,5).toISOString()}},monday(7),false,()=>false);
  assert.equal(rows[0].commute.id,'b');
  assert.equal(+rows[0].departure,+monday(8,5));
  assert.equal(records[0].id,'a');
});

test('at 8:06 Vancouver time the 7:35 arrival is elapsed and the evening commute leads both lists', () => {
  const now = new Date('2026-12-03T15:06:00Z');
  const morning = { ...defaultCommutes[0], id: 'morning', days: [4], arrivalTime: '07:35' };
  const evening = { ...morning, id: 'evening', arrivalTime: '19:20' };
  // The overnight commute leaves earlier but its arrival is tomorrow.
  const overnight = { ...morning, id: 'overnight', days: [5], arrivalTime: '00:15', estimatedDurationSeconds: 8 * 3600 };
  const records = [morning, overnight, evening];
  const today = commuteRows(records, {}, now, true, () => false);
  assert.deepEqual(today.map(row => [row.commute.id, row.elapsed]), [['evening', false], ['morning', true]]);
  assert.equal(today[1].trip.arrival.toISOString(), '2026-12-03T14:35:00.000Z');
  assert.match(stamp(today[1].trip.arrival), /7:35/);
  const all = commuteRows(records, {}, now, false, () => false);
  assert.deepEqual(all.map(row => [row.commute.id, row.todayArrival]), [
    ['evening', true], ['overnight', false], ['morning', false],
  ]);
  const atLastArrival = commuteRows(records, {}, new Date('2026-12-03T19:20:00-07:00'), true, () => false);
  assert.ok(atLastArrival.every(row => row.elapsed));
});

test('historical Vancouver winter arrivals retain UTC-8', () => {
  const commute = { ...defaultCommutes[0], days: [4], arrivalTime: '07:35' };
  const trip = nextTrip(commute, new Date('2025-12-04T14:00:00Z'));
  assert.equal(trip.arrival.toISOString(), '2025-12-04T15:35:00.000Z');
});

test('the home row uses an updated model recommendation for the same midnight arrival', () => {
  const commute = { ...defaultCommutes[0], id: '37', days: [5], arrivalTime: '00:00', bufferMinutes: 5 };
  const now = new Date('2026-12-03T10:00:00-07:00');
  const arrival_at = '2026-12-04T00:00:00-07:00';
  const previous = { commute_id: 37, arrival_at, leave_at: '2026-12-03T23:47:00-07:00',
    google_eta_minutes: 7, predicted_minutes: 8, source: 'ratio', buffer_minutes: 5, fetchedAt: +now - 60_000 };
  const model = { ...previous, leave_at: '2026-12-03T23:46:00-07:00',
    predicted_minutes: 9, source: 'model', fetchedAt: +now };
  const rows = estimate => commuteRows([commute], { 37: estimate }, now, false, () => false);
  assert.equal(rows(previous)[0].estimate.source, 'ratio');
  const [updated] = rows(model);
  assert.equal(updated.estimate.source, 'model');
  assert.equal(updated.estimate.predicted_minutes, 9);
  assert.equal(updated.departure.toISOString(), '2026-12-04T06:46:00.000Z');
});
