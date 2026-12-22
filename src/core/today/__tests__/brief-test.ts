import type { AppModule, BriefItem } from '@/core/modules/types';
import { createTestDb } from '@/test-utils/node-db';

import { briefTables, loadBrief } from '../brief';

const item = (id: string, priority: number): BriefItem => ({ id, priority, tone: 'neutral', icon: 'star', text: id, section: 'food.day' });
const module = (id: string, items: BriefItem[], tables: string[]): AppModule => ({
  id,
  title: id,
  migrations: [],
  brief: { tables, load: async () => items },
});

describe('the morning brief', () => {
  test("every module's lines, most important first, three at most", async () => {
    const db = createTestDb();
    const modules = [module('a', [item('water', 20), item('target', 100)], ['t1']), module('b', [item('joints', 90), item('plateau', 40)], ['t2', 't1'])];
    expect((await loadBrief(db, modules, '2026-11-23', [])).map((i) => i.id)).toEqual(['target', 'joints', 'plateau']);
    expect(briefTables(modules)).toEqual(['t1', 't2']);
    expect(await loadBrief(db, [{ id: 'c', title: 'c', migrations: [] }], '2026-11-23', [])).toEqual([]);
    db.close();
  });

  test('a line about a part of the app that is turned off is left out', async () => {
    const db = createTestDb();
    const digestion: BriefItem = { ...item('bloating', 50), section: 'food.digestion' };
    const modules = [module('a', [digestion, item('target', 40)], ['t1'])];
    expect((await loadBrief(db, modules, '2026-11-23', [])).map((i) => i.id)).toEqual(['target']);
    expect((await loadBrief(db, modules, '2026-11-23', ['digestion'])).map((i) => i.id)).toEqual(['bloating', 'target']);
    db.close();
  });
});
