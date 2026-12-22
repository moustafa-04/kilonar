import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { addDays, daysBetween, monthOf, today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDays, formatDecimal, formatNumber, formatShortDate, formatSigned } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Button } from '@/core/ui/button';
import { Card } from '@/core/ui/card';
import { LineChart } from '@/core/ui/charts/line-chart';
import { forwardChevron, Icon } from '@/core/ui/icon';
import { LongList } from '@/core/ui/long-list';
import { Stat } from '@/core/ui/stat';
import { AppText } from '@/core/ui/text';
import { radius, spacing, useTheme } from '@/core/ui/theme';

import { loadMeasurementOverview, type MeasurementOverview } from '../measurement-overview';
import { healthText } from '../strings';
import { DAILY_LOG, MEASUREMENTS, PROGRAMS } from '../tables';
import { fieldsFor, type Measurement, type MeasurementField } from '../types';

const t = healthText.measurements;

const cm = (value: number) => `${formatDecimal(value, 1, 1)} ${t.cm}`;

const openMeasurement = (date?: string) =>
  router.push(date ? { pathname: '/measurement', params: { date } } : '/measurement');

function useMeasurements(): MeasurementOverview | undefined {
  const date = today();
  const { data } = useDbQuery(
    [MEASUREMENTS, DAILY_LOG, PROGRAMS, SETTINGS_TABLE],
    (db) => loadMeasurementOverview(db, date),
    date,
  );
  return data;
}

/** Tape section, first: the button for a new one, then every part's latest number and its change; the older ones under it. */
export function MeasurementsCard() {
  const { colors } = useTheme();
  const data = useMeasurements();
  if (!data) return null;
  const { latest, previous, daysUntilDue } = data;
  const due = latest !== null && (daysUntilDue === null || daysUntilDue <= 0);
  const older = data.measurements.filter((m) => m.date !== latest?.date);

  return (
    <>
      <Card lead>
        <Button label={t.add} icon="plus" onPress={() => openMeasurement()} />
        <AppText variant="caption" color={due ? 'warning' : 'textMuted'} style={styles.due}>
          {latest === null ? t.empty[data.sex] : due ? t.dueBody : t.nextIn(formatDays(daysUntilDue ?? 0))}
        </AppText>
        {latest ? (
          <View style={styles.grid}>
            {fieldsFor(data.sex).map((field) => (
              <Part key={field} field={field} latest={latest} previous={previous} />
            ))}
          </View>
        ) : null}
        {latest ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => openMeasurement(latest.date)}
            style={({ pressed }) => [styles.latest, pressed && { opacity: 0.7 }]}>
            <AppText variant="caption" color="textMuted">
              {previous ? t.latestAgainst(formatShortDate(latest.date), formatShortDate(previous.date)) : t.latest(formatShortDate(latest.date))}
            </AppText>
            <Icon name="pencil" size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </Card>
      {older.length > 0 ? (
        <Card title={t.history} icon="history" accent="tape">
          <LongList items={older} limit={3}>
            {(m, i) => (
              <View key={m.date} style={i > 0 && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }}>
                <HistoryRow measurement={m} bodyFatPct={data.bodyFat.find((b) => b.date === m.date)?.pct ?? null} />
              </View>
            )}
          </LongList>
        </Card>
      ) : null}
    </>
  );
}

/** One body part: its number big, the change since the time before. A part that wasn't measured is left out. */
function Part({ field, latest, previous }: { field: MeasurementField; latest: Measurement; previous: Measurement | null }) {
  const { colors } = useTheme();
  const value = latest[field] ?? null;
  if (value === null) return null;
  const before = previous?.[field] ?? null;
  return (
    <View style={[styles.part, { backgroundColor: colors.surface }]}>
      <AppText variant="caption" color="textMuted">
        {t.fields[field]}
      </AppText>
      <AppText variant="title">{formatDecimal(value, 0, 1)}</AppText>
      <AppText variant="caption" color="textMuted">
        {before === null ? t.cm : value === before ? t.same : formatSigned(value - before, 1)}
      </AppText>
    </View>
  );
}

