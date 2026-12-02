import './product-income-document-detail.css'
import { Alert, Button, Group, SimpleGrid, Text } from '@mantine/core'
import { CalendarDays, Check, CircleAlert, Download, ExternalLink, Layers, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import {
  DocumentDetailChip,
  DocumentDetailLayout,
  DocumentDetailRow,
  DocumentDetailSection,
  DocumentDetailSummary,
} from '../../../shared/ui/document-detail/DocumentDetail'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import type { MovementHistoryProduct } from '../../../shared/ui/product-movement-history/ProductMovementHistoryDrawers'
import { TableChip, type TableChipTone } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import type { ProductCapitalization } from '../../product-capitalizations/types'
import { getActiveProductIncomeItems } from '../productIncomeDocumentItems'
import {
  getIncomeItemProduct,
  getIncomeReturnTotals,
  getItemProductCode,
  getItemProductName,
  getOverviewKind,
  mapDocumentRow,
} from '../productIncomeDocumentRows'
import type {
  ProductIncomeDocument,
  ProductIncomeItem,
  RemainingConsignment,
} from '../types'
import {
  type ActReconciliationOverviewRow,
  type CapitalizationOverviewItem,
  displayValue,
  formatAmount,
  formatDateTime,
  formatMoney,
  getActReconciliationOverviewRows,
  getDeferredOverviewNote,
  getEntityName,
  getItemComment,
  getMovementHistoryProductFromNamedEntity,
  getPrimaryProductIncomeSourceLink,
  getSaleReturnIncomeItemKey,
  isFiniteNumber,
  ITEMS_TABLE_DEFAULT_LAYOUT,
  REMAININGS_TABLE_DEFAULT_LAYOUT,
  sumRows,
} from './productIncomeDocumentsHelpers'

const noopProductHandler = () => {}
const SALE_RETURN_ITEMS_TABLE_DEFAULT_LAYOUT = {
  density: 'compact',
} satisfies DataTableDefaultLayout

export type ProductIncomeDocumentDrawerProps = {
  canExport: boolean
  canOpenMovement?: boolean
  canOpenRemainings: boolean
  canOpenStorageHistory?: boolean
  capitalization: ProductCapitalization | null
  capitalizationError: string | null
  capitalizationItemColumns?: DataTableColumn<CapitalizationOverviewItem>[]
  detailMode: 'view' | 'remainings'
  document: ProductIncomeDocument | null
  documentInfoError: string | null
  exportingNetId: string | null
  isLoadingCapitalization: boolean
  isLoadingDocumentInfo: boolean
  isLoadingRemainings: boolean
  itemColumns?: DataTableColumn<ProductIncomeItem>[]
  onClose: () => void
  onExport: (document: ProductIncomeDocument) => void
  onLoadRemainings: (document: ProductIncomeDocument) => void
  onOpenMovementHistory?: (product: MovementHistoryProduct) => void
  onOpenStorageLocationHistory?: (product: MovementHistoryProduct) => void
  remainingColumns?: DataTableColumn<RemainingConsignment>[]
  remainings: RemainingConsignment[]
  remainingsError: string | null
}

export function ProductIncomeDocumentDrawer({
  canExport,
  canOpenMovement = false,
  canOpenRemainings,
  canOpenStorageHistory = false,
  capitalization,
  capitalizationError,
  capitalizationItemColumns,
  detailMode,
  documentInfoError,
  document,
  exportingNetId,
  isLoadingCapitalization,
  isLoadingDocumentInfo,
  isLoadingRemainings,
  itemColumns,
  remainingColumns,
  remainings,
  remainingsError,
  onClose,
  onExport,
  onLoadRemainings,
  onOpenMovementHistory = noopProductHandler,
  onOpenStorageLocationHistory = noopProductHandler,
}: ProductIncomeDocumentDrawerProps) {
  const { t } = useI18n()
  const fallbackCapitalizationColumns = useCapitalizationOverviewColumns()
  const fallbackItemColumns = useProductIncomeItemColumns({
    canOpenMovement,
    canOpenStorageHistory,
    onOpenMovementHistory,
    onOpenStorageLocationHistory,
  })
  const fallbackRemainingColumns = useRemainingConsignmentColumns({
    canOpenMovement,
    canOpenStorageHistory,
    onOpenMovementHistory,
    onOpenStorageLocationHistory,
  })

  const resolvedCapitalizationColumns = capitalizationItemColumns ?? fallbackCapitalizationColumns
  const resolvedItemColumns = itemColumns ?? fallbackItemColumns
  const resolvedRemainingColumns = remainingColumns ?? fallbackRemainingColumns

  const row = document ? mapDocumentRow(document) : null
  const sourceLink = document ? getPrimaryProductIncomeSourceLink(document) : null
  const overviewKind = document ? getOverviewKind(document) : 'document'
  const deferredOverviewNote = document ? getDeferredOverviewNote(document, t) : null
  const activeItems = useMemo(
    () => (document ? getActiveProductIncomeItems(document) : []),
    [document],
  )
  const returnAgreement = useMemo(
    () =>
      activeItems.find((item) => item.SaleReturnItem)?.SaleReturnItem?.OrderItem?.Order?.Sale
        ?.ClientAgreement?.Agreement ?? null,
    [activeItems],
  )

  return (
    <AppDrawer
      opened={Boolean(document)}
      position="right"
      size="wide"
      title={<span className="product-income-document-title">{t('Документ приходу')}</span>}
      onClose={onClose}
    >
      {document && row && (
        <div className="product-income-document-detail">
          <DocumentDetailLayout
            variant="inventory"
            summary={
              <DocumentDetailSummary
                variant="inventory"
                eyebrow={t('Документ')}
                title={document.Number ? `№ ${document.Number}` : displayValue(document.Number)}
                status={
                  row.docState ? (
                    <DocumentDetailChip
                      tone={row.docState === t('Виконано') ? 'success' : 'danger'}
                      icon={row.docState === t('Виконано') ? <Check size={13} /> : <X size={13} />}
                    >
                      {row.docState}
                    </DocumentDetailChip>
                  ) : null
                }
                meta={
                  <>
                    {document.FromDate ? (
                      <span className="income-document-date">
                        <CalendarDays size={13} />
                        {formatDateTime(document.FromDate)}
                      </span>
                    ) : null}
                    {row.type ? <TableChip value={row.type} /> : null}
                    {overviewKind !== 'saleReturn' && (
                      <DocumentDetailChip>
                        {t('Кількість')}: {formatAmount(row.qty)}
                      </DocumentDetailChip>
                    )}
                  </>
                }
                metrics={
                  <div className="document-detail-metric">
                    <span>
                      {t(overviewKind === 'saleReturn' ? 'Сума повернення' : 'Сума документа')}
                    </span>
                    <strong>
                      {row.amount == null ? '—' : formatMoney(row.amount)}{' '}
                      <TableChip tone="source" value={row.currency} />
                    </strong>
                  </div>
                }
              />
            }
            actions={
              <Group justify="flex-end" gap="xs">
                {sourceLink && (
                  <Button
                    component={Link}
                    leftSection={<ExternalLink size={16} />}
                    to={sourceLink}
                    variant="default"
                    className="document-detail-secondary-action"
                  >
                    {t('Джерело')}
                  </Button>
                )}
                {canExport ? (
                  <Button
                    disabled={!document.NetUid}
                    leftSection={<Download size={16} />}
                    loading={exportingNetId === document.NetUid}
                    variant="default"
                    className="document-detail-secondary-action"
                    onClick={() => onExport(document)}
                  >
                    {t('Експорт')}
                  </Button>
                ) : null}
                {canOpenRemainings ? (
                  <Button
                    disabled={!document.NetUid || isLoadingRemainings}
                    loading={isLoadingRemainings}
                    variant="default"
                    className="document-detail-secondary-action"
                    leftSection={<Layers size={16} />}
                    onClick={() => onLoadRemainings(document)}
                  >
                    {t('Залишки за партіями')}
                  </Button>
                ) : null}
              </Group>
            }
          >
            {overviewKind === 'saleReturn' ? (
              <DocumentDetailSection title={t('Реквізити документа')} stacked>
                <div className="income-return-metadata">
                  <DocumentDetailRow label={t('Клієнт')} value={row.client} wide />
                  <IncomeMetadataChip
                    label={t('Організація')}
                    tone="product"
                    value={row.organization}
                  />
                  <IncomeMetadataChip
                    label={t('Склад')}
                    tone="storage"
                    value={document.Storage?.Name}
                  />
                  <IncomeMetadataChip
                    label={t('Відповідальний')}
                    tone="warning"
                    value={getEntityName(document.User)}
                  />
                  <IncomeMetadataChip
                    label={t('Повернення')}
                    tone="document"
                    value={row.invNumber}
                  />
                  <DocumentDetailRow
                    label={t('Дата повернення')}
                    mono
                    value={formatDateTime(row.invDate)}
                  />
                  <IncomeMetadataChip
                    label={t('Угода')}
                    tone="neutral"
                    value={returnAgreement?.Name}
                  />
                  {row.comment || document.Comment ? (
                    <DocumentDetailRow
                      label={t('Коментар')}
                      value={row.comment || document.Comment}
                      wide
                    />
                  ) : null}
                </div>
              </DocumentDetailSection>
            ) : (
              <div className="document-detail-columns">
                <DocumentDetailSection title={t('Документ')}>
                  <IncomeMetadataChip
                    label={t('Номер інвойсу')}
                    tone="document"
                    value={row.invNumber}
                  />
                  <DocumentDetailRow
                    label={t('Дата інвойсу')}
                    mono
                    value={formatDateTime(row.invDate)}
                  />
                  <DocumentDetailRow
                    label={t('Дата МД')}
                    mono
                    value={formatDateTime(row.specificationDate)}
                  />
                  {row.comment || document.Comment ? (
                    <DocumentDetailRow
                      label={t('Коментар')}
                      value={row.comment || document.Comment}
                      wide
                    />
                  ) : null}
                </DocumentDetailSection>

                <DocumentDetailSection title={t('Учасники та склад')}>
                  <IncomeMetadataChip
                    label={t('Постачальник / клієнт')}
                    tone="document"
                    value={row.client}
                  />
                  <IncomeMetadataChip
                    label={t('Організація')}
                    tone="product"
                    value={row.organization}
                  />
                  <IncomeMetadataChip
                    label={t('Склад')}
                    tone="storage"
                    value={document.Storage?.Name}
                  />
                  <IncomeMetadataChip
                    label={t('Відповідальний')}
                    tone="warning"
                    value={getEntityName(document.User)}
                  />
                </DocumentDetailSection>
              </div>
            )}

            {detailMode === 'view' && deferredOverviewNote && (
              <Alert color={CREATE_ACTION_COLOR} icon={<CircleAlert size={18} />} variant="light">
                {deferredOverviewNote}
              </Alert>
            )}

            {detailMode === 'view' && overviewKind === 'capitalization' && (
              <CapitalizationOverview
                capitalization={capitalization}
                error={capitalizationError}
                isLoading={isLoadingCapitalization}
                itemColumns={resolvedCapitalizationColumns}
              />
            )}

            {detailMode === 'view' && overviewKind === 'actReconciliation' && (
              <ActReconciliationOverview document={document} isLoading={isLoadingDocumentInfo} />
            )}

            {detailMode === 'view' && overviewKind === 'saleReturn' && (
              <SaleReturnOverview document={document} />
            )}

            {detailMode === 'view' && (
              <details className="income-warehouse-details" open={overviewKind !== 'saleReturn'}>
                <summary hidden={overviewKind !== 'saleReturn'}>
                  {t('Позиції складського обліку')} <TableChip value={activeItems.length} />
                </summary>
                <DocumentDetailSection
                  stacked
                  subtitle={String(activeItems.length)}
                  title={t('Позиції документа')}
                >
                  {documentInfoError && (
                    <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
                      {documentInfoError}
                    </Alert>
                  )}
                  <DataTable
                    columns={resolvedItemColumns}
                    data={activeItems}
                    defaultLayout={ITEMS_TABLE_DEFAULT_LAYOUT}
                    emptyText={t('Позицій не знайдено')}
                    getRowId={(item, index) => String(item.NetUid || item.Id || index)}
                    isLoading={isLoadingDocumentInfo}
                    layoutVersion="product-income-document-items-2"
                    loadingText={t('Завантаження позицій документа')}
                    maxHeight={320}
                    minWidth={720}
                    showToolbar={false}
                    tableId="product-income-document-items"
                  />
                </DocumentDetailSection>
              </details>
            )}

            {detailMode === 'remainings' && (
              <DocumentDetailSection
                stacked
                subtitle={String(remainings.length)}
                title={t('Залишки за партіями')}
              >
                {documentInfoError && (
                  <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
                    {documentInfoError}
                  </Alert>
                )}
                {remainingsError && (
                  <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
                    {remainingsError}
                  </Alert>
                )}
                <DataTable
                  columns={resolvedRemainingColumns}
                  data={remainings}
                  defaultLayout={REMAININGS_TABLE_DEFAULT_LAYOUT}
                  emptyText={t('Залишків по партіях не знайдено')}
                  getRowId={(remaining, index) =>
                    String(
                      remaining.NetUid ||
                        `${remaining.Product?.VendorCode || ''}-${remaining.StorageName || ''}-${index}`,
                    )
                  }
                  isLoading={isLoadingRemainings}
                  layoutVersion="product-income-document-remainings-2"
                  loadingText={t('Завантаження залишків')}
                  maxHeight={360}
                  minWidth={1180}
                  showToolbar={false}
                  tableId="product-income-document-remainings"
                />
              </DocumentDetailSection>
            )}
          </DocumentDetailLayout>
        </div>
      )}
    </AppDrawer>
  )
}

export default ProductIncomeDocumentDrawer

function IncomeMetadataChip({
  label,
  value,
  tone,
}: {
  label: string
  value?: string | null
  tone: TableChipTone
}) {
  return (
    <div className="document-detail-row">
      <span className="document-detail-row__label">{label}</span>
      <span className="document-detail-row__value">
        <TableChip tone={tone} value={value || '—'} />
      </span>
    </div>
  )
}

function CapitalizationOverview({
  capitalization,
  error,
  isLoading,
  itemColumns,
}: {
  capitalization: ProductCapitalization | null
  error: string | null
  isLoading: boolean
  itemColumns: DataTableColumn<CapitalizationOverviewItem>[]
}) {
  const { t } = useI18n()
  const items = capitalization?.ProductCapitalizationItems || []

  return (
    <DocumentDetailSection
      stacked
      subtitle={
        <>
          {displayValue(capitalization?.Number)} ·{' '}
          <span className="app-money app-money-meta">
            {formatMoney(capitalization?.TotalAmount)}
          </span>
        </>
      }
      title={t('Прихідна накладна (Оприходування)')}
    >
      {error && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      )}
      <DataTable
        columns={itemColumns}
        data={items}
        emptyText={t('Позицій не знайдено')}
        getRowId={(item, index) => String(item.NetUid || item.Id || index)}
        isLoading={isLoading}
        layoutVersion="product-income-capitalization-overview-1"
        loadingText={t('Завантаження позицій оприбуткування')}
        maxHeight={320}
        minWidth={760}
        showToolbar={false}
        tableId="product-income-capitalization-overview"
      />

      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
        <DocumentDetailRow
          label={t('Вся кількість')}
          mono
          value={formatAmount(sumRows(items, (item) => item.Qty))}
        />
        <DocumentDetailRow
          label={t('Загальна сума')}
          mono
          value={formatMoney(sumRows(items, (item) => item.TotalAmount))}
        />
        <DocumentDetailRow
          label={t('Загальна вага')}
          mono
          value={formatAmount(sumRows(items, (item) => (item.Weight || 0) * (item.Qty || 0)))}
        />
      </SimpleGrid>
    </DocumentDetailSection>
  )
}

