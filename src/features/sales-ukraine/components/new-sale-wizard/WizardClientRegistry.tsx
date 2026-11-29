import { TableChip } from '../../../../shared/ui/TableChip'
import { Alert, Box, Button, Group, Select, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { CircleAlert, Package } from 'lucide-react'
import { memo, useEffect, useMemo, useRef } from 'react'
import { useI18n } from '../../../../shared/i18n/useI18n'
import { DataTable } from '../../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableRowAction } from '../../../../shared/ui/table-row-action'
import { getSaleLifecycleStatusKey, getStatusTypeKey } from '../../saleStatus'
import type { SalesUkraineOrderItem, SalesUkraineSale } from '../../types'
import type { WizardRegisterError } from './wizardClientRegisterRefresh'
import type { WizardSaleRegisterStatistic } from './wizardClientStepApi'
import {
  WIZARD_SALE_REGISTER_STATUS_ALL,
  WIZARD_SALE_REGISTER_STATUS_NEW,
  WIZARD_SALE_REGISTER_STATUS_PACKAGING,
} from './wizardClientStepApi'
import { AppDateInput } from '../../../../shared/ui/AppDateInput'
import '../../../../shared/ui/data-table/data-table.css'

const amountFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
const itemAmountFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 3, minimumFractionDigits: 2 })
const qtyFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 3 })

const LIFECYCLE_LABELS: Record<string, string> = {
  Await: 'Очікування',
  New: 'Рахунок',
  Packaged: 'Накладна',
  Packaging: 'Накладна',
  Received: 'Отримано',
  Shipping: 'Відправлено',
}

const PAYMENT_LABELS: Record<string, string> = {
  0: 'Неоплачено',
  1: 'Оплачено',
  2: 'Оплачено',
  3: 'Оплачено частково',
}

const WIZARD_REGISTER_TABLE_MIN_WIDTH = 1196
const WIZARD_REGISTER_ITEMS_TABLE_MIN_WIDTH = 1012

const WIZARD_REGISTER_TABLE_LAYOUT: DataTableDefaultLayout = {
  columnPinning: {
    right: ['actions'],
  },
  columnSizing: {
    actions: 112,
    amount: 118,
    currency: 112,
    created: 166,
    document: 260,
    documentType: 116,
    payment: 132,
    qty: 84,
  },
  density: 'compact',
}

const WIZARD_REGISTER_ITEMS_TABLE_LAYOUT: DataTableDefaultLayout = {
  columnSizing: {
    amount: 120,
    currency: 112,
    created: 160,
    originalNumber: 160,
    product: 320,
    qty: 96,
    vendorCode: 150,
  },
  density: 'compact',
}

