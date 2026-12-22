import type { AppModule } from '@/core/modules/types';

import { ActivityCard } from './cards/activity-card';
import { BathroomCard } from './cards/bathroom-card';
import { CheckInCard } from './cards/checkin-card';
import { CleanEatingCard } from './cards/clean-eating-card';
import { DynamicTdeeCard } from './components/dynamic-tdee-card';
import { EnergyCard } from './components/energy-card';
import { CreatineTodayCard } from './cards/creatine-card';
import { DigestionCard, DigestionSummaryCard } from './cards/digestion-card';
import { DailyTargetCard } from './cards/daily-target-card';
import { EfficiencyCard } from './cards/efficiency-card';
import { MuscleGuardCard } from './cards/muscle-guard-card';
import { FoodParetoCard } from './cards/food-pareto-card';
import { healthBrief } from './brief';
import { ForecastCard } from './cards/forecast-card';
import { PhasePlanCard } from './cards/phase-plan-card';
import { HonestyCard } from './cards/honesty-card';
import { loadFuelCheck } from './fuel-check';
import { loadDayReadiness } from './recovery-overview';
import { HydrationCard } from './cards/hydration-card';
import { PreGymCard } from './cards/pre-gym-card';
import { FluctuationCard } from './cards/fluctuation-card';
import { FluctuationGuardCard } from './cards/fluctuation-guard-card';
import { BodyFatCard, CompositionCard, MeasurementsCard } from './cards/measurement-cards';
import { NutritionCard } from './cards/nutrition-card';
import { ProgramCard } from './cards/program-card';
import { RamadanCard } from './cards/ramadan-card';
import { RecoveryCard } from './cards/recovery-card';
import { RecoveryReportCard } from './cards/recovery-report-card';
import { RingsCard } from './cards/rings-card';
import { SleepRegularityCard } from './cards/sleep-regularity-card';
import { WeightCard } from './cards/weight-card';
import { WeeklyWeightCard } from './cards/weekly-weight-card';
import { cutStart } from './logic/muscle-guard';
import { programOn } from './logic/program';
import { healthOnForeground } from './foreground';
import { healthMigrations } from './migrations';
import { healthMetrics } from './metrics';
import { healthMonthlyReport } from './monthly-report';
import { healthReminders } from './reminders';
import { healthQuickLogs } from './quick-logs';
import { loadBodyProfile } from './body-profile';
import { listPrograms } from './repo/programs-repo';
import { healthSettings } from './settings';
import { healthText } from './strings';
import { CREATINE_DOSES, CREATINE_TRIALS, DIGESTION_LOG, DIGESTION_SUPPLEMENTS, FOOD_ENTRIES, PLANNED_PHASES, PROGRAM_RAMPS, RAMADAN_WATER, UNRELIABLE_DAYS } from './tables';
import { healthWeeklyReview } from './weekly-review';

