import { Box, Button, Group, Select, Stack, Text, TextInput } from '@mantine/core'
import { Search } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { AppDrawerFooter } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { TableChip, type TableChipTone } from '../../../shared/ui/TableChip'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { DocumentExportModal } from '../../../shared/ui/document-export-modal/DocumentExportModal'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { NewIncomeDynamicColumnModal } from '../components/NewIncomeDynamicColumnModal'
import { ProtocolIncomePlacementDrawer } from '../components/ProtocolIncomePlacementDrawer'
import type { ProtocolIncomeModel } from '../hooks/useProtocolIncomeModel'
import { getProductIncomePlacementState } from '../productIncomePlacementState'
import type { IncomeGridRow } from '../productIncomeTypes'
import {
  type DownloadState,
  formatDate,
  formatIncomeNumber,
  formatIncomeQty,
  getIncomeSourceNumber,
  getIncomeUserName,
  type ProductIncomeSource,
} from '../utils/protocolIncomeHelpers'

export function ProductIncomeNumericCell({ children }: { children: string | number }) {
  return <span className="product-income-number-cell">{children}</span>
}

type PzDocumentDownloadModalProps = {
  download: DownloadState
  onClose: () => void
}

function PzDocumentDownloadModal({
  download,
  onClose,
}: PzDocumentDownloadModalProps) {
  const { t } = useI18n()
  const { document, error, isLoading, opened } = download

  return (
    <DocumentExportModal
      document={document}
      emptyText={t('Документ PZ недоступний для завантаження')}
      error={error}
      isLoading={isLoading}
      opened={opened}
      title={t('Документ PZ')}
      onClose={onClose}
    />
  )
}

type ProductIncomePageSectionProps = {
  model: ProtocolIncomeModel
  source: ProductIncomeSource
}

export function ProductIncomePageHeader({ model, source }: ProductIncomePageSectionProps) {
  return (
    <Group align="center" className="product-income-page-header">
      <Text className="product-income-page-title">
        <ProductIncomeSheetTitle model={model} source={source} />
      </Text>
    </Group>
  )
}

function getIncomeCommercialContext(model: ProtocolIncomeModel) {
  const sourceInvoice = model.protocol?.SupplyInvoices.find(
    (invoice) => invoice.NetUid === model.selectedInvoiceId,
  )
  const sourceOrder = sourceInvoice?.SupplyOrder || model.invoice?.SupplyOrder
  const client = model.protocol?.Client || sourceOrder?.Client
  const clientAgreement = model.protocol?.ClientAgreement || sourceOrder?.ClientAgreement

  return {
    agreementName: clientAgreement?.Agreement?.Name || '-',
    currencyCode: clientAgreement?.Agreement?.Currency?.Code || '-',
    supplierName: client?.Name || client?.FullName || '-',
  }
}

export function ProductIncomeSheetTitle({ model, source }: ProductIncomePageSectionProps) {
  const { t } = useI18n()
  const sourceNumber = getIncomeSourceNumber(source, model.protocol)
  const title = t('Прихід товару згідно замовлення')
  const { supplierName } = getIncomeCommercialContext(model)

  return (
    <span className="product-delivery-protocol-income-sheet-title">
      <span className="product-delivery-protocol-income-sheet-heading">
        <span>{sourceNumber ? `${title}:` : title}</span>{' '}
        {sourceNumber && <TableChip tone="document" value={sourceNumber} />}
      </span>
      <span className="product-delivery-protocol-income-sheet-supplier">
        {t('Постачальник')}: <TableChip tone="document" value={supplierName} />
      </span>
    </span>
  )
}

export function ProtocolIncomeSummaryCard({ model }: ProductIncomePageSectionProps) {
  const { t } = useI18n()
  const { agreementName, currencyCode, supplierName } = getIncomeCommercialContext(model)

  return (
    <Box className="product-income-summary-panel">
      <Text className="app-section-title" fw={600} size="sm">
        {t('Дані протоколу')}
      </Text>
      <div className="product-income-summary-grid">
        <ProductIncomeDetailItem label={t('Статус')} value={model.placementStatus} tone={getProductIncomePlacementState(model.invoice, model.packingList) === 'received' ? 'success' : 'warning'} />
        <ProductIncomeDetailItem label={t('Від')} value={formatDate(model.protocol?.FromDate)} />
        <ProductIncomeDetailItem label={t('Організація')} tone="product" value={model.protocol?.Organization?.Name || '-'} />
        <ProductIncomeDetailItem label={t('Постачальник')} tone="document" value={supplierName} />
        <ProductIncomeDetailItem label={t('Договір')} value={agreementName} />
        <ProductIncomeDetailItem label={t('Валюта')} value={currencyCode} tone="source" />
      </div>
    </Box>
  )
}

