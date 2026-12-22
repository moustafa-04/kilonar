import { daysBetween, type IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { formatDate, formatDays, formatDecimal, formatShortDate, listText } from '@/core/i18n/format';

import { type BathroomStats, bathroomStats } from './logic/bathroom';
import { listDigestion } from './repo/digestion-repo';
import { healthText } from './strings';
import { DIGESTION_TAGS, type DigestionDay } from './types';

const t = healthText.digestionReport;
const bullet = (text: string) => `• ${text}`;

function dayLine(d: DigestionDay): string {
  const parts = [
    d.bowel === null ? t.wentUnknown : d.bowel ? t.wentYes : t.wentNo,
    d.consistency ? healthText.bathroom.kinds[d.consistency] : null,
    d.complete === null ? null : d.complete ? t.completeYes : t.completeNo,
    d.bloat === null ? null : t.bloatScore(d.bloat),
  ];
  return `${formatShortDate(d.date)}: ${listText(parts)}`;
}

/** Plain text to show or send to a doctor: what was logged in the 30 days, counted. No reading of it. */
export function digestionReportText(days: readonly DigestionDay[], stats: BathroomStats): string {
  const inWindow = days.filter((d) => d.date >= stats.from && d.date <= stats.to);
  const lines: string[] = [t.title, t.range(formatDate(stats.from), formatDate(stats.to))];
  const section = (title: string, items: string[]) => {
    if (items.length > 0) lines.push('', title, ...items.map(bullet));
  };

  const { consistency: c, complete, longestGap: gap } = stats;
  section(t.bathroom, [
    t.answered(String(stats.answered)),
    ...(stats.answered > 0
      ? [
          t.visits(formatDays(stats.visits), stats.perWeek === null ? null : formatDecimal(stats.perWeek, 0, 1)),
          gap ? t.gap(formatDays(gap.days), formatShortDate(gap.from), formatShortDate(gap.to)) : t.noGap,
        ]
      : []),
    ...(c.hard + c.normal + c.soft > 0 ? [t.consistency(c.hard, c.normal, c.soft)] : []),
    ...(complete.yes + complete.no > 0 ? [t.complete(complete.yes, complete.yes + complete.no)] : []),
  ]);

  if (stats.bloatAvg !== null && stats.bloatMax !== null) {
    section(t.bloating, [
      t.bloatAvg(formatDecimal(stats.bloatAvg, 1, 1), formatDays(stats.bloatDays), stats.bloatMax),
      t.highDays(String(stats.highBloatDays)),
    ]);
  }

  const taken = new Map<string, { days: number; count: number }>();
  for (const d of inWindow) {
    for (const [name, count] of Object.entries(d.supplements)) {
      const so = taken.get(name) ?? { days: 0, count: 0 };
      taken.set(name, { days: so.days + 1, count: so.count + count });
    }
  }
  section(
    t.supplements,
    [...taken].map(([name, s]) => t.supplement(name, formatDays(s.days), healthText.digestion.capsules(s.count))),
  );

  const foods = DIGESTION_TAGS.map((tag) => ({ tag, days: inWindow.filter((d) => d.tags.includes(tag)).length }));
  section(
    t.foods,
    foods.filter((f) => f.days > 0).map((f) => t.food(healthText.digestion.tagNames[f.tag], formatDays(f.days))),
  );

  const logged = inWindow.filter((d) => d.bowel !== null || d.bloat !== null);
  section(t.daily, [...logged].reverse().map(dayLine));

  lines.push('', t.footer);
  return lines.join('\n');
}

/** The text for the 30 days up to `date`; null when nothing was logged in them. */
export async function loadDigestionReport(db: Db, date: IsoDate): Promise<string | null> {
  const days = await listDigestion(db);
  const stats = bathroomStats(days, date);
  if (!days.some((d) => d.date >= stats.from && daysBetween(d.date, date) >= 0)) return null;
  return digestionReportText(days, stats);
}
