import { useState } from 'react';
import { View } from 'react-native';
import Svg, { G, Rect, Text as SvgText } from 'react-native-svg';

import { fonts, useTheme } from '../theme';

import { linearScale } from './scale';

const PADDING = { top: 18, bottom: 22, side: 8 };
/** Narrower than this and the labels under two neighbours would touch. */
const LABEL_WIDTH = 38;

/** Simple vertical bars, left to right, with the value above each bar. */
export function BarChart({
  bars,
  color,
  height = 150,
  formatValue = (v) => String(Math.round(v)),
}: {
  bars: readonly { label: string; value: number }[];
  color: string;
  height?: number;
  formatValue?: (value: number) => string;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const slot = bars.length > 0 ? (width - PADDING.side * 2) / bars.length : 0;
  const barWidth = Math.min(24, slot * 0.6);
  // Skipped labels are counted back from the last bar, so today always has one.
  const every = slot > 0 ? Math.ceil(LABEL_WIDTH / slot) : 1;
  const y = linearScale([0, max], [height - PADDING.bottom, PADDING.top]);

  return (
    <View style={{ direction: 'ltr', height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {bars.map((bar, i) => {
            const cx = PADDING.side + slot * (i + 0.5);
            const top = y(bar.value);
            return (
              <G key={`${bar.label}${i}`}>
                {bar.value > 0 ? (
                  <Rect
                    x={cx - barWidth / 2}
                    y={top}
                    width={barWidth}
                    height={height - PADDING.bottom - top}
                    rx={4}
                    fill={color}
                  />
                ) : null}
                {(bars.length - 1 - i) % every === 0 ? (
                  <>
                    <SvgText x={cx} y={top - 4} fontSize={11} fontFamily={fonts.medium} fill={colors.textMuted} textAnchor="middle">
                      {formatValue(bar.value)}
                    </SvgText>
                    <SvgText x={cx} y={height - 6} fontSize={11} fontFamily={fonts.regular} fill={colors.textMuted} textAnchor="middle">
                      {bar.label}
                    </SvgText>
                  </>
                ) : null}
              </G>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}
