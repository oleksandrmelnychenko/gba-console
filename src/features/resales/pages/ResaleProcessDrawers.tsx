import {
  Alert,
  Anchor,
  Button,
  Group,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
} from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableChip } from '../../../shared/ui/TableChip'
import { useResaleClientAgreements } from '../hooks/useResaleClientAgreements'
import type {
  CreatedResaleAvailabilityWithTotals,
  GroupingResaleAvailability,
  ResaleActionResult,
  ResaleAvailabilityItemModel,
  ResaleCreatePayload,
} from '../types'
import {
  applyResaleItemPatch,
  buildClientAgreementOptionsFromList,
  createProcessDrawerState,
  displayValue,
  findClientAgreementInList,
  formatAmount,
  formatMoney,
  getAvailabilityKey,
  getAvailabilityProductNetId,
  getProcessTotals,
  mapResaleAvailabilityItemForCreate,
  percentFormatter,
  PROCESS_CONFIRM_TABLE_DEFAULT_LAYOUT,
  PROCESS_TABLE_DEFAULT_LAYOUT,
  type ProcessDrawerState,
  toNumber,
} from './resalesHelpers'
import { ResaleClientSelect, TotalsCard } from './resalesShared'

const LazyProductCardModal = lazy(() =>
  import('../../products/components/ProductCardModal').then((module) => ({
    default: module.ProductCardModal,
  })),
)

export function ProcessSelectionConfirmDrawer({
  canOpenProductDetails,
  isSaving,
  opened,
  rows,
  onClose,
  onConfirm,
}: {
  canOpenProductDetails: boolean
  isSaving: boolean
  opened: boolean
  rows: GroupingResaleAvailability[]
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useI18n()
  const [productCardNetId, setProductCardNetId] = useValueState<string | null>(null)
  const totals = useMemo(
    () =>
      rows.reduce(
        (result, row) => ({
          qty: result.qty + (row.Qty || 0),
          sale: result.sale + (row.TotalSalePrice || 0),
          cost: result.cost + (row.TotalAccountingPrice || 0),
        }),
        { cost: 0, qty: 0, sale: 0 },
      ),
    [rows],
  )
  const columns = useMemo<DataTableColumn<GroupingResaleAvailability>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Артикул'),
        width: 132,
        minWidth: 112,
        accessor: (row) => row.VendorCode,
        cell: (row) => {
          const netId = getAvailabilityProductNetId(row)

          return netId && canOpenProductDetails ? (
            <Anchor
              component="button"
              fw={700}
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                setProductCardNetId(netId)
              }}
            >
              {displayValue(row.VendorCode)}
            </Anchor>
          ) : (
            <Text fw={700}>{displayValue(row.VendorCode)}</Text>
          )
        },
      },
      {
        id: 'productName',
        header: t('Товар'),
        width: 300,
        minWidth: 240,
        accessor: (row) => row.ProductName,
        cell: (row) => {
          const netId = getAvailabilityProductNetId(row)

          return netId && canOpenProductDetails ? (
            <Anchor
              component="button"
              lineClamp={2}
              size="sm"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                setProductCardNetId(netId)
              }}
            >
              {displayValue(row.ProductName)}
            </Anchor>
          ) : (
            <Text size="sm" lineClamp={2}>
              {displayValue(row.ProductName)}
            </Text>
          )
        },
      },
      {
        id: 'storage',
        header: t('Склад'),
        width: 180,
        minWidth: 140,
        accessor: (row) => row.FromStorage?.Name,
        cell: (row) => <TableChip tone="storage" value={displayValue(row.FromStorage?.Name)} />,
      },
      {
        id: 'specification',
        header: t('Специфікація'),
        width: 124,
        minWidth: 104,
        accessor: (row) => row.SpecificationCode,
        cell: (row) => displayValue(row.SpecificationCode),
      },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 112,
        minWidth: 96,
        align: 'right',
        accessor: (row) => row.Qty,
        cell: (row) => formatAmount(row.Qty),
      },
      {
        id: 'salePrice',
        numeric: true,
        header: t('Ціна продажу'),
        width: 130,
        minWidth: 112,
        align: 'right',
        accessor: (row) => row.SalePrice,
        cell: (row) => formatMoney(row.SalePrice),
      },
      {
        id: 'totalSale',
        numeric: true,
        header: t('Сума продажу'),
        width: 136,
        minWidth: 118,
        align: 'right',
        accessor: (row) => row.TotalSalePrice,
        cell: (row) => formatMoney(row.TotalSalePrice),
      },
    ],
    [canOpenProductDetails, setProductCardNetId, t],
  )

  return (
    <AppDrawer
      footer={
        <Group gap="sm">
          <Button color="gray" disabled={isSaving} variant="default" onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button disabled={!rows.length} loading={isSaving} onClick={onConfirm}>
            {t('Підтвердити')}
          </Button>
        </Group>
      }
      opened={opened}
      position="right"
      size="min(980px, 94vw)"
      title={t('Підтвердження обробки')}
      onClose={onClose}
    >
      <Stack className="app-compact-form" gap={8}>
        <div className="resale-confirm-summary">
          <div>
            <span>{t('Позицій')}</span>
            <strong>{rows.length}</strong>
          </div>
          <div>
            <span>{t('Кількість')}</span>
            <strong>{formatAmount(totals.qty)}</strong>
          </div>
          <div>
            <span>{t('Сума продажу')}</span>
            <strong className="app-money">{formatMoney(totals.sale)}</strong>
          </div>
          <div>
            <span>{t('Собівартість')}</span>
            <strong className="app-money">{formatMoney(totals.cost)}</strong>
          </div>
        </div>

        <DataTable
          columns={columns}
          data={rows}
          defaultLayout={PROCESS_CONFIRM_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Позиції не обрані')}
          getRowId={(row, index) => getAvailabilityKey(row) || String(index)}
          layoutVersion="resale-process-confirm-selection-1"
          maxHeight="calc(100vh - 270px)"
          minWidth={1040}
          showDensityToggle={false}
          tableId="resale-process-confirm-selection"
        />
      </Stack>
      {canOpenProductDetails && productCardNetId && (
        <Suspense fallback={null}>
          <LazyProductCardModal
            productNetId={productCardNetId}
            onClose={() => setProductCardNetId(null)}
          />
        </Suspense>
      )}
    </AppDrawer>
  )
}

