import { useLocalSearchParams } from 'expo-router';

import { isIsoDate } from '@/core/dates';
import { MeasurementScreen } from '@/modules/health/screens/measurement-screen';

/** /measurement for a new one, /measurement?date=2026-10-17 to edit that day. */
export default function MeasurementRoute() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  return <MeasurementScreen initialDate={date && isIsoDate(date) ? date : undefined} />;
}
