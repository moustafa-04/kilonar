import type { QuickLog, QuickLogState } from '@/core/modules/types';

import { barCount, loggable, quickLogTables } from '../quick-logs';

const log = (id: string, more: Partial<QuickLog> = {}): QuickLog => ({
  id,
  order: 1,
  label: id,
  icon: 'plus',
  color: 'weight',
  tables: ['t'],
  load: () => Promise.resolve(null),
  ...more,
});
const now = (status: QuickLogState['status']) => ({ log: log(status), state: { status } });

test('the bar is full once everything logged by hand is on it: a rest day or a workout still to come never keeps it open', () => {
  expect(barCount([now('logged'), now('logged'), now('waiting'), now('resting')])).toEqual({ on: 2, all: 2 });
  expect(barCount([now('logged'), now('open'), now('waiting')])).toEqual({ on: 1, all: 2 });
  expect(barCount([])).toEqual({ on: 0, all: 0 });
});

test('the sheet offers what a hand can write down', () => {
  const Form = () => null;
  const logs = [
    log('form', { Form }),
    log('tap', { toggle: () => Promise.resolve() }),
    log('screen', { href: '/measurement' }),
    log('synced', { auto: true, href: '/today' }),
    log('synced but typed too', { auto: true, href: '/today', Form }),
  ];
  expect(loggable(logs).map((l) => l.id)).toEqual(['form', 'tap', 'screen', 'synced but typed too']);
});

test('tables are listened to once each', () => {
  expect(quickLogTables([log('a', { tables: ['x', 'y'] }), log('b', { tables: ['y'] })])).toEqual(['x', 'y']);
});
