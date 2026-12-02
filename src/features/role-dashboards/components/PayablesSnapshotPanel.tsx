import { Alert, Button, Card, Group, Loader, SimpleGrid, Stack, Text } from '@mantine/core'
import { Info, List, RefreshCw, Scale } from 'lucide-react'
import { TableChip } from '../../../shared/ui/TableChip'
import { HorizontalRankBars } from '../../../shared/ui/charts'
import { lazy, Suspense, useCallback, useMemo, useReducer, useState } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useWorkdayResource } from '../../sales-cockpit/hooks/useWorkdayResource'
import { getPayablesSnapshot } from '../api/dashboardPayablesApi'
import type { PayablesBucket, PayablesPartyKind, PayablesSelection, PayablesWorkspace } from '../payablesTypes'
import { buildPayablesCurrencyContractBars } from '../utils/dashboardChartBuilders'
import { formatPayablesAmount, formatPayablesDate, payablesGridFromDate, payablesScopeTitle } from './payablesPresentation'

const LazyPayablesRowsModal = lazy(() =>
  import('./PayablesRowsModal').then((module) => ({ default: module.PayablesRowsModal })),
)

export function PayablesSnapshotPanel({ workspace }: { workspace: PayablesWorkspace }) {
  return <Stack gap="md" data-testid="payables-snapshot-panel">
    <PayablesGroupPanel key={`${workspace}:2`} workspace={workspace} partyKind={2} />
    <PayablesGroupPanel key={`${workspace}:3`} workspace={workspace} partyKind={3} />
  </Stack>
}

function PayablesGroupPanel({ workspace, partyKind }: { workspace: PayablesWorkspace; partyKind: PayablesPartyKind }) {
  const { t } = useI18n()
  const [revision, refresh] = useReducer((value: number) => value + 1, 0)
  const [selected, select] = useState<PayablesSelection | null>(null)
  const load = useCallback((signal: AbortSignal) => getPayablesSnapshot(workspace, signal, partyKind), [workspace, partyKind])
  const state = useWorkdayResource(load, `${workspace}:${partyKind}:${revision}`)
  const contractBars = useMemo(
    () => buildPayablesCurrencyContractBars(state.data?.buckets ?? []),
    [state.data?.buckets],
  )
  const contractSeries = useMemo(
    () => [
      { dataKey: 'confirmed', label: t('Підтверджено'), color: 'teal.6', stackId: 'contracts' },
      { dataKey: 'unconfirmed', label: t('Не підтверджено'), color: 'orange.6', stackId: 'contracts' },
    ],
    [t],
  )

  return <Card withBorder className="app-section-card role-dashboard-payables" data-workspace={workspace} data-testid={`payables-snapshot-panel-${partyKind}`}>
    <Stack gap={8}>
      <Group className="role-dashboard-payables__header" justify="space-between" align="center">
        <div className="role-dashboard-chart-title">
          <span aria-hidden="true" className="role-dashboard-icon-badge">
            <Scale size={16} strokeWidth={1.75} />
          </span>
          <div><Text component="h2" className="app-section-title">{t(payablesScopeTitle(partyKind))}</Text></div>
        </div>
        <Button leftSection={<RefreshCw size={14} />} size="xs" variant="default" onClick={refresh} loading={state.loading}>{t('Оновити відображення')}</Button>
      </Group>
      {state.data && <Text className="role-dashboard-source-date" size="sm" fw={600}>{t('Станом на кінець дня')}: {formatPayablesDate(state.data.asOfDate)}</Text>}
      <details className="role-dashboard-data-details"><summary><Info size={14} />{t('Про дані')}</summary>
        <Text size="xs">{t(partyKind === 2 ? 'Розрахунки з постачальниками товарів за документами GBA: приходи, оплати та повернення коштів.' : 'Договори послуг та інших розрахунків, зокрема з банками й фондами. Ці суми показано окремо від постачальників товарів.')}</Text>
        <Text size="xs">{t('Сальдо договору дорівнює «Залишку на початок» у взаєморозрахунках за цим договором')}{state.data ? ` ${t('з датою «з»')} ${payablesGridFromDate(state.data.asOfDate)}` : ''}.</Text>
        <Text size="xs">{t('Валюти показано окремо. Борг і аванси не взаємозаліковуються. Обраний період продажів на суми не впливає.')}</Text>
      </details>
      {state.loading && <Loader aria-label={t('Завантаження кредиторської заборгованості')} />}
      {state.error && <Alert color="red" title={t('Сальдо не вдалося прочитати')}>{state.error}</Alert>}
      {state.data && state.data.buckets.length === 0 && <Text size="sm">{t('Немає договорів цієї категорії з ненульовим сальдо.')}</Text>}
      {state.data && state.data.buckets.length > 0 && (
        <div className="role-dashboard-payables__visual">
          <div className="role-dashboard-payables__chart-head">
            <Text className="role-dashboard-chart-eyebrow">{t('Договори за валютами')}</Text>
            <Text size="xs" c="dimmed">{t('Натисніть на валюту, щоб відкрити розшифровку')}</Text>
          </div>
          <HorizontalRankBars
            data={contractBars}
            emptyLabel={t('Немає договорів')}
            height={Math.max(120, contractBars.length * 36 + 36)}
            series={contractSeries}
            withLegend
            yAxisWidth={56}
            onBarClick={(row) => {
              const bucket = state.data?.buckets.find((entry) => entry.currencyCode === row.key)
              if (bucket && state.data) {
                select({ partyKind, asOfDate: state.data.asOfDate, bucket })
              }
            }}
          />
        </div>
      )}
      {state.data && <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="sm">
        {state.data.buckets.map(bucket => <PayablesCurrencyCard key={bucket.currencyCode} bucket={bucket} partyKind={partyKind} onOpen={() => select({ partyKind, asOfDate: state.data!.asOfDate, bucket })} />)}
      </SimpleGrid>}
      {selected && (
        <Suspense fallback={null}>
          <LazyPayablesRowsModal key={`${workspace}:${partyKind}:${selected.asOfDate}:${selected.bucket.currencyCode}`} workspace={workspace} selected={selected} onClose={() => select(null)} />
        </Suspense>
      )}
    </Stack>
  </Card>
}

