import type { IsoDate } from '@/core/dates';

/** One line of a report section, already formatted (reports are stored as shown). */
export interface ReportItem {
  label: string;
  value: string;
  detail?: string;
  tone?: 'success' | 'warning' | 'neutral';
}

/** A line of the weekly review; lower `order` shows first. */
export interface WeeklyItem extends ReportItem {
  order: number;
  /** Shown in the review, left out of its notification, which has room for a few lines. */
  quiet?: boolean;
}

/** A module's part of the monthly report. */
export interface ReportSection {
  id: string;
  title: string;
  icon: string;
  items: ReportItem[];
  /** Short highlighted lists, e.g. new records or plateaus. */
  lists?: { title: string; entries: string[] }[];
}

export interface MonthlyReport {
  /** 'YYYY-MM'. */
  month: string;
  from: IsoDate;
  to: IsoDate;
  /** False for the current month generated before it ended. */
  complete: boolean;
  sections: ReportSection[];
  createdAt: string;
}
