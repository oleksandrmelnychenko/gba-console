import { useBusyState } from '../../../shared/hooks/useBusyState'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  NumberInput,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Calculator, CircleAlert, FileUp, ListCheck, PackagePlus, Save, Search, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { buildOverlayNavigationState, useCloseOverlay } from '../../../shared/routing/overlayNavigation'
import { useAuth } from '../../auth/useAuth'
import { ProductCardModal } from '../../products/components/ProductCardModal'
import { getProductForOrderOverview } from '../../products/api/productsApi'
import { useI18n } from '../../../shared/i18n/useI18n'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { getSupplyOrderIncomeStatusLabel } from '../../../shared/supplyOrderIncomeStatus'
import { getSupplyUkraineOrderDisplayNumber } from '../../../shared/supplyUkraineOrderNumbers'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import { DataTableDensityToggle } from '../../../shared/ui/data-table/DataTableDensityToggle'
import { useDataTableDensity } from '../../../shared/ui/data-table/useDataTableDensity'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import {
  addVatPercentToSupplyOrderUkraine,
  getSupplyUkraineOrderForOverview,
  manageSupplyOrderUkraineDocuments,
  updateSupplyOrderUkraineItems,
} from '../api/supplyUkraineOrdersApi'
import {
  SupplyUkraineOrderDocumentsModal,
  type UkraineOrderNewDocument,
} from '../components/SupplyUkraineOrderDocumentsModal'
import { parseOrderVatPercentInput, toPercentNumber } from '../supplyUkraineOrderVatInput'
import type { SupplyOrderUkraine, SupplyOrderUkraineDocument, SupplyOrderUkraineItem } from '../types'
import './supply-order-detail.css'

const TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['index', 'vendorCode', 'productName'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const PLACEMENT_PERMISSION = PermissionKeys.OrdersUkraine.Placement.OpenProductPlacement
const MANAGE_DOCUMENTS_PERMISSION = PermissionKeys.OrdersUkraine.Placement.UploadDocuments
const CALCULATE_VAT_PERMISSION = PermissionKeys.OrdersUkraine.Placement.Calculate
const OPEN_OVERVIEW_PERMISSION = PermissionKeys.OrdersUkraine.Order.OpenOverview
const OPEN_PRODUCTS_PERMISSION = PermissionKeys.OrdersUkraine.Order.OpenProducts
const BACK_ROUTE = '/orders/ukraine/all'

const dateFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
})
const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
  timeStyle: 'short',
})
const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})
const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

type OverviewRow = {
  accountingCost?: number
  accountingDeliveryExpenseAmount?: number
  amount?: number
  deliveryExpenseAmount?: number
  grossWeight?: number
  index: number
  isImported?: boolean
  isVatChanged?: boolean
  item: SupplyOrderUkraineItem
  managementCost?: number
  measureUnit?: string
  netWeight?: number
  productName?: string
  productNetId?: string
  qty?: number
  specificationCode?: string
  totalWithVat?: number
  unitPrice?: number
  vatAccounting?: number
  vatPercent?: number
  vendorCode?: string
}

export function SupplyUkraineOrderOverviewPage() {
  const { t } = useI18n()
  const { hasPermission } = useAuth()

  if (!hasPermission(OPEN_OVERVIEW_PERMISSION)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('У вашої ролі немає права переглядати огляд замовлення.')}
      </Alert>
    )
  }

  return <SupplyUkraineOrderOverviewPageContent />
}