export const WizardClientRegistry = memo(function WizardClientRegistry({
  canEdit,
  canOpenDeliveryDetails,
  canOpenDetails,
  canViewAudit,
  dateFrom,
  dateTo,
  isLoading,
  error,
  onRetry,
  items,
  saleSearch,
  selectedAgreementClientId,
  status,
  onAuditRow,
  onChangeDateFrom,
  onChangeDateTo,
  onChangeSaleSearch,
  onChangeStatus,
  onDeliveryRow,
  onEditRow,
  onOpenOrderedProducts,
  onOpenRow,
  onPrintRow,
}: {
  canEdit: boolean
  canOpenDeliveryDetails: boolean
  canOpenDetails: boolean
  canViewAudit: boolean
  dateFrom: string
  dateTo: string
  isLoading: boolean
  error?: WizardRegisterError | null
  onRetry?: () => void | Promise<void>
  items: WizardSaleRegisterStatistic[]
  saleSearch: string
  selectedAgreementClientId: number | undefined
  status: number
  onAuditRow: (sale: SalesUkraineSale) => void
  onChangeDateFrom: (value: string) => void
  onChangeDateTo: (value: string) => void
  onChangeSaleSearch: (value: string) => void
  onChangeStatus: (value: number) => void
  onDeliveryRow: (sale: SalesUkraineSale) => void
  onEditRow: (sale: SalesUkraineSale) => void
  onOpenOrderedProducts: () => void
  onOpenRow: (sale: SalesUkraineSale) => void
  onPrintRow: (sale: SalesUkraineSale) => void
}) {
  const { t } = useI18n()

  const visibleSales = useMemo(() => items
    .reduce<SalesUkraineSale[]>((acc, item) => {
      if (item.Sale && getClientAgreementClientId(item.Sale) === selectedAgreementClientId) {
        acc.push(item.Sale)
      }

      return acc
    }, [])
    .sort((a, b) => getTime(b.Created) - getTime(a.Created)), [items, selectedAgreementClientId])

  const actionHandlersRef = useRef({
    onAuditRow,
    onDeliveryRow,
    onEditRow,
    onPrintRow,
  })

  useEffect(() => {
    actionHandlersRef.current = {
      onAuditRow,
      onDeliveryRow,
      onEditRow,
      onPrintRow,
    }
  })

  const columns = useMemo<DataTableColumn<SalesUkraineSale>[]>(
    () => [
      {
        id: 'document',
        header: t('\u0414\u043e\u043a\u0443\u043c\u0435\u043d\u0442'),
        accessor: (sale) => sale.SaleNumber?.Value || '',
        cell: (sale) => <WizardSaleDocumentCell sale={sale} />,
        width: 260,
        minWidth: 210,
        fill: true,
      },
      {
        id: 'documentType',
        header: t('\u0422\u0438\u043f'),
        accessor: (sale) => getSaleLifecycleLabel(sale),
        cell: (sale) => <WizardSaleDocumentTypeCell sale={sale} />,
        width: 116,
        minWidth: 104,
      },
      {
        id: 'payment',
        header: t('\u041e\u043f\u043b\u0430\u0442\u0430'),
        accessor: (sale) => getSalePaymentLabel(sale),
        cell: (sale) => <WizardSalePaymentCell sale={sale} />,
        width: 132,
        minWidth: 112,
      },
      {
        id: 'amount',
        header: t('\u0421\u0443\u043c\u0430'),
        accessor: (sale) => sale.TotalAmountLocal ?? 0,
        cell: (sale) => <WizardSaleAmountCell sale={sale} />,
        align: 'right',
        width: 118,
        minWidth: 104,
      },
      {
        id: 'currency',
        header: t('Валюта'),
        accessor: getSaleCurrencyCode,
        cell: (sale) => <TableChip tone="source" value={getSaleCurrencyCode(sale)} />,
        align: 'center',
        width: 112,
        minWidth: 112,
      },
      {
        id: 'qty',
        header: t('\u041a-\u0441\u0442\u044c'),
        accessor: (sale) => sale.TotalCount ?? 0,
        cell: (sale) => <WizardSaleQtyCell sale={sale} />,
        className: 'new-sale-register-qty-column',
        width: 84,
        minWidth: 76,
      },
      {
        id: 'created',
        header: t('\u0421\u0442\u0432\u043e\u0440\u0435\u043d\u043e'),
        accessor: (sale) => getTime(sale.ChangedToInvoice || sale.Created),
        cell: (sale) => <WizardSaleCreatedCell sale={sale} />,
        width: 166,
        minWidth: 142,
      },
      {
        id: 'actions',
        header: t('\u0414\u0456\u0457'),
        cell: (sale) => (
          <WizardSaleActionsCell
            canEdit={canEdit}
            canOpenDeliveryDetails={canOpenDeliveryDetails}
            canViewAudit={canViewAudit}
            sale={sale}
            onAudit={(target) => actionHandlersRef.current.onAuditRow(target)}
            onDelivery={(target) => actionHandlersRef.current.onDeliveryRow(target)}
            onEdit={(target) => actionHandlersRef.current.onEditRow(target)}
            onPrint={(target) => actionHandlersRef.current.onPrintRow(target)}
          />
        ),
        width: 112,
        minWidth: 104,
        enableSorting: false,
      },
    ],
    [canEdit, canOpenDeliveryDetails, canViewAudit, t],
  )

  return (
    <Stack className="new-sale-register" gap={0}>
      {error && (
        <Alert color="orange" icon={<CircleAlert size={18} />} mb="xs" role="alert">
          <Stack gap="xs">
            <Text size="sm">
              {error === 'saved-list'
                ? t('Зміни збережено, але реєстр не оновлено. Показано попередні дані.')
                : error === 'saved-details'
                  ? t('Зміни збережено, але підсумки замовлення не оновлено. Дані можуть бути застарілими.')
                  : t('Не вдалося завантажити реєстр.')}
            </Text>
            {onRetry && <Button size="xs" variant="light" loading={isLoading} onClick={onRetry} style={{ alignSelf: 'flex-start' }}>
              {t('Повторити завантаження')}
            </Button>}
          </Stack>
        </Alert>
      )}
      <Box className="app-filter-bar new-sale-register-toolbar">
        <Group align="end" className="app-filter-fields new-sale-register-toolbar__controls" gap={8} wrap="wrap">
          <Select
            allowDeselect={false}
            className="new-sale-register-control"
            data={[
              { label: t('Всі'), value: String(WIZARD_SALE_REGISTER_STATUS_ALL) },
              { label: t('Рахунок'), value: String(WIZARD_SALE_REGISTER_STATUS_NEW) },
              { label: t('Накладна'), value: String(WIZARD_SALE_REGISTER_STATUS_PACKAGING) },
            ]}
            label={t('Статус')}
            size="xs"
            value={String(status)}
            w={130}
            onChange={(value) => onChangeStatus(Number(value ?? WIZARD_SALE_REGISTER_STATUS_ALL))}
          />
          <TextInput
            className="new-sale-register-search"
            label={t('Пошук по товару')}
            size="xs"
            value={saleSearch}
            onChange={(event) => onChangeSaleSearch(event.currentTarget.value)}
          />
          <AppDateInput
            label={t('Початкова дата')}
            max={dateTo || undefined}
            size="xs"
            type="date"
            value={dateFrom}
            onChange={(event) => onChangeDateFrom(event.currentTarget.value)}
          />
          <AppDateInput
            label={t('Кінцева дата')}
            min={dateFrom || undefined}
            size="xs"
            type="date"
            value={dateTo}
            onChange={(event) => onChangeDateTo(event.currentTarget.value)}
          />
          <Button
            className="new-sale-register-orders-button"
            color={CREATE_ACTION_COLOR}
            size="xs"
            variant="filled"
            onClick={onOpenOrderedProducts}
          >
            {t('Замовлені товари')}
          </Button>
        </Group>

      </Box>

      <Box className="new-sale-register-table">
        <DataTable
          columns={columns}
          data={visibleSales}
          defaultLayout={WIZARD_REGISTER_TABLE_LAYOUT}
          distributeAvailableWidth
          emptyText={t('\u0414\u043e\u043a\u0443\u043c\u0435\u043d\u0442\u0456\u0432 \u043d\u0435 \u0437\u043d\u0430\u0439\u0434\u0435\u043d\u043e')}
          expandColumnLabels={{
            collapseRow: t('\u0417\u0433\u043e\u0440\u043d\u0443\u0442\u0438'),
            expandRow: t('\u0420\u043e\u0437\u0433\u043e\u0440\u043d\u0443\u0442\u0438'),
          }}
          getRowCanExpand={() => canOpenDetails}
          getRowId={(sale, index) => String(sale.NetUid || sale.Id || index)}
          height="100%"
          isLoading={isLoading}
          layoutVersion="new-sale-wizard-register-4"
          minWidth={WIZARD_REGISTER_TABLE_MIN_WIDTH}
          renderExpandedRow={(sale) => <WizardSaleRegistryRowContent sale={sale} />}
          rowClassName={(sale) => getSaleRowClassName(sale)}
          showDensityToggle={false}
          tableId="new-sale-wizard-register"
          onRowClick={canOpenDetails ? onOpenRow : undefined}
        />
      </Box>
    </Stack>
  )
})

