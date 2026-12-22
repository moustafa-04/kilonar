import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDays, formatNumber, formatShortDate } from '@/core/i18n/format';
import { Callout } from '@/core/ui/callout';
import { Card } from '@/core/ui/card';
import { Fold } from '@/core/ui/fold';
import { ProgressBar } from '@/core/ui/progress-bar';
import { AppText } from '@/core/ui/text';
import { type ColorName, spacing } from '@/core/ui/theme';

import { exerciseLabel } from '../catalog';
import { loadJointRadar } from '../joint-load-overview';
import type { JointStatus, LoadZone } from '../logic/joint-load';
import { gymText } from '../strings';
import { GYM_SETS, GYM_WORKOUTS } from '../tables';

const t = gymText.joints;
const ZONE_COLORS: Record<LoadZone, ColorName> = { safe: 'success', moderate: 'warning', high: 'danger' };
const pct = (value: number) => `${formatNumber(Math.min(100, value), 0)}%`;

/** Workout section: the hidden load on the lower back, shoulders, elbows and knees; tap for what caused it. */
export function JointLoadCard() {
  const date = today();
  const { data } = useDbQuery([GYM_SETS, GYM_WORKOUTS], (db) => loadJointRadar(db, date), date);
  if (!data) return null;

  if (!data.ok) {
    return (
      <Card title={t.title} icon="human-handsdown" accent="energy">
        <AppText color="textMuted">{data.needDays > 0 ? t.needDays(formatDays(data.needDays)) : t.needSessions(data.needSessions)}</AppText>
      </Card>
    );
  }

  // The most strained joint decides the advice.
  const worst = [...data.joints].sort((a, b) => b.pct - a.pct)[0];
  const note = data.lastTrained ? `${t.basis} ${t.until(formatShortDate(data.lastTrained))}` : t.basis;
  return (
    <Card title={t.title} icon="human-handsdown" accent="energy" note={note}>
      {worst && worst.zone !== 'safe' ? (
        <Callout label={`${t.names[worst.joint]}: ${t.zones[worst.zone]}`} tone={ZONE_COLORS[worst.zone]}>
          {worst.zone === 'high' ? t.lighter[worst.joint] : t.moderateAdvice}
        </Callout>
      ) : null}
      <View style={styles.body}>
        {data.joints.map((j) => (
          <JointRow key={j.joint} status={j} />
        ))}
      </View>
      <Fold label={t.sourcesTitle}>
        <View style={styles.body}>
          {data.sources.length === 0 ? <AppText color="textMuted">{t.noSources}</AppText> : null}
          {data.sources.map((s) => (
            <View key={s.exercise} style={styles.line}>
              <AppText style={styles.flex} numberOfLines={1}>
                {exerciseLabel(s.exercise)}
              </AppText>
              <AppText variant="caption" color="textMuted">
                {t.names[s.joint]}
              </AppText>
              <AppText variant="label">+{pct(s.pct)}</AppText>
            </View>
          ))}
        </View>
      </Fold>
    </Card>
  );
}

function JointRow({ status }: { status: JointStatus }) {
  const color = ZONE_COLORS[status.zone];
  return (
    <View style={styles.row}>
      <View style={styles.line}>
        <AppText style={styles.flex}>{t.names[status.joint]}</AppText>
        <AppText variant="label" color={color}>
          {pct(status.pct)}
        </AppText>
      </View>
      <ProgressBar value={status.pct} max={100} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: spacing.sm },
  row: { gap: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
