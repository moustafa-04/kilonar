import type { Href } from 'expo-router';
import type { ComponentType } from 'react';

import type { IsoDate } from '@/core/dates';
import type { Migration } from '@/core/db/migrate';
import type { Db } from '@/core/db/types';
import type { ReminderDef } from '@/core/notifications/schedule';
import type { ReportSection, WeeklyItem } from '@/core/reports/types';
import type { Feature } from '@/core/settings/core-settings';
import type { SectionId } from '@/core/today/sections';
import type { IconName } from '@/core/ui/icon';
import type { ColorName } from '@/core/ui/theme';

/** One line of the morning brief: the few things that matter today, from every module. */
export interface BriefItem {
  id: string;
  /** 0–100, highest first; the day's calorie number leads at 100. */
  priority: number;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  icon: IconName;
  text: string;
  /** A smaller second line: what the line stands on. */
  detail?: string;
  /** The place whose card says more; the line opens it. */
  section: SectionId;
}

/** What a module adds to the morning brief, and the tables whose changes refresh it. */
export interface BriefSource {
  tables: readonly string[];
  load: (db: Db, date: IsoDate) => Promise<BriefItem[]>;
}

/** A card a module puts in a section of a tab. Lower `order` shows first. */
export interface SectionCard {
  id: string;
  section: SectionId;
  order: number;
  /** Shown only while this feature is on. */
  feature?: Feature;
  Component: ComponentType;
}

/** Where one thing stands today. */
export interface QuickLogState {
  /**
   * open: to be logged by hand. waiting: comes in by itself, not here yet.
   * resting: nothing to do about it today (a rest day, the tape not due).
   */
  status: 'logged' | 'open' | 'waiting' | 'resting';
  /** Today's number, short enough for a plate: "77.3". */
  value?: string;
  /** The same with room to spare, for the logging sheet. */
  detail?: string;
}

/**
 * One thing to write down in a day. On the first tab it's a plate on the
 * day's bar; in the logging sheet (the ＋ under every screen) a choice.
 */
export interface QuickLog {
  id: string;
  /** From the bar's collar outwards. */
  order: number;
  /** Offered only while this feature is on. */
  feature?: Feature;
  label: string;
  icon: IconName;
  color: ColorName;
  tables: readonly string[];
  /** Null hides it today. */
  load: (db: Db, date: IsoDate) => Promise<QuickLogState | null>;
  /** On the day's bar. */
  plate?: boolean;
  /** Comes in by itself (Health Connect); the sheet offers it only if it has a form too. */
  auto?: boolean;
  /** Where its plate leads instead of the sheet. */
  href?: Href;
  /** Its form in the sheet. */
  Form?: ComponentType<{ onDone: () => void }>;
  /** Logged by the tap itself, no form. */
  toggle?: (db: Db, date: IsoDate) => Promise<void>;
}

/** A row a module adds to the Settings screen. */
export interface SettingsLink {
  id: string;
  /** Listed only while this feature is on. */
  feature?: Feature;
  title: string;
  subtitle?: string;
  icon: IconName;
  href: Href;
}

/** A workout's time span, shared between modules (gym provides them, health measures the energy). */
export interface WorkoutWindow {
  /** ISO instants. */
  start: string;
  end: string;
  /** Local calendar day of the start. */
  date: IsoDate;
}

/** What a training day works: one side of a push/pull/legs split, the upper body, or everything. */
export type WorkoutFocus = 'push' | 'pull' | 'legs' | 'upper' | 'full';

/** Today's workout as the training schedule has it (gym provides it; health briefs before it). */
export interface PlannedWorkout {
  /** Today is a usual training day (trained on this weekday in 2 of the last 4 weeks), or a workout is already in. */
  trainingDay: boolean;
  /** Null when the training gives no clue. */
  focus: WorkoutFocus | null;
  /** The routine usually done on this weekday, as named in the training app. */
  title: string | null;
  /** The usual start, minutes after local midnight; null if unknown. */
  startMin: number | null;
  /** How long it lasts: today's, once in, else the usual; null if unknown. */
  minutes: number | null;
  /** Today's workout is already in. */
  done: boolean;
}

/** How well a stretch of days was fed and recovered (health provides it; gym judges a plateau with it). */
export interface FuelCheck {
  days: number;
  /** Days with food logged. */
  loggedDays: number;
  /** Eaten ÷ the calorie target, averaged over logged days that had a target; null without any. */
  kcalRatio: number | null;
  /** Protein per kg of body weight, averaged over logged days; null without any. */
  proteinGPerKg: number | null;
  /** Days the resting-HR and sleep sentinel was strained or alarmed, of the days it could judge. */
  strainedDays: number;
  judgedDays: number;
  /** Share of fully judged days meeting all three (calories ≥ 90% of target, protein ≥ 1.6 g/kg, sentinel calm); null without any. */
  compliance: number | null;
}

