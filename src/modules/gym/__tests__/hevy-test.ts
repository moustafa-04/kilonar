import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { parseCsv } from '../hevy/csv';
import { parseHevyDateTime } from '../hevy/dates';
import { importedThrough, importHevy } from '../hevy/import';
import { HevyFormatError, parseHevyCsv } from '../hevy/parse-hevy';
import { gymMigrations } from '../migrations';
import { listSetRows, loadKnownThrough } from '../repo/gym-repo';
import { listWorkouts, loadWorkout } from '../repo/workouts-repo';
import { gymSettings } from '../settings';

import { CSV, HEADER, logWorkout, ROWS } from './fixture';

describe('parseCsv', () => {
  test('quotes, escaped quotes, commas and line breaks inside quotes', () => {
    expect(parseCsv('a,"b ""x"", y",c\n"multi\nline",,\n')).toEqual([
      ['a', 'b "x", y', 'c'],
      ['multi\nline', '', ''],
    ]);
  });

  test('CRLF, a UTF-8 BOM and blank lines', () => {
    expect(parseCsv('﻿a,b\r\n\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('parseHevyDateTime', () => {
  test('Hevy format and ISO', () => {
    expect(parseHevyDateTime('23 Oct 2026, 18:40')).toBe('2026-10-23T18:40');
    expect(parseHevyDateTime('8 Sep 2025, 9:05')).toBe('2025-09-08T09:05');
    expect(parseHevyDateTime('2026-10-23 18:40:12')).toBe('2026-10-23T18:40');
  });

  test('the app in other languages', () => {
    const written = [
      '3 أكتوبر 2026, 18:40',
      '3 oct. 2026, 18:40',
      '3 Okt. 2026, 18:40',
      '3 ott 2026, 18:40',
      '3 out. 2026, 18:40',
      '3 Eki 2026, 18:40',
      '3 paź 2026, 18:40',
      '3 окт. 2026, 18:40',
      '3 अक्टू॰ 2026, 18:40',
      '3 10月 2026, 18:40',
      '3 10월 2026, 18:40',
    ];
    for (const date of written) expect([date, parseHevyDateTime(date)]).toEqual([date, '2026-10-03T18:40']);
  });

  test('hevy.com writes the date as each language does', () => {
    const written = [
      'Oct 3, 2026, 6:40\u202fPM',
      '3 de out. de 2026, 18:40',
      '3 окт. 2026 г., 18:40',
      '3 Eki 2026 18:40',
      '03.10.2026, 18:40',
      '2026/10/03 18:40',
      '2026. 10. 3. 오후 6:40',
      '2026年10月3日 18:40',
      '2026年10月3日 下午6:40',
    ];
    for (const date of written) expect([date, parseHevyDateTime(date)]).toEqual([date, '2026-10-03T18:40']);
  });

  test('noon and midnight on a 12-hour clock', () => {
    expect(parseHevyDateTime('Oct 3, 2026, 12:05 AM')).toBe('2026-10-03T00:05');
    expect(parseHevyDateTime('Oct 3, 2026, 12:05 PM')).toBe('2026-10-03T12:05');
    expect(parseHevyDateTime('2026年10月3日 中午12:05')).toBe('2026-10-03T12:05');
  });

  test('every month, however long the word', () => {
    const months = (words: string) => words.split(' ').map((word) => Number(parseHevyDateTime(`3 ${word} 2026, 18:40`)?.slice(5, 7)));
    const year = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    expect(months('يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر')).toEqual(year);
    expect(months('janv. févr. mars avr. mai juin juil. août sept. oct. nov. déc.')).toEqual(year);
    expect(months('janvier février mars avril mai juin juillet août septembre octobre novembre décembre')).toEqual(year);
    expect(months('Jan. Feb. März Apr. Mai Juni Juli Aug. Sept. Okt. Nov. Dez.')).toEqual(year);
    expect(months('января февраля марта апреля мая июня июля августа сентября октября ноября декабря')).toEqual(year);
  });

  test('anything else is rejected', () => {
    expect(parseHevyDateTime('Oct 23, 2026')).toBeNull();
    expect(parseHevyDateTime('23 Foo 2026, 18:48')).toBeNull();
    expect(parseHevyDateTime('2026-13-01 18:48')).toBeNull();
    expect(parseHevyDateTime('23 Oct 2026, 25:10')).toBeNull();
  });
});

describe('parseHevyCsv', () => {
  test('reads workouts and sets in the real export format', () => {
    const data = parseHevyCsv(CSV);

    expect(data.workouts.map((w) => [w.startTime, w.date, w.title])).toEqual([
      ['2026-10-20T18:30', '2026-10-20', 'ثلاثاء'],
      ['2026-10-23T18:40', '2026-10-23', 'جمعة'],
      ['2025-09-08T19:05', '2025-09-08', 'Evening workout 🏋️'],
    ]);
    expect(data.workouts[1]?.description).toBe('Felt "strong"');
    expect(data.sets).toHaveLength(7);
    expect(data.sets[3]).toMatchObject({ exercise: 'Bicep Curl (Cable)', weightKg: 84, reps: 10, notes: 'note, with comma' });
    expect(data.sets[4]).toMatchObject({ exercise: 'Face Pull', weightKg: null, reps: 18, rpe: null });
    expect(data.sets[5]?.setType).toBe('warmup');
    // Exercises keep the order they were done in.
    expect(data.sets.slice(0, 5).map((s) => [s.exerciseOrder, s.setIndex])).toEqual([[0, 0], [0, 1], [1, 0], [0, 0], [1, 0]]);
  });

  test('an exercise done twice in a workout is one run of sets', () => {
    const again = '"ثلاثاء","20 Oct 2026, 18:30","20 Oct 2026, 19:45","","Lat Pulldown (Cable)",,"",0,"normal",65,12,,,';
    const pulldown = parseHevyCsv([HEADER, ...ROWS.slice(0, 3), again].join('\n')).sets.filter((s) => s.exercise === 'Lat Pulldown (Cable)');
    expect(pulldown.map((s) => [s.setIndex, s.weightKg])).toEqual([[0, 79], [1, 79], [2, 65]]);
  });

  test('pounds and miles become kilograms and kilometres', () => {
    const header = HEADER.replace('weight_kg', 'weight_lbs').replace('distance_km', 'distance_miles');
    const row = (exercise: string, rest: string) => `"Push","3 Oct 2026, 18:40","3 Oct 2026, 19:40","","${exercise}",,"",0,"normal",${rest}`;
    const { sets } = parseHevyCsv([header, row('Bench Press (Barbell)', '132.28,5,,,'), row('Squat (Barbell)', '225,5,,,'), row('Running', ',,3.11,1500,')].join('\n'));
    expect(sets.map((s) => [s.weightKg, s.distanceKm])).toEqual([[60, null], [102.06, null], [null, 5.01]]);
  });

  test('a line break in a note', () => {
    const { workouts } = parseHevyCsv([HEADER, ROWS[0]?.replace('"",', '"Slept badly\\nstill strong",')].join('\n'));
    expect(workouts[0]?.description).toBe('Slept badly\nstill strong');
  });

  test('a file that is not a Hevy export says what is missing', () => {
    expect(() => parseHevyCsv('date,weight\n2026-10-01,75')).toThrow(HevyFormatError);
    expect(() => parseHevyCsv('date,weight\n2026-10-01,75')).toThrow('missing title, start_time');
    expect(() => parseHevyCsv(CSV.replace('weight_kg', 'weight'))).toThrow('missing weight_kg');
  });

  test('each problem has a code for the message on screen', () => {
    const codeOf = (text: string) => {
      try {
        parseHevyCsv(text);
        return null;
      } catch (error) {
        return error instanceof HevyFormatError ? error.code : 'other';
      }
    };
    expect(codeOf('date,weight\n2026-10-01,75')).toBe('notHevy');
    expect(codeOf(HEADER)).toBe('empty');
    expect(codeOf([HEADER, ROWS[0]?.replace('20 Oct 2026, 18:30', 'yesterday')].join('\n'))).toBe('badRow');
  });

  test('a bad date names the row', () => {
    const bad = [HEADER, ROWS[0]?.replace('20 Oct 2026, 18:30', 'yesterday')].join('\n');
    expect(() => parseHevyCsv(bad)).toThrow('row 2: unknown date "yesterday"');
  });
});

describe('GBK-garbled Arabic', () => {
  test('a garbled export imports with the right workout names', () => {
    const garbled = CSV.replace(/ثلاثاء/g, '孬賱丕孬丕亍');
    expect(parseHevyCsv(garbled).workouts[0]?.title).toBe('ثلاثاء');
  });
});

describe('importHevy', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'gym', migrations: gymMigrations }]);
  });
  afterEach(() => db.close());

  const now = new Date('2026-10-24T09:00:00Z');

  test('first import adds everything and records the summary', async () => {
    const summary = await importHevy(db, parseHevyCsv(CSV), now);

    expect(summary).toEqual({
      workouts: 3,
      newWorkouts: 3,
      sets: 7,
      newSets: 7,
      updatedSets: 0,
      removedSets: 0,
      firstDate: '2025-09-08',
      lastDate: '2026-10-23',
      importedAt: now.toISOString(),
    });
    expect((await gymSettings.load(db)).lastImport).toEqual(summary);
    expect(await listSetRows(db)).toHaveLength(7);
  });

  test('re-importing the same full history changes nothing', async () => {
    await importHevy(db, parseHevyCsv(CSV), now);
    const again = await importHevy(db, parseHevyCsv(CSV), now);
    expect(again).toMatchObject({ newWorkouts: 0, newSets: 0, updatedSets: 0, removedSets: 0 });
    expect(await listSetRows(db)).toHaveLength(7);
  });

  test('a set edited or deleted in Hevy is updated or removed; workouts missing from the file stay', async () => {
    await importHevy(db, parseHevyCsv(CSV), now);
    const edited = [
      HEADER,
      ROWS[0]?.replace(',79,10,', ',81,10,'), // weight changed
      // ROWS[1] deleted in Hevy
      ROWS[2],
      ROWS[3],
      ROWS[4],
      // the 2025 workout is not in this export at all
    ].join('\n');

    const summary = await importHevy(db, parseHevyCsv(edited), now);
    expect(summary).toMatchObject({ newSets: 0, updatedSets: 1, removedSets: 1 });

    const rows = await listSetRows(db);
    expect(rows.find((r) => r.exercise === 'Lat Pulldown (Cable)' && r.setIndex === 0)?.weightKg).toBe(81);
    expect(rows.some((r) => r.exercise === 'Lat Pulldown (Cable)' && r.setIndex === 1)).toBe(false);
    expect(rows.filter((r) => r.exercise === 'Bench Press (Barbell)')).toHaveLength(2);
  });
});

