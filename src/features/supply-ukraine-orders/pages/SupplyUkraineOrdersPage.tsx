import { Alert, Stack, Text } from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useUrlQuerySync } from '../../../shared/routing/useUrlQuerySync'
import { usePermissions } from '../../auth/usePermissions'
import { OfficialCostsModal } from '../components/OfficialCostsModal'
import { OrderActionsModal } from '../components/OrderActionsModal'
import { OrdersFilterToolbar } from '../components/OrdersFilterToolbar'
import { OrdersPageModals } from '../components/OrdersPageModals'
import { OrdersListCard } from '../components/SupplyUkraineOrdersRoster'
import { useSupplyUkraineOrdersPageController } from '../hooks/useSupplyUkraineOrdersController'
import '../../../shared/ui/console-table-page.css'
import './supply-ukraine-orders.css'

export { OfficialCostsModal, OrderActionsModal, OrdersFilterToolbar }

export function SupplyUkraineOrdersPage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.OrdersUkraine.Page.View)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду замовлень України')}
      </Alert>
    )
  }

  return <SupplyUkraineOrdersPageContent />
}

function SupplyUkraineOrdersPageContent() {
  const {
    activeFilters,
    changePage,
    changePageSize,
    closeDownload,
    closeOfficialCosts,
    closeRow,
    createDirect,
    createPermissions,
    createToUkraine,
    currenciesState,
    currencyOptions,
    defaultFilters,
    downloadDocument,
    downloadError,
    downloadOpened,
    downloadPrintDocument,
    filterDraft,
    filterError,
    isDownloading,
    navigateFromModal,
    officialCostsRow,
    officialCostsSaved,
    openOfficialCosts,
    openRow,
    orderActionsPermissions,
    page,
    pageSize,
    applyTypeFilter,
    refreshOrders,
    resetFilters,
    rows,
    selectedRow,
    state,
    totalPages,
    applyFilterPatch,
    updateFilterDraft,
  } = useSupplyUkraineOrdersPageController()

  useUrlQuerySync({
    type: activeFilters.type !== defaultFilters.type ? activeFilters.type : null,
    from: activeFilters.from !== defaultFilters.from ? activeFilters.from : null,
    to: activeFilters.to !== defaultFilters.to ? activeFilters.to : null,
    currency: activeFilters.currencyId || null,
    supplier: activeFilters.supplier.trim() || null,
    q: activeFilters.search?.trim() || null,
    page: page > 1 ? String(page) : null,
  })

  return (
    <Stack className="supply-ukraine-orders-page" gap={8}>
      <OrdersListCard
        canPrint={createPermissions.canPrint}
        createPermissions={createPermissions}
        currenciesError={currenciesState.error}
        currencyOptions={currencyOptions}
        filterDraft={filterDraft}
        filterError={filterError}
        isDownloading={isDownloading}
        orderError={state.error}
        page={page}
        pageSize={pageSize}
        rows={filterError ? [] : rows}
        state={state}
        totalPages={totalPages}
        onChangePage={changePage}
        onChangePageSize={changePageSize}
        onDownload={downloadPrintDocument}
        onApplyFilterPatch={applyFilterPatch}
        onApplyType={applyTypeFilter}
        onFilterDraftChange={updateFilterDraft}
        onCreateDirect={createDirect}
        onCreateToUkraine={createToUkraine}
        onRefresh={refreshOrders}
        onResetFilters={resetFilters}
        onRowClick={openRow}
      />

      <OrdersPageModals
        downloadDocument={downloadDocument}
        downloadError={downloadError}
        downloadOpened={downloadOpened}
        isDownloading={isDownloading}
        officialCostsRow={officialCostsRow}
        permissions={orderActionsPermissions}
        selectedRow={selectedRow}
        onCloseDownload={closeDownload}
        onCloseOfficialCosts={closeOfficialCosts}
        onCloseRow={closeRow}
        onNavigate={navigateFromModal}
        onOpenOfficialCosts={openOfficialCosts}
        onOfficialCostsSaved={officialCostsSaved}
      />
    </Stack>
  )
}
