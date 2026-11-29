import {
  Alert,
  Anchor,
  Button,
  FileInput,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { CircleAlert, Download, Upload } from 'lucide-react'
import { type FormEvent, useEffect, useMemo, useRef } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableChip } from '../../../shared/ui/TableChip'
import type { ProductPlacementRow } from '../types'
import {
  displayValue,
  getProductName,
  getReturnedRowIndex,
  getVendorCode,
  type PlacementImportForm,
  RETURNED_TABLE_DEFAULT_LAYOUT,
  toInteger,
} from './productPlacementsHelpers'

export function ProductPlacementImportModal({
  error,
  isUploading,
  opened,
  storageOptions,
  onClose,
  onSubmit,
}: {
  error: string | null
  isUploading: boolean
  opened: boolean
  storageOptions: { label: string; value: string }[]
  onClose: () => void
  onSubmit: (form: PlacementImportForm) => void
}) {
  const { t } = useI18n()
  const [form, setForm] = useValueState<PlacementImportForm>(() => ({
    ColumnPlacement: 3,
    ColumnQty: 2,
    ColumnVendorCode: 1,
    EndRow: 1000,
    StartRow: 2,
    file: null,
    storageId: storageOptions[0]?.value || '',
  }))

  useEffect(() => {
    setForm((currentForm) => {
      if (
        currentForm.storageId &&
        storageOptions.some((option) => option.value === currentForm.storageId)
      ) {
        return currentForm
      }

      return {
        ...currentForm,
        storageId: storageOptions[0]?.value || '',
      }
    })
  }, [setForm, storageOptions])

  function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit(form)
  }

  return (
    <AppModal
      centered
      opened={opened}
      size="lg"
      title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Імпорт розміщень')}</span>}
      onClose={onClose}
    >
      <form onSubmit={submitForm}>
        <Stack className="app-compact-form" gap="md">
          {error && (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              {error}
            </Alert>
          )}
          <Select
            searchable
            allowDeselect={false}
            data={storageOptions}
            label={t('Склад')}
            placeholder={t('Оберіть склад')}
            value={form.storageId || null}
            onChange={(value) =>
              setForm((currentForm) => ({ ...currentForm, storageId: value || '' }))
            }
          />
          <FileInput
            clearable
            accept=".xlsx"
            label={t('Файл')}
            leftSection={<Upload size={16} />}
            placeholder={t('Оберіть файл')}
            value={form.file}
            onChange={(file) => setForm((currentForm) => ({ ...currentForm, file }))}
          />
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <NumberInput
              min={1}
              label={t('Колонка коду товару')}
              value={form.ColumnVendorCode}
              onChange={(value) =>
                setForm((currentForm) => ({
                  ...currentForm,
                  ColumnVendorCode: toInteger(value, 1),
                }))
              }
            />
            <NumberInput
              min={1}
              label={t('Колонка кількості')}
              value={form.ColumnQty}
              onChange={(value) =>
                setForm((currentForm) => ({
                  ...currentForm,
                  ColumnQty: toInteger(value, 2),
                }))
              }
            />
            <NumberInput
              min={1}
              label={t('Колонка розміщення')}
              value={form.ColumnPlacement}
              onChange={(value) =>
                setForm((currentForm) => ({
                  ...currentForm,
                  ColumnPlacement: toInteger(value, 3),
                }))
              }
            />
            <NumberInput
              min={1}
              label={t('Перший рядок')}
              value={form.StartRow}
              onChange={(value) =>
                setForm((currentForm) => ({
                  ...currentForm,
                  StartRow: toInteger(value, 2),
                }))
              }
            />
            <NumberInput
              min={1}
              label={t('Останній рядок')}
              value={form.EndRow}
              onChange={(value) =>
                setForm((currentForm) => ({
                  ...currentForm,
                  EndRow: toInteger(value, 1000),
                }))
              }
            />
          </SimpleGrid>
          <AppModalFooter>
            <Button color="gray" disabled={isUploading} variant="default" onClick={onClose}>
              {t('Скасувати')}
            </Button>
            <Button loading={isUploading} type="submit">
              {t('Завантажити')}
            </Button>
          </AppModalFooter>
        </Stack>
      </form>
    </AppModal>
  )
}

