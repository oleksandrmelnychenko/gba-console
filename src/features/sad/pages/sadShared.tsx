import {
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Group,
  Loader,
  SimpleGrid,
  Stack,
  Text,
} from '@mantine/core'
import { ArrowRight, Banknote, Eye, SquarePen } from 'lucide-react'
import { lazy, Suspense, useMemo, type ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal } from '../../../shared/ui/AppModal'
import type { Sad, SadPrintDocument } from '../types'
import {
  createDownloadDocumentLinks,
  formatNumber,
  formatQty,
  getSadEditPath,
  SAD_LIST_TABLE_CELL_MONO_STYLE,
  SAD_LIST_TABLE_CELL_STYLE,
} from './sadHelpers'

const LazyDocumentExportModal = lazy(() =>
  import('../../../shared/ui/document-export-modal/DocumentExportModal').then((module) => ({
    default: module.DocumentExportModal,
  })),
)

export function SadListTableValue({ fw, mono, value }: { fw?: number; mono?: boolean; value: string }) {
  return (
    <Text
      component="span"
      fw={mono ? undefined : fw}
      style={mono ? SAD_LIST_TABLE_CELL_MONO_STYLE : SAD_LIST_TABLE_CELL_STYLE}
      title={value || undefined}
    >
      {value}
    </Text>
  )
}

export function DownloadDocumentsModal({
  document,
  onClose,
  opened,
}: {
  document: SadPrintDocument | null
  onClose: () => void
  opened: boolean
}) {
  const { t } = useI18n()
  const links = useMemo(() => document ? createDownloadDocumentLinks(document, t) : [], [document, t])

  if (!opened) {
    return null
  }

  return (
    <Suspense fallback={null}>
      <LazyDocumentExportModal
        emptyText={t('Посилань немає')}
        items={links}
        opened={opened}
        title={t('Документи для друку')}
        onClose={onClose}
      />
    </Suspense>
  )
}