function SupplyUkraineOrderOverviewPageContent() {
  const { t } = useI18n()
  const location = useLocation()
  const navigate = useNavigate()
  const closeOverlay = useCloseOverlay(BACK_ROUTE)
  const { id } = useParams<{ id: string }>()
  const { hasPermission } = useAuth()
  const [order, setOrder] = useState<SupplyOrderUkraine | null>(null)
  const [isLoading, setLoading] = useState(true)
  const [isSavingDocuments, setSavingDocuments, tryStartSavingDocuments] = useBusyState()
  const [isSavingVat, setSavingVat, tryStartSavingVat] = useBusyState()
  const [isSavingVatItems, setSavingVatItems, tryStartSavingVatItems] = useBusyState()
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [documentsOpened, setDocumentsOpened] = useState(false)
  const [documentsCloseConfirmOpened, setDocumentsCloseConfirmOpened] = useState(false)
  const [documentDrafts, setDocumentDrafts] = useState<SupplyOrderUkraineDocument[]>([])
  const [newDocuments, setNewDocuments] = useState<UkraineOrderNewDocument[]>([])
  const [hasVatItemChanges, setVatItemChanges] = useState(false)
  const [productCardNetId, setProductCardNetId] = useState<string | null>(null)
  const canManageDocuments = hasPermission(MANAGE_DOCUMENTS_PERMISSION)
  const canOpenPlacement = hasPermission(PLACEMENT_PERMISSION)
  const canCalculateVat = hasPermission(CALCULATE_VAT_PERMISSION)
  const canOpenProducts = hasPermission(OPEN_PRODUCTS_PERMISSION)

  useEffect(() => {
    let cancelled = false

    async function loadOrder() {
      if (!id) {
        setError(t('Не задано ідентифікатор замовлення'))
        setOrder(null)
        setLoading(false)
        return
      }

      setLoading(true)
      setError(null)

      try {
        const nextOrder = await getSupplyUkraineOrderForOverview(id)

        if (!cancelled) {
          setOrder(hydrateSupplyUkraineOrder(nextOrder))
          setVatItemChanges(false)
        }
      } catch (requestError) {
        if (!cancelled) {
          setOrder(null)
          setError(requestError instanceof Error ? requestError.message : t('Не вдалося завантажити замовлення'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadOrder()

    return () => {
      cancelled = true
    }
  }, [id, t])

  async function reloadOrder() {
    if (!id) {
      return
    }

    setLoading(true)
    setError(null)

    try {
      const nextOrder = await getSupplyUkraineOrderForOverview(id)
      setOrder(hydrateSupplyUkraineOrder(nextOrder))
      setVatItemChanges(false)
    } catch (requestError) {
      setOrder(null)
      setError(requestError instanceof Error ? requestError.message : t('Не вдалося завантажити замовлення'))
    } finally {
      setLoading(false)
    }
  }

  function changeOrderVatPercent(value: string | number) {
    setOrder((currentOrder) => currentOrder
      ? { ...currentOrder, VatPercent: parseOrderVatPercentInput(value) }
      : currentOrder)
  }

  function replaceInitialVatZero(event: React.KeyboardEvent<HTMLInputElement>) {
    if (
      order?.VatPercent === 0 &&
      event.currentTarget.value === '0' &&
      /^\d$/.test(event.key) &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      event.preventDefault()
      changeOrderVatPercent(event.key)
    }
  }

  // Apply the entered order-level VАТ % to every item row at once (client-side),
  // like the legacy "add VAT for all" (#30). The rows become editable/dirty so
  // "Зберегти ПДВ" persists them.
  function applyOrderVatToAllItems() {
    if (!hasPermission(CALCULATE_VAT_PERMISSION)) {
      setError(t('Право на цю дію було відкликано'))
      return
    }

    const percent = toPercentNumber(order?.VatPercent ?? 0, 0)

    setOrder((currentOrder) => {
      if (!currentOrder) {
        return currentOrder
      }

      const nextItems = (currentOrder.SupplyOrderUkraineItems || []).map((item) => ({
        ...item,
        VatPercentStore: item.VatPercentStore ?? readNumber(asRecord(item).VatPercent) ?? 0,
        VatPercent: percent,
        isChanged: true,
      }))

      return { ...currentOrder, SupplyOrderUkraineItems: nextItems }
    })
    setVatItemChanges(true)
  }

  async function calculateVatPercentForOrder() {
    if (!order || isSavingVat) {
      return
    }

    if (!hasPermission(CALCULATE_VAT_PERMISSION)) {
      setError(t('Право на цю дію було відкликано'))
      return
    }

    if (!tryStartSavingVat()) {
      return
    }
    setError(null)

    try {
      const updatedOrder = await addVatPercentToSupplyOrderUkraine(order)

      if (updatedOrder) {
        setOrder(hydrateSupplyUkraineOrder(updatedOrder))
        setVatItemChanges(false)
      } else {
        await reloadOrder()
      }

      notifications.show({ color: 'green', message: t('ПДВ перераховано') })
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t('Не вдалося перерахувати ПДВ'))
      notifications.show({ color: 'red', message: t('Не вдалося перерахувати ПДВ') })
    } finally {
      setSavingVat(false)
    }
  }

  function changeItemVatPercent(row: OverviewRow, value: string | number) {
    if (!hasPermission(CALCULATE_VAT_PERMISSION)) {
      return
    }

    setOrder((currentOrder) => {
      if (!currentOrder) {
        return currentOrder
      }

      const nextItems = (currentOrder.SupplyOrderUkraineItems || []).map((item) => {
        if (!isSameOrderItem(item, row.item)) {
          return item
        }

        return {
          ...item,
          // Capture the pre-edit value so Скасувати can revert even when the
          // backend sent no VatPercent (then the hydrate-time store is undefined).
          VatPercentStore: item.VatPercentStore ?? readNumber(asRecord(item).VatPercent) ?? 0,
          VatPercent: toPercentNumber(value, 2),
          isChanged: true,
        }
      })

      return { ...currentOrder, SupplyOrderUkraineItems: nextItems }
    })
    setVatItemChanges(true)
  }

  async function saveItemVatPercentChanges() {
    if (!order || isSavingVatItems) {
      return
    }

    if (!hasPermission(CALCULATE_VAT_PERMISSION)) {
      setError(t('Право на цю дію було відкликано'))
      return
    }

    const orderNetId = order.NetUid || id
    const changedItems = (order.SupplyOrderUkraineItems || []).filter((item) => Boolean(item.isChanged))

    if (!orderNetId || changedItems.length === 0) {
      setVatItemChanges(false)
      return
    }

    if (!tryStartSavingVatItems()) {
      return
    }
    setError(null)

    try {
      const updatedOrder = await updateSupplyOrderUkraineItems(orderNetId, changedItems)

      if (updatedOrder) {
        setOrder(hydrateSupplyUkraineOrder(updatedOrder))
      } else {
        await reloadOrder()
      }

      setVatItemChanges(false)
      notifications.show({ color: 'green', message: t('ПДВ у рядках збережено') })
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t('Не вдалося зберегти ПДВ у рядках'))
      notifications.show({ color: 'red', message: t('Не вдалося зберегти ПДВ у рядках') })
    } finally {
      setSavingVatItems(false)
    }
  }

  function cancelItemVatPercentChanges() {
    if (isSavingVatItems) {
      return
    }

    setOrder((currentOrder) => {
      if (!currentOrder) {
        return currentOrder
      }

      return {
        ...currentOrder,
        SupplyOrderUkraineItems: (currentOrder.SupplyOrderUkraineItems || []).map((item) => {
          if (!item.isChanged) {
            return item
          }

          return {
            ...item,
            VatPercent: typeof item.VatPercentStore === 'number' ? item.VatPercentStore : 0,
            isChanged: false,
          }
        }),
      }
    })
    setVatItemChanges(false)
  }

  function openDocumentsModal() {
    if (isSavingDocuments) {
      return
    }

    setDocumentDrafts(
      (order?.SupplyOrderUkraineDocuments || []).map((document) => ({
        ...document,
        Deleted: Boolean(document.Deleted),
      })),
    )
    setNewDocuments([])
    setDocumentsOpened(true)
    setDocumentsCloseConfirmOpened(false)
  }

  function hasDocumentDraftChanges(): boolean {
    const sourceDocuments = order?.SupplyOrderUkraineDocuments || []

    return (
      newDocuments.length > 0 ||
      documentDrafts.some((document, index) => {
        const sourceDocument = sourceDocuments.find((source) => isSameDocument(source, document)) || sourceDocuments[index]

        return Boolean(document.Deleted) !== Boolean(sourceDocument?.Deleted)
      })
    )
  }

  function requestCloseDocumentsModal() {
    if (isSavingDocuments) {
      return
    }

    if (hasDocumentDraftChanges()) {
      setDocumentsCloseConfirmOpened(true)
      return
    }

    closeDocumentsModal()
  }

  function closeDocumentsModal() {
    setDocumentsOpened(false)
    setDocumentsCloseConfirmOpened(false)
    setDocumentDrafts([])
    setNewDocuments([])
  }

  function addDocumentFiles(files: File[]) {
    if (isSavingDocuments) {
      return
    }

    setNewDocuments((currentDocuments) => [
      ...currentDocuments,
      ...files.map((file, index) => createNewDocumentDraft(file, currentDocuments.length + index)),
    ])
  }

  function removeNewDocument(document: UkraineOrderNewDocument) {
    if (isSavingDocuments) {
      return
    }

    setNewDocuments((currentDocuments) => currentDocuments.filter((currentDocument) => currentDocument.id !== document.id))
  }

  function toggleExistingDocument(document: SupplyOrderUkraineDocument) {
    if (isSavingDocuments) {
      return
    }

    setDocumentDrafts((currentDocuments) =>
      currentDocuments.map((currentDocument) =>
        isSameDocument(currentDocument, document)
          ? { ...currentDocument, Deleted: !currentDocument.Deleted }
          : currentDocument,
      ),
    )
  }

  async function saveDocuments() {
    if (!order || isSavingDocuments) {
      return
    }

    if (!hasPermission(MANAGE_DOCUMENTS_PERMISSION)) {
      setError(t('Право на цю дію було відкликано'))
      return
    }

    if (!tryStartSavingDocuments()) {
      return
    }
    setError(null)

    try {
      const updatedOrder = await manageSupplyOrderUkraineDocuments({
        documents: newDocuments.map((document) => document.file),
        order: { ...order, SupplyOrderUkraineDocuments: documentDrafts },
      })

      if (updatedOrder) {
        setOrder(hydrateSupplyUkraineOrder(updatedOrder))
      } else {
        await reloadOrder()
      }

      closeDocumentsModal()
      notifications.show({ color: 'green', message: t('Документи збережено') })
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : t('Не вдалося зберегти документи'))
      notifications.show({ color: 'red', message: t('Не вдалося зберегти документи') })
    } finally {
      setSavingDocuments(false)
    }
  }

  const rows = useMemo(() => mapRows(order?.SupplyOrderUkraineItems || []), [order?.SupplyOrderUkraineItems])
  const visibleRows = useMemo(() => filterRows(rows, search), [rows, search])
  const columns = useOverviewColumns({
    canCalculateVat,
    canOpenProducts,
    isSavingVatItems,
    onChangeVatPercent: changeItemVatPercent,
    onOpenProductCard: setProductCardNetId,
  })
  const documentColumns = useDocumentColumns()
  const documents = order?.SupplyOrderUkraineDocuments || []
  const { density: documentsDensity, toggleDensity: toggleDocumentsDensity } = useDataTableDensity('supply-ukraine-order-documents', 'compact')
  const { density: overviewDensity, toggleDensity: toggleOverviewDensity } = useDataTableDensity('supply-ukraine-order-overview', TABLE_DEFAULT_LAYOUT.density)
  const orderRecord = asRecord(order)
  const currencyCode = order?.ClientAgreement?.Agreement?.Currency?.Code || order?.ClientAgreement?.Agreement?.Currency?.Name || ''
  const orderDisplayNumber = getSupplyUkraineOrderDisplayNumber(order) || id
  const supplierName = getEntityName(order?.Supplier)

  return (
    <AppDrawer
      className="supply-order-sheet supply-order-overview-sheet"
      closeOnClickOutside={false}
      opened
      size="full"
      title={
        <div className="supply-order-overview-title">
          <div className="supply-order-overview-title-main">
            <span>{t('Замовлення на поставку в Україну')}</span>
            {orderDisplayNumber && (
              <Badge className="app-role-pill is-yellow supply-order-overview-number-pill" variant="light">
                {orderDisplayNumber}
              </Badge>
            )}
          </div>
          <div className="supply-order-overview-title-meta">
            <span>{t('Від')} <strong>{formatDate(order?.FromDate)}</strong></span>
            {supplierName && <span>{t('Постачальник')}: <strong>{supplierName}</strong></span>}
          </div>
        </div>
      }
      onClose={closeOverlay}
    >
      <Stack className="supply-order-overview-body" gap="md">
        <Group className="supply-order-overview-actions" justify="flex-end" wrap="wrap">
          {canManageDocuments && order && (
            <Button
              className="supply-order-overview-action-button"
              color="gray"
              disabled={isSavingDocuments}
              leftSection={<FileUp size={16} />}
              variant="light"
              onClick={openDocumentsModal}
            >
              {t('Документи')}
            </Button>
          )}
          {canOpenPlacement && id && !order?.IsPlaced && (
            <Button
              className="supply-order-overview-action-button"
              color="gray"
              disabled={isSavingDocuments || isSavingVat || isSavingVatItems}
              leftSection={<PackagePlus size={16} />}
              variant="light"
              onClick={() => navigate(`/orders/ukraine/placement/${id}`, {
                state: buildOverlayNavigationState(location),
              })}
            >
              {t('Розміщення товару')}
            </Button>
          )}
        </Group>

        {error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        <Card className="app-section-card supply-order-overview-card" withBorder radius="md" padding="md">
          <Stack gap="md">
            <Group justify="space-between" align="center">
              <Text className="app-section-title" fw={600} size="sm">{t('Замовлення')}</Text>
              <Badge className={`app-role-pill ${order?.IsPlaced ? 'is-green' : 'is-gray'}`} variant="light">
                {t(getSupplyOrderIncomeStatusLabel(order?.IsPlaced))}
              </Badge>
            </Group>

            <div className="app-detail-grid">
              <DetailValue label={t('Номер')} value={getSupplyUkraineOrderDisplayNumber(order)} />
              <DetailValue label={t('Дата')} value={formatDateTime(order?.FromDate)} />
              <DetailValue label={t('Інвойс')} value={order?.InvNumber} />
              <DetailValue label={t('Дата інвойсу')} value={formatDateTime(order?.InvDate)} />
              <DetailValue mono={false} label={t('Постачальник')} value={getEntityName(order?.Supplier)} />
              <DetailValue mono={false} label={t('Договір')} value={order?.ClientAgreement?.Agreement?.Name} />
              <DetailValue label={t('Валюта')} value={currencyCode} />
              <DetailValue mono={false} label={t('Організація')} value={getRecipientOrganizationName(order)} />
              <DetailValue mono={false} label={t('Відповідальний')} value={getEntityName(order?.Responsible)} />
              <DetailValue label={t('Кількість')} value={formatAmount(readNumber(orderRecord.TotalQty))} />
              <DetailValue label={t('Собівартість')} value={formatMoney(order?.TotalGrossPriceLocal)} />
              <DetailValue label={currencyCode && currencyCode !== 'EUR' ? `${t('Курс')} ${currencyCode} ${t('до')} EUR` : t('Курс')} value={formatAmount(order?.ExchangeRateAmount)} />
              <DetailValue label={t('Додатковий відсоток')} value={formatAmount(order?.AdditionalPercent)} />
              <DetailValue label={t('ПДВ')} value={formatAmount(order?.VatPercent)} />
            </div>

            <Group align="flex-end" justify="space-between" wrap="wrap">
              <NumberInput
                allowDecimal={false}
                className="supply-order-overview-control is-mono"
                disabled={!canCalculateVat || !order || isSavingVat || isSavingVatItems}
                label={t('Відсоток ПДВ')}
                max={100}
                min={0}
                value={order?.VatPercent ?? ''}
                w={220}
                onBlur={() => {
                  if (order && order.VatPercent === undefined) {
                    changeOrderVatPercent(0)
                  }
                }}
                onChange={changeOrderVatPercent}
                onKeyDown={replaceInitialVatZero}
              />
              <Group gap="xs">
                <Button
                  className="supply-order-overview-action-button"
                  variant="default"
                  leftSection={<ListCheck size={16} />}
                  disabled={!canCalculateVat || !order || isSavingVat || isSavingVatItems}
                  onClick={applyOrderVatToAllItems}
                >
                  {t('До всіх рядків')}
                </Button>
                <Button
                  className="supply-order-overview-action-button"
                  color={CREATE_ACTION_COLOR}
                  leftSection={<Calculator size={16} />}
                  // "+ ПДВ" is the server recalc; kept usable mid-edit (#30).
                  disabled={!canCalculateVat || !order || isSavingVat || isSavingVatItems}
                  loading={isSavingVat}
                  onClick={calculateVatPercentForOrder}
                >
                  {t('+ ПДВ')}
                </Button>
              </Group>
            </Group>
          </Stack>
        </Card>

        {canManageDocuments && (
        <Card className="app-section-card supply-order-overview-card" withBorder radius="md" padding="md">
          <Stack gap="md">
            <Group justify="space-between" align="center">
              <Stack gap={2}>
                <Text className="app-section-title" fw={600} size="sm">{t('Документи замовлення')}</Text>
              </Stack>
              <Group gap="xs">
                {order && (
                  <Button className="supply-order-overview-action-button" color="gray" disabled={isSavingDocuments} leftSection={<FileUp size={16} />} variant="light" onClick={openDocumentsModal}>
                    {t('Завантажити')}
                  </Button>
                )}
                <DataTableDensityToggle density={documentsDensity} onToggle={toggleDocumentsDensity} size={36} />
              </Group>
            </Group>
            <DataTable
              columns={documentColumns}
              data={documents}
              density={documentsDensity}
              emptyText={t('Документів немає')}
              getRowId={(document, index) => document.NetUid || String(document.Id || index)}
              isLoading={isLoading}
              layoutVersion="supply-ukraine-order-documents-1"
              loadingText={t('Завантаження документів')}
              minWidth={760}
              tableId="supply-ukraine-order-documents"
            />
          </Stack>
        </Card>
        )}

        <Card className="app-section-card supply-order-overview-card supply-order-overview-table-card" withBorder radius="md" padding="md">
        <Stack gap="md">
          <Group justify="space-between" align="flex-end">
            <Stack gap={2}>
              <Text className="app-section-title" fw={600} size="sm">{t('Товари')}</Text>
            </Stack>
            <Group justify="flex-end" align="flex-end">
              {canCalculateVat && hasVatItemChanges && (
                <Group gap="xs">
                  <Button
                    className="supply-order-overview-action-button"
                    color={CREATE_ACTION_COLOR}
                    leftSection={<Save size={16} />}
                    disabled={isSavingVatItems}
                    loading={isSavingVatItems}
                    size="sm"
                    onClick={saveItemVatPercentChanges}
                  >
                    {t('Зберегти ПДВ')}
                  </Button>
                  <Button
                    className="supply-order-overview-action-button"
                    color="gray"
                    disabled={isSavingVatItems}
                    leftSection={<X size={16} />}
                    size="sm"
                    variant="default"
                    onClick={cancelItemVatPercentChanges}
                  >
                    {t('Скасувати')}
                  </Button>
                </Group>
              )}
              <TextInput
                className="supply-order-overview-control supply-order-overview-search"
                leftSection={<Search size={16} />}
                placeholder={t('Код, назва або код УКТЗЕД')}
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
              />
              <DataTableDensityToggle density={overviewDensity} onToggle={toggleOverviewDensity} size="sm" />
            </Group>
          </Group>

          <DataTable
            columns={columns}
            data={visibleRows}
            defaultLayout={TABLE_DEFAULT_LAYOUT}
            density={overviewDensity}
            emptyText={t('Товарів не знайдено')}
            getRowId={(row) => row.item.NetUid || String(row.item.Id || row.index)}
            isLoading={isLoading}
            layoutVersion="supply-ukraine-order-overview-table-1"
            loadingText={t('Завантаження товарів')}
            maxHeight="calc(100vh - 500px)"
            minWidth={1540}
            tableId="supply-ukraine-order-overview"
          />
        </Stack>
        </Card>

        <Card className="app-section-card supply-order-overview-card" withBorder radius="md" padding="md">
        <Group className="supply-order-overview-totals" gap="xl" justify="flex-end" wrap="wrap">
          <TotalValue label={t('Управлінські витрати')} value={formatMoney(readNumber(orderRecord.TotalDeliveryExpenseAmount))} />
          <TotalValue label={t('Бухгалтерські витрати')} value={formatMoney(readNumber(orderRecord.TotalAccountingDeliveryExpenseAmount))} />
          <TotalValue label={t('Кількість')} value={formatAmount(readNumber(orderRecord.TotalQty))} />
          <TotalValue label={t('Нетто')} value={formatMoney(readNumber(orderRecord.TotalNetPriceLocal))} />
          <TotalValue label={t('ПДВ')} value={formatMoney(readNumber(orderRecord.TotalVatAmount))} />
          <TotalValue label={t('З ПДВ')} value={formatMoney(readNumber(orderRecord.TotalNetPriceLocalWithVat))} />
          <TotalValue label={t('Вага нетто')} value={formatAmount(readNumber(orderRecord.TotalNetWeight))} />
          <TotalValue label={t('Вага брутто')} value={formatAmount(readNumber(orderRecord.TotalGrossWeight))} />
        </Group>
        </Card>

      <SupplyUkraineOrderDocumentsModal
        existingDocuments={documentDrafts}
        isSaving={isSavingDocuments}
        newDocuments={newDocuments}
        opened={documentsOpened}
        onAddFiles={addDocumentFiles}
        onClose={requestCloseDocumentsModal}
        onRemoveNewDocument={removeNewDocument}
        onSave={saveDocuments}
        onToggleExistingDocument={toggleExistingDocument}
      />
      <AppModal
        centered
        opened={documentsCloseConfirmOpened}
        title={t('Є незбережені зміни')}
        onClose={() => {
          if (!isSavingDocuments) {
            setDocumentsCloseConfirmOpened(false)
          }
        }}
      >
        <Stack className="app-compact-form" gap="md">
          <Text>{t('Якщо закрити вікно, зміни по документах не будуть збережені.')}</Text>
          <AppModalFooter>
            <Button color="gray" disabled={isSavingDocuments} variant="default" onClick={() => setDocumentsCloseConfirmOpened(false)}>
              {t('Залишитися')}
            </Button>
            <Button color="red" disabled={isSavingDocuments} variant="light" onClick={closeDocumentsModal}>
              {t('Закрити без збереження')}
            </Button>
          </AppModalFooter>
        </Stack>
      </AppModal>
      <ProductCardModal
        loadProduct={getProductForOrderOverview}
        productNetId={canOpenProducts ? productCardNetId : null}
        onClose={() => setProductCardNetId(null)}
      />
      </Stack>
    </AppDrawer>
  )
}

function useOverviewColumns({
  canCalculateVat,
  canOpenProducts,
  isSavingVatItems,
  onChangeVatPercent,
  onOpenProductCard,
}: {
  canCalculateVat: boolean
  canOpenProducts: boolean
  isSavingVatItems: boolean
  onChangeVatPercent: (row: OverviewRow, value: string | number) => void
  onOpenProductCard: (productNetId: string) => void
}): DataTableColumn<OverviewRow>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<OverviewRow>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Код товару'),
        width: 150,
        accessor: (row) => row.vendorCode,
        cell: (row) =>
          canOpenProducts && row.productNetId ? (
            <Anchor
              className="supply-order-overview-code-link"
              component="button"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onOpenProductCard(row.productNetId as string)
              }}
            >
              <TableChip tone="product" value={displayValue(row.vendorCode)} />
            </Anchor>
          ) : (
            <TableChip tone="product" value={displayValue(row.vendorCode)} />
          ),
      },
      {
        id: 'productName',
        header: t('Назва'),
        minWidth: 240,
        accessor: (row) => row.productName,
        cell: (row) =>
          canOpenProducts && row.productNetId ? (
            <Anchor
              className="supply-order-overview-product-name"
              component="button"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onOpenProductCard(row.productNetId as string)
              }}
            >
              {displayValue(row.productName)}
            </Anchor>
          ) : (
            <span className="supply-order-overview-product-name">{displayValue(row.productName)}</span>
          ),
      },
      {
        id: 'specificationCode',
        header: t('Код УКТЗЕД'),
        width: 150,
        accessor: (row) => row.specificationCode,
        cell: (row) => <TableChip tone="neutral" value={displayValue(row.specificationCode)} />,
      },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 110,
        align: 'right',
        accessor: (row) => row.qty,
        cell: (row) => <span className="app-money">{formatAmount(row.qty)}</span>,
      },
      {
        id: 'measureUnit',
        header: t('Од. виміру'),
        width: 120,
        accessor: (row) => row.measureUnit,
        cell: (row) => displayValue(row.measureUnit),
      },
      {
        id: 'unitPrice',
        header: t('Ціна'),
        width: 110,
        align: 'right',
        accessor: (row) => row.unitPrice,
        cell: (row) => <span className="app-money">{formatMoney(row.unitPrice)}</span>,
      },
      {
        id: 'amount',
        header: t('Сума нетто'),
        width: 120,
        align: 'right',
        accessor: (row) => row.amount,
        cell: (row) => <span className="app-money">{formatMoney(row.amount)}</span>,
      },
      {
        id: 'isImported',
        header: t('Імпорт'),
        width: 96,
        accessor: (row) => row.isImported,
        cell: (row) => row.isImported ? <Badge className="app-role-pill is-green" variant="light">{t('Так')}</Badge> : <Badge className="app-role-pill is-gray" variant="light">{t('Ні')}</Badge>,
      },
      {
        id: 'vatPercent',
        header: t('ПДВ %'),
        width: 120,
        align: 'right',
        accessor: (row) => row.vatPercent,
        cell: (row) => (
          <NumberInput
            allowDecimal
            className="supply-order-overview-vat-input"
            decimalScale={2}
            disabled={!canCalculateVat || isSavingVatItems}
            hideControls
            max={100}
            min={0}
            size="xs"
            value={row.vatPercent ?? 0}
            variant={row.isVatChanged ? 'filled' : 'default'}
            w={92}
            onChange={(value) => onChangeVatPercent(row, value)}
          />
        ),
      },
      {
        id: 'vatAccounting',
        header: t('ПДВ бух.'),
        width: 120,
        align: 'right',
        accessor: (row) => row.vatAccounting,
        cell: (row) => <span className="app-money">{formatMoney(row.vatAccounting)}</span>,
      },
      {
        id: 'totalWithVat',
        header: t('З ПДВ'),
        width: 120,
        align: 'right',
        accessor: (row) => row.totalWithVat,
        cell: (row) => <span className="app-money">{formatMoney(row.totalWithVat)}</span>,
      },
      {
        id: 'netWeight',
        header: t('Нетто вага'),
        width: 120,
        align: 'right',
        accessor: (row) => row.netWeight,
        cell: (row) => <span className="app-money">{formatAmount(row.netWeight)}</span>,
      },
      {
        id: 'grossWeight',
        header: t('Брутто вага'),
        width: 120,
        align: 'right',
        accessor: (row) => row.grossWeight,
        cell: (row) => <span className="app-money">{formatAmount(row.grossWeight)}</span>,
      },
      {
        id: 'accountingDeliveryExpenseAmount',
        header: t('Витрати бух.'),
        width: 120,
        align: 'right',
        accessor: (row) => row.accountingDeliveryExpenseAmount,
        cell: (row) => <span className="app-money">{formatMoney(row.accountingDeliveryExpenseAmount)}</span>,
      },
      {
        id: 'deliveryExpenseAmount',
        header: t('Витрати упр.'),
        width: 120,
        align: 'right',
        accessor: (row) => row.deliveryExpenseAmount,
        cell: (row) => <span className="app-money">{formatMoney(row.deliveryExpenseAmount)}</span>,
      },
      {
        id: 'accountingCost',
        header: t('Собівартість бух.'),
        width: 140,
        align: 'right',
        accessor: (row) => row.accountingCost,
        cell: (row) => <span className="app-money">{formatMoney(row.accountingCost)}</span>,
      },
      {
        id: 'managementCost',
        header: t('Собівартість упр.'),
        width: 140,
        align: 'right',
        accessor: (row) => row.managementCost,
        cell: (row) => <span className="app-money">{formatMoney(row.managementCost)}</span>,
      },
    ],
    [canCalculateVat, canOpenProducts, isSavingVatItems, onChangeVatPercent, onOpenProductCard, t],
  )
}

