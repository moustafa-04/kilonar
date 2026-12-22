import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatDecimal, formatInteger, listText } from '@/core/i18n/format';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';
import { Card } from '@/core/ui/card';
import { Icon } from '@/core/ui/icon';
import { Ring } from '@/core/ui/ring';
import { AppText } from '@/core/ui/text';
import { type ColorName, radius, spacing, useTheme } from '@/core/ui/theme';

import { loadCleanEating } from '../clean-eating-overview';
import { type CleanScore, type CleanZone, type PartStatus, zoneOf } from '../logic/clean-score';
import { healthText } from '../strings';
import { DAILY_LOG, FOOD_ENTRIES } from '../tables';

const t = healthText.cleanEating;
const ZONE_COLORS: Record<CleanZone, ColorName> = { clean: 'success', watch: 'warning', dirty: 'danger' };
const STATUS_COLORS: Record<PartStatus, ColorName> = { ok: 'success', warning: 'warning', missing: 'textMuted' };
const STATUS_ICONS = { ok: 'check-circle', warning: 'alert-circle', missing: 'help-circle-outline' } as const;

function Badge({ label, value, status }: { label: string; value: string; status: PartStatus }) {
  const { colors } = useTheme();
  const color = STATUS_COLORS[status];
  return (
    <View style={[styles.badge, { backgroundColor: colors.surfaceMuted }]}>
      <View style={styles.badgeHead}>
        <Icon name={STATUS_ICONS[status]} size={14} color={colors[color]} />
        <AppText variant="caption" color={color}>
          {label}
        </AppText>
      </View>
      <AppText variant="caption" color="textMuted">
        {value}
      </AppText>
    </View>
  );
}

const g = (value: number | null) => (value === null ? t.noData : `${formatDecimal(value, 0, 1)} ${healthText.nutrition.grams}`);

function Badges({ score: s }: { score: CleanScore }) {
  const fats =
    s.fats.status === 'missing'
      ? t.noData
      : t.fatsValue(g(s.fats.satFatG), formatInteger(s.fats.satFatLimitG), s.fats.transFatG === null ? null : g(s.fats.transFatG));
  return (
    <View style={styles.badges}>
      <Badge label={t.parts.fats} value={fats} status={s.fats.status} />
      <Badge
        label={t.parts.sodium}
        value={s.sodium.mg === null ? t.noData : `${formatDecimal(s.sodium.mg / 1000, 1, 1)} ${healthText.nutrition.grams}`}
        status={s.sodium.status}
      />
      <Badge
        label={t.parts.sugar}
        value={s.sugar.g === null ? t.noData : s.sugar.processedG > 0 ? t.sugarValue(g(s.sugar.g), g(s.sugar.processedG)) : g(s.sugar.g)}
        status={s.sugar.status}
      />
      <Badge label={t.parts.fiber} value={g(s.fiber.g)} status={s.fiber.status} />
    </View>
  );
}

/** Food tab: how clean today's calories are (the 80/20 rule), and what pulled it down. */
export function CleanEatingCard() {
  const { colors } = useTheme();
  const date = today();
  const { data } = useDbQuery([FOOD_ENTRIES, DAILY_LOG, SETTINGS_TABLE], (db) => loadCleanEating(db, date), date);
  if (!data || data.byHand) return null;

  if (!data.today) {
    return (
      <Card title={t.title} icon="leaf" accent="success">
        <AppText color="textMuted">{t.empty}</AppText>
      </Card>
    );
  }

  const { score } = data.today;
  const zone = zoneOf(score);
  const color = ZONE_COLORS[zone];
  const share = data.totalKcal > 0 ? (data.cleanKcal / data.totalKcal) * 100 : 0;
  return (
    <Card title={t.title} icon="leaf" accent="success" note={t.basis}>
      <View style={styles.hero}>
        <Ring progress={score / 100} color={colors[color]} size={104} stroke={9}>
          <AppText variant="heading">{`${score}%`}</AppText>
          <AppText variant="caption" color="textMuted">
            {t.soFar}
          </AppText>
        </Ring>
        <View style={styles.flex}>
          <AppText variant="label" color={color}>
            {t.zones[zone]}
          </AppText>
          <AppText variant="caption" color="textMuted">
            {t.cleanKcal(formatInteger(share), formatInteger(data.cleanKcal), formatInteger(data.totalKcal))}
          </AppText>
          {data.yesterday !== null ? (
            <AppText variant="caption" color="textMuted">
              {t.week(data.yesterday, data.cleanDays, data.days)}
            </AppText>
          ) : null}
        </View>
      </View>
      <Badges score={data.today} />
      {data.flagged.length > 0 ? (
        <AppText variant="caption" color="textMuted">
          {t.flagged(listText(data.flagged.map((f) => t.flag(f.name, formatInteger(f.kcal), listText(f.flags.map((x) => t.flags[x]))))))}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  flex: { flex: 1, gap: spacing.xs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  badge: { flexGrow: 1, flexBasis: '45%', borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 2 },
  badgeHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
