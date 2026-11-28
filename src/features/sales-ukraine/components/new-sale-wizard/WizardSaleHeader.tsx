import { formatDebtAmount, getDebtBalanceLines } from '../../../sales-debtors/model/debtorCurrency'
import { DebtAgingInfo } from '../../../sales-debtors/components/DebtAgingInfo'
import { getKnownAgingDays, getMaximumKnownAgingDays } from '../../../sales-debtors/model/debtorAging'
import { ActionIcon, Badge, Box, Group, Paper, Popover, Stack, Text, Tooltip } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { ArrowLeftRight, Copy, FileText, Network, TriangleAlert, X } from 'lucide-react'
import { lazy, memo, Suspense, useEffect, useState } from 'react'
import { TableChip } from '../../../../shared/ui/TableChip'
import { useI18n } from '../../../../shared/i18n/useI18n'
import { PermissionKeys } from '../../../../shared/auth/permissionKeys'
import { usePermissions } from '../../../auth/usePermissions'
import type { SaleClientDebtTotal, SalesUkraineOrderItem, SalesUkraineSale } from '../../types'
import type { Client, ClientInDebt } from '../../../clients/types'
import { useWizardDebtRefreshVersion } from './newSaleWizardState'
import {
  getCachedSaleClientDebtTotal,
  getCachedWizardClientGroupedDebts,
  getCachedWizardHeaderClient,
} from './wizardClientContextCache'
import { getWizardClientDebtDays, getWizardClientDebtTotal } from './wizardClientStepModel'
import { WizardAgreementItem } from './WizardAgreementItem'
import { canReassignWizardSale } from './wizardReassignSaleModel'
import {
  getWizardClientStructure,
  getWizardClientStructureDebtTotal,
  type WizardClientStructureDebtTotal,
} from './wizardSaleHeaderApi'

const LazyWizardReassignSaleModal = lazy(() =>
  import('./WizardReassignSaleModal').then((module) => ({ default: module.WizardReassignSaleModal })),
)

const amountFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
const integerFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 })

// Reserved on every render (even with no client / while loading) so the panel keeps a constant
// height and the content below never jumps when a client appears or changes. Sized to hug a row
// of debt badges so the overdue blocks sit flush by height.
const WIZARD_HEADER_MIN_HEIGHT = 44

const SALE_LIFE_CYCLE_STATUS_NAMES: Record<number, string> = {
  0: 'Рахунок',
  1: 'Накладна',
  2: 'Накладна',
  3: 'Відправлено',
  4: 'Отримано',
  5: 'Очікування',
}

export const WizardSaleHeader = memo(function WizardSaleHeader({
  clientNetId,
  hideAgreementsAction = false,
  mode = 'strip',
  permissionFlow = 'create',
  reassignDisabled,
  sale,
  withVatAccounting,
  onReassignOpenChange,
  onSaleReassigned,
}: {
  clientNetId: string | null
  hideAgreementsAction?: boolean
  mode?: 'inline' | 'strip'
  permissionFlow?: 'create' | 'edit'
  reassignDisabled?: boolean
  sale: SalesUkraineSale | null
  withVatAccounting: boolean
  onReassignOpenChange?: (opened: boolean) => void
  onSaleReassigned?: (movedSale: SalesUkraineSale | null) => void
}) {
  if (!clientNetId) {
    return mode === 'inline' ? null : <WizardHeaderPlaceholder />
  }

  return (
    <WizardSaleHeaderContent
      key={clientNetId}
      clientNetId={clientNetId}
      hideAgreementsAction={hideAgreementsAction}
      mode={mode}
      permissionFlow={permissionFlow}
      reassignDisabled={reassignDisabled}
      sale={sale}
      withVatAccounting={withVatAccounting}
      onReassignOpenChange={onReassignOpenChange}
      onSaleReassigned={onSaleReassigned}
    />
  )
})

