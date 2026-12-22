import { addDays, type IsoDate } from '@/core/dates';
import { notifyTablesChanged } from '@/core/db/events';
import type { Db } from '@/core/db/types';
import { getActiveModules } from '@/core/modules/active-modules';
import { isShown, loadFeatures } from '@/core/settings/core-settings';

import type { MonthlyReport } from './types';

export const MONTHLY_REPORTS = 'monthly_reports';

/** First and last day of a 'YYYY-MM' month. */
export function monthRange(month: string): { from: IsoDate; to: IsoDate } {
  const from = `${month}-01`;
  const [year = 0, m = 1] = month.split('-').map(Number);
  const next = m === 12 ? `${year + 1}-01-01` : `${year}-${String(m + 1).padStart(2, '0')}-01`;
  return { from, to: addDays(next, -1) };
}

export const monthOfDate = (date: IsoDate) => date.slice(0, 7);

export function previousMonth(date: IsoDate): string {
  return monthOfDate(addDays(`${monthOfDate(date)}-01`, -1));
}

/** Builds a report from every module's section; the current month is cut at `today`. */
export async function generateReport(db: Db, month: string, today: IsoDate, now: Date = new Date()): Promise<MonthlyReport> {
  const range = monthRange(month);
  const to = range.to < today ? range.to : today;
  const features = await loadFeatures(db);
  const sections = await Promise.all(
    getActiveModules()
      .filter((m) => isShown(m, features))
      .map((m) => m.monthlyReport?.(db, range.from, to) ?? null),
  );
  return {
    month,
    from: range.from,
    to,
    complete: range.to < today,
    sections: sections.filter((s) => s !== null),
    createdAt: now.toISOString(),
  };
}

export async function saveReport(db: Db, report: MonthlyReport): Promise<void> {
  await db.run(
    `INSERT INTO ${MONTHLY_REPORTS} (month, data_json, created_at) VALUES (?, ?, ?)
     ON CONFLICT(month) DO UPDATE SET data_json = excluded.data_json, created_at = excluded.created_at`,
    [report.month, JSON.stringify(report), report.createdAt],
  );
  notifyTablesChanged(MONTHLY_REPORTS);
}

export async function getReport(db: Db, month: string): Promise<MonthlyReport | null> {
  const row = await db.first<{ data_json: string }>(`SELECT data_json FROM ${MONTHLY_REPORTS} WHERE month = ?`, [month]);
  return row ? (JSON.parse(row.data_json) as MonthlyReport) : null;
}

/** Saved reports, newest first. */
export async function listReports(db: Db): Promise<MonthlyReport[]> {
  const rows = await db.all<{ data_json: string }>(`SELECT data_json FROM ${MONTHLY_REPORTS} ORDER BY month DESC`);
  return rows.map((r) => JSON.parse(r.data_json) as MonthlyReport);
}

/**
 * At the first app run of a new month: writes last month's final report,
 * unless it exists already (complete) or there was nothing to report.
 */
export async function ensureLastMonthReport(db: Db, today: IsoDate, now: Date = new Date()): Promise<MonthlyReport | null> {
  const month = previousMonth(today);
  const existing = await getReport(db, month);
  if (existing?.complete) return null;
  const report = await generateReport(db, month, today, now);
  if (report.sections.length === 0) return null;
  await saveReport(db, report);
  return report;
}