export function PlacedProductIncomeCard({ isPlaced, model }: { isPlaced: boolean; model: ProtocolIncomeModel }) {
  const { t } = useI18n()

  if (!isPlaced || !model.productIncome || (model.productIncome.Id || 0) <= 0) {
    return null
  }

  return (
    <Box className="product-income-summary-panel is-placed">
      <Text className="app-section-title" fw={600} size="sm">
        {t('Оприходування')}
      </Text>
      <div className="product-income-summary-grid">
        <ProductIncomeDetailItem label={t('Номер')} value={model.productIncome.Number || '-'} tone="document" />
        <ProductIncomeDetailItem label={t('Дата оприходування')} value={formatDate(model.productIncome.FromDate)} />
        <ProductIncomeDetailItem label={t('Склад')} tone="storage" value={model.productIncome.Storage?.Name || '-'} />
        <ProductIncomeDetailItem label={t('Відповідальний')} value={getIncomeUserName(model.productIncome.User)} />
      </div>
    </Box>
  )
}

function ProductIncomeDetailItem({
  label,
  tone,
  value,
}: {
  label: string
  tone?: TableChipTone
  value: string
}) {
  return (
    <div className="product-income-detail-item">
      <span className="product-income-detail-label">{label}</span>
      {tone ? (
        <span className="product-income-detail-chip"><TableChip tone={tone} value={value} /></span>
      ) : (
        <span className="product-income-detail-value">{value}</span>
      )}
    </div>
  )
}

type ProductIncomeControlsPermissions = {
  canCapitalizeDynamicIncome: boolean
  canCarryOutDynamicIncome: boolean
  canEditPlacements: boolean
  canUpdateReadiness: boolean
}

type ProductIncomeControlsState = {
  canUseIncome: boolean
  hasColumns: boolean
  hasItemsNotReadyToPlace: boolean
  isPlaced: boolean
}

type ProductIncomeControlsCardProps = {
  model: ProtocolIncomeModel
  permissions: ProductIncomeControlsPermissions
  state: ProductIncomeControlsState
}

export function ProductIncomeControlsCard({
  model,
  permissions,
  state,
}: ProductIncomeControlsCardProps) {
  const { t } = useI18n()
  const {
    canCapitalizeDynamicIncome,
    canCarryOutDynamicIncome,
    canEditPlacements,
    canUpdateReadiness,
  } = permissions
  const { canUseIncome, hasColumns, hasItemsNotReadyToPlace, isPlaced } = state

  return (
    <Box className="product-income-controls-panel">
      <Text className="app-section-title" fw={600} size="sm">
        {t('Параметри приходу')}
      </Text>
      <Group justify="space-between" align="end" wrap="wrap" gap="md">
        {/* Shared document controls for protocol and direct-order income. */}
        <Group className="product-income-controls" gap="sm" align="end" wrap="wrap">
          <Select
            className="product-income-control"
            data={(model.protocol?.SupplyInvoices || []).map((supplyInvoice) => ({
              value: supplyInvoice.NetUid || '',
              label: supplyInvoice.Number || supplyInvoice.NetUid || '',
            }))}
            disabled={model.isLoading || model.isSaving}
            label={t('Інвойс')}
            value={model.selectedInvoiceId}
            onChange={(value) => model.setSelectedInvoiceId(value)}
          />
          <Select
            className="product-income-control"
            data={(model.invoice?.PackingLists || []).map((list) => ({
              value: list.NetUid || '',
              label: list.No || list.PlNo || list.NetUid || '',
            }))}
            disabled={model.isLoading || model.isSaving || !model.invoice}
            label={t('Пакувальний лист')}
            value={model.packingList?.NetUid || null}
            onChange={(value) => value && void model.selectPackingList(value)}
          />
          {!isPlaced && (
            <Select
              className="product-income-control"
              data={model.storages.map((storage) => ({ value: storage.NetUid || '', label: storage.Name || '' }))}
              disabled={!canUseIncome || model.isDirty || model.isSaving}
              label={t('Склад')}
              value={model.selectedStorageId}
              onChange={(value) => model.setSelectedStorageId(value)}
            />
          )}
          {model.isInvoiceAllNotPlaced && (
            <AppDateInput
              className="product-income-control is-date"
              disabled={!canUseIncome || isPlaced || model.isDirty || model.isSaving}
              label={t('Від якої дати')}
              type="date"
              value={model.fromDate}
              onChange={(event) => model.setFromDate(event.currentTarget.value)}
            />
          )}
        </Group>

        {/* Right: shared income actions. */}
        <Group className="product-income-actions" gap="sm" align="end" justify="flex-end" wrap="wrap">
          {!isPlaced && hasItemsNotReadyToPlace && canUpdateReadiness && (
            <Button
              disabled={!canUseIncome || model.isDirty || model.isSaving}
              variant="default"
              data-testid="income-ready-all"
              onClick={() => void model.handleAllReadyToPlace()}
            >
              {t('Всі готові до розміщення')}
            </Button>
          )}
          {!isPlaced && canEditPlacements && (
            <Button
              color={CREATE_ACTION_COLOR}
              disabled={!canUseIncome || model.isDirty || model.isSaving}
              data-testid="income-add-column"
              onClick={() => model.setColumnModalOpen(true)}
            >
              {t('Додати')}
            </Button>
          )}
          {!isPlaced && canCapitalizeDynamicIncome && (
            <Button
              color={CREATE_ACTION_COLOR}
              disabled={!canUseIncome || model.isDirty || model.isSaving}
              variant="outline"
              data-testid="income-capitalize"
              onClick={() => void model.handleProductIncome()}
            >
              {t('Оприходувати')}
            </Button>
          )}
          {!isPlaced && hasColumns && canCarryOutDynamicIncome && (
            <Button
              color={CREATE_ACTION_COLOR}
              disabled={!canUseIncome || model.isDirty || model.isSaving}
              variant="outline"
              onClick={() => model.setConfirmCarryOut(true)}
            >
              {t('Провести')}
            </Button>
          )}
        </Group>
      </Group>
    </Box>
  )
}