function HistoryRow({ measurement: m, bodyFatPct }: { measurement: Measurement; bodyFatPct: number | null }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => openMeasurement(m.date)}
      style={({ pressed }) => [styles.historyRow, pressed && { backgroundColor: colors.surfaceMuted }]}>
      <AppText style={styles.flex}>{formatShortDate(m.date)}</AppText>
      {m.waistCm !== null ? (
        <AppText color="textMuted">
          {t.fields.waistCm} {cm(m.waistCm)}
          {m.waistState === 'bloated' ? ` (${t.waistState.bloated})` : ''}
        </AppText>
      ) : null}
      {bodyFatPct !== null ? <AppText color="textMuted">{formatNumber(bodyFatPct, 1)}%</AppText> : null}
      <Icon name={forwardChevron} size={20} color={colors.textMuted} />
    </Pressable>
  );
}

/** Tape section: body fat from the tape, and its line over time. */
export function BodyFatCard() {
  const { colors } = useTheme();
  const b = healthText.bodyFat;
  const data = useMeasurements();
  if (!data?.latest) return null;
  const [latest, before] = data.bodyFat;

  if (!latest) {
    return (
      <Card title={b.title} icon="percent-outline" accent="tape">
        <AppText color="textMuted">{b.needs[data.sex]}</AppText>
      </Card>
    );
  }

  const oldestFirst = [...data.bodyFat].reverse();
  const firstDate = oldestFirst[0]?.date ?? latest.date;
  const points = oldestFirst.map((p) => ({ x: daysBetween(firstDate, p.date), y: p.pct }));

  return (
    <Card title={b.title} icon="percent-outline" accent="tape" note={b.method[data.sex]} right={<AppText variant="heading">{formatNumber(latest.pct, 1)}%</AppText>}>
      {before ? (
        <AppText variant="caption" color="textMuted">
          {b.since(`${formatSigned(latest.pct - before.pct, 1)}%`, formatShortDate(before.date))}
        </AppText>
      ) : null}
      {points.length > 1 ? (
        <LineChart
          height={140}
          lines={[{ points, color: colors.tape }]}
          dots={{ points, color: colors.tape }}
          formatX={(x) => {
            const { day, month } = monthOf(addDays(firstDate, x));
            return `${day}/${month}`;
          }}
          formatY={(y) => `${formatDecimal(y, 0, 1)}%`}
        />
      ) : null}
    </Card>
  );
}

/** Tape section: is the weight going to the waist? */
export function CompositionCard() {
  const c = healthText.composition;
  const data = useMeasurements();
  if (!data?.latest) return null;
  const check = data.composition;
  const max = formatDecimal(data.waistMaxCmPerMonth, 1, 2);

  return (
    <Card title={c.title} icon="human-male-height-variant" accent="tape">
      {check ? (
        <>
          <View style={styles.stats}>
            <Stat
              label={c.waist}
              value={`${formatSigned(check.waistChangeCm, 1)} ${t.cm}`}
              detail={`${formatSigned(check.waistCmPerMonth, 2)} ${c.perMonth}`}
            />
            <Stat
              label={c.weight}
              value={check.weightChangeKg === null ? '—' : `${formatSigned(check.weightChangeKg, 2)} ${healthText.kg}`}
            />
          </View>
          {check.warn ? (
            <AppText color="warning">{c.warn(max)}</AppText>
          ) : check.unconfirmed ? (
            <AppText color="warning">{c.unconfirmed}</AppText>
          ) : data.isBulk ? (
            <AppText color="success">{c.ok(max)}</AppText>
          ) : null}
          <AppText variant="caption" color="textMuted">
            {c.period(formatDays(check.days), formatShortDate(check.startDate), formatShortDate(check.endDate))}
          </AppText>
        </>
      ) : (
        <AppText color="textMuted">{c.needMore}</AppText>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  due: { textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  part: { flexGrow: 1, flexBasis: '30%', borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  latest: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 40 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  stats: { flexDirection: 'row', gap: spacing.lg },
});
