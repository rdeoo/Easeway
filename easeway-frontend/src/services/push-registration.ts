import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { isDevice } from 'expo-device';
import { Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import { apiRequest } from './api';

export async function registerPushDevice(userId: string, signal: AbortSignal) {
  if (signal.aborted || isRunningInExpoGo()) return;
  if (Platform.OS !== 'android' && !(Platform.OS === 'ios' && isDevice)) return;

  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) throw new Error('An EAS project ID is required for push registration.');

  const notifications = await import('expo-notifications');
  if (signal.aborted) return;
  if (Platform.OS === 'android') {
    await notifications.setNotificationChannelAsync('default', {
      name: 'Commute reminders', importance: notifications.AndroidImportance.HIGH,
    });
  }
  let permission = await notifications.getPermissionsAsync();
  if (!signal.aborted && !permission.granted && permission.canAskAgain) {
    permission = await notifications.requestPermissionsAsync();
  }
  if (signal.aborted || !permission.granted) return;

  const token = await notifications.getExpoPushTokenAsync({ projectId });
  // Permission and token acquisition may outlast the session that started them.
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (signal.aborted || session?.user.id !== userId) return;
  await apiRequest('/devices/push-token', {
    method: 'POST', accessToken: session.access_token, body: { token: token.data }, signal,
  });
}
