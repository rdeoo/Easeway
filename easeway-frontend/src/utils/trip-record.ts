import type { SavedEstimate } from '../services/commutes';

export type TripEstimate = Pick<SavedEstimate,
  'arrival_at' | 'leave_at' | 'fetchedAt' | 'google_eta_minutes' | 'predicted_minutes'>;

export const TRIP_ESTIMATE_WINDOW_MS = 60 * 60_000;

export function findTripEstimate(estimates: TripEstimate[], occurrence: number, departure: number) {
  // Stored newest first. A response received after the entered departure is ineligible.
  return estimates.find(estimate => Date.parse(estimate.arrival_at) === occurrence
    && estimate.fetchedAt <= departure
    && departure - estimate.fetchedAt <= TRIP_ESTIMATE_WINDOW_MS
    && Math.abs(Date.parse(estimate.leave_at) - departure) <= TRIP_ESTIMATE_WINDOW_MS
    && Number.isInteger(estimate.google_eta_minutes)
    && estimate.google_eta_minutes > 0 && estimate.google_eta_minutes <= 1440);
}

export type TripDraft = {
  occurrence: string | null;
  departure: string;
  arrival?: string;
  google: number | null;
  predicted: number | null;
  uncertain?: boolean;
};

export function tripWallTimes(date: Date, departure: number, arrival: number) {
  const start = new Date(date);
  const end = new Date(date);
  start.setUTCHours(0, departure, 0, 0);
  end.setUTCHours(0, arrival, 0, 0);
  if (arrival < departure) end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

export function tripTimesError(start: string, end: string, now = Date.now()) {
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i;
  const a = Date.parse(start), b = Date.parse(end);
  if (![start, end].every(s => iso.test(s)) || !Number.isFinite(b - a)) return 'Choose valid departure and arrival times.';
  for (const value of [start, end]) {
    const [year, month, day] = value.slice(0, 10).split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCDate() !== day || date.getUTCMonth() !== month - 1 || Number(value.slice(11, 13)) > 23) {
      return 'Enter a valid calendar date and time.';
    }
  }
  if (b - a < 60000 || b - a > 86400000) return 'Travel time must be between one minute and 24 hours.';
  if (b > now + 300000) return 'Arrival is more than five minutes ahead.';
  return null;
}
export function tripPayload(id: string, draft: TripDraft) {
  return { commute_id: Number(id), departure_time: draft.departure, arrival_time: draft.arrival,
    api_eta_minutes: draft.google, predicted_minutes: draft.predicted };
}
