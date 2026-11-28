import { Button, Group, Text } from '@mantine/core'
import { Download, RefreshCw } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { useI18n } from '../../i18n/useI18n'
import { ToolbarDateRangeFilter } from '../ToolbarDateRangeFilter'
import { displayValue, type ProductMovementExportDocument } from './productMovementHistoryHelpers'

const LazyDocumentExportModal = lazy(() =>
  import('../document-export-modal/DocumentExportModal').then((module) => ({
    default: module.DocumentExportModal,
  })),
)

export function EditedMovementText({
  isEdited,
  value,
}: {
  isEdited?: boolean
  value: string | number | undefined
}) {
  if (!isEdited) {
    return <>{displayValue(value)}</>
  }

  return (
    <Text component="span" c="orange.7" fw={600}>
      {displayValue(value)}
    </Text>
  )
}

export function MovementDateToolbar({
  canExport,
  dateFrom,
  dateTo,
  exportDisabled,
  exportLoading,
  isLoading,
  onDateChange,
  onExport,
  onRefresh,
}: {
  canExport: boolean
  dateFrom: string
  dateTo: string
  exportDisabled: boolean
  exportLoading: boolean
  isLoading: boolean
  onDateChange: (range: { from: string; to: string }) => void
  onExport: () => void
  onRefresh: () => void
}) {
  const { t } = useI18n()

  return (
    <Group align="end" gap={8} wrap="nowrap" className="product-movement-history-filter-row">
      <ToolbarDateRangeFilter
        from={dateFrom}
        to={dateTo}
        fromLabel={t('З')}
        toLabel={t('По')}
        min="1900-01-01"
        max="9999-12-30"
        required
        onChange={onDateChange}
      />
      <div className="app-filter-actions">
        <Button
          color="brand"
          variant="filled"
          size="sm"
          className="app-filter-primary-action"
          leftSection={<RefreshCw size={18} />}
          loading={isLoading}
          onClick={onRefresh}
        >
          {t('Оновити')}
        </Button>
        {canExport ? (
          <Button
            color="brand"
            variant="filled"
            size="sm"
            className="app-filter-primary-action"
            disabled={exportDisabled}
            leftSection={<Download size={18} />}
            loading={exportLoading}
            onClick={onExport}
          >
            {t('Друк')}
          </Button>
        ) : null}
      </div>
    </Group>
  )
}

export function ProductDocumentDownloadModal({
  document,
  onClose,
  title,
}: {
  document: ProductMovementExportDocument | null
  onClose: () => void
  title: string
}) {
  if (!document) {
    return null
  }

  return (
    <Suspense fallback={null}>
      <LazyDocumentExportModal document={document} opened title={title} onClose={onClose} />
    </Suspense>
  )
}
