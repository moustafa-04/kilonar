import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { AppText } from '../text';
import { fonts, useTheme } from '../theme';

import { linearScale, niceDomain, spreadTicks } from './scale';

export interface ChartPoint {
  x: number;
  y: number;
}

export interface ChartLine {
  points: readonly ChartPoint[];
  color: string;
  width?: number;
  /** Dashed, e.g. for a projection. */
  dashed?: boolean;
  /** Soft gradient fill from the line down to the axis. */
  area?: boolean;
}

/** Separate readings. Two kinds on one chart differ in shape as well as color. */
export interface ChartDots {
  points: readonly ChartPoint[];
  color: string;
  /** Hollow squares for facts next to filled circles for estimates. */
  shape?: 'circle' | 'square';
}

/** A horizontal goal line, named on the chart. */
export interface ChartTarget {
  y: number;
  color: string;
  label: string;
}

/** A filled area between `low` and `high` at each x. */
export interface ChartBand {
  points: readonly { x: number; low: number; high: number }[];
  color: string;
}

/** A tinted vertical stripe, e.g. a program phase. */
export interface ChartShade {
  from: number;
  to: number;
  color: string;
}

const PADDING = { top: 10, right: 18, bottom: 26, left: 44 };

/**
 * A small SVG line chart. Time (x) always runs left to right, even in the
 * RTL app. x values are plain numbers (e.g. day indexes); `formatX`
 * turns them into labels.
 */
export function LineChart({
  dots,
  targets = [],
  lines = [],
  bands = [],
  shades = [],
  formatX,
  formatY,
  height = 220,
}: {
  dots?: ChartDots | readonly ChartDots[];
  targets?: readonly ChartTarget[];
  lines?: readonly ChartLine[];
  bands?: readonly ChartBand[];
  shades?: readonly ChartShade[];
  formatX: (x: number) => string;
  formatY: (y: number) => string;
  height?: number;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);

  const dotSets: readonly ChartDots[] = dots === undefined ? [] : 'points' in dots ? [dots] : dots;
  const xs = [
    ...dotSets.flatMap((d) => d.points.map((p) => p.x)),
    ...lines.flatMap((l) => l.points.map((p) => p.x)),
    ...bands.flatMap((b) => b.points.map((p) => p.x)),
  ];
  const ys = [
    ...dotSets.flatMap((d) => d.points.map((p) => p.y)),
    ...targets.map((g) => g.y),
    ...lines.flatMap((l) => l.points.map((p) => p.y)),
    ...bands.flatMap((b) => b.points.flatMap((p) => [p.low, p.high])),
  ];
  const ready = width > 0 && xs.length > 0;

  let content = null;
  let names = null;
  if (ready) {
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    const yDomain = niceDomain(Math.min(...ys), Math.max(...ys));
    const plotRight = width - PADDING.right;
    const plotBottom = height - PADDING.bottom;
    const x = linearScale([xMin, xMax], [PADDING.left, plotRight]);
    const y = linearScale([yDomain.min, yDomain.max], [plotBottom, PADDING.top]);
    const path = (points: readonly ChartPoint[]) =>
      points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');

    // Over the drawing, not in it: react-native-svg draws Arabic letter by letter, unjoined.
    names = targets.map((g) => (
      <AppText key={g.y} style={[styles.target, { top: y(g.y) + 2, color: g.color }]}>
        {g.label}
      </AppText>
    ));
    content = (
      <Svg width={width} height={height}>
        {shades.map((s, i) => {
          const left = x(Math.max(s.from, xMin));
          const right = x(Math.min(s.to, xMax));
          return right > left ? (
            <Rect
              key={`s${i}`}
              x={left}
              y={PADDING.top}
              width={right - left}
              height={plotBottom - PADDING.top}
              fill={s.color}
              fillOpacity={0.08}
            />
          ) : null;
        })}

        {yDomain.ticks.map((tick) => (
          <Line
            key={`g${tick}`}
            x1={PADDING.left}
            x2={plotRight}
            y1={y(tick)}
            y2={y(tick)}
            stroke={colors.border}
            strokeWidth={1}
            strokeDasharray="2 4"
          />
        ))}
        {yDomain.ticks.map((tick) => (
          <SvgText key={`yl${tick}`} x={PADDING.left - 6} y={y(tick) + 4} fontSize={11} fontFamily={fonts.regular} fill={colors.textMuted} textAnchor="end">
            {formatY(tick)}
          </SvgText>
        ))}
        {spreadTicks(xMin, xMax).map((tick) => (
          <SvgText key={`xl${tick}`} x={x(tick)} y={height - 8} fontSize={11} fontFamily={fonts.regular} fill={colors.textMuted} textAnchor="middle">
            {formatX(tick)}
          </SvgText>
        ))}

        {bands.map((band, i) => {
          const top = band.points.map((p) => ({ x: p.x, y: p.high }));
          const bottom = [...band.points].reverse().map((p) => ({ x: p.x, y: p.low }));
          return band.points.length > 1 ? (
            <Path
              key={`b${i}`}
              d={`${path(top)} ${path(bottom).replace('M', 'L')} Z`}
              fill={band.color}
              fillOpacity={0.18}
            />
          ) : null;
        })}

        <Defs>
          {lines.map((line, i) =>
            line.area ? (
              <LinearGradient key={`ag${i}`} id={`area${i}`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={line.color} stopOpacity={0.3} />
                <Stop offset="1" stopColor={line.color} stopOpacity={0} />
              </LinearGradient>
            ) : null,
          )}
        </Defs>
        {lines.map((line, i) => {
          const first = line.points[0];
          const last = line.points.at(-1);
          return line.area && first && last && line.points.length > 1 ? (
            <Path
              key={`a${i}`}
              d={`${path(line.points)} L${x(last.x).toFixed(1)},${plotBottom} L${x(first.x).toFixed(1)},${plotBottom} Z`}
              fill={`url(#area${i})`}
            />
          ) : null;
        })}
        {lines.map((line, i) =>
          line.points.length > 1 ? (
            <Path
              key={`l${i}`}
              d={path(line.points)}
              stroke={line.color}
              strokeWidth={line.width ?? 2.5}
              strokeDasharray={line.dashed ? '6 5' : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
              fill="none"
            />
          ) : null,
        )}

        {targets.map((g) => (
          <Line key={`t${g.y}`} x1={PADDING.left} x2={plotRight} y1={y(g.y)} y2={y(g.y)} stroke={g.color} strokeWidth={1.5} strokeDasharray="8 5" />
        ))}
        {dotSets.flatMap((d, i) =>
          d.points.map((p, j) =>
            d.shape === 'square' ? (
              <Rect
                key={`d${i}.${j}`}
                x={x(p.x) - 3.5}
                y={y(p.y) - 3.5}
                width={7}
                height={7}
                fill={colors.surface}
                stroke={d.color}
                strokeWidth={1.75}
              />
            ) : (
              <Circle key={`d${i}.${j}`} cx={x(p.x)} cy={y(p.y)} r={dotSets.length > 1 ? 4 : 3} fill={d.color} />
            ),
          ),
        )}
      </Svg>
    );
  }

  return (
    <View style={{ direction: 'ltr', height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {content}
      {names}
    </View>
  );
}

const styles = StyleSheet.create({
  target: { position: 'absolute', left: PADDING.left + 2, fontSize: 12, lineHeight: 17, fontFamily: fonts.medium },
});
