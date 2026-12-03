import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { clearTripEstimates, readTrip, rememberTripEstimate } from '../lib/trip-storage';
import { TRIP_ESTIMATE_WINDOW_MS } from '../utils/trip-record';
import { useAuth } from './AuthContext';
import type { Feedback } from '../components/ui';
import { createCommute, getCommuteEstimate, type SavedEstimate, getCommute, listCommutes, removeCommute, updateCommute, type Commute, type NewCommute } from '../services/commutes';
export type { Commute, TravelMode } from '../services/commutes';
export { toMinutes, formatTime, departureMinutes } from '../utils/commute-time';

type CommuteStore = {
  estimates: Record<string, SavedEstimate>;
  refreshEstimate: (id: string, signal: AbortSignal) => Promise<SavedEstimate>;
  commutes: Commute[];
  loading: boolean;
  error: string | null;
  retry: () => void;
  feedback: Feedback | null;
  setFeedback: (feedback: Feedback | null) => void;
  addCommute: (commute: NewCommute) => Promise<void>;
  loadCommute: (id: string, signal?: AbortSignal) => Promise<Commute>;
  editCommute: (id: string, changes: Partial<NewCommute>) => Promise<void>;
  deleteCommute: (id: string) => Promise<void>;
};

const Context = createContext<CommuteStore | null>(null);

export function CommuteProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  return <UserCommuteProvider key={userId ?? 'signed-out'} userId={userId}>
    {children}
  </UserCommuteProvider>;
}

function UserCommuteProvider({ children, userId }: { children: ReactNode; userId?: string }) {
  const [estimates, setEstimates] = useState<Record<string, SavedEstimate>>({});
  const revisions = useState(() => new Map<string, number>())[0];
  const invalidate = (id: string) => {
    revisions.set(id, (revisions.get(id) ?? 0) + 1);
    setEstimates(current => { const next = { ...current }; delete next[id]; return next; });
    if (userId) {
      try { clearTripEstimates(userId, id); } catch { /* Optional on-device history. */ }
    }
  };
  const refreshEstimate = useCallback(async (id: string, signal: AbortSignal) => {
    const revision = (revisions.get(id) ?? 0) + 1;
    revisions.set(id, revision);
    const result = await getCommuteEstimate(id, signal);
    if (!signal.aborted && revisions.get(id) === revision) {
      setEstimates(old => ({ ...old, [id]: result }));
      if (userId && result.google_eta_minutes > 0
        && Math.abs(Date.parse(result.leave_at) - result.fetchedAt) <= TRIP_ESTIMATE_WINDOW_MS) {
        try { rememberTripEstimate(userId, id, result); } catch { /* Keep displaying the current estimate. */ }
      }
    }
    return result;
  }, [revisions, userId]);
  const [commutes, setCommutes] = useState<Commute[]>([]);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [loading, setLoading] = useState(Boolean(userId));
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    listCommutes(controller.signal).then(saved => {
      if (!controller.signal.aborted) setCommutes(saved);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'Could not load commutes.');
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [userId, attempt]);

  const addCommute = async (commute: NewCommute) => {
    setFeedback(null);
    const saved = await createCommute(commute);
    setCommutes(current => [...current, saved]);
    setFeedback({ text: 'Commute created successfully.', tone: 'success' });
  };
  const loadCommute = useCallback(async (id: string, signal?: AbortSignal) => {
    const saved = await getCommute(id, signal);
    if (!signal?.aborted) setCommutes(current => current.some(commute => commute.id === id)
      ? current.map(commute => commute.id === id ? saved : commute) : [...current, saved]);
    return saved;
  }, []);
  const editCommute = async (id: string, changes: Partial<NewCommute>) => {
    setFeedback(null);
    if (userId && readTrip(userId, id)) throw new Error('Resolve the saved trip draft before editing.');
    const saved = await updateCommute(id, changes);
    invalidate(id);
    setCommutes(current => current.map(commute => commute.id === id ? saved : commute));
    setFeedback({ text: 'Commute updated successfully.', tone: 'success' });
  };
  const deleteCommute = async (id: string) => {
    setFeedback(null);
    if (userId && readTrip(userId, id)) throw new Error('Resolve the saved trip draft before deleting.');
    await removeCommute(id);
    invalidate(id);
    setCommutes(current => current.filter(commute => commute.id !== id));
    setFeedback({ text: 'Commute deleted successfully.', tone: 'success' });
  };
  return (
    <Context.Provider value={{
      estimates, refreshEstimate, commutes, loading, error, feedback, setFeedback, retry: () => {
        setLoading(true);
        setError(null);
        setAttempt(current => current + 1);
      },
      addCommute, loadCommute, editCommute, deleteCommute,
    }}>
      {children}
    </Context.Provider>
  );
}

export function useCommutes() {
  const value = useContext(Context);
  if (!value) throw new Error('useCommutes must be inside CommuteProvider');
  return value;
}

export function formatDays(days: number[]) {
  const ordered = [...days].sort((a, b) => a - b);
  if (ordered.join(',') === '1,2,3,4,5') return 'Mon–Fri';
  if (ordered.length === 7) return 'Every day';
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return ordered.map(d => names[d - 1]).join(', ');
}