function PayablesCurrencyCard({ bucket, partyKind, onOpen }: { bucket: PayablesBucket; partyKind: PayablesPartyKind; onOpen: () => void }) {
  const { t } = useI18n()
  const maxVolume = Math.max(bucket.payable, bucket.advance, 0)
  const payablePct = maxVolume > 0 ? Math.round((bucket.payable / maxVolume) * 100) : 0
  const advancePct = maxVolume > 0 ? Math.round((bucket.advance / maxVolume) * 100) : 0

  return <section className="role-dashboard-payables__currency" data-testid={`payables-currency-${partyKind}-${bucket.currencyCode}`}>
    <Stack gap={4}>
      <Group justify="space-between" gap={8}>
        <TableChip tone="source" value={bucket.currencyCode} />
        <Button leftSection={<List size={14} />} size="compact-xs" variant="default" onClick={onOpen}>{t('Розшифровка')} · {bucket.rowCount} {t('договорів')}</Button>
      </Group>
      <dl className="role-dashboard-payables__amounts">
        <div>
          <dt>{t(partyKind === 2 ? 'Борг постачальникам' : 'Борг за договорами')}</dt>
          <dd className="app-money">{formatPayablesAmount(bucket.payable)}</dd>
          <div aria-hidden="true" className="role-dashboard-payables__bar">
            <span className="is-payable" style={{ width: `${payablePct}%` }} />
          </div>
        </div>
        <div>
          <dt>{t(partyKind === 2 ? 'Аванси постачальникам' : 'Аванси та переплати')}</dt>
          <dd className="app-money">{formatPayablesAmount(bucket.advance)}</dd>
          <div aria-hidden="true" className="role-dashboard-payables__bar">
            <span className="is-advance" style={{ width: `${advancePct}%` }} />
          </div>
        </div>
      </dl>
      <Text size="xs" c="dimmed">{t('Договорів')}: {bucket.rowCount} · {t('Сальдо')}: <span className="app-money">{formatPayablesAmount(bucket.signedBalance)}</span></Text>
      {bucket.unknownRowCount > 0 && <Alert color="yellow">{t('Договорів без підтвердженої суми приходу')}: {bucket.unknownRowCount}. {t('Їх не включено в суми; відкрийте розшифровку.')}</Alert>}
    </Stack>
  </section>
}
