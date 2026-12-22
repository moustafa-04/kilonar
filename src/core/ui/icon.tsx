import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';

import { isRtl } from '@/core/i18n/language';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color: string }) {
  return <MaterialCommunityIcons name={name} size={size} color={color} />;
}

/** The "go back" chevron: points right in RTL. */
export const backChevron: IconName = isRtl ? 'chevron-right' : 'chevron-left';

/** The "go forward" chevron: points left in RTL. */
export const forwardChevron: IconName = isRtl ? 'chevron-left' : 'chevron-right';