function WizardSaleHeaderContent({
  clientNetId,
  hideAgreementsAction,
  mode,
  permissionFlow,
  reassignDisabled,
  sale,
  withVatAccounting,
  onReassignOpenChange,
  onSaleReassigned,
}: {
  clientNetId: string
  hideAgreementsAction: boolean
  mode: 'inline' | 'strip'
  permissionFlow: 'create' | 'edit'
  reassignDisabled?: boolean
  sale: SalesUkraineSale | null
  withVatAccounting: boolean
  onReassignOpenChange?: (opened: boolean) => void
  onSaleReassigned?: (movedSale: SalesUkraineSale | null) => void
}) {
  const { t } = useI18n()
  const { can } = usePermissions()
  const canReassign = can(PermissionKeys.SalesUkraine.Sale.Reassign)
  const debtRefreshVersion = useWizardDebtRefreshVersion()
  const [client, setClient] = useState<Client | null>(null)
  const [debtTotal, setDebtTotal] = useState<SaleClientDebtTotal | null>(null)
  const [groupedDebts, setGroupedDebts] = useState<ClientInDebt[]>([])
  const [isStructureOpen, setStructureOpen] = useState(false)
  const [isReassignOpen, setReassignOpen] = useState(false)
  const [structureClients, setStructureClients] = useState<Client[]>([])
  const [structureDebtTotal, setStructureDebtTotal] = useState<WizardClientStructureDebtTotal | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load(id: string) {
      try {
        const nextClient = await getCachedWizardHeaderClient(id, permissionFlow)

        if (!cancelled) {
          setClient(nextClient)
        }
      } catch {
        if (!cancelled) {
          setClient(null)
        }
      }
    }

    void load(clientNetId)

    return () => {
      cancelled = true
    }
  }, [clientNetId, permissionFlow])

  useEffect(() => {
    let cancelled = false

    async function loadDebts(id: string) {
      try {
        const [nextDebt, nextGrouped] = await Promise.all([
          getCachedSaleClientDebtTotal(id, debtRefreshVersion),
          getCachedWizardClientGroupedDebts(id, debtRefreshVersion),
        ])

        if (!cancelled) {
          setDebtTotal(nextDebt)
          setGroupedDebts(nextGrouped)
        }
      } catch {
        if (!cancelled) {
          setDebtTotal(null)
          setGroupedDebts([])
        }
      }
    }

    void loadDebts(clientNetId)

    return () => {
      cancelled = true
    }
  }, [clientNetId, debtRefreshVersion])

  useEffect(() => {
    return () => {
      onReassignOpenChange?.(false)
    }
  }, [onReassignOpenChange])

  function setReassignOpened(next: boolean) {
    setReassignOpen(next)
    onReassignOpenChange?.(next)
  }

  async function toggleStructure() {
    const next = !isStructureOpen

    setStructureOpen(next)

    if (next && clientNetId) {
      try {
        const [clients, debt] = await Promise.all([
          getWizardClientStructure(clientNetId),
          getWizardClientStructureDebtTotal(clientNetId),
        ])

        setStructureClients(clients)
        setStructureDebtTotal(debt)
      } catch {
        setStructureClients([])
        setStructureDebtTotal(null)
      }
    }
  }

  async function copySaleData(currentSale: SalesUkraineSale) {
    const orderItems = Array.isArray(currentSale.Order?.OrderItems) ? currentSale.Order.OrderItems : []
    const header = ['#', t('Код товару'), t('Назва'), t('Кількість'), 'EUR', t('Сума')].join(' \t')
    const rows = orderItems.map((item, index) =>
      [
        index + 1,
        item.Product?.VendorCode ?? '',
        item.Product?.Name ?? '',
        item.Qty ?? '',
        getOrderItemPrice(item),
        item.TotalAmount ?? '',
      ].join(' \t'),
    )

    try {
      await navigator.clipboard.writeText([header, ...rows].join('\n'))
      notifications.show({ color: 'green', message: t('Всі товари було скопійовано до буферу') })
    } catch {
      notifications.show({ color: 'red', message: t('Не вдалося скопіювати товари') })
    }
  }

  if (!client) {
    return mode === 'inline' ? null : <WizardHeaderPlaceholder />
  }

  const clientAgreements = client.ClientAgreements ?? []
  const subClientCount = client.SubClients?.length ?? 0
  const currentBalance = Math.round(clientAgreements.reduce((sum, item) => sum + (item.CurrentAmount ?? 0), 0) * 100) / 100
  const hasCanonicalAging = debtTotal?.Aging !== undefined || groupedDebts.some((item) => item.Debt?.Aging !== undefined)
  const maxOverdueDays = debtTotal?.Aging !== undefined ? getKnownAgingDays(debtTotal.Aging)
    : hasCanonicalAging ? getMaximumKnownAgingDays(groupedDebts.map((item) => item.Debt?.Aging))
      : groupedDebts.reduce((max, item) => Math.max(max, getWizardClientDebtDays(item)), 0)
  const subClients = structureClients.filter((item) => item.IsSubClient)
  const tradePoints = structureClients.filter((item) => item.IsTradePoint)
  const showStructureWarning = Boolean(
    structureDebtTotal && ((structureDebtTotal.TotalLocal ?? 0) > 0 || (structureDebtTotal.TotalSubClientDebt ?? 0) > 0),
  )
  const debtBalanceLines = getDebtBalanceLines(debtTotal)
  const creditDebts = groupedDebts.filter((item) => (item.Debt?.CreditBalance ?? 0) > 0)
  const isInline = mode === 'inline'

  return (
    <Group
      align="center"
      gap="sm"
      className={isInline ? 'new-sale-wizard-inline-tools' : undefined}
      mb={isInline ? 0 : 8}
      mih={isInline ? undefined : WIZARD_HEADER_MIN_HEIGHT}
      pb={isInline ? 0 : 4}
      wrap="wrap"
      style={isInline ? undefined : { borderBottom: '1px solid var(--mantine-color-gray-3)' }}
    >
      {!isInline && (
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          {!client.IsSubClient && !client.IsTradePoint && client.RegionCode?.Value && (
            <Text c="dimmed" size="sm">
              {client.RegionCode.Value}
            </Text>
          )}
          <Text fw={700} truncate>
            {client.FullName}
          </Text>
        </Group>
      )}

      {!isInline && !hideAgreementsAction && subClientCount > 0 && clientAgreements.length > 0 && (
        <Popover position="bottom-start" shadow="md" width={500} withinPortal>
          <Popover.Target>
            <Tooltip label={t('Договори')} position="bottom">
              <ActionIcon aria-label={t('Договори')} color="gray" size="lg" variant="subtle">
                <FileText size={20} />
              </ActionIcon>
            </Tooltip>
          </Popover.Target>
          <Popover.Dropdown>
            <Text fw={600} mb="xs" size="sm">
              {t('Договори')}
            </Text>
            <Stack gap={8} mah={320} style={{ overflowY: 'auto' }}>
              {clientAgreements.map((item, index) => (
                <WizardAgreementItem key={String(item.NetUid || item.Id || index)} clientAgreement={item} />
              ))}
            </Stack>
          </Popover.Dropdown>
        </Popover>
      )}

      {!isInline && subClientCount > 0 && (
        <Popover opened={isStructureOpen} position="bottom-start" shadow="md" width={440} withinPortal onChange={setStructureOpen}>
          <Popover.Target>
            <Tooltip label={t('Структура клієнта')} position="bottom">
              <ActionIcon
                aria-label={t('Структура клієнта')}
                color={isStructureOpen ? 'orange' : 'gray'}
                size="lg"
                variant={isStructureOpen ? 'light' : 'subtle'}
                onClick={() => void toggleStructure()}
              >
                <Network size={20} />
              </ActionIcon>
            </Tooltip>
          </Popover.Target>
          <Popover.Dropdown>
            <Group justify="space-between" mb="xs">
              <Text fw={600} size="sm">
                {t('Структура клієнта')}
              </Text>
              <ActionIcon aria-label={t('Закрити')} color="gray" size="sm" variant="subtle" onClick={() => setStructureOpen(false)}>
                <X size={16} />
              </ActionIcon>
            </Group>
            <Stack gap="sm" mah={360} style={{ overflowY: 'auto' }}>
              {subClients.length > 0 && (
                <Box>
                  <Text c="dimmed" fw={600} mb={4} size="xs">
                    {t('Суб-клієнти')}
                  </Text>
                  <Stack gap="xs">
                    {subClients.map((item, index) => (
                      <WizardStructureClientItem key={String(item.NetUid || item.Id || index)} client={item} />
                    ))}
                  </Stack>
                </Box>
              )}
              {tradePoints.length > 0 && (
                <Box>
                  <Text c="dimmed" fw={600} mb={4} size="xs">
                    {t('Торгові точки')}
                  </Text>
                  <Stack gap="xs">
                    {tradePoints.map((item, index) => (
                      <WizardStructureClientItem key={String(item.NetUid || item.Id || index)} client={item} />
                    ))}
                  </Stack>
                </Box>
              )}
            </Stack>
            {structureDebtTotal && ((structureDebtTotal.TotalEuro ?? 0) > 0 || (structureDebtTotal.TotalLocal ?? 0) > 0 || showStructureWarning) && (
              <Group gap="md" mt="sm" pt="xs" style={{ borderTop: '1px solid var(--mantine-color-gray-3)' }}>
                {(structureDebtTotal.TotalEuro ?? 0) > 0 && (
                  <Text className="app-money" fw={600} size="sm">
                    {amountFormatter.format(structureDebtTotal.TotalEuro ?? 0)}{' '}
                    <Text className="app-money-meta" span c="dimmed" size="xs">
                      EUR
                    </Text>
                  </Text>
                )}
                {(structureDebtTotal.TotalLocal ?? 0) > 0 && (
                  <Text className="app-money" fw={600} size="sm">
                    {amountFormatter.format(structureDebtTotal.TotalLocal ?? 0)}{' '}
                    <Text className="app-money-meta" span c="dimmed" size="xs">
                      {t('Локальні валюти')}
                    </Text>
                  </Text>
                )}
                {showStructureWarning && <TriangleAlert color="var(--mantine-color-orange-6)" size={18} />}
              </Group>
            )}
          </Popover.Dropdown>
        </Popover>
      )}

      {canReassign && onSaleReassigned && canReassignWizardSale(client, sale) && (
        <Tooltip label={t('Переміщення продажі')} position="bottom">
          <ActionIcon
            aria-label={t('Переміщення продажі')}
            color="gray"
            disabled={reassignDisabled}
            size="lg"
            variant="subtle"
            onClick={() => setReassignOpened(true)}
          >
            <ArrowLeftRight size={20} />
          </ActionIcon>
        </Tooltip>
      )}

      <Group className="new-sale-wizard-header-balances" gap="xs" wrap="wrap">
        {(client.Id ?? 0) > 0 && groupedDebts.length === 0 && (
          <WizardHeaderBadge
            color="green"
            items={[{ unit: 'EUR', value: amountFormatter.format(currentBalance) }]}
            label={t('Поточний баланс')}
          />
        )}
        {groupedDebts.length > 0 && (
          <WizardHeaderBadge
            color="red"
            items={groupedDebts.map((item) => ({
              unit: item.Agreement?.Currency?.Code ?? '',
              value: amountFormatter.format(getWizardClientDebtTotal(item)),
            }))}
            label={t('Борг за договорами')}
          />
        )}
        {(hasCanonicalAging || (groupedDebts.length > 0 && (maxOverdueDays ?? 0) > 0)) && (
          <WizardHeaderBadge color={(maxOverdueDays ?? 0) > 0 ? 'red' : 'gray'} items={[{ unit: t('Днів'), value: maxOverdueDays === null ? t('Не визначено') : integerFormatter.format(maxOverdueDays) }]} label={t(hasCanonicalAging ? 'Макс. відоме прострочення' : 'прострочено')} />
        )}
        <DebtAgingInfo aging={debtTotal?.Aging} currencies={debtTotal?.Currencies} />
        {creditDebts.length > 0 ? (
          <WizardHeaderBadge
            color="gray"
            items={creditDebts.map((item) => ({ unit: item.Agreement?.Currency?.Code || t('Локальні валюти'), value: amountFormatter.format(item.Debt?.CreditBalance ?? 0) }))}
            label={t('Кредитовий залишок за договорами')}
          />
        ) : null}
        {debtBalanceLines.map((line) => (
          <WizardHeaderBadge
            key={`${line.label}-${line.currencyCode}`}
            color={line.label.startsWith('Кредитовий') ? 'gray' : 'red'}
            items={[{ unit: line.currencyCode || t('Локальні валюти'), value: formatDebtAmount(line.value, amountFormatter.format, t('Не визначено')) }]}
            label={t(line.label)}
          />
        ))}
      </Group>

      {sale && (
        <Group gap={8} ml="auto" wrap="nowrap">
          <Tooltip label={t('Копіювати товари')} position="bottom">
            <ActionIcon aria-label={t('Копіювати товари')} color="gray" size="lg" variant="subtle" onClick={() => void copySaleData(sale)}>
              <Copy size={18} />
            </ActionIcon>
          </Tooltip>
          {/* Lifecycle as the main-grid chip + mono uppercase invoice number */}
          <Badge className="app-role-pill" size="sm" variant="light">
            {`${withVatAccounting ? `(${t('ПДВ')}) ` : ''}${getSaleLifeCycleStatusName(sale)}`.trim()}
          </Badge>
          <Text fw={600} size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
            {sale.SaleNumber?.Value ?? ''}
          </Text>
        </Group>
      )}

      {canReassign && onSaleReassigned && sale && isReassignOpen ? (
        <Suspense fallback={null}>
          <LazyWizardReassignSaleModal
            client={client}
            opened={isReassignOpen}
            permissionFlow={permissionFlow}
            sale={sale}
            onClose={() => setReassignOpened(false)}
            onReassigned={(movedSale) => {
              setReassignOpened(false)
              onSaleReassigned(movedSale)
            }}
          />
        </Suspense>
      ) : null}
    </Group>
  )
}

