import { useEffect, useState } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { calculateIncomeCashflowAdvanceReportOrder } from '../../outgoing-cashflows/api/advanceReportApi'
import { getIncomeCashflowByNetId } from '../api/incomeCashflowsApi'
import { buildIncomeCashflowRow } from '../incomeCashflowRows'
import {
  getIncomeDocumentStructureOutcomeToCalculate,
  INCOME_DOCUMENT_STRUCTURE_CALCULATION_IDLE,
  type IncomeDocumentStructureCalculationState,
} from '../incomeDocumentStructureHelpers'
import type { ClientAgreement, IncomeCashflowRow, IncomePaymentOrder } from '../types'
import { IncomeCashflowDetailDrawer } from './IncomeCashflowDetailDrawer'

export function IncomeCashflowRegistryDetailDrawer({ netId, listedAgreement, onClose, onCancel, onReassign }: {
  netId: string
  listedAgreement?: ClientAgreement | null
  onClose: () => void
  onCancel?: (row: IncomeCashflowRow) => void
  onReassign?: (row: IncomeCashflowRow) => void
}) {
  const { t } = useI18n()
  const [income, setIncome] = useState<IncomePaymentOrder | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [calculation, setCalculation] = useState<IncomeDocumentStructureCalculationState | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void getIncomeCashflowByNetId(netId, controller.signal).then((order) => {
      if (controller.signal.aborted) return
      if (order?.NetUid?.toLowerCase() === netId.toLowerCase()) {
        setIncome(order)
      } else {
        setError(t('Прибутковий ордер не знайдено'))
      }
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error && cause.message ? cause.message : t('Не вдалося завантажити прибутковий ордер'))
      }
    })
    return () => controller.abort()
  }, [netId, t])

  const outcome = income && getIncomeDocumentStructureOutcomeToCalculate(income)
  useEffect(() => {
    if (!outcome) return
    let active = true
    void calculateIncomeCashflowAdvanceReportOrder(outcome).then((calculatedOutcome) => {
      if (active) setCalculation({ isCalculating: false, error: null, calculatedOutcome })
    }).catch((cause: unknown) => {
      if (active) setCalculation({
        isCalculating: false,
        calculatedOutcome: null,
        error: cause instanceof Error ? cause.message : t('Не вдалося перерахувати структуру документів'),
      })
    })
    return () => { active = false }
  }, [outcome, t])

  const clientAgreement = income?.ClientAgreement
  const listedDocument = listedAgreement?.Agreement
  const row = income && buildIncomeCashflowRow(
    clientAgreement && !clientAgreement.Agreement && listedDocument?.Id != null
      && clientAgreement.AgreementId === listedDocument.Id && clientAgreement.Id === listedAgreement?.Id
      ? { ...income, ClientAgreement: { ...clientAgreement, Agreement: listedDocument } }
      : income,
  )

  return <IncomeCashflowDetailDrawer
    opened
    error={error}
    isLoading={!income && !error}
    row={row}
    structureCalculation={calculation ?? { ...INCOME_DOCUMENT_STRUCTURE_CALCULATION_IDLE, isCalculating: Boolean(outcome) }}
    onClose={onClose}
    onCancel={onCancel}
    onReassign={onReassign}
  />
}