function useCapitalizationOverviewColumns(): DataTableColumn<CapitalizationOverviewItem>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<CapitalizationOverviewItem>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Код'),
        width: 140,
        minWidth: 120,
        accessor: (item) => item.Product?.VendorCode || item.ProductVendorCode,
        cell: (item) => (
          <TableChip
            tone="product"
            value={displayValue(item.Product?.VendorCode || item.ProductVendorCode)}
          />
        ),
      },
      {
        id: 'productName',
        header: t('Назва'),
        width: 300,
        minWidth: 220,
        accessor: (item) => item.Product?.Name || item.ProductName,
        cell: (item) => (
          <Text size="sm" lineClamp={2}>
            {displayValue(item.Product?.Name || item.ProductName)}
          </Text>
        ),
      },
      {
        id: 'weight',
        header: t('Вага'),
        width: 116,
        minWidth: 104,
        align: 'right',
        accessor: (item) => item.Weight,
        cell: (item) => (
          <Text className="app-money" size="sm" ta="right">
            {formatAmount(item.Weight)}
          </Text>
        ),
      },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 110,
        minWidth: 96,
        align: 'right',
        accessor: (item) => item.Qty,
        cell: (item) => (
          <Text className="app-money" size="sm" ta="right">
            {formatAmount(item.Qty)}
          </Text>
        ),
      },
      {
        id: 'unitPrice',
        header: t('Ціна'),
        width: 116,
        minWidth: 104,
        align: 'right',
        accessor: (item) => item.UnitPrice,
        cell: (item) => (
          <Text className="app-money" size="sm" ta="right">
            {formatMoney(item.UnitPrice)}
          </Text>
        ),
      },
      {
        id: 'amount',
        header: t('Сума'),
        width: 124,
        minWidth: 108,
        align: 'right',
        accessor: (item) => item.TotalAmount,
        cell: (item) => (
          <Text className="app-money" size="sm" ta="right">
            {formatMoney(item.TotalAmount)}
          </Text>
        ),
      },
      {
        id: 'remainingQty',
        header: t('Залишок'),
        width: 116,
        minWidth: 104,
        align: 'right',
        accessor: (item) => item.RemainingQty,
        cell: (item) => (
          <Text className="app-money" size="sm" ta="right">
            {formatAmount(item.RemainingQty)}
          </Text>
        ),
      },
    ],
    [t],
  )
}

