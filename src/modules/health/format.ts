import { formatDecimal } from '@/core/i18n/format';

// Keeps "00:40" left-to-right inside Arabic text.
const LRM = '\u200e';

/** Minutes after 18:00 → "00:40". */
export function clockFrom18(minutesAfter18: number): string {
  const total = Math.round(minutesAfter18) + 18 * 60;
  const h = Math.floor(total / 60) % 24;
  return `${LRM}${String(h).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** 75 → "75.0", 74.55 → "74.55": as precise as scales are. */
export function formatKg(kg: number): string {
  return formatDecimal(kg, 1, 2);
}
