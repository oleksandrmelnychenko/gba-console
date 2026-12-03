import { Badge } from '@mantine/core'
import { useMemo } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TaxFreeRowAction, TaxFreeTableValue } from '../components/TaxFreeDocumentModals'
import type { TaxFreeDocument, TaxFreeItem } from '../types'
import { TaxFreeStatus } from '../types'
import { getTaxFreeItemProduct } from '../utils'
import {
  displayValue,
  formatAmount,
  formatDateTime,
  formatMoney,
  getStatusPillClass,
  getTaxFreeAccountingAvailability,
  type TaxFreeDocumentRow,
} from '../utils/taxFreeDocumentsHelpers'

export function useTaxFreeDocumentColumns({
  canChangeStatus,
  canCreateAccounting,
  canExport,
  canOpenDetails,
  canPrint,
  downloadingId,
  onOpenCarrier,
  onOpenAccounting,
  onOpenDownload,
  onOpenPreview,
  onOpenStatus,
  onOpenView,
}: {
  canChangeStatus: boolean
  canCreateAccounting: boolean
  canExport: boolean
  canOpenDetails: boolean
  canPrint: boolean
  downloadingId: string | number | null
  onOpenCarrier: (document: TaxFreeDocument) => void
  onOpenAccounting: (document: TaxFreeDocument) => void
  onOpenDownload: (document: TaxFreeDocument) => void
  onOpenPreview: (document: TaxFreeDocument) => void
  onOpenStatus: (document: TaxFreeDocument) => void
  onOpenView: (document: TaxFreeDocument) => void
}) {
  const { t } = useI18n()

  return useMemo<DataTableColumn<TaxFreeDocumentRow>[]>(
    () => [
      {
        accessor: (row) => row.packListNumber,
        cell: (row) => <TableChip tone="document" value={displayValue(row.packListNumber)} />,
        header: t('Номер пакувального'),
        id: 'packListNumber',
        width: 150,
      },
      {
        accessor: (row) => row.document.Number,
        cell: (row) => <TableChip tone="document" value={displayValue(row.document.Number)} />,
        header: t('Номер Tax Free'),
        id: 'number',
        width: 150,
      },
      {
        accessor: (row) => row.document.DateOfPrint,
        cell: (row) => <TaxFreeTableValue mono value={formatDateTime(row.document.DateOfPrint)} />,
        header: t('Дата Tax Free'),
        id: 'dateOfPrint',
        width: 150,
      },
      {
        accessor: (row) => row.document.TotalWithVatPl,
        align: 'right',
        cell: (row) => <TaxFreeTableValue mono value={formatMoney(row.document.TotalWithVatPl)} />,
        header: t('Сума з ПДВ, місцева валюта'),
        id: 'amountPln',
        width: 130,
      },
      {
        accessor: (row) => row.document.VatAmountPl,
        align: 'right',
        cell: (row) => <TaxFreeTableValue mono value={formatMoney(row.document.VatAmountPl)} />,
        header: t('ПДВ, місцева валюта'),
        id: 'vatPln',
        width: 120,
      },
      {
        accessor: (row) => row.document.TotalWithVat,
        align: 'right',
        cell: (row) => <TaxFreeTableValue mono value={formatMoney(row.document.TotalWithVat)} />,
        header: t('Сума з ПДВ EUR'),
        id: 'amountEur',
        width: 130,
      },
      {
        accessor: (row) => row.document.TotalNetWeight,
        align: 'right',
        cell: (row) => <TaxFreeTableValue mono value={formatAmount(row.document.TotalNetWeight)} />,
        header: t('Вага'),
        id: 'weight',
        width: 95,
      },
      {
        accessor: (row) => row.client,
        cell: (row) => <TaxFreeTableValue value={displayValue(row.client)} />,
        header: t('Клієнт'),
        id: 'client',
        width: 160,
      },
      {
        accessor: (row) => row.carrier,
        cell: (row) => <TaxFreeTableValue value={displayValue(row.carrier)} />,
        header: t('Перевізник'),
        id: 'carrier',
        width: 170,
      },
      {
        cell: (row) => canOpenDetails ? (
          <TaxFreeRowAction action="delivery" disabled={!row.document.Statham} label={t('Переглянути перевізника')} onClick={() => onOpenCarrier(row.document)} />
        ) : null,
        enableSorting: false,
        header: '',
        id: 'carrierAction',
        width: 54,
      },
      {
        accessor: (row) => row.responsible,
        cell: (row) => <TaxFreeTableValue value={displayValue(row.responsible)} />,
        header: t('Відповідальний'),
        id: 'responsible',
        width: 150,
      },
      {
        accessor: (row) => row.status,
        cell: (row) => (
          <Badge className={`app-role-pill ${getStatusPillClass(row.document.TaxFreeStatus)}`} variant="light">
            {row.status || t('Невідомо')}
          </Badge>
        ),
        header: t('Статус'),
        id: 'status',
        width: 150,
      },
      {
        cell: (row) => canOpenDetails && canChangeStatus ? (
          <TaxFreeRowAction
            action="status"
            disabled={(row.document.TaxFreeStatus ?? TaxFreeStatus.NotFormed) < TaxFreeStatus.Printed}
            label={t('Панель статусів')}
            onClick={() => onOpenStatus(row.document)}
          />
        ) : null,
        enableSorting: false,
        header: '',
        id: 'statusAction',
        width: 54,
      },
      {
        cell: (row) => {
          if (!canCreateAccounting) return null

          const availability = getTaxFreeAccountingAvailability(row.document, t)

          return (
            <TaxFreeRowAction
              action="payment"
              disabled={!availability.canOpen}
              label={availability.label}
              onClick={() => onOpenAccounting(row.document)}
            />
          )
        },
        enableSorting: false,
        header: '',
        id: 'accountingAction',
        width: 54,
      },
      {
        accessor: (row) => row.document.ClosedDate,
        cell: (row) => <TaxFreeTableValue mono value={formatDateTime(row.document.ClosedDate)} />,
        header: t('Дата закриття TF'),
        id: 'closedDate',
        width: 150,
      },
      {
        cell: (row) => canPrint ? (
          <TaxFreeRowAction
            action="print"
            disabled={row.document.TaxFreeStatus !== TaxFreeStatus.Formed}
            label={t('Попередній перегляд друку')}
            onClick={() => onOpenPreview(row.document)}
          />
        ) : null,
        enableSorting: false,
        header: '',
        id: 'printAction',
        width: 54,
      },
      {
        cell: (row) => {
          if (!canExport) return null

          const documentId = row.document.NetUid || row.document.Id

          return (
            <TaxFreeRowAction
              action="download"
              disabled={!row.document.NetUid || downloadingId === documentId}
              label={t('Завантажити документи')}
              onClick={() => onOpenDownload(row.document)}
            />
          )
        },
        enableSorting: false,
        header: '',
        id: 'downloadAction',
        width: 54,
      },
      {
        cell: (row) => canOpenDetails ? (
          <TaxFreeRowAction action="details" label={t('Деталі')} onClick={() => onOpenView(row.document)} />
        ) : null,
        enableSorting: false,
        header: '',
        id: 'viewAction',
        width: 54,
      },
    ],
    [
      canChangeStatus,
      canCreateAccounting,
      canExport,
      canOpenDetails,
      canPrint,
      downloadingId,
      onOpenAccounting,
      onOpenCarrier,
      onOpenDownload,
      onOpenPreview,
      onOpenStatus,
      onOpenView,
      t,
    ],
  )
}