function SaleReturnOverview({ document }: { document: ProductIncomeDocument }) {
  const { t } = useI18n()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const items = useMemo(
    () => getActiveProductIncomeItems(document).filter((item) => item.SaleReturnItem),
    [document],
  )
  const firstItem = items[0]?.SaleReturnItem
  const agreement = firstItem?.OrderItem?.Order?.Sale?.ClientAgreement?.Agreement
  const totals = getIncomeReturnTotals(document)
  const currencyCode = totals.currency
  const isVat = Boolean(agreement?.WithVATAccounting)
  const totalAmount = totals.amount
  const vatAmounts = items.map((item) => item.SaleReturnItem?.VatAmount)
  const totalVat =
    vatAmounts.length > 0 && vatAmounts.every(isFiniteNumber)
      ? vatAmounts.reduce((total, amount) => total + amount, 0)
      : undefined
  const columns = useMemo(() => getSaleReturnOverviewColumns(t, isVat), [isVat, t])

  return (
    <DocumentDetailSection
      actions={<div className="income-document-table-tools" ref={setTableToolbarSlot} />}
      stacked
      title={t('Товари повернення')}
    >
      {items.length === 0 ? (
        <Text c="dimmed" size="sm">
          {t('Позицій не знайдено')}
        </Text>
      ) : (
        <DataTable
          toolbarPortalTarget={tableToolbarSlot}
          columns={columns}
          data={items}
          defaultLayout={SALE_RETURN_ITEMS_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Позицій не знайдено')}
          getRowId={(item) => getSaleReturnIncomeItemKey(item)}
          layoutVersion="product-income-sale-return-items-2"
          maxHeight={420}
          minWidth={isVat ? 880 : 744}
          tableId="product-income-sale-return-items"
        />
      )}

      <SimpleGrid
        className="income-return-totals"
        cols={{ base: 1, sm: 2, md: 4 }}
        spacing={12}
        verticalSpacing={8}
      >
        <DocumentDetailRow label={t('Всього позицій')} mono value={String(items.length)} />
        <DocumentDetailRow
          label={t('Вся кількість')}
          mono
          value={totals.qty == null ? '—' : formatAmount(totals.qty)}
        />
        <DocumentDetailRow
          label={t('Загальна сума')}
          mono
          value={
            <Group component="span" gap={8}>
              <span>{totalAmount == null ? '—' : formatMoney(totalAmount)}</span>
              <TableChip tone="source" value={currencyCode} />
            </Group>
          }
        />
        {isVat && (
          <DocumentDetailRow
            label={t('ПДВ')}
            mono
            value={totalVat == null ? '—' : formatMoney(totalVat)}
          />
        )}
      </SimpleGrid>
    </DocumentDetailSection>
  )
}

function getSaleReturnOverviewColumns(
  t: (value: string) => string,
  isVat: boolean,
): DataTableColumn<ProductIncomeItem>[] {
  return [
    {
      id: 'vendorCode',
      header: t('Код товару'),
      width: 140,
      minWidth: 120,
      accessor: (item) => item.SaleReturnItem?.OrderItem?.Product?.VendorCode,
      cell: (item) => (
        <TableChip
          tone="product"
          value={displayValue(item.SaleReturnItem?.OrderItem?.Product?.VendorCode)}
        />
      ),
    },
    {
      id: 'name',
      header: t('Назва товару'),
      width: 320,
      minWidth: 240,
      accessor: (item) => item.SaleReturnItem?.OrderItem?.Product?.Name,
      cell: (item) => (
        <Text size="sm" lineClamp={2}>
          {displayValue(item.SaleReturnItem?.OrderItem?.Product?.Name)}
        </Text>
      ),
    },
    {
      id: 'qty',
      header: t('Кількість'),
      width: 110,
      minWidth: 96,
      align: 'right',
      accessor: (item) => item.SaleReturnItem?.Qty ?? item.Qty,
      cell: (item) => (
        <Text className="app-money" size="sm" ta="right">
          {formatAmount(item.SaleReturnItem?.Qty ?? item.Qty)}
        </Text>
      ),
    },
    {
      id: 'amount',
      header: t('Сума, EUR'),
      width: 124,
      minWidth: 108,
      align: 'right',
      accessor: (item) => item.SaleReturnItem?.Amount,
      cell: (item) => (
        <Text className="app-money" size="sm" ta="right">
          {formatMoney(item.SaleReturnItem?.Amount)}
        </Text>
      ),
    },
    ...(isVat
      ? [
          {
            id: 'vat',
            header: t('ПДВ'),
            width: 124,
            minWidth: 108,
            align: 'right' as const,
            accessor: (item: ProductIncomeItem) => item.SaleReturnItem?.VatAmount,
            cell: (item: ProductIncomeItem) => (
              <Text className="app-money" size="sm" ta="right">
                {formatMoney(item.SaleReturnItem?.VatAmount)}
              </Text>
            ),
          },
        ]
      : []),
  ]
}

function ActReconciliationOverview({
  document,
  isLoading,
}: {
  document: ProductIncomeDocument
  isLoading: boolean
}) {
  const { t } = useI18n()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const rows = useMemo(() => getActReconciliationOverviewRows(document), [document])
  const columns = useMemo<DataTableColumn<ActReconciliationOverviewRow>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Код'),
        width: 140,
        minWidth: 120,
        accessor: (row) => row.vendorCode,
        cell: (row) => <TableChip tone="product" value={displayValue(row.vendorCode)} />,
      },
      {
        id: 'productName',
        header: t('Назва'),
        width: 300,
        minWidth: 220,
        accessor: (row) => row.productName,
        cell: (row) => (
          <Text size="sm" lineClamp={2}>
            {displayValue(row.productName)}
          </Text>
        ),
      },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 110,
        minWidth: 96,
        align: 'right',
        accessor: (row) => row.qty,
        cell: (row) => (
          <Text className="app-money" size="sm" ta="right">
            {formatAmount(row.qty)}
          </Text>
        ),
      },
      {
        id: 'unitPrice',
        header: t('Ціна'),
        width: 116,
        minWidth: 104,
        align: 'right',
        accessor: (row) => row.unitPrice,
        cell: (row) => (
          <Text className="app-money" size="sm" ta="right">
            {formatMoney(row.unitPrice)}
          </Text>
        ),
      },
      {
        id: 'netWeight',
        header: t('Вага нетто'),
        width: 120,
        minWidth: 108,
        align: 'right',
        accessor: (row) => row.netWeight,
        cell: (row) => (
          <Text className="app-money" size="sm" ta="right">
            {formatAmount(row.netWeight)}
          </Text>
        ),
      },
      {
        id: 'amount',
        header: t('Сума'),
        width: 124,
        minWidth: 108,
        align: 'right',
        accessor: (row) => row.amount,
        cell: (row) => (
          <Text className="app-money" size="sm" ta="right">
            {formatMoney(row.amount)}
          </Text>
        ),
      },
    ],
    [t],
  )

  return (
    <DocumentDetailSection
      actions={<div className="income-document-table-tools" ref={setTableToolbarSlot} />}
      stacked
      subtitle={
        <>
          {displayValue(document.Number)} ·{' '}
          <span className="app-money app-money-meta">{formatMoney(document.TotalNetPrice)}</span>
        </>
      }
      title={t('Прихідна накладна (акт звірки)')}
    >
      <DataTable
        toolbarPortalTarget={tableToolbarSlot}
        columns={columns}
        data={rows}
        emptyText={t('Позицій не знайдено')}
        getRowId={(row) => row.key}
        isLoading={isLoading}
        layoutVersion="product-income-act-reconciliation-overview-1"
        loadingText={t('Завантаження позицій акта звірки')}
        maxHeight={320}
        minWidth={820}
        tableId="product-income-act-reconciliation-overview"
      />

      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
        <DocumentDetailRow label={t('Всього товарів')} value={rows.length} />
        <DocumentDetailRow
          label={t('Вся кількість')}
          mono
          value={formatAmount(document.TotalQty)}
        />
        <DocumentDetailRow
          label={t('Вага нетто')}
          value={formatAmount(
            document.TotalNetWeight || sumRows(rows, (row) => row.netWeight),
          )}
        />
        <DocumentDetailRow label={t('Сума')} mono value={formatMoney(document.TotalNetPrice)} />
      </SimpleGrid>
    </DocumentDetailSection>
  )
}

