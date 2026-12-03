import { Badge, Button, Group, Stack, Table, Text } from '@mantine/core'
import { Banknote, Printer } from 'lucide-react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DocumentExportModal } from '../../../shared/ui/document-export-modal/DocumentExportModal'
import { TableRowAction, type TableRowActionKind } from '../../../shared/ui/table-row-action'
import type { TaxFreeDocument, TaxFreePrintDocument } from '../types'
import { getTaxFreeItemProduct, getTaxFreeStatusLabel } from '../utils'
import {
  displayValue,
  formatAmount,
  formatMoney,
  getStatusPillClass,
  TAX_FREE_TABLE_CELL_MONO_STYLE,
  TAX_FREE_TABLE_CELL_STYLE,
  type TaxFreeAccountingAction,
} from '../utils/taxFreeDocumentsHelpers'

/* Native title (§5: no per-cell Mantine <Tooltip>). */
export function TaxFreeTableValue({ fw, mono, value }: { fw?: number; mono?: boolean; value: string }) {
  return (
    <Text
      component="span"
      fw={mono ? undefined : fw}
      style={mono ? TAX_FREE_TABLE_CELL_MONO_STYLE : TAX_FREE_TABLE_CELL_STYLE}
      title={value || undefined}
    >
      {value}
    </Text>
  )
}

export function TaxFreeRowAction({
  action,
  disabled,
  label,
  onClick,
}: {
  action: TableRowActionKind
  disabled?: boolean
  label: string
  onClick: () => void
}) {
  return (
    <TableRowAction
      action={action}
      disabled={disabled}
      label={label}
      onClick={onClick}
    />
  )
}

export function TaxFreeDetailField({
  label,
  mono = false,
  value,
}: {
  label: string
  mono?: boolean
  value?: unknown
}) {
  return (
    <div className={`app-detail-field${mono ? ' is-mono' : ''}`}>
      <span>{label}</span>
      <strong>{displayValue(value)}</strong>
    </div>
  )
}

export function TaxFreeAccountingActionModal({
  canCreateIncome,
  canCreateOutcome,
  document,
  opened,
  onClose,
  onSelect,
}: {
  canCreateIncome: boolean
  canCreateOutcome: boolean
  document: TaxFreeDocument | null
  opened: boolean
  onClose: () => void
  onSelect: (action: TaxFreeAccountingAction) => void
}) {
  const { t } = useI18n()

  return (
    <AppModal
      className="app-compact-form"
      centered
      opened={opened}
      size={496}
      title={
        <span style={{ fontFamily: 'var(--font-mono)' }}>
          {document ? `${t('Tax Free')} ${document.Number || document.NetUid}` : t('Бухгалтерська дія')}
        </span>
      }
      onClose={onClose}
    >
      <Stack className="app-modal-actions" gap="xs">
        {canCreateIncome && (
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
            onClick={() => onSelect('income')}
          >
            {t('Прибутковий касовий ордер')}
          </Button>
        )}
        {canCreateOutcome && (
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
            onClick={() => onSelect('outcome')}
          >
            {t('Видатковий касовий ордер')}
          </Button>
        )}
      </Stack>
    </AppModal>
  )
}

export function TaxFreeDownloadDocumentModal({
  document,
  title,
  onClose,
}: {
  document: TaxFreePrintDocument | null
  title: string
  onClose: () => void
}) {
  const { t } = useI18n()
  return (
    <DocumentExportModal
      document={document}
      emptyText={t('Документ не повернув посилання')}
      opened={Boolean(document)}
      title={title || t('Документи')}
      onClose={onClose}
    />
  )
}

export function TaxFreePrintPreviewModal({
  document,
  isPrinting,
  onClose,
  onPrint,
}: {
  document: TaxFreeDocument | null
  isPrinting: boolean
  onClose: () => void
  onPrint: (document: TaxFreeDocument) => void
}) {
  const { t } = useI18n()

  return (
    <AppModal
      className="app-compact-form"
      centered
      opened={Boolean(document)}
      size="lg"
      title={<span style={{ fontFamily: 'var(--font-mono)' }}>{`${t('Попередній перегляд')} ${document?.Number || ''}`}</span>}
      onClose={onClose}
    >
      {document && (
        <Stack gap="md">
          <Group justify="space-between">
            <Text fw={600}>{t('Ставка ПДВ')} 23%</Text>
            <Badge className={`app-role-pill ${getStatusPillClass(document.TaxFreeStatus)}`} variant="light">
              {getTaxFreeStatusLabel(document.TaxFreeStatus)}
            </Badge>
          </Group>

          <Table.ScrollContainer minWidth={620} mah={420}>
            <Table className="app-static-table" striped highlightOnHover withColumnBorders>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('Назва')}</Table.Th>
                  <Table.Th ta="right">{t('Кількість')}</Table.Th>
                  <Table.Th ta="right">{t('Ціна')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {(document.TaxFreeItems || []).map((item, index) => (
                  <Table.Tr key={item.NetUid || item.Id || index}>
                    <Table.Td>{getTaxFreeItemProduct(item)?.NamePL || getTaxFreeItemProduct(item)?.Name || ''}</Table.Td>
                    <Table.Td className="app-table-number" ta="right">{formatAmount(item.Qty)}</Table.Td>
                    <Table.Td className="app-table-number" ta="right">{formatMoney(item.UnitPriceWithVat)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>

          <AppModalFooter>
            <Button variant="default" onClick={onClose}>
              {t('Скасувати')}
            </Button>
            <Button leftSection={<Printer size={17} />} loading={isPrinting} onClick={() => onPrint(document)}>
              {t('Друк')}
            </Button>
          </AppModalFooter>
        </Stack>
      )}
    </AppModal>
  )
}
