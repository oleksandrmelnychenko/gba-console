import { Button, Stack, Text } from '@mantine/core'
import { Eye, FileText, ListChecks, PackageCheck, PackageOpen, Receipt, ReceiptText, Route } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal } from '../../../shared/ui/AppModal'
import { TableChip } from '../../../shared/ui/TableChip'
import { DirectOrderProductIncomeStatus } from './DirectOrderProductIncomeStatus'
import { canOpenDirectProductIncomeFromCopy, canOpenDirectProductIncomeFromRow } from '../directOrderActions'
import { getDirectOrderStorageCopies, type DirectOrderStorageCopy } from '../directOrderStorageCopies'
import { hasSupplyProForm } from '../proFormHelpers'
import type { SupplyUkraineOrderRow } from '../types'
import { getOfficialCostsActionLabel, type OrderActionsPermissions } from '../utils/supplyUkraineOrdersHelpers'

export function OrderActionsModal({
  permissions,
  row,
  onClose,
  onOpenOfficialCosts,
  onNavigate,
}: {
  permissions: OrderActionsPermissions
  row: SupplyUkraineOrderRow | null
  onClose: () => void
  onOpenOfficialCosts: (row: SupplyUkraineOrderRow) => void
  onNavigate: (path: string) => void
}) {
  const { t } = useI18n()
  const {
    canOpenDirectInvoices,
    canOpenDirectLogistics,
    canOpenDirectProductIncome,
    canOpenDirectSpecifications,
    canOpenToUkraineOfficialCosts,
    canOpenToUkrainePlacement,
    canOpenToUkraineProtocols,
    canOpenToUkraineView,
  } = permissions
  const directHasProForma = hasSupplyProForm(row?.directOrder)
  const directCopies: DirectOrderStorageCopy[] = row?.kind === 'direct' ? getDirectOrderStorageCopies(row.directOrder) : []

  return (
    <AppModal
      centered
      className="supply-order-actions-modal"
      size={496}
      opened={Boolean(row)}
      title={(
        <span className="supply-order-actions-title">
          <TableChip tone="document" value={row?.number || row?.netUid || '-'} />
          {row?.supplier && <span className="supply-order-actions-title__supplier">{row.supplier}</span>}
        </span>
      )}
      onClose={onClose}
    >
      {row && (
        <Stack className="app-modal-actions" gap="xs">
          {row.kind === 'direct' && directCopies.length < 2 && row.netUid && (
            <DirectOrderProductIncomeStatus key={`direct:${row.netUid}`} compact orderNetId={row.netUid} />
          )}

          {row.kind === 'toUkraine' && row.netUid && (
            <DirectOrderProductIncomeStatus
              key={`toUkraine:${row.netUid}`}
              compact
              orderNetId={row.netUid}
              source="toUkraine"
            />
          )}

          {row.kind === 'toUkraine' && canOpenToUkrainePlacement && row.netUid && (
            <OrderActionButton
              icon={<PackageCheck size={20} color="var(--mantine-color-gray-7)" />}
              label={t('Оприходування')}
              onClick={() => onNavigate(`/orders/ukraine/placement/${row.netUid}`)}
            />
          )}

          {row.kind === 'toUkraine' && canOpenToUkrainePlacement && row.netUid && (
            <OrderActionButton
              icon={<PackageOpen size={20} color="var(--mantine-color-gray-7)" />}
              label={t('Документ оприходування')}
              onClick={() => onNavigate(`/orders/ukraine/${row.netUid}/product-income`)}
            />
          )}

          {row.kind === 'toUkraine' && canOpenToUkraineView && row.netUid && (
            <OrderActionButton
              icon={<Eye size={20} color="var(--mantine-color-gray-7)" />}
              label={t('Огляд')}
              onClick={() => onNavigate(`/orders/ukraine/view/${row.netUid}`)}
            />
          )}

          {row.kind === 'toUkraine' && canOpenToUkraineProtocols && row.netUid && (
            <OrderActionButton
              icon={<ReceiptText size={20} color="var(--mantine-color-gray-7)" />}
              label={t('Протоколи оплат')}
              onClick={() => onNavigate(`/orders/ukraine/protocols/${row.netUid}`)}
            />
          )}

          {row.kind === 'toUkraine' && canOpenToUkraineOfficialCosts && row.order && (
            <OrderActionButton
              icon={<Receipt size={20} color="var(--mantine-color-gray-7)" />}
              label={getOfficialCostsActionLabel(row.order, t)}
              onClick={() => onOpenOfficialCosts(row)}
            />
          )}

          {row.kind === 'direct' && directCopies.length < 2 && row.netUid && (
            <DirectOrderActionButtons
              canOpenLogistics={canOpenDirectLogistics}
              canOpenInvoices={canOpenDirectInvoices}
              canOpenProductIncome={canOpenDirectProductIncomeFromRow(row, canOpenDirectProductIncome)}
              canOpenSpecifications={canOpenDirectSpecifications && directHasProForma}
              netUid={row.netUid}
              onNavigate={onNavigate}
            />
          )}

          {row.kind === 'direct' && directCopies.length > 1 && directCopies.map((copy) => (
            <Stack key={copy.netUid} className="supply-order-actions-storage" gap={4}>
              <Text className="supply-order-actions-storage__title" fw={600} size="sm">
                {t('Склад')}: {copy.storage || '-'}
              </Text>
              <DirectOrderProductIncomeStatus key={`direct:${copy.netUid}`} compact orderNetId={copy.netUid} />
              <DirectOrderActionButtons
                canOpenLogistics={canOpenDirectLogistics}
                canOpenInvoices={canOpenDirectInvoices}
                canOpenProductIncome={canOpenDirectProductIncomeFromCopy(row, copy, canOpenDirectProductIncome)}
                canOpenSpecifications={canOpenDirectSpecifications && directHasProForma}
                netUid={copy.netUid}
                onNavigate={onNavigate}
              />
            </Stack>
          ))}
        </Stack>
      )}
    </AppModal>
  )
}