function useProductIncomeItemColumns({
  canOpenMovement,
  canOpenStorageHistory,
  onOpenMovementHistory,
  onOpenStorageLocationHistory,
}: {
  canOpenMovement: boolean
  canOpenStorageHistory: boolean
  onOpenMovementHistory: (product: MovementHistoryProduct) => void
  onOpenStorageLocationHistory: (product: MovementHistoryProduct) => void
}): DataTableColumn<ProductIncomeItem>[] {
  const { t } = useI18n()
  const handlersRef = useRef({ onOpenMovementHistory, onOpenStorageLocationHistory })

  useEffect(() => {
    handlersRef.current = { onOpenMovementHistory, onOpenStorageLocationHistory }
  })

  return useMemo<DataTableColumn<ProductIncomeItem>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Код товару'),
        width: 140,
        minWidth: 120,
        accessor: getItemProductCode,
        cell: (item) => (
          <TableChip tone="document" value={displayValue(getItemProductCode(item))} />
        ),
      },
      {
        id: 'productName',
        header: t('Товар'),
        width: 280,
        minWidth: 220,
        accessor: getItemProductName,
        cell: (item) => (
          <Text size="sm" lineClamp={2}>
            {displayValue(getItemProductName(item))}
          </Text>
        ),
      },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 110,
        minWidth: 96,
        align: 'right',
        accessor: (item) => item.Qty ?? item.PackingListPackageOrderItem?.Qty,
        cell: (item) => (
          <Text className="app-money" size="sm" ta="right">
            {formatAmount(item.Qty ?? item.PackingListPackageOrderItem?.Qty)}
          </Text>
        ),
      },
      {
        id: 'comment',
        header: t('Коментар'),
        width: 220,
        minWidth: 160,
        accessor: getItemComment,
        cell: (item) => displayValue(getItemComment(item)),
      },
      {
        id: 'actions',
        header: '',
        width: 96,
        minWidth: 88,
        align: 'center',
        enableSorting: false,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        cell: (item) => (
          <ProductHistoryActionButtons
            canOpenMovement={canOpenMovement}
            canOpenStorageHistory={canOpenStorageHistory}
            product={getMovementHistoryProductFromNamedEntity(getIncomeItemProduct(item))}
            onOpenMovementHistory={(product) =>
              handlersRef.current.onOpenMovementHistory(product)
            }
            onOpenStorageLocationHistory={(product) =>
              handlersRef.current.onOpenStorageLocationHistory(product)
            }
          />
        ),
      },
    ],
    [canOpenMovement, canOpenStorageHistory, t],
  )
}

