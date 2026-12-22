import { router, useRootNavigationState } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useEffect } from 'react';

/** Opens the import screen for a Hevy CSV shared to the app from Android's share menu. Renders nothing. */
export function HevyShareHandler() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const navigationReady = Boolean(useRootNavigationState()?.key);

  useEffect(() => {
    if (!hasShareIntent || !navigationReady) return;
    const file = shareIntent.files?.find((f) => /\.csv$/i.test(f.fileName) || /csv|comma-separated|^text\//i.test(f.mimeType));
    if (file) router.push({ pathname: '/gym-import', params: { uri: file.path, name: file.fileName } });
    resetShareIntent();
  }, [hasShareIntent, navigationReady, shareIntent, resetShareIntent]);

  return null;
}
