import { useI18n } from '../../../shared/i18n/useI18n'
import { DocumentExportModal } from '../../../shared/ui/document-export-modal/DocumentExportModal'
import type { SupplyOrderPrintDocument, SupplyUkraineOrderRow } from '../types'
import type { OrderActionsPermissions } from '../utils/supplyUkraineOrdersHelpers'
import { OfficialCostsModal } from './OfficialCostsModal'
import { OrderActionsModal } from './OrderActionsModal'

export function OrdersPageModals({
  downloadDocument,
  downloadError,
  downloadOpened,
  isDownloading,
  officialCostsRow,
  permissions,
  selectedRow,
  onCloseDownload,
  onCloseOfficialCosts,
  onCloseRow,
  onNavigate,
  onOpenOfficialCosts,
  onOfficialCostsSaved,
}: {
  downloadDocument: SupplyOrderPrintDocument | null
  downloadError: string | null
  downloadOpened: boolean
  isDownloading: boolean
  officialCostsRow: SupplyUkraineOrderRow | null
  permissions: OrderActionsPermissions
  selectedRow: SupplyUkraineOrderRow | null
  onCloseDownload: () => void
  onCloseOfficialCosts: () => void
  onCloseRow: () => void
  onNavigate: (path: string) => void
  onOpenOfficialCosts: (row: SupplyUkraineOrderRow) => void
  onOfficialCostsSaved: () => void
}) {
  return (
    <>
      <OrderActionsModal
        permissions={permissions}
        row={selectedRow}
        onClose={onCloseRow}
        onOpenOfficialCosts={onOpenOfficialCosts}
        onNavigate={onNavigate}
      />

      {officialCostsRow && (
        <OfficialCostsModal
          key={officialCostsRow.netUid || officialCostsRow.index}
          row={officialCostsRow}
          onClose={onCloseOfficialCosts}
          onSaved={onOfficialCostsSaved}
        />
      )}

      <DownloadDocumentModal
        document={downloadDocument}
        error={downloadError}
        isLoading={isDownloading}
        opened={downloadOpened}
        onClose={onCloseDownload}
      />
    </>
  )
}

function DownloadDocumentModal({
  document,
  error,
  isLoading,
  opened,
  onClose,
}: {
  document: SupplyOrderPrintDocument | null
  error: string | null
  isLoading: boolean
  opened: boolean
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <DocumentExportModal
      document={document}
      emptyText={t('Документ не повернув посилання')}
      error={error}
      isLoading={isLoading}
      opened={opened}
      title={t('Завантажити')}
      onClose={onClose}
    />
  )
}
