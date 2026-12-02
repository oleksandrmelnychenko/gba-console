import { Alert, Badge, Button, Card, Group, Select, Stack, Tabs, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CircleAlert, RefreshCw, Repeat2, X } from 'lucide-react'
import { useMemo } from 'react'
import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { cancelPaymentAccountExchange, cancelPaymentAccountTransfer } from '../api/paymentAccountsApi'
import { PAYMENT_BALANCE_SOURCE_NOTE } from '../balanceSource'
import { exchangeRowId } from '../exchangePresentation'
import { getTransferCancelUnavailableReason } from '../transferCancelPolicy'
import type {
  PaymentAccount,
  PaymentCurrencyRegister,
  PaymentRegisterCurrencyExchange,
  PaymentRegisterTransfer,
} from '../types'
import {
  formatDate,
  formatMoney,
  getActivityColumnMinWidth,
  getActivityColumnWidth,
  getCurrencyLabel,
  getCurrencyRegisterOptions,
  getEntityValue,
  getExchangeColumns,
  getIncomeColumns,
  getOutcomeColumns,
  getTransferColumns,
  hasSkippedCurrencyCode,
  renderCurrencyValue,
} from './paymentAccountActivityHelpers'
import type { ActivityColumn, PaymentAccountActivityState, PaymentAccountActivityTab } from './paymentAccountFormTypes'
import { PaymentAccountExchangeModal } from './PaymentAccountExchangeModal'
import { PaymentAccountTransferModal } from './PaymentAccountTransferModal'

