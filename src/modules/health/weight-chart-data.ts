import { addDays, daysBetween, type IsoDate } from '@/core/dates';

import { targetBand } from './logic/program';
import { projectWeight } from './logic/projection';
import type { ProgramType } from './types';
import type { WeightOverview } from './weight-overview';

export type ChartRange = 'month' | 'quarter' | 'all';

const RANGE_DAYS: Record<Exclude<ChartRange, 'all'>, number> = { month: 30, quarter: 90 };

export interface WeightChartData {
  /** The day at x = 0. */
  rangeStart: IsoDate;
  dots: { x: number; y: number }[];
  trend: { x: number; y: number }[];
  bands: { type: ProgramType; points: { x: number; low: number; high: number }[] }[];
  /** Program phases, drawn as tinted stripes. */
  phases: { type: ProgramType; from: number; to: number }[];
  /** The trend carried 4 weeks ahead at the middle of the current program's band. */
  projection: { x: number; y: number }[];
}

const PROJECTION_DAYS = 28;

const maxDate = (a: IsoDate, b: IsoDate) => (a > b ? a : b);
const minDate = (a: IsoDate, b: IsoDate) => (a < b ? a : b);

/** Chart series for the chosen range, with x = days since `rangeStart`. Null when there's no weight yet. */
export function buildWeightChart(overview: WeightOverview, range: ChartRange): WeightChartData | null {
  const first = overview.trend[0]?.date;
  if (!first) return null;

  const end = overview.date;
  const rangeStart = range === 'all' ? first : maxDate(first, addDays(end, -(RANGE_DAYS[range] - 1)));
  const inRange = (date: IsoDate) => date >= rangeStart && date <= end;
  const x = (date: IsoDate) => daysBetween(rangeStart, date);

  const lastTrend = overview.trend.at(-1);
  const program = overview.program;
  const projection =
    lastTrend && program
      ? [0, 7, 14, 21, PROJECTION_DAYS].map((days) => ({
          x: x(end) + days,
          y: projectWeight(lastTrend.trendKg, (program.rateMinPct + program.rateMaxPct) / 2, days / 7),
        }))
      : [];

  return {
    projection,
    rangeStart,
    dots: overview.weighIns.filter((w) => inRange(w.date)).map((w) => ({ x: x(w.date), y: w.weightKg })),
    trend: overview.trend.filter((p) => inRange(p.date)).map((p) => ({ x: x(p.date), y: p.trendKg })),
    bands: overview.programs
      .map((program) => ({
        type: program.type,
        points: targetBand(program, minDate(program.endDate ?? end, end))
          .filter((b) => inRange(b.date))
          .map((b) => ({ x: x(b.date), low: Math.min(b.minKg, b.maxKg), high: Math.max(b.minKg, b.maxKg) })),
      }))
      .filter((band) => band.points.length > 1),
    phases: overview.programs
      .map((program) => ({
        type: program.type,
        from: x(maxDate(program.startDate, rangeStart)),
        to: x(minDate(program.endDate ?? end, end)),
      }))
      .filter((phase) => phase.to > phase.from),
  };
}
