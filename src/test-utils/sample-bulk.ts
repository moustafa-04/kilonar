import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { healthSettings } from '@/modules/health/settings';
import { DAILY_LOG, MEASUREMENTS, PROGRAMS } from '@/modules/health/tables';

/**
 * Three weeks of an invented person's log, for tests: 21 days of weight and
 * calories from a Saturday, two measurement days and a running lean bulk. The
 * last days hold one bump of the scale that comes back, and the last day has
 * no calories yet.
 */
export const SAMPLE = {
  heightCm: 175,
  birthYear: 1996,
  start: '2026-10-03' as IsoDate,
  weights: [
    74.8, 74.5, 75.1, 74.7, 74.6, 75.0, 74.9,
    74.9, 75.2, 74.8, 75.1, 75.0, 74.9, 75.3,
    75.1, 75.4, 75.2, 75.3, 76.3, 76.4, 75.5,
  ],
  kcal: [
    2450, 2100, 2200, 1900, 2050, 2300, 2150,
    2250, 2500, 2150, 2200, 2100, 2350, 2300,
    2250, 2100, 2300, 2350, 2050, 2250, null,
  ],
  waist: { first: 86, second: 87 },
  arm: { first: 35.2, second: 35.8 },
} as const;

export async function loadSample(db: Db): Promise<void> {
  const stamp = '2026-10-24T08:00:00.000Z';
  for (let i = 0; i < SAMPLE.weights.length; i++) {
    const kcal = SAMPLE.kcal[i] ?? null;
    await db.run(`INSERT INTO ${DAILY_LOG} (date, weight_kg, kcal, updated_at) VALUES (?, ?, ?, ?)`, [
      addDays(SAMPLE.start, i),
      SAMPLE.weights[i] ?? null,
      kcal,
      stamp,
    ]);
  }
  for (const [date, waist, arm] of [
    [SAMPLE.start, SAMPLE.waist.first, SAMPLE.arm.first],
    [addDays(SAMPLE.start, 14), SAMPLE.waist.second, SAMPLE.arm.second],
  ] as const) {
    await db.run(`INSERT INTO ${MEASUREMENTS} (date, waist_cm, arm_cm, updated_at) VALUES (?, ?, ?, ?)`, [date, waist, arm, stamp]);
  }
  await db.run(
    `INSERT INTO ${PROGRAMS} (name, type, start_date, start_weight_kg, rate_min_pct, rate_max_pct, planned_weeks)
     VALUES ('Lean bulk', 'bulk', ?, ?, 0.25, 0.5, 16)`,
    [SAMPLE.start, SAMPLE.weights[0]],
  );
  await healthSettings.save(db, 'heightCm', SAMPLE.heightCm);
  await healthSettings.save(db, 'birthYear', SAMPLE.birthYear);
}