function useRemainingConsignmentColumns({
  canOpenMovement,
  canOpenStorageHistory,
  onOpenMovementHistory,
  onOpenStorageLocationHistory,
}: {
  canOpenMovement: boolean
  canOpenStorageHistory: boolean
  onOpenMovementHistory: (product: MovementHistoryProduct) => void
  onOpenStorageLocationHistory: (product: MovementHistoryProduct) => void
}): DataTableColumn<RemainingConsignment>[] {
  const { t } = useI18n()
  const handlersRef = useRef({ onOpenMovementHistory, onOpenStorageLocationHistory })

  useEffect(() => {
    handlersRef.current = { onOpenMovementHistory, onOpenStorageLocationHistory }
  })

  return useMemo<DataTableColumn<RemainingConsignment>[]>(
    () => [
      {
        id: 'storage',
        header: t('Склад'),
        width: 150,
        minWidth: 120,
        accessor: (item) => item.StorageName,
        cell: (item) => <TableChip tone="storage" value={displayValue(item.StorageName)} />,
      },
      {
        id: 'productCode',
        header: t('Код'),
        width: 120,
        minWidth: 104,
        accessor: (item) => item.Product?.VendorCode,
        cell: (item) => (
          <TableChip tone="product" value={displayValue(item.Product?.VendorCode)} />
        ),
      },
      {
        id: 'productName',
        header: t('Товар'),
        width: 240,
        minWidth: 200,
        accessor: (item) => getEntityName(item.Product),
        cell: (item) => (
          <Text size="sm" lineClamp={2}>
            {displayValue(getEntityName(item.Product))}
          </Text>
        ),
      },
      {
        id: 'supplier',
        header: t('Постачальник'),
        width: 220,
        minWidth: 180,
        accessor: (item) => item.SupplierName,
        cell: (item) => displayValue(item.SupplierName),
      },
      {
        id: 'fromDate',
        header: t('Дата'),
        width: 144,
        minWidth: 124,
        accessor: (item) => item.FromDate,
        cell: (item) => formatDateTime(item.FromDate),
      },
      {
        id: 'invoiceNumber',
        header: t('Інвойс'),
        width: 150,
        minWidth: 120,
        accessor: (item) => item.InvoiceNumber,
        cell: (item) => <TableChip tone="document" value={displayValue(item.InvoiceNumber)} />,
      },
      {
        id: 'remainingQty',
        header: t('Залишок'),
        width: 108,
        minWidth: 96,
        align: 'right',
        accessor: (item) => item.RemainingQty,
        cell: (item) => (
          <Text className="app-money" size="sm" ta="right">
            {formatAmount(item.RemainingQty)}
          </Text>
        ),
      },
      {
        id: 'netPrice',
        header: t('Ціна нетто'),
        width: 120,
        minWidth: 104,
        align: 'right',
        accessor: (item) => item.NetPrice,
        cell: (item) => (
          <Text className="app-money" size="sm" ta="right">
            {formatMoney(item.NetPrice)}
          </Text>
        ),
      },
      {
        id: 'totalNetPrice',
        header: t('Сума нетто (інвойса)'),
        width: 124,
        minWidth: 112,
        align: 'right',
        accessor: (item) => item.TotalNetPrice,
        cell: (item) => (
          <Text className="app-money" size="sm" ta="right">
            {formatMoney(item.TotalNetPrice)}
          </Text>
        ),
      },
      {
        id: 'grossUnitPrice',
        header: t('Сума брутто УО'),
        width: 130,
        minWidth: 112,
        align: 'right',
        accessor: (item) => item.GrossPrice,
        cell: (item) => (
          <Text className="app-money" size="sm" ta="right">
            {formatMoney(item.GrossPrice)}
          </Text>
        ),
      },
      {
        id: 'accountingGrossPrice',
        header: t('Сума брутто БО'),
        width: 130,
        minWidth: 112,
        align: 'right',
        accessor: (item) => item.AccountingGrossPrice,
        cell: (item) => (
          <Text className="app-money" size="sm" ta="right">
            {formatMoney(item.AccountingGrossPrice)}
          </Text>
        ),
      },
      {
        id: 'currency',
        header: t('Валюта'),
        width: 94,
        minWidth: 82,
        accessor: (item) => item.CurrencyName,
        cell: (item) => <TableChip tone="source" value={displayValue(item.CurrencyName)} />,
      },
      {
        id: 'incomeInvoiceNumber',
        header: t('Номер прихідної накладної'),
        width: 150,
        minWidth: 130,
        accessor: (item) => item.ProductIncomeNumber,
        cell: (item) => (
          <TableChip tone="document" value={displayValue(item.ProductIncomeNumber)} />
        ),
      },
      {
        id: 'organization',
        header: t('Організація'),
        width: 180,
        minWidth: 150,
        accessor: (item) => item.OrganizationName,
        cell: (item) => <TableChip tone="product" value={item.OrganizationName} />,
      },
      {
        id: 'weight',
        header: t('Вага'),
        width: 94,
        minWidth: 82,
        align: 'right',
        accessor: (item) => item.Weight,
        cell: (item) => (
          <Text className="app-money" size="sm" ta="right">
            {formatAmount(item.Weight)}
          </Text>
        ),
      },
      {
        id: 'actions',
        header: '',
        width: 96,
        minWidth: 88,
        align: 'center',
        enableSorting: false,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        cell: (item) => (
          <ProductHistoryActionButtons
            canOpenMovement={canOpenMovement}
            canOpenStorageHistory={canOpenStorageHistory}
            product={getMovementHistoryProductFromNamedEntity(item.Product)}
            onOpenMovementHistory={(product) =>
              handlersRef.current.onOpenMovementHistory(product)
            }
            onOpenStorageLocationHistory={(product) =>
              handlersRef.current.onOpenStorageLocationHistory(product)
            }
          />
        ),
      },
    ],
    [canOpenMovement, canOpenStorageHistory, t],
  )
}