export function PaymentAccountActivityPanel({
  account,
  activeTab,
  canCancelExchange,
  canCancelTransfer,
  canCreateExchange,
  canCreateTransfer,
  from,
  isLoadingAccount,
  selectedCurrencyRegister,
  state,
  to,
  onActiveTabChange,
  onFromChange,
  onOpenIncome,
  onOpenOutgoing,
  onMutationComplete,
  onRefresh,
  onSelectedCurrencyChange,
  onToChange,
}: {
  account: PaymentAccount
  activeTab: PaymentAccountActivityTab
  canCancelExchange: boolean
  canCancelTransfer: boolean
  canCreateExchange: boolean
  canCreateTransfer: boolean
  from: string
  isLoadingAccount: boolean
  selectedCurrencyRegister: PaymentCurrencyRegister | null
  state: PaymentAccountActivityState
  to: string
  onActiveTabChange: (tab: PaymentAccountActivityTab) => void
  onFromChange: (value: string) => void
  onOpenIncome: () => void
  onOpenOutgoing: () => void
  onMutationComplete: () => Promise<void>
  onRefresh: () => void
  onSelectedCurrencyChange: (value: string) => void
  onToChange: (value: string) => void
}) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const currencyOptions = getCurrencyRegisterOptions(account.PaymentCurrencyRegisters || [])
  const [transferModalOpened, setTransferModalOpened] = useValueState(false)
  const [exchangeModalOpened, setExchangeModalOpened] = useValueState(false)
  const [cancelTransfer, setCancelTransfer] = useValueState<PaymentRegisterTransfer | null>(null)
  const [cancelExchange, setCancelExchange] = useValueState<PaymentRegisterCurrencyExchange | null>(null)
  const [isMutating, setMutating] = useValueState(false)

  async function handleCancelTransfer() {
    return runActionOnce('handleCancelTransfer', async () => {
      if (!canCancelTransfer || !cancelTransfer) {
        return
      }

      const cancelUnavailableReason = getTransferCancelUnavailableReason(cancelTransfer, t)
      if (cancelUnavailableReason || !cancelTransfer.NetUid) {
        notifications.show({
          color: 'red',
          message: cancelUnavailableReason || t('Документ недоступний для скасування'),
        })
        return
      }

      setMutating(true)

      try {
        const result = await cancelPaymentAccountTransfer(cancelTransfer.NetUid)
        if (!result || result.IsSuccess === false) {
          notifications.show({
            color: 'red',
            message: t('Не вдалося скасувати переказ'),
          })
          return
        }

        notifications.show({ color: 'green', message: t('Переказ скасовано') })
        setCancelTransfer(null)
        await onMutationComplete()
      } catch (cancelError) {
        notifications.show({
          color: 'red',
          message: cancelError instanceof Error ? cancelError.message : t('Не вдалося скасувати переказ'),
        })
      } finally {
        setMutating(false)
      }
    })
  }

  async function handleCancelExchange() {
    return runActionOnce('handleCancelExchange', async () => {
      if (!canCancelExchange || !cancelExchange) {
        return
      }

      const cancelUnavailableReason = getTransferCancelUnavailableReason(cancelExchange, t)
      if (cancelUnavailableReason || !cancelExchange.NetUid) {
        notifications.show({
          color: 'red',
          message: cancelUnavailableReason || t('Документ недоступний для скасування'),
        })
        return
      }

      setMutating(true)

      try {
        const result = await cancelPaymentAccountExchange(cancelExchange.NetUid)
        if (!result || result.IsSuccess === false) {
          notifications.show({
            color: 'red',
            message: t('Не вдалося скасувати обмін валют'),
          })
          return
        }

        notifications.show({ color: 'green', message: t('Обмін валют скасовано') })
        setCancelExchange(null)
        await onMutationComplete()
      } catch (cancelError) {
        notifications.show({
          color: 'red',
          message: cancelError instanceof Error ? cancelError.message : t('Не вдалося скасувати обмін валют'),
        })
      } finally {
        setMutating(false)
      }
    })
  }

  const accountTransferColumns = useMemo(
    () => getTransferColumns(account, t, canCancelTransfer ? setCancelTransfer : undefined),
    [account, canCancelTransfer, setCancelTransfer, t],
  )
  const accountExchangeColumns = useMemo(
    () => getExchangeColumns(t, canCancelExchange ? setCancelExchange : undefined),
    [canCancelExchange, setCancelExchange, t],
  )

  return (
    <>
      <Card className="app-section-card payment-account-activity" withBorder radius="md">
        <Stack gap="md">
          <Group className="payment-account-section-heading" gap="xs">
            <Text className="app-section-title" fw={600}>{t('Операції')}</Text>
            <Badge color="gray" variant="light">
              {formatDate(from)} - {formatDate(to)}
            </Badge>
          </Group>

          <Group align="end" className="app-filter-bar payment-account-activity__toolbar" justify="space-between" wrap="wrap">
            <Group align="end" className="payment-account-activity__dates" gap="sm" wrap="nowrap">
              <AppDateInput maw={170} label={t('З')} type="date" value={from} w={150} onChange={(event) => onFromChange(event.currentTarget.value)} />
              <AppDateInput maw={170} label={t('По')} type="date" value={to} w={150} onChange={(event) => onToChange(event.currentTarget.value)} />
            </Group>
            <Group className="payment-account-activity__actions" gap="xs">
              <Button disabled={!account.NetUid} leftSection={<ArrowDownLeft size={16} />} size="xs" variant="default" onClick={onOpenIncome}>
                {t('Прихід')}
              </Button>
              <Button disabled={!account.NetUid} leftSection={<ArrowUpRight size={16} />} size="xs" variant="default" onClick={onOpenOutgoing}>
                {t('Розхід')}
              </Button>
              {canCreateTransfer && (
                <Button
                  disabled={!account.NetUid || isLoadingAccount}
                  leftSection={<ArrowLeftRight size={16} />}
                  size="xs"
                  type="button"
                  variant="default"
                  onClick={() => {
                    setTransferModalOpened(true)
                    onActiveTabChange('transfers')
                  }}
                >
                  {t('Переказ')}
                </Button>
              )}
              {canCreateExchange && (
                <Button
                  disabled={!account.NetUid || isLoadingAccount}
                  leftSection={<Repeat2 size={16} />}
                  size="xs"
                  type="button"
                  variant="default"
                  onClick={() => {
                    setExchangeModalOpened(true)
                    onActiveTabChange('exchanges')
                  }}
                >
                  {t('Обмін')}
                </Button>
              )}
              <Button
                disabled={isLoadingAccount}
                leftSection={<RefreshCw size={16} />}
                loading={state.isLoading}
                size="xs"
                type="button"
                variant="default"
                onClick={onRefresh}
              >
                {t('Оновити')}
              </Button>
            </Group>
          </Group>

          {state.error && (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              {state.error}
            </Alert>
          )}

          <Tabs
            className="app-drawer-tabs"
            keepMounted={false}
            value={activeTab}
            onChange={(value) => value && onActiveTabChange(value as PaymentAccountActivityTab)}
          >
            <Tabs.List>
              <Tabs.Tab value="balances">{t('Залишки')}</Tabs.Tab>
              <Tabs.Tab value="transfers">{t('Перекази')}</Tabs.Tab>
              <Tabs.Tab value="exchanges">{t('Обмін валют')}</Tabs.Tab>
              <Tabs.Tab value="currency">{t('Рух валюти')}</Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="balances" pt="md">
              <PaymentAccountBalancesView account={account} />
            </Tabs.Panel>

            <Tabs.Panel value="transfers" pt="md">
              <ActivityTable
                columns={accountTransferColumns}
                emptyText={t('Перекази відсутні')}
                getRowKey={(item, index) => getEntityValue(item) || `transfer-${index}`}
                isLoading={state.isLoading}
                rows={state.transfers}
                tableId="payment-account-edit-transfers"
              />
            </Tabs.Panel>

            <Tabs.Panel value="exchanges" pt="md">
              <ActivityTable
                columns={accountExchangeColumns}
                emptyText={t('Обмін валют відсутній')}
                getRowKey={exchangeRowId}
                isLoading={state.isLoading}
                rows={state.exchanges}
                tableId="payment-account-edit-exchanges"
              />
            </Tabs.Panel>

            <Tabs.Panel value="currency" pt="md">
              <Stack gap="md">
                <Select
                  maw={140}
                  data={currencyOptions}
                  label={t('Валюта')}
                  value={selectedCurrencyRegister ? getEntityValue(selectedCurrencyRegister) : null}
                  w={{ base: '100%', sm: 280 }}
                  onChange={(value) => onSelectedCurrencyChange(value || '')}
                />
                <PaymentCurrencyActivityView
                  activity={state.currencyActivity}
                  isLoading={state.isLoading}
                  onCancelExchange={canCancelExchange ? setCancelExchange : undefined}
                  onCancelTransfer={canCancelTransfer ? setCancelTransfer : undefined}
                />
              </Stack>
            </Tabs.Panel>
          </Tabs>
        </Stack>
      </Card>

      <PaymentAccountTransferModal
        account={account}
        canCreate={canCreateTransfer}
        opened={canCreateTransfer && transferModalOpened}
        onClose={() => setTransferModalOpened(false)}
        onMutationComplete={onMutationComplete}
      />
      <PaymentAccountExchangeModal
        account={account}
        canCreate={canCreateExchange}
        opened={canCreateExchange && exchangeModalOpened}
        onClose={() => setExchangeModalOpened(false)}
        onMutationComplete={onMutationComplete}
      />
      <CancelActivityModal
        isLoading={isMutating}
        opened={canCancelTransfer && Boolean(cancelTransfer)}
        title={t('Скасувати переказ')}
        onClose={() => setCancelTransfer(null)}
        onConfirm={handleCancelTransfer}
      />
      <CancelActivityModal
        isLoading={isMutating}
        opened={canCancelExchange && Boolean(cancelExchange)}
        title={t('Скасувати обмін валют')}
        onClose={() => setCancelExchange(null)}
        onConfirm={handleCancelExchange}
      />
    </>
  )
}