describe('which days have their training in full', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, [{ id: 'gym', migrations: gymMigrations }]);
  });
  afterEach(() => db.close());

  test('from Hevy: the days before the import, and the import day itself once it has a workout', async () => {
    expect(await loadKnownThrough(db, '2026-10-26')).toBeNull();
    // The file's last workout is Friday 23 Oct.
    expect(importedThrough(await importHevy(db, parseHevyCsv(CSV), new Date(2026, 9, 23, 21, 0)))).toBe('2026-10-23');
    expect(await loadKnownThrough(db, '2026-10-26')).toBe('2026-10-23');
    await importHevy(db, parseHevyCsv(CSV), new Date(2026, 9, 26, 9, 0));
    expect(await loadKnownThrough(db, '2026-10-26')).toBe('2026-10-25');
  });

  test('logging in the app: up to yesterday, and today once its workout is in', async () => {
    await logWorkout(db, '2026-12-14T18:00', 'علوي', { 'Bench Press (Barbell)': [[80, 8]] });
    expect(await loadKnownThrough(db, '2026-12-14')).toBe('2026-12-14');
    expect(await loadKnownThrough(db, '2026-12-17')).toBe('2026-12-16');
    // Two weeks without one: no longer sure anything is logged here.
    expect(await loadKnownThrough(db, '2026-12-28')).toBeNull();
  });
});

describe('Hevy next to workouts logged in the app', () => {
  test('one logged here at the same minute stays as it is', async () => {
    const db = createTestDb();
    await runMigrations(db, [{ id: 'gym', migrations: gymMigrations }]);
    await logWorkout(db, '2026-10-23T18:40', 'جمعة', { 'Bicep Curl (Cable)': [[90, 9]] });
    expect(await importHevy(db, parseHevyCsv(CSV))).toMatchObject({ newWorkouts: 2, removedSets: 0 });
    expect((await loadWorkout(db, '2026-10-23T18:40'))?.exercises).toMatchObject([{ name: 'Bicep Curl (Cable)', sets: [{ weightKg: 90, reps: 9 }] }]);
    expect((await listWorkouts(db)).map((w) => [w.date, w.source, w.sets])).toEqual([
      ['2026-10-23', 'app', 1],
      ['2026-10-20', 'hevy', 3],
      ['2025-09-08', 'hevy', 2],
    ]);
    db.close();
  });
});
