import { useBusyState } from '../../../shared/hooks/useBusyState'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import './advance-report-entry.css'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Alert,
  Card,
  Button,
  Group,
  NumberInput,
  Select,
  Stack,
  Text,
} from '@mantine/core'
import { CircleAlert, Save, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { SearchableSelect } from '../../../shared/ui/SearchableSelect'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { searchCompanyCars } from '../../company-cars/api/companyCarsApi'
import { searchPaymentCostMovements } from '../../consumable-orders/api/consumableOrdersApi'
import {
  calculateAdvanceReportCompanyCarFueling,
  searchAdvanceReportSupplyOrganizations,
} from '../api/advanceReportApi'
import type {
  AdvanceReportOrder,
  CompanyCar,
  CompanyCarFueling,
  PaymentCostMovement,
  SupplyOrganization,
  SupplyOrganizationAgreement,
} from '../advanceReportTypes'

type FuelFormState = {
  companyCarSearch: string
  fuelAmount: number
  pricePerLiter: number
  selectedAgreementValue: string
  selectedCompanyCarValue: string
  selectedCostMovementValue: string
  selectedSupplierValue: string
  supplierSearch: string
  totalPriceWithVat: number
  vatAmount: number
  vatPercent: number
}

type EntityOptionSource = {
  Code?: string
  FullName?: string
  Id?: number
  LastName?: string
  Name?: string
  NetUid?: string
  Number?: string
  OperationName?: string
}

const SEARCH_DEBOUNCE_MS = 300

const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

export function AdvanceReportFuelModal({
  onAdd,
  onClose,
  opened,
  outcomeOrder,
}: {
  onAdd: (fueling: CompanyCarFueling) => void
  onClose: () => void
  opened: boolean
  outcomeOrder: AdvanceReportOrder
}) {
  const { t } = useI18n()
  const [form, setForm] = useValueState<FuelFormState>(() => createEmptyForm())
  const [suppliers, setSuppliers] = useValueState<SupplyOrganization[]>([])
  const [companyCars, setCompanyCars] = useValueState<CompanyCar[]>([])
  const [costMovements, setCostMovements] = useValueState<PaymentCostMovement[]>([])
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(false)
  const [isLoadingCostMovements, setLoadingCostMovements] = useValueState(false)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [confirmCloseOpen, setConfirmCloseOpen] = useValueState(false)
  const supplierSearchSeq = useRef(0)
  const companyCarSearchSeq = useRef(0)
  const costMovementLoadSeq = useRef(0)
  const submitSeq = useRef(0)

  const selectedSupplier = useMemo(
    () => suppliers.find((supplier) => getEntityValue(supplier) === form.selectedSupplierValue) || null,
    [form.selectedSupplierValue, suppliers],
  )
  const selectedAgreement = useMemo(
    () =>
      filterAgreementsForOutcome(selectedSupplier?.SupplyOrganizationAgreements || [], outcomeOrder).find(
        (agreement) => getEntityValue(agreement) === form.selectedAgreementValue,
      ) || null,
    [form.selectedAgreementValue, outcomeOrder, selectedSupplier],
  )
  const selectedCompanyCar = useMemo(
    () => companyCars.find((companyCar) => getEntityValue(companyCar) === form.selectedCompanyCarValue) || null,
    [companyCars, form.selectedCompanyCarValue],
  )
  const selectedCostMovement = useMemo(
    () => costMovements.find((movement) => getEntityValue(movement) === form.selectedCostMovementValue) || null,
    [costMovements, form.selectedCostMovementValue],
  )
  const agreementOptions = useMemo(
    () => toAgreementOptions(filterAgreementsForOutcome(selectedSupplier?.SupplyOrganizationAgreements || [], outcomeOrder)),
    [outcomeOrder, selectedSupplier],
  )
  const supplierOptions = useMemo(() => toEntityOptions(suppliers), [suppliers])
  const companyCarOptions = useMemo(() => toCompanyCarOptions(companyCars), [companyCars])
  const costMovementOptions = useMemo(
    () => toEntityOptions(costMovements, (movement) => movement.OperationName || ''),
    [costMovements],
  )
  const previewFueling = useMemo(
    () =>
      normalizeFueling({
        FuelAmount: form.fuelAmount,
        PricePerLiter: form.pricePerLiter,
        TotalPriceWithVat: form.totalPriceWithVat,
        VatAmount: form.vatAmount,
        VatPercent: form.vatPercent,
      }),
    [form.fuelAmount, form.pricePerLiter, form.totalPriceWithVat, form.vatAmount, form.vatPercent],
  )

  const invalidatePendingRequests = useCallback(() => {
    submitSeq.current += 1
    supplierSearchSeq.current += 1
    companyCarSearchSeq.current += 1
    costMovementLoadSeq.current += 1
  }, [])

  const resetModalState = useCallback(() => {
    setForm(createEmptyForm())
    setCompanyCars([])
    setCostMovements([])
    setError(null)
    setConfirmCloseOpen(false)
    setSaving(false)
    setLoading(true)
    setLoadingCostMovements(false)
  }, [setCompanyCars, setConfirmCloseOpen, setCostMovements, setError, setForm, setLoading, setLoadingCostMovements, setSaving])

  useEffect(() => {
    invalidatePendingRequests()

    if (!opened) {
      return undefined
    }

    resetModalState()
    setLoading(false)

    return () => {
      invalidatePendingRequests()
    }
  }, [invalidatePendingRequests, opened, resetModalState, setLoading])

  useEffect(() => {
    if (!opened) {
      return undefined
    }

    const value = form.supplierSearch.trim()
    const requestId = (supplierSearchSeq.current += 1)
    const timeoutId = window.setTimeout(() => {
      if (!value) {
        return
      }

      void searchAdvanceReportSupplyOrganizations(value, outcomeOrder.Organization?.NetUid)
        .then((nextSuppliers) => {
          if (supplierSearchSeq.current !== requestId) {
            return
          }

          setSuppliers((current) =>
            includeEntity(nextSuppliers, current.find((item) => getEntityValue(item) === form.selectedSupplierValue) || null),
          )
        })
        .catch(() => undefined)
    }, SEARCH_DEBOUNCE_MS)

    return () => window.clearTimeout(timeoutId)
  }, [form.selectedSupplierValue, form.supplierSearch, opened, outcomeOrder.Organization?.NetUid, setSuppliers])

  useEffect(() => {
    if (!opened) {
      return undefined
    }

    const value = form.companyCarSearch.trim()
    const requestId = (companyCarSearchSeq.current += 1)
    const timeoutId = window.setTimeout(() => {
      if (!value) {
        return
      }

      void searchCompanyCars(value)
        .then((nextCompanyCars) => {
          if (companyCarSearchSeq.current !== requestId) {
            return
          }

          setCompanyCars((current) =>
            includeEntity(
              nextCompanyCars as CompanyCar[],
              current.find((item) => getEntityValue(item) === form.selectedCompanyCarValue) || null,
            ),
          )
        })
        .catch(() => undefined)
    }, SEARCH_DEBOUNCE_MS)

    return () => window.clearTimeout(timeoutId)
  }, [form.companyCarSearch, form.selectedCompanyCarValue, opened, setCompanyCars])

  useEffect(() => {
    if (!opened) {
      return undefined
    }

    const requestId = (costMovementLoadSeq.current += 1)
    setLoadingCostMovements(true)

    void searchPaymentCostMovements('')
      .then((nextMovements) => {
        if (costMovementLoadSeq.current === requestId) {
          setCostMovements(nextMovements)
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (costMovementLoadSeq.current === requestId) {
          setLoadingCostMovements(false)
        }
      })

    return () => {
      costMovementLoadSeq.current += 1
    }
  }, [opened, setCostMovements, setLoadingCostMovements])

  function updateForm(patch: Partial<FuelFormState>) {
    setForm((current) => ({ ...current, ...patch }))
    setError(null)
  }

  function handleSupplierSearchChange(value: string) {
    setForm((current) => {
      const currentSelected = suppliers.find((item) => getEntityValue(item) === current.selectedSupplierValue)
      const keepSelected =
        Boolean(currentSelected) &&
        normalizeLookupText(getEntityLabel(currentSelected)) === normalizeLookupText(value)

      return {
        ...current,
        selectedAgreementValue: keepSelected ? current.selectedAgreementValue : '',
        selectedSupplierValue: keepSelected ? current.selectedSupplierValue : '',
        supplierSearch: value,
      }
    })
    setError(null)
  }

  function handleSupplierSubmit(value: string) {
    const supplier =
      suppliers.find((item) => getEntityValue(item) === value) ||
      suppliers.find((item) => normalizeLookupText(getEntityLabel(item)) === normalizeLookupText(value))

    if (!supplier) {
      return
    }

    const nextSupplierValue = getEntityValue(supplier)

    setForm((current) => ({
      ...current,
      selectedAgreementValue: current.selectedSupplierValue === nextSupplierValue ? current.selectedAgreementValue : '',
      selectedSupplierValue: nextSupplierValue,
      supplierSearch: getEntityLabel(supplier),
    }))
    setError(null)
  }

  function handleCompanyCarSearchChange(value: string) {
    setForm((current) => {
      const currentSelected = companyCars.find((item) => getEntityValue(item) === current.selectedCompanyCarValue)
      const keepSelected =
        Boolean(currentSelected) &&
        normalizeLookupText(getCompanyCarLabel(currentSelected)) === normalizeLookupText(value)

      return {
        ...current,
        companyCarSearch: value,
        selectedCompanyCarValue: keepSelected ? current.selectedCompanyCarValue : '',
      }
    })
    setError(null)
  }

  function handleCompanyCarSubmit(value: string) {
    const companyCar =
      companyCars.find((item) => getEntityValue(item) === value) ||
      companyCars.find((item) => normalizeLookupText(getCompanyCarLabel(item)) === normalizeLookupText(value))

    if (!companyCar) {
      return
    }

    updateForm({
      companyCarSearch: getCompanyCarLabel(companyCar),
      selectedCompanyCarValue: getEntityValue(companyCar),
    })
  }

  async function submitFueling() {
    if (isSaving) {
      return
    }

    const payload = buildFuelingPayload({
      form,
      previewFueling,
      selectedAgreement,
      selectedCompanyCar,
      selectedCostMovement,
      selectedSupplier,
    })
    const validationError = validateFueling(payload, outcomeOrder, t)

    if (validationError) {
      setError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    const requestId = submitSeq.current + 1
    submitSeq.current = requestId
    const isCurrentSubmit = () => submitSeq.current === requestId

    try {
      const calculated = await calculateAdvanceReportCompanyCarFueling(payload).catch((calcError) => {
        if (isCurrentSubmit()) {
          setError(calcError instanceof Error ? calcError.message : t('Не вдалося розрахувати'))
        }

        return null
      })

      if (isCurrentSubmit() && calculated) {
        onAdd({ ...payload, ...calculated })
        onClose()
      }
    } finally {
      if (isCurrentSubmit()) {
        setSaving(false)
      }
    }
  }

  function requestClose() {
    if (isSaving) {
      return
    }

    if (hasFuelDraft(form)) {
      setConfirmCloseOpen(true)
      return
    }

    onClose()
  }

  function confirmClose() {
    if (isSaving) {
      return
    }

    setConfirmCloseOpen(false)
    onClose()
  }

  return (
    <AppModal
      className="app-compact-form"
      centered
      opened={opened}
      size={960}
      title={t('Додати пальне')}
      onClose={requestClose}
    >
      <Stack gap={8}>
        {error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        <Card className="app-section-card" withBorder padding={12} radius="md">
          <Group gap={8} mb={8}><Text c="gray.9" size="xs" fw={500}>{t('Організація')}</Text><TableChip tone="product" value={getOrganizationDisplayName(outcomeOrder.Organization)} /></Group>
          <div className="advance-report-entry-parties">
            <SearchableSelect
              data={supplierOptions}
              disabled={isLoading}
              label={t('Постачальник послуг')}
              placeholder={t('Почніть вводити назву')}
              value={form.supplierSearch}
              onChange={handleSupplierSearchChange}
              onOptionSubmit={handleSupplierSubmit}
            />
            <Select
              data={agreementOptions}
              disabled={!selectedSupplier || isLoading}
              label={t('Договір')}
              placeholder={t('Оберіть договір')}
              searchable
              value={form.selectedAgreementValue || null}
              onChange={(value) => updateForm({ selectedAgreementValue: value || '' })}
            />
            <SearchableSelect
              data={companyCarOptions}
              disabled={isLoading}
              label={t('Автомобіль компанії')}
              placeholder={t('Номер або модель')}
              value={form.companyCarSearch}
              onChange={handleCompanyCarSearchChange}
              onOptionSubmit={handleCompanyCarSubmit}
            />
            <Select
              data={costMovementOptions}
              disabled={isLoading || isLoadingCostMovements}
              label={t('Стаття витрат')}
              loading={isLoadingCostMovements}
              placeholder={t('Оберіть статтю витрат')}
              value={form.selectedCostMovementValue || null}
              onChange={(value) => updateForm({ selectedCostMovementValue: value || '' })}
            />
          </div>
          <div className="advance-report-entry-numbers">
            <NumberInput
              maw={180}
              allowNegative={false}
              decimalScale={3}
              disabled={isLoading}
              label={t('Ціна за літр')}
              min={0}
              value={form.pricePerLiter}
              onChange={(value) => updateForm({ pricePerLiter: toNumber(value), totalPriceWithVat: 0 })}
            />
            <NumberInput
              maw={180}
              allowNegative={false}
              decimalScale={3}
              disabled={isLoading}
              label={t('Кількість пального')}
              min={0}
              value={form.fuelAmount}
              onChange={(value) => updateForm({ fuelAmount: toNumber(value) })}
            />
            <NumberInput
              maw={180}
              allowNegative={false}
              decimalScale={2}
              disabled={isLoading}
              label={t('Загальна сума з ПДВ')}
              min={0}
              value={form.totalPriceWithVat}
              onChange={(value) => updateForm({ pricePerLiter: 0, totalPriceWithVat: toNumber(value) })}
            />
            <NumberInput
              maw={180}
              allowNegative={false}
              decimalScale={2}
              disabled={isLoading}
              label={`${t('ПДВ')} %`}
              min={0}
              value={form.vatPercent}
              onChange={(value) => {
                const vatPercent = toNumber(value)
                updateForm({ vatAmount: vatPercent > 0 ? form.vatAmount : 0, vatPercent })
              }}
            />
            <NumberInput
              maw={180}
              allowNegative={false}
              decimalScale={2}
              disabled={isLoading}
              label={t('Сума ПДВ')}
              min={0}
              value={form.vatAmount}
              onChange={(value) => updateForm({ vatAmount: toNumber(value) })}
            />
          </div>
        </Card>

        <Group gap="xs">
          <Text size="xs" c="gray.9">{t('Сума')}: <span className="app-money">{formatMoney(previewFueling.TotalPrice)}</span></Text>
          <Text size="xs" c="gray.9">{t('ПДВ')}: <span className="app-money">{formatMoney(previewFueling.VatAmount)}</span></Text>
          <Text size="xs" c="gray.9">{t('Разом')}: <span className="app-money">{formatMoney(previewFueling.TotalPriceWithVat)}</span></Text>
        </Group>

        <AppModalFooter>
          <Button color="gray" disabled={isSaving} leftSection={<X size={16} />} variant="default" onClick={requestClose}>
            {t('Скасувати')}
          </Button>
          <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSaving} onClick={() => void submitFueling()}>
            {t('Додати')}
          </Button>
        </AppModalFooter>

        <AppModal
          centered
          opened={confirmCloseOpen}
          title={t('Є незбережені зміни')}
          onClose={() => {
            if (!isSaving) {
              setConfirmCloseOpen(false)
            }
          }}
        >
          <Stack gap={8}>
            <Text>{t('Якщо закрити форму, введені дані не будуть додані до авансового звіту.')}</Text>
            <AppModalFooter>
              <Button color="gray" disabled={isSaving} variant="default" onClick={() => setConfirmCloseOpen(false)}>
                {t('Залишитися')}
              </Button>
              <Button color="red" disabled={isSaving} onClick={confirmClose}>
                {t('Закрити без збереження')}
              </Button>
            </AppModalFooter>
          </Stack>
        </AppModal>
      </Stack>
    </AppModal>
  )
}

function createEmptyForm(): FuelFormState {
  return {
    companyCarSearch: '',
    fuelAmount: 0,
    pricePerLiter: 0,
    selectedAgreementValue: '',
    selectedCompanyCarValue: '',
    selectedCostMovementValue: '',
    selectedSupplierValue: '',
    supplierSearch: '',
    totalPriceWithVat: 0,
    vatAmount: 0,
    vatPercent: 0,
  }
}

function hasFuelDraft(form: FuelFormState): boolean {
  return (
    Boolean(form.companyCarSearch.trim()) ||
    Boolean(form.selectedAgreementValue) ||
    Boolean(form.selectedCompanyCarValue) ||
    Boolean(form.selectedCostMovementValue) ||
    Boolean(form.selectedSupplierValue) ||
    Boolean(form.supplierSearch.trim()) ||
    form.fuelAmount > 0 ||
    form.pricePerLiter > 0 ||
    form.totalPriceWithVat > 0 ||
    form.vatAmount > 0 ||
    form.vatPercent > 0
  )
}

function buildFuelingPayload({
  form,
  previewFueling,
  selectedAgreement,
  selectedCompanyCar,
  selectedCostMovement,
  selectedSupplier,
}: {
  form: FuelFormState
  previewFueling: CompanyCarFueling
  selectedAgreement: SupplyOrganizationAgreement | null
  selectedCompanyCar: CompanyCar | null
  selectedCostMovement: PaymentCostMovement | null
  selectedSupplier: SupplyOrganization | null
}): CompanyCarFueling {
  return {
    ...previewFueling,
    CompanyCar: selectedCompanyCar,
    ConsumableProductOrganization: selectedSupplier,
    Id: 0,
    PaymentCostMovementOperation: {
      PaymentCostMovement: selectedCostMovement,
    },
    SupplyOrganizationAgreement: selectedAgreement,
    TotalPriceWithVat: previewFueling.TotalPriceWithVat || form.totalPriceWithVat,
  }
}

function validateFueling(
  fueling: CompanyCarFueling,
  outcomeOrder: AdvanceReportOrder,
  t: (value: string) => string,
): string | null {
  if (!fueling.ConsumableProductOrganization) {
    return t('Оберіть постачальника послуг')
  }

  if (!fueling.SupplyOrganizationAgreement?.Organization) {
    return t('Оберіть договір з організацією')
  }

  if (
    outcomeOrder.Organization?.NetUid &&
    fueling.SupplyOrganizationAgreement.Organization.NetUid !== outcomeOrder.Organization.NetUid
  ) {
    return t('Договір має бути для організації авансового звіту')
  }

  if (!fueling.CompanyCar) {
    return t('Оберіть автомобіль компанії')
  }

  if (!fueling.PaymentCostMovementOperation?.PaymentCostMovement) {
    return t('Оберіть статтю витрат')
  }

  if (!fueling.FuelAmount || fueling.FuelAmount <= 0) {
    return t('Вкажіть кількість пального')
  }

  if ((!fueling.PricePerLiter || fueling.PricePerLiter <= 0) && (!fueling.TotalPrice || fueling.TotalPrice <= 0)) {
    return t('Вкажіть ціну за літр або загальну суму')
  }

  return null
}

function normalizeFueling(fueling: CompanyCarFueling): CompanyCarFueling {
  const fuelAmount = fueling.FuelAmount || 0
  let pricePerLiter = fueling.PricePerLiter || 0
  let totalPriceWithVat = fueling.TotalPriceWithVat || 0
  const vatPercent = fueling.VatPercent || 0
  let vatAmount = fueling.VatAmount || 0
  let totalPrice = fueling.TotalPrice || 0

  if (fuelAmount > 0 && (pricePerLiter > 0 || totalPriceWithVat > 0)) {
    if (pricePerLiter > 0) {
      totalPriceWithVat = roundMoney(pricePerLiter * fuelAmount)
    } else {
      pricePerLiter = roundMoney(totalPriceWithVat / fuelAmount)
    }

    if (vatPercent > 0) {
      vatAmount = roundMoney((totalPriceWithVat * vatPercent) / (100 + vatPercent))
      totalPrice = roundMoney(totalPriceWithVat - vatAmount)
    } else if (vatAmount > 0 && totalPriceWithVat > vatAmount) {
      totalPrice = roundMoney(totalPriceWithVat - vatAmount)
    } else {
      totalPrice = totalPriceWithVat
      vatAmount = 0
    }
  }

  return {
    ...fueling,
    FuelAmount: fuelAmount,
    PricePerLiter: pricePerLiter,
    TotalPrice: totalPrice,
    TotalPriceWithVat: totalPriceWithVat,
    VatAmount: vatAmount,
    VatPercent: vatPercent,
  }
}

function filterAgreementsForOutcome(
  agreements: SupplyOrganizationAgreement[],
  outcomeOrder: AdvanceReportOrder,
): SupplyOrganizationAgreement[] {
  const organizationNetUid = outcomeOrder.Organization?.NetUid

  if (!organizationNetUid) {
    return agreements
  }

  return agreements.filter((agreement) => agreement.Organization?.NetUid === organizationNetUid)
}

function toEntityOptions<T extends EntityOptionSource>(
  entities: T[],
  labelGetter: (entity: T) => string = (entity) => getEntityLabel(entity),
) {
  return entities.reduce<Array<{ label: string; value: string }>>((options, entity) => {
    const value = getEntityValue(entity)

    if (!value) {
      return options
    }

    options.push({
      label: labelGetter(entity) || value,
      value,
    })

    return options
  }, [])
}

function toCompanyCarOptions(companyCars: CompanyCar[]) {
  return companyCars.reduce<Array<{ label: string; value: string }>>((options, companyCar) => {
    const value = getEntityValue(companyCar)

    if (!value) {
      return options
    }

    options.push({
      label: getCompanyCarLabel(companyCar) || value,
      value,
    })

    return options
  }, [])
}

function toAgreementOptions(agreements: SupplyOrganizationAgreement[]) {
  return agreements.reduce<Array<{ label: string; value: string }>>((options, agreement) => {
    const value = getEntityValue(agreement)

    if (!value) {
      return options
    }

    const parts = [agreement.Name || agreement.Number, agreement.Currency?.Code || agreement.Currency?.Name, agreement.Organization?.Name].filter(Boolean)

    options.push({
      label: parts.join(' / ') || value,
      value,
    })

    return options
  }, [])
}

function includeEntity<T extends EntityOptionSource>(entities: T[], entity: T | null): T[] {
  if (!entity) {
    return entities
  }

  const entityValue = getEntityValue(entity)

  if (!entityValue || entities.some((item) => getEntityValue(item) === entityValue)) {
    return entities
  }

  return [entity, ...entities]
}

function getEntityValue(entity?: EntityOptionSource | null): string {
  return String(entity?.NetUid || entity?.Id || '')
}

function getEntityLabel(entity?: EntityOptionSource | null): string {
  return entity?.FullName || entity?.LastName || entity?.Name || entity?.OperationName || entity?.Code || entity?.Number || ''
}

function getCompanyCarLabel(companyCar?: CompanyCar | null): string {
  if (!companyCar) {
    return ''
  }

  const brand = 'CarBrand' in companyCar && typeof companyCar.CarBrand === 'string' ? companyCar.CarBrand : ''

  return [companyCar.LicensePlate, brand].filter(Boolean).join(' / ')
}

function normalizeLookupText(value?: string | null): string {
  return (value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('uk')
}

function toNumber(value: string | number): number {
  const parsed = typeof value === 'number' ? value : Number(value.replace(',', '.'))

  return Number.isFinite(parsed) ? parsed : 0
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

function formatMoney(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : '—'
}