function WizardSaleDocumentCell({ sale }: { sale: SalesUkraineSale }) {
  return (
    <Box className="new-sale-register-document-cell">
      <Text className="new-sale-register-document-number" title={String(sale.SaleNumber?.Value || '')} truncate>
        <TableChip tone="document" value={sale.SaleNumber?.Value || '-'} />
      </Text>
    </Box>
  )
}

function WizardSaleDocumentTypeCell({ sale }: { sale: SalesUkraineSale }) {
  const { t } = useI18n()
  const lifecycleLabel = getSaleLifecycleLabel(sale)

  return (
    <Text className="new-sale-register-document-type" title={`${sale.IsVatSale ? `${t('\u041f\u0414\u0412')} ` : ''}${t(lifecycleLabel)}`} truncate>
      {sale.IsVatSale ? `${t('\u041f\u0414\u0412')} ` : ''}
      {t(lifecycleLabel)}
    </Text>
  )
}

function WizardSalePaymentCell({ sale }: { sale: SalesUkraineSale }) {
  const { t } = useI18n()
  const label = getSalePaymentLabel(sale)
  const isEdited = (sale.HistoryInvoiceEdit?.length ?? 0) > 0
  const dotLabel = isEdited
    ? t('\u0420\u0430\u0445\u0443\u043d\u043e\u043a \u0440\u0435\u0434\u0430\u0433\u043e\u0432\u0430\u043d\u043e')
    : t(getSaleDotLabel(sale))

  return (
    <Tooltip label={dotLabel}>
      <span className="new-sale-register-payment-cell">
        <TableChip
          tone={getSalePaymentKey(sale) === '3' ? 'warning' : getSaleRowStateClass(sale) === 'is-success' ? 'success' : getSaleRowStateClass(sale) === 'is-danger' ? 'danger' : 'neutral'}
          value={label ? t(label) : t('Статус не визначено')}
        />
      </span>
    </Tooltip>
  )
}

