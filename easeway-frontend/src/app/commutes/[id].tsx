import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { C, F } from '../../constants/theme';
import { modeIcons, modeLabels } from '../../constants/travel-modes';
import {
  formatDays, formatTime, toMinutes, useCommutes, type Commute,
} from '../../context/CommuteContext';
import { useAuth } from '../../context/AuthContext';
import { ConfirmationDialog, MessageBanner } from '../../components/ui';
import { TripRecorder } from '../../components/TripRecorder';
import { ApiError } from '../../services/api';
import { readTrip } from '../../lib/trip-storage';
import { savedEstimateLabel, sourceLabel } from '../../services/commutes';
import {
  inRecommendationWindow, nextTrip, stamp,
} from '../../utils/commute-time';

type Icon = ComponentProps<typeof Ionicons>['name'];
const REFRESH_INTERVAL_MS = 5 * 60_000;
function duration(seconds: number) {
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function message(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback;
}

export default function CommuteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, loading: authLoading } = useAuth();

  if (authLoading) return null;
  if (!session) return <Redirect href="/login" />;
  return <SavedCommuteScreen key={`${session.user.id}-${id}`} id={id} />;
}

function SavedCommuteScreen({ id }: { id: string }) {
  const { loadCommute, commutes, feedback, setFeedback } = useCommutes();
  const { session } = useAuth();
  const [saved, setSaved] = useState<Commute | null>(() => commutes.find(c => c.id === id) ?? null);
  const [inaccessible, setInaccessible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [confirmEdit, setConfirmEdit] = useState(false);
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    loadCommute(id, controller.signal).then(commute => {
      if (!controller.signal.aborted) { setSaved(commute); setInaccessible(false); }
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) {
        setInaccessible(true);
        setSaved(null);
      }
      setError(message(cause, 'Could not load commute.'));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
    // The retry counter deliberately restarts the focused request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, loadCommute, attempt]));
  const commute = saved;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.topbar}>
        <Pressable
          accessibilityRole="button" accessibilityLabel="Back to commutes" hitSlop={10}
          onPress={() => router.dismissTo('/commutes')}
          style={styles.back}
        >
          <Ionicons name="chevron-back" size={20} color={C.text} />
          <Text style={styles.backText}>Commutes</Text>
        </Pressable>
        {commute && !loading && !error && <Pressable
          accessibilityRole="button" accessibilityLabel="Edit commute"
          onPress={() => setConfirmEdit(true)}
          style={styles.editButton}
        >
          <Text style={styles.backText}>Edit</Text>
        </Pressable>}
      </View>
      {feedback && <View style={styles.feedback}>
        <MessageBanner compact message={feedback.text} tone={feedback.tone} onDismiss={() => setFeedback(null)} />
      </View>}
      {error && <View style={styles.content}>
          <MessageBanner message={error} />
          <Pressable accessibilityRole="button" onPress={() => setAttempt(current => current + 1)}>
            <Text style={styles.backText}>Retry</Text>
          </Pressable>
        </View>}
      {loading ? <Text style={[styles.note, styles.content]}>Loading commute...</Text> : commute ? <>
          <CommuteDetails key={JSON.stringify(commute)} commute={commute} />
        </> : session && !inaccessible && readTrip(session.user.id, id)
          ? <TripRecorder user={session.user.id} id={id} canSubmit={false} />
          : !error && <Text style={[styles.note, styles.content]}>This commute could not be found.</Text>}
      <ConfirmationDialog visible={confirmEdit} title="Edit commute?"
        description={`Edit “${commute?.name ?? 'this commute'}”? Your changes will only be saved when you select Save changes.`}
        confirmLabel="Continue editing" destructive={false} busy={false}
        onCancel={() => setConfirmEdit(false)}
        onConfirm={() => {
          setConfirmEdit(false);
          router.push({ pathname: '/commutes/add', params: { id } });
        }} />
    </SafeAreaView>
  );
}

