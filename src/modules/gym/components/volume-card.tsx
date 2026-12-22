import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatDecimal, formatShortDate, formatSigned, listText } from '@/core/i18n/format';
import { Callout } from '@/core/ui/callout';
import { Card } from '@/core/ui/card';
import { Fold } from '@/core/ui/fold';
import { Segmented } from '@/core/ui/segmented';
import { AppText } from '@/core/ui/text';
import { type ColorName, radius, spacing, useTheme } from '@/core/ui/theme';

import { exerciseLabel } from '../catalog';
import type { GymOverview } from '../gym-overview';
import { LANDMARK_SCALE, LANDMARKS, type MuscleVolume, volumeSummary, type VolumeZone } from '../logic/landmarks';
import { gymText } from '../strings';

type Period = 'week' | 'month';

const ZONE_COLORS: Record<VolumeZone, ColorName> = {
  maintenance: 'steps',
  mev: 'primary',
  mav: 'success',
  over: 'danger',
};

/** The four zones along the bar, each as wide as its range of sets. */
const SEGMENTS: readonly { zone: VolumeZone; from: number; to: number }[] = [
  { zone: 'maintenance', from: 0, to: LANDMARKS.mev },
  { zone: 'mev', from: LANDMARKS.mev, to: LANDMARKS.mav },
  { zone: 'mav', from: LANDMARKS.mav, to: LANDMARKS.mrv },
  { zone: 'over', from: LANDMARKS.mrv, to: LANDMARK_SCALE },
];

/** Before a full week, or a full month, is logged, the gaps only show how new the log is. */
const WEEK_DAYS = 7;
const MONTH_DAYS = 28;

const sets = (n: number) => formatDecimal(n, 0, 1);

/** Weekly sets per muscle against MEV / MAV / MRV, with fractional sets for the muscles that help. */
export function VolumeCard({ overview }: { overview: GymOverview }) {
  const t = gymText.volume;
  const [period, setPeriod] = useState<Period>('week');
  const radar = overview.volume[period];
  const summary = volumeSummary(radar);
  // Gaps are judged over 4 weeks whatever the view: one week off shouldn't call a muscle untrained.
  const untrained = overview.loggedDays >= MONTH_DAYS ? volumeSummary(overview.volume.month).untrained : [];

  return (
    <Card title={t.title} icon="radar" note={t.hint}>
      <Segmented
        options={(['week', 'month'] as const).map((value) => ({ value, label: t.periods[value] }))}
        value={period}
        onChange={setPeriod}
      />
      <AppText variant="caption" color="textMuted">
        {listText([
          t.range(formatShortDate(radar.from), formatShortDate(radar.to)),
          radar.lastTrained && radar.lastTrained < radar.to ? t.lastTrained(formatShortDate(radar.lastTrained)) : null,
        ])}
      </AppText>
      {summary.empty ? (
        <AppText color="textMuted">{t.empty}</AppText>
      ) : (
        <>
          <View>
            {radar.muscles.map((m) => (
              <MuscleRow key={m.muscle} volume={m} />
            ))}
          </View>
          <Legend />
          <Callout>
            {overview.loggedDays < WEEK_DAYS
              ? t.firstWeek
              : t.summary(
                  summary.inMav.length,
                  summary.over.map((m) => `${gymText.muscles[m.muscle]} (${sets(m.sets)})`),
                  summary.short.map((s) => `${gymText.muscles[s.muscle]} ${formatSigned(s.toMev)}`),
                )}
          </Callout>
          {untrained.length > 0 ? (
            <AppText variant="caption" color="danger">
              {t.untrained(listText(untrained.map((m) => gymText.muscles[m])))}
            </AppText>
          ) : null}
          {radar.unmapped.length > 0 ? (
            <AppText variant="caption" color="warning">
              {t.unmapped(listText(radar.unmapped.map(exerciseLabel)))}
            </AppText>
          ) : null}
          <Fold label={t.splitTitle}>
            {radar.muscles.map((m) => {
              const detail = splitText(m);
              return detail ? (
                <View key={m.muscle} style={styles.split}>
                  <AppText variant="caption" style={styles.flex}>
                    {gymText.muscles[m.muscle]}
                  </AppText>
                  <AppText variant="caption" color="textMuted">
                    {detail}
                  </AppText>
                </View>
              ) : null;
            })}
          </Fold>
        </>
      )}
    </Card>
  );
}

/** How many of a muscle's sets were its own, and how many it only helped in; null when all were its own. */
function splitText(volume: MuscleVolume): string | null {
  const t = gymText.volume;
  if (volume.helper === 0) return null;
  return volume.direct === 0 ? t.helperOnly : t.split(sets(volume.direct), sets(volume.helper));
}

/** One line a muscle: name, bar, sets. The bar's color says which zone; the legend under them names it. */
function MuscleRow({ volume }: { volume: MuscleVolume }) {
  return (
    <View
      accessible
      accessibilityLabel={listText([gymText.muscles[volume.muscle], sets(volume.sets), gymText.volume.zones[volume.zone]])}
      style={styles.row}>
      <AppText variant="caption" numberOfLines={1} style={styles.name}>
        {gymText.muscles[volume.muscle]}
      </AppText>
      <View style={styles.flex}>
        <SegmentedBar value={volume.sets} />
      </View>
      <AppText variant="label" style={styles.count}>
        {sets(volume.sets)}
      </AppText>
    </View>
  );
}

function Legend() {
  const { colors } = useTheme();
  const t = gymText.volume;
  return (
    <View style={styles.legend}>
      {SEGMENTS.map(({ zone }) => (
        <View key={zone} style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: colors[ZONE_COLORS[zone]] }]} />
          <AppText variant="caption" color="textMuted">
            {`${t.zones[zone]} ${t.ranges[zone]}`}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** Each zone filled in its own color up to `value`, so the bar shows how far into which zone. */
function SegmentedBar({ value }: { value: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.bar}>
      {SEGMENTS.map((s) => {
        const fill = Math.min(1, Math.max(0, (value - s.from) / (s.to - s.from)));
        return (
          <View key={s.zone} style={[styles.segment, { flex: s.to - s.from, backgroundColor: colors.track }]}>
            <View style={[styles.fill, { width: `${fill * 100}%`, backgroundColor: colors[ZONE_COLORS[s.zone]] }]} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, height: 32 },
  name: { width: 96 },
  count: { width: 34, textAlign: 'end' },
  split: { flexDirection: 'row', gap: spacing.md },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  swatch: { width: 12, height: 8, borderRadius: 3 },
  bar: { flexDirection: 'row', gap: 3 },
  segment: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});
