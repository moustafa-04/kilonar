import type { Db } from './types';

export interface Migration {
  /** 1, 2, 3… within its module. Never edit or renumber a shipped migration; append a new one. */
  version: number;
  name: string;
  up: (db: Db) => Promise<void>;
}

export interface MigrationSource {
  id: string;
  migrations: readonly Migration[];
}

/** Core's own schema, versioned with `PRAGMA user_version`. */
export const CORE_MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'settings_and_module_schema',
    up: (db) =>
      db.exec(`
        CREATE TABLE settings (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
        CREATE TABLE _module_schema (
          module TEXT PRIMARY KEY NOT NULL,
          version INTEGER NOT NULL
        );
      `),
  },
  {
    version: 2,
    name: 'monthly_reports',
    up: (db) =>
      db.exec(`
        -- Monthly reports as generated (sections from every module, as JSON), kept as history.
        CREATE TABLE monthly_reports (
          month TEXT PRIMARY KEY NOT NULL,
          data_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `),
  },
];

function assertSequential(owner: string, migrations: readonly Migration[]): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) {
      throw new Error(`${owner}: migration "${m.name}" has version ${m.version}, expected ${i + 1}`);
    }
  });
}

/**
 * What `runMigrations` would apply, without applying it. `fresh` means the
 * database has never been set up, so there is nothing to lose.
 */
export async function pendingMigrations(
  db: Db,
  modules: readonly MigrationSource[],
  core: readonly Migration[] = CORE_MIGRATIONS,
): Promise<{ fresh: boolean; pending: string[] }> {
  const coreVersion = (await db.first<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
  const versions = coreVersion === 0 ? {} : await readSchemaVersions(db);
  const after = (id: string, list: readonly Migration[], current: number) =>
    list.slice(current).map((m) => `${id}@${m.version}`);
  return {
    fresh: coreVersion === 0,
    pending: [
      ...after('core', core, coreVersion),
      ...modules.flatMap((mod) => after(mod.id, mod.migrations, versions[mod.id] ?? 0)),
    ],
  };
}

/**
 * Brings the schema up to date in one transaction: all-or-nothing.
 * Core tracks its version in `PRAGMA user_version`; every module tracks its
 * own in `_module_schema`, so a new module never renumbers anyone else's
 * migrations. Returns the applied migrations as `module@version`.
 */
export async function runMigrations(
  db: Db,
  modules: readonly MigrationSource[],
  core: readonly Migration[] = CORE_MIGRATIONS,
): Promise<string[]> {
  assertSequential('core', core);
  const ids = new Set<string>(['core']);
  for (const mod of modules) {
    if (ids.has(mod.id)) throw new Error(`Duplicate module id "${mod.id}"`);
    ids.add(mod.id);
    assertSequential(mod.id, mod.migrations);
  }

  return db.transaction(async (tx) => {
    const applied: string[] = [];

    const row = await tx.first<{ user_version: number }>('PRAGMA user_version');
    const coreVersion = row?.user_version ?? 0;
    if (coreVersion > core.length) {
      throw new Error(`Database core schema v${coreVersion} is newer than this app (v${core.length})`);
    }
    for (const m of core.slice(coreVersion)) {
      await m.up(tx);
      applied.push(`core@${m.version}`);
    }
    if (coreVersion !== core.length) {
      // PRAGMA values can't be bound as parameters; core.length is a trusted integer.
      await tx.exec(`PRAGMA user_version = ${core.length}`);
    }

    for (const mod of modules) {
      const current =
        (await tx.first<{ version: number }>('SELECT version FROM _module_schema WHERE module = ?', [mod.id]))
          ?.version ?? 0;
      if (current > mod.migrations.length) {
        throw new Error(`Module "${mod.id}" schema v${current} is newer than this app (v${mod.migrations.length})`);
      }
      const pending = mod.migrations.slice(current);
      for (const m of pending) {
        await m.up(tx);
        applied.push(`${mod.id}@${m.version}`);
      }
      if (pending.length > 0) {
        await tx.run(
          `INSERT INTO _module_schema (module, version) VALUES (?, ?)
           ON CONFLICT(module) DO UPDATE SET version = excluded.version`,
          [mod.id, mod.migrations.length],
        );
      }
    }

    return applied;
  });
}

export async function readSchemaVersions(db: Db): Promise<Record<string, number>> {
  const versions: Record<string, number> = {};
  const core = await db.first<{ user_version: number }>('PRAGMA user_version');
  versions.core = core?.user_version ?? 0;
  for (const row of await db.all<{ module: string; version: number }>('SELECT module, version FROM _module_schema')) {
    versions[row.module] = row.version;
  }
  return versions;
}