export function ReturnedProductsModal({
  canExport,
  canSubmit,
  error,
  isExporting,
  isSubmitting,
  opened,
  rows,
  onChangePlacement,
  onChangeQty,
  onClose,
  onExport,
  onOpenProductCard,
  onSubmit,
}: {
  canExport: boolean
  canSubmit: boolean
  error: string | null
  isExporting: boolean
  isSubmitting: boolean
  opened: boolean
  rows: ProductPlacementRow[]
  onChangePlacement: (index: number, placement: string) => void
  onChangeQty: (index: number, qty: number | string) => void
  onClose: () => void
  onExport: () => void
  onOpenProductCard: (productNetId: string) => void
  onSubmit: () => void
}) {
  const { t } = useI18n()
  const columns = useReturnedProductPlacementColumns({
    onChangePlacement,
    onChangeQty,
    onOpenProductCard,
  })
  const indexedRows = useMemo(
    () => rows.map((row, index) => ({ ...row, __returnedIndex: index })),
    [rows],
  )
  const toolbarLeft = useMemo(
    () => (
      <Text size="xs" c="dimmed">
        {t('Позицій')} {rows.length}
      </Text>
    ),
    [rows.length, t],
  )

  return (
    <AppModal
      centered
      opened={opened}
      size="min(1100px, 96vw)"
      title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Не пройшли імпорт')}</span>}
      onClose={onClose}
    >
      <Stack className="app-compact-form" gap="md">
        <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
          {t('Перевірте кількість або розміщення та відправте позиції повторно.')}
        </Alert>
        {error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}
        <DataTable
          columns={columns}
          data={indexedRows}
          defaultLayout={RETURNED_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Повернених позицій немає')}
          getRowId={(row, index) =>
            String(row.NetUid || row.Id || `${row.VendorCode || ''}-${index}`)
          }
          layoutVersion="product-placement-returned-table-1"
          maxHeight={460}
          minWidth={900}
          tableId="product-placement-returned"
          toolbarLeft={toolbarLeft}
        />
        <AppModalFooter>
          {canExport && (
            <Button
              leftSection={<Download size={16} />}
              loading={isExporting}
              variant="outline"
              onClick={onExport}
            >
              {t('Експорт')}
            </Button>
          )}
          {canSubmit && (
            <Button loading={isSubmitting} onClick={onSubmit}>
              {t('Оновити')}
            </Button>
          )}
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function useReturnedProductPlacementColumns({
  onChangePlacement,
  onChangeQty,
  onOpenProductCard,
}: {
  onChangePlacement: (index: number, placement: string) => void
  onChangeQty: (index: number, qty: number | string) => void
  onOpenProductCard: (productNetId: string) => void
}): DataTableColumn<ProductPlacementRow>[] {
  const { t } = useI18n()
  const handlersRef = useRef({ onChangePlacement, onChangeQty, onOpenProductCard })

  useEffect(() => {
    handlersRef.current = { onChangePlacement, onChangeQty, onOpenProductCard }
  })

  return useMemo<DataTableColumn<ProductPlacementRow>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Код товару'),
        width: 150,
        minWidth: 122,
        accessor: getVendorCode,
        cell: (row) =>
          renderVendorCodeCell(row, (netId) => handlersRef.current.onOpenProductCard(netId)),
      },
      {
        id: 'productName',
        header: t('Товар'),
        width: 260,
        minWidth: 220,
        accessor: getProductName,
        cell: (row) =>
          renderProductNameCell(row, (netId) => handlersRef.current.onOpenProductCard(netId)),
      },
      {
        id: 'placement',
        header: t('Розміщення'),
        width: 190,
        minWidth: 160,
        accessor: (row) => row.Placement,
        cell: (row) => (
          <TextInput
            aria-label={t('Розміщення')}
            value={row.Placement || ''}
            onChange={(event) =>
              handlersRef.current.onChangePlacement(
                getReturnedRowIndex(row),
                event.currentTarget.value,
              )
            }
          />
        ),
      },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 120,
        minWidth: 104,
        accessor: (row) => row.Qty,
        cell: (row) => (
          <NumberInput
            aria-label={t('Кількість')}
            min={0}
            value={row.Qty || 0}
            onChange={(value) =>
              handlersRef.current.onChangeQty(getReturnedRowIndex(row), value)
            }
          />
        ),
      },
      {
        id: 'error',
        header: t('Помилка'),
        width: 260,
        minWidth: 200,
        accessor: (row) => row.ErrorMessage,
        cell: (row) => (
          <Text c="red" size="sm" lineClamp={2}>
            {displayValue(row.ErrorMessage)}
          </Text>
        ),
      },
    ],
    [t],
  )
}

function renderVendorCodeCell(
  row: ProductPlacementRow,
  onOpenProductCard: (productNetId: string) => void,
) {
  const netId = row.Product?.NetUid
  const code = displayValue(getVendorCode(row))

  return netId ? (
    <Anchor
      c="dark.6"
      component="button"
      fw={600}
      style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}
      type="button"
      underline="always"
      onClick={(event) => {
        event.stopPropagation()
        onOpenProductCard(netId)
      }}
    >
      <TableChip tone="product" value={code} />
    </Anchor>
  ) : (
    <TableChip tone="product" value={code} />
  )
}

function renderProductNameCell(
  row: ProductPlacementRow,
  onOpenProductCard: (productNetId: string) => void,
) {
  const netId = row.Product?.NetUid
  const name = displayValue(getProductName(row))

  return netId ? (
    <Anchor
      c="dark.6"
      component="button"
      lineClamp={2}
      size="sm"
      type="button"
      underline="always"
      onClick={(event) => {
        event.stopPropagation()
        onOpenProductCard(netId)
      }}
    >
      {name}
    </Anchor>
  ) : (
    <Text size="sm" lineClamp={2}>
      {name}
    </Text>
  )
}