// Empty header strip that reserves the exact filled-header height (with the same bottom border)
// so the layout below stays put whether or not a client is selected/loaded.
function WizardHeaderPlaceholder() {
  return <Box mb={8} mih={WIZARD_HEADER_MIN_HEIGHT} pb={4} style={{ borderBottom: '1px solid var(--mantine-color-gray-3)' }} />
}

function WizardHeaderBadge({
  color,
  items,
  label,
}: {
  color: 'green' | 'red' | 'gray'
  items: { unit: string; value: string }[]
  label: string
}) {
  return (
    <Paper className={`new-sale-wizard-header-badge is-${color}`} radius="md" withBorder>
      <Group className="new-sale-wizard-header-badge__values" gap="sm">
        {items.map((item, index) => (
          <Group className="new-sale-wizard-header-badge__value" gap={4} key={`${item.unit}-${index}`} wrap="nowrap">
            <Text c={color} fw={600} size="sm">
              {item.value}
            </Text>
            {/^[A-Z]{3}$/.test(item.unit) ? <TableChip tone="source" value={item.unit} /> : (
              <Text className="new-sale-wizard-header-badge__unit">{item.unit}</Text>
            )}
          </Group>
        ))}
      </Group>
      <Text className="new-sale-wizard-header-badge__label">{label}</Text>
    </Paper>
  )
}

function WizardStructureClientItem({ client }: { client: Client }) {
  const agreements = client.ClientAgreements ?? []

  return (
    <Box>
      <Text fw={600} size="sm">
        {client.FullName}
      </Text>
      {agreements.length > 0 && (
        <Stack gap={4} mt={4}>
          {agreements.map((item, index) => (
            <WizardAgreementItem key={String(item.NetUid || item.Id || index)} clientAgreement={item} />
          ))}
        </Stack>
      )}
    </Box>
  )
}

function getSaleLifeCycleStatusName(sale: SalesUkraineSale): string {
  const type = Number(sale.BaseLifeCycleStatus?.SaleLifeCycleType)

  return Number.isFinite(type) ? (SALE_LIFE_CYCLE_STATUS_NAMES[type] ?? '') : ''
}

function getOrderItemPrice(item: SalesUkraineOrderItem): number | string {
  const currentPrice = (item.Product as { CurrentPrice?: number } | undefined)?.CurrentPrice

  if (typeof currentPrice === 'number' && Number.isFinite(currentPrice)) {
    return currentPrice
  }

  return item.PricePerItem ?? ''
}
