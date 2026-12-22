import { addDays, daysBetween, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';

import { navyBodyFatPct, tapeOf } from './logic/body-fat';
import { type CompositionCheck, compositionCheck } from './logic/composition';
import { listMeasurements } from './repo/measurements-repo';
import { healthSettings, type Sex } from './settings';
import { MEASUREMENTS } from './tables';
import type { Measurement } from './types';
import { loadWeightOverview } from './weight-overview';

export interface MeasurementOverview {
  sex: Sex;
  /** Newest first. */
  measurements: Measurement[];
  latest: Measurement | null;
  /** The measurement before the latest, for showing changes. */
  previous: Measurement | null;
  /** US Navy BF% for every day with the parts it needs, newest first. */
  bodyFat: { date: IsoDate; pct: number }[];
  composition: CompositionCheck | null;
  /** Days until the next measurement is due; ≤ 0 means due now, null means never measured. */
  daysUntilDue: number | null;
  waistMaxCmPerMonth: number;
  isBulk: boolean;
}

/** Days until the next measurement is due (≤ 0: due now); null when never measured. */
export async function loadMeasurementDue(db: Db, date: IsoDate): Promise<number | null> {
  const [latest, settings] = await Promise.all([
    db.first<{ date: string }>(`SELECT date FROM ${MEASUREMENTS} ORDER BY date DESC LIMIT 1`),
    healthSettings.load(db),
  ]);
  return latest ? daysBetween(date, addDays(latest.date, settings.measurementIntervalDays)) : null;
}

export async function loadMeasurementOverview(db: Db, date: IsoDate): Promise<MeasurementOverview> {
  const [all, settings, weight] = await Promise.all([
    listMeasurements(db),
    healthSettings.load(db),
    loadWeightOverview(db, date),
  ]);
  const newestFirst = [...all].reverse();
  const latest = newestFirst[0] ?? null;

  return {
    sex: settings.sex,
    measurements: newestFirst,
    latest,
    previous: newestFirst[1] ?? null,
    bodyFat: newestFirst.flatMap((m) => {
      const pct = navyBodyFatPct({ sex: settings.sex, heightCm: settings.heightCm, ...tapeOf(m) });
      return pct === null ? [] : [{ date: m.date, pct }];
    }),
    composition: compositionCheck(all, weight.trend, weight.program?.type ?? null, settings.waistMaxCmPerMonth),
    daysUntilDue: latest ? daysBetween(date, addDays(latest.date, settings.measurementIntervalDays)) : null,
    waistMaxCmPerMonth: settings.waistMaxCmPerMonth,
    isBulk: weight.program?.type === 'bulk',
  };
}