export function useTaxFreeItemColumns() {
  const { t } = useI18n()

  return useMemo<DataTableColumn<TaxFreeItem>[]>(
    () => [
      {
        accessor: (row) => getTaxFreeItemProduct(row)?.VendorCode,
        header: t('Артикул'),
        id: 'vendorCode',
        width: 140,
      },
      {
        accessor: (row) => getTaxFreeItemProduct(row)?.Name,
        header: t('Товар'),
        id: 'productName',
        minWidth: 260,
      },
      {
        accessor: (row) => row.Qty,
        align: 'right',
        cell: (row) => formatAmount(row.Qty),
        header: t('Кількість'),
        id: 'qty',
        width: 120,
      },
      {
        accessor: (row) => row.TotalNetWeight,
        align: 'right',
        cell: (row) => formatAmount(row.TotalNetWeight),
        header: t('Вага'),
        id: 'weight',
        width: 100,
      },
      {
        accessor: (row) => row.UnitPriceWithVat,
        align: 'right',
        cell: (row) => formatMoney(row.UnitPriceWithVat),
        header: t('Ціна з ПДВ'),
        id: 'unitPriceWithVat',
        width: 130,
      },
      {
        accessor: (row) => row.TotalWithVat,
        align: 'right',
        cell: (row) => formatMoney(row.TotalWithVat),
        header: t('Разом EUR'),
        id: 'totalWithVat',
        width: 130,
      },
      {
        accessor: (row) => row.VatAmountPl,
        align: 'right',
        cell: (row) => formatMoney(row.VatAmountPl),
        header: t('ПДВ, місцева валюта'),
        id: 'vatAmountPl',
        width: 130,
      },
      {
        accessor: (row) => row.TotalWithVatPl,
        align: 'right',
        cell: (row) => formatMoney(row.TotalWithVatPl),
        header: t('Разом, місцева валюта'),
        id: 'totalWithVatPl',
        width: 130,
      },
    ],
    [t],
  )
}
