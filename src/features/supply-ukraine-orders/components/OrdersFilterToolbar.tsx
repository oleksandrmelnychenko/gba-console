import { Button, Select, TextInput, Tooltip } from '@mantine/core'
import { Download, FileText, PackageOpen, RotateCcw, Search } from 'lucide-react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import type { SupplyUkraineOrderKind, SupplyUkraineOrdersFilter } from '../types'
import { TYPE_OPTIONS } from '../utils/supplyUkraineOrdersHelpers'

export function OrdersFilterToolbar({
  canPrint,
  createPermissions,
  currencyOptions,
  filterDraft,
  isDownloading,
  isLoading,
  page,
  pageSize,
  totalPages,
  onChangePage,
  onChangePageSize,
  onCreateDirect,
  onCreateToUkraine,
  onDownload,
  onApplyFilterPatch,
  onApplyType,
  onFilterDraftChange,
  onRefresh,
  onResetFilters,
  onTableToolbarSlotMount,
}: {
  canPrint: boolean
  createPermissions: { canCreateDirect: boolean; canCreateToUkraine: boolean }
  currencyOptions: Array<{ label: string, value: string }>
  filterDraft: SupplyUkraineOrdersFilter
  isDownloading: boolean
  isLoading: boolean
  page: number
  pageSize: number
  totalPages: number
  onChangePage: (page: number) => void
  onChangePageSize: (value: string | null) => void
  onCreateDirect: () => void
  onCreateToUkraine: () => void
  onDownload: () => void
  onApplyFilterPatch: (patch: Partial<SupplyUkraineOrdersFilter>) => void
  onApplyType: (type: SupplyUkraineOrderKind) => void
  onFilterDraftChange: (patch: Partial<SupplyUkraineOrdersFilter>) => void
  onRefresh: () => void
  onResetFilters: () => void
  onTableToolbarSlotMount: (node: HTMLDivElement | null) => void
}) {
  const { t } = useI18n()
  return (
    <div className="app-filter-bar supply-ukraine-orders-filter-bar">
      <div className="supply-ukraine-orders-filter-fields">
        <ToolbarDateRangeFilter
          from={filterDraft.from}
          to={filterDraft.to}
          onChange={onApplyFilterPatch}
        />
        <TextInput
          className="supply-ukraine-orders-search-input"
          leftSection={<Search size={16} />}
          label={t('Постачальник')}
          placeholder={t('Назва постачальника')}
          value={filterDraft.supplier}
          onChange={(event) => onFilterDraftChange({ supplier: event.currentTarget.value })}
          onKeyDown={(event) => {
            // Text filters apply on refresh; a search box should also run on Enter, otherwise
            // typing a supplier name does nothing until the user finds the refresh button.
            if (event.key === 'Enter') {
              event.preventDefault()
              onRefresh()
            }
          }}
        />
        <TextInput
          className="supply-ukraine-orders-search-input"
          leftSection={<Search size={16} />}
          label={t('Пошук')}
          placeholder={t('Номер, інвойс або артикул')}
          value={filterDraft.search ?? ''}
          onChange={(event) => onFilterDraftChange({ search: event.currentTarget.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              onRefresh()
            }
          }}
        />
        <Select
          clearable
          className="supply-ukraine-orders-currency-filter"
          classNames={{ dropdown: 'supply-ukraine-orders-filter-dropdown', option: 'supply-ukraine-orders-filter-option' }}
          comboboxProps={{ width: 'max-content', position: 'bottom-start' }}
          data={currencyOptions}
          label={t('Валюта')}
          placeholder={t('Усі')}
          searchable
          value={filterDraft.currencyId || null}
          onChange={(value) => onApplyFilterPatch({ currencyId: value || '' })}
        />
        <Select
          allowDeselect={false}
          className="supply-ukraine-orders-type-filter"
          classNames={{ dropdown: 'supply-ukraine-orders-filter-dropdown', option: 'supply-ukraine-orders-filter-option' }}
          comboboxProps={{ width: 'max-content', position: 'bottom-start' }}
          data={TYPE_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
          label={t('Тип')}
          value={filterDraft.type}
          onChange={(value) => onApplyType((value as SupplyUkraineOrderKind) || 'all')}
        />
        <div className="app-filter-actions supply-ukraine-orders-filter-actions">
          <Tooltip label={t('Скинути фільтри')}>
            <Button variant="default" color="gray" size="sm" aria-label={t('Скинути фільтри')} onClick={onResetFilters} className="registry-caption-action" leftSection={<RotateCcw size={17} />}>{t('Скинути')}</Button>
          </Tooltip>
          {canPrint && (
            <Tooltip label={t('Завантажити')}>
              <Button variant="default" color="gray" size="sm" aria-label={t('Завантажити')} loading={isDownloading} onClick={onDownload} className="registry-caption-action" leftSection={<Download size={18} />}>{t('Завантажити')}</Button>
            </Tooltip>
          )}
          <Paginator
            isLoading={isLoading}
            page={page}
            pageSize={pageSize}
            totalPages={totalPages}
            onPageChange={onChangePage}
            onPageSizeChange={(nextPageSize) => onChangePageSize(String(nextPageSize))}
            onRefresh={onRefresh}
          />
        </div>
        <div
          ref={onTableToolbarSlotMount}
          className="app-filter-table-toolbar-slot supply-ukraine-orders-table-toolbar-slot"
        />
        <div className="supply-ukraine-orders-create-actions">
          {createPermissions.canCreateDirect && (
            <Tooltip label={t('Нове замовлення')}>
              <Button color={CREATE_ACTION_COLOR} size="sm" className="app-filter-primary-action" aria-label={t('Нове замовлення')} leftSection={<FileText size={16} />} onClick={onCreateDirect}>
                {t('Нове замовлення')}
              </Button>
            </Tooltip>
          )}
          {createPermissions.canCreateToUkraine && (
            <Tooltip label={t('Поставка')}>
              <Button color="brand" variant="filled" size="sm" className="app-filter-primary-action" aria-label={t('Поставка')} leftSection={<PackageOpen size={16} />} onClick={onCreateToUkraine}>
                {t('Поставка')}
              </Button>
            </Tooltip>
          )}
        </div>
      </div>
    </div>
  )
}
