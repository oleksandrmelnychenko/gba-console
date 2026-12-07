import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Checkbox,
  Menu,
  Popover,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { ArrowLeftRight, Check, ChevronDown, CircleAlert, ClipboardList, FileText, Globe, History, Lock, LockOpen, Pencil, Plus, Printer, Receipt, RotateCcw, Search, Tag, TriangleAlert, Truck, X } from 'lucide-react'
import {
  Fragment,
  lazy,
  memo,
  Suspense,
  useMemo,
  type CSSProperties,
} from 'react'
import { formatUrlCsvParam, useUrlQuerySync } from '../../../shared/routing/useUrlQuerySync'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { TableChip } from '../../../shared/ui/TableChip'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { TransporterIcon } from '../../../shared/transporter-icons/TransporterIcon'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { saleAgreementLabel, saleAgreementTitle } from '../../../shared/saleAgreementLabel'
import './sales-grid.css'
import './sale-detail-sheet.css'
import { Can } from '../../auth/components/Can'
import { usePermissions } from '../../auth/usePermissions'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import {
  getSalesUkraineDeliveryDetails,
  getSalesUkraineEditDetails,
} from '../api/salesUkraineApi'
import { getEurToUahNote } from '../eurToUahNote'
import { getSaleDiscountSummary } from '../saleDiscounts'
import { isDiscountPercentageEditableSaleLifecycle } from '../saleStatus'
import { SalesClientSearch } from '../components/SalesClientSearch'
import { SaleSummaryDrawer } from '../components/SaleSummaryDrawer'
import { useSalesUkrainePageController } from '../hooks/useSalesUkrainePageController'
import type {
  SalesUkraineOrderItem,
  SalesUkraineSale,
  SalesUkraineStatusFilter,
  SalesUkraineUserFilter,
} from '../types'
import {
  displayValue,
  formatAmount,
  formatCompactPercent,
  formatDate,
  formatTime,
  getBaseDiscountTooltip,
  getNumber,
  getOrderItemCount,
  getPaymentStatusColor,
  getPaymentStatusLabel,
  getRetailClientLine,
  getRetailPaymentSuffix,
  getSaleActionAvailability,
  getSaleClientDisplayName,
  getSaleCurrencyCode,
  getSaleDate,
  getSaleStatusKey,
  getSaleStatusLabel,
  getSaleStatusPillClass,
  getSaleTransporterName,
  getSaleUserName,
  getSecondaryAmount,
  getSecondaryAmountCode,
  getTransporterImageUrl,
  hasAvailableSaleActions,
  isNewOrPackagingStatus,
  isNonVatEurAgreement,
  isSameSale,
  replaceSaleInList,
  SALES_FILTER_COMBOBOX_PROPS,
  SALES_FILTER_SCROLL_AREA_PROPS,
  SALES_GRID_HEAD_LABELS,
  SALES_PAGE_SIZE_OPTIONS,
  SALES_UKRAINE_AUDIT_DOCUMENT_API,
  SALES_UKRAINE_CONSIGNMENT_NOTE_API,
  type SaleRowActionsMenuState,
} from '../utils/salesUkrainePageHelpers'

const LazyConsignmentNoteSettingsDrawer = lazy(() =>
  import('../components/ConsignmentNoteSettingsDrawer').then((module) => ({ default: module.ConsignmentNoteSettingsDrawer })),
)
const LazyNewSaleWizard = lazy(() =>
  import('../components/new-sale-wizard/NewSaleWizard').then((module) => ({ default: module.NewSaleWizard })),
)
const LazySaleAuditDetail = lazy(() =>
  import('../../../shared/sale-audit/SaleAuditDetail').then((module) => ({ default: module.SaleAuditDetail })),
)
const LazySaleDetailsDrawer = lazy(() =>
  import('../components/SaleDetailsDrawer').then((module) => ({ default: module.SaleDetailsDrawer })),
)
const LazySaleDiscountModal = lazy(() =>
  import('../components/SaleDiscountModal').then((module) => ({ default: module.SaleDiscountModal })),
)
const LazySaleDocumentsMenu = lazy(() =>
  import('../components/SaleDocumentsMenu').then((module) => ({ default: module.SaleDocumentsMenu })),
)
const LazySaleEditDrawer = lazy(() =>
  import('../components/SaleEditDrawer').then((module) => ({ default: module.SaleEditDrawer })),
)
const LazySaleExpandContent = lazy(() =>
  import('../components/SaleExpandContent').then((module) => ({ default: module.SaleExpandContent })),
)

export { SaleSummaryDrawer }

export function SalesUkrainePage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()
  const canViewSales = can(PermissionKeys.SalesUkraine.Sale.View)

  // Permission refresh also runs whenever the browser regains focus (including
  // after closing the native file picker). Keep the already-authorized page
  // mounted during that background refresh; unmounting it discards open
  // drawers and their selected File objects, which looks like a full reload.
  if (isLoading && !canViewSales) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!canViewSales) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду продажів України')}
      </Alert>
    )
  }

  return <SalesUkrainePageContent />
}

