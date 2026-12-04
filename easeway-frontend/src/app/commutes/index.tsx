import { Fragment, useCallback, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { Brand, ConfirmationDialog, MessageBanner } from '../../components/ui';
import { C, F } from '../../constants/theme';
import { modeIcons } from '../../constants/travel-modes';
import {
  useCommutes, formatDays, formatTime,
  toMinutes,
} from '../../context/CommuteContext';
import { useAuth } from '../../context/AuthContext';
import { readTrip, readTripLoggedDay } from '../../lib/trip-storage';
import { savedEstimateLabel, sourceLabel } from '../../services/commutes';
import { commuteRows, stamp, vancouverPickerDate } from '../../utils/commute-time';

export default function CommutesScreen() {
  const { commutes, estimates, loading, error: loadError, retry, deleteCommute, feedback, setFeedback } = useCommutes();
  const { session, loading: authLoading, signOut } = useAuth();
  const [now, setNow] = useState(() => new Date());
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const deletingRef = useRef(false);
  const [deleteError, setDeleteError] = useState('');

  const [todayOnly, setTodayOnly] = useState(false);
  const [revealedDeparture, setRevealedDeparture] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    setNow(new Date());
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setNow(new Date());
    });
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => { clearInterval(timer); subscription.remove(); };
  }, []));
  const today = vancouverPickerDate(now).toISOString().slice(0, 10);
  const completed = commutes.filter(commute => session && readTripLoggedDay(session.user.id, commute.id) === today);
  const completedIds = new Set(completed.map(commute => commute.id));
  const remaining = commuteRows(commutes.filter(commute => !completedIds.has(commute.id)), estimates, now, todayOnly,
    id => !!session && !!readTrip(session.user.id, id));
  const completedRows = commuteRows(completed, {}, now, false, () => false);
  const rows = [...remaining, ...completedRows];
  const next = remaining.find(row => row.todayArrival && !row.elapsed && !row.active);

  const confirmDelete = async (id: string) => {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setBusy(true);
    setDeleteError('');
    try {
      await deleteCommute(id);
      setDeletingId(null);
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : 'Could not delete commute.');
    } finally {
      setBusy(false);
      deletingRef.current = false;
    }
  };

  const logOut = async () => {
    setError('');
    try {
      await signOut();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not sign out.');
    }
  };

  if (authLoading) return null;
  if (!session) return <Redirect href="/login" />;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.topbar}>
        <View style={styles.topbarLeft}>
          <Brand />

        </View>
        <Pressable onPress={logOut}>
          <Text style={styles.signOut}>Sign out</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {(error || loadError || feedback) && <View style={{ gap: 10, marginBottom: 20 }}>
        {(error || loadError) && (
          <View>
            <MessageBanner message={error || loadError} />
            {loadError && <Pressable onPress={retry}><Text style={styles.signOut}>Retry</Text></Pressable>}
          </View>
        )}
        <MessageBanner message={feedback?.text} tone={feedback?.tone} onDismiss={() => setFeedback(null)} />
        </View>}
        <Text style={styles.eyebrow}>YOUR ROUTINE</Text>
        {loading && <Text style={styles.empty}>Loading saved commutes...</Text>}
        <View style={styles.introRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{todayOnly ? 'Today' : 'All commutes'}</Text>
            <Text style={styles.description}>Keep the trips you make most often in one place.</Text>
          </View>
          <Pressable accessibilityLabel="Add commute" accessibilityRole="button"
            style={styles.addSquare} onPress={() => router.push('/commutes/add')}>
            <Ionicons name="add" size={22} color={C.greenText} />
          </Pressable>
        </View>

        <View style={[styles.topbarLeft, { marginBottom: 14 }]}>
          {[false, true].map(today => <Pressable key={String(today)} accessibilityRole="button"
            accessibilityState={{ selected: todayOnly === today }} onPress={() => setTodayOnly(today)}>
            <Text style={[styles.signOut, { color: todayOnly === today ? C.green : C.muted }]}>{today ? 'Today' : 'All commutes'}</Text>
          </Pressable>)}
        </View>
        <View style={styles.list}>
          {rows.map(({ commute, departure, estimate, active, elapsed, trip }) => {
            const isCompleted = completedIds.has(commute.id);
            const isNext = next?.commute.id === commute.id;
            const due = isNext && departure !== null && departure <= now;
            const occurrence = `${session.user.id}/${commute.id}/${+trip.arrival}`;
            const showByDefault = isNext && !due;
            const expanded = showByDefault || revealedDeparture === occurrence;
            return (
            <Fragment key={commute.id}>
            {commute.id === completedRows[0]?.commute.id && (
              <Text accessibilityRole="header" style={styles.completedHeading}>Completed</Text>
            )}
            <View style={styles.commuteCard}>
              <View style={styles.cardHeader}>
                <Pressable style={styles.cardHeaderLink} accessibilityRole="button"
                  accessibilityLabel={`Open ${commute.name} route`}
                  onPress={() => router.push({ pathname: '/commutes/[id]', params: { id: commute.id } })}>
                  <View style={styles.iconSquare}>
                    <Ionicons name={modeIcons[commute.travelMode]} size={21} color={C.blueLight} />
                  </View>
                  <View style={{ flex: 1, marginRight: 30 }}>
                    <Text style={styles.commuteName}>{commute.name}</Text>
                    <Text style={styles.destination}>From {commute.origin}</Text>
                    <Text style={styles.destination}>{commute.destination}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={17} color={C.muted} />
                </Pressable>
                <Pressable
                  hitSlop={10}
                  style={styles.manageButton}
                  disabled={busy}
                  onPress={event => {
                    event.stopPropagation();
                    setMenuId(current => current === commute.id ? null : commute.id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Manage ${commute.name}`}
                  accessibilityState={{ expanded: menuId === commute.id }}
                >
                  <Ionicons name="settings-outline" size={20} color={C.muted} />
                </Pressable>
              </View>

              {menuId === commute.id && <View style={styles.actionMenu}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${commute.name}`}
                  style={styles.menuItem} onPress={event => {
                    event.stopPropagation();
                    setMenuId(null);
                    router.push({ pathname: '/commutes/add', params: { id: commute.id } });
                  }}>
                  <Ionicons name="create-outline" size={17} color={C.text} />
                  <Text style={styles.menuText}>Edit</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${commute.name}`}
                  style={styles.menuItem} onPress={event => {
                    event.stopPropagation();
                    setMenuId(null);
                    setDeleteError('');
                    setFeedback(null);
                    setDeletingId(commute.id);
                  }}>
                  <Ionicons name="trash-outline" size={17} color={C.red} />
                  <Text style={[styles.menuText, { color: C.red }]}>Delete</Text>
                </Pressable>
              </View>}

              {!isCompleted && <View style={styles.statusRow}>
                {isNext && <View style={styles.statusPill}>
                  <Text style={styles.statusText}>{due ? 'Leave now' : 'Upcoming'}</Text>
                </View>}
                {(active || elapsed) && <Text style={styles.metaText}>{active ? 'Trip log needs attention' : 'Earlier today'}</Text>}
                {departure && !showByDefault && (
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
                    accessibilityLabel={`${expanded ? 'Hide' : 'Show'} departure for ${commute.name}`}
                    hitSlop={6} onPress={() => setRevealedDeparture(expanded ? null : occurrence)}>
                    <Text style={styles.departureToggle}>{expanded ? 'Hide departure' : 'Show departure'}</Text>
                  </Pressable>
                )}
              </View>}
              {!isCompleted && departure && expanded && (
                <View style={styles.departureBox}>
                  <Text style={styles.leaveLabel}>{estimate ? sourceLabel[estimate.source] : savedEstimateLabel} · Leave at</Text>
                  <Text style={styles.leaveTime}>{stamp(departure)}</Text>
                </View>
              )}

              {!isCompleted && <Pressable accessibilityRole="button"
                accessibilityLabel={`Open ${commute.name} route details`}
                onPress={() => router.push({ pathname: '/commutes/[id]', params: { id: commute.id } })}>
              <View style={styles.metaRow}>
                <View style={styles.meta}>
                  <Ionicons name="calendar-outline" size={14} color={C.muted} />
                  <Text style={styles.metaText}>{formatDays(commute.days)}</Text>
                </View>
                <View style={styles.meta}>
                  <Ionicons name="time-outline" size={14} color={C.muted} />
                  <Text style={styles.metaText}>Arrive {formatTime(toMinutes(commute.arrivalTime))}</Text>
                </View>
                <View style={styles.meta}>
                  <Ionicons name={modeIcons[commute.travelMode]} size={14} color={C.muted} />
                  <Text style={styles.metaText}>
                    {estimate ? estimate.predicted_minutes + ' min' : commute.estimatedDurationSeconds === null ? 'Estimate unavailable'
                      : `${Math.ceil(commute.estimatedDurationSeconds / 60)} min`}
                  </Text>
                </View>
              </View>
              </Pressable>}
            </View>
            </Fragment>
          ); })}
        </View>

        {!loading && !loadError && (commutes.length === 0 ? (
          <Text style={styles.empty}>No commutes saved yet. Add your first regular trip.</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>No commutes scheduled for today.</Text>
        ) : null)}

        
        <Text style={styles.previewNote}>
          Vancouver times. Open a commute to update its recommendation.
        </Text>
      </ScrollView>
      <ConfirmationDialog visible={deletingId !== null} title="Delete commute?"
        description={`Delete “${commutes.find(commute => commute.id === deletingId)?.name ?? 'this commute'}”? This cannot be undone.`}
        error={deleteError} busy={busy}
        onConfirm={() => { if (deletingId) void confirmDelete(deletingId); }}
        onCancel={() => { setDeletingId(null); setDeleteError(''); }} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  topbar: {
    height: 62, paddingHorizontal: 18, borderBottomWidth: 1,
    borderBottomColor: C.line, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between',
  },
  topbarLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  topbarTitle: { fontFamily: F.displayMedium, fontSize: 15, color: C.text },
  signOut: { color: C.green, fontFamily: F.bold, fontSize: 13 },
  content: { paddingHorizontal: 18, paddingTop: 28, paddingBottom: 36 },
  eyebrow: { color: C.green, fontFamily: F.bold, fontSize: 10, letterSpacing: 1 },
  introRow: { flexDirection: 'row', alignItems: 'center', marginTop: 7, marginBottom: 18, gap: 10 },
  title: { fontFamily: F.displayMedium, fontSize: 23, color: C.text, letterSpacing: -0.7 },
  description: { fontFamily: F.regular, fontSize: 12, color: '#95B4DC', marginTop: 4 },
  addSquare: {
    width: 38, height: 38, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.green, borderRadius: 12,
  },
  list: { gap: 13, marginBottom: 16 },
  completedHeading: { color: C.text, fontFamily: F.displayMedium, fontSize: 16, marginTop: 8 },
  commuteCard: {
    borderRadius: 18, padding: 17, borderWidth: 1,
    borderColor: C.line, backgroundColor: C.card,
  },
  cardHeader: { position: 'relative' },
  cardHeaderLink: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  manageButton: { position: 'absolute', right: 28, top: '50%', marginTop: -10 },
  actionMenu: {
    alignSelf: 'flex-end', marginTop: 10, minWidth: 130,
    borderWidth: 1, borderColor: C.line, borderRadius: 10, backgroundColor: C.input,
  },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 },
  menuText: { fontFamily: F.medium, color: C.text, fontSize: 13 },
  iconSquare: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: 'rgba(99,140,255,0.12)',
    alignItems: 'center', justifyContent: 'center',
  },
  commuteName: { fontFamily: F.displayMedium, color: C.text, fontSize: 14 },
  destination: { fontFamily: F.regular, fontSize: 10, color: '#95B4DC', marginTop: 2 },
  departureBox: {
    marginTop: 8, borderRadius: 10, padding: 10,
    borderWidth: 1, borderColor: 'rgba(123,237,141,0.14)',
    backgroundColor: 'rgba(123,237,141,0.05)',
  },
  leaveLabel: { fontFamily: F.bold, color: '#8FADD2', fontSize: 9, letterSpacing: 0.9 },
  leaveTime: { fontFamily: F.display, color: C.green, fontSize: 18, marginTop: 3 },
  statusRow: { marginTop: 10, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  departureToggle: { color: C.blueLight, fontFamily: F.medium, fontSize: 12, paddingVertical: 4 },
  statusPill: {
    paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8,
    backgroundColor: 'rgba(123,237,141,0.12)',
  },
  statusText: { color: C.green, fontFamily: F.bold, fontSize: 9 },
  metaRow: {
    borderTopWidth: 1, borderTopColor: C.line,
    marginTop: 15, paddingTop: 12,
    flexDirection: 'row', flexWrap: 'wrap', gap: 12,
  },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontFamily: F.regular, fontSize: 10, color: '#89A0C2' },
  empty: { fontFamily: F.regular, fontSize: 11, color: C.muted, marginBottom: 15 },
  previewNote: {
    color: C.muted, fontFamily: F.regular, fontSize: 10,
    textAlign: 'center', marginTop: 15,
  },
});
