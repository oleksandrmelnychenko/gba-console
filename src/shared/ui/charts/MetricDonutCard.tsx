import { DonutChart } from '@mantine/charts'
import { Center, Text } from '@mantine/core'
import { ChartEmpty, ChartLoading } from './ChartState'
import { buildDonutBreakdown, type DonutBreakdownInput, type DonutBreakdownSlice } from './dashboardChartData'
import { useChartColor } from './useChartColor'
import './metric-donut-card.css'

export type MetricDonutCardProps = {
  data: DonutBreakdownInput[]
  size?: number
  thickness?: number
  chartLabel?: string | number
  valueFormatter?: (value: number) => string
  onSliceClick?: (slice: DonutBreakdownSlice) => void
  isLoading?: boolean
  loadingLabel?: string
  emptyLabel: string
}

export function MetricDonutCard({
  data,
  size = 164,
  thickness = 24,
  chartLabel,
  valueFormatter,
  onSliceClick,
  isLoading = false,
  loadingLabel = '…',
  emptyLabel,
}: MetricDonutCardProps) {
  const resolveColor = useChartColor()
  const format = valueFormatter ?? defaultDonutFormat

  if (isLoading) {
    return <ChartLoading height={size} label={loadingLabel} />
  }

  const slices = buildDonutBreakdown(data)
  if (slices.length === 0) {
    return <ChartEmpty height={size} label={emptyLabel} />
  }

  return (
    <div className="metric-donut-layout">
      <Center className="metric-donut-layout__ring">
        <DonutChart
          chartLabel={chartLabel}
          data={slices}
          size={size}
          thickness={thickness}
          valueFormatter={format}
          withLabels={false}
          withTooltip
        />
      </Center>

      <ul className="metric-donut-layout__legend">
        {slices.map((slice) => {
          const dotColor = resolveColor(slice.color)
          const content = (
            <>
              <span
                aria-hidden="true"
                className="metric-donut-layout__dot"
                style={{ backgroundColor: dotColor }}
              />
              <Text className="metric-donut-layout__name" size="xs" truncate>
                {slice.name}
              </Text>
              <span className="metric-donut-layout__value app-money">{format(slice.value)}</span>
              <span className="metric-donut-layout__share">{slice.sharePercent}%</span>
            </>
          )

          return (
            <li key={slice.key}>
              {onSliceClick ? (
                <button
                  className="metric-donut-layout__row is-interactive"
                  type="button"
                  onClick={() => onSliceClick(slice)}
                >
                  {content}
                </button>
              ) : (
                <div className="metric-donut-layout__row">{content}</div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function defaultDonutFormat(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}
