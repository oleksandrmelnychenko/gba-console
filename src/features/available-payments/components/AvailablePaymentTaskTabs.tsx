import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Divider,
  FileButton,
  Group,
  SimpleGrid,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { Banknote, CircleAlert, FileUp, Trash2 } from 'lucide-react'
import { type ReactNode, useMemo } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { DocumentDetailLayout, DocumentDetailRow, DocumentDetailSection } from '../../../shared/ui/document-detail/DocumentDetail'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { upgradeHttpToHttps } from '../../../shared/url/upgradeHttpToHttps'
import { getAccountingCashFlowPaymentStatus } from '../../accounting-cash-flow/accountingCashFlowPaymentStatus'
import { CashFlowDetailContent } from '../../accounting-cash-flow/components/CashFlowDetailContent'
import type { AccountingCashFlowHeadItem } from '../../accounting-cash-flow/types'
import { getAvailablePaymentSourceRoute } from '../models/availablePaymentSourceRoute'
import {
  TaskStatusValue,
  type AvailablePaymentColumn,
  type AvailablePaymentDocument,
  type AvailablePaymentTaskModel,
  type AvailablePaymentTaskRow,
  type SupplyPaymentTask,
} from '../types'
import {
  type AvailablePaymentCashFlowSummary,
  type AvailablePaymentCashFlowTableItem,
  type CashFlowFilters,
  type CashFlowState,
  COMPACT_TABLE_DEFAULT_LAYOUT,
  cashFlowSummaryBalanceClassName,
  displayValue,
  extractCashFlowRows,
  extractCashFlowSummary,
  formatAmount,
  formatDate,
  formatDateTime,
  getCashFlowStatusClassName,
  getDateRangeError,
  getDocumentKey,
  getDocumentUrl,
  getInvoiceRowKey,
  getLocalFileKey,
  getModelPaymentAmount,
  getTransferOrderTypeLabel,
  mergeLocalFiles,
  readFiniteNumber,
  toCashFlowTableItem,
} from './availablePaymentDetailHelpers'

