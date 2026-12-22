import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { today } from '@/core/dates';
import { useDbQuery } from '@/core/db/use-db-query';
import { formatInteger, formatNumber, listText } from '@/core/i18n/format';
import { Callout } from '@/core/ui/callout';
import { Card } from '@/core/ui/card';
import { LongList } from '@/core/ui/long-list';
import { ProgressBar } from '@/core/ui/progress-bar';
import { Segmented } from '@/core/ui/segmented';
import { AppText } from '@/core/ui/text';
import { type ColorName, spacing } from '@/core/ui/theme';

import { type FoodParetoOverview, loadFoodPareto, type ParetoPeriod } from '../food-pareto-overview';
import { fatCut, type ParetoKind, type ParetoRow, paretoRanking, topThreeShare } from '../logic/food-pareto';
import { healthText } from '../strings';
import { FOOD_ENTRIES } from '../tables';

const t = healthText.foodPareto;

const KIND_COLORS: Record<ParetoKind, ColorName> = { fat: 'energy', protein: 'success', kcal: 'primary' };
const percent = (share: number) => formatNumber(share * 100, 0);

/** Reports: which foods the fat, the protein and the calories of the last week or two came from (80/20). */
export function FoodParetoCard() {
  const date = today();
  const [days, setDays] = useState<ParetoPeriod>(7);
  const [kind, setKind] = useState<ParetoKind>('fat');
  const { data } = useDbQuery([FOOD_ENTRIES], (db) => loadFoodPareto(db, date, days), `${date}|${days}`);
  if (!data) return null;

  const rows = paretoRanking(data.foods, data.period, kind);
  return (
    <Card title={t.title} icon="filter-variant" accent="energy">
      <Segmented
        options={([7, 14] as const).map((value) => ({ value: String(value), label: t.periods[value] }))}
        value={String(days)}
        onChange={(value) => setDays(Number(value) as ParetoPeriod)}
      />
      <Segmented options={(['fat', 'protein', 'kcal'] as const).map((value) => ({ value, label: t.kinds[value] }))} value={kind} onChange={setKind} />
      {data.foods.length === 0 ? (
        <AppText color="textMuted">{t.empty}</AppText>
      ) : rows.length === 0 ? (
        <AppText color="textMuted">{t.none[kind]}</AppText>
      ) : (
        <>
          <AppText variant="caption" color="textMuted">
            {t.hint[kind]}
          </AppText>
          <Insight data={data} rows={rows} kind={kind} days={days} />
          <LongList key={kind} items={rows} limit={5}>
            {(row, i) => <FoodRow key={row.name} rank={i + 1} row={row} kind={kind} />}
          </LongList>
        </>
      )}
    </Card>
  );
}

function FoodRow({ rank, row, kind }: { rank: number; row: ParetoRow; kind: ParetoKind }) {
  const amount = kind === 'kcal' ? `${formatInteger(row.amount)} ${healthText.nutrition.kcal}` : `${formatNumber(row.amount, 0)} ${healthText.nutrition.grams}`;
  return (
    <View style={styles.row}>
      <View style={styles.label}>
        <AppText variant="label" color="textMuted">
          {rank}
        </AppText>
        <AppText style={styles.flex} numberOfLines={1}>
          {row.name}
        </AppText>
        <AppText variant="label">{kind === 'protein' ? t.per100(formatNumber(row.proteinPer100Kcal, 1)) : `${percent(row.share)}%`}</AppText>
      </View>
      <ProgressBar value={kind === 'protein' ? row.proteinPer100Kcal : row.share} max={kind === 'protein' ? 25 : 1} color={KIND_COLORS[kind]} />
      <AppText variant="caption" color="textMuted">
        {listText([amount, kind === 'protein' ? t.shareOfProtein(percent(row.share)) : null, t.times(row.count)])}
      </AppText>
    </View>
  );
}

/** The one sentence over the list: how concentrated it is, and what a smaller portion of the top food would save. */
function Insight({ data, rows, kind, days }: { data: FoodParetoOverview; rows: ParetoRow[]; kind: ParetoKind; days: ParetoPeriod }) {
  const first = rows[0];
  if (!first) return null;
  let text: string;
  if (kind === 'fat') {
    const cut = fatCut(first, data.period.days);
    text = t.insight.fat(percent(topThreeShare(rows)), t.periodIn[days], cut ? { name: cut.name, fat: formatNumber(cut.fatGPerWeek, 0), carbs: formatNumber(cut.carbsGPerWeek, 0) } : null);
  } else if (kind === 'kcal') {
    text = t.insight.kcal(percent(topThreeShare(rows)), t.periodIn[days]);
  } else {
    text = t.insight.protein(first.name, formatNumber(first.proteinPer100Kcal, 1), percent(first.share));
  }
  return <Callout>{text}</Callout>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { gap: spacing.xs, paddingVertical: spacing.xs + 2 },
  label: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
