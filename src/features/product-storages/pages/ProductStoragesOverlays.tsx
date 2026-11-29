import {
  Alert,
  Button,
  Group,
  Loader,
  NumberInput,
  ScrollArea,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { Check, CircleAlert, Search } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import type {
  ProductStorageAvailability,
  ProductStorageAvailableConsignment,
} from '../types'
import {
  displayValue,
  formatAmount,
  formatDate,
  formatPlacements,
  getAvailabilityKey,
  getClientName,
  getConsignmentKey,
  getPlacements,
  getProductCode,
  getProductName,
  getQuantity,
  getStorageName,
  isValidActionRow,
  matchesReturnConsignmentSearch,
  normalizeReturnConsignmentSearchValue,
  PREVIEW_TABLE_DEFAULT_LAYOUT,
  type ProductStorageActionRow,
  sumActionRows,
} from './productStoragesHelpers'

export function ProductStoragePreviewDrawer({
  canProcess,
  opened,
  rows,
  onClose,
  onProcess,
  onRemoveRow,
  onUpdateQty,
}: {
  canProcess: boolean
  opened: boolean
  rows: ProductStorageActionRow[]
  onClose: () => void
  onProcess: () => void
  onRemoveRow: (availability: ProductStorageAvailability) => void
  onUpdateQty: (availability: ProductStorageAvailability, value: number | string) => void
}) {
  const { t } = useI18n()
  const hasInvalidRows = rows.some((row) => !isValidActionRow(row))
  const handlersRef = useRef({ onRemoveRow, onUpdateQty })

  useEffect(() => {
    handlersRef.current = { onRemoveRow, onUpdateQty }
  })

  const columns = useMemo<DataTableColumn<ProductStorageActionRow>[]>(
    () => [
      {
        id: 'vendorCode',
        header: 'Код товару',
        width: 150,
        minWidth: 130,
        accessor: (row) => getProductCode(row.availability),
        cell: (row) => (
          <TableChip tone="document" value={displayValue(getProductCode(row.availability))} />
        ),
      },
      {
        id: 'productName',
        header: 'Товар',
        width: 300,
        minWidth: 240,
        accessor: (row) => getProductName(row.availability),
        cell: (row) => (
          <Text fw={600} lineClamp={2}>
            {displayValue(getProductName(row.availability))}
          </Text>
        ),
      },
      {
        id: 'placing',
        header: 'Розміщення',
        width: 260,
        minWidth: 200,
        accessor: (row) => formatPlacements(getPlacements(row.availability)),
        cell: (row) => (
          <Text size="sm" lineClamp={2}>
            {displayValue(formatPlacements(getPlacements(row.availability)))}
          </Text>
        ),
      },
      {
        id: 'storage',
        header: 'Склад',
        width: 200,
        minWidth: 160,
        accessor: (row) => getStorageName(row.availability),
        cell: (row) => (
          <TableChip tone="storage" value={displayValue(getStorageName(row.availability))} />
        ),
      },
      {
        id: 'availableQty',
        header: 'Доступно',
        width: 110,
        minWidth: 96,
        align: 'right',
        accessor: (row) => getQuantity(row.availability),
        cell: (row) => formatAmount(getQuantity(row.availability)),
      },
      {
        id: 'changedQty',
        header: 'Кількість',
        width: 150,
        minWidth: 128,
        align: 'right',
        accessor: (row) => row.changedQty,
        cell: (row) => (
          <NumberInput
            allowNegative={false}
            decimalScale={3}
            error={!isValidActionRow(row)}
            max={getQuantity(row.availability)}
            min={0.001}
            size="xs"
            value={row.changedQty}
            onClick={(event) => event.stopPropagation()}
            onChange={(value) => handlersRef.current.onUpdateQty(row.availability, value)}
          />
        ),
      },
      {
        id: 'actions',
        header: '',
        width: 60,
        minWidth: 60,
        align: 'center',
        enableSorting: false,
        enableHiding: false,
        enableReorder: false,
        cell: (row) => (
          <TableRowAction
            action="delete"
            label={t('Вилучити з попереднього перегляду')}
            onClick={() => handlersRef.current.onRemoveRow(row.availability)}
          />
        ),
      },
    ],
    [t],
  )

  return (
    <AppDrawer
      footer={
        <>
          <Button color="gray" variant="default" onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button
            disabled={!canProcess || !rows.length || hasInvalidRows}
            leftSection={<Check size={16} />}
            onClick={onProcess}
          >
            {t('Виконати')}
          </Button>
        </>
      }
      opened={opened}
      size="wide"
      title={`${t('Попередній перегляд')} (${rows.length})`}
      onClose={onClose}
    >
      <Stack gap="md">
        {hasInvalidRows ? (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {t('Кількість має бути більшою за 0 і не перевищувати доступний залишок')}
          </Alert>
        ) : null}
        {!canProcess ? (
          <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {t('Недостатньо прав для операції зі складською позицією')}
          </Alert>
        ) : null}
        <DataTable
          columns={columns}
          data={rows}
          defaultLayout={PREVIEW_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Позиції не обрано')}
          getRowId={(row, index) => getAvailabilityKey(row.availability) || String(index)}
          layoutVersion="product-storages-preview-2"
          maxHeight="calc(100vh - 240px)"
          minWidth={1160}
          showToolbar={false}
          tableId="product-storages-preview"
        />
        <Text size="sm" c="dimmed">
          {t('Разом')} {formatAmount(sumActionRows(rows))}
        </Text>
      </Stack>
    </AppDrawer>
  )
}

export function ReturnConsignmentsPanel({
  disabled,
  isLoading,
  returnConsignments,
  selectedConsignmentId,
  selectedReturnConsignment,
  onSelect,
}: {
  disabled: boolean
  isLoading: boolean
  returnConsignments: ProductStorageAvailableConsignment[]
  selectedConsignmentId: string
  selectedReturnConsignment: ProductStorageAvailableConsignment | null
  onSelect: (consignmentId: string) => void
}) {
  const { t } = useI18n()
  const [searchValue, setSearchValue] = useValueState('')
  const normalizedSearchValue = normalizeReturnConsignmentSearchValue(searchValue)
  const visibleConsignments = useMemo(
    () =>
      returnConsignments.filter((consignment) =>
        matchesReturnConsignmentSearch(consignment, normalizedSearchValue),
      ),
    [normalizedSearchValue, returnConsignments],
  )
  const countLabel = normalizedSearchValue
    ? `${visibleConsignments.length}/${returnConsignments.length}`
    : String(returnConsignments.length)

  return (
    <Stack className="product-storages-return-panel" gap="sm">
      <Group align="center" justify="space-between" gap="sm">
        <Text className="app-section-title product-storages-return-title" fw={600} size="sm">
          {t('Прихід')}
        </Text>
        <span className="app-role-pill is-gray product-storages-return-count">{countLabel}</span>
      </Group>

      <TextInput
        className="product-storages-return-search"
        disabled={isLoading || returnConsignments.length === 0}
        leftSection={<Search size={14} />}
        placeholder={t('Пошук по приходу, даті або постачальнику')}
        value={searchValue}
        onChange={(event) => setSearchValue(event.currentTarget.value)}
      />

      {isLoading ? (
        <Group className="product-storages-return-empty" gap="xs">
          <Loader size="sm" />
          <Text size="sm">{t('Завантаження приходів')}</Text>
        </Group>
      ) : visibleConsignments.length > 0 ? (
        <ScrollArea.Autosize className="product-storages-return-list" mah={190} type="auto">
          {visibleConsignments.map((consignment, index) => {
            const consignmentId = getConsignmentKey(consignment)
            const isSelected = consignmentId === selectedConsignmentId

            return (
              <button
                className={`product-storages-return-option${isSelected ? ' is-selected' : ''}`}
                disabled={disabled}
                key={consignmentId || index}
                type="button"
                onClick={() => onSelect(consignmentId)}
              >
                <span className="product-storages-return-option-main">
                  <span className="product-storages-return-option-number">
                    {formatDate(consignment.FromDate)} {displayValue(consignment.ProductIncomeNumber)}
                  </span>
                  <span className="product-storages-return-option-meta">
                    {displayValue(getClientName(consignment.Supplier))}
                  </span>
                </span>
                <span className="app-role-pill is-gray product-storages-return-qty">
                  {formatAmount(consignment.RemainingQty)}
                </span>
              </button>
            )
          })}
        </ScrollArea.Autosize>
      ) : (
        <Text className="product-storages-return-empty" size="sm">
          {returnConsignments.length > 0
            ? t('За пошуком приходів не знайдено')
            : t('Доступних приходів для повернення не знайдено')}
        </Text>
      )}

      {selectedReturnConsignment ? (
        <div className="product-storages-return-details">
          <ReturnConsignmentDetail
            label={t('Постачальник')}
            value={getClientName(selectedReturnConsignment.Supplier)}
          />
          <ReturnConsignmentDetail
            label={t('Організація')}
            value={getOrganizationDisplayName(selectedReturnConsignment.Organization)}
          />
          <ReturnConsignmentDetail
            label={t('Доступно по партії')}
            value={formatAmount(selectedReturnConsignment.RemainingQty)}
          />
        </div>
      ) : null}
    </Stack>
  )
}

function ReturnConsignmentDetail({ label, value }: { label: string; value?: string | number }) {
  return (
    <div className="product-storages-return-detail">
      <span>{label}</span>
      <strong>{displayValue(value)}</strong>
    </div>
  )
}
