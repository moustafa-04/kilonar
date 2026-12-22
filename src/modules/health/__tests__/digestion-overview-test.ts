import { addDays } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { loadBathroom, loadDigestion } from '../digestion-overview';
import { loadDigestionReport } from '../digestion-report';
import { healthMetrics } from '../metrics';
import { healthMigrations } from '../migrations';
import { saveWeight, weightBowelState } from '../repo/daily-log-repo';
import { emptyDigestionDay, getDigestionDay, listDigestion, saveDigestionDay } from '../repo/digestion-repo';
import { getMeasurement, listMeasurements, saveMeasurement, setWaistState } from '../repo/measurements-repo';
import { saveUnreliableDay } from '../repo/unreliable-days-repo';
import { healthSettings } from '../settings';

const DATE = '2026-12-09';

describe('the digestion log', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'health', migrations: healthMigrations }]);
  });
  afterEach(() => db.close());

  test('saves a day with its supplements, keeps known tags only, and removes a day emptied again', async () => {
    await saveDigestionDay(db, {
      ...emptyDigestionDay(DATE),
      bloat: 3,
      bowel: true,
      visit: 'beforeWeighing',
      consistency: 'soft',
      complete: false,
      tags: ['other', 'fried', 'legumes'],
      otherText: ' فلافل ',
      supplements: { 'Peppermint oil': 2, Probiotic: 1 },
    });
    expect(await getDigestionDay(db, DATE)).toEqual({
      date: DATE,
      bloat: 3,
      bowel: true,
      visit: 'beforeWeighing',
      consistency: 'soft',
      complete: false,
      tags: ['legumes', 'fried', 'other'],
      otherText: 'فلافل',
      supplements: { 'Peppermint oil': 2, Probiotic: 1 },
    });
    // Only supplements: still a day.
    await saveDigestionDay(db, { ...emptyDigestionDay(DATE), supplements: { 'Peppermint oil': 1 } });
    expect((await listDigestion(db)).map((d) => [d.date, d.bloat, d.supplements])).toEqual([[DATE, null, { 'Peppermint oil': 1 }]]);
    await saveDigestionDay(db, emptyDigestionDay(DATE));
    expect(await db.all('SELECT * FROM digestion_log')).toEqual([]);
    expect(await db.all('SELECT * FROM digestion_supplements')).toEqual([]);
  });

  test('a score outside 0–5 is not stored, zero is; words without "other" are dropped', async () => {
    await saveDigestionDay(db, { ...emptyDigestionDay(DATE), bloat: 7, bowel: true, otherText: 'x' });
    expect(await getDigestionDay(db, DATE)).toMatchObject({ bloat: null, otherText: null });
    await saveDigestionDay(db, { ...emptyDigestionDay(DATE), bloat: 0 });
    expect(await getDigestionDay(db, DATE)).toMatchObject({ bloat: 0, bowel: null });
  });

  test('"no" keeps none of the answers that go with a visit, and is not the same as no answer', async () => {
    await saveDigestionDay(db, { ...emptyDigestionDay(DATE), bowel: false, visit: 'afterWeighing', consistency: 'hard', complete: true });
    expect(await getDigestionDay(db, DATE)).toMatchObject({ bowel: false, visit: null, consistency: null, complete: null });
    expect(await getDigestionDay(db, addDays(DATE, -1))).toMatchObject({ bowel: null });
  });

  test('under 14 days: no analysis; at 14, the ticked kinds of food are ranked', async () => {
    for (let i = 0; i < 13; i++) {
      await saveDigestionDay(db, { ...emptyDigestionDay(addDays(DATE, -i)), bloat: i % 2 === 0 ? 4 : 1, tags: i % 2 === 0 ? ['legumes'] : [] });
    }
    const early = await loadDigestion(db, DATE);
    expect(early.tags).toEqual({ scoredDays: 13, ready: false, effects: [] });

    await saveDigestionDay(db, { ...emptyDigestionDay(addDays(DATE, -13)), bloat: 1 });
    const ready = await loadDigestion(db, DATE);
    expect(ready.tags.ready).toBe(true);
    expect(ready.tags.effects[0]).toMatchObject({ tag: 'legumes', withAvg: 4, withoutAvg: 1, diff: 3 });
  });

  test('the supplements taken show even on a day without any, and an added one joins them', async () => {
    expect((await loadDigestion(db, DATE)).supplements).toEqual([]);
    await healthSettings.save(db, 'digestionSupplements', ['Probiotic', 'Magnesium']);
    expect((await loadDigestion(db, DATE)).supplements).toEqual(['Probiotic', 'Magnesium']);
  });

  test("high bloat: the day's waist measurement can be marked bloated, or the day when there is none", async () => {
    await saveUnreliableDay(db, DATE, ['bloated']);
    expect(await loadBathroom(db, DATE, DATE)).toMatchObject({ unreliable: true, waist: null });

    await saveMeasurement(db, { date: DATE, waistCm: 84, neckCm: null, chestCm: null, armCm: null, thighCm: null, calfCm: null });
    expect((await loadBathroom(db, DATE, DATE)).waist).toEqual({ cm: 84, bloated: false });
    await setWaistState(db, DATE, 'bloated');
    expect((await loadBathroom(db, DATE, DATE)).waist).toEqual({ cm: 84, bloated: true });
  });

  describe('before or after the bathroom, kept with the weight and the waist', () => {
    const tape = { date: DATE, waistCm: 84, neckCm: null, chestCm: null, armCm: null, thighCm: null, calfCm: null };
    const waist = async () => (await getMeasurement(db, DATE))?.bowelState;

    test('a visit before the scale means both were taken after it, whichever is logged first', async () => {
      await saveWeight(db, DATE, 70.4);
      expect(await weightBowelState(db, DATE)).toBeNull();
      await saveDigestionDay(db, { ...emptyDigestionDay(DATE), bowel: true, visit: 'beforeWeighing' });
      expect(await weightBowelState(db, DATE)).toBe('after');
      await saveMeasurement(db, tape);
      expect(await waist()).toBe('after');

      // Changing the answer moves both along, and never the weight.
      await saveDigestionDay(db, { ...emptyDigestionDay(DATE), bowel: false });
      expect(await weightBowelState(db, DATE)).toBe('before');
      expect(await waist()).toBe('before');
      expect(await db.first('SELECT weight_kg FROM daily_log')).toEqual({ weight_kg: 70.4 });

      // Taking the answer back makes them unknown again.
      await saveDigestionDay(db, emptyDigestionDay(DATE));
      expect(await weightBowelState(db, DATE)).toBeNull();
      expect(await waist()).toBeNull();
    });

    test('a waist set by hand to something else stays as set', async () => {
      await saveDigestionDay(db, { ...emptyDigestionDay(DATE), bowel: true, visit: 'afterWeighing' });
      await saveMeasurement(db, { ...tape, bowelState: 'after' });
      await saveDigestionDay(db, { ...emptyDigestionDay(DATE), bowel: false });
      expect(await waist()).toBe('after');
    });

    test('a visit without saying when leaves both unknown', async () => {
      await saveWeight(db, DATE, 70.4);
      await saveDigestionDay(db, { ...emptyDigestionDay(DATE), bowel: true });
      expect(await weightBowelState(db, DATE)).toBeNull();
      await saveMeasurement(db, tape);
      expect((await listMeasurements(db))[0]?.bowelState).toBeNull();
    });
  });

  test('the detector gets bloating and the bathroom, an unanswered day in neither', async () => {
    await saveDigestionDay(db, { ...emptyDigestionDay(DATE), bowel: false, bloat: 0 });
    await saveDigestionDay(db, { ...emptyDigestionDay(addDays(DATE, -1)), bowel: true });
    await saveDigestionDay(db, { ...emptyDigestionDay(addDays(DATE, -2)), tags: ['fried'] });
    const values = await healthMetrics.load(db, addDays(DATE, -30), DATE);
    expect(values.get('digestion.bloat')).toEqual(new Map([[DATE, 0]]));
    expect(values.get('digestion.bowel')).toEqual(new Map([[addDays(DATE, -1), 1], [DATE, 0]]));
  });

  test('the summary for the doctor: counts of what was logged, unknown days said to be unknown', async () => {
    expect(await loadDigestionReport(db, DATE)).toBeNull();
    for (let i = 0; i < 10; i++) {
      await saveDigestionDay(db, {
        ...emptyDigestionDay(addDays(DATE, -i)),
        bowel: i !== 3 && i !== 4,
        visit: 'beforeWeighing',
        consistency: 'normal',
        complete: i > 5,
        bloat: i === 0 ? 5 : 1,
        supplements: i < 3 ? { 'Peppermint oil': 2 } : {},
      });
    }
    const text = await loadDigestionReport(db, DATE);
    expect(text).toContain('أيام فيها إجابة: 10 من 30. الأيام الأخرى غير معروفة.');
    expect(text).toContain('أيام دخول الحمام: 8 أيام، أي نحو 5.6 في الأسبوع');
    expect(text).toContain('أطول فترة متتالية بدون حمام: يومان');
    expect(text).toContain('القوام: قاسي 0، طبيعي 8، طري 0');
    expect(text).toContain('إحساس بإفراغ كامل: 4 من 8');
    expect(text).toContain('المتوسط 1.4 خلال 10 أيام مسجّلة، والأعلى 5');
    expect(text).toContain('Peppermint oil: 3 أيام، المجموع 6 حبات');
    expect(text).toContain('وليست تشخيصاً');
  });
});
