import type { Migration } from '@/core/db/migrate';

import {
  ACTIVITY_DAY,
  CREATINE_DOSES,
  CREATINE_TRIALS,
  DAILY_KNOWN,
  DAILY_LOG,
  DIGESTION_LOG,
  DIGESTION_SUPPLEMENTS,
  FOOD_ENTRIES,
  MEASUREMENTS,
  PLANNED_PHASES,
  PROGRAM_RAMPS,
  PROGRAMS,
  RAMADAN_WATER,
  UNRELIABLE_DAYS,
  WEEKLY_CHECKINS,
  WORKOUT_HR,
} from './tables';

export const healthMigrations: readonly Migration[] = [
  {
    version: 1,
    name: 'health',
    up: (db) =>
      db.exec(`
        -- One row per local calendar day. Missing values stay NULL, never 0.
        CREATE TABLE ${DAILY_LOG} (
          date TEXT PRIMARY KEY NOT NULL,
          weight_kg REAL,
          -- Weighed before or after the bathroom; NULL is unknown.
          bowel_state TEXT CHECK (bowel_state IN ('before', 'after')),
          kcal REAL,
          protein_g REAL,
          carbs_g REAL,
          fat_g REAL,
          sodium_mg REAL,
          -- Where the nutrition numbers came from. Health Connect sync never overwrites 'manual'.
          nutrition_source TEXT CHECK (nutrition_source IN ('manual', 'health_connect')),
          -- 1: more was eaten that day than what's logged.
          food_incomplete INTEGER NOT NULL DEFAULT 0 CHECK (food_incomplete IN (0, 1)),
          note TEXT,
          updated_at TEXT NOT NULL
        );

        -- The days as the calculations read them: food that isn't all there is no food number at all.
        CREATE VIEW ${DAILY_KNOWN} AS
          SELECT date, weight_kg,
            CASE food_incomplete WHEN 0 THEN kcal END AS kcal,
            CASE food_incomplete WHEN 0 THEN protein_g END AS protein_g,
            CASE food_incomplete WHEN 0 THEN carbs_g END AS carbs_g,
            CASE food_incomplete WHEN 0 THEN fat_g END AS fat_g,
            CASE food_incomplete WHEN 0 THEN sodium_mg END AS sodium_mg
          FROM ${DAILY_LOG};

        CREATE TABLE ${MEASUREMENTS} (
          date TEXT PRIMARY KEY NOT NULL,
          waist_cm REAL,
          neck_cm REAL,
          hip_cm REAL,
          chest_cm REAL,
          arm_cm REAL,
          thigh_cm REAL,
          calf_cm REAL,
          -- How the belly was when the waist was measured, and before or after the bathroom; NULL is not given.
          waist_state TEXT CHECK (waist_state IN ('relaxed', 'bloated')),
          bowel_state TEXT CHECK (bowel_state IN ('before', 'after')),
          note TEXT,
          updated_at TEXT NOT NULL
        );

        -- Phases over time (cut, bulk, maintain). The current one has no end_date.
        -- Rates are signed % of body weight per week: positive for a bulk, negative for a cut.
        CREATE TABLE ${PROGRAMS} (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          type TEXT NOT NULL CHECK (type IN ('cut', 'bulk', 'maintain')),
          start_date TEXT NOT NULL,
          start_weight_kg REAL NOT NULL,
          rate_min_pct REAL NOT NULL,
          rate_max_pct REAL NOT NULL CHECK (rate_max_pct >= rate_min_pct),
          end_date TEXT,
          goal_weight_kg REAL,
          goal_bf_pct REAL,
          planned_weeks INTEGER,
          notes TEXT
        );

        -- Daily activity from Health Connect. Sleep counts toward the day you wake up.
        CREATE TABLE ${ACTIVITY_DAY} (
          date TEXT PRIMARY KEY NOT NULL,
          steps INTEGER,
          sleep_min INTEGER,
          sleep_start TEXT,
          sleep_end TEXT,
          resting_hr REAL,
          synced_at TEXT NOT NULL
        );

        -- One snapshot per week, taken on the first day of the week from data up to the day before.
        -- Stored so next week's calorie target can be capped against this one.
        CREATE TABLE ${WEEKLY_CHECKINS} (
          week_start TEXT PRIMARY KEY NOT NULL,
          program_id INTEGER,
          trend_kg REAL,
          rate_kg_wk REAL,
          rate_pct_wk REAL,
          tdee REAL,
          tdee_confidence TEXT,
          -- Why the week's target is what it is: the TDEE's source, the surplus and its reasons (JSON).
          tdee_source TEXT,
          surplus_kcal REAL,
          target_notes TEXT,
          kcal_target REAL,
          previous_target REAL,
          verdict TEXT,
          created_at TEXT NOT NULL
        );

        -- Heart rate during each workout (window from the gym module), for the burn estimate.
        CREATE TABLE ${WORKOUT_HR} (
          start TEXT PRIMARY KEY NOT NULL,
          end TEXT NOT NULL,
          date TEXT NOT NULL,
          avg_hr REAL,
          samples INTEGER NOT NULL,
          synced_at TEXT NOT NULL
        );

        -- A creatine trial: the expenditure at its start separates tissue from water for its whole length.
        CREATE TABLE ${CREATINE_TRIALS} (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          start_date TEXT NOT NULL,
          end_date TEXT,
          baseline_tdee REAL,
          baseline_source TEXT,
          created_at TEXT NOT NULL
        );

        -- One row per day a dose was taken.
        CREATE TABLE ${CREATINE_DOSES} (
          date TEXT PRIMARY KEY NOT NULL,
          logged_at TEXT NOT NULL
        );

        -- One food or meal per row: typed in the app (origin 'manual'), or as a food app wrote it to
        -- Health Connect (replaced day by day on every sync). Missing nutrients stay NULL.
        CREATE TABLE ${FOOD_ENTRIES} (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          date TEXT NOT NULL,
          start_time TEXT NOT NULL,
          name TEXT,
          meal_type INTEGER NOT NULL,
          origin TEXT,
          kcal REAL NOT NULL,
          protein_g REAL,
          carbs_g REAL,
          fat_g REAL,
          sat_fat_g REAL,
          trans_fat_g REAL,
          sugar_g REAL,
          fiber_g REAL,
          sodium_mg REAL,
          synced_at TEXT NOT NULL
        );
        CREATE INDEX food_entries_date ON ${FOOD_ENTRIES} (date);

        -- Days marked by hand as not reliable for the scale and the tape (comma-separated reasons).
        CREATE TABLE ${UNRELIABLE_DAYS} (
          date TEXT PRIMARY KEY NOT NULL,
          reasons TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        -- One row per day: bloating 0–5, the bathroom, foods ticked as suspect. Every answer may be left out.
        CREATE TABLE ${DIGESTION_LOG} (
          date TEXT PRIMARY KEY NOT NULL,
          bloat INTEGER CHECK (bloat BETWEEN 0 AND 5),
          bowel INTEGER CHECK (bowel IN (0, 1)),
          visit TEXT CHECK (visit IN ('beforeWeighing', 'afterWeighing')),
          consistency TEXT CHECK (consistency IN ('hard', 'normal', 'soft')),
          complete INTEGER CHECK (complete IN (0, 1)),
          tags TEXT NOT NULL DEFAULT '',
          other_text TEXT,
          updated_at TEXT NOT NULL
        );

        -- Supplements per day, counted.
        CREATE TABLE ${DIGESTION_SUPPLEMENTS} (
          date TEXT NOT NULL,
          name TEXT NOT NULL,
          count INTEGER NOT NULL CHECK (count > 0),
          PRIMARY KEY (date, name)
        );

        -- Phases planned ahead by date; each becomes the running program on its start day (program_id).
        CREATE TABLE ${PLANNED_PHASES} (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          kind TEXT NOT NULL CHECK (kind IN ('bulk', 'cut', 'maintain', 'dietBreak', 'return')),
          start_date TEXT NOT NULL,
          end_date TEXT,
          rate_min_pct REAL NOT NULL,
          rate_max_pct REAL NOT NULL,
          program_id INTEGER,
          gap_program_id INTEGER
        );

        -- A program started by the plan reaches its calories over a few days, from the target before it.
        CREATE TABLE ${PROGRAM_RAMPS} (
          program_id INTEGER PRIMARY KEY NOT NULL,
          from_kcal REAL NOT NULL,
          days INTEGER NOT NULL CHECK (days BETWEEN 1 AND 14)
        );

        -- Water drunk between the iftar and Fajr, by the night (the fasting day's date).
        CREATE TABLE ${RAMADAN_WATER} (
          night TEXT PRIMARY KEY NOT NULL,
          ml INTEGER NOT NULL CHECK (ml >= 0)
        );
      `),
  },
];
