import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { APP_NAME } from '@/core/app-info';
import { language, LANGUAGE_NAMES, LANGUAGES, setLanguage } from '@/core/i18n/language';
import { Button } from '@/core/ui/button';
import { AppText } from '@/core/ui/text';
import { Tiles } from '@/core/ui/tiles';
import { spacing } from '@/core/ui/theme';

import { SetupBar, type SetupPlate } from '../setup-bar';
import { setupText } from '../strings';

const t = setupText.welcome;
const LANGUAGE_TILES = LANGUAGES.map((value) => ({ value, label: LANGUAGE_NAMES[value] }));

/** The first page: the language, what the app is for, and the bar waiting for its plates. */
export function WelcomeStep({ plates }: { plates: readonly SetupPlate[] }) {
  return (
    <View style={styles.page}>
      {/* Changing it restarts the screens in it, so it comes before any answer. */}
      <Tiles options={LANGUAGE_TILES} value={language} onChange={(next) => void setLanguage(next)} />
      <View style={styles.middle}>
        <SetupBar plates={plates} size="large" />
        <View>
          <AppText variant="hero">{APP_NAME}</AppText>
          <AppText variant="heading">{t.title}</AppText>
          <AppText color="textMuted">{t.body}</AppText>
        </View>
      </View>
      <AppText variant="caption" color="textMuted">
        {t.questions}
      </AppText>
    </View>
  );
}

/** Its buttons, in reach whatever the size of the screen and the text. */
export function WelcomeActions({ onStart }: { onStart: () => void }) {
  return (
    <View style={styles.actions}>
      <Button label={t.start} onPress={onStart} />
      <Button label={t.restore} icon="backup-restore" variant="secondary" onPage onPress={() => router.push('/backup')} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, gap: spacing.xl },
  middle: { flexGrow: 1, justifyContent: 'center', gap: spacing.xl },
  actions: { flex: 1, gap: spacing.md },
});
