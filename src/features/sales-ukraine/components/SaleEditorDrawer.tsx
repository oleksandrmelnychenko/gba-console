import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { formatDebtAmount, getDebtBalanceLines } from '../../sales-debtors/model/debtorCurrency'
import { DebtAgingInfo } from '../../sales-debtors/components/DebtAgingInfo'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { TableChip } from '../../../shared/ui/TableChip'
import { getEurToUahNote } from '../eurToUahNote'
import {
  Alert,
  Button,
  Card,
  FileInput,
  Group,
  Loader,
  NumberInput,
  ScrollArea,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Copy, Merge, Plus, ReceiptText, Search, Share2, TriangleAlert, Truck } from 'lucide-react'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DocumentDetailLayout, DocumentDetailSection } from '../../../shared/ui/document-detail/DocumentDetail'
import './sale-add-product.css'
import { TransporterNameWithIcon } from '../../../shared/transporter-icons/TransporterIcon'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import {
  convertVatSaleAndGetPaymentDocument,
  getOnlineShopReassignmentAgreements,
  getSaleById,
  getSaleClientAgreements,
  getSaleClientDebtTotal,
  getRetailPaymentStatusBySaleId,
  searchSaleProducts,
  searchOnlineShopReassignmentClients,
  switchSale,
  type SwitchSalePayload,
  updateSaleFromData,
} from '../api/salesUkraineApi'
import { getSaleReviewIssues, type SaleReviewIssueCode } from '../saleReviewGuards'
import {
  SALES_TTN_FILE_ACCEPT,
  getOrderItemQuantityLimit,
  getSalesTtnFileValidationError,
  normalizePersistedGuid,
} from '../salesPayloadGuards'
import {
  getOrderItemBaseDiscountSuppressionReason,
  getVisibleOrderItemBaseDiscount,
  type OrderItemBaseDiscountSuppressionReason,
} from '../saleDiscounts'
import { getSaleLocalCurrencyCode, isNonVatEurSale, roundMoney } from '../saleMoney'
import { getSaleFileMutationContext, SALE_FILE_MUTATION_INTENTS } from '../saleFileMutation'
import { isStatusType } from '../saleStatus'
import {
  createAddOrUpdateSalesCartMutation,
  usePersistentSalesCartMutation,
} from '../usePersistentSalesCartMutation'
import { usePersistentSaleFileMutation } from '../usePersistentSaleFileMutation'
import { usePersistentSaleJsonMutationRunner } from '../usePersistentSaleJsonMutation'
import type { WizardCartMutationRequest } from './new-sale-wizard/wizardCartMutation'
import type { WizardCartMutationExpectation } from './new-sale-wizard/wizardMutationOperation'
import { SaleDocumentWarehouseSelect } from './new-sale-wizard/SaleDocumentWarehouseSelect'
import { MergedSalesDrawer } from './MergedSalesDrawer'
import { SaleDetailsDrawer } from './SaleDetailsDrawer'
import { usePermissions } from '../../auth/usePermissions'
import './sale-editor-drawer.css'
import type {
  SaleClientDebtTotal,
  SalesUkraineClientAgreement,
  SalesUkraineClientOption,
  SalesUkraineOrderItem,
  SalesUkraineProduct,
  SalesUkraineRetailPaymentStatus,
  SalesUkraineSale,
} from '../types'

const amountFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
const quantityFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 8 })
const EMPTY_GUID = '00000000-0000-0000-0000-000000000000'
const EMPTY_RETAIL_PAYMENT_STATE: RetailPaymentState = {
  error: null,
  key: '',
  status: null,
}

type RetailPaymentState = {
  error: string | null
  key: string
  status: SalesUkraineRetailPaymentStatus | null
}

type SaleEditorTab = 'products' | 'client'
type SaleCartMutationRunner = (
  request: WizardCartMutationRequest,
  expectation: WizardCartMutationExpectation,
  fallbackMessage: string,
) => Promise<boolean>

export function SaleEditorDrawer({
  loadSale = getSaleById,
  sale,
  onClose,
  onSaved,
}: {
  loadSale?: typeof getSaleById
  onClose: () => void
  onSaved?: (sale: SalesUkraineSale | null) => void
  sale: SalesUkraineSale | null
}) {
  const { t } = useI18n()

  return (
    <AppDrawer
      className="app-compact-form"
      opened={Boolean(sale)}
      position="right"
      size="min(1080px, 100vw)"
      title={sale ? `${t('Продаж')} ${sale.SaleNumber?.Value || ''}`.trim() : t('Продаж')}
      onClose={onClose}
    >
      {sale && <SaleEditorContent key={sale.NetUid || sale.Id} initialSale={sale} loadSale={loadSale} onSaved={onSaved} />}
    </AppDrawer>
  )
}

