import type { IsoDate } from '@/core/dates';
import type { Db } from '@/core/db/types';
import { formatNumber } from '@/core/i18n/format';
import type { BriefItem, BriefSource } from '@/core/modules/types';
import { SETTINGS_TABLE } from '@/core/settings/define-settings';

import { exerciseLabel } from './catalog';
import { loadJointRadar } from './joint-load-overview';
import { plateauWhy } from './logic/plateau-sniper';
import { loadPlateauSniper } from './plateau-sniper-overview';
import { gymText } from './strings';
import { GYM_SETS, GYM_WORKOUTS } from './tables';

const t = gymText.brief;

async function loadItems(db: Db, date: IsoDate): Promise<BriefItem[]> {
  const [joints, sniper] = await Promise.all([loadJointRadar(db, date), loadPlateauSniper(db, date)]);
  const items: BriefItem[] = [];

  const worst = joints.ok ? [...joints.joints].sort((a, b) => b.pct - a.pct)[0] : undefined;
  if (worst && worst.zone !== 'safe') {
    items.push({
      id: 'gym.joints',
      priority: worst.zone === 'high' ? 90 : 55,
      tone: worst.zone === 'high' ? 'danger' : 'warning',
      icon: 'human-handsdown',
      text: t.joint(gymText.joints.names[worst.joint], formatNumber(Math.min(100, worst.pct), 0), worst.zone === 'high'),
      section: 'gym.workout',
    });
  }

  const first = sniper.plateaus[0];
  if (first) {
    items.push({
      id: 'gym.plateau',
      priority: first.diagnosis.kind === 'fuel' ? 45 : 40,
      tone: first.diagnosis.kind === 'fuel' ? 'warning' : 'neutral',
      icon: 'crosshairs-gps',
      text: t.plateau(exerciseLabel(first.plateau.exercise), first.plateau.stalled, sniper.plateaus.length, plateauWhy(first.diagnosis)),
      section: 'gym.strength',
    });
  }
  return items;
}

export const gymBrief: BriefSource = { tables: [GYM_SETS, GYM_WORKOUTS, SETTINGS_TABLE], load: loadItems };
