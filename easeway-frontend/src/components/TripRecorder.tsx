import { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Card, ConfirmationDialog, MessageBanner, PrimaryButton } from './ui';
import { readTrip, readTripEstimates, readTripLoggedDay, writeTrip, writeTripLoggedDay } from '../lib/trip-storage';
import { recordTrip, type Commute } from '../services/commutes';
import { ApiError } from '../services/api';
import { findTripEstimate, tripPayload, tripTimesError, tripWallTimes, type TripDraft } from '../utils/trip-record';
import { C, F } from '../constants/theme';
import { formatTime, nextTrip, stamp, vancouverInstant, vancouverPickerDate } from '../utils/commute-time';

const pending = new Set<string>();
type Selection = 'date' | 'departure' | 'arrival';
const labels: Record<Selection, string> = {
  date: 'Departure date', departure: 'Actual departure', arrival: 'Actual arrival',
};

function minutes(value: Date) {
  return value.getUTCHours() * 60 + value.getUTCMinutes();
}

function todayInVancouver() {
  return vancouverPickerDate(new Date()).toISOString().slice(0, 10);
}

export function TripRecorder({ user, id, commute, canSubmit = true }: {
  user: string; id: string; commute?: Commute; canSubmit?: boolean;
}) {
  const [draft, setDraft] = useState(() => readTrip(user, id));
  const [open, setOpen] = useState(() => !!draft);
  const [date, setDate] = useState(() => vancouverPickerDate(draft ? new Date(draft.departure) : new Date()));
  const [departure, setDeparture] = useState<number | null>(() => draft ? minutes(vancouverPickerDate(new Date(draft.departure))) : null);
  const [arrival, setArrival] = useState<number | null>(() => draft?.arrival ? minutes(vancouverPickerDate(new Date(draft.arrival))) : null);
  const [picker, setPicker] = useState<Selection | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loggedDay, setLoggedDay] = useState(() => readTripLoggedDay(user, id));
  const loggedToday = loggedDay === todayInVancouver();

  const wall = departure !== null && arrival !== null ? tripWallTimes(date, departure, arrival) : null;
  const selectedStart = wall && vancouverInstant(wall.start);
  const selectedEnd = wall && vancouverInstant(wall.end);
  const originalStart = draft && new Date(draft.departure);
  const originalEnd = draft?.arrival ? new Date(draft.arrival) : null;
  const sameStart = originalStart && selectedStart && Math.floor(+originalStart / 60000) === Math.floor(+selectedStart / 60000);
  const sameEnd = originalEnd && selectedEnd && Math.floor(+originalEnd / 60000) === Math.floor(+selectedEnd / 60000);
  const start = sameStart ? originalStart : selectedStart;
  const end = sameEnd ? originalEnd : selectedEnd;
  const invalid = start && end ? tripTimesError(start.toISOString(), end.toISOString()) : null;
  const actualMinutes = start && end ? Math.round((+end - +start) / 60000) : null;

  function save(value: TripDraft | null) {
    writeTrip(user, id, value);
    setDraft(value);
  }

  async function submit() {
    const key = user + ':' + id;
    if (!canSubmit || pending.has(key) || readTripLoggedDay(user, id) === todayInVancouver()
      || readTrip(user, id)?.uncertain || !start || !end) return;
    const invalid = tripTimesError(start.toISOString(), end.toISOString());
    if (invalid) { setError(invalid); return; }
    const occurrence = commute && nextTrip(commute, start)?.arrival;
    const estimate = occurrence && findTripEstimate(readTripEstimates(user, id), +occurrence, +start);
    const predicted = estimate?.predicted_minutes;
    const completed: TripDraft = {
      departure: start.toISOString(),
      arrival: end.toISOString(),
      occurrence: estimate?.arrival_at ?? (sameStart ? draft?.occurrence ?? null : null),
      google: estimate?.google_eta_minutes ?? (sameStart ? draft?.google ?? null : null),
      predicted: predicted !== undefined
        ? predicted <= 1440 ? predicted : null
        : sameStart ? draft?.predicted ?? null : null,
    };
    pending.add(key);
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      // Persist before sending so a lost response cannot trigger an automatic duplicate.
      save({ ...completed, uncertain: true });
      const result = await recordTrip(user, tripPayload(id, completed));
      const day = todayInVancouver();
      setLoggedDay(day);
      setSuccess(`Trip #${result.id} saved · ${result.actual_minutes} min travelled.`);
      save(null);
      setOpen(false);
      setDeparture(null);
      setArrival(null);
      writeTripLoggedDay(user, id, day);
    } catch (cause) {
      if (cause instanceof ApiError && [401, 403, 404, 422].includes(cause.status)) save(completed);
      setError(cause instanceof Error ? cause.message : 'Unable to confirm trip.');
    } finally {
      pending.delete(key);
      setBusy(false);
    }
  }

  function pick(field: Selection, value: Date) {
    setError('');
    if (field === 'date') setDate(value);
    else if (field === 'departure') setDeparture(minutes(value));
    else setArrival(minutes(value));
  }

  const pickerValue = new Date(date);
  if (picker && picker !== 'date') {
    pickerValue.setUTCHours(0, (picker === 'departure' ? departure : arrival) ?? minutes(vancouverPickerDate(new Date())), 0, 0);
  }

  return <View style={{ gap: 10, marginVertical: 12 }}>
    <MessageBanner message={loggedToday ? success : ''} tone="success" />
    <MessageBanner message={error} />
    {open ? <Card>
      <View style={{ gap: 12 }}>
        <Text style={{ color: C.text, fontFamily: F.semibold }}>Log a completed commute</Text>
        <Text style={{ color: C.muted }}>Vancouver time. An arrival earlier than departure is counted on the next day.</Text>
        {draft?.uncertain && !busy && <Text style={{ color: C.text }}>
          Submission unconfirmed. Check whether the trip was saved before clearing this draft and trying again.
        </Text>}
        {!canSubmit && <Text style={{ color: C.text }}>Reload the commute before submitting this draft.</Text>}
        {(['date', 'departure', 'arrival'] as const).map(field => {
          const time = field === 'departure' ? departure : arrival;
          const label = labels[field];
          const dateValue = date.toISOString().slice(0, 10);
          const timeValue = time === null ? '' : `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(time % 60).padStart(2, '0')}`;
          return <View key={field} style={{ gap: 5 }}>
            <Text style={{ color: C.muted }}>{label}</Text>
            {Platform.OS === 'web' ? <input
              aria-label={label} type={field === 'date' ? 'date' : 'time'}
              disabled={busy || draft?.uncertain} value={field === 'date' ? dateValue : timeValue}
              onChange={event => {
                if (!event.target.value) return;
                pick(field, new Date(field === 'date' ? event.target.value + 'T00:00:00Z'
                  : '2000-01-01T' + event.target.value + ':00Z'));
              }}
            /> : <Pressable accessibilityRole="button" accessibilityLabel={label}
              disabled={busy || draft?.uncertain} onPress={() => setPicker(picker === field ? null : field)}
              style={{ padding: 12, borderRadius: 10, backgroundColor: C.input, borderColor: C.inputLine, borderWidth: 1 }}>
              <Text style={{ color: C.text }}>{field === 'date'
                ? date.toLocaleDateString('en-CA', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
                : time === null ? 'Select time' : formatTime(time)}</Text>
            </Pressable>}
          </View>;
        })}
        {picker && Platform.OS !== 'web' && <DateTimePicker value={pickerValue}
          mode={picker === 'date' ? 'date' : 'time'} timeZoneName="UTC"
          maximumDate={picker === 'date' ? vancouverPickerDate(new Date()) : undefined}
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={(event, value) => {
            if (Platform.OS === 'android') setPicker(null);
            if (event.type === 'set' && value) pick(picker, value);
          }} />}
        {invalid ? <Text style={{ color: C.red }}>{invalid}</Text>
          : actualMinutes !== null && <Text style={{ color: C.text }}>Actual duration: {actualMinutes} min{departure !== null && arrival !== null && arrival < departure ? ' · arrives next day' : ''}</Text>}
        {draft?.uncertain && draft.arrival && <Text style={{ color: C.muted }}>Submitted arrival: {stamp(new Date(draft.arrival))}</Text>}
        <PrimaryButton label="Log commute" disabled={!canSubmit || !start || !end || !!invalid || busy || !!draft?.uncertain} onPress={submit} />
        {draft && <PrimaryButton label="Clear saved draft" disabled={busy} onPress={() => setCancel(true)} />}
        {!draft && <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setOpen(false); setPicker(null); }}>
          <Text style={{ color: C.blueLight, paddingVertical: 6 }}>Close</Text>
        </Pressable>}
      </View>
    </Card> : loggedToday ? !success && <Text style={{ color: C.muted }}>Trip logged today</Text> : <PrimaryButton label="Log commute" onPress={() => {
      if (departure === null && arrival === null) setDate(vancouverPickerDate(new Date()));
      setOpen(true); setSuccess(''); setError('');
    }} />}
    <ConfirmationDialog visible={cancel} title="Clear saved trip draft?"
      description="This removes the saved timestamps from this device." confirmLabel="Clear draft" destructive busy={busy}
      onCancel={() => setCancel(false)} onConfirm={() => {
        try {
          save(null);
          setCancel(false);
          setOpen(false);
          setPicker(null);
          setDeparture(null);
          setArrival(null);
          setError('');
        } catch { setError('Could not clear the saved draft.'); }
      }} />
  </View>;
}