function useDocumentColumns(): DataTableColumn<SupplyOrderUkraineDocument>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<SupplyOrderUkraineDocument>[]>(
    () => [
      {
        id: 'fileName',
        header: t('Документ'),
        minWidth: 260,
        accessor: (document) => document.FileName || document.Name,
        cell: (document) => document.DocumentUrl ? (
          <Anchor href={upgradeHttpToHttps(document.DocumentUrl)} rel="noreferrer" target="_blank">
            {document.FileName || document.Name || t('Документ')}
          </Anchor>
        ) : document.FileName || document.Name || '-',
      },
      {
        id: 'contentType',
        header: t('Тип'),
        width: 100,
        accessor: (document) => document.ContentType,
        cell: (document) => document.ContentType || '-',
      },
      {
        id: 'deleted',
        header: t('Статус'),
        width: 130,
        accessor: (document) => document.Deleted,
        cell: (document) => (
          <Badge color={document.Deleted ? 'red' : 'green'} variant="light">
            {document.Deleted ? t('Видалено') : t('Активний')}
          </Badge>
        ),
      },
      {
        id: 'open',
        header: '',
        width: 64,
        align: 'center',
        enableSorting: false,
        accessor: (document) => document.DocumentUrl,
        cell: (document) => document.DocumentUrl ? (
          <TableRowAction
            action="document"
            component="a"
            href={upgradeHttpToHttps(document.DocumentUrl)}
            label={t('Відкрити')}
            rel="noreferrer"
            target="_blank"
          />
        ) : null,
      },
    ],
    [t],
  )
}