type ProductIncomeGridCardProps = {
  columns: DataTableColumn<IncomeGridRow>[]
  filteredGridRows: IncomeGridRow[]
  model: ProtocolIncomeModel
  setVendorCodeFilter: (value: string) => void
  vendorCodeFilter: string
}

export function ProductIncomeGridCard({
  columns,
  filteredGridRows,
  model,
  setVendorCodeFilter,
  vendorCodeFilter,
}: ProductIncomeGridCardProps) {
  const { t } = useI18n()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)

  return (
    <Box className="product-income-grid-panel">
      <div className="app-filter-bar product-income-grid-toolbar">
        <Text className="app-section-title product-income-grid-title" fw={600} size="sm">
          {t('Товари')}
        </Text>
        <TextInput
          className="product-income-search"
          aria-label={t('Пошук')}
          leftSection={<Search size={16} />}
          placeholder={t('Код товару')}
          value={vendorCodeFilter}
          onChange={(event) => setVendorCodeFilter(event.currentTarget.value)}
        />
        <div className="product-income-table-toolbar-slot" ref={setTableToolbarSlot} />
      </div>

      <Box className="income-grid-fill">
        <DataTable
          columns={columns}
          data={filteredGridRows}
          emptyText={t('Дані відсутні')}
          getRowId={(gridRow) => String(gridRow.item.NetUid || gridRow.item.Id || gridRow.index)}
          height="100%"
          isLoading={model.isLoading}
          layoutVersion="protocol-product-income-3"
          minWidth={1400}
          showLayoutControls
          toolbarPortalTarget={tableToolbarSlot}
          tableId="protocol-product-income"
        />
      </Box>
    </Box>
  )
}

export function ProductIncomePageFooter({ canEditPlacements, canUseIncome, model, useDrawerFooter }: {
  canEditPlacements: boolean
  canUseIncome: boolean
  model: ProtocolIncomeModel
  useDrawerFooter: boolean
}) {
  const { t } = useI18n()
  const { currencyCode } = getIncomeCommercialContext(model)
  const saveActions = (
    <>
      {model.isDirty && (
        <Text c="orange" size="sm">
          {t('Є незбережені зміни')}
        </Text>
      )}
      {model.isDirty && (
        <Button color="gray" disabled={model.isSaving} variant="default" onClick={model.reloadFromServer}>
          {t('Скасувати')}
        </Button>
      )}
      {canEditPlacements && (
        <Button
          color={CREATE_ACTION_COLOR}
          disabled={!canUseIncome || !model.isDirty || model.isSaving}
          loading={model.isSaving}
          onClick={model.handleSave}
        >
          {t('Зберегти')}
        </Button>
      )}
    </>
  )

  const footer = (
    <div className="product-income-footer">
      <div className="product-income-grid-summary">
        <ProductIncomeSummaryMetric label={t('К-сть')} value={formatIncomeQty(model.totalQty)} />
        <ProductIncomeSummaryMetric label={t('Митна вартість')} value={formatIncomeNumber(model.packingList?.TotalCustomValue || 0, 2)} />
        <ProductIncomeSummaryMetric label={t('Заг. вартість нетто')} value={formatIncomeNumber(model.packingList?.TotalNetPrice || 0, 2)} currency={currencyCode !== '-' ? currencyCode : undefined} />
        <ProductIncomeSummaryMetric label={t('Заг. вага нетто')} value={formatIncomeNumber(model.packingList?.TotalNetWeight || 0, 3)} />
        <ProductIncomeSummaryMetric label={t('Заг. вага брутто')} value={formatIncomeNumber(model.packingList?.TotalGrossWeight || 0, 3)} />
      </div>
      <Group className="product-income-footer-actions" gap={8} justify="flex-end" wrap="wrap">
        {saveActions}
      </Group>
    </div>
  )

  return useDrawerFooter ? <AppDrawerFooter>{footer}</AppDrawerFooter> : footer
}

