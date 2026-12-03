import type { Commute, SavedEstimate } from '../services/commutes';

export function toMinutes(hhmm: string) {
  const [hours, minutes] = hhmm.split(':').map(Number);
  return hours * 60 + minutes;
}

export function formatTime(minutes: number) {
  const time = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(time / 60);
  const m = time % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export function departureMinutes(commute: Commute) {
  if (commute.estimatedDurationSeconds === null) return null;
  return toMinutes(commute.arrivalTime)
    - Math.ceil(commute.estimatedDurationSeconds / 60) - commute.bufferMinutes;
}

export function departureToday(commute: Commute, today: number, currentMinutes: number) {
  const departure = departureMinutes(commute);
  if (departure === null) return null;
  const week = 7 * 1440;
  const candidates = commute.days.map(day => {
    const offset = (day - today) * 1440 + departure;
    return ((offset % week) + week) % week;
  }).filter(minutes => minutes >= currentMinutes && minutes < 1440);
  return candidates.length ? Math.min(...candidates) : null;
}

export type Trip = {
  arrival: Date;
  // Recommended departure from the stored no-traffic estimate; null without an estimate.
  departure: Date | null;
};

const MINUTE_MS = 60_000;
export const TRAFFIC_WINDOW_MAX_MS = 60 * MINUTE_MS;

export function departureBefore(arrival: Date, durationSeconds: number, bufferMinutes: number) {
  return new Date(
    arrival.getTime() - (Math.ceil(durationSeconds / 60) + bufferMinutes) * MINUTE_MS,
  );
}


// Older Android images still turn Vancouver clocks back in November 2026.
// Use Vancouver's permanent UTC-7 rule from the March transition onward.
const permanentPacificTime = Date.UTC(2026, 2, 8, 10);
const zoneAt = (date: Date) => +date >= permanentPacificTime ? 'Etc/GMT+7' : 'America/Vancouver';
const historicalCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export const stamp = (d: Date) => d.toLocaleString('en-CA', {
  timeZone: zoneAt(d), weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});
export function vancouverPickerDate(date: Date) {
  return new Date(wallTime(date));
}

// A UTC picker value represents Vancouver calendar fields, ready to convert to an instant.
export function vancouverInstant(local: Date) {
  // Use the pre-transition offset for a repeated or skipped Vancouver hour.
  const probe = new Date(local.getTime() + 7 * 3600000);
  const offset = wallTime(probe) - probe.getTime();
  let arrival = new Date(local.getTime() - offset);
  if (wallTime(arrival) < local.getTime()) arrival = new Date(arrival.getTime() + 3600000);
  return arrival;
}
function wallTime(date: Date) {
  if (+date >= permanentPacificTime) return +date - 7 * 3600000;
  const parts = Object.fromEntries(historicalCalendar.formatToParts(date).map(p => [p.type, p.value]));
  return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
}
export function scheduledTrip(commute: Commute, now: Date, todayOnly = false): Trip | null {
  const local = new Date(wallTime(now));
  local.setUTCHours(0, toMinutes(commute.arrivalTime), 0, 0);
  for (let day = 0; day <= (todayOnly ? 0 : 7); day++, local.setUTCDate(local.getUTCDate() + 1)) {
    if (!commute.days.includes(local.getUTCDay() || 7)) continue;
    const arrival = vancouverInstant(local);
    if (!todayOnly && arrival <= now) continue;
    return { arrival, departure: commute.estimatedDurationSeconds === null ? null
      : departureBefore(arrival, commute.estimatedDurationSeconds, commute.bufferMinutes) };
  }
  return null;
}
export const nextTrip = scheduledTrip;

// Traffic-aware estimates start 2x the no-traffic duration before departure, at most 1 hour.
export function trafficWindowStart(departure: Date, staticDurationSeconds: number) {
  const lead = Math.min(2 * staticDurationSeconds * 1000, TRAFFIC_WINDOW_MAX_MS);
  return new Date(departure.getTime() - lead);
}

export function isInTrafficWindow(trip: Trip | null, staticDurationSeconds: number | null, now: Date) {
  if (!trip?.departure || staticDurationSeconds === null) return false;
  const time = now.getTime();
  return time >= trafficWindowStart(trip.departure, staticDurationSeconds).getTime()
    && time < trip.departure.getTime() + MINUTE_MS;
}

export function inRecommendationWindow(now: number, arrival: number, leave: number, travelMs: number) {
  return now < arrival && now >= leave - Math.min(TRAFFIC_WINDOW_MAX_MS, 2 * travelMs);
}

export function commuteRows(commutes: Commute[], estimates: Record<string, SavedEstimate>, now: Date,
  todayOnly: boolean, isTracking: (id: string) => boolean) {
  const localDay = (date: Date) => Math.floor(wallTime(date) / 86400000);
  const today = localDay(now);
  return commutes.flatMap(commute => {
    const active = isTracking(commute.id);
    const trip = scheduledTrip(commute, now, todayOnly) ?? (active ? nextTrip(commute, now) : null);
    if (!trip) return [];
    const cached = estimates[commute.id];
    const estimate = cached && Date.parse(cached.arrival_at) === trip.arrival.getTime() ? cached : undefined;
    const departure = estimate ? new Date(estimate.leave_at) : trip.departure;
    const elapsed = trip.arrival <= now;
    const todayArrival = localDay(trip.arrival) === today;
    return [{ commute, active, trip, estimate, departure, elapsed, todayArrival }];
  }).sort((a, b) => Number(b.active) - Number(a.active) || Number(a.elapsed) - Number(b.elapsed)
    || Number(b.todayArrival) - Number(a.todayArrival)
    || +(a.departure ?? a.trip.arrival) - +(b.departure ?? b.trip.arrival)
    || a.commute.id.localeCompare(b.commute.id));
}
