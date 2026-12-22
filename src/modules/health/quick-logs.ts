import { addDays, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { formatDays, formatDecimal, formatDuration, formatInteger, listText } from '@/core/i18n/format';
import type { QuickLog } from '@/core/modules/types';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { sectionHref } from '@/core/today/sections';

import { BathroomLog } from './components/bathroom-log';
import { NutritionLog } from './components/nutrition-log';
import { SuspectsLog } from './components/suspects-entry';
import { UnreliableLog } from './components/unreliable-log';
import { WeightLog } from './components/weight-log';
import { formatKg } from './format';
import { loadMeasurementDue } from './measurement-overview';
import { loadPreGym } from './pre-gym-overview';
import { getActivityDay } from './repo/activity-repo';
import { listCreatineDoses, listCreatineTrials, setCreatineDose } from './repo/creatine-repo';
import { getDigestionDay } from './repo/digestion-repo';
import { getMeasurement } from './repo/measurements-repo';
import { getDayNutrition } from './repo/nutrition-repo';
import { getUnreliableDay } from './repo/unreliable-days-repo';
import { healthText } from './strings';
import {
  ACTIVITY_DAY,
  CREATINE_DOSES,
  CREATINE_TRIALS,
  DAILY_LOG,
  DIGESTION_LOG,
  DIGESTION_SUPPLEMENTS,
  MEASUREMENTS,
  UNRELIABLE_DAYS,
} from './tables';

const t = healthText.quick;

/** "7:20" for a plate: hours and minutes of sleep. */
const hoursMinutes = (min: number) => {
  const whole = Math.round(min);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

/** Whether something still comes in by itself: any of it in the last two weeks. */
async function arrives(db: Db, date: IsoDate, table: string, condition: string): Promise<boolean> {
  return (await db.first(`SELECT 1 FROM ${table} WHERE date >= ? AND date < ? AND ${condition} LIMIT 1`, [addDays(date, -14), date])) !== null;
}

/** Today's creatine: taken or not; null when no trial is running. */
async function creatineToday(db: Db, date: IsoDate): Promise<boolean | null> {
  const trials = await listCreatineTrials(db);
  if (!trials.some((c) => c.endDate === null && c.startDate <= date)) return null;
  return (await listCreatineDoses(db)).has(date);
}

/** Everything about the body worth writing down in a day, in the order it slides onto the day's bar. */
export const healthQuickLogs: readonly QuickLog[] = [
  {
    id: 'health.sleep',
    order: 10,
    plate: true,
    auto: true,
    label: t.sleep,
    icon: 'sleep',
    color: 'sleep',
    tables: [ACTIVITY_DAY],
    href: sectionHref('body.recovery'),
    load: async (db, date) => {
      const min = (await getActivityDay(db, date))?.sleepMin ?? null;
      // Without a watch it would wait forever: no plate then.
      if (min === null) return (await arrives(db, date, ACTIVITY_DAY, 'sleep_min IS NOT NULL')) ? { status: 'waiting' } : null;
      return { status: 'logged', value: hoursMinutes(min), detail: formatDuration(min) };
    },
  },
  {
    id: 'health.weight',
    order: 20,
    plate: true,
    label: healthText.weight.title,
    icon: 'scale-bathroom',
    color: 'weight',
    tables: [DAILY_LOG],
    Form: WeightLog,
    load: async (db, date) => {
      const row = await db.first<{ weight_kg: number | null }>(`SELECT weight_kg FROM ${DAILY_LOG} WHERE date = ?`, [date]);
      const kg = row?.weight_kg ?? null;
      return kg === null ? { status: 'open' } : { status: 'logged', value: formatKg(kg), detail: `${formatKg(kg)} ${healthText.kg}` };
    },
  },
  {
    id: 'health.digestion',
    order: 30,
    feature: 'digestion',
    plate: true,
    label: healthText.bathroom.short,
    icon: 'stomach',
    color: 'digestion',
    tables: [DIGESTION_LOG, DIGESTION_SUPPLEMENTS],
    Form: BathroomLog,
    load: async (db, date) => {
      const day = await getDigestionDay(db, date);
      if (day.bowel === null && day.bloat === null) return { status: 'open' };
      const parts = [day.bowel === null ? null : day.bowel ? t.went : t.didNotGo, day.bloat === null ? null : t.bloat(day.bloat)];
      return {
        status: 'logged',
        value: day.bloat === null ? undefined : `${day.bloat}/5`,
        detail: listText(parts),
      };
    },
  },
  {
    id: 'health.food',
    order: 40,
    plate: true,
    auto: true,
    label: t.food,
    icon: 'food-apple',
    color: 'energy',
    tables: [DAILY_LOG],
    href: sectionHref('food.day'),
    Form: NutritionLog,
    load: async (db, date) => {
      const kcal = (await getDayNutrition(db, date))?.kcal ?? null;
      if (kcal !== null) return { status: 'logged', value: formatInteger(kcal), detail: `${formatInteger(kcal)} ${healthText.nutrition.kcal}` };
      return { status: (await arrives(db, date, DAILY_LOG, "nutrition_source = 'health_connect'")) ? 'waiting' : 'open' };
    },
  },
  {
    id: 'health.workout',
    order: 50,
    feature: 'gym',
    plate: true,
    label: t.workout,
    icon: 'dumbbell',
    color: 'training',
    // Settings change with every workout logged or imported, and when today's is picked by hand.
    tables: [SETTINGS_TABLE],
    href: '/workout',
    load: async (db, date) => {
      const gym = await loadPreGym(db, date);
      if (!gym.trainingDay && !gym.done) return { status: 'resting', value: gym.scheduleKnown ? healthText.preGym.focus.rest : undefined };
      return { status: gym.done ? 'logged' : 'open', value: gym.focus ? healthText.preGym.focus[gym.focus] : undefined };
    },
  },
  {
    id: 'health.tape',
    order: 60,
    plate: true,
    label: t.tape,
    icon: 'tape-measure',
    color: 'tape',
    tables: [MEASUREMENTS, SETTINGS_TABLE],
    href: '/measurement',
    load: async (db, date) => {
      const m = healthText.measurements;
      const [measured, daysLeft] = await Promise.all([getMeasurement(db, date), loadMeasurementDue(db, date)]);
      if (measured) {
        const waist = measured.waistCm === null ? undefined : formatDecimal(measured.waistCm, 0, 1);
        return { status: 'logged', value: waist, detail: waist ? `${m.fields.waistCm} ${waist} ${m.cm}` : undefined };
      }
      // Never measured: there for whoever wants it, without asking every day.
      if (daysLeft === null) return { status: 'resting' };
      if (daysLeft <= 0) return { status: 'open', detail: m.due };
      return { status: 'resting', value: formatDays(daysLeft), detail: t.tapeIn(formatDays(daysLeft)) };
    },
  },
  {
    id: 'health.suspects',
    order: 70,
    feature: 'digestion',
    label: t.suspects,
    icon: 'food-variant',
    color: 'digestion',
    tables: [DIGESTION_LOG, DIGESTION_SUPPLEMENTS],
    Form: SuspectsLog,
    load: async (db, date) => {
      const day = await getDigestionDay(db, date);
      const count = day.tags.length + Object.values(day.supplements).filter((n) => n > 0).length;
      return count === 0 ? { status: 'open', detail: t.suspectsHint } : { status: 'logged', detail: t.marked(count) };
    },
  },
  {
    id: 'health.creatine',
    order: 90,
    feature: 'creatine',
    label: t.creatine,
    icon: 'flask-outline',
    color: 'tape',
    tables: [CREATINE_TRIALS, CREATINE_DOSES],
    toggle: async (db, date) => {
      await setCreatineDose(db, date, !(await creatineToday(db, date)));
    },
    load: async (db, date) => {
      const taken = await creatineToday(db, date);
      return taken === null ? null : { status: taken ? 'logged' : 'open', detail: taken ? t.taken : t.takeIt };
    },
  },
  {
    id: 'health.unreliable',
    order: 100,
    label: t.unreliable,
    icon: 'alert-circle-outline',
    color: 'heart',
    tables: [UNRELIABLE_DAYS],
    Form: UnreliableLog,
    load: async (db, date) => {
      const reasons = await getUnreliableDay(db, date);
      return reasons.length === 0
        ? { status: 'open', detail: t.unreliableHint }
        : { status: 'logged', detail: listText(reasons.map((r) => healthText.unreliable.reasons[r])) };
    },
  },
];