/** Weight, measurements, nutrition, sleep, steps and program logic. */
export const healthModule: AppModule = {
  id: 'health',
  title: healthText.title,
  migrations: healthMigrations,
  backupTables: ['daily_log', 'measurements', 'programs', 'activity_day', 'weekly_checkins', 'workout_hr', CREATINE_TRIALS, CREATINE_DOSES, FOOD_ENTRIES, UNRELIABLE_DAYS, DIGESTION_LOG, DIGESTION_SUPPLEMENTS, PLANNED_PHASES, PROGRAM_RAMPS, RAMADAN_WATER],
  onForeground: healthOnForeground,
  // Each section opens with its number and its button; what explains them comes under.
  cards: [
    { id: 'health.rings', section: 'home.day', order: 10, Component: RingsCard },
    { id: 'health.honesty', section: 'home.reports', order: 20, Component: HonestyCard },

    { id: 'health.checkIn', section: 'food.day', order: 5, Component: CheckInCard },
    { id: 'health.dailyTarget', section: 'food.day', order: 10, Component: DailyTargetCard },
    // In Ramadan, that number over the night's meals.
    { id: 'health.ramadan', section: 'food.day', order: 15, feature: 'ramadan', Component: RamadanCard },
    { id: 'health.nutrition', section: 'food.day', order: 20, Component: NutritionCard },
    { id: 'health.hydration', section: 'food.day', order: 30, Component: HydrationCard },
    { id: 'health.cleanEating', section: 'food.quality', order: 10, Component: CleanEatingCard },
    { id: 'health.foodPareto', section: 'food.quality', order: 20, Component: FoodParetoCard },
    { id: 'health.digestionSummary', section: 'food.digestion', order: 10, feature: 'digestion', Component: DigestionSummaryCard },
    { id: 'health.digestion', section: 'food.digestion', order: 20, feature: 'digestion', Component: DigestionCard },
    // Why the day's number is what it is.
    { id: 'health.energy', section: 'food.needs', order: 10, Component: EnergyCard },
    { id: 'health.dynamicTdee', section: 'food.needs', order: 20, Component: DynamicTdeeCard },
    { id: 'health.fluctuationGuard', section: 'food.needs', order: 30, Component: FluctuationGuardCard },

    { id: 'health.weight', section: 'body.weight', order: 10, Component: WeightCard },
    { id: 'health.fluctuation', section: 'body.weight', order: 20, Component: FluctuationCard },
    { id: 'health.bathroom', section: 'body.weight', order: 30, feature: 'digestion', Component: BathroomCard },
    { id: 'health.weeklyWeight', section: 'body.weight', order: 40, Component: WeeklyWeightCard },
    { id: 'health.measurements', section: 'body.tape', order: 10, Component: MeasurementsCard },
    { id: 'health.bodyFat', section: 'body.tape', order: 20, Component: BodyFatCard },
    { id: 'health.composition', section: 'body.tape', order: 30, Component: CompositionCard },
    { id: 'health.recovery', section: 'body.recovery', order: 10, Component: RecoveryCard },
    { id: 'health.sleepRegularity', section: 'body.recovery', order: 20, Component: SleepRegularityCard },
    { id: 'health.activity', section: 'body.recovery', order: 30, Component: ActivityCard },
    { id: 'health.recoveryHistory', section: 'body.recovery', order: 40, Component: RecoveryReportCard },
    { id: 'health.program', section: 'body.plan', order: 10, Component: ProgramCard },
    { id: 'health.forecast', section: 'body.plan', order: 20, Component: ForecastCard },
    { id: 'health.phasePlan', section: 'body.plan', order: 30, Component: PhasePlanCard },
    { id: 'health.efficiency', section: 'body.plan', order: 40, feature: 'gym', Component: EfficiencyCard },
    { id: 'health.creatine', section: 'body.plan', order: 50, feature: 'creatine', Component: CreatineTodayCard },

    // Is today's fuel ready for the workout?
    { id: 'health.preGym', section: 'gym.workout', order: 10, feature: 'gym', Component: PreGymCard },
    // While losing fat: is the strength holding?
    { id: 'health.muscleGuard', section: 'gym.strength', order: 20, feature: 'gym', Component: MuscleGuardCard },
  ],
  quickLogs: healthQuickLogs,
  metrics: [healthMetrics],
  brief: healthBrief,
  fuelCheck: loadFuelCheck,
  dayReadiness: loadDayReadiness,
  // Imported Health Connect history is a big batch of new days for the pattern search.
  bulkImportedAt: async (db) => (await healthSettings.load(db)).hcHistoryImportedAt,
  bodyProfile: loadBodyProfile,
  cutStart: async (db, date) => {
    const programs = await listPrograms(db);
    return cutStart(programs, programOn(programs, date));
  },
  reminders: healthReminders,
  monthlyReport: healthMonthlyReport,
  weeklyReview: healthWeeklyReview,
  settingsLinks: [
    {
      id: 'health.program',
      title: healthText.programForm.title,
      subtitle: healthText.programForm.current,
      icon: 'flag-checkered',
      href: '/program',
    },
    {
      id: 'health.phasePlan',
      title: healthText.phasePlan.title,
      subtitle: healthText.phasePlan.settingsSubtitle,
      icon: 'calendar-clock',
      href: '/phases',
    },
    {
      id: 'health.ramadan',
      feature: 'ramadan',
      title: healthText.ramadan.title,
      subtitle: healthText.ramadan.settingsSubtitle,
      icon: 'moon-waning-crescent',
      href: '/ramadan',
    },
    {
      id: 'health.settings',
      title: healthText.healthSettingsForm.title,
      subtitle: healthText.healthSettingsForm.subtitle,
      icon: 'tune-variant',
      href: '/health-settings',
    },
    {
      id: 'health.creatine',
      feature: 'creatine',
      title: healthText.creatine.title,
      subtitle: healthText.creatine.settingsSubtitle,
      icon: 'flask-outline',
      href: '/creatine',
    },
    {
      id: 'health.healthConnect',
      title: healthText.healthConnect.title,
      subtitle: healthText.healthConnect.subtitle,
      icon: 'heart-pulse',
      href: '/health-connect',
    },
    { id: 'health.privacy', title: healthText.privacy.title, icon: 'shield-lock-outline', href: '/privacy' },
  ],
};