function WizardSaleAmountCell({ sale }: { sale: SalesUkraineSale }) {
  return (
    <Box className="new-sale-register-value-cell is-amount">
      <Text>{amountFormatter.format(sale.TotalAmountLocal ?? 0)}</Text>
    </Box>
  )
}

function WizardSaleQtyCell({ sale }: { sale: SalesUkraineSale }) {
  const { t } = useI18n()

  return (
    <Box className="new-sale-register-value-cell is-inline">
      <Text>{sale.TotalCount ?? 0}</Text>
      <Text>{t('\u0448\u0442\u0443\u043a')}</Text>
    </Box>
  )
}

function WizardSaleCreatedCell({ sale }: { sale: SalesUkraineSale }) {
  const userName = [sale.User?.LastName, sale.User?.FirstName].filter(Boolean).join(' ')

  return (
    <Box className="new-sale-register-value-cell">
      <Text>{formatDateTime(sale.ChangedToInvoice || sale.Created)}</Text>
      {userName && <Text title={userName}>{userName}</Text>}
    </Box>
  )
}

function WizardSaleActionsCell({
  canEdit,
  canOpenDeliveryDetails,
  canViewAudit,
  sale,
  onAudit,
  onDelivery,
  onEdit,
  onPrint,
}: {
  canEdit: boolean
  canOpenDeliveryDetails: boolean
  canViewAudit: boolean
  sale: SalesUkraineSale
  onAudit: (sale: SalesUkraineSale) => void
  onDelivery: (sale: SalesUkraineSale) => void
  onEdit: (sale: SalesUkraineSale) => void
  onPrint: (sale: SalesUkraineSale) => void
}) {
  const { t } = useI18n()
  const lifecycleKey = getSaleLifecycleKey(sale)
  const paymentKey = getSalePaymentKey(sale)
  const isNew = lifecycleKey === 'New'
  const isShift = Boolean((sale as { ShiftStatus?: unknown }).ShiftStatus)
  const hideActions = lifecycleKey === 'Received' && paymentKey === '0'
  const showEdit = canEdit && (sale.InputSaleMerges?.length ?? 0) === 0 && (sale.TotalCount ?? 0) > 0
  const showAudit = canViewAudit && (!isNew || isShift)

  if (hideActions) {
    return null
  }

  return (
    <Group className="new-sale-register-actions" gap={4} justify="flex-start" wrap="nowrap">
      {showEdit && (
        <TableRowAction
          action="edit"
          hint={isNew
            ? t('\u0410\u043a\u0442 \u0440\u0435\u0434\u0430\u0433\u0443\u0432\u0430\u043d\u043d\u044f \u0440\u0430\u0445\u0443\u043d\u043a\u0443')
            : t('\u0410\u043a\u0442 \u0440\u0435\u0434\u0430\u0433\u0443\u0432\u0430\u043d\u043d\u044f \u043d\u0430\u043a\u043b\u0430\u0434\u043d\u043e\u0457')}
          label={t('\u0410\u043a\u0442 \u0440\u0435\u0434\u0430\u0433\u0443\u0432\u0430\u043d\u043d\u044f')}
          onClick={(event) => {
            event.preventDefault()
            onEdit(sale)
          }}
        />
      )}
      {canViewAudit && !isNew && (
        <TableRowAction
          action="print"
          label={t('\u0414\u0440\u0443\u043a')}
          tone={sale.IsPrintedActProtocolEdit ? 'success' : 'neutral'}
          onClick={(event) => {
            event.preventDefault()
            onPrint(sale)
          }}
        />
      )}
      {showAudit && (
        <TableRowAction
          action="history"
          label={t('\u0420\u0443\u0445 \u0442\u043e\u0432\u0430\u0440\u043d\u043e-\u043c\u0430\u0442\u0435\u0440\u0456\u0430\u043b\u044c\u043d\u0438\u0445 \u0446\u0456\u043d\u043d\u043e\u0441\u0442\u0435\u0439')}
          onClick={(event) => {
            event.preventDefault()
            onAudit(sale)
          }}
        />
      )}
      {canOpenDeliveryDetails && sale.Transporter && (
        <TableRowAction
          action="delivery"
          label={t('\u041f\u0435\u0440\u0435\u0432\u0456\u0437\u043d\u0438\u043a')}
          onClick={(event) => {
            event.preventDefault()
            onDelivery(sale)
          }}
        />
      )}
    </Group>
  )
}

