import { Children, type ReactNode } from 'react';
import { StyleSheet, Text, type TextProps } from 'react-native';

import { inAppDirection } from '../i18n/direction';

import { type ColorName, fonts, useTheme } from './theme';

export type TextVariant = 'hero' | 'display' | 'title' | 'heading' | 'cardTitle' | 'body' | 'label' | 'caption' | 'overline';

export type AppTextProps = TextProps & {
  variant?: TextVariant;
  color?: ColorName;
};

/** Plain text read as one line in the app's direction, whatever it opens with; nested elements are left alone. */
function content(children: ReactNode): ReactNode {
  const parts = Children.toArray(children);
  return parts.every((p) => typeof p === 'string' || typeof p === 'number') ? inAppDirection(parts.join('')) : children;
}

/**
 * All text in the app. Text sits where the layout starts (right in Arabic,
 * left in English) by itself, and `textAlign: 'end'` puts it on the other
 * side; `writingDirection` does nothing on Android.
 */
export function AppText({ variant = 'body', color = 'text', style, children, ...rest }: AppTextProps) {
  const { colors } = useTheme();
  return (
    <Text style={[styles[variant], { color: colors[color] }, style]} {...rest}>
      {content(children)}
    </Text>
  );
}

// Weights come from the font family (Android ignores fontWeight with custom fonts).
// Arabic glyphs need more line height than Latin text.
const styles = StyleSheet.create({
  hero: { fontFamily: fonts.display, fontSize: 60, lineHeight: 76 },
  display: { fontFamily: fonts.display, fontSize: 44, lineHeight: 58 },
  title: { fontFamily: fonts.display, fontSize: 27, lineHeight: 42 },
  heading: { fontFamily: fonts.displaySemi, fontSize: 19, lineHeight: 30 },
  cardTitle: { fontFamily: fonts.displaySemi, fontSize: 16, lineHeight: 26 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 26 },
  label: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 22 },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 20 },
  overline: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 18, letterSpacing: 0.5 },
});