function ProductHistoryActionButtons({
  canOpenMovement,
  canOpenStorageHistory,
  product,
  onOpenMovementHistory,
  onOpenStorageLocationHistory,
}: {
  canOpenMovement: boolean
  canOpenStorageHistory: boolean
  product: MovementHistoryProduct
  onOpenMovementHistory: (product: MovementHistoryProduct) => void
  onOpenStorageLocationHistory: (product: MovementHistoryProduct) => void
}) {
  const { t } = useI18n()
  const hasProductNetUid = Boolean(product.NetUid)
  const missingProductLabel = t('У товару немає NetUid')

  return (
    <Group gap={4} justify="flex-end" wrap="nowrap">
      {canOpenStorageHistory ? (
        <TableRowAction
          action="history"
          disabled={!hasProductNetUid}
          hint={hasProductNetUid ? undefined : missingProductLabel}
          label={t('Історія місця зберігання')}
          onClick={() => onOpenStorageLocationHistory(product)}
        />
      ) : null}
      {canOpenMovement ? (
        <TableRowAction
          action="transfer"
          disabled={!hasProductNetUid}
          hint={hasProductNetUid ? undefined : missingProductLabel}
          label={t('Рух товару')}
          onClick={() => onOpenMovementHistory(product)}
        />
      ) : null}
    </Group>
  )
}
