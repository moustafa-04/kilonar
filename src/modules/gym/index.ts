import { today } from '@/core/dates';
import type { AppModule } from '@/core/modules/types';

import { gymBrief } from './brief';
import { HistoryCard } from './cards/history-card';
import { ImportCard } from './cards/import-card';
import { JointLoadCard } from './cards/joint-load-card';
import { LogWorkoutCard } from './cards/log-workout-card';
import { NextWorkoutCard } from './cards/next-workout-card';
import { PlateauSniperCard } from './cards/plateau-sniper-card';
import { TodayWorkoutCard } from './cards/today-workout-card';
import { HevyShareHandler } from './components/hevy-share-handler';
import { StrengthGoalCard } from './components/strength-goal-card';
import { TrainingNotesCard } from './components/training-notes-card';
import { TrainingReviewCard } from './components/training-review-card';
import { gymMetrics } from './metrics';
import { gymMigrations } from './migrations';
import { gymMonthlyReport } from './monthly-report';
import { gymReminders } from './reminders';
import { listLiftSessions, listLiftSets, listTrainingSignals, listWorkoutWindows, loadKnownThrough, loadPlannedWorkout } from './repo/gym-repo';
import { gymSettings } from './settings';
import { gymText } from './strings';
import { GYM_EXERCISES, GYM_SETS, GYM_WORKOUTS } from './tables';
import { gymWeeklyReview } from './weekly-review';

/** New sets that make an import "big" (about a week of training). */
const BULK_IMPORT_SETS = 40;

/** The workout log (written here, or imported from Hevy) and training analytics. */
export const gymModule: AppModule = {
  id: 'gym',
  title: gymText.title,
  feature: 'gym',
  migrations: gymMigrations,
  backupTables: [GYM_WORKOUTS, GYM_SETS, GYM_EXERCISES],
  // The cards that share one loaded overview (volume, comparison, records) are on the gym screen itself.
  cards: [
    { id: 'gym.logWorkout', section: 'gym.workout', order: 1, Component: LogWorkoutCard },
    { id: 'gym.todayWorkout', section: 'gym.workout', order: 5, Component: TodayWorkoutCard },
    { id: 'gym.nextWorkout', section: 'gym.workout', order: 20, Component: NextWorkoutCard },
    { id: 'gym.jointLoad', section: 'gym.workout', order: 30, Component: JointLoadCard },
    { id: 'gym.strengthGoal', section: 'gym.strength', order: 10, feature: 'strengthGoal', Component: StrengthGoalCard },
    { id: 'gym.plateauSniper', section: 'gym.strength', order: 30, Component: PlateauSniperCard },
    { id: 'gym.review', section: 'gym.log', order: 10, Component: TrainingReviewCard },
    { id: 'gym.history', section: 'gym.log', order: 20, Component: HistoryCard },
    { id: 'gym.notes', section: 'gym.log', order: 30, Component: TrainingNotesCard },
    { id: 'gym.import', section: 'gym.log', order: 40, Component: ImportCard },
  ],
  settingsLinks: [
    { id: 'gym.settings', title: gymText.settings.title, subtitle: gymText.settings.subtitle, icon: 'dumbbell', href: '/gym-settings' },
  ],
  brief: gymBrief,
  globalComponents: [HevyShareHandler],
  workoutWindows: listWorkoutWindows,
  plannedWorkout: loadPlannedWorkout,
  workoutsKnownThrough: (db) => loadKnownThrough(db, today()),
  trainingSignals: listTrainingSignals,
  liftSessions: listLiftSessions,
  liftSets: listLiftSets,
  metrics: [gymMetrics],
  // An export with a week or more of new training is worth a fresh pattern search.
  bulkImportedAt: async (db) => {
    const last = (await gymSettings.load(db)).lastImport;
    return last && last.newSets >= BULK_IMPORT_SETS ? last.importedAt : null;
  },
  reminders: gymReminders,
  monthlyReport: gymMonthlyReport,
  weeklyReview: gymWeeklyReview,
};
