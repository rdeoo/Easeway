import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import { router, usePathname, useRootNavigationState } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { notificationCommuteId } from '../utils/notification-route';

export function DepartureNotifications() {
  const { session, loading } = useAuth();
  const navigation = useRootNavigationState();
  const path = usePathname();
  const [target, setTarget] = useState<{ id: string; requestId: string } | null>(null);
  const opened = useRef<string | null>(null);
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (Platform.OS === 'web' || isRunningInExpoGo()) return;
    let disposed = false;
    let remove: (() => void) | undefined;
    void import('expo-notifications').then(n => {
      if (disposed) return;
      n.setNotificationHandler({ handleNotification: async () => ({
        shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
      }) });
      const receive = (response: ReturnType<typeof n.getLastNotificationResponse>) => {
        if (!response || response.actionIdentifier !== n.DEFAULT_ACTION_IDENTIFIER) return;
        const request = response.notification.request;
        if (last.current === request.identifier) return;
        last.current = request.identifier;
        const id = notificationCommuteId(request.content.data?.commute_id);
        setTarget(id ? { id, requestId: request.identifier } : null);
        n.clearLastNotificationResponse();
      };
      const listener = n.addNotificationResponseReceivedListener(receive);
      remove = () => { listener.remove(); n.setNotificationHandler(null); };
      receive(n.getLastNotificationResponse());
    }).catch(() => { if (__DEV__) console.warn('Departure notification handling unavailable.'); });
    return () => { disposed = true; remove?.(); };
  }, []);
  useEffect(() => {
    if (!target || loading || !session || !navigation?.key || !path.startsWith('/commutes')) return;
    if (opened.current === target.requestId) return;
    opened.current = target.requestId;
    router.navigate({ pathname: '/commutes/[id]', params: { id: target.id } });
  }, [target, loading, session, navigation?.key, path]);
  return null;
}