function SaleEditorContent({
  initialSale,
  loadSale,
  onSaved,
}: {
  initialSale: SalesUkraineSale
  loadSale: typeof getSaleById
  onSaved?: (sale: SalesUkraineSale | null) => void
}) {
  const { t } = useI18n()
  const { can } = usePermissions()
  const canConvertMergedToBill = can(PermissionKeys.SalesUkraine.Sale.ConvertMergedToBill)
  const canReassign = can(PermissionKeys.SalesUkraine.Sale.Reassign)
  const [sale, setSale] = useValueState<SalesUkraineSale>(initialSale)
  const [retailPaymentState, setRetailPaymentState] =
    useValueState<RetailPaymentState>(EMPTY_RETAIL_PAYMENT_STATE)
  const [isLoading, setLoading] = useValueState(true)
  const [error, setError] = useValueState<string | null>(null)
  const [editingItem, setEditingItem] = useValueState<SalesUkraineOrderItem | null>(null)
  const [deletingItem, setDeletingItem] = useValueState<SalesUkraineOrderItem | null>(null)
  const [isDeleting, setDeleting, tryStartDeleting] = useBusyState()
  const [isAddOpen, setAddOpen] = useValueState(false)
  const [isDetailsOpen, setDetailsOpen] = useValueState(false)
  const [isConvertOpen, setConvertOpen] = useValueState(false)
  const [isConverting, setConverting] = useValueState(false)
  const [invoiceTtnFile, setInvoiceTtnFile] = useValueState<File | null>(null)
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<number | null>(null)
  const [isMergedOpen, setMergedOpen] = useValueState(false)
  const [isReassignOpen, setReassignOpen] = useValueState(false)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const shouldNotifySavedRef = useRef(false)
  const onSavedRef = useRef(onSaved)
  useEffect(() => {
    onSavedRef.current = onSaved
  }, [onSaved])
  const reloadAfterSave = () => {
    shouldNotifySavedRef.current = true
    reload()
  }
  const [activeTab, setActiveTab] = useState<SaleEditorTab>('products')
  const cartMutation = usePersistentSalesCartMutation({
    recoverOnOpen: true,
    context: `sale-editor:${String(initialSale.NetUid || initialSale.Id || '')}`,
    onCommitted: (committedSale) => {
      setSale(committedSale)
      onSavedRef.current?.(committedSale)
    },
    onRejected: (message) => notifications.show({ color: 'orange', message, autoClose: 5000 }),
    reconcile: async () => {
      const netUid = sale.NetUid || initialSale.NetUid

      return netUid ? loadSale(netUid) : null
    },
  })
  const fileMutation = usePersistentSaleFileMutation(
    getSaleFileMutationContext(initialSale),
    SALE_FILE_MUTATION_INTENTS.invoiceConversion,
  )

  useEffect(() => {
    const netId = initialSale.NetUid

    if (!netId) {
      setLoading(false)

      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)

    async function load(id: string) {
      try {
        const next = await loadSale(id)

        if (!cancelled) {
          if (!next || next.HasDetails === false || !next.Order) {
            setError(t('Не вдалося завантажити повні дані продажу'))
          } else {
            const hydrated = { ...next, HasDetails: true }
            setSale(hydrated)
            if (shouldNotifySavedRef.current) {
              shouldNotifySavedRef.current = false
              onSavedRef.current?.(hydrated)
            }
          }
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити продаж'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load(netId)

    return () => {
      cancelled = true
    }
  }, [initialSale.NetUid, loadSale, reloadKey, setError, setLoading, setSale, t])

  const retailSaleId = typeof sale.Id === 'number' && sale.Id > 0 ? sale.Id : null
  const retailClientKey = getEntityKey(sale.RetailClient)
  const retailPaymentKey = retailSaleId && retailClientKey ? `${retailSaleId}:${retailClientKey}:${reloadKey}` : ''
  const isRetailPaymentLoading = Boolean(retailPaymentKey && retailPaymentState.key !== retailPaymentKey)
  const retailPaymentStatus = retailPaymentState.status
  const retailPaymentError = retailPaymentState.error

  useEffect(() => {
    let cancelled = false
    const commit = (nextState: RetailPaymentState) => {
      if (!cancelled) {
        setRetailPaymentState(nextState)
      }
    }

    if (!retailSaleId || !retailClientKey || !retailPaymentKey) {
      commit(EMPTY_RETAIL_PAYMENT_STATE)
      return
    }

    async function loadRetailPaymentStatus(saleId: number) {
      try {
        const next = await getRetailPaymentStatusBySaleId(saleId)

        commit({ error: null, key: retailPaymentKey, status: next })
      } catch (loadError) {
        commit({
          error: loadError instanceof Error ? loadError.message : t('Не вдалося перевірити оплату'),
          key: retailPaymentKey,
          status: null,
        })
      }
    }

    void loadRetailPaymentStatus(retailSaleId)

    return () => {
      cancelled = true
    }
  }, [
    retailClientKey,
    retailPaymentKey,
    retailSaleId,
    setRetailPaymentState,
    t,
  ])

  const orderItems = Array.isArray(sale.Order?.OrderItems) ? sale.Order.OrderItems : []
  const isEditable = !sale.IsLocked && !cartMutation.isRecovering
  const useEurToUah = isNonVatEurSale(sale)
  const editorCurrencyCode = getSaleLocalCurrencyCode(sale)
  const headerTotal = useEurToUah
    ? getNumber(sale.TotalAmountEurToUah) ?? roundMoney(orderItems.reduce((sum, item) => sum + (getNumber(item.TotalAmountEurToUah) ?? 0), 0))
    : getNumber(sale.TotalAmountLocal) ?? getNumber(sale.TotalAmount) ?? 0
  const itemColumns = useItemColumns({ canEdit: isEditable, onDelete: setDeletingItem, onEditQty: setEditingItem, useEurToUah })
  const reviewIssues = getSaleReviewIssues(sale, { isRetailPaymentLoading, retailPaymentStatus })
  const hasHydratedSale = sale.HasDetails !== false && Boolean(sale.Order)

  async function loadSaleForMutation(): Promise<SalesUkraineSale> {
    const netUid = normalizePersistedGuid(sale.NetUid || initialSale.NetUid)

    if (!netUid) {
      throw new Error(t('Продаж не має збереженого ідентифікатора'))
    }

    const fresh = await loadSale(netUid)

    if (!fresh || fresh.HasDetails === false || !fresh.Order) {
      throw new Error(t('Не вдалося завантажити повні дані продажу'))
    }

    const hydrated = { ...fresh, HasDetails: true }
    setSale(hydrated)

    return hydrated
  }

  async function confirmDelete() {
    const orderItem = deletingItem
    const orderItemNetUid = normalizePersistedGuid(orderItem?.NetUid)

    if (!orderItem || !orderItemNetUid) {
      notifications.show({ color: 'red', message: t('Позиція не має збереженого ідентифікатора') })

      return
    }

    if (!tryStartDeleting()) {
      return
    }

    try {
      const completed = await cartMutation.run(
        { kind: 'delete', orderItemNetId: orderItemNetUid },
        {
          beforeQty: getNumber(orderItem.Qty) ?? 0,
          kind: 'row-deleted',
          rowNetUid: orderItemNetUid,
        },
        t('Не вдалося видалити товар'),
      )

      if (!completed) {
        return
      }

      notifications.show({ color: 'green', message: t('Товар видалено') })
      setDeletingItem(null)
      reloadAfterSave()
    } catch (error) {
      notifications.show({ color: 'red', message: error instanceof Error ? error.message : t('Не вдалося видалити товар') })
    } finally {
      setDeleting(false)
    }
  }

  async function convertToInvoice() {
    setConverting(true)

    try {
      const mutationSale = fileMutation.reconciliationRequired
        ? sale
        : await loadSaleForMutation()
      const invoicePayload = createInvoicePayload(mutationSale, selectedWarehouseId)
      if (!fileMutation.reconciliationRequired && !mutationSale.ChangedToInvoice
        && (!Number.isSafeInteger(invoicePayload.RegistrarStorageId) || Number(invoicePayload.RegistrarStorageId) <= 0)) {
        throw new Error(t('Оберіть склад документа'))
      }
      const issues = getSaleReviewIssues(mutationSale, {
        isRetailPaymentLoading,
        retailPaymentStatus,
      })

      if (!fileMutation.reconciliationRequired && issues.length > 0) {
        notifications.show({ color: 'orange', message: t('Заповніть обов’язкові дані продажу') })

        return
      }

      const fileValidationError = getSalesTtnFileValidationError(invoiceTtnFile)

      if (fileValidationError) {
        throw new Error(t(fileValidationError))
      }

      const pendingKind = fileMutation.pendingKind
      const kind = fileMutation.reconciliationRequired
        ? pendingKind
        : mutationSale.IsVatSale ? 'sale-vat-document' : 'sale-update-file'

      if (!kind) {
        throw new Error(t('Неможливо визначити файлову операцію для звірки'))
      }

      if (kind === 'sale-vat-document') {
        const document = fileMutation.reconciliationRequired
          ? await fileMutation.reconcile(kind, invoiceTtnFile, convertVatSaleAndGetPaymentDocument)
          : await fileMutation.run(
              kind,
              invoicePayload,
              invoiceTtnFile,
              convertVatSaleAndGetPaymentDocument,
            )

        if (!document) {
          return
        }

        const url = document.pdfUrl || document.excelUrl

        if (url) {
          window.open(url, '_blank', 'noopener,noreferrer')
        }
      } else {
        const result = fileMutation.reconciliationRequired
          ? await fileMutation.reconcile(kind, invoiceTtnFile, updateSaleFromData)
          : await fileMutation.run(
              kind,
              invoicePayload,
              invoiceTtnFile,
              updateSaleFromData,
            )

        if (!result) {
          return
        }
      }

      notifications.show({ color: 'green', message: t('Накладну створено') })
      setConvertOpen(false)
      setInvoiceTtnFile(null)
      reloadAfterSave()
    } catch (error) {
      notifications.show({ color: 'red', message: error instanceof Error ? error.message : t('Не вдалося створити накладну') })
    } finally {
      setConverting(false)
    }
  }

  async function copySaleData() {
    const header = [
      '#',
      t('Код Виробника'),
      t('Назва товару'),
      t('К-сть'),
      t('Ціна'),
      t('Сума'),
    ].join('\t')

    const rows = orderItems.map((item, index) => {
      return [
        index + 1,
        item.Product?.VendorCode || item.Product?.Articul || '',
        item.Product?.NameUA || item.Product?.Name || '',
        getNumber(item.Qty) ?? '',
        getOrderItemUnitPriceEur(item) ?? '',
        getNumber(item.TotalAmount) ?? getNumber(item.TotalAmountLocal) ?? '',
      ].join('\t')
    })

    try {
      await navigator.clipboard.writeText([header, ...rows].join('\n'))
      notifications.show({ color: 'green', message: t('Дані скопійовано') })
    } catch {
      notifications.show({ color: 'red', message: t('Не вдалося скопіювати') })
    }
  }

  const canConvert = isEditable && isStatusType(sale.BaseLifeCycleStatus?.SaleLifeCycleType, 0)

  return (
    <Stack gap="md">
      {error && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      )}
      {cartMutation.isRecovering && <Text size="sm">{t('Перевіряємо попередню зміну кошика…')}</Text>}
      {cartMutation.pendingError && !cartMutation.isRecovering && (
        <Alert color="orange" icon={<TriangleAlert size={18} />} variant="light">
          <Stack gap="xs">
            <Text size="sm">{cartMutation.pendingError}</Text>
            <Button size="xs" variant="light" onClick={() => {
              void cartMutation.retryPending().catch((error) => notifications.show({
                color: 'red', message: error instanceof Error ? error.message : t('Не вдалося виконати запит'),
              }))
            }}>{t('Повторити запит')}</Button>
          </Stack>
        </Alert>
      )}
      {fileMutation.pendingError && (
        <Alert color="orange" icon={<TriangleAlert size={18} />} variant="light">
          <Stack gap="xs">
            <Text size="sm">{fileMutation.pendingError}</Text>
            {!isConvertOpen && fileMutation.canReconcile && (
              <Button size="xs" variant="light" onClick={() => setConvertOpen(true)}>
                {t('Звірити створення накладної')}
              </Button>
            )}
          </Stack>
        </Alert>
      )}

      <Card className="app-section-card sale-editor-summary" withBorder padding={12} radius="md">
        <Group justify="space-between" align="flex-start" wrap="wrap">
          <Stack className="sale-editor-summary__identity" gap={4}>
            <Text className="sale-editor-summary__client">
              {displayValue(getClientName(sale))}
            </Text>
            <TableChip tone="neutral" value={displayValue(sale.ClientAgreement?.Agreement?.Name)} />
            <TableChip tone="product" value={getOrganizationDisplayName(sale.ClientAgreement?.Agreement?.Organization)} />
          </Stack>
          <Stack gap={4} align="flex-end">
            <Group gap="xs">
              {sale.IsVatSale && (
                <TableChip tone="document" value={t('ПДВ')} />
              )}
              {sale.IsLocked && (
                <TableChip tone="danger" value={t('Заблоковано')} />
              )}
              {isLoading && <Loader size="xs" />}
            </Group>
            <Group gap={8} wrap="nowrap">{useEurToUah ? (
              <Tooltip label={t(getEurToUahNote(sale))}>
                <Text className="app-money sale-editor-summary__amount">{amountFormatter.format(headerTotal)}</Text>
              </Tooltip>
            ) : (
              <Text className="app-money sale-editor-summary__amount">{amountFormatter.format(headerTotal)}</Text>
            )}<TableChip tone="source" value={editorCurrencyCode} /></Group>
            <Text size="xs" c="dimmed">
              {t('ПДВ')}: <span className="app-money app-money-meta">{amountFormatter.format(getNumber(sale.Order?.TotalVat) ?? 0)}</span>
            </Text>
          </Stack>
        </Group>
      </Card>

      <Group justify="flex-end" gap="sm">
        {Array.isArray(sale.InputSaleMerges) && sale.InputSaleMerges.length > 0 && (
          <Button leftSection={<Merge size={16} />} variant="outline" onClick={() => setMergedOpen(true)}>
            {t("Об'єднання")}
          </Button>
        )}
        <Button
          disabled={orderItems.length === 0}
          leftSection={<Copy size={16} />}
          variant="outline"
          onClick={copySaleData}
        >
          {t('Копіювати')}
        </Button>
        {isEditable && canReassign && (
          <Button leftSection={<Share2 size={16} />} variant="outline" onClick={() => setReassignOpen(true)}>
            {t('Переназначити')}
          </Button>
        )}
        {(sale.Transporter || isEditable) && (
          <Button leftSection={<Truck size={16} />} variant="outline" onClick={() => setDetailsOpen(true)}>
            {t('Доставка')}
          </Button>
        )}
        {(canConvert || fileMutation.reconciliationRequired) && (
          <Button
            color="teal"
            disabled={!fileMutation.reconciliationRequired && (isLoading || !hasHydratedSale)}
            leftSection={<ReceiptText size={16} />}
            onClick={() => setConvertOpen(true)}
          >
            {t(fileMutation.reconciliationRequired ? 'Звірити накладну' : 'Зробити накладну')}
          </Button>
        )}
      </Group>

      <div className="sale-editor-tabs">
        <div aria-label={t('Розділи продажу')} className="pill-tabs" role="tablist">
          <button
            aria-selected={activeTab === 'products'}
            className={`pill-tab${activeTab === 'products' ? ' is-active' : ''}`}
            role="tab"
            type="button"
            onClick={() => setActiveTab('products')}
          >
            {t('Товари')} ({orderItems.length})
          </button>
          <button
            aria-selected={activeTab === 'client'}
            className={`pill-tab${activeTab === 'client' ? ' is-active' : ''}`}
            role="tab"
            type="button"
            onClick={() => setActiveTab('client')}
          >
            {t('Клієнт')}
          </button>
        </div>

        {activeTab === 'products' ? (
        <div className="sale-editor-tab-panel">
          {isEditable && (
            <Group justify="flex-end" mb="sm">
            <Button leftSection={<Plus size={16} />} onClick={() => setAddOpen(true)}>
                {t('Додати товар')}
              </Button>
            </Group>
          )}
          <DataTable
            columns={itemColumns}
            data={orderItems}
            distributeAvailableWidth
            emptyText={t('Товарів не знайдено')}
            getRowId={(item, index) => String(item.NetUid || item.Id || index)}
            isLoading={isLoading}
            layoutVersion="sales-ukraine-editor-items-2"
            loadingText={t('Завантаження товарів')}
            maxHeight="calc(100vh - 320px)"
            minWidth={820}
            showToolbar={false}
            tableId="sales-ukraine-editor-items"
          />
        </div>
        ) : (
        <div className="sale-editor-tab-panel">
          <ClientTab
            key={sale.ClientAgreement?.NetUid || 'none'}
            canReassign={isEditable && canReassign}
            sale={sale}
            onSwitched={reloadAfterSave}
          />
        </div>
        )}
      </div>

      <AddProductModal
        opened={isAddOpen}
        runCartMutation={cartMutation.run}
        sale={sale}
        onAdded={() => {
          setAddOpen(false)
          reloadAfterSave()
        }}
        onClose={() => setAddOpen(false)}
      />

      <OrderItemQtyModal
        item={editingItem}
        maxQty={editingItem ? getOrderItemQuantityLimit(editingItem, Boolean(sale.IsVatSale)) : null}
        runCartMutation={cartMutation.run}
        onClose={() => setEditingItem(null)}
        onSaved={() => {
          setEditingItem(null)
          reloadAfterSave()
        }}
      />

      <SaleDetailsDrawer
        loadSale={loadSale}
        sale={isDetailsOpen ? sale : null}
        onClose={() => setDetailsOpen(false)}
        onSaved={() => {
          setDetailsOpen(false)
          reloadAfterSave()
        }}
      />

      <MergedSalesDrawer
        canCreateInvoice={canConvertMergedToBill}
        canEdit={isEditable}
        saleNetId={isMergedOpen ? sale.NetUid ?? null : null}
        onChanged={reloadAfterSave}
        onClose={() => setMergedOpen(false)}
      />

      <OnlineShopSaleReassignModal
        opened={canReassign && isReassignOpen}
        sale={sale}
        onClose={() => setReassignOpen(false)}
        onReassigned={() => {
          setReassignOpen(false)
          reloadAfterSave()
        }}
      />

      <AppModal
        centered
        opened={isConvertOpen}
        size="sm"
        title={t('Зробити накладну')}
        onClose={() => {
          if (isConverting) {
            return
          }

          setConvertOpen(false)
          setInvoiceTtnFile(null)
        }}
      >
        <Stack className="app-compact-form" gap="md">
          <Text>{t('Перетворити рахунок на накладну?')}</Text>
          <SaleDocumentWarehouseSelect
            value={sale.ChangedToInvoice ? sale.RegistrarStorageId ?? null : selectedWarehouseId ?? sale.RegistrarStorageId ?? null}
            flow="edit"
            disabled={isLoading || isConverting || Boolean(sale.ChangedToInvoice) || fileMutation.reconciliationRequired}
            onChange={setSelectedWarehouseId}
          />
          {reviewIssues.length > 0 && (
            <Alert color="orange" icon={<TriangleAlert size={18} />} variant="light">
              <Stack gap={4}>
                {reviewIssues.map((issue) => (
                  <Text key={issue} size="sm">
                    {getReviewIssueLabel(issue, t)}
                  </Text>
                ))}
              </Stack>
            </Alert>
          )}
          {isRetailPaymentLoading && (
            <Text c="dimmed" size="sm">
              {t('Перевіряємо оплату інтернет-магазину')}
            </Text>
          )}
          {retailPaymentError && (
            <Text c="red" size="sm">
              {retailPaymentError}
            </Text>
          )}
          {(sale.CustomersOwnTtn || fileMutation.requiresFileReselection) && (
            <FileInput
              accept={SALES_TTN_FILE_ACCEPT}
              clearable
              disabled={
                isConverting ||
                (fileMutation.reconciliationRequired && !fileMutation.requiresFileReselection)
              }
              label={t('Завантажити ТТН')}
              placeholder={t('Оберіть файл')}
              value={invoiceTtnFile}
              onChange={setInvoiceTtnFile}
            />
          )}
          <AppModalFooter>
            <Button
              color="gray"
              disabled={isConverting}
              variant="default"
              onClick={() => {
                setConvertOpen(false)
                setInvoiceTtnFile(null)
              }}
            >
              {t('Скасувати')}
            </Button>
            <Button
              color="teal"
              disabled={fileMutation.reconciliationRequired
                ? !fileMutation.canReconcile ||
                  (fileMutation.requiresFileReselection && !invoiceTtnFile) ||
                  Boolean(getSalesTtnFileValidationError(invoiceTtnFile))
                : isLoading ||
                  !hasHydratedSale ||
                  reviewIssues.length > 0 ||
                  Boolean(getSalesTtnFileValidationError(invoiceTtnFile))}
              loading={isConverting}
              onClick={convertToInvoice}
            >
              {t(fileMutation.reconciliationRequired ? 'Звірити накладну' : 'Зробити накладну')}
            </Button>
          </AppModalFooter>
        </Stack>
      </AppModal>

      <AppModal
        centered
        opened={Boolean(deletingItem)}
        size="sm"
        title={t('Видалити товар')}
        onClose={() => (isDeleting ? undefined : setDeletingItem(null))}
      >
        {deletingItem && (
          <Stack className="app-compact-form" gap="md">
            <Text>
              {t('Видалити товар')} «{displayValue(deletingItem.Product?.NameUA || deletingItem.Product?.Name)}»?
            </Text>
            <AppModalFooter>
              <Button color="gray" disabled={isDeleting} variant="default" onClick={() => setDeletingItem(null)}>
                {t('Скасувати')}
              </Button>
              <Button color="red" loading={isDeleting} onClick={confirmDelete}>
                {t('Видалити')}
              </Button>
            </AppModalFooter>
          </Stack>
        )}
      </AppModal>
    </Stack>
  )
}

function createInvoicePayload(sale: SalesUkraineSale, selectedWarehouseId: number | null): SalesUkraineSale {
  return {
    ...sale,
    RegistrarStorageId: sale.ChangedToInvoice ? sale.RegistrarStorageId : selectedWarehouseId ?? sale.RegistrarStorageId,
    BaseLifeCycleStatus: { Deleted: false, Id: 0, NetUid: EMPTY_GUID, SaleLifeCycleType: 1 },
    BaseSalePaymentStatus: { Deleted: false, Id: 0, NetUid: EMPTY_GUID, SalePaymentStatusType: 0 },
    IsPrintedPaymentInvoice: true,
  }
}

function getReviewIssueLabel(issue: SaleReviewIssueCode, t: (message: string) => string): string {
  switch (issue) {
    case 'transporter':
      return t('Оберіть перевізника')
    case 'recipient':
      return t('Оберіть отримувача товару')
    case 'recipientPhone':
      return t('Вкажіть мобільний телефон отримувача')
    case 'cashOnDeliveryAmount':
      return t('Вкажіть суму накладеного платежу')
    case 'ownTtnNumber':
      return t('Вкажіть номер власної ТТН')
    case 'retailPaymentStatus':
      return t('Не вдалося перевірити оплату інтернет-магазину')
    case 'retailPaymentConfirmation':
      return t('Оплату інтернет-магазину ще не підтверджено менеджером')
    case 'retailPaymentAmount':
      return t('Продаж інтернет-магазину не оплачений')
    default:
      return t('Заповніть обов’язкові дані продажу')
  }
}

function getEntityKey(entity: { Id?: number; NetUid?: string } | null | undefined): string {
  return String(entity?.NetUid || entity?.Id || '')
}

function useItemColumns({
  canEdit,
  onDelete,
  onEditQty,
  useEurToUah,
}: {
  canEdit: boolean
  onDelete: (item: SalesUkraineOrderItem) => void
  onEditQty: (item: SalesUkraineOrderItem) => void
  useEurToUah: boolean
}): DataTableColumn<SalesUkraineOrderItem>[] {
  const { t } = useI18n()
  const handlersRef = useRef({ onDelete, onEditQty })
  useEffect(() => {
    handlersRef.current = { onDelete, onEditQty }
  })

  return useMemo<DataTableColumn<SalesUkraineOrderItem>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Код Виробника'),
        width: 140,
        accessor: (item) => item.Product?.VendorCode || item.Product?.Articul,
        cell: (item) => <TableChip tone="product" value={displayValue(item.Product?.VendorCode || item.Product?.Articul)} />,
      },
      {
        id: 'name',
        header: t('Назва товару'),
        minWidth: 260,
        accessor: (item) => item.Product?.NameUA || item.Product?.Name,
        cell: (item) => displayValue(item.Product?.NameUA || item.Product?.Name),
      },
      {
        id: 'qty',
        header: t('К-сть'),
        width: 100,
        align: 'right',
        accessor: (item) => getNumber(item.Qty),
        cell: (item) => displayValue(getNumber(item.Qty)),
      },
      {
        id: 'price',
        header: t('Ціна'),
        width: 120,
        align: 'right',
        accessor: (item) => getOrderItemUnitPrice(item, useEurToUah),
        cell: (item) => formatAmount(getOrderItemUnitPrice(item, useEurToUah)),
      },
      {
        id: 'baseDiscount',
        header: t('Базова знижка'),
        width: 132,
        align: 'right',
        accessor: (item) => getVisibleOrderItemBaseDiscount(item),
        cell: (item) => <BaseDiscountCell item={item} t={t} />,
      },
      {
        id: 'discount',
        header: t('Разова знижка'),
        width: 132,
        align: 'right',
        accessor: (item) => getNumber(item.OneTimeDiscount),
        cell: (item) => formatPercent(getNumber(item.OneTimeDiscount)),
      },
      {
        id: 'total',
        header: t('Сума'),
        width: 130,
        align: 'right',
        accessor: (item) => (useEurToUah ? getNumber(item.TotalAmountEurToUah) : getNumber(item.TotalAmountLocal) ?? getNumber(item.TotalAmount)),
        cell: (item) => formatAmount(useEurToUah ? getNumber(item.TotalAmountEurToUah) : getNumber(item.TotalAmountLocal) ?? getNumber(item.TotalAmount)),
      },
      {
        id: 'actions',
        header: '',
        width: 92,
        minWidth: 92,
        maxWidth: 92,
        align: 'center',
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (item) =>
          canEdit ? (
            <Group gap={4} justify="center" wrap="nowrap">
              <TableRowAction action="edit" label={t('Змінити кількість')} onClick={() => handlersRef.current.onEditQty(item)} />
              <TableRowAction action="delete" label={t('Видалити')} onClick={() => handlersRef.current.onDelete(item)} />
            </Group>
          ) : null,
      },
    ],
    [canEdit, t, useEurToUah],
  )
}

