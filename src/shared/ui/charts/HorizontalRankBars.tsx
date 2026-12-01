import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CHART_AXIS_COLOR, CHART_GRID_COLOR, CHART_LABEL_COLOR, paletteColor } from './chartTheme'
import { ChartEmpty, ChartFrame, ChartLoading } from './ChartState'
import type { RankedBarRow } from './dashboardChartData'
import { useChartColor } from './useChartColor'

export type HorizontalRankSeries = {
  dataKey: string
  label: string
  color?: string
  stackId?: string
}

export type HorizontalRankBarsProps<Row extends RankedBarRow = RankedBarRow> = {
  data: Row[]
  series?: HorizontalRankSeries[]
  valueFormatter?: (value: number) => string
  money?: boolean
  height?: number
  yAxisWidth?: number
  withLegend?: boolean
  onBarClick?: (row: Row) => void
  isLoading?: boolean
  loadingLabel?: string
  emptyLabel: string
}

export function HorizontalRankBars<Row extends RankedBarRow = RankedBarRow>({
  data,
  series,
  valueFormatter,
  money = false,
  height,
  yAxisWidth = 140,
  withLegend = false,
  onBarClick,
  isLoading = false,
  loadingLabel = '…',
  emptyLabel,
}: HorizontalRankBarsProps<Row>) {
  const resolveColor = useChartColor()
  const format = valueFormatter ?? defaultRankFormat
  const computedHeight = height ?? Math.max(196, data.length * 36 + (withLegend ? 40 : 20))

  if (isLoading) {
    return <ChartLoading height={computedHeight} label={loadingLabel} />
  }

  if (data.length === 0) {
    return <ChartEmpty height={computedHeight} label={emptyLabel} />
  }

  const effectiveSeries: HorizontalRankSeries[] = series && series.length > 0
    ? series
    : [{ dataKey: 'value', label: '', color: 'teal.6' }]
  const isSingleSeries = effectiveSeries.length === 1 && !series
  const hasMatchMedia =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    Boolean(window.matchMedia('(prefers-reduced-motion: reduce)'))

  if (!hasMatchMedia) {
    return <ChartFrame height={computedHeight}>{null}</ChartFrame>
  }

  return (
    <ChartFrame height={computedHeight}>
      <ResponsiveContainer height="100%" width="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 6, right: isSingleSeries ? 56 : 16, bottom: 6, left: 4 }}
        >
          <CartesianGrid horizontal={false} stroke={CHART_GRID_COLOR} strokeDasharray="3 3" />
          <XAxis
            axisLine={{ stroke: CHART_AXIS_COLOR }}
            tick={{
              className: money ? 'app-money' : undefined,
              fill: CHART_LABEL_COLOR,
              fontSize: 11,
            }}
            tickFormatter={(value: number | string) =>
              typeof value === 'number' ? format(value) : String(value)}
            tickLine={false}
            type="number"
          />
          <YAxis
            axisLine={false}
            dataKey="label"
            tick={{ fill: CHART_LABEL_COLOR, fontSize: 11 }}
            tickLine={false}
            type="category"
            width={yAxisWidth}
          />
          <Tooltip
            cursor={{ fill: 'rgba(134, 142, 150, 0.08)' }}
            formatter={(val, name) => [
              typeof val === 'number' ? format(val) : String(val ?? ''),
              String(name ?? ''),
            ]}
          />
          {withLegend && effectiveSeries.length > 1 && (
            <Legend iconSize={10} wrapperStyle={{ fontSize: 11 }} />
          )}
          {effectiveSeries.map((item, seriesIndex) => {
            const resolved = resolveColor(item.color ?? paletteColor(seriesIndex))
            return (
              <Bar
                barSize={effectiveSeries.length > 1 && !item.stackId ? 10 : 18}
                cursor={onBarClick ? 'pointer' : undefined}
                dataKey={item.dataKey}
                fill={resolved}
                isAnimationActive={false}
                key={item.dataKey}
                name={item.label || item.dataKey}
                radius={item.stackId ? undefined : [0, 4, 4, 0]}
                stackId={item.stackId}
                onClick={(_barData, index) => {
                  const row = typeof index === 'number' ? data[index] : undefined
                  if (row && onBarClick) {
                    onBarClick(row)
                  }
                }}
              >
                {isSingleSeries && (
                  <LabelList
                    className={money ? 'app-money' : undefined}
                    dataKey={item.dataKey}
                    fill={CHART_LABEL_COLOR}
                    fontSize={11}
                    formatter={(value) => (typeof value === 'number' ? format(value) : '')}
                    position="right"
                  />
                )}
                {isSingleSeries && data.map((row) => (
                  <Cell
                    fill={resolveColor(row.color ?? item.color, resolved)}
                    key={row.key}
                  />
                ))}
              </Bar>
            )
          })}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}

function defaultRankFormat(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}
