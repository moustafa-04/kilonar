import type { Migration } from '@/core/db/migrate';

import { GYM_DRAFT, GYM_EXERCISES, GYM_SETS, GYM_WORKOUTS } from './tables';

export const gymMigrations: readonly Migration[] = [
  {
    version: 1,
    name: 'gym',
    up: (db) =>
      db.exec(`
        -- One row per workout, logged in the app or imported from a Hevy export.
        -- start_time is local time 'YYYY-MM-DDTHH:MM', as Hevy exports it.
        CREATE TABLE ${GYM_WORKOUTS} (
          start_time TEXT PRIMARY KEY NOT NULL,
          end_time TEXT,
          date TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT,
          source TEXT NOT NULL CHECK (source IN ('app', 'hevy')),
          saved_at TEXT NOT NULL
        );
        CREATE INDEX ${GYM_WORKOUTS}_date ON ${GYM_WORKOUTS} (date);

        -- A set is known by its workout, exercise and place: importing the same export twice changes nothing.
        CREATE TABLE ${GYM_SETS} (
          workout_start TEXT NOT NULL REFERENCES ${GYM_WORKOUTS} (start_time) ON DELETE CASCADE,
          exercise TEXT NOT NULL,
          set_index INTEGER NOT NULL,
          set_type TEXT NOT NULL,
          weight_kg REAL,
          reps INTEGER,
          distance_km REAL,
          duration_s REAL,
          rpe REAL,
          superset_id TEXT,
          notes TEXT,
          -- The exercise's place in the workout.
          exercise_order INTEGER NOT NULL,
          PRIMARY KEY (workout_start, exercise, set_index)
        );
        CREATE INDEX ${GYM_SETS}_exercise ON ${GYM_SETS} (exercise);

        CREATE TABLE ${GYM_EXERCISES} (
          name TEXT PRIMARY KEY NOT NULL,
          muscle TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        -- The workout being logged, as JSON (see logic/workout-draft.ts).
        CREATE TABLE ${GYM_DRAFT} (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          draft TEXT NOT NULL
        );
      `),
  },
];