function DetailValue({ label, mono = true, value }: { label: string, mono?: boolean, value: unknown }) {
  return (
    <div className={`app-detail-field${mono ? ' is-mono' : ''}`}>
      <span>{label}</span>
      <strong>{displayValue(value)}</strong>
    </div>
  )
}

function TotalValue({ label, value }: { label: string, value: unknown }) {
  return (
    <div className="supply-order-overview-total-value">
      <span>{label}</span>
      <strong>{displayValue(value)}</strong>
    </div>
  )
}

function mapRows(items: SupplyOrderUkraineItem[]): OverviewRow[] {
  return items.map((item, index) => {
    const itemRecord = asRecord(item)
    const product = asRecord(itemRecord.Product)
    const measureUnit = asRecord(product.MeasureUnit)
    const productSpecification = asRecord(itemRecord.ProductSpecification)

    return {
      accountingCost: readNumber(itemRecord.AccountingCost),
      accountingDeliveryExpenseAmount: readNumber(itemRecord.AccountingDeliveryExpenseAmount),
      amount: readNumber(itemRecord.NetPriceLocal),
      deliveryExpenseAmount: readNumber(itemRecord.DeliveryExpenseAmount),
      grossWeight: readNumber(itemRecord.TotalGrossWeight),
      index: index + 1,
      isImported: Boolean(itemRecord.ProductIsImported),
      isVatChanged: Boolean(itemRecord.isChanged),
      item,
      managementCost: readNumber(itemRecord.ManagementCost),
      measureUnit: readString(measureUnit.Name),
      netWeight: readNumber(itemRecord.TotalNetWeight),
      productName: readString(product.Name) || readString(product.NameUA),
      productNetId: readString(product.NetUid),
      qty: readNumber(itemRecord.Qty),
      specificationCode: readString(productSpecification.SpecificationCode),
      totalWithVat: readNumber(itemRecord.GrossPriceLocal),
      unitPrice: readNumber(itemRecord.UnitPriceLocal),
      vatAccounting: readNumber(itemRecord.VatAmountLocal),
      vatPercent: readNumber(itemRecord.VatPercent),
      vendorCode: readString(product.VendorCode),
    }
  })
}

