import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { RELEASES_URL, REPO_URL } from '@/core/app-info';
import { today, type Weekday } from '@/core/dates';
import { useDb } from '@/core/db/db-provider';
import { readSchemaVersions } from '@/core/db/migrate';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatShortDate, listText } from '@/core/i18n/format';
import { language, LANGUAGE_NAMES, LANGUAGES, setLanguage } from '@/core/i18n/language';
import { coreText } from '@/core/i18n/strings';
import type { AppModule } from '@/core/modules/types';
import { Card } from '@/core/ui/card';
import { ChipGroup } from '@/core/ui/chip-group';
import { ListRow } from '@/core/ui/list-row';
import { Page } from '@/core/ui/page';
import { AppText } from '@/core/ui/text';
import { spacing } from '@/core/ui/theme';
import { useNewVersion } from '@/core/updates/new-version';

import { coreSettings, isShown } from './core-settings';
import { useCoreSettings } from './core-settings-context';
import { FeaturesList } from './features-list';

const t = coreText.settings;

/**
 * "تحديث 25 تشرين الأول" when running a downloaded update, null for the
 * build's own code. Loaded guarded: a build without expo-updates doesn't
 * have its native module, and a plain import would crash it.
 */
function updateLabel(): string | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Updates = require('expo-updates') as typeof import('expo-updates');
    if (!Updates.isEnabled || Updates.isEmbeddedLaunch || !Updates.createdAt) return null;
    return t.update(formatShortDate(today(Updates.createdAt)));
  } catch {
    return null;
  }
}

const LANGUAGE_OPTIONS = LANGUAGES.map((value) => ({ value, label: LANGUAGE_NAMES[value] }));
// Saturday first, then Sunday and Monday: the three days weeks start on.
const WEEKDAY_OPTIONS = ([6, 0, 1, 2, 3, 4, 5] as const).map((day: Weekday) => ({
  value: day,
  label: coreText.weekdays[day],
}));

export function SettingsScreen({ modules }: { modules: readonly AppModule[] }) {
  const db = useDb();
  const settings = useCoreSettings();
  const versions = useDbQuery(['_module_schema'], readSchemaVersions);
  const newVersion = useNewVersion();
  const links = modules
    .filter((m) => isShown(m, settings.features))
    .flatMap((m) => m.settingsLinks ?? [])
    .filter((l) => isShown(l, settings.features));

  const schemaSummary = versions.data
    ? listText(['core', ...modules.map((m) => m.id)].map((id) => `${id} v${versions.data?.[id] ?? 0}`))
    : '…';

  return (
    <Page>
      {links.length > 0 ? (
        <Card>
          {links.map((link) => (
            <ListRow
              key={link.id}
              icon={link.icon}
              title={link.title}
              subtitle={link.subtitle}
              onPress={() => router.push(link.href)}
            />
          ))}
        </Card>
      ) : null}

      <Card title={coreText.features.title} icon="puzzle-outline" note={coreText.features.hint}>
        <FeaturesList />
      </Card>

      <Card title={t.general} icon="tune-variant">
        <ListRow
          icon="bell-outline"
          title={coreText.reminders.title}
          subtitle={coreText.reminders.subtitle}
          onPress={() => router.push('/reminders')}
        />
        <ListRow
          icon="backup-restore"
          title={coreText.backup.title}
          subtitle={coreText.backup.subtitle}
          onPress={() => router.push('/backup')}
        />
        <Field title={t.language} hint={t.languageHint} />
        <ChipGroup options={LANGUAGE_OPTIONS} value={language} onChange={(next) => void setLanguage(next)} />
        <Field title={t.weekStart} hint={t.weekStartHint} />
        <ChipGroup
          options={WEEKDAY_OPTIONS}
          value={settings.weekStartDay}
          onChange={(day) => void coreSettings.save(db, 'weekStartDay', day)}
        />
      </Card>

      <Card title={t.about} icon="information-outline">
        <ListRow
          title={t.version}
          value={Constants.expoConfig?.version}
          subtitle={newVersion ? coreText.notices.newVersion(newVersion) : (updateLabel() ?? undefined)}
          onPress={newVersion ? () => void Linking.openURL(RELEASES_URL) : undefined}
        />
        <ListRow title={t.source} subtitle={t.sourceHint} onPress={() => void Linking.openURL(REPO_URL)} />
        <ListRow title={t.database} subtitle={schemaSummary} />
      </Card>
    </Page>
  );
}

function Field({ title, hint }: { title: string; hint: string }) {
  return (
    <View style={styles.field}>
      <AppText>{title}</AppText>
      <AppText variant="caption" color="textMuted">
        {hint}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs, paddingTop: spacing.sm },
});
