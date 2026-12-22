import { repairGbkArabic } from '../mojibake';

describe('repairGbkArabic', () => {
  test('restores the routine names seen on a phone', () => {
    expect(repairGbkArabic('丕賱丕孬賳賷賳')).toBe('الاثنين');
    expect(repairGbkArabic('孬賱丕孬丕亍')).toBe('ثلاثاء');
    expect(repairGbkArabic('噩賲毓丞')).toBe('جمعة');
    expect(repairGbkArabic('丕賱禺賲賷爻')).toBe('الخميس');
  });

  test('inside a CSV line, only the garbled part changes', () => {
    expect(repairGbkArabic('"孬賱丕孬丕亍","20 Oct 2026, 18:30","Lat Pulldown (Cable)",79')).toBe(
      '"ثلاثاء","20 Oct 2026, 18:30","Lat Pulldown (Cable)",79',
    );
  });

  test('correct Arabic, English and emoji are left alone', () => {
    for (const text of ['الاثنين', 'Evening workout 🏋️', '79×10', '']) expect(repairGbkArabic(text)).toBe(text);
  });
});
