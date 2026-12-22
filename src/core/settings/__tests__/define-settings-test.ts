import { subscribeToTables } from '@/core/db/events';
import { runMigrations } from '@/core/db/migrate';
import { createTestDb } from '@/test-utils/node-db';

import { defineSettings, SETTINGS_TABLE } from '../define-settings';

describe('defineSettings', () => {
  let db: ReturnType<typeof createTestDb>;
  beforeEach(async () => {
    db = createTestDb();
    await runMigrations(db, []);
  });
  afterEach(() => db.close());

  const health = defineSettings('health', { heightCm: 170, sex: 'male' as 'male' | 'female' });
  const health2 = defineSettings('health2', { heightCm: 100 });

  test('returns defaults when nothing is saved', async () => {
    expect(await health.load(db)).toEqual({ heightCm: 170, sex: 'male' });
  });

  test('saves, reloads and overwrites values', async () => {
    await health.save(db, 'heightCm', 170);
    await health.save(db, 'heightCm', 171);
    expect(await health.load(db)).toEqual({ heightCm: 171, sex: 'male' });
  });

  test('namespaces do not leak into each other', async () => {
    await health2.save(db, 'heightCm', 50);
    expect(await health.load(db)).toEqual({ heightCm: 170, sex: 'male' });
    expect(await health2.load(db)).toEqual({ heightCm: 50 });
  });

  test('notifies listeners of the settings table', async () => {
    const onChange = jest.fn();
    const unsubscribe = subscribeToTables([SETTINGS_TABLE], onChange);
    await health.save(db, 'sex', 'female');
    unsubscribe();
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
