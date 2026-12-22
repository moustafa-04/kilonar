// Weight by weight: the packages' index files would put every weight in the app.
import { Changa_600SemiBold } from '@expo-google-fonts/changa/600SemiBold';
import { Changa_700Bold } from '@expo-google-fonts/changa/700Bold';
import { IBMPlexSansArabic_400Regular } from '@expo-google-fonts/ibm-plex-sans-arabic/400Regular';
import { IBMPlexSansArabic_500Medium } from '@expo-google-fonts/ibm-plex-sans-arabic/500Medium';
import { IBMPlexSansArabic_600SemiBold } from '@expo-google-fonts/ibm-plex-sans-arabic/600SemiBold';
import { IBMPlexSansArabic_700Bold } from '@expo-google-fonts/ibm-plex-sans-arabic/700Bold';
import { useFonts } from 'expo-font';
import { type ErrorBoundaryProps, Stack, ThemeProvider } from 'expo-router';
import { ShareIntentProvider } from 'expo-share-intent';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { DbProvider } from '@/core/db/db-provider';
import { isRtl } from '@/core/i18n/language';
import { coreText } from '@/core/i18n/strings';
import { ForegroundTasks } from '@/core/modules/foreground-tasks';
import { NotificationRouter } from '@/core/notifications/notification-router';
import { configureNotifications } from '@/core/notifications/reminders';
import { CoreSettingsProvider, useCoreSettings } from '@/core/settings/core-settings-context';
import { Button } from '@/core/ui/button';
import { AppText } from '@/core/ui/text';
import { fonts, spacing, useTheme } from '@/core/ui/theme';
import { modules } from '@/modules';

SplashScreen.preventAutoHideAsync();
configureNotifications();

/** The tabs stay underneath whatever opens first, e.g. the logging sheet from a reminder. */
export const unstable_settings = { anchor: '(tabs)' };

const globalComponents = modules.flatMap((m) =>
  (m.globalComponents ?? []).map((Component, i) => ({ key: `${m.id}.${i}`, Component })),
);

export default function RootLayout() {
  const theme = useTheme();
  const [fontsLoaded, fontError] = useFonts({
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
    Changa_600SemiBold,
    Changa_700Bold,
  });
  // The splash screen stays up meanwhile; on a font error we carry on with the system font.
  if (!fontsLoaded && !fontError) return null;

  return (
    // Must wrap everything: files shared to the app (e.g. a Hevy export) arrive through it.
    <ShareIntentProvider>
      <ThemeProvider value={theme.navigation}>
        {/* The language can be another one than the phone's, so its direction is set here for everything inside. */}
        <View style={[styles.root, { direction: isRtl ? 'rtl' : 'ltr', backgroundColor: theme.colors.background }]}>
          <DbProvider modules={modules}>
            <CoreSettingsProvider>
              <Screens />
            </CoreSettingsProvider>
          </DbProvider>
        </View>
        <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      </ThemeProvider>
    </ShareIntentProvider>
  );
}

/** The first-run setup until it's finished, then the app; nothing runs in the background before that. */
function Screens() {
  const { colors } = useTheme();
  const ready = useCoreSettings().setupDoneAt !== null;
  return (
    <>
      <HideSplash />
      {ready ? (
        <>
          <ForegroundTasks modules={modules} />
          <NotificationRouter />
          {globalComponents.map(({ key, Component }) => (
            <Component key={key} />
          ))}
        </>
      ) : null}
      <Stack
        screenOptions={{
          headerTitleAlign: 'center',
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.background },
          headerTitleStyle: { fontFamily: fonts.semibold, fontSize: 17 },
          contentStyle: { backgroundColor: colors.background },
        }}>
        {/* Only sends on to the first page. */}
        <Stack.Screen name="index" options={{ headerShown: false, animation: 'none' }} />
        <Stack.Protected guard={ready} redirectTo="/setup">
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          {/* The logging sheet slides over whatever is open. */}
          <Stack.Screen
            name="log"
            options={{ presentation: 'transparentModal', animation: 'fade', headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}
          />
        </Stack.Protected>
        <Stack.Protected guard={!ready} redirectTo="/today">
          <Stack.Screen name="setup" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

/** Rendered once the database is ready (DbProvider renders nothing before that). */
function HideSplash() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);
  return null;
}

/** Shown instead of the app when startup or a screen throws, e.g. a failed migration. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { colors } = useTheme();

  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return (
    <View style={[styles.error, { backgroundColor: colors.background }]}>
      <AppText variant="title">{coreText.errors.title}</AppText>
      <AppText color="textMuted">{coreText.errors.body}</AppText>
      <ScrollView style={[styles.details, { backgroundColor: colors.surfaceMuted }]}>
        <AppText variant="caption" selectable style={styles.ltr}>
          {error.message}
        </AppText>
      </ScrollView>
      <Button label={coreText.errors.retry} icon="refresh" onPress={() => void retry()} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  error: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.lg },
  details: { maxHeight: 200, borderRadius: 12, padding: spacing.md },
  ltr: { writingDirection: 'ltr', textAlign: 'left' },
});