/**
 * One day's sleep (the night before) and resting HR against your own normal
 * over the previous 30 days. Health provides it; gym uses it to read
 * training notes ("hard today": the training, or the night?).
 */
export interface DayReadiness {
  date: IsoDate;
  sleepMin: number | null;
  /** Against the median of the 30 days before, minutes. */
  sleepDeltaMin: number | null;
  restingHr: number | null;
  /** Against the mean of the 30 days before, bpm (positive = worse). */
  rhrDelta: number | null;
}

/**
 * How a training day went relative to recent form: 1.0 = matched the best
 * of the previous 4 weeks, 0.95 = 5% below. Gym provides it; health uses
 * it for the recovery score.
 */
export interface TrainingSignal {
  date: IsoDate;
  index: number;
  /** How many exercises the index averages. */
  samples: number;
}

/** One exercise on one machine on one day: its best estimated 1RM and volume. Gym provides them. */
export interface LiftSession {
  date: IsoDate;
  /** Exercise + machine/routine; compare a session only with earlier ones of the same series. */
  series: string;
  /** What the series is called on screen, in the app's language. */
  label: string;
  /** Best Epley e1RM of the day, kg. */
  e1rm: number;
  /** Σ weight × reps of the working sets, kg. */
  volumeKg: number;
  /** A main compound lift (chest, back, shoulders, quads, hamstrings). */
  main: boolean;
}

/** One working set that has both weight and reps. Gym provides them. */
export interface LiftSet {
  date: IsoDate;
  /** Exercise + machine/routine, as in LiftSession. */
  series: string;
  weightKg: number;
  reps: number;
  /** Epley estimate from this set alone. */
  e1rm: number;
}

/** Body facts other modules need (gym: strength relative to body weight). Health provides it. */
export interface BodyProfile {
  sex: 'male' | 'female';
  /** Smoothed (trend) body weight, one point per day, oldest first. */
  weights: { date: IsoDate; kg: number }[];
}

export type MetricArea = 'body' | 'nutrition' | 'sleep' | 'activity' | 'training' | 'calendar';

/** How a metric reads in a discovery's sentence, in the app's language. */
export interface MetricWords {
  /** Its name: 'مدة النوم'; in English lower case, to come after "your": 'sleep'. */
  label: string;
  /** Its unit, e.g. 'دقيقة', 'min'; '' for a plain count ("your steps are 2,400 more"). */
  unit: string;
  /** Arabic counts 3 to 10 with a plural ('مجموعات') and the rest with `unit`. */
  unitPlural?: string;
  /** Arabic: a feminine label (مدة النوم) takes "تكون". English: a plural one (steps) takes "are". */
  agreement?: 'feminine' | 'plural';
  /** For yes/no drivers: how the two kinds of day are called, e.g. ['rest days', 'training days']. */
  binaryLabels?: readonly [string, string];
  /**
   * Under and over its `thresholds` in words, where "under 0 kcal" would say
   * nothing: clauses to come after "when" (Arabic: after "بالأيام التي" for the
   * second), and the short names of the two groups.
   */
  cut?: { when: readonly [string, string]; short: readonly [string, string] };
}

/**
 * One daily number a module offers to the pattern detector. Every value is
 * per local date; a missing day is simply absent (never 0).
 */
export interface MetricDef extends MetricWords {
  /** e.g. 'sleep.minutes'. */
  id: string;
  area: MetricArea;
  /** Which way is good, for wording ("better"/"worse"). */
  direction: 'higher' | 'lower' | 'neutral';
  kind: 'continuous' | 'binary';
  /**
   * driver: can explain others (sleep → training); outcome: can be
   * explained; both. Keeps the number of tests (and false findings) down.
   */
  role: 'driver' | 'outcome' | 'both';
  /** The smallest difference worth telling about, in the metric's unit. */
  minEffect: number;
  /** Metrics of one family are never paired with each other (kcal vs kcal-over-target). */
  family: string;
  /** Families this metric is built from or obviously tied to: never paired either. */
  blocks?: readonly string[];
  /** Human cut-offs for comparisons, e.g. sleep [360, 420] = "< 6 h" vs "≥ 7 h". */
  thresholds?: readonly [number] | readonly [number, number];
  /**
   * Longest delay tested when this metric explains another: 1 (same or next
   * day) unless an effect plausibly takes longer (food → weight: 2). Fewer
   * tests leave more power for real effects after the FDR correction.
   */
  maxLag?: 0 | 1 | 2;
  /** Count runs of days below this value (e.g. short nights in a row). */
  streakBelow?: number;
  /** Already relative to the usual (e.g. % of recent best): compared as is, not against a baseline. */
  detrended?: boolean;
  /** false: a weekday difference is trivial (e.g. different routines on different days). */
  weekday?: boolean;
  /** false: its level moves with the program by construction, so a lasting shift is no discovery. */
  changePoint?: boolean;
  /** Goes above and below zero: a percentage of it says nothing. */
  signed?: boolean;
  /**
   * How values read in sentences: a duration in minutes ("7 س 20 د"), a
   * clock time (minutes after 18:00, or after midnight), an hour of day
   * (18.5 → "18:30"), a number of days, or a count ("more"/"fewer" instead
   * of "higher"/"lower"). Plain number + unit otherwise.
   */
  display?: 'duration' | 'clockFrom18' | 'clock' | 'hourOfDay' | 'days' | 'count';
  /** Decimals when shown. */
  decimals: number;
}