export function ResaleProcessDrawer({
  canOpenProductDetails,
  fromStorageId,
  isSaving,
  opened,
  processData,
  productNetIdByProductId,
  onClose,
  onCreate,
  onRecalculate,
}: {
  canOpenProductDetails: boolean
  fromStorageId?: number
  isSaving: boolean
  opened: boolean
  processData: CreatedResaleAvailabilityWithTotals | null
  productNetIdByProductId: Map<number, string>
  onClose: () => void
  onCreate: (payload: ResaleCreatePayload) => void
  onRecalculate: (
    payload: ResaleAvailabilityItemModel[],
  ) => Promise<ResaleActionResult<CreatedResaleAvailabilityWithTotals>>
}) {
  const { t } = useI18n()
  const [processForm, setProcessForm] = useValueState<ProcessDrawerState>(() =>
    createProcessDrawerState(processData),
  )
  const [isRecalculating, setRecalculating] = useValueState(false)
  const [productCardNetId, setProductCardNetId] = useValueState<string | null>(null)
  const rowsRef = useRef<ResaleAvailabilityItemModel[]>(processForm.rows)
  const recalculateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const recalculateRequestRef = useRef(0)
  const {
    agreements: clientAgreements,
    error: clientAgreementsError,
    isLoading: isLoadingClientAgreements,
    loadForClient: loadClientAgreements,
  } = useResaleClientAgreements(processForm.activeProcessData?.Organization?.Id)
  const getProductNetId = useCallback(
    (row: ResaleAvailabilityItemModel) => productNetIdByProductId.get(row.ProductId) || null,
    [productNetIdByProductId],
  )
  const columns = useProcessColumns({
    canOpenProductDetails,
    getProductNetId,
    onChangeAmount: updateAmount,
    onChangeQty: updateQty,
    onChangeSalePrice: updateSalePrice,
    onOpenProductCard: setProductCardNetId,
  })
  const totals = useMemo(
    () => getProcessTotals(processForm.activeProcessData, processForm.rows),
    [processForm.activeProcessData, processForm.rows],
  )
  const rowsWithIndex = useMemo(
    () => processForm.rows.map((row, index) => ({ ...row, __rowIndex: index })),
    [processForm.rows],
  )
  const clientAgreementOptions = useMemo(
    () =>
      buildClientAgreementOptionsFromList(
        clientAgreements,
        processForm.activeProcessData?.Organization || undefined,
      ),
    [clientAgreements, processForm.activeProcessData?.Organization],
  )

  useEffect(() => {
    rowsRef.current = processForm.rows
  }, [processForm.rows])

  useEffect(
    () => () => {
      if (recalculateTimerRef.current) {
        clearTimeout(recalculateTimerRef.current)
        recalculateTimerRef.current = null
      }
      recalculateRequestRef.current += 1
    },
    [],
  )

  function updateQty(index: number, value: number | string) {
    updateRow(index, { QtyToReSale: toNumber(value) })
  }

  function updateSalePrice(index: number, value: number | string) {
    updateRow(index, { SalePrice: toNumber(value) })
  }

  function updateAmount(index: number, value: number | string) {
    updateRow(index, { Amount: toNumber(value) })
  }

  function updateRow(index: number, patch: Partial<ResaleAvailabilityItemModel>) {
    const nextRows = rowsRef.current.map((row, rowIndex) =>
      rowIndex === index ? applyResaleItemPatch(row, patch) : row,
    )
    rowsRef.current = nextRows

    scheduleProcessRecalculate(nextRows)

    setProcessForm((currentForm) => ({
      ...currentForm,
      isDirty: true,
      rows: nextRows,
    }))
  }

  function cancelPendingProcessRecalculate(): number {
    if (recalculateTimerRef.current) {
      clearTimeout(recalculateTimerRef.current)
      recalculateTimerRef.current = null
    }

    recalculateRequestRef.current += 1
    setRecalculating(false)

    return recalculateRequestRef.current
  }

  function scheduleProcessRecalculate(rows: ResaleAvailabilityItemModel[]) {
    const requestId = cancelPendingProcessRecalculate()

    recalculateTimerRef.current = setTimeout(() => {
      recalculateTimerRef.current = null
      void recalculateRows(rows, requestId)
    }, 500)
  }

  async function recalculateRows(
    rowsOverride?: ResaleAvailabilityItemModel[],
    requestId = cancelPendingProcessRecalculate(),
  ) {
    const rowsToRecalculate = rowsOverride ?? rowsRef.current

    if (!rowsToRecalculate.length || recalculateRequestRef.current !== requestId) {
      return
    }

    setRecalculating(true)
    setProcessForm((currentForm) => ({ ...currentForm, warning: null }))

    try {
      const result = await onRecalculate(rowsToRecalculate)

      if (recalculateRequestRef.current === requestId) {
        if (result.warning) {
          setProcessForm((currentForm) => ({ ...currentForm, warning: result.warning || null }))
        } else if (result.data) {
          const recalculatedRows = result.data.ReSaleAvailabilityItemModels || []
          rowsRef.current = recalculatedRows
          setProcessForm((currentForm) => ({
            ...currentForm,
            activeProcessData: result.data || null,
            isDirty: false,
            rows: recalculatedRows,
            warning: null,
          }))
        }
      }
    } catch (recalculateError) {
      if (recalculateRequestRef.current === requestId) {
        setProcessForm((currentForm) => ({
          ...currentForm,
          warning: {
            Message:
              recalculateError instanceof Error
                ? recalculateError.message
                : t('Не вдалося перерахувати позиції'),
          },
        }))
      }
    } finally {
      if (recalculateRequestRef.current === requestId) {
        setRecalculating(false)
      }
    }
  }

  function create() {
    if (!processForm.clientAgreement || !fromStorageId) {
      setProcessForm((currentForm) => ({
        ...currentForm,
        warning: {
          Message: t('Оберіть клієнта, угоду і склад'),
        },
      }))
      return
    }

    if (isRecalculating || processForm.isDirty) {
      setProcessForm((currentForm) => ({
        ...currentForm,
        warning: {
          Message: t('Перерахуйте позиції перед створенням'),
        },
      }))
      return
    }

    cancelPendingProcessRecalculate()
    onCreate({
      ClientAgreement: processForm.clientAgreement,
      Comment: processForm.comment,
      FromStorageId: fromStorageId,
      Organization: processForm.activeProcessData?.Organization,
      ReSaleAvailabilityModels: processForm.rows.map(mapResaleAvailabilityItemForCreate),
    })
  }

  function closeProcessDrawer() {
    cancelPendingProcessRecalculate()
    setRecalculating(false)
    onClose()
  }

  return (
    <AppDrawer
      footer={
        <Group>
          <Button
            loading={isRecalculating}
            variant="default"
            onClick={() => void recalculateRows()}
          >
            {t('Перерахувати')}
          </Button>
          <Button
            disabled={isRecalculating || processForm.isDirty}
            loading={isSaving}
            onClick={create}
          >
            {t('Створити')}
          </Button>
        </Group>
      }
      opened={opened}
      position="right"
      size="min(1180px, 96vw)"
      title={t('Обробка перепродажу')}
      onClose={closeProcessDrawer}
    >
      <Stack className="app-compact-form" gap={8}>
        {processForm.warning && (
          <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {processForm.warning.Message}
          </Alert>
        )}
        {processForm.isDirty && !processForm.warning && (
          <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {t('Перерахуйте позиції перед створенням')}
          </Alert>
        )}
        {clientAgreementsError && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {t('Не вдалося завантажити угоди клієнта')}: {clientAgreementsError}
          </Alert>
        )}
        {processForm.client &&
          !isLoadingClientAgreements &&
          !clientAgreementsError &&
          clientAgreements.length === 0 && (
            <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
              {t('Для клієнта немає активної угоди перепродажу цієї організації')}
            </Alert>
          )}
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="sm">
          <ResaleClientSelect
            label={t('Клієнт')}
            selectedClient={processForm.client}
            onSelectClient={(nextClient) => {
              setProcessForm((currentForm) => ({
                ...currentForm,
                client: nextClient,
                clientAgreement: null,
              }))
              void loadClientAgreements(nextClient?.NetUid)
            }}
          />
          <Select
            searchable
            data={clientAgreementOptions}
            disabled={!processForm.client || isLoadingClientAgreements}
            label={t('Угода')}
            nothingFoundMessage={t('Активних угод перепродажу не знайдено')}
            rightSection={isLoadingClientAgreements ? <Text size="xs">...</Text> : undefined}
            value={
              processForm.clientAgreement?.NetUid || processForm.clientAgreement?.Id
                ? String(processForm.clientAgreement.NetUid || processForm.clientAgreement.Id)
                : null
            }
            onChange={(value) => {
              setProcessForm((currentForm) => ({
                ...currentForm,
                clientAgreement: findClientAgreementInList(clientAgreements, value),
              }))
            }}
          />
        </SimpleGrid>
        <Textarea
          label={t('Коментар')}
          minRows={2}
          value={processForm.comment}
          onChange={(event) => {
            const nextValue = event.currentTarget.value
            setProcessForm((currentForm) => ({ ...currentForm, comment: nextValue }))
          }}
        />
        <div className="app-detail-field">
          <span>{t('Організація')}</span>
          <TableChip
            tone="product"
            value={getOrganizationDisplayName(processForm.activeProcessData?.Organization)}
          />
        </div>
        <TotalsCard
          items={[
            { label: t('Кількість'), value: formatAmount(totals.qty) },
            { label: t('Сума'), value: formatMoney(totals.value) },
            { label: t('ПДВ'), value: formatMoney(totals.vat) },
            { label: t('Вага'), value: formatAmount(totals.weight) },
          ]}
        />
        <DataTable
          columns={columns}
          data={rowsWithIndex}
          defaultLayout={PROCESS_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Позицій для обробки немає')}
          getRowId={(row, index) => `${row.ProductId}-${row.FromStorageId}-${index}`}
          layoutVersion="resale-process-table-1"
          maxHeight="calc(100vh - 500px)"
          minWidth={1120}
          tableId="resale-process"
        />
      </Stack>
      {canOpenProductDetails && productCardNetId && (
        <Suspense fallback={null}>
          <LazyProductCardModal
            productNetId={productCardNetId}
            onClose={() => setProductCardNetId(null)}
          />
        </Suspense>
      )}
    </AppDrawer>
  )
}

