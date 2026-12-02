import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Divider,
  FileInput,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Building2, CircleAlert, File, FileSpreadsheet, FileText, Landmark, Plus, RefreshCw, Save, Trash2, Upload, UserRound, X } from 'lucide-react'
import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { getOverlayReturnTarget } from '../../../shared/routing/overlayNavigation'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { usePermissions } from '../../auth/usePermissions'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useValueState } from '../../../shared/hooks/useValueState'
import type { TranslateFunction } from '../../../shared/i18n/types'
import { useI18n } from '../../../shared/i18n/useI18n'
import { getDocumentHref } from '../../../shared/url/getDocumentHref'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import {
  createSupplierOrganization,
  createSupplierOrganizationAgreement,
  editSupplierOrganization,
  editSupplierOrganizationAgreement,
  getSupplierOrganizationOverviewDetails,
  getSupplierOrganizationCurrencies,
  getSupplierOrganizationsOwners,
  removeSupplierOrganization,
} from '../api/supplierOrganizationsApi'
import type {
  Currency,
  Organization,
  SupplyOrganization,
  SupplyOrganizationAgreement,
  SupplyOrganizationAgreementFormValues,
  SupplyOrganizationBankFormValues,
  SupplyOrganizationContactFormValues,
  SupplyOrganizationDocument,
  SupplyOrganizationGeneralFormValues,
} from '../types'
import {
  firstSupplierOrganizationValidationError,
  hasSupplierOrganizationEntityIdentity,
  isPersistedSupplyOrganizationAgreement,
  normalizeSupplierOrganizationContactForm,
  normalizeSupplierOrganizationGeneralForm,
  type SupplierOrganizationFormErrors,
  validateSupplierOrganizationContactForm,
  validateSupplierOrganizationGeneralForm,
  validateSupplyOrganizationAgreementForm,
} from '../validation'
import './supplier-organizations-page.css'
import './supplier-organization-form.css'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { AppDateInput } from '../../../shared/ui/AppDateInput'

const AGREEMENTS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['name'],
    right: ['documents'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

const DRAWER_TRANSITION_MS = 220

type SupplierOrganizationRouteState = {
  backgroundLocation?: unknown
  returnPath?: string
}

export function SupplierOrganizationEditPage() {
  const { t } = useI18n()
  const { id } = useParams()
  const { can, isLoading } = usePermissions()
  const requiredAction = id
    ? PermissionKeys.SupplierOrganizations.Overview.Open
    : PermissionKeys.SupplierOrganizations.Supplier.Create

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.SupplierOrganizations.Page.View) || !can(requiredAction)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для відкриття постачальника послуг')}
      </Alert>
    )
  }

  return <SupplierOrganizationEditPageContent canOpenOverview={can(PermissionKeys.SupplierOrganizations.Overview.Open)} />
}

