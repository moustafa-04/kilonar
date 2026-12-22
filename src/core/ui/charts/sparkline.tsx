import { useId, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { linearScale } from './scale';

/** A small trend line with a soft gradient underneath and a dot on the latest value. Left to right. */
export function Sparkline({ values, color, height = 48 }: { values: readonly number[]; color: string; height?: number }) {
  const [width, setWidth] = useState(0);
  const gradientId = `spark${useId().replace(/:/g, '')}`;
  const pad = 4;

  let content = null;
  if (width > 0 && values.length > 1) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const x = linearScale([0, values.length - 1], [pad, width - pad]);
    const y = linearScale([min - span * 0.15, max + span * 0.15], [height - pad, pad]);
    const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const area = `${line} L${x(values.length - 1).toFixed(1)},${height} L${x(0).toFixed(1)},${height} Z`;
    const last = values.at(-1) ?? 0;

    content = (
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0.35} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d={area} fill={`url(#${gradientId})`} />
        <Path d={line} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <Circle cx={x(values.length - 1)} cy={y(last)} r={4} fill={color} />
      </Svg>
    );
  }

  return (
    <View style={{ direction: 'ltr', height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {content}
    </View>
  );
}
