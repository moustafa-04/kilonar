import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { parseCsv } from '../hevy/csv';
import { importedThrough, importHevy } from '../hevy/import';
import { HevyFormatError, parseHevyCsv, parseHevyDateTime } from '../hevy/parse-hevy';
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

  test('anything else is rejected', () => {
    expect(parseHevyDateTime('Oct 23, 2026')).toBeNull();
    expect(parseHevyDateTime('23 Foo 2026, 18:48')).toBeNull();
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

  test('a file that is not a Hevy export says what is missing', () => {
    expect(() => parseHevyCsv('date,weight\n2026-10-01,75')).toThrow(HevyFormatError);
    expect(() => parseHevyCsv('date,weight\n2026-10-01,75')).toThrow('missing title, start_time');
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