function SupplierOrganizationEditPageContent({ canOpenOverview }: { canOpenOverview: boolean }) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const { can } = usePermissions()
  const navigate = useNavigate()
  const location = useLocation()
  const { id } = useParams()
  const routeState = location.state as SupplierOrganizationRouteState | null
  const returnPath = routeState?.returnPath || '/accounting/supplier-organizations'
  const isNew = !id
  const canCreateAgreement = can(PermissionKeys.SupplierOrganizations.Agreement.Create)
  const canEditAgreement = can(PermissionKeys.SupplierOrganizations.Agreement.Edit)
  const canManageAgreements = canCreateAgreement || canEditAgreement
  const canSaveSupplier = isNew
    ? can(PermissionKeys.SupplierOrganizations.Supplier.Create)
    : can(PermissionKeys.SupplierOrganizations.Supplier.Edit)
  const canDeleteSupplier = can(PermissionKeys.SupplierOrganizations.Supplier.Delete)
  const [organization, setOrganization] = useValueState<SupplyOrganization>(() => createEmptySupplyOrganization())
  const [generalValues, setGeneralValues] = useValueState<SupplyOrganizationGeneralFormValues>(() =>
    toGeneralFormValues(organization),
  )
  const [generalErrors, setGeneralErrors] = useValueState<SupplierOrganizationFormErrors<SupplyOrganizationGeneralFormValues>>({})
  const [bankValues, setBankValues] = useValueState<SupplyOrganizationBankFormValues>(() =>
    toBankFormValues(organization),
  )
  const [contactValues, setContactValues] = useValueState<SupplyOrganizationContactFormValues>(() =>
    toContactFormValues(organization),
  )
  const [contactErrors, setContactErrors] = useValueState<SupplierOrganizationFormErrors<SupplyOrganizationContactFormValues>>({})
  const [currencies, setCurrencies] = useValueState<Currency[]>([])
  const [ownerOrganizations, setOwnerOrganizations] = useValueState<Organization[]>([])
  const [activeTab, setActiveTab] = useValueState<string | null>('general')
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(false)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  // Збереження в edit-режимі не закриває ша, тож список дізнається про
  // мутацію лише при фінальному закритті — прапорець доносить її туди.
  const hasMutatedRef = useRef(false)
  const [isDeleting, setDeleting, tryStartDeleting] = useBusyState()
  const [deleteOpened, setDeleteOpened] = useValueState(false)
  const [drawerOpened, setDrawerOpened] = useValueState(false)
  const requestRef = useRef(0)

  const syncFormDrafts = useCallback((nextOrg: SupplyOrganization) => {
    setGeneralValues(toGeneralFormValues(nextOrg))
    setGeneralErrors({})
    setBankValues(toBankFormValues(nextOrg))
    setContactValues(toContactFormValues(nextOrg))
    setContactErrors({})
  }, [setBankValues, setContactErrors, setContactValues, setGeneralErrors, setGeneralValues])

  function setGeneralField<K extends keyof SupplyOrganizationGeneralFormValues>(
    key: K,
    value: SupplyOrganizationGeneralFormValues[K],
  ) {
    setGeneralValues((current) => ({ ...current, [key]: value }))
    setGeneralErrors((current) => ({ ...current, [key]: undefined }))
  }

  function setBankField<K extends keyof SupplyOrganizationBankFormValues>(
    key: K,
    value: SupplyOrganizationBankFormValues[K],
  ) {
    setBankValues((current) => ({ ...current, [key]: value }))
  }

  function setContactField<K extends keyof SupplyOrganizationContactFormValues>(
    key: K,
    value: SupplyOrganizationContactFormValues[K],
  ) {
    setContactValues((current) => ({ ...current, [key]: value }))
    setContactErrors((current) => ({ ...current, [key]: undefined }))
  }

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => setDrawerOpened(true))

    return () => window.cancelAnimationFrame(frameId)
  }, [setDrawerOpened])

  useEffect(() => {
    const requestId = requestRef.current + 1
    requestRef.current = requestId
    setLoading(true)
    setError(null)

    async function load() {
      try {
        const [nextCurrencies, nextOwnerOrganizations, nextOrganization] = await Promise.all([
          canManageAgreements ? getSupplierOrganizationCurrencies() : Promise.resolve([]),
          canManageAgreements ? getSupplierOrganizationsOwners() : Promise.resolve([]),
          id ? getSupplierOrganizationOverviewDetails(id) : Promise.resolve(createEmptySupplyOrganization()),
        ])

        if (requestRef.current === requestId) {
          const resolvedOrganization = nextOrganization || createEmptySupplyOrganization()
          setCurrencies(nextCurrencies)
          setOwnerOrganizations(nextOwnerOrganizations)
          setOrganization(resolvedOrganization)
          syncFormDrafts(resolvedOrganization)
        }
      } catch (loadError) {
        if (requestRef.current === requestId) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити постачальника послуг'))
        }
      } finally {
        if (requestRef.current === requestId) {
          setLoading(false)
        }
      }
    }

    void load()
  }, [canManageAgreements, id, setCurrencies, setError, setLoading, setOrganization, setOwnerOrganizations, syncFormDrafts, t])

  async function reloadOrganization(options?: { preserveFormDrafts?: boolean }) {
    if (!id) {
      return
    }

    const requestId = requestRef.current + 1
    requestRef.current = requestId
    setLoading(true)
    setError(null)

    try {
      const nextOrganization = await getSupplierOrganizationOverviewDetails(id)

      if (requestRef.current === requestId && nextOrganization) {
        setOrganization(nextOrganization)
        if (!options?.preserveFormDrafts) {
          syncFormDrafts(nextOrganization)
        }
      }
    } catch (loadError) {
      if (requestRef.current === requestId) {
        setError(loadError instanceof Error ? loadError.message : t('Не вдалося оновити постачальника послуг'))
      }
    } finally {
      if (requestRef.current === requestId) {
        setLoading(false)
      }
    }
  }

  async function saveAllTabs() {
    return runActionOnce('saveAllTabs', async () => {
      const nextGeneralErrors = validateSupplierOrganizationGeneralForm(generalValues)
      const nextContactErrors = validateSupplierOrganizationContactForm(contactValues)
      setGeneralErrors(nextGeneralErrors)
      setContactErrors(nextContactErrors)

      const generalValidationError = firstSupplierOrganizationValidationError(nextGeneralErrors)
      if (generalValidationError) {
        if (activeTab !== 'general') {
          setActiveTab('general')
        }
        return
      }

      const contactValidationError = firstSupplierOrganizationValidationError(nextContactErrors)
      if (contactValidationError) {
        if (activeTab !== 'contact') {
          setActiveTab('contact')
        }
        return
      }

      await saveOrganizationPayload({
        ...normalizeSupplierOrganizationGeneralForm(generalValues),
        ...bankValues,
        ...normalizeSupplierOrganizationContactForm(contactValues),
      })
    })
  }

  async function saveOrganizationPayload(values: Partial<SupplyOrganization>) {
    if (!canSaveSupplier) {
      setError(t('Недостатньо прав для збереження постачальника послуг'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const payload: SupplyOrganization = {
        ...organization,
        ...values,
      }
      const savedOrganization = isNew ? await createSupplierOrganization(payload) : await editSupplierOrganization(payload)

      if (isNew && !savedOrganization?.NetUid) {
        notifications.show({
          color: 'yellow',
          message: t('Постачальника збережено, але сервер не повернув його ідентифікатор. Відкрийте запис зі списку.'),
        })
        navigate(getOverlayReturnTarget(location, returnPath).to, { replace: true, state: { mutated: true } })
        return
      }

      const nextOrganization = savedOrganization || payload
      setOrganization(nextOrganization)
      syncFormDrafts(nextOrganization)
      hasMutatedRef.current = true
      notifications.show({ color: 'green', message: t('Постачальника послуг збережено') })

      if (isNew && savedOrganization?.NetUid) {
        if (canOpenOverview) {
          navigate(`/accounting/supplier-organizations/edit/${savedOrganization.NetUid}`, { replace: true, state: routeState })
        } else {
          navigate(getOverlayReturnTarget(location, returnPath).to, { replace: true, state: { mutated: true } })
        }
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти постачальника послуг'))
    } finally {
      setSaving(false)
    }
  }

  async function confirmDelete() {
    if (!canDeleteSupplier) {
      setError(t('Недостатньо прав для видалення постачальника послуг'))
      setDeleteOpened(false)
      return
    }

    if (!organization.NetUid) {
      setError(t('Постачальник не має NetUid для видалення'))
      setDeleteOpened(false)
      return
    }

    if (!tryStartDeleting()) {
      return
    }
    setError(null)

    try {
      await removeSupplierOrganization(organization.NetUid)
      notifications.show({ color: 'green', message: t('Постачальника послуг видалено') })
      navigate(getOverlayReturnTarget(location, returnPath).to, { replace: true, state: { mutated: true } })
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : t('Не вдалося видалити постачальника послуг'))
    } finally {
      setDeleting(false)
      setDeleteOpened(false)
    }
  }

  const tabsDisabled = !hasSupplierOrganizationEntityIdentity(organization)
  const activeFormId =
    activeTab === 'general'
      ? 'supplier-organization-general-form'
      : activeTab === 'bank'
        ? 'supplier-organization-bank-form'
        : activeTab === 'contact'
          ? 'supplier-organization-contact-form'
          : null

  function closeDrawer() {
    setDrawerOpened(false)
    const returnTarget = getOverlayReturnTarget(location, returnPath)
    window.setTimeout(
      () => navigate(returnTarget.to, { replace: true, state: hasMutatedRef.current ? { mutated: true } : returnTarget.state }),
      DRAWER_TRANSITION_MS,
    )
  }

  return (
    <AppDrawer
      opened={drawerOpened}
      position="right"
      size={960}
      className="supplier-organization-form-sheet"
      title={
        <span style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>
          {organization.Id ? t('Редагувати постачальника послуг') : t('Новий постачальник послуг')}
          {organization.Id && organization.Name ? ` · ${organization.Name}` : ''}
        </span>
      }
      transitionProps={{ duration: DRAWER_TRANSITION_MS }}
      onClose={closeDrawer}
      footer={
        <>
          <Group gap="xs">
            <Button color="gray" variant="default" disabled={isSaving || isDeleting} onClick={closeDrawer}>
              {t('Скасувати')}
            </Button>
            {!isNew && (
              <Tooltip label={t('Оновити')}>
                <ActionIcon aria-label={t('Оновити')} color="gray" loading={isLoading} size={36} variant="default" onClick={() => void reloadOrganization()}>
                  <RefreshCw size={18} />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
          <Group gap="xs">
            {!isNew && (
              <PermissionGate permissionKey={PermissionKeys.SupplierOrganizations.Supplier.Delete}>
                <Button color="red" leftSection={<Trash2 size={16} />} loading={isDeleting} variant="light" onClick={() => setDeleteOpened(true)}>
                  {t('Видалити')}
                </Button>
              </PermissionGate>
            )}
            {activeFormId && canSaveSupplier ? (
              <Button color={CREATE_ACTION_COLOR} form={activeFormId} leftSection={<Save size={16} />} loading={isSaving} type="submit">
                {t('Зберегти')}
              </Button>
            ) : null}
          </Group>
        </>
      }
    >
      <Stack className="supplier-organization-sheet" gap={8}>
      <div aria-label={t('Розділи постачальника')} className="pill-tabs supplier-organization-edit-tabs" role="tablist">
        {SUPPLIER_EDIT_TABS.map((tab) => {
          const TabIcon = tab.icon
          const isActive = activeTab === tab.value

          return (
            <button
              key={tab.value}
              aria-selected={isActive}
              className={`pill-tab${isActive ? ' is-active' : ''}`}
              disabled={tab.value !== 'general' && tabsDisabled}
              role="tab"
              type="button"
              onClick={() => setActiveTab(tab.value)}
            >
              <TabIcon className="pill-tab-icon" size={16} aria-hidden="true" />
              {t(tab.label)}
            </button>
          )
        })}
      </div>

        {error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        <div role="tabpanel" hidden={activeTab !== 'general'}>
          <GeneralInfoForm
            errors={generalErrors}
            values={generalValues}
            onFieldChange={setGeneralField}
            onSubmit={saveAllTabs}
          />
        </div>

        <div role="tabpanel" hidden={activeTab !== 'agreements'}>
          {activeTab === 'agreements' ? (
            <AgreementsPanel
              canCreateAgreement={canCreateAgreement}
              canEditAgreement={canEditAgreement}
              currencies={currencies}
              isLoading={isLoading}
              isSaving={isSaving}
              organization={organization}
              ownerOrganizations={ownerOrganizations}
              onError={setError}
              onReload={() => reloadOrganization({ preserveFormDrafts: true })}
              setSaving={setSaving}
            />
          ) : null}
        </div>

        <div role="tabpanel" hidden={activeTab !== 'bank'}>
          <BankDetailsForm
            values={bankValues}
            onFieldChange={setBankField}
            onSubmit={saveAllTabs}
          />
        </div>

        <div role="tabpanel" hidden={activeTab !== 'contact'}>
          <ContactPersonForm
            errors={contactErrors}
            values={contactValues}
            onFieldChange={setContactField}
            onSubmit={saveAllTabs}
          />
        </div>

      <DeleteModal
        isSubmitting={isDeleting}
        opened={deleteOpened}
        organization={organization}
        onClose={() => setDeleteOpened(false)}
        onConfirm={confirmDelete}
      />
      </Stack>
    </AppDrawer>
  )
}

const SUPPLIER_EDIT_TABS = [
  { value: 'general', label: 'Загальна інформація', icon: Building2 },
  { value: 'agreements', label: 'Договори', icon: FileText },
  { value: 'bank', label: 'Банківські реквізити', icon: Landmark },
  { value: 'contact', label: 'Контактна особа', icon: UserRound },
] as const

function SupplierSheetSection({
  actions,
  children,
  title,
}: {
  actions?: ReactNode
  children: ReactNode
  title: string
}) {
  return (
    <div className="supplier-organization-sheet-card">
      <div className="supplier-organization-sheet-card-head">
        <span className="supplier-organization-sheet-card-dot" aria-hidden="true" />
        <span className="supplier-organization-sheet-card-title">{title}</span>
        {actions ? <div className="supplier-organization-sheet-card-actions">{actions}</div> : null}
      </div>
      <div className="supplier-organization-sheet-card-body">{children}</div>
    </div>
  )
}

function GeneralInfoForm({
  errors,
  values,
  onFieldChange,
  onSubmit,
}: {
  errors: SupplierOrganizationFormErrors<SupplyOrganizationGeneralFormValues>
  values: SupplyOrganizationGeneralFormValues
  onFieldChange: <K extends keyof SupplyOrganizationGeneralFormValues>(
    key: K,
    value: SupplyOrganizationGeneralFormValues[K],
  ) => void
  onSubmit: () => Promise<void>
}) {
  const { t } = useI18n()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void onSubmit()
  }

  return (
    <form id="supplier-organization-general-form" noValidate onSubmit={submit}>
      <SupplierSheetSection title={t('Основні дані')}>
        <Stack className="app-compact-form" gap={8}>
          <div className="supplier-organization-form-grid supplier-organization-form-grid--general">
            <TextInput
              error={errors.Name ? t(errors.Name) : undefined}
              label={t('Назва')}
              required
              value={values.Name}
              onChange={(event) => onFieldChange('Name', event.currentTarget.value)}
            />
            <TextInput label={t('Адреса')} value={values.Address} onChange={(event) => onFieldChange('Address', event.currentTarget.value)} />
            <TextInput
              error={errors.EmailAddress ? t(errors.EmailAddress) : undefined}
              label={t('Email')}
              type="email"
              value={values.EmailAddress}
              onChange={(event) => onFieldChange('EmailAddress', event.currentTarget.value)}
            />
            <TextInput label={t('Телефон')} value={values.PhoneNumber} onChange={(event) => onFieldChange('PhoneNumber', event.currentTarget.value)} />
            <TextInput label={t('ПДВ номер')} value={values.SROI} onChange={(event) => onFieldChange('SROI', event.currentTarget.value)} />
            <TextInput label={t('ІПН')} value={values.TIN} onChange={(event) => onFieldChange('TIN', event.currentTarget.value)} />
            <TextInput label={t('ЄДРПОУ')} value={values.USREOU} onChange={(event) => onFieldChange('USREOU', event.currentTarget.value)} />
          </div>
          <Group gap={12}>
            <Checkbox
              checked={values.IsAgreementReceived}
              label={t('Договір отримано')}
              onChange={(event) => onFieldChange('IsAgreementReceived', event.currentTarget.checked)}
            />
            <Checkbox
              checked={values.IsBillReceived}
              label={t('Рахунок отримано')}
              onChange={(event) => onFieldChange('IsBillReceived', event.currentTarget.checked)}
            />
            <Checkbox
              checked={values.IsNotResident}
              label={t('Нерезидент')}
              onChange={(event) => onFieldChange('IsNotResident', event.currentTarget.checked)}
            />
          </Group>
        </Stack>
      </SupplierSheetSection>
    </form>
  )
}

function BankDetailsForm({
  values,
  onFieldChange,
  onSubmit,
}: {
  values: SupplyOrganizationBankFormValues
  onFieldChange: <K extends keyof SupplyOrganizationBankFormValues>(
    key: K,
    value: SupplyOrganizationBankFormValues[K],
  ) => void
  onSubmit: () => Promise<void>
}) {
  const { t } = useI18n()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void onSubmit()
  }

  return (
    <form id="supplier-organization-bank-form" noValidate onSubmit={submit}>
      <SupplierSheetSection title={t('Банківські реквізити')}>
        <Stack className="app-compact-form" gap={8}>
          <div className="supplier-organization-form-grid supplier-organization-form-grid--bank">
            <TextInput label={t('Банківські реквізити')} value={values.Requisites} onChange={(event) => onFieldChange('Requisites', event.currentTarget.value)} />
            <TextInput label={t('Номер рахунку')} value={values.AccountNumber} onChange={(event) => onFieldChange('AccountNumber', event.currentTarget.value)} />
            <TextInput label={t('Банк')} value={values.Bank} onChange={(event) => onFieldChange('Bank', event.currentTarget.value)} />
            <TextInput label="BankAccount" value={values.BankAccount} onChange={(event) => onFieldChange('BankAccount', event.currentTarget.value)} />
            <TextInput label="Swift" value={values.Swift} onChange={(event) => onFieldChange('Swift', event.currentTarget.value)} />
            <TextInput label={t('Swift/BIC')} value={values.SwiftBic} onChange={(event) => onFieldChange('SwiftBic', event.currentTarget.value)} />
            <TextInput label={t('Банк бенефіціара')} value={values.BeneficiaryBank} onChange={(event) => onFieldChange('BeneficiaryBank', event.currentTarget.value)} />
            <TextInput label={t('Банк-посередник')} value={values.IntermediaryBank} onChange={(event) => onFieldChange('IntermediaryBank', event.currentTarget.value)} />
            <TextInput label={t('Бенефіціар')} value={values.Beneficiary} onChange={(event) => onFieldChange('Beneficiary', event.currentTarget.value)} />
            <TextInput label="BankAccountEUR" value={values.BankAccountEUR} onChange={(event) => onFieldChange('BankAccountEUR', event.currentTarget.value)} />
          </div>
        </Stack>
      </SupplierSheetSection>
    </form>
  )
}

function ContactPersonForm({
  errors,
  values,
  onFieldChange,
  onSubmit,
}: {
  errors: SupplierOrganizationFormErrors<SupplyOrganizationContactFormValues>
  values: SupplyOrganizationContactFormValues
  onFieldChange: <K extends keyof SupplyOrganizationContactFormValues>(
    key: K,
    value: SupplyOrganizationContactFormValues[K],
  ) => void
  onSubmit: () => Promise<void>
}) {
  const { t } = useI18n()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void onSubmit()
  }

  return (
    <form id="supplier-organization-contact-form" noValidate onSubmit={submit}>
      <SupplierSheetSection title={t('Контактна особа')}>
        <Stack className="app-compact-form" gap={8}>
          <div className="supplier-organization-form-grid supplier-organization-form-grid--contact">
            <TextInput label={t('ПІБ')} value={values.ContactPersonName} onChange={(event) => onFieldChange('ContactPersonName', event.currentTarget.value)} />
            <TextInput label={t('Телефон')} value={values.ContactPersonPhone} onChange={(event) => onFieldChange('ContactPersonPhone', event.currentTarget.value)} />
            <TextInput
              error={errors.ContactPersonEmail ? t(errors.ContactPersonEmail) : undefined}
              label={t('Email')}
              type="email"
              value={values.ContactPersonEmail}
              onChange={(event) => onFieldChange('ContactPersonEmail', event.currentTarget.value)}
            />
            <TextInput label="Viber" value={values.ContactPersonViber} onChange={(event) => onFieldChange('ContactPersonViber', event.currentTarget.value)} />
            <TextInput label="Skype" value={values.ContactPersonSkype} onChange={(event) => onFieldChange('ContactPersonSkype', event.currentTarget.value)} />
            <TextInput label={t('Коментар')} value={values.ContactPersonComment} onChange={(event) => onFieldChange('ContactPersonComment', event.currentTarget.value)} />
          </div>
        </Stack>
      </SupplierSheetSection>
    </form>
  )
}

function AgreementsPanel({
  canCreateAgreement,
  canEditAgreement,
  currencies,
  isLoading,
  isSaving,
  organization,
  ownerOrganizations,
  onError,
  onReload,
  setSaving,
}: {
  canCreateAgreement: boolean
  canEditAgreement: boolean
  currencies: Currency[]
  isLoading: boolean
  isSaving: boolean
  organization: SupplyOrganization
  ownerOrganizations: Organization[]
  onError: (value: string | null) => void
  onReload: () => Promise<void>
  setSaving: (value: boolean) => void
}) {
  const { t } = useI18n()
  const [editor, setEditorState] = useValueState<SupplyOrganizationAgreement | null>(null)
  const [editorRevision, setEditorRevision] = useValueState(0)
  const agreementMutationRef = useRef(false)
  const agreements = organization.SupplyOrganizationAgreements || []
  const columns = useAgreementColumns(canEditAgreement ? (agreement) => setEditor(agreement) : undefined)

  useEffect(() => {
    if (!editor) {
      return
    }

    const hasRequiredPermission = isPersistedSupplyOrganizationAgreement(editor)
      ? canEditAgreement
      : canCreateAgreement

    if (!hasRequiredPermission) {
      setEditorState(null)
      setEditorRevision((current) => current + 1)
    }
  }, [canCreateAgreement, canEditAgreement, editor, setEditorRevision, setEditorState])

  function setEditor(nextEditor: SupplyOrganizationAgreement | null) {
    setEditorState(nextEditor)
    setEditorRevision((current) => current + 1)
  }

  async function saveAgreement(values: SupplyOrganizationAgreementFormValues) {
    const isPersisted = isPersistedSupplyOrganizationAgreement(editor)
    const hasRequiredPermission = isPersisted ? canEditAgreement : canCreateAgreement

    if (!hasRequiredPermission) {
      onError(t('Недостатньо прав для збереження договору'))
      return
    }

    const validationError = firstSupplierOrganizationValidationError(
      validateSupplyOrganizationAgreementForm(values),
    )

    if (validationError) {
      onError(t(validationError))
      return
    }

    const selectedOrganization = findEntity(ownerOrganizations, values.organizationId)
    const selectedCurrency = findEntity(currencies, values.currencyId)

    if (!selectedOrganization || !selectedCurrency) {
      onError(t('Оберіть організацію і валюту'))
      return
    }

    const supplyOrganizationId = organization.Id || editor?.SupplyOrganizationId

    if (!Number.isInteger(supplyOrganizationId) || Number(supplyOrganizationId) <= 0) {
      onError(t('Не вдалося визначити постачальника для договору. Оновіть картку та спробуйте ще раз.'))
      return
    }

    if (agreementMutationRef.current) {
      return
    }

    agreementMutationRef.current = true
    setSaving(true)
    onError(null)

    try {
      const payload: SupplyOrganizationAgreement = {
        ...(editor || {}),
        Currency: selectedCurrency,
        ExistFrom: values.existFrom,
        ExistTo: values.existTo,
        Name: values.name.trim(),
        Number: values.number.trim(),
        Organization: selectedOrganization,
        SupplyOrganizationId: supplyOrganizationId,
        SupplyOrganizationDocuments: editor?.SupplyOrganizationDocuments || [],
      }

      if (isPersisted) {
        await editSupplierOrganizationAgreement(payload, values.files)
      } else {
        await createSupplierOrganizationAgreement(payload, values.files)
      }

      notifications.show({ color: 'green', message: t('Договір збережено') })
      setEditor(null)
      await onReload()
    } catch (saveError) {
      onError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти договір'))
    } finally {
      agreementMutationRef.current = false
      setSaving(false)
    }
  }

  async function markDocumentDeleted(agreement: SupplyOrganizationAgreement, document: SupplyOrganizationDocument) {
    if (!canEditAgreement) {
      onError(t('Недостатньо прав для редагування документів договору'))
      return
    }

    if (agreementMutationRef.current) {
      return
    }

    agreementMutationRef.current = true
    setSaving(true)
    onError(null)

    try {
      await editSupplierOrganizationAgreement({
        ...agreement,
        SupplyOrganizationId: agreement.SupplyOrganizationId || organization.Id,
        SupplyOrganizationDocuments: (agreement.SupplyOrganizationDocuments || []).map((item) =>
          documentMatches(item, document) ? { ...item, Deleted: true } : item,
        ),
      })
      notifications.show({ color: 'green', message: t('Документ видалено') })
      await onReload()
    } catch (deleteError) {
      onError(deleteError instanceof Error ? deleteError.message : t('Не вдалося видалити документ'))
    } finally {
      agreementMutationRef.current = false
      setSaving(false)
    }
  }

  return (
    <SupplierSheetSection
      title={t('Договори')}
      actions={
        <>
          <Badge color="blue" variant="light">
            {t('Договорів')}: {agreements.length}
          </Badge>
          {canCreateAgreement ? (
            <Button color={CREATE_ACTION_COLOR} leftSection={<Plus size={16} />} size="xs" onClick={() => setEditor(createEmptyAgreement())}>
              {t('Новий договір')}
            </Button>
          ) : null}
        </>
      }
    >
      <DataTable
        columns={columns}
        data={agreements}
        defaultLayout={AGREEMENTS_TABLE_DEFAULT_LAYOUT}
        emptyText={t('Договорів немає')}
        getRowId={(agreement, index) => String(agreement.NetUid || agreement.Id || index)}
        isLoading={isLoading}
        layoutVersion="supplier-organization-agreements-1"
        maxHeight={420}
        minWidth={900}
        showToolbar={false}
        tableId={`supplier-organization-agreements-${organization.NetUid || organization.Id || 'new'}`}
        onRowClick={canEditAgreement ? setEditor : undefined}
      />
      {editor && (isPersistedSupplyOrganizationAgreement(editor) ? canEditAgreement : canCreateAgreement) ? (
        <AgreementDrawer
          key={`agreement-${editorRevision}-${getLookupKey(ownerOrganizations)}-${getLookupKey(currencies)}`}
          currencies={currencies}
          editor={editor}
          isSubmitting={isSaving}
          ownerOrganizations={ownerOrganizations}
          onClose={() => setEditor(null)}
          onDeleteDocument={markDocumentDeleted}
          onSubmit={saveAgreement}
        />
      ) : null}
    </SupplierSheetSection>
  )
}

function useAgreementColumns(onEdit?: (agreement: SupplyOrganizationAgreement) => void): DataTableColumn<SupplyOrganizationAgreement>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<SupplyOrganizationAgreement>[]>(
    () => [
      {
        id: 'name',
        header: t('Назва'),
        width: 230,
        minWidth: 180,
        accessor: (agreement) => agreement.Name,
        cell: (agreement) => <Text fw={600}>{displayValue(agreement.Name)}</Text>,
      },
      {
        id: 'number',
        header: t('Номер'),
        width: 150,
        minWidth: 120,
        accessor: (agreement) => agreement.Number,
        cell: (agreement) => <TableChip tone="document" value={displayValue(agreement.Number)} />,
      },
      {
        id: 'organization',
        header: t('Організація'),
        width: 190,
        minWidth: 150,
        accessor: (agreement) => agreement.Organization?.Name,
        cell: (agreement) => <TableChip tone="product" value={getOrganizationDisplayName(agreement.Organization)} />,
      },
      {
        id: 'currency',
        header: t('Валюта'),
        width: 110,
        minWidth: 90,
        accessor: (agreement) => agreement.Currency?.Code,
        cell: (agreement) => <TableChip tone="source" value={displayValue(agreement.Currency?.Code || agreement.Currency?.Name)} />,
      },
      {
        id: 'amount',
        header: t('Сума'),
        width: 125,
        minWidth: 110,
        align: 'right',
        accessor: (agreement) => agreement.CurrentAmount,
        cell: (agreement) => formatMoney(agreement.CurrentAmount),
      },
      {
        id: 'amountEuro',
        header: t('Сума EUR'),
        width: 125,
        minWidth: 110,
        align: 'right',
        accessor: (agreement) => agreement.CurrentEuroAmount,
        cell: (agreement) => formatMoney(agreement.CurrentEuroAmount),
      },
      {
        id: 'documents',
        header: t('Документи'),
        width: 120,
        minWidth: 105,
        align: 'right',
        enableSorting: false,
        cell: (agreement) => {
          const documentCount = (agreement.SupplyOrganizationDocuments || []).filter((document) => !document.Deleted).length

          return onEdit ? (
            <Button size="xs" variant="subtle" onClick={() => onEdit(agreement)}>
              {documentCount}
            </Button>
          ) : <Text size="sm">{documentCount}</Text>
        },
      },
    ],
    [onEdit, t],
  )
}

