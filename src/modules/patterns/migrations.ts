import type { Migration } from '@/core/db/migrate';

import { PATTERN_FEEDBACK, PATTERN_FINDINGS, PATTERN_RUNS } from './tables';

export const patternMigrations: readonly Migration[] = [
  {
    version: 1,
    name: 'runs_findings_feedback',
    up: (db) =>
      db.exec(`
        -- One row per search over the data (weekly or on demand).
        CREATE TABLE ${PATTERN_RUNS} (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          run_at TEXT NOT NULL,
          data_from TEXT NOT NULL,
          data_to TEXT NOT NULL,
          tests INTEGER NOT NULL,
          findings INTEGER NOT NULL,
          new_findings INTEGER NOT NULL,
          ms INTEGER NOT NULL
        );
        -- What each run found. similarity groups the same pair across lags and cut-offs
        -- (novelty and feedback work on it); payload is the full finding as JSON.
        CREATE TABLE ${PATTERN_FINDINGS} (
          run_id INTEGER NOT NULL REFERENCES ${PATTERN_RUNS} (id) ON DELETE CASCADE,
          key TEXT NOT NULL,
          similarity TEXT NOT NULL,
          area TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('new', 'stronger', 'weaker', 'repeat')),
          score REAL NOT NULL,
          effect REAL NOT NULL,
          payload TEXT NOT NULL,
          PRIMARY KEY (run_id, key)
        );
        CREATE INDEX pattern_findings_similarity ON ${PATTERN_FINDINGS} (similarity);
        -- 👍 useful / 🤷 already known / 👎 wrong, per similar finding.
        CREATE TABLE ${PATTERN_FEEDBACK} (
          similarity TEXT PRIMARY KEY NOT NULL,
          vote TEXT NOT NULL CHECK (vote IN ('useful', 'known', 'wrong')),
          voted_at TEXT NOT NULL
        );
      `),
  },
];
