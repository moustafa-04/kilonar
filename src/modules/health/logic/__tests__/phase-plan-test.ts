import type { PlannedPhase, Program } from '../../types';
import { dueSteps, phaseTimeline, planSteps, rampedKcal, stepWeeks } from '../phase-plan';
import { ramadanAround } from '../ramadan-calendar';

const DATE = '2026-12-09';
/** The i-th item (negative from the end); throws when missing. */
function nth<T>(list: readonly T[], i: number): T {
  const value = list.at(i);
  if (value === undefined) throw new Error(`no item ${i}`);
  return value;
}
let nextId = 1;
const phase = (startDate: string, over: Partial<PlannedPhase> = {}): PlannedPhase => ({
  id: nextId++,
  name: `phase ${startDate}`,
  kind: 'cut',
  startDate,
  endDate: null,
  rateMinPct: -1,
  rateMaxPct: -0.5,
  programId: null,
  gapProgramId: null,
  ...over,
});
const bulk: Program = {
  id: 7,
  name: 'تضخيم',
  type: 'bulk',
  startDate: '2026-10-03',
  startWeightKg: 74,
  rateMinPct: 0.25,
  rateMaxPct: 0.5,
  endDate: null,
  goalWeightKg: null,
  goalBfPct: 16,
  plannedWeeks: 30,
  notes: null,
};

describe('steps: phases, and maintenance in the gaps', () => {
  const soft = phase('2027-02-08', { endDate: '2027-03-08' });
  const cut = phase('2027-03-12');
  const trip = phase('2027-05-16', { kind: 'dietBreak', endDate: '2027-05-29' });
  const phases = [trip, soft, cut];

  test('a phase runs to its last day or until the next; a gap after a last day is maintenance', () => {
    const steps = planSteps(phases);
    expect(steps.map((s) => [s.kind, s.phaseKind, s.type, s.startDate, s.endDate])).toEqual([
      ['phase', 'cut', 'cut', '2027-02-08', '2027-03-08'],
      ['gap', 'maintain', 'maintain', '2027-03-09', '2027-03-11'],
      ['phase', 'cut', 'cut', '2027-03-12', '2027-05-15'],
      ['phase', 'dietBreak', 'maintain', '2027-05-16', '2027-05-29'],
      ['gap', 'maintain', 'maintain', '2027-05-30', null],
    ]);
    expect(stepWeeks(nth(steps, 0))).toBe(5);
    expect(stepWeeks(nth(steps, -1))).toBeNull();
  });

  test('due: started on or before today and not yet a program, oldest first', () => {
    expect(dueSteps(phases, DATE)).toEqual([]);
    expect(dueSteps(phases, '2027-03-12').map((s) => s.startDate)).toEqual(['2027-02-08', '2027-03-09', '2027-03-12']);
    expect(dueSteps([{ ...soft, programId: 3, gapProgramId: 4 }, cut], '2027-03-12').map((s) => s.startDate)).toEqual(['2027-03-12']);
  });

  test('the running bulk ends the day before the first step; a countdown to it', () => {
    const t = phaseTimeline(phases, bulk, DATE);
    expect(t.current).toMatchObject({ endDate: '2027-02-07', daysLeft: 61, step: null });
    expect(t.next).toMatchObject({ step: { startDate: '2027-02-08' }, startsIn: 61 });
    expect(t.upcoming).toHaveLength(5);
  });

  test('a bulk linked to the plan ends on its own last day, then the gap', () => {
    const linked = phase('2026-10-03', { kind: 'bulk', endDate: '2027-01-31', programId: bulk.id });
    const t = phaseTimeline([linked, soft], bulk, DATE);
    expect(t.current).toMatchObject({ step: { kind: 'phase', phase: { id: linked.id } }, endDate: '2027-01-31', daysLeft: 54 });
    expect(t.next).toMatchObject({ step: { kind: 'gap', startDate: '2027-02-01', endDate: '2027-02-07' }, startsIn: 54 });
  });

  test('without a plan, the program ends at its own planned length', () => {
    const t = phaseTimeline([], bulk, DATE);
    expect(t.current?.endDate).toBe('2027-04-30');
    expect(t.next).toBeNull();
  });
});

describe('calories move gradually into a new phase', () => {
  const ramp = { fromKcal: 3000, days: 4, startDate: '2027-02-08' };

  test('from the old target to the new in equal steps, reached on the 4th day', () => {
    expect(['2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11', '2027-02-20'].map((d) => rampedKcal(ramp, 2400, d))).toEqual([
      2850, 2700, 2550, 2400, 2400,
    ]);
    // Upwards too.
    expect(rampedKcal({ ...ramp, fromKcal: 2000 }, 2400, '2027-02-09')).toBe(2200);
  });
});

test('Ramadan dates: the running one until Eid, then the next', () => {
  expect(ramadanAround(DATE)).toEqual({ start: '2027-02-08', end: '2027-03-08' });
  expect(ramadanAround('2027-03-08')).toEqual({ start: '2027-02-08', end: '2027-03-08' });
  expect(ramadanAround('2027-03-09')).toEqual({ start: '2028-01-28', end: '2028-02-25' });
  expect(ramadanAround('2040-01-01')).toBeNull();
});
