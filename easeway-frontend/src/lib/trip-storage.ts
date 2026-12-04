import { authStorage } from './auth-storage';
import type { TripDraft, TripEstimate } from '../utils/trip-record';

const ESTIMATE_RETENTION_MS = 30 * 24 * 60 * 60_000;

function key(user: string, id: string) { return 'easeway.trip.' + user + '.' + id; }
export function readTrip(user: string, id: string): TripDraft | null {
  const raw = authStorage?.getItem(key(user, id));
  return raw ? JSON.parse(raw) : null;
}
export function writeTrip(user: string, id: string, draft: TripDraft | null) {
  if (!authStorage) throw new Error('Trip storage is unavailable.');
  if (draft) authStorage.setItem(key(user, id), JSON.stringify(draft));
  else authStorage.removeItem(key(user, id));
}

export function readTripLoggedDay(user: string, id: string) {
  return authStorage?.getItem(key(user, id) + '.logged-day') ?? null;
}

export function writeTripLoggedDay(user: string, id: string, day: string) {
  authStorage?.setItem(key(user, id) + '.logged-day', day);
}

export function readTripEstimates(user: string, id: string): TripEstimate[] {
  try {
    const raw = authStorage?.getItem(key(user, id) + '.estimates');
    const estimates = raw ? JSON.parse(raw) : [];
    return Array.isArray(estimates)
      ? estimates.filter(estimate => estimate && estimate.fetchedAt >= Date.now() - ESTIMATE_RETENTION_MS)
      : [];
  } catch {
    return [];
  }
}

export function rememberTripEstimate(user: string, id: string, estimate: TripEstimate) {
  const { arrival_at, leave_at, fetchedAt, google_eta_minutes, predicted_minutes } = estimate;
  const previous = readTripEstimates(user, id);
  authStorage?.setItem(key(user, id) + '.estimates', JSON.stringify([
    { arrival_at, leave_at, fetchedAt, google_eta_minutes, predicted_minutes }, ...previous,
  ]));
}

export function clearTripEstimates(user: string, id: string) {
  authStorage?.removeItem(key(user, id) + '.estimates');
}