function DirectOrderActionButtons({
  canOpenInvoices,
  canOpenLogistics,
  canOpenProductIncome,
  canOpenSpecifications,
  netUid,
  onNavigate,
}: {
  canOpenInvoices: boolean
  canOpenLogistics: boolean
  canOpenProductIncome: boolean
  canOpenSpecifications: boolean
  netUid: string
  onNavigate: (path: string) => void
}) {
  const { t } = useI18n()

  return (
    <>
      {canOpenLogistics && (
        <OrderActionButton
          icon={<Route size={20} color="var(--mantine-color-gray-7)" />}
          label={t('Логістика')}
          onClick={() => onNavigate(`/orders/ukraine/all/edit/${netUid}`)}
        />
      )}

      {canOpenInvoices && (
        <OrderActionButton
          icon={<FileText size={20} color="var(--mantine-color-gray-7)" />}
          label={t('Товари')}
          onClick={() => onNavigate(`/orders/ukraine/all/edit/${netUid}/supply-invoices`)}
        />
      )}

      {canOpenSpecifications && (
        <OrderActionButton
          icon={<ListChecks size={20} color="var(--mantine-color-gray-7)" />}
          label={t('Специфікації')}
          onClick={() => onNavigate(`/orders/ukraine/all/edit/${netUid}/specifications`)}
        />
      )}

      {canOpenProductIncome && (
        <OrderActionButton
          icon={<PackageCheck size={20} color="var(--mantine-color-gray-7)" />}
          label={t('Оприходування')}
          onClick={() => onNavigate(`/orders/ukraine/all/edit/${netUid}/product-income`)}
        />
      )}
    </>
  )
}

/* Row-actions popup entry per docs/ui-patterns.md §7.1. */
function OrderActionButton({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <Button
      fullWidth
      justify="flex-start"
      color="dark"
      size="md"
      leftSection={<span className="app-action-icon">{icon}</span>}
      variant="subtle"
      onClick={onClick}
    >
      {label}
    </Button>
  )
}