/** Something that happened on a date (new program, new routine), to explain a change in a metric. */
export interface MetricEvent {
  date: IsoDate;
  label: string;
}

export interface MetricGroup {
  metrics: readonly MetricDef[];
  /** Values per metric id per date in [from, to]. */
  load: (db: Db, from: IsoDate, to: IsoDate) => Promise<Map<string, Map<IsoDate, number>>>;
  events?: (db: Db, from: IsoDate, to: IsoDate) => Promise<MetricEvent[]>;
}

/**
 * Everything a feature area (health, gym, later tasks/time/projects) plugs
 * into the app. Register a module in src/modules/index.ts; nothing else in
 * the app needs to change.
 */
export interface AppModule {
  id: string;
  /** Its name on screen. */
  title: string;
  /** The whole module shows only while this feature is on; its data is kept and used either way. */
  feature?: Feature;
  migrations: readonly Migration[];
  /** Runs on every launch after migrations. */
  onInit?: (db: Db) => Promise<void>;
  /**
   * Runs in the background after launch and whenever the app comes back to
   * the foreground (at most once a minute), e.g. syncing Health Connect.
   * Errors are logged, never shown as a crash.
   */
  onForeground?: (db: Db) => Promise<void>;
  cards?: readonly SectionCard[];
  /** What this module lets you write down in a day (see QuickLog). */
  quickLogs?: readonly QuickLog[];
  /** Lines for the morning brief on the first tab (see BriefItem). */
  brief?: BriefSource;
  settingsLinks?: readonly SettingsLink[];
  /** Rendered once at the app root, e.g. a listener for files shared to the app. */
  globalComponents?: readonly ComponentType[];
  /** Workouts that started in [from, to], for other modules (see loadWorkoutWindows). */
  workoutWindows?: (db: Db, from: IsoDate, to: IsoDate) => Promise<WorkoutWindow[]>;
  /** Today's workout from the training schedule (see PlannedWorkout); null without recent training. */
  plannedWorkout?: (db: Db, date: IsoDate) => Promise<PlannedWorkout | null>;
  /** How fed and recovered [from, to] was (see FuelCheck); null without any data. */
  fuelCheck?: (db: Db, from: IsoDate, to: IsoDate) => Promise<FuelCheck | null>;
  /** Sleep and resting HR of each date against your normal (see DayReadiness); dates without data are left out. */
  dayReadiness?: (db: Db, dates: readonly IsoDate[]) => Promise<DayReadiness[]>;
  /** The first day of the cut running on `date`, or null outside one (gym: keep the strength, don't chase a record). */
  cutStart?: (db: Db, date: IsoDate) => Promise<IsoDate | null>;
  /** The last day whose workouts are all in (e.g. up to the last import); later days aren't known yet. Null if never. */
  workoutsKnownThrough?: (db: Db) => Promise<IsoDate | null>;
  /** Daily training performance in [from, to] (see TrainingSignal). */
  trainingSignals?: (db: Db, from: IsoDate, to: IsoDate) => Promise<TrainingSignal[]>;
  /** Lift sessions in [from, to] (see LiftSession). */
  liftSessions?: (db: Db, from: IsoDate, to: IsoDate) => Promise<LiftSession[]>;
  /** Working sets in [from, to] (see LiftSet). */
  liftSets?: (db: Db, from: IsoDate, to: IsoDate) => Promise<LiftSet[]>;
  /** When this module last took in a large batch of new data (e.g. a Hevy import), ISO; null if never. */
  bulkImportedAt?: (db: Db) => Promise<string | null>;
  /** Daily metrics for the pattern detector (see MetricDef). */
  metrics?: readonly MetricGroup[];
  /** Sex and body weight over time (see BodyProfile). */
  bodyProfile?: (db: Db) => Promise<BodyProfile | null>;
  /** Tables included in backups, parents before children (e.g. workouts before sets). */
  backupTables?: readonly string[];
  /** This module's section of the monthly report for [from, to]; null when it has nothing to say. */
  monthlyReport?: (db: Db, from: IsoDate, to: IsoDate) => Promise<ReportSection | null>;
  /** This module's lines of the weekly review of [from, to]; empty when it has nothing to say. */
  weeklyReview?: (db: Db, from: IsoDate, to: IsoDate) => Promise<WeeklyItem[]>;
  /** Local notifications this module offers; recomputed on every app start/resume. */
  reminders?: (db: Db, today: IsoDate) => Promise<ReminderDef[]>;
}
