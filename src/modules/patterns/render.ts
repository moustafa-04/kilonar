import { today } from '@/core/dates';
import { formatDate, formatDays, formatDecimal, formatDuration, formatInteger, formatShortDate } from '@/core/i18n/format';
import { language } from '@/core/i18n/language';
import { coreText } from '@/core/i18n/strings';
import type { MetricDef } from '@/core/modules/types';

import { MIN_PAIRED } from './detectors/common';
import { reportedMetric } from './ranking';
import type { PatternRunSummary } from './repo';
import { patternText as t } from './strings';
import type { Lag } from './strings/ar';
import type { Finding } from './types';

/** "18:30" from minutes of the day. */
function clock(minutesOfDay: number): string {
  const m = ((Math.round(minutesOfDay) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Why a search came back with nothing: too few days to test anything yet, or no pattern strong enough. */
export const nothingFound = (run: Pick<PatternRunSummary, 'tests'> | null): string => (run?.tests ? t.noFindings : t.tooEarly(formatDays(MIN_PAIRED)));

/** A value as a person would read it: "7 h 20 min", "23:40", "18:30", "3 days", "2,400 kcal". */
export function formatValue(def: MetricDef, value: number): string {
  switch (def.display) {
    case 'duration':
      return formatDuration(value);
    case 'clockFrom18':
      return clock(value + 18 * 60);
    case 'clock':
      return clock(value);
    case 'hourOfDay':
      return clock(value * 60);
    case 'days':
      return formatDays(Math.round(value));
    default: {
      const n = def.decimals === 0 ? formatInteger(value) : formatDecimal(value, 0, def.decimals);
      const whole = Math.round(Math.abs(value));
      const unit = def.unitPlural && whole >= 3 && whole <= 10 && def.decimals === 0 ? def.unitPlural : def.unit;
      return def.unit === '%' ? `${n}%` : unit ? `${n} ${unit}` : n;
    }
  }
}

/** A difference's size, without its sign: clock metrics and hours become minutes ("45 min"). */
export function formatAmount(def: MetricDef, diff: number): string {
  const abs = Math.abs(diff);
  switch (def.display) {
    case 'duration':
    case 'clockFrom18':
    case 'clock':
      return formatDuration(abs);
    case 'hourOfDay':
      return formatDuration(abs * 60);
    default:
      return formatValue({ ...def, display: undefined }, abs);
  }
}

/** The comparative word for a difference's direction ("longer", "earlier", "higher"…). */
export function directionWord(def: MetricDef, diff: number): string {
  const up = diff > 0;
  const w = t.words;
  switch (def.display) {
    case 'duration':
      return up ? w.longer : w.shorter;
    case 'clockFrom18':
    case 'clock':
    case 'hourOfDay':
      return up ? w.later : w.earlier;
    case 'days':
    case 'count':
      return up ? w.more : w.fewer;
    default:
      return up ? w.higher : w.lower;
  }
}

/** "24 Nov", with the year when it isn't this one. */
const formatWhen = (date: string) => (date.slice(0, 4) === today().slice(0, 4) ? formatShortDate(date) : formatDate(date));

/** Whether a percentage of a value means anything: not of a time of day, nor of something around zero. */
const hasScale = (def: MetricDef) => !def.signed && def.display !== 'clockFrom18' && def.display !== 'clock' && def.display !== 'hourOfDay';

/** Another weekday joins the most different one when it is at least this far out, on the same side. */
const WEEKDAY_TOGETHER = 0.6;

/**
 * The weekdays that stand out together, in week order, and how far they are
 * from the rest: the most different one plus the ones that go with it (a late
 * Sunday morning usually comes with a late Saturday). Null when it is alone.
 */
export function weekdaysApart(groups: Finding['groups'], top: string): { days: number[]; diff: number } | null {
  const means = groups.map((g) => g.mean).sort((x, y) => x - y);
  const usual = ((means[Math.floor((means.length - 1) / 2)] ?? 0) + (means[Math.floor(means.length / 2)] ?? 0)) / 2;
  const peak = (groups.find((g) => g.id === top)?.mean ?? usual) - usual;
  const picked = groups.filter((g) => g.id === top || (peak !== 0 && (g.mean - usual) / peak >= WEEKDAY_TOGETHER));
  if (picked.length < 2) return null;
  const average = (list: Finding['groups']) => list.reduce((sum, g) => sum + g.mean * g.n, 0) / Math.max(1, list.reduce((sum, g) => sum + g.n, 0));
  const days = picked.map((g) => Number(g.id)).sort((x, y) => x - y);
  // From the first day whose eve isn't one of them: Saturday and Sunday, not Sunday and Saturday.
  const start = days.find((d) => !days.includes((d + 6) % 7)) ?? 0;
  return {
    days: days.sort((x, y) => ((x - start + 7) % 7) - ((y - start + 7) % 7)),
    diff: average(picked) - average(groups.filter((g) => !picked.includes(g))),
  };
}

/** A label under a bar starts its own line. */
const asLabel = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const change = (def: MetricDef, diff: number) => ({ word: directionWord(def, diff), amount: formatAmount(def, diff) });

/** Events are saved in the language the search ran in; one from before the language was changed is left out. */
const inThisLanguage = (text: string) => /^[\u0600-\u06ff]/.test(text) === (language === 'ar');

/** A driver's low and high side of a cut: the words after "when", and the short ones under the bars. */
function cutSides(a: MetricDef, lo: number, hi: number) {
  const [first, second] = a.thresholds ?? [];
  // A metric's own words only hold at its own thresholds.
  const own = a.cut && lo === first && hi === (second ?? first) ? a.cut : null;
  const below = t.lessThan(formatValue(a, lo));
  const above = t.orMore(formatValue(a, hi));
  return { own, below, above, short: own?.short ?? ([below, above] as const) };
}

export interface RenderedFinding {
  sentence: string;
  basis: string;
  /** Bars for the small chart: label and value, in the reported metric's unit. */
  bars: { label: string; value: number }[];
  /** Whether the bar values are deviations from the usual (shown with a sign). */
  relative: boolean;
  /** The metric the bars are in. */
  unitDef: MetricDef;
}

/** One finding as a plain sentence in the app's language; null when its metric is gone. */
export function renderFinding(f: Finding, defs: ReadonlyMap<string, MetricDef>): RenderedFinding | null {
  const b = defs.get(f.b);
  const a = f.a ? defs.get(f.a) : undefined;
  const reported = defs.get(reportedMetric(f));
  if (!b || !reported || (f.a && !a)) return null;
  const s = t.sentence;
  const g = t.groupLabels;
  const lag: Lag = f.lag === 1 || f.lag === 2 ? f.lag : 0;
  const means = new Map(f.groups.map((x) => [x.id, x.mean]));
  const bar = (id: string, label: string) => ({ label, value: means.get(id) ?? 0 });
  const found = (sentence: string, bars: RenderedFinding['bars'], relative: boolean, unitDef: MetricDef = b): RenderedFinding => ({
    sentence,
    basis: t.basis(formatDays(f.n)),
    bars,
    relative,
    unitDef,
  });
  const relativeB = b.kind === 'continuous';

  switch (f.detector) {
    case 'relationship': {
      if (!a) return null;
      const [high, low] = [directionWord(a, 1), directionWord(a, -1)];
      return found(s.relationship(a, b, lag, change(b, f.diff), high, low), [bar('low', t.barOf(a.label, low)), bar('high', t.barOf(a.label, high))], relativeB);
    }
    case 'threshold': {
      if (!a) return null;
      // Told from the low side: diff is high − low, so the low side differs by −diff.
      const c = change(b, -f.diff);
      if (a.kind === 'binary') {
        const [low, high] = a.binaryLabels ?? [a.label, a.label];
        return found(s.kinds(low, high, b, lag, c), [bar('low', asLabel(low)), bar('high', asLabel(high))], relativeB);
      }
      const { own, below, above, short } = cutSides(a, Number(f.params.lo), Number(f.params.hi));
      const sentence = own ? s.cutWhen(own.when[0], own.when[1], b, lag, c) : s.cut(a, b, lag, c, below, above);
      return found(sentence, [bar('low', asLabel(short[0])), bar('high', asLabel(short[1]))], relativeB);
    }
    case 'streak': {
      if (!a) return null;
      const below = t.lessThan(formatValue(a, a.streakBelow ?? 0));
      return found(s.streak(a, b, lag, change(b, -f.diff), below), [bar('low', g.streak), bar('high', g.normalDay)], relativeB);
    }
    case 'weekday': {
      const day = (id: string | number) => coreText.weekdays[Number(id)] ?? String(id);
      const { days, diff } = weekdaysApart(f.groups, String(f.params.weekday ?? '')) ?? { days: [f.params.weekday ?? ''], diff: f.diff };
      return found(
        s.weekday(b, days.map(day), change(b, diff)),
        f.groups.map((x) => ({ label: day(x.id), value: x.mean })),
        relativeB,
      );
    }
    case 'changePoint': {
      const { event, eventDate, pct } = f.params;
      const known = typeof event === 'string' && inThisLanguage(event);
      return found(
        s.changePoint(
          b,
          formatWhen(String(f.params.date)),
          change(b, f.diff),
          typeof pct === 'number' && hasScale(b) ? formatDecimal(Math.abs(pct), 0, 0) : null,
          formatValue(b, means.get('before') ?? 0),
          formatValue(b, means.get('after') ?? 0),
          known ? { name: event, date: formatWhen(String(eventDate)) } : null,
        ),
        [bar('before', g.before), bar('after', g.after)],
        false,
      );
    }
    case 'prContext': {
      if (!a) return null;
      return found(s.prContext(a, f.lag === 1, change(a, f.diff)), [bar('normal', g.normal), bar('pr', g.pr)], false, a);
    }
  }
}
