import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import {
  Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
} from '@expo-google-fonts/inter';
import {
  SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import { CommuteProvider } from '../context/CommuteContext';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { registerPushDevice } from '../services/push-registration';
import { DepartureNotifications } from '../components/DepartureNotifications';
import { C } from '../constants/theme';

function PushRegistration() {
  const { session, loading } = useAuth();
  const userId = session?.user.id;
  useEffect(() => {
    if (loading || !userId) return;
    const controller = new AbortController();
    registerPushDevice(userId, controller.signal).catch(() => {
      if (__DEV__ && !controller.signal.aborted) {
        console.warn('Could not register this device for Easeway reminders. Check push setup and API connectivity.');
      }
    });
    return () => controller.abort();
  }, [loading, userId]);
  return null;
}

export default function RootLayout() {
  const [loaded] = useFonts({
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
    SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold,
  });
  if (!loaded) return null;

  return (
    <AuthProvider>
      <PushRegistration />
      <DepartureNotifications />
      <CommuteProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }} />
      </CommuteProvider>
    </AuthProvider>
  );
}