function CommuteDetails({ commute }: { commute: Commute }) {
  const [now, setNow] = useState(() => new Date());
  const { session } = useAuth();
  const { estimates, refreshEstimate } = useCommutes();
  const [error, setError] = useState('');
  const [foreground, setForeground] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);
  useFocusEffect(useCallback(() => {
    if (!foreground) return;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, [foreground]));
  const trip = nextTrip(commute, now);
  const occurrence = trip?.arrival.getTime();
  const baseline = trip?.departure?.getTime();
  const cached = estimates[commute.id];
  const estimate = cached && Date.parse(cached.arrival_at) === occurrence ? cached : undefined;
  useFocusEffect(useCallback(() => {
    if (!foreground || occurrence === undefined) return;
    const ctl = new AbortController();
    setError('');
    let timer: ReturnType<typeof setTimeout>;
    // Revalidate on focus. The cached result can stay visible while this request runs.
    let lastAttempt = 0;
    let leave = baseline;
    let travelMs = (commute.estimatedDurationSeconds ?? 0) * 1000;
    const tick = async () => {
      const time = Date.now();
      if (time >= occurrence || ctl.signal.aborted) return;
      if (!lastAttempt || (leave !== undefined && time - lastAttempt >= REFRESH_INTERVAL_MS
        && inRecommendationWindow(time, occurrence, leave, travelMs))) {
        lastAttempt = time;
        try {
          const result = await refreshEstimate(commute.id, ctl.signal);
          leave = Date.parse(result.leave_at);
          travelMs = result.google_eta_minutes * 60000;
          if (!ctl.signal.aborted) setError('');
        } catch {
          if (!ctl.signal.aborted) setError('Recommendation update failed. Showing the last available estimate.');
        }
      }
      if (!ctl.signal.aborted) timer = setTimeout(tick, 15000);
    };
    timer = setTimeout(tick, 0);
    return () => { ctl.abort(); clearTimeout(timer); };
  }, [foreground, commute.id, commute.estimatedDurationSeconds, baseline, occurrence, refreshEstimate]));
  const departure = estimate ? new Date(estimate.leave_at) : trip?.departure;
  const staticSeconds = commute.estimatedDurationSeconds;
  const driving = commute.travelMode === 'driving';
  const personalized = estimate && estimate.source !== 'google';
  const leavingNow = departure && departure <= now;
  const googleDuration = estimate ? `${estimate.google_eta_minutes} min`
    : error || !trip ? 'Unavailable' : 'Checking…';

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.eyebrow}>COMMUTE</Text>
      <Text style={styles.title}>{commute.name}</Text>
      <View style={styles.hero}>
        <Text style={styles.label}>RECOMMENDED DEPARTURE</Text>
        <Text style={styles.leaveTime}>{departure ? (leavingNow ? 'Leave now' : stamp(departure)) : 'Unavailable'}</Text>
        {leavingNow && <Text style={styles.sub}>Recommended at {stamp(departure)}</Text>}
        {departure && <Text style={styles.source}>{estimate ? sourceLabel[estimate.source] : savedEstimateLabel}</Text>}
        <MessageBanner message={error} />
      </View>

      <View style={styles.grid}>
        <Stat icon="flag-outline" label="Arrive by"
          value={trip ? stamp(trip.arrival) : formatTime(toMinutes(commute.arrivalTime))}
          detail="Vancouver time" />
        <Stat icon="hourglass-outline" label="Arrival buffer"
          value={`${estimate?.buffer_minutes ?? commute.bufferMinutes} min`} />
        <Stat icon="speedometer-outline" label={driving ? 'Google ETA with traffic' : 'Google route duration'}
          value={googleDuration} detail={estimate ? `Updated ${stamp(new Date(estimate.fetchedAt))}` : undefined} />
        <Stat icon="time-outline" label="Saved baseline"
          value={staticSeconds === null ? 'Unavailable' : duration(staticSeconds)}
          detail={driving ? 'Without traffic' : undefined} />
        {personalized && <Stat icon="trending-up-outline" label="Predicted travel time"
          value={`${estimate.predicted_minutes} min`} detail={sourceLabel[estimate.source]} />}
      </View>

      {session && <TripRecorder user={session.user.id} id={commute.id} commute={commute} />}
      <View style={styles.route}>
        <View style={styles.routeRail}>
          <View style={[styles.routeDot, { backgroundColor: C.green }]} />
          <View style={styles.routeLine} />
          <View style={[styles.routeDot, { backgroundColor: C.red }]} />
        </View>
        <View style={styles.routeStops}>
          <View>
            <Text style={styles.label}>FROM</Text>
            <Text style={styles.routeText}>{commute.origin}</Text>
          </View>
          <View>
            <Text style={styles.label}>TO</Text>
            <Text style={styles.routeText}>{commute.destination}</Text>
          </View>
        </View>
      </View>

      <View style={styles.grid}>
        <Stat icon={modeIcons[commute.travelMode]} label="Travel mode" value={modeLabels[commute.travelMode]} />
        <Stat icon="calendar-outline" label="Repeats" value={formatDays(commute.days)} />
      </View>
    </ScrollView>
  );
}