function AgreementDrawer({
  currencies,
  editor,
  isSubmitting,
  ownerOrganizations,
  onClose,
  onDeleteDocument,
  onSubmit,
}: {
  currencies: Currency[]
  editor: SupplyOrganizationAgreement | null
  isSubmitting: boolean
  ownerOrganizations: Organization[]
  onClose: () => void
  onDeleteDocument: (agreement: SupplyOrganizationAgreement, document: SupplyOrganizationDocument) => void
  onSubmit: (values: SupplyOrganizationAgreementFormValues) => void
}) {
  const { t } = useI18n()
  const [values, setValues] = useValueState(() => toAgreementFormValues(editor, ownerOrganizations, currencies, t))
  const [errors, setErrors] = useValueState<SupplierOrganizationFormErrors<SupplyOrganizationAgreementFormValues>>({})

  function setField<K extends keyof SupplyOrganizationAgreementFormValues>(
    key: K,
    value: SupplyOrganizationAgreementFormValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextErrors = validateSupplyOrganizationAgreementForm(values)
    setErrors(nextErrors)

    if (firstSupplierOrganizationValidationError(nextErrors)) {
      return
    }

    onSubmit(values)
  }

  const documents = (editor?.SupplyOrganizationDocuments || []).filter((document) => !document.Deleted)

  return (
    <AppModal
      opened={Boolean(editor)}
      size={680}
      className="supplier-agreement-modal"
      title={isPersistedSupplyOrganizationAgreement(editor) ? `${t('Редагувати договір')}: ${displayValue(editor?.Name)}` : t('Новий договір')}
      onClose={onClose}
    >
      <form id="supplier-organization-agreement-form" onSubmit={submit}>
        <Stack className="app-compact-form" gap={8}>
          <Card className="app-section-card" withBorder>
            <Stack gap={8}>
              <TextInput
                error={errors.name ? t(errors.name) : undefined}
                label={t('Назва')}
                required
                value={values.name}
                onChange={(event) => setField('name', event.currentTarget.value)}
              />
              <TextInput label={t('Номер договору')} value={values.number} onChange={(event) => setField('number', event.currentTarget.value)} />
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={8}>
                <Select
                  data={ownerOrganizations.map((organization) => ({
                    label: displayValue(organization.Name),
                    value: entityKey(organization),
                  }))}
                  error={errors.organizationId ? t(errors.organizationId) : undefined}
                  renderOption={({ option }) => <TableChip tone="product" value={option.label} />}
                  label={t('Організація')}
                  required
                  searchable
                  value={values.organizationId || null}
                  onChange={(value) => setField('organizationId', value || '')}
                />
                <Select
                  data={currencies.map((currency) => ({
                    label: getCurrencyLabel(currency),
                    value: entityKey(currency),
                  }))}
                  error={errors.currencyId ? t(errors.currencyId) : undefined}
                  renderOption={({ option }) => <TableChip tone="source" value={option.label} />}
                  label={t('Валюта')}
                  required
                  searchable
                  value={values.currencyId || null}
                  onChange={(value) => setField('currencyId', value || '')}
                />
                <AppDateInput
                  error={errors.existFrom ? t(errors.existFrom) : undefined}
                  label={t('Діє з')}
                  max={values.existTo || undefined}
                  type="date"
                  value={values.existFrom}
                  onChange={(event) => setField('existFrom', event.currentTarget.value)}
                />
                <AppDateInput
                  error={errors.existTo ? t(errors.existTo) : undefined}
                  label={t('Діє до')}
                  min={values.existFrom || undefined}
                  type="date"
                  value={values.existTo}
                  onChange={(event) => setField('existTo', event.currentTarget.value)}
                />
              </SimpleGrid>

              <Divider label={t('Документи')} />
              <Stack className="supplier-agreement-documents" gap={8}>
                {documents.map((document) => {
                  const documentUrl = getSupplierAgreementDocumentUrl(document)
                  const documentPdfUrl = getSupplierAgreementDocumentPdfUrl(document)
                  const documentName = getDocumentName(document)

                  return (
                    <Group key={getSupplierAgreementDocumentKey(document, documentName)} justify="space-between" wrap="nowrap">
                      <Group gap="xs" wrap="nowrap">
                        <File size={16} />
                        <Text className="supplier-agreement-document-name" size="xs">{displayValue(documentName)}</Text>
                      </Group>
                      <Group gap={4} wrap="nowrap">
                        {documentUrl && (
                          <Tooltip label={t('Документ')}>
                            <ActionIcon component="a" href={getDocumentHref(documentUrl)} target="_blank" rel="noreferrer" aria-label={t('Документ')} size="sm" variant="subtle">
                              <FileSpreadsheet size={16} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                        {documentPdfUrl && (
                          <Tooltip label={t('PDF')}>
                            <ActionIcon component="a" href={getDocumentHref(documentPdfUrl)} target="_blank" rel="noreferrer" aria-label={t('PDF')} size="sm" variant="subtle">
                              <FileText size={16} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                        {editor && (
                          <Tooltip label={t('Видалити')}>
                            <ActionIcon aria-label={t('Видалити документ')} color="red" size="sm" variant="subtle" onClick={() => onDeleteDocument(editor, document)}>
                              <Trash2 size={16} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                      </Group>
                    </Group>
                  )
                })}
                {documents.length === 0 && <Text c="dimmed" size="sm">{t('Документів немає')}</Text>}
              </Stack>

              <FileInput
                clearable
                label={t('Додати файли')}
                leftSection={<Upload size={16} />}
                multiple
                value={values.files}
                onChange={(files) => setField('files', files || [])}
              />

            </Stack>
          </Card>
          <AppModalFooter>
            <Button color="gray" leftSection={<X size={16} />} variant="default" onClick={onClose}>
              {t('Скасувати')}
            </Button>
            <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSubmitting} type="submit">
              {t('Зберегти')}
            </Button>
          </AppModalFooter>
        </Stack>
      </form>
    </AppModal>
  )
}

function DeleteModal({
  isSubmitting,
  opened,
  organization,
  onClose,
  onConfirm,
}: {
  isSubmitting: boolean
  opened: boolean
  organization: SupplyOrganization
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useI18n()

  return (
    <AppModal centered opened={opened} title={t('Видалити постачальника послуг')} onClose={onClose}>
      <Stack className="app-compact-form" gap="md">
        <Text>
          {t('Видалити')} <Text span fw={700}>{displayValue(organization.Name)}</Text>?
        </Text>
        <AppModalFooter>
          <Button color="gray" variant="default" onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button color="red" loading={isSubmitting} onClick={onConfirm}>
            {t('Видалити')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function createEmptySupplyOrganization(): SupplyOrganization {
  return {
    Address: '',
    EmailAddress: '',
    IsAgreementReceived: false,
    IsBillReceived: false,
    IsNotResident: false,
    Name: '',
    PhoneNumber: '',
    SROI: '',
    SupplyOrganizationAgreements: [],
    TIN: '',
    USREOU: '',
  }
}

function createEmptyAgreement(): SupplyOrganizationAgreement {
  const now = new Date()
  const to = new Date()
  to.setFullYear(to.getFullYear() + 1)

  return {
    ExistFrom: formatLocalDate(now),
    ExistTo: formatLocalDate(to),
    Name: '',
    Number: '',
    SupplyOrganizationDocuments: [],
  }
}

function toGeneralFormValues(organization: SupplyOrganization): SupplyOrganizationGeneralFormValues {
  return {
    Address: organization.Address || '',
    EmailAddress: organization.EmailAddress || '',
    IsAgreementReceived: Boolean(organization.IsAgreementReceived),
    IsBillReceived: Boolean(organization.IsBillReceived),
    IsNotResident: Boolean(organization.IsNotResident),
    Name: organization.Name || '',
    PhoneNumber: organization.PhoneNumber || '',
    SROI: organization.SROI || '',
    TIN: organization.TIN || '',
    USREOU: organization.USREOU || '',
  }
}

function toBankFormValues(organization: SupplyOrganization): SupplyOrganizationBankFormValues {
  return {
    AccountNumber: organization.AccountNumber || '',
    Bank: organization.Bank || '',
    BankAccount: organization.BankAccount || '',
    BankAccountEUR: organization.BankAccountEUR || '',
    Beneficiary: organization.Beneficiary || '',
    BeneficiaryBank: organization.BeneficiaryBank || '',
    IntermediaryBank: organization.IntermediaryBank || '',
    Requisites: organization.Requisites || '',
    Swift: organization.Swift || '',
    SwiftBic: organization.SwiftBic || '',
  }
}

function toContactFormValues(organization: SupplyOrganization): SupplyOrganizationContactFormValues {
  return {
    ContactPersonComment: organization.ContactPersonComment || '',
    ContactPersonEmail: organization.ContactPersonEmail || '',
    ContactPersonName: organization.ContactPersonName || '',
    ContactPersonPhone: organization.ContactPersonPhone || '',
    ContactPersonSkype: organization.ContactPersonSkype || '',
    ContactPersonViber: organization.ContactPersonViber || '',
  }
}

function toAgreementFormValues(
  agreement: SupplyOrganizationAgreement | null,
  organizations: Organization[],
  currencies: Currency[],
  t: TranslateFunction,
): SupplyOrganizationAgreementFormValues {
  const emptyAgreement = createEmptyAgreement()

  return {
    currencyId: entityKey(agreement?.Currency) || entityKey(currencies[0]),
    existFrom: normalizeDateInput(agreement?.ExistFrom) || emptyAgreement.ExistFrom || '',
    existTo: normalizeDateInput(agreement?.ExistTo) || emptyAgreement.ExistTo || '',
    files: [],
    name: agreement?.Name || (agreement?.Id ? '' : t('Основний договір')),
    number: agreement?.Number || '',
    organizationId: entityKey(agreement?.Organization) || entityKey(organizations[0]),
  }
}

function findEntity<TEntity extends { Id?: number; NetUid?: string }>(items: TEntity[], key: string): TEntity | null {
  return items.find((item) => entityKey(item) === key) || null
}

function getLookupKey<TEntity extends { Id?: number; NetUid?: string }>(items: TEntity[]): string {
  return items.map(entityKey).join('|')
}

function entityKey(entity?: { Id?: number; NetUid?: string } | null): string {
  if (!entity) {
    return ''
  }

  return entity.NetUid || (entity.Id ? String(entity.Id) : '')
}

function getCurrencyLabel(currency: Currency): string {
  return [currency.Code, currency.Name].filter(Boolean).join(' - ') || displayValue(currency.Id)
}

function documentMatches(left: SupplyOrganizationDocument, right: SupplyOrganizationDocument): boolean {
  if (left.NetUid && right.NetUid) {
    return left.NetUid === right.NetUid
  }

  if (left.Id && right.Id) {
    return left.Id === right.Id
  }

  const leftUrl = getSupplierAgreementDocumentUrl(left)
  const rightUrl = getSupplierAgreementDocumentUrl(right)

  return Boolean(leftUrl && leftUrl === rightUrl)
}

function getDocumentName(document: SupplyOrganizationDocument): string {
  return document.Name || document.FileName || getSupplierAgreementDocumentUrl(document) || getSupplierAgreementDocumentPdfUrl(document) || ''
}

function getSupplierAgreementDocumentUrl(document: SupplyOrganizationDocument): string | undefined {
  return document.DocumentURL || document.DocumentUrl || document.URL || document.Url || document.url
}

function getSupplierAgreementDocumentPdfUrl(document: SupplyOrganizationDocument): string | undefined {
  return document.PdfDocumentURL || document.PdfDocumentUrl
}

function getSupplierAgreementDocumentKey(document: SupplyOrganizationDocument, documentName: string): string {
  return document.NetUid
    || (document.Id ? String(document.Id) : undefined)
    || getSupplierAgreementDocumentUrl(document)
    || getSupplierAgreementDocumentPdfUrl(document)
    || documentName
}

function normalizeDateInput(value?: string): string {
  if (!value) {
    return ''
  }

  const trimmed = value.trim()
  const datePrefix = trimmed.match(/^(\d{4}-\d{2}-\d{2})/)
  if (datePrefix) {
    return datePrefix[1]
  }

  const date = new Date(trimmed)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  return formatLocalDate(date)
}

function formatMoney(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : '—'
}

function displayValue(value?: string | number | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '—'
  }

  return value || '—'
}