function filterRows(rows: OverviewRow[], search: string): OverviewRow[] {
  const normalizedSearch = search.trim().toLowerCase()

  if (!normalizedSearch) {
    return rows
  }

  return rows.filter((row) =>
    [row.vendorCode, row.productName, row.specificationCode].some((value) =>
      Boolean(value) && value?.toLowerCase().includes(normalizedSearch),
    ),
  )
}

function hydrateSupplyUkraineOrder(order: SupplyOrderUkraine | null): SupplyOrderUkraine | null {
  if (!order) {
    return null
  }

  return {
    ...order,
    SupplyOrderUkraineDocuments: Array.isArray(order.SupplyOrderUkraineDocuments)
      ? order.SupplyOrderUkraineDocuments
      : [],
    SupplyOrderUkraineItems: (order.SupplyOrderUkraineItems || []).map((item) => ({
      ...item,
      VatPercentStore: readNumber(asRecord(item).VatPercent) ?? item.VatPercentStore,
      isChanged: false,
    })),
  }
}

function isSameOrderItem(first: SupplyOrderUkraineItem, second: SupplyOrderUkraineItem): boolean {
  if (first.NetUid && second.NetUid) {
    return first.NetUid === second.NetUid
  }

  return Boolean(first.Id && second.Id && first.Id === second.Id)
}

