/// <reference types="node" />
import { writeFileSync } from 'node:fs';

import { backupTableList, createBackup } from '@/core/backup/backup';
import { addDays, type IsoDate, today } from '@/core/dates';
import { runMigrations } from '@/core/db/migrate';
import { language } from '@/core/i18n/language';
import { setActiveModules } from '@/core/modules/active-modules';
import { modules } from '@/modules';
import { listCheckIns } from '@/modules/health/checkin';
import { loadDynamicTdee } from '@/modules/health/dynamic-tdee';

import { DEMO, seedDemo } from '../demo';
import { createTestDb } from '../node-db';

/**
 * A hundred days through the app's own functions. With DEMO_OUT the result is
 * also written there, as a backup to restore on a phone (see docs/BUILDING.md);
 * DEMO_DAYS and TEST_LANGUAGE choose how long and in which language.
 */
const OUT = process.env.DEMO_OUT;
const DAYS = Number(process.env.DEMO_DAYS ?? 100);
const TODAY: IsoDate = OUT ? today() : '2027-04-20';

test('a hundred days: the app finds the real burn, and the target follows it', async () => {
  const db = createTestDb();
  setActiveModules(modules);
  await runMigrations(db, modules);
  const { kg, burn } = await seedDemo(db, { today: TODAY, days: DAYS, language });

  if (OUT) {
    if (OUT.endsWith('.db')) await db.exec(`VACUUM INTO '${OUT.replace(/'/g, "''")}'`);
    else writeFileSync(OUT, JSON.stringify(await createBackup(db, backupTableList(modules))));
  } else {
    // The formulas alone say 8% too much for this body or more; the app has it within 4%.
    const dynamic = await loadDynamicTdee(db, TODAY);
    expect((dynamic.modelAvg7 ?? 0) / burn).toBeGreaterThan(1.08);
    expect(Math.abs((dynamic.avg7 ?? 0) / burn - 1)).toBeLessThan(0.04);
    // On the way to the goal at about the pace asked for: 0.5–0.75% a week.
    const perWeek = ((DEMO.startKg - kg) / DEMO.startKg / (DAYS / 7)) * 100;
    expect(perWeek).toBeGreaterThan(0.4);
    expect(perWeek).toBeLessThan(0.8);
    const checkIns = await listCheckIns(db);
    expect(checkIns[0]?.tdeeSource).toBe('calibrated');
    expect(checkIns.at(-1)?.weekStart).toBe(addDays(TODAY, -DAYS - ((new Date(`${addDays(TODAY, -DAYS)}T12:00`).getDay() + 6) % 7)));
  }
  db.close();
  setActiveModules([]);
}, 120_000);