function useProcessColumns({
  canOpenProductDetails,
  getProductNetId,
  onChangeAmount,
  onChangeQty,
  onChangeSalePrice,
  onOpenProductCard,
}: {
  canOpenProductDetails: boolean
  getProductNetId: (row: ResaleAvailabilityItemModel) => string | null
  onChangeAmount: (index: number, value: number | string) => void
  onChangeQty: (index: number, value: number | string) => void
  onChangeSalePrice: (index: number, value: number | string) => void
  onOpenProductCard: (netId: string) => void
}): DataTableColumn<ResaleAvailabilityItemModel & { __rowIndex: number }>[] {
  const { t } = useI18n()
  const handlersRef = useRef({
    onChangeAmount,
    onChangeQty,
    onChangeSalePrice,
    onOpenProductCard,
  })

  useEffect(() => {
    handlersRef.current = {
      onChangeAmount,
      onChangeQty,
      onChangeSalePrice,
      onOpenProductCard,
    }
  })

  return useMemo<DataTableColumn<ResaleAvailabilityItemModel & { __rowIndex: number }>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Код товару'),
        width: 130,
        minWidth: 110,
        accessor: (row) => row.VendorCode,
        cell: (row) => {
          const netId = getProductNetId(row)

          return netId && canOpenProductDetails ? (
            <Anchor
              component="button"
              fw={700}
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                handlersRef.current.onOpenProductCard(netId)
              }}
            >
              {displayValue(row.VendorCode)}
            </Anchor>
          ) : (
            <Text fw={700}>{displayValue(row.VendorCode)}</Text>
          )
        },
      },
      {
        id: 'productName',
        header: t('Товар'),
        width: 260,
        minWidth: 220,
        accessor: (row) => row.ProductName,
        cell: (row) => {
          const netId = getProductNetId(row)

          return netId && canOpenProductDetails ? (
            <Anchor
              component="button"
              size="sm"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                handlersRef.current.onOpenProductCard(netId)
              }}
            >
              {displayValue(row.ProductName)}
            </Anchor>
          ) : (
            displayValue(row.ProductName)
          )
        },
      },
      {
        id: 'qty',
        header: t('Доступно'),
        width: 104,
        align: 'right',
        accessor: (row) => row.Qty,
        cell: (row) => formatAmount(row.Qty),
      },
      {
        id: 'measure',
        header: t('Од. виміру'),
        width: 116,
        accessor: (row) => row.MeasureUnit,
        cell: (row) => displayValue(row.MeasureUnit),
      },
      {
        id: 'specification',
        header: t('Специфікація'),
        width: 132,
        accessor: (row) => row.SpecificationCode,
        cell: (row) => displayValue(row.SpecificationCode),
      },
      {
        id: 'price',
        numeric: true,
        header: t('Собівартість'),
        width: 128,
        align: 'right',
        accessor: (row) => row.Price,
        cell: (row) => formatMoney(row.Price),
      },
      {
        id: 'qtyToResale',
        header: t('Кількість'),
        width: 132,
        accessor: (row) => row.QtyToReSale,
        cell: (row) => (
          <NumberInput
            min={0}
            value={row.QtyToReSale}
            onChange={(value) => handlersRef.current.onChangeQty(row.__rowIndex, value)}
          />
        ),
      },
      {
        id: 'salePrice',
        numeric: true,
        header: t('Ціна продажу'),
        width: 140,
        accessor: (row) => row.SalePrice,
        cell: (row) => (
          <NumberInput
            min={0}
            value={row.SalePrice}
            onChange={(value) => handlersRef.current.onChangeSalePrice(row.__rowIndex, value)}
          />
        ),
      },
      {
        id: 'vat',
        numeric: true,
        header: t('ПДВ'),
        width: 116,
        align: 'right',
        accessor: (row) => row.Vat,
        cell: (row) => formatMoney(row.Vat),
      },
      {
        id: 'amount',
        numeric: true,
        header: t('Сума'),
        width: 140,
        accessor: (row) => row.Amount,
        cell: (row) => (
          <NumberInput
            min={0}
            value={row.Amount}
            onChange={(value) => handlersRef.current.onChangeAmount(row.__rowIndex, value)}
          />
        ),
      },
      {
        id: 'profit',
        numeric: true,
        header: t('Прибуток'),
        width: 120,
        align: 'right',
        accessor: (row) => row.Profit,
        cell: (row) => formatMoney(row.Profit),
      },
      {
        id: 'profitability',
        header: t('Рентабельність'),
        width: 132,
        align: 'right',
        accessor: (row) => row.Profitability,
        cell: (row) => `${percentFormatter.format(row.Profitability || 0)}%`,
      },
    ],
    [canOpenProductDetails, getProductNetId, t],
  )
}