function BaseDiscountCell({
  item,
  t,
}: {
  item: SalesUkraineOrderItem
  t: (value: string) => string
}) {
  const reason = getOrderItemBaseDiscountSuppressionReason(item)
  const value = formatPercent(getVisibleOrderItemBaseDiscount(item))

  if (!reason) {
    return value
  }

  return (
    <Tooltip label={getBaseDiscountSuppressionTooltip(reason, t)}>
      <Text c="red.7" component="span" fw={700} size="sm">
        {value}
      </Text>
    </Tooltip>
  )
}

function getBaseDiscountSuppressionTooltip(
  reason: OrderItemBaseDiscountSuppressionReason,
  t: (value: string) => string,
): string {
  if (reason === 'x9') {
    return t('Базова знижка не показується для товарів Top X9')
  }

  if (reason === 'zero-sale') {
    return t('Базова знижка не показується для товарів з нульовим продажем')
  }

  return t('Базова знижка не показується для акційних товарів')
}

function OrderItemQtyModal({
  item,
  maxQty,
  onClose,
  onSaved,
  runCartMutation,
}: {
  item: SalesUkraineOrderItem | null
  maxQty: number | null
  onClose: () => void
  onSaved: () => void
  runCartMutation: SaleCartMutationRunner
}) {
  const { t } = useI18n()

  return (
    <AppModal centered opened={Boolean(item)} size="sm" title={t('Змінити кількість')} onClose={onClose}>
      {item && (
        <OrderItemQtyForm
          key={item.NetUid || item.Id}
          item={item}
          maxQty={maxQty}
          runCartMutation={runCartMutation}
          onCancel={onClose}
          onSaved={onSaved}
        />
      )}
    </AppModal>
  )
}