function ProductIncomeSummaryMetric({ label, value, currency }: { label: string; value: string; currency?: string }) {
  return (
    <span className="product-income-summary-metric">
      <span>{label}</span>
      <span className="product-income-summary-metric-value"><strong>{value}</strong>{currency && <TableChip tone="source" value={currency} />}</span>
    </span>
  )
}

type ProductIncomeDialogsProps = {
  canCarryOutDynamicIncome: boolean
  canEditPlacements: boolean
  canUseIncome: boolean
  model: ProtocolIncomeModel
}

export function ProductIncomeDialogs({
  canCarryOutDynamicIncome,
  canEditPlacements,
  canUseIncome,
  model,
}: ProductIncomeDialogsProps) {
  const { t } = useI18n()

  return (
    <>
      <NewIncomeDynamicColumnModal
        disabled={!canEditPlacements || !canUseIncome || model.isSaving}
        key={model.columnModalOpen ? 'income-column-open' : 'income-column-closed'}
        opened={model.columnModalOpen}
        onAdd={model.handleAddColumn}
        onClose={() => model.setColumnModalOpen(false)}
      />

      <ProtocolIncomePlacementDrawer
        columnId={model.drawer?.columnId || null}
        item={model.drawer?.item || null}
        maxQty={model.drawer?.maxQty || 0}
        opened={Boolean(model.drawer)}
        row={model.drawer?.row || null}
        selectedStorage={model.selectedStorage}
        onApply={model.handleApplyPlacements}
        onClose={() => model.setDrawer(null)}
      />

      <PzDocumentDownloadModal download={model.pzDownload} onClose={model.closePzDownload} />

      <AppModal
        opened={Boolean(model.columnToRemove)}
        title={t('Ви впевнені, що хочете видалити?')}
        onClose={() => {
          if (!model.isSaving) {
            model.setColumnToRemove(null)
          }
        }}
      >
        <AppModalFooter>
          <Button color="gray" disabled={model.isSaving} variant="default" onClick={() => model.setColumnToRemove(null)}>
            {t('Скасувати')}
          </Button>
          <Button
            color="red"
            disabled={!canEditPlacements || !canUseIncome || model.isSaving}
            loading={model.isSaving}
            onClick={model.confirmRemoveColumn}
          >
            {t('Видалити')}
          </Button>
        </AppModalFooter>
      </AppModal>

      <AppModal
        opened={model.confirmCarryOut}
        title={t('Ви підтверджуєте дію?')}
        onClose={() => {
          if (!model.isSaving) {
            model.setConfirmCarryOut(false)
          }
        }}
      >
        <AppModalFooter>
          <Button color="gray" disabled={model.isSaving} variant="default" onClick={() => model.setConfirmCarryOut(false)}>
            {t('Скасувати')}
          </Button>
          <Button
            disabled={!canCarryOutDynamicIncome || !canUseIncome || model.isSaving}
            loading={model.isSaving}
            onClick={() => void model.handleCarryOut()}
          >
            {t('Провести')}
          </Button>
        </AppModalFooter>
      </AppModal>

      <AppModal
        opened={Boolean(model.pendingDirtyAction)}
        title={t('Є незбережені зміни')}
        onClose={() => {
          if (!model.isSaving) {
            model.cancelDiscardChanges()
          }
        }}
      >
        <Stack className="app-compact-form" gap="md">
          <Text>{t('Якщо продовжити, незбережені розміщення та зміни кількості будуть втрачені.')}</Text>
          <AppModalFooter>
            <Button color="gray" disabled={model.isSaving} variant="default" onClick={model.cancelDiscardChanges}>
              {t('Залишитися')}
            </Button>
            <Button color="red" disabled={model.isSaving} onClick={model.confirmDiscardChanges}>
              {t('Продовжити без збереження')}
            </Button>
          </AppModalFooter>
        </Stack>
      </AppModal>
    </>
  )
}