const WizardSaleRegistryRowContent = memo(function WizardSaleRegistryRowContent({ sale }: { sale: SalesUkraineSale }) {
  const { t } = useI18n()
  const orderItems = Array.isArray(sale.Order?.OrderItems) ? sale.Order.OrderItems : []
  const currencyCode = sale.ClientAgreement?.Agreement?.Currency?.Code || ''
  const itemColumns = useMemo<DataTableColumn<SalesUkraineOrderItem>[]>(
    () => [
      {
        id: 'product',
        header: t('\u0422\u043e\u0432\u0430\u0440'),
        accessor: (item) => item.Product?.Name || '',
        cell: (item) => (
          <WizardSaleItemProductCell
            fallbackName={t('\u0422\u043e\u0432\u0430\u0440 \u0431\u0435\u0437 \u043d\u0430\u0437\u0432\u0438')}
            item={item}
          />
        ),
        width: 320,
        minWidth: 260,
        fill: true,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
      },
      {
        id: 'vendorCode',
        header: t('\u041a\u043e\u0434 \u0432\u0438\u0440\u043e\u0431\u043d\u0438\u043a\u0430'),
        accessor: (item) => item.Product?.VendorCode || '',
        cell: (item) => <TableChip tone="product" value={item.Product?.VendorCode || '-'} />,
        width: 150,
        minWidth: 132,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
      },
      {
        id: 'originalNumber',
        header: t('\u041e\u0440\u0438\u0433. \u043d\u043e\u043c\u0435\u0440'),
        accessor: (item) => item.Product?.MainOriginalNumber || '',
        cell: (item) => <TableChip tone="product" value={item.Product?.MainOriginalNumber || '-'} />,
        width: 160,
        minWidth: 142,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
      },
      {
        id: 'amount',
        header: t('\u0421\u0443\u043c\u0430'),
        accessor: (item) => getOrderItemAmount(item),
        align: 'right',
        cell: (item) => {
          const amount = getOrderItemAmount(item)

          return (
            <WizardSaleItemValueCell
              money
              negative={amount < 0}
              value={itemAmountFormatter.format(amount)}
            />
          )
        },
        width: 120,
        minWidth: 108,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
      },
      {
        id: 'currency',
        header: t('Валюта'),
        accessor: () => currencyCode,
        cell: () => <TableChip tone="source" value={currencyCode} />,
        align: 'center',
        width: 112,
        minWidth: 112,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
      },
      {
        id: 'qty',
        header: t('\u041a-\u0441\u0442\u044c'),
        accessor: (item) => item.Qty ?? 0,
        cell: (item) => <WizardSaleItemValueCell quantity value={qtyFormatter.format(item.Qty ?? 0)} />,
        className: 'new-sale-register-qty-column',
        width: 96,
        minWidth: 84,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
      },
      {
        id: 'created',
        header: t('\u0421\u0442\u0432\u043e\u0440\u0435\u043d\u043e'),
        accessor: (item) => getTime(item.Created),
        cell: (item) => <WizardSaleItemTextCell value={formatDateTime(item.Created)} />,
        width: 160,
        minWidth: 142,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
      },
    ],
    [currencyCode, t],
  )

  return (
    <Box className="new-sale-register-expanded">
      <Box className="new-sale-register-expanded__panel">
        {orderItems.length === 0 ? (
          <Text className="new-sale-register-expanded__empty">
            {t('\u0422\u043e\u0432\u0430\u0440\u0456\u0432 \u043d\u0435 \u0437\u043d\u0430\u0439\u0434\u0435\u043d\u043e')}
          </Text>
        ) : (
          <Box className="new-sale-register-expanded__items">
            <DataTable
              columns={itemColumns}
              data={orderItems}
              defaultLayout={WIZARD_REGISTER_ITEMS_TABLE_LAYOUT}
              distributeAvailableWidth
              getRowId={(item, index) => String(item.NetUid || item.Id || index)}
              layoutVersion="new-sale-register-items-1"
              minWidth={WIZARD_REGISTER_ITEMS_TABLE_MIN_WIDTH}
              showDensityToggle={false}
              showLayoutControls
              showToolbar={false}
              tableId="new-sale-register-items"
            />
          </Box>
        )}
      </Box>
    </Box>
  )
})