function isSameDocument(first: SupplyOrderUkraineDocument, second: SupplyOrderUkraineDocument): boolean {
  if (first.NetUid && second.NetUid) {
    return first.NetUid === second.NetUid
  }

  if (first.Id && second.Id) {
    return first.Id === second.Id
  }

  const firstKey = getDocumentFallbackKey(first)

  return Boolean(firstKey && firstKey === getDocumentFallbackKey(second))
}

function createNewDocumentDraft(file: File, index: number): UkraineOrderNewDocument {
  const { contentType, fileName } = splitFileName(file.name)

  return {
    contentType,
    file,
    fileName,
    id: `${Date.now()}-${index}-${file.name}`,
  }
}

function splitFileName(name: string): { contentType: string, fileName: string } {
  const parts = name.split('.')

  if (parts.length < 2) {
    return { contentType: '', fileName: name }
  }

  const contentType = parts.pop() || ''

  return {
    contentType,
    fileName: parts.join('.') || name,
  }
}

function upgradeHttpToHttps(url: string): string {
  return url.startsWith('http:') ? url.replace('http:', 'https:') : url
}

function getDocumentFallbackKey(document: SupplyOrderUkraineDocument): string {
  return [
    document.DocumentUrl,
    document.FileName || document.Name,
    document.ContentType,
  ].filter(Boolean).join(':')
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function readNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string') {
    const parsedValue = Number(value)

    if (Number.isFinite(parsedValue)) {
      return parsedValue
    }
  }

  return undefined
}

function getEntityName(entity?: { FullName?: string, LastName?: string, Name?: string } | null): string {
  return entity?.FullName || entity?.Name || entity?.LastName || ''
}

function getRecipientOrganizationName(order?: SupplyOrderUkraine | null): string {
  if (!order) {
    return ''
  }

  const sad = order.Sad

  if (sad) {
    const sadType = Number(sad.SadType)

    if (sadType === 0) {
      return getEntityName(sad.Client)
    }

    if (sadType === 1) {
      return getEntityName(sad.OrganizationClient)
    }

    return ''
  }

  return order.Organization?.Name || ''
}

function formatDateTime(value?: Date | string): string {
  if (!value) {
    return '-'
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return dateTimeFormatter.format(date)
}

function formatDate(value?: Date | string): string {
  if (!value) {
    return '-'
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return dateFormatter.format(date)
}

function formatAmount(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? amountFormatter.format(value) : '-'
}

function formatMoney(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : '-'
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '-'
  }

  return String(value)
}
