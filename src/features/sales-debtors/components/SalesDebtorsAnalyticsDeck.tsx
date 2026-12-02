import { Button, Card, Group, Stack, Text } from '@mantine/core'
import { useMemo, useState } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import { AgingBars, type AgingSeries, HorizontalRankBars, MetricDonutCard } from '../../../shared/ui/charts'
import {
  buildDebtorAgingDonut,
  buildDebtorCurrencyEuroBars,
  buildTopPageDebtorBars,
  type TopDebtorBarRow,
} from '../model/debtorsCharts'
import type { ClientDebtors, ClientInDebt } from '../types'

const eurCompactFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
})

const eurFormatter = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function formatEur(value: number): string {
  return `${eurFormatter.format(value)}\u00a0EUR`
}

export function SalesDebtorsAnalyticsDeck({
  debtors,
  isLoading,
  onSelectDebtor,
}: {
  debtors: ClientDebtors
  isLoading: boolean
  onSelectDebtor: (debtor: ClientInDebt) => void
}) {
  const { t } = useI18n()
  const [collapsed, setCollapsed] = useState(false)

  const hasCanonicalAging = debtors.Aging !== undefined
  const currencyBars = useMemo(
    () => buildDebtorCurrencyEuroBars(debtors.CurrencyTotals, hasCanonicalAging),
    [debtors.CurrencyTotals, hasCanonicalAging],
  )
  const currencySeries = useMemo<AgingSeries[]>(
    () => [
      { name: 'overdue', label: t('Прострочено'), color: 'red.6' },
      { name: 'current', label: t('В межах терміну'), color: 'teal.6' },
      ...(hasCanonicalAging ? [{ name: 'unknown', label: t('Невизначений строк'), color: 'gray.5' }] : []),
    ],
    [hasCanonicalAging, t],
  )
  const agingDonut = useMemo(() => buildDebtorAgingDonut(debtors), [debtors])
  const translatedAgingSlices = useMemo(
    () => agingDonut.slices.map((slice) => ({ ...slice, name: t(slice.name) })),
    [agingDonut.slices, t],
  )
  const topDebtors = useMemo(
    () => buildTopPageDebtorBars(debtors.ClientInDebtors),
    [debtors.ClientInDebtors],
  )

  const isEmpty =
    !isLoading &&
    debtors.TotalQtyClients === 0 &&
    debtors.ClientInDebtors.length === 0 &&
    (debtors.CurrencyTotals?.length ?? 0) === 0

  if (isEmpty) {
    return null
  }

  return (
    <section
      aria-label={t('Аналітика дебіторської заборгованості (EUR)')}
      className="sales-debtors-analytics"
      data-testid="sales-debtors-analytics-deck"
    >
      <div className="sales-debtors-analytics__bar">
        <Group gap={8} wrap="wrap">
          <Text className="app-section-title" component="h2" fw={600} size="sm">
            {t('Аналітика дебіторської заборгованості (EUR)')}
          </Text>
          {agingDonut.isPartial && (
            <TableChip tone="warning" value={t('Часткова класифікація')} />
          )}
          {currencyBars.omittedCurrencyCount > 0 && (
            <TableChip tone="neutral" value={t('Валюти без EUR-курсу поза графіком')} />
          )}
        </Group>
        <Button
          size="compact-xs"
          variant="subtle"
          onClick={() => setCollapsed((current) => !current)}
        >
          {collapsed ? t('Показати графіки') : t('Згорнути графіки')}
        </Button>
      </div>

      {!collapsed && (
        <div className="sales-debtors-analytics__grid">
          <Card className="app-section-card sales-debtors-analytics__card" padding="sm" radius="md" withBorder>
            <Stack gap="xs">
              <Text className="app-section-title" component="h3" fw={600} size="xs">
                {t('Борг за валютами (еквівалент EUR)')}
              </Text>
              <AgingBars
                bucketKey="currency"
                data={currencyBars.rows}
                emptyLabel={t('Немає підтверджених сум у EUR')}
                height={164}
                isLoading={isLoading}
                money
                series={currencySeries}
                stacked
                valueFormatter={formatEur}
                withLegend
              />
            </Stack>
          </Card>

          <Card className="app-section-card sales-debtors-analytics__card" padding="sm" radius="md" withBorder>
            <Stack gap="xs">
              <Text className="app-section-title" component="h3" fw={600} size="xs">
                {t('Структура за строками (EUR)')}
              </Text>
              <MetricDonutCard
                chartLabel={agingDonut.totalKnownEur !== null ? eurCompactFormatter.format(agingDonut.totalKnownEur) : '—'}
                data={translatedAgingSlices}
                emptyLabel={t('Немає підтверджених сум у EUR')}
                isLoading={isLoading}
                size={140}
                valueFormatter={formatEur}
              />
            </Stack>
          </Card>

          <Card className="app-section-card sales-debtors-analytics__card" padding="sm" radius="md" withBorder>
            <Stack gap="xs">
              <Text className="app-section-title" component="h3" fw={600} size="xs">
                {t('Топ боржників сторінки (EUR)')}
              </Text>
              <HorizontalRankBars
                data={topDebtors}
                emptyLabel={t('Немає оцінених боржників на сторінці')}
                height={164}
                isLoading={isLoading}
                money
                valueFormatter={formatEur}
                yAxisWidth={128}
                onBarClick={(row) => {
                  const target = debtors.ClientInDebtors[(row as TopDebtorBarRow).clientIndex]
                  if (target) {
                    onSelectDebtor(target)
                  }
                }}
              />
            </Stack>
          </Card>
        </div>
      )}
    </section>
  )
}
