import * as Notifications from 'expo-notifications';
import { type Href, router, useRootNavigationState } from 'expo-router';
import { useEffect, useRef } from 'react';

/** Opens the screen a tapped reminder points to (its `data.route`). Renders nothing. */
export function NotificationRouter() {
  const response = Notifications.useLastNotificationResponse();
  const navigationReady = Boolean(useRootNavigationState()?.key);
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!navigationReady || !response) return;
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = `${response.notification.request.identifier}:${response.notification.date}`;
    if (handled.current === id) return;
    handled.current = id;
    const route = response.notification.request.content.data?.route;
    if (typeof route === 'string') router.push(route as Href);
    Notifications.clearLastNotificationResponse();
  }, [navigationReady, response]);

  return null;
}