function SalesUkrainePageContent() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const canExportBeforePacking = can(
    PermissionKeys.SalesUkraine.Sale.ExportBeforePacking,
  )
  const canCreateSale = can(PermissionKeys.SalesUkraine.Sale.Create)
  const canConvertMergedToBill = can(PermissionKeys.SalesUkraine.Sale.ConvertMergedToBill)
  const canOpenSale = can(PermissionKeys.SalesUkraine.Sale.OpenDetails)
  const canEditSale = can(PermissionKeys.SalesUkraine.Sale.Edit)
  const canOpenDeliveryDetails = can(PermissionKeys.SalesUkraine.Sale.OpenDeliveryDetails)
  const canUnlock = can(PermissionKeys.SalesUkraine.Sale.Unlock)
  const canWillNotShip = can(PermissionKeys.SalesUkraine.Sale.UnlockForShipping)
  const canPrintConsignmentNote = can(PermissionKeys.SalesUkraine.Sale.PrintConsignmentNote)
  const canViewAudit = can(PermissionKeys.SalesUkraine.Sale.ViewAudit)
  const canOpenContextMenu = canEditSale
    || canOpenDeliveryDetails
    || canUnlock
    || canWillNotShip
    || canPrintConsignmentNote
    || canViewAudit
  const canExportSaleDocuments = can(PermissionKeys.SalesUkraine.Sale.ExportInvoice)
    || can(PermissionKeys.SalesUkraine.Sale.ExportShipmentList)
    || can(PermissionKeys.SalesUkraine.Sale.ExportPaymentInvoice)
    || can(PermissionKeys.SalesUkraine.Sale.ExportPz)
    || can(PermissionKeys.SalesUkraine.Sale.ExportRevisionDocuments)
  const {
    activeDraft,
    applyFilters,
    applySearchValue,
    auditError,
    auditLoading,
    auditSale,
    auditStatistic,
    closeAudit,
    closeSelectedSale,
    confirmState,
    consignmentSale,
    detailsSale,
    discountTarget,
    documentsMenuState,
    editShiftSale,
    error,
    expandedKeys,
    filterDraft,
    filteredOrganizationOptions,
    gridColumnsTemplate,
    handleDocumentsMenuClose,
    handleRowActionsMenuClose,
    handleRowItemDiscount,
    handleRowOpenActions,
    handleRowOpenAudit,
    handleRowOpenConsignment,
    handleRowOpenDetails,
    handleRowOpenDiscount,
    handleRowOpenDocuments,
    handleRowOpenEditShift,
    handleRowOpenEditor,
    handleRowOpenSale,
    handleRowToggleExpand,
    handleRowUnlock,
    handleRowWillNotShip,
    isConfirming,
    isLoading,
    isNewSaleOpen,
    managerSelectData,
    organisationQuery,
    organisationSummary,
    page,
    pageSize,
    reload,
    resetFilters,
    resetGridColumn,
    rowActionsMenuState,
    runConfirm,
    sales,
    selectedSale,
    setConfirmState,
    setConsignmentSale,
    setDetailsSale,
    setDiscountTarget,
    setEditShiftSale,
    setNewSaleOpen,
    setOrganisationQuery,
    setPage,
    setPageSize,
    setSales,
    setSelectedSale,
    setWizardEditSale,
    startGridColumnResize,
    statusSelectData,
    today,
    totalPages,
    weekAgo,
    wizardEditSale,
  } = useSalesUkrainePageController({
    canEditSale,
    canExportSaleDocuments,
    canOpenContextMenu,
    canOpenDeliveryDetails,
    canOpenSale,
    canPrintConsignmentNote,
    canUnlock,
    canViewAudit,
    canWillNotShip,
  })

  useUrlQuerySync({
    from: activeDraft.from !== weekAgo ? activeDraft.from : null,
    to: activeDraft.to !== today ? activeDraft.to : null,
    q: activeDraft.value.trim() || null,
    status: activeDraft.status !== 'all' ? activeDraft.status : null,
    client: activeDraft.clientId || null,
    orgs: formatUrlCsvParam(activeDraft.organisationIds),
    onlyMine: activeDraft.onlyMine ? '1' : null,
    ecom: activeDraft.forEcommerce ? '1' : null,
    page: page > 1 ? String(page) : null,
  })

  const toolbarRight = useMemo(
    () => (
      <Paginator
        isLoading={isLoading}
        page={page}
        pageSize={pageSize}
        pageSizeOptions={SALES_PAGE_SIZE_OPTIONS}
        totalPages={totalPages}
        onPageChange={setPage}
        onPageSizeChange={(nextPageSize) => {
          setPage(1)
          setPageSize(nextPageSize)
        }}
        onRefresh={() => reload()}
      />
    ),
    [isLoading, page, pageSize, reload, setPage, setPageSize, totalPages],
  )

  return (
    <Stack className="sales-ukraine-page" gap={0}>
      <div className="sales-dashboard-tab-content sales-ukraine-card">
        <Stack className="sales-ukraine-content" gap={0}>
          <div className="sales-filter-bar">
            <div className="app-filter-fields sales-filter-row has-create">
              <ToolbarDateRangeFilter
                from={filterDraft.from}
                to={filterDraft.to}
                onChange={(range) => applyFilters({ ...filterDraft, ...range })}
              />
              <TextInput
                className="sales-filter-search"
                aria-label={t('Пошук')}
                leftSection={<Search size={16} />}
                placeholder={t('Товар або номер продажу')}
                size="sm"
                value={filterDraft.value}
                onChange={(event) => applySearchValue(event.currentTarget.value)}
              />
              <SalesClientSearch
                className="sales-filter-control sales-filter-client"
                label={t('Клієнт')}
                placeholder={t('Пошук клієнта')}
                value={filterDraft.clientId}
                onChange={(clientId) => applyFilters({ ...filterDraft, clientId })}
              />
              <Select
                allowDeselect={false}
                className="sales-filter-control sales-filter-status"
                comboboxProps={SALES_FILTER_COMBOBOX_PROPS}
                data={statusSelectData}
                label={t('Статус')}
                scrollAreaProps={SALES_FILTER_SCROLL_AREA_PROPS}
                size="sm"
                value={filterDraft.status}
                onChange={(value) => applyFilters({ ...filterDraft, status: (value as SalesUkraineStatusFilter | null) || 'all' })}
              />
              <Select
                allowDeselect={false}
                className="sales-filter-control sales-filter-manager"
                comboboxProps={SALES_FILTER_COMBOBOX_PROPS}
                data={managerSelectData}
                label={t('Менеджер')}
                scrollAreaProps={SALES_FILTER_SCROLL_AREA_PROPS}
                size="sm"
                value={filterDraft.onlyMine ? 'Self' : 'All'}
                onChange={(value) =>
                  applyFilters({ ...filterDraft, onlyMine: ((value as SalesUkraineUserFilter | null) || 'All') === 'Self' })
                }
              />
              <div className="app-filter-field sales-filter-control sales-filter-organisation-picker">
                <span className="app-filter-label sales-filter-label">{t('Організація')}</span>
                <div className="sales-filter-organisation-input">
                  <Popover position="bottom-start" shadow="md" width={320} withinPortal>
                    <Popover.Target>
                      <button
                        className={`sales-filter-organisation-trigger${filterDraft.organisationIds.length ? ' has-value' : ''}`}
                        type="button"
                      >
                        <span title={organisationSummary}>{organisationSummary}</span>
                        <ChevronDown size={14} />
                      </button>
                    </Popover.Target>
                    <Popover.Dropdown className="sales-filter-organisation-menu">
                      <TextInput
                        className="sales-filter-organisation-search"
                        leftSection={<Search size={14} />}
                        placeholder={t('Пошук')}
                        size="xs"
                        value={organisationQuery}
                        onChange={(event) => setOrganisationQuery(event.currentTarget.value)}
                      />
                      <div className="sales-filter-organisation-options">
                        {filteredOrganizationOptions.map((option) => {
                          const checked = filterDraft.organisationIds.includes(option.value)

                          return (
                            <button
                              key={option.value}
                              className={`sales-filter-organisation-option${checked ? ' is-selected' : ''}`}
                              type="button"
                              onClick={() =>
                                applyFilters({
                                  ...filterDraft,
                                  organisationIds: checked
                                    ? filterDraft.organisationIds.filter((id) => id !== option.value)
                                    : [...filterDraft.organisationIds, option.value],
                                })
                              }
                            >
                              <span className="sales-filter-organisation-check" aria-hidden="true">
                                {checked && <Check size={13} />}
                              </span>
                              <span className="sales-filter-organisation-option-label" title={option.label}>
                                {option.label}
                              </span>
                            </button>
                          )
                        })}
                        {filteredOrganizationOptions.length === 0 && (
                          <div className="sales-filter-organisation-empty">{t('Нічого не знайдено')}</div>
                        )}
                      </div>
                    </Popover.Dropdown>
                  </Popover>
                  {filterDraft.organisationIds.length > 0 && (
                    <button
                      aria-label={t('Очистити')}
                      className="sales-filter-organisation-clear"
                      type="button"
                      onClick={() => applyFilters({ ...filterDraft, organisationIds: [] })}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>
              <Tooltip label={t('Інтернет-магазин')}>
                <Checkbox
                  aria-label={t('Інтернет-магазин')}
                  checked={filterDraft.forEcommerce}
                  className="sales-filter-ecommerce"
                  label={t('Інтернет-магазин')}
                  size="sm"
                  onChange={(event) => applyFilters({ ...filterDraft, forEcommerce: event.currentTarget.checked })}
                />
              </Tooltip>
              <div className="app-filter-actions sales-filter-actions">
                <Tooltip label={t('Скинути')}>
                  <ActionIcon
                    aria-label={t('Скинути')}
                    className="sales-filter-reset"
                    color="gray"
                    size={34}
                    variant="light"
                    onClick={resetFilters}
                  >
                    <RotateCcw size={17} />
                  </ActionIcon>
                </Tooltip>
                {toolbarRight}
              </div>
              <Can
                deniedReason={t('Недостатньо прав для відкриття форми створення продажу')}
                mode="disable"
                permission={PermissionKeys.SalesUkraine.Sale.Create}
              >
                <Button
                  className="sales-filter-create"
                  aria-label={t('Новий продаж')}
                  title={t('Новий продаж')}
                  color={CREATE_ACTION_COLOR}
                  leftSection={<Plus size={16} />}
                  size="sm"
                  onClick={() => {
                    if (canCreateSale) {
                      setNewSaleOpen(true)
                    }
                  }}
                >
                  {t('Новий продаж')}
                </Button>
              </Can>
            </div>
          </div>

          {error && (
            <Alert className="sales-grid-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
              {error}
            </Alert>
          )}

          <div
            aria-busy={isLoading || undefined}
            className={`sales-grid sales-ukraine-grid app-table-chips${isLoading && sales.length > 0 ? ' is-reloading' : ''}`}
            style={{ '--sales-grid-columns': gridColumnsTemplate } as CSSProperties}
          >
            {/* Skeleton only while there is nothing to show — reloads keep the
                current rows mounted (dimmed) instead of unmounting 20-100 rows. */}
            {isLoading && sales.length === 0 ? (
              <div className="sales-grid-skeleton" aria-label={t('Завантаження продажів')} aria-busy="true">
                {Array.from({ length: 9 }, (_, rowIndex) => (
                  <div key={rowIndex} className="sales-grid-row sales-grid-skeleton-row">
                    <span className="sales-grid-skeleton-line is-main" />
                    <span className="sales-grid-skeleton-line is-number" />
                    <span className="sales-grid-skeleton-line is-number" />
                    <span className="sales-grid-skeleton-line is-number" />
                    <span className="sales-grid-skeleton-line is-short" />
                    <span className="sales-grid-skeleton-line is-icon" />
                    <span className="sales-grid-skeleton-line is-short" />
                    <span className="sales-grid-skeleton-line is-short" />
                    <span className="sales-grid-skeleton-line is-status" />
                  </div>
                ))}
              </div>
            ) : sales.length === 0 ? (
              <div className="sales-grid-state">{t('Продажів не знайдено')}</div>
            ) : (
              <>
                <div className="sales-grid-head">
                  {SALES_GRID_HEAD_LABELS.map((label, columnIndex) => (
                    <span key={label} className={columnIndex === 0 ? 'sg-client-heading' : undefined}>
                      {columnIndex === 0 ? (
                        <>
                          <span className="sg-client-heading-label">{t(label)}</span>
                          <span className="sg-carrier-comment-heading">{t('Коментар по перевізнику')}</span>
                        </>
                      ) : t(label)}
                      {columnIndex < SALES_GRID_HEAD_LABELS.length - 1 && (
                        <span
                          aria-hidden="true"
                          className="sg-col-resizer"
                          title={t('Перетягніть, щоб змінити ширину · подвійний клік — скинути')}
                          onDoubleClick={() => resetGridColumn(columnIndex)}
                          onPointerDown={(event) => startGridColumnResize(columnIndex, event)}
                        />
                      )}
                    </span>
                  ))}
                </div>
                <SalesGridRows
                  sales={sales}
                  expandedKeys={expandedKeys}
                  canOpenSale={canOpenSale}
                  canEditSale={canEditSale}
                  canOpenContextMenu={canOpenContextMenu}
                  canOpenDeliveryDetails={canOpenDeliveryDetails}
                  canPrintConsignmentNote={canPrintConsignmentNote}
                  canUnlock={canUnlock}
                  canViewAudit={canViewAudit}
                  canWillNotShip={canWillNotShip}
                  canExportBeforePacking={canExportBeforePacking}
                  canExportSaleDocuments={canExportSaleDocuments}
                  handleRowToggleExpand={handleRowToggleExpand}
                  handleRowOpenSale={handleRowOpenSale}
                  handleRowOpenEditor={handleRowOpenEditor}
                  handleRowOpenDetails={handleRowOpenDetails}
                  handleRowOpenDocuments={handleRowOpenDocuments}
                  handleRowOpenActions={handleRowOpenActions}
                  handleRowWillNotShip={handleRowWillNotShip}
                  handleRowOpenDiscount={handleRowOpenDiscount}
                  handleRowItemDiscount={handleRowItemDiscount}
                />
              </>
            )}
          </div>
        </Stack>
      </div>

      {documentsMenuState ? (
        <Suspense fallback={null}>
          <LazySaleDocumentsMenu
            anchor={documentsMenuState.anchor}
            opened={documentsMenuState.opened}
            sale={documentsMenuState.sale}
            onMenuClose={handleDocumentsMenuClose}
          />
        </Suspense>
      ) : null}

      {rowActionsMenuState ? (
        <SaleRowActionsMenu
          canEditSale={canEditSale}
          canOpenDeliveryDetails={canOpenDeliveryDetails}
          canPrintConsignmentNote={canPrintConsignmentNote}
          canViewAudit={canViewAudit}
          canUnlock={canUnlock}
          canWillNotShip={canWillNotShip}
          canExportBeforePacking={canExportBeforePacking}
          state={rowActionsMenuState}
          onClose={handleRowActionsMenuClose}
          onOpenAudit={handleRowOpenAudit}
          onOpenConsignment={handleRowOpenConsignment}
          onOpenDetails={handleRowOpenDetails}
          onOpenEditor={handleRowOpenEditor}
          onOpenEditShift={handleRowOpenEditShift}
          onUnlock={handleRowUnlock}
          onWillNotShip={handleRowWillNotShip}
        />
      ) : null}

      <SaleSummaryDrawer
        opened={Boolean(selectedSale)}
        sale={selectedSale}
        onClose={closeSelectedSale}
      />

      {discountTarget ? (
        <Suspense fallback={null}>
          <LazySaleDiscountModal
            loadSale={getSalesUkraineEditDetails}
            orderItem={discountTarget.orderItem}
            sale={discountTarget.sale}
            onClose={() => setDiscountTarget(null)}
            onSaved={(updatedSale) => {
              if (updatedSale) {
                setSales((current) => replaceSaleInList(current, updatedSale))

                if (selectedSale && isSameSale(selectedSale, updatedSale)) {
                  setSelectedSale(updatedSale)
                }

                if (detailsSale && isSameSale(detailsSale, updatedSale)) {
                  setDetailsSale(updatedSale)
                }
              }

              setDiscountTarget(null)
              reload()
            }}
          />
        </Suspense>
      ) : null}

      {detailsSale ? (
        <Suspense fallback={null}>
          <LazySaleDetailsDrawer
            canEdit={canEditSale}
            loadSale={getSalesUkraineDeliveryDetails}
            sale={detailsSale}
            onClose={() => setDetailsSale(null)}
            onSaved={(updatedSale) => {
              if (updatedSale) {
                setDetailsSale(updatedSale)
                setSales((current) => replaceSaleInList(current, updatedSale))
              }
              reload()
            }}
          />
        </Suspense>
      ) : null}

      {consignmentSale ? (
        <Suspense fallback={null}>
          <LazyConsignmentNoteSettingsDrawer
            api={SALES_UKRAINE_CONSIGNMENT_NOTE_API}
            opened
            sale={consignmentSale}
            onClose={() => setConsignmentSale(null)}
          />
        </Suspense>
      ) : null}

      {editShiftSale ? (
        <Suspense fallback={null}>
          <LazySaleEditDrawer
            sale={editShiftSale}
            onClose={() => setEditShiftSale(null)}
            onSaved={() => {
              setEditShiftSale(null)
              reload()
            }}
          />
        </Suspense>
      ) : null}

      {auditSale ? (
        <AppDrawer
          opened
          position="right"
          size="min(720px, 100vw)"
          title={t('Історія редагувань')}
          onClose={closeAudit}
        >
          <Suspense fallback={null}>
            <LazySaleAuditDetail
              documentApi={SALES_UKRAINE_AUDIT_DOCUMENT_API}
              documentNumber={auditSale.SaleNumber?.Value}
              error={auditError}
              isLoading={auditLoading}
              showConfirm={canEditSale}
              statistic={auditStatistic}
              onConfirmed={() => {
                closeAudit()
                reload()
              }}
            />
          </Suspense>
        </AppDrawer>
      ) : null}

      {(canCreateSale && isNewSaleOpen) || wizardEditSale ? (
        <Suspense fallback={null}>
          <LazyNewSaleWizard
            canOpenDeliveryDetails={canOpenDeliveryDetails}
            canOpenDetails={canOpenSale}
            canSubmitCreate={canCreateSale}
            canSubmitEdit={canEditSale}
            canConvertMergedToBill={canConvertMergedToBill}
            canViewAudit={canViewAudit}
            editSale={wizardEditSale}
            opened
            permissionScopedSalesUkraineApi
            onClose={() => {
              setNewSaleOpen(false)
              setWizardEditSale(null)
              reload()
            }}
            onCreated={() => {
              setNewSaleOpen(false)
              setWizardEditSale(null)
              reload()
            }}
          />
        </Suspense>
      ) : null}

      <AppModal
        centered
        opened={Boolean(confirmState)}
        size="sm"
        title={confirmState?.title || ''}
        onClose={() => (isConfirming ? undefined : setConfirmState(null))}
      >
        {confirmState && (
          <Stack className="app-compact-form" gap="md">
            <Text>{confirmState.message}</Text>
            <AppModalFooter>
              <Button color="gray" disabled={isConfirming} variant="default" onClick={() => setConfirmState(null)}>
                {t('Скасувати')}
              </Button>
              <Button color={confirmState.color || CREATE_ACTION_COLOR} loading={isConfirming} onClick={runConfirm}>
                {confirmState.confirmLabel}
              </Button>
            </AppModalFooter>
          </Stack>
        )}
      </AppModal>
    </Stack>
  )
}

type SalesGridRowsProps = {
  sales: SalesUkraineSale[]
  expandedKeys: Set<string>
  canOpenSale: boolean
  canEditSale: boolean
  canOpenContextMenu: boolean
  canOpenDeliveryDetails: boolean
  canPrintConsignmentNote: boolean
  canUnlock: boolean
  canViewAudit: boolean
  canWillNotShip: boolean
  canExportBeforePacking: boolean
  canExportSaleDocuments: boolean
  handleRowToggleExpand: SaleGridRowProps['onToggleExpand']
  handleRowOpenSale: SaleGridRowProps['onOpenSale']
  handleRowOpenEditor: SaleGridRowProps['onOpenEditor']
  handleRowOpenDetails: SaleGridRowProps['onOpenDetails']
  handleRowOpenDocuments: SaleGridRowProps['onOpenDocuments']
  handleRowOpenActions: SaleGridRowProps['onOpenActions']
  handleRowWillNotShip: SaleGridRowProps['onWillNotShip']
  handleRowOpenDiscount: SaleGridRowProps['onOpenDiscount']
  handleRowItemDiscount: (sale: SalesUkraineSale, orderItem?: SalesUkraineOrderItem) => void
}

// Filter text and drawer state must not traverse every sale or rebuild expanded content.
const SalesGridRows = memo(function SalesGridRows({
  sales,
  expandedKeys,
  canOpenSale,
  canEditSale,
  canOpenContextMenu,
  canOpenDeliveryDetails,
  canPrintConsignmentNote,
  canUnlock,
  canViewAudit,
  canWillNotShip,
  canExportBeforePacking,
  canExportSaleDocuments,
  handleRowToggleExpand,
  handleRowOpenSale,
  handleRowOpenEditor,
  handleRowOpenDetails,
  handleRowOpenDocuments,
  handleRowOpenActions,
  handleRowWillNotShip,
  handleRowOpenDiscount,
  handleRowItemDiscount,
}: SalesGridRowsProps) {
  const { t } = useI18n()
  return sales.map((sale, index) => {
    const key = String(sale.NetUid || sale.Id || index)
    const canExpand = canOpenSale && getOrderItemCount(sale) > 0
    const isExpanded = expandedKeys.has(key)

    return (
      <Fragment key={key}>
        <SaleGridRow
          sale={sale}
          saleKey={key}
          canEditSale={canEditSale}
          canOpenActions={canOpenContextMenu && hasAvailableSaleActions(sale, {
            canEditSale,
            canOpenDeliveryDetails,
            canPrintConsignmentNote,
            canUnlock,
            canViewAudit,
            canWillNotShip,
            canExportBeforePacking,
          })}
          canOpenDeliveryDetails={canOpenDeliveryDetails}
          canExportSaleDocuments={canExportSaleDocuments}
          canOpenSale={canOpenSale}
          canWillNotShip={canWillNotShip}
          canExportBeforePacking={canExportBeforePacking}
          canExpand={canExpand}
          isExpanded={isExpanded}
          onToggleExpand={handleRowToggleExpand}
          onOpenSale={handleRowOpenSale}
          onOpenEditor={handleRowOpenEditor}
          onOpenDetails={handleRowOpenDetails}
          onOpenDocuments={handleRowOpenDocuments}
          onOpenActions={handleRowOpenActions}
          onWillNotShip={handleRowWillNotShip}
          onOpenDiscount={handleRowOpenDiscount}
        />
        {isExpanded && (
          <div className="sales-grid-expand">
            <Suspense
              fallback={(
                <div className="sale-expand-content is-empty">
                  <Text c="dimmed" size="sm">{t('Завантаження')}</Text>
                </div>
              )}
            >
              <LazySaleExpandContent sale={sale} onOpenItemDiscount={handleRowItemDiscount} />
            </Suspense>
          </div>
        )}
      </Fragment>
    )
  })
})

type SaleGridRowProps = {
  sale: SalesUkraineSale
  saleKey: string
  canEditSale: boolean
  canOpenActions: boolean
  canOpenDeliveryDetails: boolean
  canExportSaleDocuments: boolean
  canOpenSale: boolean
  canWillNotShip: boolean
  canExportBeforePacking: boolean
  canExpand: boolean
  isExpanded: boolean
  onToggleExpand: (key: string, sale: SalesUkraineSale) => void
  onOpenSale: (sale: SalesUkraineSale) => void
  onOpenEditor: (sale: SalesUkraineSale) => void
  onOpenDetails: (sale: SalesUkraineSale) => void
  onOpenDocuments: (sale: SalesUkraineSale, target: HTMLElement) => void
  onOpenActions: (sale: SalesUkraineSale, target: HTMLElement) => void
  onWillNotShip: (sale: SalesUkraineSale) => void
  onOpenDiscount: (sale: SalesUkraineSale) => void
}

// Memoized: the page owns ALL grid state (filters, expand, drawers, resize), so
// without memo every keystroke/drawer/expand re-rendered all 20-100 dense rows.
// All callback props are identity-stable (ref-routed in the page).
const SaleGridRow = memo(function SaleGridRow({
  sale,
  saleKey,
  canEditSale,
  canOpenActions,
  canOpenDeliveryDetails,
  canExportSaleDocuments,
  canOpenSale,
  canWillNotShip,
  canExportBeforePacking,
  canExpand,
  isExpanded,
  onToggleExpand,
  onOpenSale,
  onOpenEditor,
  onOpenDetails,
  onOpenDocuments,
  onOpenActions,
  onWillNotShip,
  onOpenDiscount,
}: SaleGridRowProps) {
  const { t } = useI18n()

  const client = sale.ClientAgreement?.Client
  const code = (client?.RootClient ? client.RootClient.RegionCode?.Value : client?.RegionCode?.Value)?.trim()
  const clientName = getSaleClientDisplayName(sale)
  const retailLine = getRetailClientLine(sale)
  const date = getSaleDate(sale)
  const manager = getSaleUserName(sale)
  const contract = saleAgreementLabel(sale.ClientAgreement?.Agreement?.Name)
  const transporter = getSaleTransporterName(sale)
  const transporterData = sale.Transporter ?? sale.UpdateDataCarrier?.[0]?.Transporter
  const localAmount = getNumber(sale.TotalAmountLocal) ?? getNumber(sale.TotalAmount)
  const vat = sale.IsVatSale ? getNumber(sale.Order?.TotalVat) : null
  const paymentColor = getPaymentStatusColor(sale)
  const {
    bangClickable,
    hideEditActActions,
    hidePrintBlock,
    positions,
    showBang,
    showEdit,
    unpaid,
  } = getSaleActionAvailability(sale, {
    canEditSale,
    canExportBeforePacking,
    canUnlock: false,
    canWillNotShip,
  })
  const discountEditable = canEditSale && isNewOrPackagingStatus(sale) && positions > 0
  const discountPercentageEditable =
    canEditSale &&
    isDiscountPercentageEditableSaleLifecycle(
      sale.BaseLifeCycleStatus?.SaleLifeCycleType ?? sale.BaseLifeCycleStatus?.Name,
    ) && positions > 0
  const rowOrderItems = Array.isArray(sale.Order?.OrderItems) ? sale.Order.OrderItems : []
  const discountSummary = rowOrderItems.length ? getSaleDiscountSummary(rowOrderItems) : null
  const uniformOneTimeDiscount = rowOrderItems.length
    ? discountSummary?.uniformOneTimeDiscount ?? null
    : getNumber(sale.OneTimeDiscountUniform)
  const averageOneTimeDiscount =
    uniformOneTimeDiscount == null
      ? rowOrderItems.length
        ? discountSummary?.averageOneTimeDiscount ?? null
        : getNumber(sale.OneTimeDiscountAverage)
      : null
  const oneTimeDiscountBadge =
    uniformOneTimeDiscount != null || averageOneTimeDiscount != null
      ? formatCompactPercent(uniformOneTimeDiscount ?? averageOneTimeDiscount ?? 0)
      : null
  const uniformBaseDiscount = rowOrderItems.length
    ? discountSummary?.uniformBaseDiscount ?? null
    : getNumber(sale.BaseDiscountUniform)
  const averageBaseDiscount =
    uniformBaseDiscount == null
      ? rowOrderItems.length
        ? discountSummary?.averageBaseDiscount ?? null
        : getNumber(sale.BaseDiscountAverage)
      : null
  const partialUniformBaseDiscount =
    uniformBaseDiscount == null && averageBaseDiscount == null
      ? rowOrderItems.length
        ? discountSummary?.partialUniformBaseDiscount ?? null
        : getNumber(sale.BaseDiscountPartialUniform)
      : null
  const partialAverageBaseDiscount =
    uniformBaseDiscount == null && averageBaseDiscount == null && partialUniformBaseDiscount == null
      ? rowOrderItems.length
        ? discountSummary?.partialAverageBaseDiscount ?? null
        : getNumber(sale.BaseDiscountPartialAverage)
      : null
  const baseDiscountBadge =
    uniformBaseDiscount != null
    || averageBaseDiscount != null
    || partialUniformBaseDiscount != null
    || partialAverageBaseDiscount != null
      ? formatCompactPercent(
          uniformBaseDiscount ?? averageBaseDiscount ?? partialUniformBaseDiscount ?? partialAverageBaseDiscount ?? 0,
        )
      : null
  const baseDiscountTooltip = getBaseDiscountTooltip({
    averageBaseDiscount,
    partialAverageBaseDiscount,
    partialUniformBaseDiscount,
    t,
  })
  const saleDiscountUpdater =
    uniformOneTimeDiscount != null
      ? (rowOrderItems[0]?.DiscountUpdatedBy?.LastName ?? sale.DiscountUpdatedByLastName)?.trim() || ''
      : ''
  const isEdited = Boolean(sale.IsEdited) || (Array.isArray(sale.HistoryInvoiceEdit) && sale.HistoryInvoiceEdit.length > 0)

  const openSale = () => onOpenSale(sale)

  return (
    <div
      className={`sales-grid-row${isExpanded ? ' is-expanded' : ''}${isEdited ? ' is-edited' : ''}`}
      role={canOpenSale ? 'button' : undefined}
      tabIndex={canOpenSale ? 0 : undefined}
      aria-label={canOpenSale ? t('Відкрити продаж') : undefined}
      onClick={(event) => {
        const target = event.target as HTMLElement

        // Ignore clicks coming from portaled content (menus, modals) that React bubbles
        // through the component tree even though they live outside the row in the DOM.
        if (!event.currentTarget.contains(target)) {
          return
        }

        if (canOpenSale && !target.closest('[data-row-stop]')) {
          openSale()
        }
      }}
      onKeyDown={(event) => {
        if (canOpenSale && (event.key === 'Enter' || event.key === ' ') && event.target === event.currentTarget) {
          event.preventDefault()
          openSale()
        }
      }}
    >
      <div className="sg-client">
        <div className="sg-client-actions" data-row-stop="true">
          {showEdit ? (
            <span className="sg-action-slot">
              <TableRowAction action="edit" label={t('Редагування')} onClick={() => onOpenEditor(sale)} />
            </span>
          ) : (
            <span className="sg-action-slot is-empty" aria-hidden="true" />
          )}
          {canExpand ? (
            <span className="sg-action-slot">
              <TableRowAction
                action={isExpanded ? 'collapse' : 'expand'}
                label={isExpanded ? t('Згорнути') : t('Розгорнути')}
                onClick={() => onToggleExpand(saleKey, sale)}
              />
            </span>
          ) : (
            <span className="sg-action-slot is-empty" aria-hidden="true" />
          )}
        </div>

        <div className="sg-client-body">
          <div className="sg-client-name">
            {code && <span className="app-table-chip sg-client-code">{code}</span>}
            {client?.IsTemporaryClient && (
              <Text span c="red" fw={700}>
                !
              </Text>
            )}
            <Tooltip label={clientName} disabled={!clientName} multiline maw={360}>
              <span className="sg-client-name-text">{displayValue(clientName)}</span>
            </Tooltip>
            {sale.IsVatSale && (
              <Badge className="app-role-pill" size="xs" variant="light">
                {t('ПДВ')}
              </Badge>
            )}
            {sale.IsDevelopment && (
              <Badge className="app-role-pill is-orange" size="xs" variant="light">
                {t('Протокол')}
              </Badge>
            )}
            {retailLine && (
              <Tooltip label={retailLine} multiline maw={360}>
                <span className="sg-client-retail">{retailLine}</span>
              </Tooltip>
            )}
          </div>

          <div className="sg-meta">
            <span className="app-table-chip sg-meta-sale-number is-document">
              <SaleSourceIcon sale={sale} />
              {displayValue(sale.SaleNumber?.Value)}
            </span>
            {showBang ? (
              <span className="sg-action-slot is-bang" data-row-stop="true">
                {bangClickable ? (
                  <TableRowAction
                    action="will-not-ship"
                    label={t('Розблокувати для відвантаження')}
                    onClick={() => onWillNotShip(sale)}
                  />
                ) : (
                  <Tooltip label={t('Розблокувати для відвантаження')}>
                    <span className="sg-bang" style={{ opacity: sale.ChangedToInvoice ? 1 : 0.55 }}>
                      <TriangleAlert size={14} />
                    </span>
                  </Tooltip>
                )}
              </span>
            ) : null}
            {date && (
              <>
                <span className="sg-meta-sep">·</span>
                <span className="sg-meta-date">
                  {formatDate(date)} {formatTime(date)}
                </span>
              </>
            )}
            {manager && (
              <>
                <span className="sg-meta-sep">·</span>
                <span
                  className="app-table-chip sg-manager-pill is-neutral"
                  title={`${t('Відповідальний')}: ${manager}`}
                >
                  {manager}
                </span>
              </>
            )}
            {contract && <span className="app-table-chip sg-meta-contract" title={saleAgreementTitle(sale.ClientAgreement?.Agreement?.Name)}>{contract}</span>}
            {isEdited && (
              <Tooltip label={t('Рахунок редаговано')}>
                <Pencil size={12} style={{ color: 'var(--mantine-color-orange-6)' }} />
              </Tooltip>
            )}
            {sale.IsPrinted && (
              <Tooltip label={t('Документи надруковано')}>
                <Printer size={18} style={{ color: 'var(--mantine-color-gray-7)', flexShrink: 0 }} />
              </Tooltip>
            )}
          </div>
        </div>
        {sale.Comment?.trim() && (
          <Tooltip
            label={sale.Comment}
            multiline
            maw={360}
            events={{ hover: true, focus: true, touch: false }}
            styles={{ tooltip: { overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' } }}
          >
            <span className="sg-carrier-comment" aria-label={t('Коментар')} tabIndex={0} data-row-stop="true">
              {sale.Comment}
            </span>
          </Tooltip>
        )}
      </div>

      <div className={`sg-amt${unpaid ? ' is-unpaid' : ''}`}>
        <span className="sg-amt-val">{formatAmount(localAmount)}</span>
        <TableChip tone="source" value={displayValue(getSaleCurrencyCode(sale))} />
      </div>
      <div className={`sg-amt${unpaid ? ' is-unpaid' : ''}`}>
        {isNonVatEurAgreement(sale) ? (
          <Tooltip label={t(getEurToUahNote(sale))}>
            <span className="sg-amt-val">{formatAmount(getSecondaryAmount(sale))}</span>
          </Tooltip>
        ) : (
          <span className="sg-amt-val">{formatAmount(getSecondaryAmount(sale))}</span>
        )}
        <TableChip tone="source" value={getSecondaryAmountCode(sale)} />
      </div>
      <div className={`sg-amt${unpaid ? ' is-unpaid' : ''}`}>
        <span className="sg-amt-val">{formatAmount(vat)}</span>
        <span className="sg-amt-unit">{t('ПДВ')}</span>
      </div>

      <div className="sg-positions">{positions}</div>

      <div className="sg-slot" data-row-stop="true">
        {baseDiscountBadge != null && (
          <Tooltip label={baseDiscountTooltip}>
            <span className="sg-discount-badge sg-discount-badge-base is-static">{baseDiscountBadge}</span>
          </Tooltip>
        )}
        {oneTimeDiscountBadge != null ? (
          <>
            <Tooltip label={saleDiscountUpdater ? `${t('Разова знижка')}: ${saleDiscountUpdater}` : t('Разова знижка')}>
              {discountPercentageEditable && uniformOneTimeDiscount != null ? (
                <button className="sg-discount-badge" type="button" onClick={() => onOpenDiscount(sale)}>
                  {oneTimeDiscountBadge}
                </button>
              ) : (
                <span className="sg-discount-badge is-static">{oneTimeDiscountBadge}</span>
              )}
            </Tooltip>
            {discountEditable && !discountPercentageEditable && (
              <TableRowAction
                action="edit"
                label={t('Редагувати коментар до знижки')}
                onClick={() => onOpenDiscount(sale)}
              />
            )}
          </>
        ) : discountPercentageEditable ? (
          <TableRowAction
            action="discount"
            label={t('Додати знижку')}
            onClick={() => onOpenDiscount(sale)}
          />
        ) : discountEditable ? (
          <TableRowAction
            action="edit"
            label={t('Редагувати коментар до знижки')}
            onClick={() => onOpenDiscount(sale)}
          />
        ) : sale.IsLocked ? (
          <Tooltip label={t('Заблоковано')}>
            <Lock
              className="sg-discount-lock"
              size={14}
              style={{ color: 'var(--mantine-color-gray-5)' }}
            />
          </Tooltip>
        ) : null}
      </div>

      <div className="sg-transporter-cell" data-row-stop="true">
        {!hideEditActActions && canOpenDeliveryDetails && (
          <ActionIcon
            aria-label={transporter || t('Перевізник')}
            className="app-table-row-action is-neutral"
            color="gray"
            title={transporter || t('Перевізник')}
            variant="subtle"
            onClick={() => onOpenDetails(sale)}
          >
            <TransporterIcon
              cssClass={transporterData?.CssClass}
              fallback={<Truck aria-hidden="true" size={16} />}
              imageUrl={getTransporterImageUrl(sale)}
              name={transporter}
              size={20}
            />
          </ActionIcon>
        )}
      </div>

      <div className="sg-doc-actions" data-row-stop="true">
        {canExportSaleDocuments && !hidePrintBlock && !hideEditActActions && (
          <TableRowAction
            action="document"
            aria-haspopup="menu"
            label={t('Документи')}
            onClick={(event) => onOpenDocuments(sale, event.currentTarget)}
          />
        )}
        {canOpenActions ? (
          <TableRowAction
            action="more"
            aria-haspopup="menu"
            label={t('Дії')}
            onClick={(event) => onOpenActions(sale, event.currentTarget)}
          />
        ) : null}
      </div>

      <div className="sg-status">
        <Badge className={`app-role-pill ${getSaleStatusPillClass(sale)}`} size="sm" variant="light">
          {getSaleStatusLabel(sale)}
        </Badge>
        <span className="sg-status-pay">
          <span
            className="sg-status-pay__indicator"
            aria-hidden="true"
            style={{ backgroundColor: paymentColor ? `var(--mantine-color-${paymentColor}-6)` : undefined }}
          />
          {displayValue(`${getPaymentStatusLabel(sale)}${getRetailPaymentSuffix(sale)}`)}
        </span>
      </div>
    </div>
  )
})

function SaleRowActionsMenu({
  canEditSale,
  canOpenDeliveryDetails,
  canPrintConsignmentNote,
  canUnlock,
  canViewAudit,
  canWillNotShip,
  canExportBeforePacking,
  state,
  onClose,
  onOpenAudit,
  onOpenConsignment,
  onOpenDetails,
  onOpenEditor,
  onOpenEditShift,
  onUnlock,
  onWillNotShip,
}: {
  canEditSale: boolean
  canOpenDeliveryDetails: boolean
  canPrintConsignmentNote: boolean
  canUnlock: boolean
  canViewAudit: boolean
  canWillNotShip: boolean
  canExportBeforePacking: boolean
  state: SaleRowActionsMenuState
  onClose: () => void
  onOpenAudit: (sale: SalesUkraineSale) => void
  onOpenConsignment: (sale: SalesUkraineSale) => void
  onOpenDetails: (sale: SalesUkraineSale) => void
  onOpenEditor: (sale: SalesUkraineSale) => void
  onOpenEditShift: (sale: SalesUkraineSale) => void
  onUnlock: (sale: SalesUkraineSale) => void
  onWillNotShip: (sale: SalesUkraineSale) => void
}) {
  const { t } = useI18n()
  const sale = state.sale
  const {
    lifecycleStatusKey,
    showEdit,
    showEditShift,
    showOpenDeliveryDetails,
    showTtn,
    showUnlock,
    showViewAudit,
    showWillNotShip,
  } = getSaleActionAvailability(sale, {
    canEditSale,
    canOpenDeliveryDetails,
    canPrintConsignmentNote,
    canUnlock,
    canViewAudit,
    canWillNotShip,
    canExportBeforePacking,
  })
  const hasActions = showEdit
    || showEditShift
    || showOpenDeliveryDetails
    || showTtn
    || showWillNotShip
    || showUnlock
    || showViewAudit

  function runAction(action: (selectedSale: SalesUkraineSale) => void) {
    onClose()
    action(sale)
  }

  return (
    <Menu
      opened
      position="bottom-end"
      shadow="md"
      withinPortal
      onChange={(opened) => {
        if (!opened) {
          onClose()
        }
      }}
    >
      <Menu.Target>
        <span
          aria-hidden="true"
          style={{
            height: 1,
            left: state.anchor.left,
            pointerEvents: 'none',
            position: 'fixed',
            top: state.anchor.top,
            width: 1,
          }}
        />
      </Menu.Target>
      <Menu.Dropdown>
        {showEdit ? (
          <Menu.Item leftSection={<Pencil size={16} />} onClick={() => runAction(onOpenEditor)}>
            {t('Редагування')}
          </Menu.Item>
        ) : null}
        {showEditShift ? (
          <Menu.Item leftSection={<ArrowLeftRight size={16} />} onClick={() => runAction(onOpenEditShift)}>
            {lifecycleStatusKey === 'New' ? t('Акт редагування рахунку') : t('Акт редагування накладної')}
          </Menu.Item>
        ) : null}
        {showOpenDeliveryDetails ? (
          <Menu.Item leftSection={<Truck size={16} />} onClick={() => runAction(onOpenDetails)}>
            {t('Дані доставки')}
          </Menu.Item>
        ) : null}
        {showTtn ? (
          <Menu.Item leftSection={<Receipt size={16} />} onClick={() => runAction(onOpenConsignment)}>
            {t('Друк ТТН')}
          </Menu.Item>
        ) : null}
        {showWillNotShip ? (
          <Menu.Item
            color="orange"
            disabled={!sale.ChangedToInvoice}
            leftSection={<TriangleAlert size={16} />}
            onClick={() => runAction(onWillNotShip)}
          >
            {t('Розблокувати для відвантаження')}
          </Menu.Item>
        ) : null}
        {showUnlock ? (
          <Menu.Item color="red" leftSection={<LockOpen size={16} />} onClick={() => runAction(onUnlock)}>
            {t('Розблокувати')}
          </Menu.Item>
        ) : null}
        {showViewAudit ? (
          <Menu.Item leftSection={<History size={16} />} onClick={() => runAction(onOpenAudit)}>
            {t('Історія редагувань')}
          </Menu.Item>
        ) : null}
        {!hasActions ? <Menu.Item disabled>{t('Дії недоступні')}</Menu.Item> : null}
      </Menu.Dropdown>
    </Menu>
  )
}

function SaleSourceIcon({ sale }: { sale: SalesUkraineSale }) {
  const { t } = useI18n()
  const source = sale.Order?.OrderSource
  const lifecycleStatusKey = getSaleStatusKey(sale)
  const isInvoiceStage = lifecycleStatusKey === 'Packaging' || lifecycleStatusKey === 'Packaged'

  const indicator =
    source === 0
      ? { icon: <Globe size={16} />, label: t('Інтернет-магазин') }
      : source === 2
        ? { icon: <Tag size={16} />, label: t('Пропозиція') }
        : isInvoiceStage
          ? { icon: <ClipboardList size={16} />, label: t('Накладна') }
          : { icon: <FileText size={16} />, label: t('Рахунок') }

  return (
    <Tooltip label={indicator.label}>
      <Box className="sg-source-icon" style={{ display: 'inline-flex' }}>
        {indicator.icon}
      </Box>
    </Tooltip>
  )
}
