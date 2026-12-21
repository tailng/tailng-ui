import { describe, expect, it } from 'vitest';
import { createTngEchartsOption } from './echarts-option.factory';
import type { TngChartResolvedTheme } from '../core/chart-theme.types';

const theme: TngChartResolvedTheme = {
  axisLabelColor: '#777777',
  axisLineColor: '#eeeeee',
  backgroundColor: '#ffffff',
  borderColor: '#eeeeee',
  dangerColor: '#dc2626',
  foregroundColor: '#111111',
  gridLineColor: '#eeeeee',
  heatmapHighColor: '#111111',
  heatmapLowColor: '#f8fafc',
  heatmapMidColor: '#0ea5e9',
  infoColor: '#0ea5e9',
  mutedColor: '#777777',
  mutedTextColor: '#777777',
  palette: ['#111111', '#222222'],
  primaryColor: '#111111',
  successColor: '#22c55e',
  surfaceColor: '#ffffff',
  textColor: '#111111',
  tooltipBackgroundColor: '#ffffff',
  tooltipBorderColor: '#eeeeee',
  warningColor: '#f59e0b',
};

function hasOwnOption(option: Readonly<Record<string, unknown>>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(option, key);
}

describe('createTngEchartsOption', () => {
  it('applies theme defaults while preserving explicit option values', () => {
    const option = createTngEchartsOption(
      {
        xAxis: {
          axisLabel: {
            color: '#custom',
          },
          type: 'category',
        },
      },
      theme,
    ) as Readonly<Record<string, unknown>>;

    const xAxis = option['xAxis'] as Readonly<Record<string, unknown>>;
    const axisLabel = xAxis['axisLabel'] as Readonly<Record<string, unknown>>;

    expect(option['color']).toEqual(theme.palette);
    expect(axisLabel['color']).toBe('#custom');
    expect(xAxis['type']).toBe('category');
    expect(hasOwnOption(option, 'yAxis')).toBe(false);
  });

  it('maps global TailNG theme fields without creating undeclared axes', () => {
    const option = createTngEchartsOption({}, theme) as Readonly<Record<string, unknown>>;
    const title = option['title'] as Readonly<Record<string, unknown>>;
    const legend = option['legend'] as Readonly<Record<string, unknown>>;
    const tooltip = option['tooltip'] as Readonly<Record<string, unknown>>;
    const legendTextStyle = legend['textStyle'] as Readonly<Record<string, unknown>>;
    const titleTextStyle = title['textStyle'] as Readonly<Record<string, unknown>>;
    const tooltipTextStyle = tooltip['textStyle'] as Readonly<Record<string, unknown>>;

    expect(option['color']).toEqual(theme.palette);
    expect(titleTextStyle['color']).toBe(theme.textColor);
    expect(legendTextStyle['color']).toBe(theme.mutedTextColor);
    expect(tooltip['backgroundColor']).toBe(theme.tooltipBackgroundColor);
    expect(tooltip['borderColor']).toBe(theme.tooltipBorderColor);
    expect(tooltipTextStyle['color']).toBe(theme.textColor);
    expect(hasOwnOption(option, 'xAxis')).toBe(false);
    expect(hasOwnOption(option, 'yAxis')).toBe(false);
    expect(option['visualMap']).toBeUndefined();
  });

  it.each([
    ['pie', { series: [{ type: 'pie' }] }],
    ['calendar', { calendar: {}, series: [{ coordinateSystem: 'calendar', type: 'heatmap' }] }],
    ['geo', { geo: {}, series: [{ coordinateSystem: 'geo', type: 'scatter' }] }],
    ['matrix', { matrix: {}, series: [{ coordinateSystem: 'matrix', type: 'scatter' }] }],
    [
      'polar',
      {
        angleAxis: {},
        polar: {},
        radiusAxis: {},
        series: [{ coordinateSystem: 'polar', type: 'line' }],
      },
    ],
    ['radar', { radar: {}, series: [{ type: 'radar' }] }],
    ['parallel', { parallel: {}, series: [{ type: 'parallel' }] }],
  ])('does not add Cartesian axes to a %s option', (_name, sourceOption) => {
    const option = createTngEchartsOption(sourceOption, theme) as Readonly<Record<string, unknown>>;

    expect(hasOwnOption(option, 'xAxis')).toBe(false);
    expect(hasOwnOption(option, 'yAxis')).toBe(false);
  });

  it('applies theme defaults only to a declared y-axis', () => {
    const option = createTngEchartsOption(
      {
        yAxis: {
          type: 'value',
        },
      },
      theme,
    ) as Readonly<Record<string, unknown>>;
    const yAxis = option['yAxis'] as Readonly<Record<string, unknown>>;
    const axisLine = yAxis['axisLine'] as Readonly<Record<string, unknown>>;
    const lineStyle = axisLine['lineStyle'] as Readonly<Record<string, unknown>>;

    expect(lineStyle['color']).toBe(theme.axisLineColor);
    expect(yAxis['type']).toBe('value');
    expect(hasOwnOption(option, 'xAxis')).toBe(false);
  });

  it('preserves explicitly hidden axes while applying theme defaults', () => {
    const option = createTngEchartsOption(
      {
        xAxis: { show: false },
        yAxis: { show: false },
      },
      theme,
    ) as Readonly<Record<string, unknown>>;
    const xAxis = option['xAxis'] as Readonly<Record<string, unknown>>;
    const yAxis = option['yAxis'] as Readonly<Record<string, unknown>>;

    expect(xAxis['show']).toBe(false);
    expect(yAxis['show']).toBe(false);
    expect(xAxis['axisLabel']).toMatchObject({ color: theme.axisLabelColor });
    expect(yAxis['axisLabel']).toMatchObject({ color: theme.axisLabelColor });
  });

  it('treats undefined axes as undeclared', () => {
    const option = createTngEchartsOption(
      {
        xAxis: undefined,
        yAxis: undefined,
      },
      theme,
    ) as Readonly<Record<string, unknown>>;

    expect(hasOwnOption(option, 'xAxis')).toBe(false);
    expect(hasOwnOption(option, 'yAxis')).toBe(false);
  });

  it('only applies visualMap theme defaults when the chart option declares visualMap', () => {
    const option = createTngEchartsOption(
      {
        visualMap: {
          max: 100,
          min: 0,
        },
      },
      theme,
    ) as Readonly<Record<string, unknown>>;
    const visualMap = option['visualMap'] as Readonly<Record<string, unknown>>;
    const inRange = visualMap['inRange'] as Readonly<Record<string, unknown>>;
    const textStyle = visualMap['textStyle'] as Readonly<Record<string, unknown>>;

    expect(visualMap['max']).toBe(100);
    expect(visualMap['min']).toBe(0);
    expect(inRange['color']).toEqual([
      theme.heatmapLowColor,
      theme.heatmapMidColor,
      theme.heatmapHighColor,
    ]);
    expect(textStyle['color']).toBe(theme.mutedTextColor);
  });

  it('applies axis theme defaults to axis arrays', () => {
    const option = createTngEchartsOption(
      {
        xAxis: [
          {
            type: 'category',
          },
          {
            axisLine: {
              lineStyle: {
                color: '#custom-axis',
              },
            },
          },
        ],
      },
      theme,
    ) as Readonly<Record<string, unknown>>;

    const xAxis = option['xAxis'] as readonly Readonly<Record<string, unknown>>[];
    const firstAxisLabel = xAxis[0]?.['axisLabel'] as Readonly<Record<string, unknown>>;
    const secondAxisLine = xAxis[1]?.['axisLine'] as Readonly<Record<string, unknown>>;
    const secondAxisLineStyle = secondAxisLine['lineStyle'] as Readonly<Record<string, unknown>>;

    expect(firstAxisLabel['color']).toBe(theme.axisLabelColor);
    expect(secondAxisLineStyle['color']).toBe('#custom-axis');
    expect(hasOwnOption(option, 'yAxis')).toBe(false);
  });
});