export function SadActionModal({
  canCreateIncomePayment,
  canCreateOutcomePayment,
  canCreateSupplyOrder: canCreateSupplyOrderPermission,
  canOpenDetails,
  onClose,
  onCreateIncomePayment,
  onCreateOutcomePayment,
  onCreateSupplyOrder,
  onNavigate,
  sad,
}: {
  canCreateIncomePayment: boolean
  canCreateOutcomePayment: boolean
  canCreateSupplyOrder: boolean
  canOpenDetails: boolean
  onClose: () => void
  onCreateIncomePayment: (sad: Sad) => void
  onCreateOutcomePayment: (sad: Sad) => void
  onCreateSupplyOrder: (sad: Sad) => void
  onNavigate: (path: string) => void
  sad: Sad | null
}) {
  const { t } = useI18n()

  if (!sad) {
    return null
  }

  const editPath = getSadEditPath(sad)
  const canCreateSupplyOrder = Boolean(sad.IsSend && !sad.IsFromSale && !sad.SupplyOrderUkraineId)

  return (
    <AppModal
      className="app-compact-form"
      centered
      opened={Boolean(sad)}
      size={496}
      title={
        <span style={{ alignItems: 'center', display: 'inline-flex', fontFamily: 'var(--font-mono)', gap: 8 }}>
          <span
            style={{
              background: sad.IsSend ? 'var(--mantine-color-green-6)' : 'var(--mantine-color-gray-4)',
              borderRadius: 999,
              boxShadow: sad.IsSend ? '0 0 0 3px rgba(64, 192, 87, 0.16)' : 'none',
              flex: '0 0 auto',
              height: 9,
              width: 9,
            }}
          />
          {`${t('SAD')} ${sad.Number || ''}`.trim()}
        </span>
      }
      onClose={onClose}
    >
      <Stack className="app-modal-actions" gap="xs">
        {canOpenDetails && (
          <Button
            fullWidth
            justify="flex-start"
            color="dark"
            size="md"
            leftSection={
              <span className="app-action-icon">
                <Eye size={20} color="var(--mantine-color-gray-7)" />
              </span>
            }
            variant="subtle"
            onClick={() => onNavigate(editPath)}
          >
            {t('Перегляд / редагування')}
          </Button>
        )}
        {canOpenDetails && (
          <Button
            fullWidth
            justify="flex-start"
            color="dark"
            size="md"
            leftSection={
              <span className="app-action-icon">
                <SquarePen size={20} color="var(--mantine-color-gray-7)" />
              </span>
            }
            variant="subtle"
            onClick={() => sad.NetUid && onNavigate(`/sad/edit/${sad.NetUid}/specifications`)}
          >
            {t('Коди специфікацій')}
          </Button>
        )}
        {canCreateSupplyOrderPermission && canCreateSupplyOrder && (
          <Button
            fullWidth
            justify="flex-start"
            color="dark"
            size="md"
            leftSection={
              <span className="app-action-icon">
                <ArrowRight size={20} color="var(--mantine-color-gray-7)" />
              </span>
            }
            variant="subtle"
            onClick={() => onCreateSupplyOrder(sad)}
          >
            {t('Створити замовлення постачання')}
          </Button>
        )}
        {sad.IsSend
          && (sad.Client || sad.OrganizationClient)
          && (canCreateIncomePayment || canCreateOutcomePayment) && (
            <>
              <Divider />
              {canCreateIncomePayment && (
                <Button
                  fullWidth
                  justify="flex-start"
                  color="dark"
                  size="md"
                  leftSection={
                    <span className="app-action-icon">
                      <Banknote size={20} color="var(--mantine-color-gray-7)" />
                    </span>
                  }
                  variant="subtle"
                  onClick={() => onCreateIncomePayment(sad)}
                >
                  {t('Прибутковий касовий ордер')}
                </Button>
              )}
              {canCreateOutcomePayment && (
                <Button
                  fullWidth
                  justify="flex-start"
                  color="dark"
                  size="md"
                  leftSection={
                    <span className="app-action-icon">
                      <Banknote size={20} color="var(--mantine-color-gray-7)" />
                    </span>
                  }
                  variant="subtle"
                  onClick={() => onCreateOutcomePayment(sad)}
                >
                  {t('Видатковий касовий ордер')}
                </Button>
              )}
            </>
          )}
      </Stack>
    </AppModal>
  )
}

export function SadTotals({ sad }: { sad: Sad }) {
  const { t } = useI18n()

  return (
    <Card withBorder radius="sm">
      <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }}>
        <Metric label={t('Позицій')} value={(sad.SadItems || []).length} />
        <Metric label={t('Кількість')} value={formatQty(sad.TotalQty)} />
        <Metric label={t('Нетто')} value={formatQty(sad.TotalNetWeight)} />
        <Metric label={t('Брутто')} value={formatQty(sad.TotalGrossWeight)} />
        <Metric mono label={t('EUR')} value={formatNumber(sad.TotalAmount)} />
        <Metric mono label={t('Місцева валюта')} value={formatNumber(sad.TotalAmountLocal)} />
      </SimpleGrid>
    </Card>
  )
}

export function Metric({ label, mono, value }: { label: string; mono?: boolean; value: ReactNode }) {
  return (
    <Box>
      <Text c="dimmed" size="xs">{label}</Text>
      <Text className={mono ? 'app-money' : undefined} fw={600}>{value}</Text>
    </Box>
  )
}

export function StatusBadge({ sad }: { sad: Sad }) {
  const { t } = useI18n()

  return (
    <Badge className={`app-role-pill ${sad.IsSend ? 'is-green' : 'is-gray'}`} variant="light">
      {sad.IsSend ? t('Проведено') : t('Чернетка')}
    </Badge>
  )
}

export function LoadingState({ label }: { label: string }) {
  return (
    <Group justify="center" p="xl">
      <Loader size="sm" />
      <Text c="dimmed">{label}</Text>
    </Group>
  )
}
