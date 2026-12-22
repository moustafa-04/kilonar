// The words the walks tap on. WORDS=ar for a phone in Arabic; English otherwise.
const words = {
  en: {
    start: 'Start', restore: 'I have a backup', next: 'Next', open: 'Open the app', hello: 'Good (morning|afternoon|evening)',
    male: 'Male', birthYear: 'Year of birth', height: 'Height \\(cm\\)', weight: 'Weight today \\(kg\\)',
    cut: 'Lose fat', sitting: 'Mostly sitting', remind: 'Remind me',
    fromFile: 'Restore from a file', confirmTitle: 'Restore this backup\\?', confirm: '(?i)restore',
    language: 'العربية', settings: 'Settings', log: 'Log', add: 'Add',
  },
  ar: {
    start: 'ابدأ', restore: 'لديّ نسخة احتياطية', next: 'التالي', open: 'فتح التطبيق', hello: 'صباح الخير|نهارك سعيد|مساء الخير',
    male: 'ذكر', birthYear: 'سنة الميلاد', height: 'الطول \\(سم\\)', weight: 'وزنك اليوم \\(كغ\\)',
    cut: 'خسارة الدهون', sitting: 'جلوس معظم الوقت', remind: 'ذكّرني',
    fromFile: 'استعادة من ملف', confirmTitle: 'استعادة النسخة؟', confirm: 'استعادة',
    language: 'English', settings: 'الإعدادات', log: 'تسجيل', add: 'إضافة',
  },
};
output.t = words[typeof WORDS === 'undefined' ? 'en' : WORDS];