function WizardSaleItemProductCell({
  fallbackName,
  item,
}: {
  fallbackName: string
  item: SalesUkraineOrderItem
}) {
  const productName = item.Product?.Name || fallbackName

  return (
    <Group className="new-sale-item-product-cell" gap={8} wrap="nowrap">
      <Box className="new-sale-item-product-icon">
        <Package size={16} />
      </Box>
      <Text className="new-sale-item-product-name" title={productName}>
        {productName}
      </Text>
    </Group>
  )
}

function WizardSaleItemTextCell({ value }: { value: string }) {
  return (
    <Text className="new-sale-item-text-cell" title={value} truncate>
      {value}
    </Text>
  )
}

function WizardSaleItemValueCell({
  money = false,
  negative = false,
  quantity = false,
  unit,
  value,
}: {
  money?: boolean
  negative?: boolean
  quantity?: boolean
  unit?: string
  value: string
}) {
  return (
    <Box className={`new-sale-item-value-cell ${money ? 'is-money' : ''} ${negative ? 'is-negative' : ''} ${quantity ? 'is-quantity' : ''}`}>
      <Text>{value}</Text>
      {unit && (money ? <TableChip tone="source" value={unit} /> : <Text>{unit}</Text>)}
    </Box>
  )
}

function getSaleLifecycleKey(sale: SalesUkraineSale): string {
  return getSaleLifecycleStatusKey(sale.BaseLifeCycleStatus?.SaleLifeCycleType ?? sale.BaseLifeCycleStatus?.Name)
}

function getSaleLifecycleLabel(sale: SalesUkraineSale): string {
  const lifecycleKey = getSaleLifecycleKey(sale)

  return LIFECYCLE_LABELS[lifecycleKey] || lifecycleKey
}

function getSalePaymentKey(sale: SalesUkraineSale): string {
  return getStatusTypeKey(sale.BaseSalePaymentStatus?.SalePaymentStatusType)
}

function getSalePaymentLabel(sale: SalesUkraineSale): string {
  const lifecycleKey = getSaleLifecycleKey(sale)
  const paymentKey = getSalePaymentKey(sale)

  if (lifecycleKey === 'New') {
    return ''
  }

  return PAYMENT_LABELS[paymentKey] || ''
}

function getSaleDotLabel(sale: SalesUkraineSale): string {
  const paymentKey = getSalePaymentKey(sale)

  return PAYMENT_LABELS[paymentKey] || '\u0421\u0442\u0430\u0442\u0443\u0441 \u043d\u0435 \u0432\u0438\u0437\u043d\u0430\u0447\u0435\u043d\u043e'
}

function getSaleRowStateClass(sale: SalesUkraineSale): string {
  const paymentKey = getSalePaymentKey(sale)

  return paymentKey === '0'
    ? 'is-danger'
    : paymentKey === '1' || paymentKey === '2'
      ? 'is-success'
      : 'is-neutral'
}

function getSaleRowClassName(sale: SalesUkraineSale): string {
  return [
    'new-sale-register-table-row',
    (sale as { ShiftStatus?: unknown }).ShiftStatus ? 'is-shift' : '',
  ].filter(Boolean).join(' ')
}

function getSaleCurrencyCode(sale: SalesUkraineSale): string {
  return sale.ClientAgreement?.Agreement?.Currency?.Code || ''
}

function getClientAgreementClientId(sale: SalesUkraineSale): number | undefined {
  const clientId = (sale.ClientAgreement as { ClientId?: number } | undefined)?.ClientId

  return typeof clientId === 'number' ? clientId : sale.ClientAgreement?.Client?.Id
}

function getOrderItemAmount(item: SalesUkraineOrderItem): number {
  return item.TotalAmountLocal ?? item.TotalAmount ?? 0
}

function getTime(value?: Date | string): number {
  if (!value) {
    return 0
  }

  const time = value instanceof Date ? value.getTime() : Date.parse(value)

  return Number.isNaN(time) ? 0 : time
}

function formatDateTime(value?: Date | string): string {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${day}.${month}.${date.getFullYear()} ${hours}:${minutes}`
}
