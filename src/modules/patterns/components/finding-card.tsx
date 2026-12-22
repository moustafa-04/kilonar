import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useDb } from '@/core/db/db-provider';
import { formatDecimal, formatShortDate } from '@/core/i18n/format';
import type { MetricDef } from '@/core/modules/types';
import { Card } from '@/core/ui/card';
import { Pill, type PillTone } from '@/core/ui/pill';
import { AppText } from '@/core/ui/text';
import { radius, spacing, useTheme } from '@/core/ui/theme';

import { renderFinding } from '../render';
import { type FindingStatus, saveVote, type StoredFinding, type Vote } from '../repo';
import { patternText as t } from '../strings';

import { GroupBars } from './group-bars';

const STATUS_TONES: Record<FindingStatus, PillTone> = {
  new: 'success',
  stronger: 'success',
  weaker: 'warning',
  repeat: 'neutral',
};
const VOTES: readonly Vote[] = ['useful', 'known', 'wrong'];

/** One discovery: the sentence, its sample, a small chart, 👍/🤷/👎 and the numbers behind it. */
export function FindingCard({ finding, defs }: { finding: StoredFinding; defs: ReadonlyMap<string, MetricDef> }) {
  const db = useDb();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const rendered = renderFinding(finding, defs);
  if (!rendered) return null;

  const vote = (v: Vote) => void saveVote(db, finding.similarity, finding.vote === v ? null : v);

  return (
    <Card
      title={t.areas[finding.area]}
      icon="lightbulb-on-outline"
      accent="primary"
      right={<Pill label={t.status[finding.status]} tone={STATUS_TONES[finding.status]} />}>
      <AppText>{rendered.sentence}</AppText>
      <AppText variant="caption" color="textMuted">
        {rendered.basis}
      </AppText>
      <GroupBars bars={rendered.bars} def={rendered.unitDef} relative={rendered.relative} />

      <View style={styles.votes}>
        {VOTES.map((v) => {
          const selected = finding.vote === v;
          return (
            <Pressable
              key={v}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => vote(v)}
              style={({ pressed }) => [
                styles.vote,
                { backgroundColor: selected ? colors.surfaceRaised : colors.surfaceMuted, borderColor: selected ? colors.primary : 'transparent' },
                pressed && { opacity: 0.7 },
              ]}>
              <AppText variant="caption" color={selected ? 'text' : 'textMuted'}>
                {t.votes[v]}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <Pressable accessibilityRole="button" onPress={() => setOpen(!open)}>
        <AppText variant="label" color="primary">
          {open ? t.hideDetails : t.details}
        </AppText>
      </Pressable>
      {open ? (
        <View style={styles.details}>
          <AppText variant="caption" color="textMuted">
            {t.detail.period(formatShortDate(finding.from), formatShortDate(finding.to))}
          </AppText>
          <AppText variant="caption" color="textMuted">
            {t.detail.stats(formatDecimal(finding.q, 2, 3), formatDecimal(finding.effect, 2, 2))}
          </AppText>
          {rendered.relative ? (
            <AppText variant="caption" color="textMuted">
              {t.detail.relative}
            </AppText>
          ) : null}
          <AppText variant="caption" color="textMuted">
            {t.disclaimer}
          </AppText>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  votes: { flexDirection: 'row', gap: spacing.sm },
  vote: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  details: { gap: 2 },
});
