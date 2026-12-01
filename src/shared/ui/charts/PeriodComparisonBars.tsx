import { BarChart } from '@mantine/charts'
import { MONEY_AXIS_TICK, MONEY_AXIS_WIDTH } from './chartTheme'
import { ChartEmpty, ChartFrame, ChartLoading } from './ChartState'
import type { PeriodComparisonRow } from './dashboardChartData'

export type PeriodComparisonBarsProps = {
  data: PeriodComparisonRow[]
  currentLabel?: string
  previousLabel?: string
  currentColor?: string
  previousColor?: string
  height?: number
  money?: boolean
  valueFormatter?: (value: number) => string
  isLoading?: boolean
  loadingLabel?: string
  emptyLabel: string
}

export function PeriodComparisonBars({
  data,
  currentLabel = 'Поточний період',
  previousLabel = 'Попередній період',
  currentColor = 'teal.6',
  previousColor = 'gray.4',
  height = 220,
  money = false,
  valueFormatter,
  isLoading = false,
  loadingLabel = '…',
  emptyLabel,
}: PeriodComparisonBarsProps) {
  if (isLoading) {
    return <ChartLoading height={height} label={loadingLabel} />
  }

  if (data.length === 0) {
    return <ChartEmpty height={height} label={emptyLabel} />
  }

  return (
    <ChartFrame height={height}>
      <BarChart
        classNames={money ? { tooltipItemData: 'app-money' } : undefined}
        data={data}
        dataKey="label"
        h={height}
        series={[
          { name: 'current', label: currentLabel, color: currentColor },
          { name: 'previous', label: previousLabel, color: previousColor },
        ]}
        type="default"
        valueFormatter={valueFormatter}
        withLegend
        withTooltip
        yAxisProps={money ? { tick: MONEY_AXIS_TICK, width: MONEY_AXIS_WIDTH } : undefined}
      />
    </ChartFrame>
  )
}
