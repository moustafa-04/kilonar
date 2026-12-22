import { useEffect, useState } from 'react';

import { AppText } from '@/core/ui/text';

import { gymText } from '../strings';

/** Resting longer than this is no rest between sets. */
const MAX_SECONDS = 15 * 60;

/** Counts up from the last ticked set. */
export function RestClock({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - Date.parse(since)) / 1000));
  if (seconds > MAX_SECONDS) return null;
  return (
    <AppText variant="cardTitle" color="textMuted">
      {gymText.logger.rest(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`)}
    </AppText>
  );
}
