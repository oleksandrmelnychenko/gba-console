import {
  Card,
  Select,
  SimpleGrid,
  Text,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { lazy, Suspense, useEffect, useMemo } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import { searchResaleClients } from '../api/resalesApi'
import type {
  ResaleClient,
  ResaleExportDocument,
} from '../types'
import {
  buildClientOptions,
  displayValue,
  findClient,
  formatMoney,
  mergeClients,
} from './resalesHelpers'

const LazyDocumentExportModal = lazy(() =>
  import('../../../shared/ui/document-export-modal/DocumentExportModal').then((module) => ({
    default: module.DocumentExportModal,
  })),
)

export function ResaleClientSelect({
  disabled,
  label,
  selectedClient,
  onSelectClient,
}: {
  disabled?: boolean
  label: string
  selectedClient: ResaleClient | null
  onSelectClient: (client: ResaleClient | null) => void
}) {
  const { t } = useI18n()
  const [search, setSearch] = useValueState('')
  const [debouncedSearch] = useDebouncedValue(search, 200)
  const [clients, setClients] = useValueState<ResaleClient[]>(selectedClient ? [selectedClient] : [])
  const [isLoading, setLoading] = useValueState(false)
  const clientOptions = useMemo(() => buildClientOptions(clients), [clients])
  const selectedValue = selectedClient?.NetUid || selectedClient?.Id ? String(selectedClient.NetUid || selectedClient.Id) : null

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false

    async function loadClients() {
      setLoading(true)

      try {
        const nextClients = await searchResaleClients(debouncedSearch, controller.signal)

        if (!cancelled) {
          setClients(mergeClients(selectedClient ? [selectedClient, ...nextClients] : nextClients))
        }
      } catch (error) {
        if (!cancelled && !(error instanceof DOMException && error.name === 'AbortError')) {
          setClients(selectedClient ? [selectedClient] : [])
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadClients()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [debouncedSearch, selectedClient, setClients, setLoading])

  return (
    <Select
      searchable
      clearable
      data={clientOptions}
      disabled={disabled}
      filter={({ options }) => options}
      label={label}
      limit={20}
      nothingFoundMessage={t('Клієнтів не знайдено')}
      placeholder={t('Почніть вводити назву')}
      rightSection={isLoading ? <Text size="xs">...</Text> : undefined}
      searchValue={search}
      value={selectedValue}
      onChange={(value) => onSelectClient(findClient(clients, value))}
      onSearchChange={setSearch}
    />
  )
}

export function DownloadDocumentModal({
  document,
  error,
  isLoading,
  opened,
  title,
  onClose,
}: {
  document: ResaleExportDocument | null
  error?: string | null
  isLoading?: boolean
  opened: boolean
  title: string
  onClose: () => void
}) {
  if (!opened) {
    return null
  }

  return (
    <Suspense fallback={null}>
      <LazyDocumentExportModal
        document={document}
        error={error}
        isLoading={isLoading}
        opened={opened}
        title={title}
        onClose={onClose}
      />
    </Suspense>
  )
}

export function TotalsCard({ items, className }: { items: Array<{ label: string; value: string }>; className?: string }) {
  return (
    <SimpleGrid className={className} cols={{ base: 2, md: items.length }} spacing="sm">
      {items.map((item) => (
        <Card className="resales-total-card" key={item.label} withBorder radius="sm" padding="sm">
          <Text className="resales-total-label">
            {item.label}
          </Text>
          <Text className="app-money resales-total-value">{item.value}</Text>
        </Card>
      ))}
    </SimpleGrid>
  )
}

export function ResaleSummaryMetric({ label, value, danger = false }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className={`resale-detail-summary-metric${danger ? ' is-danger' : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

export function ResaleDetailMoney({
  currencyCode = 'UAH',
  danger = false,
  label,
  value,
}: {
  currencyCode?: string
  danger?: boolean
  label: string
  value?: number
}) {
  return (
    <div className={`document-detail-metric${danger ? ' is-danger' : ''}`}>
      <span>{label}</span>
      <strong>{formatMoney(value) || '—'} <TableChip tone="source" value={currencyCode || 'UAH'} /></strong>
    </div>
  )
}

export function ResaleDetailLine({ label, value, mono = false, tone }: { label: string; value?: string | number; mono?: boolean; tone?: 'product' | 'storage' | 'warning' | 'neutral' }) {
  return (
    <div className="resale-detail-fact">
      <span className="resale-detail-fact__label">{label}</span>
      <span className={`resale-detail-fact__value${mono ? ' is-mono' : ''}`}>{tone ? <TableChip tone={tone} value={value || '—'} /> : displayValue(value) || '—'}</span>
    </div>
  )
}