function Stat({ icon, label, value, detail }: { icon: Icon; label: string; value: string; detail?: string }) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={16} color={C.blueLight} />
      <Text style={styles.statLabel}>{label.toUpperCase()}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {detail && <Text style={styles.statDetail}>{detail}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  topbar: {
    height: 62, paddingHorizontal: 14, borderBottomWidth: 1,
    borderBottomColor: C.line, flexDirection: 'row', alignItems: 'center',
  },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { color: C.text, fontFamily: F.medium, fontSize: 14 },
  feedback: { marginHorizontal: 18, marginTop: 12, marginBottom: 4 },
  editButton: {
    marginLeft: 'auto', minHeight: 44, paddingHorizontal: 18,
    justifyContent: 'center', borderWidth: 1,
    borderRadius: 10, backgroundColor: 'rgba(99,140,255,0.12)',
  },
  content: { paddingHorizontal: 18, paddingTop: 24, paddingBottom: 36 },
  eyebrow: { color: C.green, fontFamily: F.bold, fontSize: 10, letterSpacing: 1 },
  title: { fontFamily: F.displayMedium, fontSize: 23, color: C.text, letterSpacing: -0.7, marginTop: 6, marginBottom: 2 },
  route: {
    flexDirection: 'row', gap: 12, marginTop: 16, borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.card,
  },
  routeRail: { alignItems: 'center', paddingVertical: 3 },
  routeDot: { width: 10, height: 10, borderRadius: 5 },
  routeLine: { flex: 1, width: 2, marginVertical: 4, backgroundColor: C.line },
  routeStops: { flex: 1, gap: 16 },
  routeText: { fontFamily: F.medium, fontSize: 13, color: C.text, marginTop: 3, lineHeight: 18 },
  hero: {
    marginTop: 16, borderRadius: 16, padding: 16, borderWidth: 1,
    borderColor: 'rgba(123,237,141,0.14)', backgroundColor: 'rgba(123,237,141,0.05)',
  },
  label: { fontFamily: F.bold, color: '#8FADD2', fontSize: 9, letterSpacing: 0.9 },
  leaveTime: { fontFamily: F.display, color: C.green, fontSize: 32, marginTop: 4 },
  sub: { fontFamily: F.regular, fontSize: 12, color: '#89A0C2', marginTop: 4 },
  source: { fontFamily: F.medium, fontSize: 13, color: C.text, marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 },
  stat: {
    flexGrow: 1, flexBasis: '45%', borderRadius: 13, padding: 12, gap: 4,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.card,
  },
  statLabel: { fontFamily: F.bold, color: '#8FADD2', fontSize: 9, letterSpacing: 0.8, marginTop: 2 },
  statValue: { fontFamily: F.semibold, color: C.text, fontSize: 16 },
  statDetail: { fontFamily: F.regular, color: C.muted, fontSize: 11, lineHeight: 15 },
  note: { fontFamily: F.regular, fontSize: 11, color: C.muted, textAlign: 'center' },
});