export function InvoiceTab({ model }: { model: AvailablePaymentTaskModel }) {
  const { t } = useI18n()
  const columns = useMemo<DataTableColumn<AvailablePaymentTaskRow>[]>(
    () =>
      model.columns.map((column, columnIndex) => {
        const isLastColumn = columnIndex === model.columns.length - 1
        const isNumericColumn = column.align === 'right'

        return {
          id: column.key,
          header: column.header,
          accessor: (row) => row[column.key],
          align: isNumericColumn ? 'right' : 'left',
          width: isLastColumn ? 120 : isNumericColumn ? 95 : 120,
          minWidth: isLastColumn ? 108 : isNumericColumn ? 84 : 92,
          fill: columnIndex === Math.min(1, model.columns.length - 1),
          cell: (row) => <InvoiceTableCell column={column} row={row} />,
        }
      }),
    [model.columns],
  )

  if (columns.length === 0) {
    return (
      <Stack gap="md">
        <DocumentsList documents={model.documents} />
        <Text c="dimmed" size="sm">
          {t('Дані рахунку відсутні')}
        </Text>
      </Stack>
    )
  }

  return (
    <Stack gap="md">
      <DocumentsList documents={model.documents} />
      <div className="available-payment-invoice-table">
        <DataTable
          columns={columns}
          data={model.rows}
          defaultLayout={COMPACT_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Дані рахунку відсутні')}
          getRowId={(row, rowIndex) => getInvoiceRowKey(model, row, rowIndex)}
          layoutVersion={4}
          maxHeight={340}
          minWidth={760}
          showDensityToggle={false}
          showLayoutControls={false}
          tableId={`available-payment-invoice-${model.id}`}
        />
      </div>
      <InvoicePaymentSummary model={model} />
    </Stack>
  )
}

function InvoicePaymentSummary({ model }: { model: AvailablePaymentTaskModel }) {
  const { t } = useI18n()
  const isDone = model.task.TaskStatus === TaskStatusValue.Done

  return (
    <Group justify="flex-end" gap="xs">
      <Text c="dimmed" size="sm">
        {isDone ? t('Оплачено') : t('До оплати')}
      </Text>
      {!isDone && (
        <Text className="available-payment-invoice-total-value" fw={700} size="sm">
          {formatAmount(getModelPaymentAmount(model))} {model.currencyCode}
        </Text>
      )}
    </Group>
  )
}

function InvoiceTableCell({ column, row }: { column: AvailablePaymentColumn; row: AvailablePaymentTaskRow }) {
  const value = row[column.key]

  if (value === null || value === undefined || value === '') {
    return null
  }

  if (column.format === 'date') {
    return <>{formatDate(value as Date | string | undefined)}</>
  }

  if (column.format === 'price') {
    return <>{formatAmount(readFiniteNumber(value))}</>
  }

  return <>{displayValue(value)}</>
}

export function CashFlowTab({
  filters,
  state,
  onFiltersChange,
  onRowClick,
}: {
  filters: CashFlowFilters
  state?: CashFlowState
  onFiltersChange: (filters: CashFlowFilters) => void
  onRowClick: (item: AccountingCashFlowHeadItem) => void
}) {
  const { t } = useI18n()
  const filterError = getDateRangeError(filters.from, filters.to)
  const items = useMemo(
    () => extractCashFlowRows(state?.data ?? null).map(toCashFlowTableItem),
    [state?.data],
  )
  const summary = useMemo(
    () => extractCashFlowSummary(state?.data ?? null, items),
    [items, state?.data],
  )
  const columns = useMemo<DataTableColumn<AvailablePaymentCashFlowTableItem>[]>(
    () => [
      {
        id: 'name',
        header: t('Назва'),
        accessor: (item) => item.Name,
        width: 220,
        minWidth: 160,
        fill: true,
        cell: (item) => (
          <Text title={displayValue(item.Name)} truncate style={{ minWidth: 0 }}>
            {displayValue(item.Name)}
          </Text>
        ),
      },
      {
        id: 'date',
        header: t('Дата'),
        accessor: (item) => item.FromDate,
        width: 120,
        minWidth: 96,
        cell: (item) => formatDate(item.FromDate),
      },
      {
        id: 'number',
        header: t('Номер'),
        accessor: (item) => item.Number,
        width: 135,
        minWidth: 108,
        cell: (item) => <TableChip tone="document" value={displayValue(item.Number)} />,
      },
      {
        id: 'paymentStatus',
        header: t('Статус'),
        accessor: (item) => getAccountingCashFlowPaymentStatus(item.source)?.label,
        width: 125,
        minWidth: 100,
        cell: (item) => <CashFlowPaymentStatusBadge item={item.source} />,
      },
      {
        id: 'debit',
        header: t('Дебет'),
        accessor: (item) => (item.IsCreditValue ? undefined : item.CurrentValue),
        width: 120,
        minWidth: 96,
        align: 'right',
        cell: (item) => (item.IsCreditValue ? null : formatAmount(item.CurrentValue)),
      },
      {
        id: 'credit',
        header: t('Кредит'),
        accessor: (item) => (item.IsCreditValue ? item.CurrentValue : undefined),
        width: 120,
        minWidth: 96,
        align: 'right',
        cell: (item) => (item.IsCreditValue ? formatAmount(item.CurrentValue) : null),
      },
      {
        id: 'balance',
        header: t('Баланс'),
        accessor: (item) => item.CurrentBalance,
        width: 135,
        minWidth: 108,
        align: 'right',
        cell: (item) => formatAmount(item.CurrentBalance),
      },
    ],
    [t],
  )
  const controls = (
    <Group align="end" gap={8} wrap="wrap">
      <AppDateInput
        label={t('Від')}
        type="date"
        value={filters.from}
        w={150}
        onChange={(event) => onFiltersChange({ ...filters, from: event.currentTarget.value })}
      />
      <AppDateInput
        label={t('До')}
        type="date"
        value={filters.to}
        w={150}
        onChange={(event) => onFiltersChange({ ...filters, to: event.currentTarget.value })}
      />
    </Group>
  )

  if (filterError) {
    return (
      <Stack gap="md">
        {controls}
        <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
          {filterError}
        </Alert>
      </Stack>
    )
  }

  return (
    <Stack gap="md">
      {controls}
      {state?.error && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {state.error}
        </Alert>
      )}
      <div className="available-payment-cash-flow-table">
        <DataTable
          columns={columns}
          data={items}
          defaultLayout={COMPACT_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Рух коштів відсутній')}
          getRowId={(item) => item.id}
          isLoading={!state || state.isLoading}
          layoutVersion="available-payment-cash-flow-2"
          maxHeight={340}
          minWidth={760}
          showDensityToggle={false}
          showLayoutControls={false}
          tableId="available-payment-cash-flow"
          footer={state?.data ? <CashFlowTableFooter summary={summary} /> : undefined}
          onRowClick={(item) => onRowClick(item.source)}
        />
      </div>
    </Stack>
  )
}

export function AvailablePaymentCashFlowDetailDrawer({
  item,
  onClose,
}: {
  item: AccountingCashFlowHeadItem | null
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <AppDrawer
      opened={Boolean(item)}
      padding="md"
      position="right"
      size="min(980px, 100vw)"
      title={item?.Name || t('Деталі руху коштів')}
      onClose={onClose}
    >
      {item && (
        <DocumentDetailLayout variant="inventory" summary={null}>
          <DocumentDetailSection title={t('Дані документа')}>
            <CashFlowDetailValue label={t('Дата')} value={formatDateTime(item.FromDate)} />
            <CashFlowDetailValue label={t('Документ')} value={displayValue(item.Name)} />
            <CashFlowDetailValue label={t('Номер')} value={displayValue(item.Number)} />
            <CashFlowDetailValue label={t('Організація')} value={<TableChip tone="product" value={displayValue(item.OrganizationName)} />} />
            <CashFlowDetailValue label={t('Операція')} value={<TableChip tone="neutral" value={item.IsCreditValue ? t('Кредит') : t('Дебет')} />} />
            <CashFlowDetailValue label={t('Статус накладної')} value={<CashFlowPaymentStatusBadge item={item} />} />
            <CashFlowDetailValue mono label={t('Сума')} value={formatAmount(item.CurrentValue)} />
            <CashFlowDetailValue mono label={t('Поточний баланс')} value={formatAmount(item.CurrentBalance)} />
          </DocumentDetailSection>

          <DocumentDetailSection title={t('Позиції')} stacked><CashFlowDetailContent item={item} /></DocumentDetailSection>
        </DocumentDetailLayout>
      )}
    </AppDrawer>
  )
}

function CashFlowDetailValue({ label, mono, value }: { label: string; mono?: boolean; value: ReactNode }) {
  return <DocumentDetailRow label={label} mono={mono} value={value || '-'} />
}

function CashFlowPaymentStatusBadge({ item }: { item: AccountingCashFlowHeadItem }) {
  const { t } = useI18n()
  const status = getAccountingCashFlowPaymentStatus(item)

  if (!status) {
    return displayValue(undefined)
  }

  return (
    <Badge className={`app-role-pill ${getCashFlowStatusClassName(status.color)}`} size="xs" variant="light">
      {t(status.label)}
    </Badge>
  )
}

function CashFlowTableFooter({ summary }: { summary: AvailablePaymentCashFlowSummary }) {
  const { t } = useI18n()

  return (
    <div aria-label={t('Підсумки руху коштів')} className="available-payment-cash-flow-table__footer">
      <CashFlowSummaryRow
        balance={summary.beforeBalance}
        balanceHint={t('Баланс на початок')}
        credit={summary.beforeOutAmount}
        debit={summary.beforeInAmount}
        label={t('До періоду')}
      />
      <CashFlowSummaryRow
        balance={summary.closingBalance}
        balanceHint={t('Баланс на кінець')}
        credit={summary.afterOutAmount}
        debit={summary.afterInAmount}
        label={t('За період')}
      />
    </div>
  )
}

function CashFlowSummaryRow({
  balance,
  balanceHint,
  credit,
  debit,
  label,
}: {
  balance?: number
  balanceHint: string
  credit?: number
  debit?: number
  label: string
}) {
  return (
    <div className="available-payment-cash-flow-table__summary-row">
      <div className="available-payment-cash-flow-table__summary-label">
        <span>{label}</span>
        <span>{balanceHint}</span>
      </div>
      <span className="available-payment-cash-flow-table__summary-value">{formatAmount(debit)}</span>
      <span className="available-payment-cash-flow-table__summary-value">{formatAmount(credit)}</span>
      <span className={cashFlowSummaryBalanceClassName(balance)}>{formatAmount(balance)}</span>
    </div>
  )
}

export function PaymentTab({
  canCreateOutcome,
  canMarkTaskAvailable,
  files,
  isSaving,
  model,
  onCreateOutcome,
  onFilesChanged,
  onMoveToDone,
}: {
  canCreateOutcome: boolean
  canMarkTaskAvailable: boolean
  files: File[]
  isSaving: boolean
  model: AvailablePaymentTaskModel
  onCreateOutcome: () => void
  onFilesChanged: (files: File[]) => void
  onMoveToDone: () => void
}) {
  const { t } = useI18n()
  const isDone = model.task.TaskStatus === TaskStatusValue.Done
  const isUnsupported = Boolean(model.isUnsupported)
  const isAvailableForPayment = model.task.IsAvailableForPayment !== false
  const canManagePaymentDocuments = canCreateOutcome || canMarkTaskAvailable

  return (
    <Stack gap="md">
      <Group justify="space-between" align="center">
        {!isDone && !isUnsupported && canManagePaymentDocuments ? (
          <FileButton multiple onChange={(nextFiles) => onFilesChanged(mergeLocalFiles(files, nextFiles || []))}>
            {(props) => (
              <Button
                {...props}
                color="gray"
                disabled={isSaving}
                leftSection={<FileUp size={16} />}
                variant="light"
              >
                {t('Завантажити файли')}
              </Button>
            )}
          </FileButton>
        ) : isUnsupported ? (
          <Text c="dimmed" size="sm">
            {t('Оплата недоступна для цього типу платіжної задачі')}
          </Text>
        ) : (
          <Text c="dimmed" size="sm">
            {t('Задачу вже виконано')}
          </Text>
        )}
        <Group gap="xs">
          {canMarkTaskAvailable && !isDone && !isUnsupported && !isAvailableForPayment && (
            <Button color="green" disabled={isSaving} loading={isSaving} variant="outline" onClick={onMoveToDone}>
              {t('Перевести в оплату')}
            </Button>
          )}
          {canCreateOutcome && !isDone && (
            <Button
              color={CREATE_ACTION_COLOR}
              disabled={isSaving || isUnsupported || !isAvailableForPayment}
              leftSection={<Banknote size={16} />}
              onClick={onCreateOutcome}
            >
              {t('Створити видатковий')}
            </Button>
          )}
        </Group>
      </Group>
      <DocumentsList
        documents={model.task.SupplyPaymentTaskDocuments || []}
      />
      {files.length > 0 && (
        <>
          <Divider />
          <Stack gap={4}>
            <Text fw={600} size="sm">
              {t('Нові файли')}
            </Text>
            {files.map((file) => (
              <Group key={`${file.name}-${file.size}-${file.lastModified}`} gap="xs" justify="space-between" wrap="nowrap">
                <Text size="sm">{file.name}</Text>
                <Tooltip label={t('Видалити')}>
                  <ActionIcon
                    aria-label={t('Видалити')}
                    color="red"
                    disabled={isSaving}
                    size="sm"
                    variant="subtle"
                    onClick={() => onFilesChanged(files.filter((entry) => getLocalFileKey(entry) !== getLocalFileKey(file)))}
                  >
                    <Trash2 size={16} />
                  </ActionIcon>
                </Tooltip>
              </Group>
            ))}
          </Stack>
        </>
      )}
    </Stack>
  )
}

export function TransferTab({ model }: { model: AvailablePaymentTaskModel }) {
  const { t } = useI18n()
  const order = model.paidOrder

  return (
    <Stack gap="md">
      {order ? (
        <SimpleGrid cols={{ base: 1, md: 3 }}>
          <InfoCell label={t('Документ')} value={getTransferOrderTypeLabel(order, t)} />
          <InfoCell label={t('Номер')} value={displayValue(order.Number)} />
          <InfoCell label={t('Дата')} value={formatDateTime(order.FromDate)} />
          <InfoCell
            label={t('Сума')}
            mono
            value={`${formatAmount(order.Amount)} ${order.PaymentCurrencyRegister?.Currency?.Code || ''}`}
          />
          <InfoCell label={t('Рахунок')} value={displayValue(order.PaymentCurrencyRegister?.PaymentRegister?.Name)} />
          <InfoCell label={t('Оплатив')} value={displayValue(order.User?.LastName || order.User?.FullName || order.User?.Name)} />
        </SimpleGrid>
      ) : (
        <Text c="dimmed" size="sm">
          {t('Переказ ще не створено')}
        </Text>
      )}
      <Divider />
      <Stack gap={4}>
        <Text fw={600} size="sm">
          {t('Документи')}
        </Text>
        <DocumentsList documents={model.task.SupplyPaymentTaskDocuments || []} />
      </Stack>
    </Stack>
  )
}

export function InfoCell({ label, mono = false, value }: { label: string; mono?: boolean; value: ReactNode }) {
  return <DocumentDetailRow label={label} mono={mono} value={value} />
}

export function RedirectToSourceButton({
  model,
  onRedirectToSource,
}: {
  model: AvailablePaymentTaskModel
  onRedirectToSource: (model: AvailablePaymentTaskModel) => void
}) {
  const { t } = useI18n()
  const canNavigate = Boolean(getAvailablePaymentSourceRoute(model))
  const hasPolandOrder = !canNavigate && Boolean(model.supplyOrderNetUid)

  if (!canNavigate && !hasPolandOrder) {
    return null
  }

  if (hasPolandOrder) {
    return (
      <TableRowAction
        action="open"
        disabled
        hint={t('Перегляд замовлення з Польщі недоступний')}
        label={t('Перейти до замовлення')}
      />
    )
  }

  return (
    <TableRowAction
      action="open"
      label={t('Перейти до замовлення')}
      onClick={() => onRedirectToSource(model)}
    />
  )
}

function DocumentsList({
  documents,
}: {
  documents: AvailablePaymentDocument[]
}) {
  const { t } = useI18n()

  if (documents.length === 0) {
    return (
      <Badge className="app-role-pill is-gray" size="xs" variant="light">
        {t('Документи відсутні')}
      </Badge>
    )
  }

  return (
    <Stack gap={4}>
      {documents.map((document, index) => {
        const key = getDocumentKey(document, index)
        const label = document.FileName || document.Name || t('Документ')
        const url = getDocumentUrl(document)
        const isDeleted = Boolean(document.Deleted)
        const content = url && !isDeleted ? (
          <Anchor key={key} href={upgradeHttpToHttps(url)} rel="noreferrer" size="sm" target="_blank">
            {label}
          </Anchor>
        ) : (
          <Text key={key} c={isDeleted ? 'dimmed' : undefined} size="sm" td={isDeleted ? 'line-through' : undefined}>
            {label}
          </Text>
        )

        return content
      })}
    </Stack>
  )
}

export function TaskStatusBadge({ task }: { task: SupplyPaymentTask }) {
  const { t } = useI18n()

  if (task.TaskStatus === TaskStatusValue.Done) {
    return (
      <Badge className="app-role-pill is-green" size="xs" variant="light">
        {t('Виконано')}
      </Badge>
    )
  }

  if (task.TaskStatus === TaskStatusValue.PartiallyDone) {
    return (
      <Badge className="app-role-pill is-orange" size="xs" variant="light">
        {t('Оплачено частково')}
      </Badge>
    )
  }

  return (
    <Badge className="app-role-pill is-gray" size="xs" variant="light">
      {t('Не завершено')}
    </Badge>
  )
}