function CancelActivityModal({
  isLoading,
  opened,
  title,
  onClose,
  onConfirm,
}: {
  isLoading: boolean
  opened: boolean
  title: string
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useI18n()

  return (
    <AppModal className="app-compact-form" centered opened={opened} title={title} onClose={onClose}>
      <Stack gap="md">
        <Text>{t('Скасувати операцію?')}</Text>
        <AppModalFooter>
          <Button color="gray" disabled={isLoading} type="button" variant="default" onClick={onClose}>
            {t('Ні')}
          </Button>
          <Button color="red" leftSection={<X size={16} />} loading={isLoading} type="button" onClick={onConfirm}>
            {t('Так, скасувати')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function PaymentAccountBalancesView({ account }: { account: PaymentAccount }) {
  const { t } = useI18n()
  const registers = useMemo(
    () => (account.PaymentCurrencyRegisters || []).filter((register) => !hasSkippedCurrencyCode(register)),
    [account.PaymentCurrencyRegisters],
  )
  const balanceColumns = useMemo<ActivityColumn<PaymentCurrencyRegister>[]>(
    () => [
      {
        key: 'currency',
        header: t('Валюта'),
        fill: true,
        minWidth: 180,
        cell: (register) => renderCurrencyValue(getCurrencyLabel(register)),
      },
      {
        key: 'amount',
        header: t('Сума'),
        align: 'right',
        width: 180,
        minWidth: 140,
        cell: (register) => formatMoney(register.Amount),
      },
    ],
    [t],
  )

  return (
    <Stack gap={0}>
      <ActivityTable
        columns={balanceColumns}
        emptyText={t('Валюти відсутні')}
        getRowKey={(item, index) => getEntityValue(item) || `currency-${index}`}
        rows={registers}
        tableId="payment-account-edit-balances"
      />
    </Stack>
  )
}

export function PaymentCurrencyActivityView({
  activity,
  isLoading,
  onCancelExchange,
  onCancelTransfer,
}: {
  activity: PaymentCurrencyRegister | null
  isLoading: boolean
  onCancelExchange?: (exchange: PaymentRegisterCurrencyExchange) => void
  onCancelTransfer?: (transfer: PaymentRegisterTransfer) => void
}) {
  const { t } = useI18n()
  const incomeOrders = activity?.PaymentRegister?.IncomePaymentOrders || activity?.IncomePaymentOrders || []
  const outcomeOrders = activity?.OutcomePaymentOrders || activity?.PaymentRegister?.OutcomePaymentOrders || []
  const transferColumns = useMemo(
    () => getTransferColumns(activity?.PaymentRegister || null, t, onCancelTransfer),
    [activity?.PaymentRegister, onCancelTransfer, t],
  )
  const incomeColumns = useMemo(() => getIncomeColumns(t), [t])
  const outcomeColumns = useMemo(() => getOutcomeColumns(t), [t])
  const exchangeColumns = useMemo(
    () => getExchangeColumns(t, onCancelExchange),
    [onCancelExchange, t],
  )

  return (
    <Stack gap="md">
      <Text size="xs" c="dimmed">{t(PAYMENT_BALANCE_SOURCE_NOTE)}</Text>
      <ActivityTable
        columns={transferColumns}
        emptyText={t('Перекази відсутні')}
        getRowKey={(item, index) => getEntityValue(item) || `currency-transfer-${index}`}
        isLoading={isLoading}
        rows={activity?.PaymentRegisterTransfers || []}
        tableId="payment-account-edit-currency-transfers"
        title={t('Перекази')}
      />
      <ActivityTable
        columns={incomeColumns}
        emptyText={t('Прихід відсутній')}
        getRowKey={(item, index) => getEntityValue(item) || `income-${index}`}
        isLoading={isLoading}
        rows={incomeOrders}
        tableId="payment-account-edit-currency-income"
        title={t('Прихід')}
      />
      <ActivityTable
        columns={outcomeColumns}
        emptyText={t('Розхід відсутній')}
        getRowKey={(item, index) => getEntityValue(item) || `outcome-${index}`}
        isLoading={isLoading}
        rows={outcomeOrders}
        tableId="payment-account-edit-currency-outcome"
        title={t('Розхід')}
      />
      <ActivityTable
        columns={exchangeColumns}
        emptyText={t('Обмін валют відсутній')}
        getRowKey={exchangeRowId}
        isLoading={isLoading}
        rows={activity?.PaymentRegisterCurrencyExchanges || []}
        tableId="payment-account-edit-currency-exchanges"
        title={t('Обмін валют')}
      />
    </Stack>
  )
}

function ActivityTable<T>({
  columns,
  emptyText,
  getRowKey,
  isLoading = false,
  rows,
  tableId,
  title,
}: {
  columns: ActivityColumn<T>[]
  emptyText: string
  getRowKey: (item: T, index: number) => string
  isLoading?: boolean
  rows: T[]
  tableId: string
  title?: string
}) {
  const dataTableColumns = useMemo<DataTableColumn<T>[]>(
    () =>
      columns.map((column) => ({
        id: column.key,
        header: column.header,
        accessor: (row) => column.cell(row),
        cell: column.cell,
        align: column.align,
        fill: column.fill,
        maxWidth: column.maxWidth,
        minWidth: column.minWidth ?? getActivityColumnMinWidth(column.key),
        rowActions: column.rowActions,
        width: column.width ?? getActivityColumnWidth(column.key),
        enableSorting:
          column.enableSorting ??
          (!column.rowActions && column.key !== 'status' && column.key !== 'selected'),
      })),
    [columns],
  )
  const defaultLayout = useMemo<DataTableDefaultLayout>(
    () => ({
      columnPinning: columns.some((column) => column.rowActions)
        ? { right: columns.filter((column) => column.rowActions).map((column) => column.key) }
        : undefined,
      density: 'compact',
    }),
    [columns],
  )
  const minWidth = useMemo(
    () =>
      Math.max(
        560,
        columns.reduce(
          (total, column) => total + (column.width ?? getActivityColumnWidth(column.key)),
          0,
        ),
      ),
    [columns],
  )

  return (
    <Stack className="payment-account-activity-table" gap={8}>
      {title && <Text className="payment-account-activity-table__title">{title}</Text>}
      <DataTable
        columns={dataTableColumns}
        data={rows}
        defaultLayout={defaultLayout}
        emptyText={emptyText}
        getRowId={getRowKey}
        isLoading={isLoading}
        layoutVersion="payment-account-edit-activity-2"
        maxHeight={360}
        minWidth={minWidth}
        showLayoutControls={false}
        showDensityToggle={false}
        tableId={tableId}
      />
    </Stack>
  )
}
