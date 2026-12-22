import { useDb } from '@/core/db/db-provider';
import { coreText } from '@/core/i18n/strings';
import { SwitchRow } from '@/core/ui/switch-row';

import { type Feature, FEATURES, setFeature } from './core-settings';
import { useFeatures } from './core-settings-context';

/** A switch for each optional part of the app; used by the settings and the first-run setup. */
export function FeaturesList({ without = [] }: { without?: readonly Feature[] }) {
  const db = useDb();
  const features = useFeatures();
  return (
    <>
      {FEATURES.filter((f) => !without.includes(f)).map((f) => (
        <SwitchRow
          key={f}
          title={coreText.features.names[f]}
          subtitle={coreText.features.hints[f]}
          value={features.includes(f)}
          onChange={(on) => void setFeature(db, f, on)}
        />
      ))}
    </>
  );
}
