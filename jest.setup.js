// Google Sign-In's own mock: the Drive code imports it, tests never call Google.
require('./node_modules/@react-native-google-signin/google-signin/jest/build/jest/setup.js');

// Reanimated needs its native worklets runtime, which Jest lacks. Tests never
// render animations, so a tiny stub of the parts the app uses is enough.
jest.mock('react-native-reanimated', () => {
  const identity = (x) => x;
  return {
    __esModule: true,
    default: { createAnimatedComponent: identity },
    Easing: { out: identity, cubic: identity },
    useSharedValue: (value) => ({ value }),
    useAnimatedProps: (fn) => fn(),
    withTiming: identity,
  };
});

// The app's language comes from the phone; tests read the Arabic texts.
jest.mock('@/core/i18n/language', () => {
  const language = global.TEST_LANGUAGE ?? process.env.TEST_LANGUAGE ?? 'ar';
  return {
    __esModule: true,
    LANGUAGES: ['ar', 'en'],
    LANGUAGE_NAMES: { ar: 'العربية', en: 'English' },
    language,
    isRtl: language === 'ar',
    region: 'LB',
    timeZone: 'Asia/Beirut',
    phoneWeekStart: 1,
    pick: (texts) => texts[language],
    setLanguage: async () => {},
  };
});
