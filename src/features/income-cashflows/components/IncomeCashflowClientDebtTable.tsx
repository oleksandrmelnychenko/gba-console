import { Checkbox } from '@mantine/core'
import { useMemo } from 'react'
import { documentaryDebtAge, type DocumentaryDebtIndex } from '../../../shared/debt/documentaryDebtAging'
import { useI18n } from '../../../shared/i18n/useI18n'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { getIncomeCashflowDebtTargetValue } from '../incomeCashflowDebtTargets'
import type { ClientInDebt } from '../types'
import {
  CLIENT_DEBTS_TABLE_DEFAULT_LAYOUT,
  formatDate,
  formatMoney,
  getDebtDate,
  getDebtDocumentNumber,
  readDebtTotal,
} from '../utils/incomeCashflowClientFormHelpers'

export function IncomeCashflowClientDebtTable({
  documentaryIndex,
  currencyCode,
  debts,
  disabled,
  selectedDebtValues,
  onChecked,
}: {
  documentaryIndex: DocumentaryDebtIndex
  currencyCode: string
  debts: ClientInDebt[]
  disabled: boolean
  selectedDebtValues: string[]
  onChecked: (debt: ClientInDebt, checked: boolean) => void
}) {
  const { t } = useI18n()
  const selectedValues = useMemo(
    () => new Set(selectedDebtValues),
    [selectedDebtValues],
  )
  const columns = useMemo<DataTableColumn<ClientInDebt>[]>(
    () => [
      {
        id: 'selected',
        header: t('Сплатити'),
        width: 76,
        minWidth: 76,
        maxWidth: 76,
        align: 'center',
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (debt) => {
          const debtValue = getIncomeCashflowDebtTargetValue(debt)

          return (
            <Checkbox
              aria-label={t('Вибрати борг')}
              checked={selectedValues.has(debtValue)}
              disabled={disabled}
              onChange={(event) => onChecked(debt, event.currentTarget.checked)}
            />
          )
        },
      },
      {
        id: 'document',
        header: t('Рахунок'),
        width: 280,
        minWidth: 200,
        fill: true,
        numeric: true,
        accessor: getDebtDocumentNumber,
        cell: getDebtDocumentNumber,
      },
      {
        id: 'date',
        header: t('Дата'),
        width: 180,
        minWidth: 160,
        numeric: true,
        accessor: getDebtDate,
        cell: (debt) => formatDate(getDebtDate(debt)),
      },
      {
        id: 'days',
        header: t('Вік боргу, днів'),
        width: 110,
        minWidth: 96,
        align: 'right',
        numeric: true,
        accessor: (debt) => documentaryDebtAge(documentaryIndex, debt),
        cell: (debt) => documentaryDebtAge(documentaryIndex, debt) ?? t('Не визначено'),
      },
      {
        id: 'debt',
        header: currencyCode ? `${t('Борг')} (${currencyCode})` : t('Борг'),
        width: 170,
        minWidth: 140,
        align: 'right',
        numeric: true,
        accessor: readDebtTotal,
        cell: (debt) => {
          const value = readDebtTotal(debt)

          return value ? formatMoney(value) : ''
        },
      },
    ],
    [documentaryIndex, currencyCode, disabled, onChecked, selectedValues, t],
  )

  return (
    <DataTable
      columns={columns}
      data={debts}
      defaultLayout={CLIENT_DEBTS_TABLE_DEFAULT_LAYOUT}
      emptyText={t('По вибраному договору боргів немає')}
      enablePinning={false}
      getRowId={(debt, index) => getIncomeCashflowDebtTargetValue(debt) || String(index)}
      layoutVersion="income-cashflow-client-debts-1"
      minWidth={720}
      showDensityToggle={false}
      showLayoutControls={false}
      tableId="income-cashflow-client-debts"
    />
  )
}