function OrderItemQtyForm({
  item,
  maxQty,
  onCancel,
  onSaved,
  runCartMutation,
}: {
  item: SalesUkraineOrderItem
  maxQty: number | null
  onCancel: () => void
  onSaved: () => void
  runCartMutation: SaleCartMutationRunner
}) {
  const { t } = useI18n()
  const [qty, setQty] = useState<number | string>(() => getNumber(item.Qty) ?? '')
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const numericQty = typeof qty === 'number' ? qty : Number(String(qty).replace(',', '.'))
  const exceedsAvailable = maxQty !== null && Number.isFinite(numericQty) && numericQty > maxQty
  const isValid = Number.isFinite(numericQty) && numericQty > 0 && !exceedsAvailable

  async function save() {
    if (!isValid) {
      notifications.show({
        color: 'red',
        message: t(exceedsAvailable ? 'Кількість перевищує доступний залишок' : 'Вкажіть коректну кількість'),
      })

      return
    }

    if (!tryStartSaving()) {
      return
    }

    try {
      const orderItemNetUid = normalizePersistedGuid(item.NetUid)

      if (!orderItemNetUid) {
        throw new Error(t('Позиція не має збереженого ідентифікатора'))
      }

      const completed = await runCartMutation(
        { kind: 'update', orderItem: { ...item, NetUid: orderItemNetUid, Qty: numericQty } },
        {
          afterQty: numericQty,
          beforeQty: getNumber(item.Qty) ?? 0,
          kind: 'row-quantity',
          rowNetUid: orderItemNetUid,
        },
        t('Не вдалося оновити кількість'),
      )

      if (!completed) {
        return
      }

      notifications.show({ color: 'green', message: t('Кількість оновлено') })
      onSaved()
    } catch (error) {
      notifications.show({ color: 'red', message: error instanceof Error ? error.message : t('Не вдалося оновити кількість') })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Stack className="app-compact-form" gap="md">
      <Text size="sm" fw={600}>
        {displayValue(item.Product?.NameUA || item.Product?.Name)}
      </Text>
      <NumberInput
        allowNegative={false}
        decimalScale={2}
        label={t('Кількість')}
        max={maxQty ?? undefined}
        min={0}
        value={qty}
        onChange={setQty}
      />
      <AppModalFooter>
        <Button color="gray" disabled={isSaving} variant="default" onClick={onCancel}>
          {t('Скасувати')}
        </Button>
        <Button disabled={!isValid} loading={isSaving} onClick={save}>
          {t('Зберегти')}
        </Button>
      </AppModalFooter>
    </Stack>
  )
}

function AddProductModal({
  opened,
  runCartMutation,
  sale,
  onClose,
  onAdded,
}: {
  onAdded: () => void
  onClose: () => void
  opened: boolean
  runCartMutation: SaleCartMutationRunner
  sale: SalesUkraineSale
}) {
  const { t } = useI18n()

  return (
    <AppModal centered opened={opened} size="lg" title={t('Додати товар')} onClose={onClose}>
      {opened && (
        <AddProductForm
          runCartMutation={runCartMutation}
          sale={sale}
          onAdded={onAdded}
          onCancel={onClose}
        />
      )}
    </AppModal>
  )
}

function AddProductForm({
  sale,
  onCancel,
  onAdded,
  runCartMutation,
}: {
  onAdded: () => void
  onCancel: () => void
  runCartMutation: SaleCartMutationRunner
  sale: SalesUkraineSale
}) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SalesUkraineProduct[]>([])
  const [isSearching, setSearching] = useState(false)
  const [selected, setSelected] = useState<SalesUkraineProduct | null>(null)
  const [qty, setQty] = useState<number | string>(1)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()

  const numericQty = typeof qty === 'number' ? qty : Number(String(qty).replace(',', '.'))
  const isValid = Boolean(selected) && Number.isFinite(numericQty) && numericQty > 0

  useEffect(() => {
    const value = query.trim()

    if (value.length < 2) {
      return
    }

    let cancelled = false
    const controller = new AbortController()
    const handle = setTimeout(async () => {
      setSearching(true)

      try {
        const next = await searchSaleProducts(value, sale.ClientAgreement?.NetUid ?? '', controller.signal)

        if (!cancelled) {
          setResults(next)
        }
      } catch {
        if (!cancelled) {
          setResults([])
        }
      } finally {
        if (!cancelled) {
          setSearching(false)
        }
      }
    }, 300)

    return () => {
      cancelled = true
      controller.abort()
      clearTimeout(handle)
    }
  }, [query, sale.ClientAgreement?.NetUid])

  async function add() {
    const agreementNetUid = sale.ClientAgreement?.NetUid
    const saleNetUid = sale.NetUid

    if (!isValid || !selected || !agreementNetUid || !saleNetUid) {
      return
    }

    if (!tryStartSaving()) {
      return
    }

    try {
      const mutation = createAddOrUpdateSalesCartMutation({
        clientAgreementNetId: agreementNetUid,
        orderItem: {
          Deleted: false,
          Id: 0,
          NetUid: EMPTY_GUID,
          Product: selected,
          Qty: numericQty,
        },
        orderItems: Array.isArray(sale.Order?.OrderItems) ? sale.Order.OrderItems : [],
        saleNetId: saleNetUid,
      })
      const completed = await runCartMutation(
        mutation.request,
        mutation.expectation,
        t('Не вдалося додати товар'),
      )

      if (!completed) {
        return
      }

      notifications.show({ color: 'green', message: t('Товар додано') })
      onAdded()
    } catch (error) {
      notifications.show({ color: 'red', message: error instanceof Error ? error.message : t('Не вдалося додати товар') })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Stack gap={8} className="sale-add-product app-compact-form">
      <DocumentDetailLayout summary={null}>
      <DocumentDetailSection title={t('Товар')} stacked>
      <TextInput
        autoFocus
        aria-label={t('Пошук по товару')}
        leftSection={<Search size={16} />}
        placeholder={t('Код Виробника')}
        rightSection={isSearching ? <Loader size="xs" /> : null}
        value={query}
        onChange={(event) => {
          setQuery(event.currentTarget.value)
          setResults([])
          setSelected(null)
          setQty(1)
          setSearching(false)
        }}
      />

      <div className="sale-add-product__results">
      <Group justify="space-between" className="sale-add-product__columns">
        <Text size="xs">{t('Назва товару')}</Text>
        <Text size="xs">{t('Кількість на складах')}</Text>
      </Group>
      <ScrollArea.Autosize mah={280} offsetScrollbars>
        <Stack gap={0}>
          {results.length === 0 ? (
            <Text className="sale-add-product__empty" c="dimmed" size="sm">
              {query.trim().length < 2 ? t('Введіть мінімум 2 символи') : t('Нічого не знайдено')}
            </Text>
          ) : (
            results.map((product, index) => {
              const isActive = selected?.NetUid === product.NetUid
              const warehouseQty = getWarehouseQuantity(product)

              return (
                <UnstyledButton
                  key={product.NetUid || product.Id || index}
                  className={`sale-add-product__option${isActive ? ' is-active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => setSelected(product)}
                >
                  <Group justify="space-between" wrap="nowrap" gap="md">
                    <div className="sale-add-product__description">
                      <Text className="sale-add-product__code" fw={600} size="sm"><TableChip tone="product" value={displayValue(product.VendorCode || product.Articul)} /></Text>
                      <Text c="dimmed" size="xs">{displayValue(product.NameUA || product.Name)}</Text>
                    </div>
                    <Stack gap={2} align="flex-end" style={{ flexShrink: 0 }}>
                      <Text size="sm" style={{ fontFamily: 'var(--font-mono)' }}>
                        {warehouseQty == null ? t('Залишок невідомий') : quantityFormatter.format(warehouseQty)}
                      </Text>
                    </Stack>
                  </Group>
                </UnstyledButton>
              )
            })
          )}
        </Stack>
      </ScrollArea.Autosize>
      </div>
      </DocumentDetailSection>
      <DocumentDetailSection title={t('Кількість')} stacked>
      {selected && <Text size="sm" className="sale-add-product__code"><TableChip tone="product" value={displayValue(selected.VendorCode || selected.Articul)} /></Text>}
      <NumberInput
        allowNegative={false}
        decimalScale={2}
        disabled={!selected}
        label={t('Кількість')}
        min={0}
        value={qty}
        onChange={setQty}
      />

      </DocumentDetailSection>
      </DocumentDetailLayout>
      <AppModalFooter>
        <Button color="gray" disabled={isSaving} variant="subtle" onClick={onCancel}>
          {t('Скасувати')}
        </Button>
        <Button leftSection={<Plus size={16} />} disabled={!isValid} loading={isSaving} onClick={add}>
          {t('Додати')}
        </Button>
      </AppModalFooter>
    </Stack>
  )
}

function getWarehouseQuantity(product: SalesUkraineProduct): number | null {
  if (!Array.isArray(product.ProductAvailabilities)) {
    return null
  }

  let total = 0

  for (const availability of product.ProductAvailabilities) {
    const amount = Number(availability?.Amount)

    if (!Number.isFinite(amount)) {
      return null
    }

    total += amount
  }

  return total
}

export function OnlineShopSaleReassignModal({
  opened,
  sale,
  onClose,
  onReassigned,
}: {
  onClose: () => void
  onReassigned: () => void
  opened: boolean
  sale: SalesUkraineSale
}) {
  const { t } = useI18n()

  return (
    <AppModal centered opened={opened} size="md" title={t('Переназначити')} onClose={onClose}>
      {opened && (
        <OnlineShopSaleReassignForm
          sale={sale}
          onCancel={onClose}
          onReassigned={onReassigned}
        />
      )}
    </AppModal>
  )
}

function OnlineShopSaleReassignForm({
  sale,
  onCancel,
  onReassigned,
}: {
  onCancel: () => void
  onReassigned: () => void
  sale: SalesUkraineSale
}) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [clients, setClients] = useState<SalesUkraineClientOption[]>([])
  const [selectedClient, setSelectedClient] = useState<string | null>(null)
  const [agreements, setAgreements] = useState<SalesUkraineClientAgreement[]>([])
  const [selectedAgreement, setSelectedAgreement] = useState<string | null>(null)
  const [isSearching, setSearching] = useState(true)
  const [isLoadingAgreements, setLoadingAgreements] = useState(false)
  const [isReassigning, setReassigning] = useState(false)
  const runSaleSwitch = usePersistentSaleJsonMutationRunner('sale-switch')

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    const value = query.trim()
    const handle = setTimeout(async () => {
      setSearching(true)

      try {
        const next = await searchOnlineShopReassignmentClients(value, controller.signal)

        if (!cancelled) {
          const currentClientNetUid = sale.ClientAgreement?.Client?.NetUid
          setClients(next.filter((client) => client.NetUid && client.NetUid !== currentClientNetUid))
        }
      } catch {
        if (!cancelled) {
          setClients([])
        }
      } finally {
        if (!cancelled) {
          setSearching(false)
        }
      }
    }, value ? 300 : 0)

    return () => {
      cancelled = true
      controller.abort()
      clearTimeout(handle)
    }
  }, [query, sale.ClientAgreement?.Client?.NetUid])

  useEffect(() => {
    let cancelled = false

    async function load(clientNetUid: string | null) {
      setSelectedAgreement(null)

      if (!clientNetUid) {
        setAgreements([])
        return
      }

      setLoadingAgreements(true)

      try {
        const next = await getOnlineShopReassignmentAgreements(clientNetUid)

        if (!cancelled) {
          setAgreements(next)
        }
      } catch {
        if (!cancelled) {
          setAgreements([])
        }
      } finally {
        if (!cancelled) {
          setLoadingAgreements(false)
        }
      }
    }

    void load(selectedClient)

    return () => {
      cancelled = true
    }
  }, [selectedClient])

  const clientOptions = clients.reduce<{ label: string; value: string }[]>((options, client) => {
    if (client.NetUid) {
      options.push({ label: getClientOptionName(client), value: client.NetUid })
    }

    return options
  }, [])
  const selectedClientLabel = clientOptions.find((option) => option.value === selectedClient)?.label || ''
  const agreementOptions = agreements.reduce<{ label: string; value: string }[]>((options, agreement) => {
    if (agreement.NetUid) {
      options.push({
        label: agreement.Agreement?.Name || agreement.NetUid,
        value: agreement.NetUid,
      })
    }

    return options
  }, [])

  async function reassign() {
    return runActionOnce('reassign', async () => {
      if (!sale.NetUid || !selectedAgreement) {
        return
      }

      setReassigning(true)

      try {
        const attempt = await runSaleSwitch<SwitchSalePayload, SalesUkraineSale | null>(
          `sale-switch:${sale.NetUid}`,
          { ClientAgreementNetId: selectedAgreement, SaleNetId: sale.NetUid },
          (payload, operation) => switchSale(payload.SaleNetId, payload.ClientAgreementNetId, operation),
        )

        if (!attempt.completed) {
          throw attempt.error
        }

        notifications.show({ color: 'green', message: t('Продаж переназначено') })
        onReassigned()
      } catch (error) {
        notifications.show({
          color: 'red',
          message: error instanceof Error ? error.message : t('Не вдалося переназначити продаж'),
        })
      } finally {
        setReassigning(false)
      }
    })
  }

  return (
    <Stack className="app-compact-form" gap="md">
      <Select
        searchable
        clearable
        data={clientOptions}
        filter={({ options }) => options}
        label={t('Клієнт')}
        nothingFoundMessage={isSearching ? t('Завантаження') : t('Нічого не знайдено')}
        placeholder={t('Оберіть або знайдіть клієнта')}
        searchValue={query}
        value={selectedClient}
        onChange={(value) => {
          setSelectedClient(value)
          setSelectedAgreement(null)
        }}
        onSearchChange={(value) => {
          setQuery(value)

          if (selectedClient && value !== selectedClientLabel) {
            setSelectedClient(null)
            setSelectedAgreement(null)
          }
        }}
      />
      <Select
        searchable
        data={agreementOptions}
        disabled={!selectedClient || isLoadingAgreements}
        label={t('Договір')}
        nothingFoundMessage={isLoadingAgreements ? t('Завантаження') : t('Договорів не знайдено')}
        placeholder={isLoadingAgreements ? t('Завантаження') : t('Оберіть договір')}
        value={selectedAgreement}
        onChange={setSelectedAgreement}
      />
      <AppModalFooter>
        <Button color="gray" disabled={isReassigning} variant="default" onClick={onCancel}>
          {t('Скасувати')}
        </Button>
        <Button disabled={!selectedAgreement} loading={isReassigning} onClick={reassign}>
          {t('Переназначити')}
        </Button>
      </AppModalFooter>
    </Stack>
  )
}

function getClientOptionName(client: SalesUkraineClientOption): string {
  const name = (
    client.FullName?.trim()
    || [client.LastName, client.FirstName, client.MiddleName].filter(Boolean).join(' ').trim()
    || client.Name?.trim()
    || client.NetUid
    || ''
  )
  const code = client.RegionCode?.Value?.trim()

  return code && code !== name ? `${code} · ${name}` : name
}

function ClientTab({ canReassign, sale, onSwitched }: { canReassign: boolean; onSwitched: () => void; sale: SalesUkraineSale }) {
  const { t } = useI18n()
  const clientNetUid = sale.ClientAgreement?.Client?.NetUid
  const currentAgreementNetUid = sale.ClientAgreement?.NetUid || ''
  const [agreements, setAgreements] = useValueState<SalesUkraineClientAgreement[]>([])
  const [debt, setDebt] = useValueState<SaleClientDebtTotal | null>(null)
  const [selectedAgreement, setSelectedAgreement] = useValueState(currentAgreementNetUid)
  const [isSwitching, setSwitching] = useValueState(false)
  const runSaleSwitch = usePersistentSaleJsonMutationRunner('sale-switch')

  useEffect(() => {
    if (!clientNetUid) {
      return
    }

    let cancelled = false

    async function load(id: string) {
      try {
        const [nextAgreements, nextDebt] = await Promise.all([getSaleClientAgreements(id), getSaleClientDebtTotal(id)])

        if (!cancelled) {
          setAgreements(nextAgreements)
          setDebt(nextDebt)
        }
      } catch {
        if (!cancelled) {
          setAgreements([])
          setDebt(null)
        }
      }
    }

    void load(clientNetUid)

    return () => {
      cancelled = true
    }
  }, [clientNetUid, setAgreements, setDebt])

  const agreementOptions = agreements.reduce<{ label: string; value: string }[]>((acc, item) => {
    if (item.NetUid) {
      acc.push({ label: item.Agreement?.Name || item.NetUid || '', value: item.NetUid || '' })
    }

    return acc
  }, [])

  async function switchAgreement() {
    if (!canReassign || !sale.NetUid || !selectedAgreement || selectedAgreement === currentAgreementNetUid) {
      return
    }

    setSwitching(true)

    try {
      const attempt = await runSaleSwitch<SwitchSalePayload, SalesUkraineSale | null>(
        `sale-switch:${sale.NetUid}`,
        { ClientAgreementNetId: selectedAgreement, SaleNetId: sale.NetUid },
        (payload, operation) => switchSale(payload.SaleNetId, payload.ClientAgreementNetId, operation),
      )

      if (!attempt.completed) {
        throw attempt.error
      }

      notifications.show({ color: 'green', message: t('Договір змінено') })
      onSwitched()
    } catch (error) {
      notifications.show({ color: 'red', message: error instanceof Error ? error.message : t('Не вдалося змінити договір') })
    } finally {
      setSwitching(false)
    }
  }

  return (
    <Stack className="sale-editor-client" gap={8}>
      <Stack gap={8}>
        <DetailRow label={t('Клієнт')} value={getClientName(sale)} />
        <div className="app-detail-field"><span>{t('Організація')}</span><TableChip tone="product" value={getOrganizationDisplayName(sale.ClientAgreement?.Agreement?.Organization)} /></div>
        <div className="app-detail-field"><span>{t('Валюта')}</span><TableChip tone="source" value={sale.ClientAgreement?.Agreement?.Currency?.Code} /></div>
        <div className="app-detail-field"><span>{t('Менеджер')}</span><TableChip tone="warning" value={getUserName(sale)} /></div>
        <Group justify="space-between" align="flex-start" gap={8} wrap="wrap">
          <Text size="sm" c="dimmed">
            {t('Перевізник')}
          </Text>
          <Text size="sm" ta="right" component="div">
            <TransporterNameWithIcon
              cssClass={sale.Transporter?.CssClass}
              imageUrl={sale.Transporter?.ImageUrl}
              name={sale.Transporter?.Name || sale.Transporter?.Title}
              size={18}
            />
          </Text>
        </Group>
        <DetailRow label={t('Коментар')} value={sale.Comment} />
        {getDebtBalanceLines(debt).map((line) => (
          <DetailRow key={`${line.label}-${line.currencyCode}`} mono label={line.label.endsWith(', EUR') ? t(line.label) : `${t(line.label)} (${line.currencyCode || t('Локальні валюти')})`} value={formatDebtAmount(line.value, formatAmount, t('Не визначено'))} />
        ))}
        <DebtAgingInfo aging={debt?.Aging} currencies={debt?.Currencies} />
      </Stack>

      <Group className="sale-editor-client__agreement" align="end" gap={8} wrap="wrap">
        <Select
          disabled={!canReassign}
          searchable
          data={agreementOptions}
          label={t('Договір')}
          className="sale-editor-client__agreement-select"
          value={selectedAgreement || null}
          onChange={(value) => setSelectedAgreement(value || '')}
        />
        <Button
          disabled={!canReassign || !selectedAgreement || selectedAgreement === currentAgreementNetUid}
          loading={isSwitching}
          variant="outline"
          onClick={switchAgreement}
        >
          {t('Змінити договір')}
        </Button>
      </Group>
    </Stack>
  )
}

function DetailRow({ label, mono, value }: { label: string; mono?: boolean; value: unknown }) {
  return (
    <div className={`app-detail-field${mono ? ' is-mono' : ''}`}>
      <span>{label}</span>
      <strong>{displayValue(value)}</strong>
    </div>
  )
}

function getClientName(sale: SalesUkraineSale): string {
  const client = sale.ClientAgreement?.Client

  return (
    client?.FullName?.trim()
    || [client?.LastName, client?.FirstName, client?.MiddleName].filter(Boolean).join(' ').trim()
    || ''
  )
}

function getUserName(sale: SalesUkraineSale): string {
  const user = sale.UpdateUser || sale.User

  return user?.FullName?.trim() || [user?.LastName, user?.FirstName].filter(Boolean).join(' ').trim() || ''
}

function getOrderItemUnitPrice(item: SalesUkraineOrderItem, useEurToUah: boolean): number | null {
  const qty = getNumber(item.Qty)
  const amount = useEurToUah
    ? getNumber(item.TotalAmountEurToUah)
    : getNumber(item.TotalAmountLocal) ?? getNumber(item.TotalAmount)

  return amount != null && qty ? amount / qty : null
}

function getOrderItemUnitPriceEur(item: SalesUkraineOrderItem): number | null {
  const qty = getNumber(item.Qty)
  const amount = getNumber(item.TotalAmount) ?? getNumber(item.TotalAmountLocal)

  return amount != null && qty ? amount / qty : null
}

function formatAmount(value: number | null): string {
  return typeof value === 'number' ? amountFormatter.format(value) : '—'
}

function formatPercent(value: number | null): string {
  return typeof value === 'number' ? `${amountFormatter.format(value)} %` : '—'
}

function getNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }

  if (typeof value === 'string') {
    const parsed = Number(value)

    return Number.isFinite(parsed) ? parsed : null
  }

  return null
}

function displayValue(value: unknown): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  if (typeof value === 'string') {
    return value.trim()
  }

  return ''
}
