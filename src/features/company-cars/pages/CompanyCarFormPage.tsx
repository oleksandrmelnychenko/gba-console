import { useBusyState } from '../../../shared/hooks/useBusyState'
import {
  Alert,
  Button,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Save, Trash2 } from 'lucide-react'
import { type FormEvent, useEffect, useMemo, useReducer } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { getOverlayReturnTarget, useCloseOverlay } from '../../../shared/routing/overlayNavigation'
import { DocumentDetailChip, DocumentDetailLayout, DocumentDetailSummary, DocumentDetailMetric, DocumentDetailSection } from '../../../shared/ui/document-detail/DocumentDetail'
import './company-car-form-page.css'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useAuth } from '../../auth/useAuth'
import { PermissionGate } from '../../auth/components/PermissionGate'
import {
  createCompanyCar,
  deleteCompanyCar,
  getCompanyCarForEdit,
  getCompanyCarOrganizations,
  updateCompanyCar,
} from '../api/companyCarsApi'
import {
  COMPANY_CAR_CREATE_PERMISSION,
  COMPANY_CAR_DELETE_PERMISSION,
  COMPANY_CAR_EDIT_PERMISSION,
} from '../permissions'
import type { CompanyCar, CompanyCarPayload, Organization } from '../types'

type LocationState = {
  returnPath?: string
}

type CompanyCarFormState = {
  carBrand: string
  fuelAmount: string
  inCityConsumption: string
  licensePlate: string
  mileage: string
  mixedModeConsumption: string
  organizationNetUid: string
  outsideCityConsumption: string
  tankCapacity: string
}

type CompanyCarFormPageState = {
  companyCar: CompanyCar
  error: string | null
  form: CompanyCarFormState
  isLoading: boolean
  organizations: Organization[]
}

type CompanyCarFormPageAction =
  | { type: 'failed'; error: string }
  | { type: 'loaded'; companyCar: CompanyCar; form: CompanyCarFormState; organizations: Organization[] }
  | { type: 'patch-form'; patch: Partial<CompanyCarFormState> }
  | { type: 'set-company-car'; companyCar: CompanyCar }
  | { type: 'set-error'; error: string | null }
  | { type: 'start-loading' }

const COMPANY_CARS_PATH = '/accounting/company-cars'

export function CompanyCarFormPage() {
  const { id } = useParams<{ id?: string }>()
  const permissionKey = id ? COMPANY_CAR_EDIT_PERMISSION : COMPANY_CAR_CREATE_PERMISSION

  return (
    <PermissionGate permissionKey={permissionKey} fallback={<CompanyCarFormPermissionDenied />}>
      <CompanyCarFormPageContent />
    </PermissionGate>
  )
}

function CompanyCarFormPermissionDenied() {
  const { t } = useI18n()

  return (
    <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
      {t('У вашої ролі немає права на цю дію з автомобілем компанії.')}
    </Alert>
  )
}

function CompanyCarFormPageContent() {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const { id } = useParams<{ id?: string }>()
  const routeLocation = useLocation()
  const navigate = useNavigate()
  const locationState = routeLocation.state as LocationState | null
  const returnPath = locationState?.returnPath || COMPANY_CARS_PATH
  const closeOverlay = useCloseOverlay(returnPath)
  const isEditMode = Boolean(id)
  const [pageState, dispatchPageState] = useReducer(companyCarFormPageReducer, undefined, createCompanyCarFormPageState)
  const { companyCar, error, form, isLoading, organizations } = pageState
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [isDeleting, setDeleting, tryStartDeleting] = useBusyState()
  const [deleteModalOpened, setDeleteModalOpened] = useValueState(false)
  const canSave = hasPermission(isEditMode ? COMPANY_CAR_EDIT_PERMISSION : COMPANY_CAR_CREATE_PERMISSION)
  const canDelete = isEditMode && hasPermission(COMPANY_CAR_DELETE_PERMISSION)

  useEffect(() => {
    const controller = new AbortController()
    dispatchPageState({ type: 'start-loading' })

    void Promise.all([
      getCompanyCarOrganizations(),
      id ? getCompanyCarForEdit(id) : Promise.resolve(null),
    ])
      .then(([nextOrganizations, nextCompanyCar]) => {
        if (controller.signal.aborted) {
          return
        }

        const initialCompanyCar = nextCompanyCar || createEmptyCompanyCar()
        const initialOrganization = initialCompanyCar.Organization || null
        dispatchPageState({
          companyCar: initialCompanyCar,
          form: nextCompanyCar ? toFormState(nextCompanyCar, initialOrganization) : createEmptyForm(),
          organizations: includeEntity(nextOrganizations, initialOrganization),
          type: 'loaded',
        })
      })
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted && !isAbortError(loadError)) {
          dispatchPageState({
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити автомобіль компанії'),
            type: 'failed',
          })
        }
      })

    return () => controller.abort()
  }, [id, t])

  const organizationOptions = useMemo(
    () => toSelectOptions(organizations, (organization) => organization.Name || organization.FullName),
    [organizations],
  )
  const selectedOrganization = useMemo(
    () => organizations.find((organization) => getEntityValue(organization) === form.organizationNetUid) || null,
    [form.organizationNetUid, organizations],
  )

  function updateForm(patch: Partial<CompanyCarFormState>) {
    dispatchPageState({ patch, type: 'patch-form' })
  }

  function handleCancel() {
    if (isSaving || isDeleting) {
      return
    }

    closeOverlay()
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const savePermission = isEditMode ? COMPANY_CAR_EDIT_PERMISSION : COMPANY_CAR_CREATE_PERMISSION
    if (!hasPermission(savePermission)) {
      dispatchPageState({ error: t('Немає прав для збереження автомобіля компанії'), type: 'set-error' })
      return
    }

    const parsedMileage = parseOptionalDecimal(form.mileage)
    const parsedFuelAmount = parseOptionalDecimal(form.fuelAmount)
    const parsedTankCapacity = parseOptionalDecimal(form.tankCapacity)
    const inCityConsumption = parseDecimal(form.inCityConsumption)
    const outsideCityConsumption = parseDecimal(form.outsideCityConsumption)
    const mixedModeConsumption = parseDecimal(form.mixedModeConsumption)

    if (parsedFuelAmount === null || parsedFuelAmount < 0) {
      dispatchPageState({ error: t('Введіть кількість пального'), type: 'set-error' })
      return
    }

    if (parsedMileage === null || parsedMileage < 0) {
      dispatchPageState({ error: t('Введіть пробіг'), type: 'set-error' })
      return
    }

    const fuelAmount = parsedFuelAmount
    const mileage = parsedMileage
    const tankCapacity = parsedTankCapacity ?? 0

    if (tankCapacity < 0 || inCityConsumption < 0 || outsideCityConsumption < 0 || mixedModeConsumption < 0) {
      dispatchPageState({ error: t('Значення не можуть бути відʼємними'), type: 'set-error' })
      return
    }

    if (tankCapacity > 0 && tankCapacity < fuelAmount) {
      dispatchPageState({ error: t('Вміст баку менший ніж кількість топлива'), type: 'set-error' })
      return
    }

    const payload: CompanyCarPayload = {
      ...companyCar,
      CarBrand: form.carBrand,
      FuelAmount: fuelAmount,
      InCityConsumption: inCityConsumption,
      LicensePlate: form.licensePlate,
      Mileage: mileage,
      MixedModeConsumption: mixedModeConsumption,
      Organization: selectedOrganization,
      OutsideCityConsumption: outsideCityConsumption,
      TankCapacity: tankCapacity,
    }

    if (!tryStartSaving()) {
      return
    }
    dispatchPageState({ error: null, type: 'set-error' })

    try {
      const savedCompanyCar = isEditMode ? await updateCompanyCar(payload) : await createCompanyCar(payload)

      dispatchPageState({ companyCar: savedCompanyCar || payload, type: 'set-company-car' })
      notifications.show({
        color: 'green',
        message: isEditMode ? t('Автомобіль компанії оновлено') : t('Автомобіль компанії створено'),
      })
      navigate(getOverlayReturnTarget(routeLocation, returnPath).to, { replace: true, state: { mutated: true } })
    } catch (saveError) {
      dispatchPageState({
        error: saveError instanceof Error ? saveError.message : t('Не вдалося зберегти автомобіль компанії'),
        type: 'set-error',
      })
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!hasPermission(COMPANY_CAR_DELETE_PERMISSION)) {
      dispatchPageState({ error: t('Немає прав для видалення автомобіля компанії'), type: 'set-error' })
      return
    }

    if (!companyCar.NetUid) {
      return
    }

    if (!tryStartDeleting()) {
      return
    }
    dispatchPageState({ error: null, type: 'set-error' })

    try {
      await deleteCompanyCar(companyCar.NetUid)
      notifications.show({ color: 'green', message: t('Автомобіль компанії видалено') })
      navigate(getOverlayReturnTarget(routeLocation, returnPath).to, { replace: true, state: { mutated: true } })
    } catch (deleteError) {
      dispatchPageState({
        error: deleteError instanceof Error ? deleteError.message : t('Не вдалося видалити автомобіль компанії'),
        type: 'set-error',
      })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <AppModal
      opened
      size={860}
      className="company-car-form-sheet app-compact-form"
      title={isEditMode ? t('Автомобіль компанії') : t('Завести нову машину компанії')}
      onClose={handleCancel}
    >
      <form id="company-car-form" onSubmit={handleSubmit}>
        <Stack className="app-compact-form" gap={8}>
          {error && (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              {error}
            </Alert>
          )}

          {!canSave && (
            <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
              {t('Немає прав для збереження автомобіля компанії')}
            </Alert>
          )}

          <DocumentDetailLayout
            variant="inventory"
            summary={
              <DocumentDetailSummary
                variant="inventory"
                eyebrow={t('Автомобіль компанії')}
                title={form.licensePlate || t('Нове авто')}
                meta={form.carBrand ? <DocumentDetailChip>{form.carBrand}</DocumentDetailChip> : null}
                metrics={<>
                  <DocumentDetailMetric label={t('Показники одометра')} value={form.mileage || '—'} suffix="км" />
                  <DocumentDetailMetric label={t('Кількість пального')} value={form.fuelAmount || '—'} suffix="л" />
                </>}
              />
            }
          >
            <DocumentDetailSection title={t('Автомобіль та організація')} stacked>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={8}>
                <div className="company-car-form-organization"><Select
            clearable
            searchable
            data={organizationOptions}
            disabled={isLoading || isSaving}
            label={t('Організація')}
            placeholder={t('Оберіть організацію')}
            value={form.organizationNetUid || null}
            onChange={(value) => updateForm({ organizationNetUid: value || '' })}
          /></div>
                <TextInput
              disabled={isLoading || isSaving}
              label={t('Марка автомобіля')}
              value={form.carBrand}
              onChange={(event) => updateForm({ carBrand: event.currentTarget.value })}
            />
                <TextInput
              disabled={isLoading || isSaving}
              label={t('№ Авто')}
              value={form.licensePlate}
              onChange={(event) => updateForm({ licensePlate: event.currentTarget.value })}
            />
              </SimpleGrid>
            </DocumentDetailSection>
            <DocumentDetailSection title={t('Пальне та пробіг')} stacked>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={8}>
                <TextInput
              disabled={isLoading || isSaving}
              label={t('Вмістимість баку')}
              value={form.tankCapacity}
              onChange={(event) => updateForm({ tankCapacity: event.currentTarget.value })}
            />
                <TextInput
              disabled={isLoading || isSaving}
              label={t('Кількість пального')}
              value={form.fuelAmount}
              onChange={(event) => updateForm({ fuelAmount: event.currentTarget.value })}
            />
                <TextInput
              disabled={isLoading || isSaving}
              label={t('Показники одометра')}
              value={form.mileage}
              onChange={(event) => updateForm({ mileage: event.currentTarget.value })}
            />
              </SimpleGrid>
            </DocumentDetailSection>
            <DocumentDetailSection title={t('Витрати пального')} stacked>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={8}>
                <TextInput
              disabled={isLoading || isSaving}
              label={t('Розхід по місту на 100 км')}
              value={form.inCityConsumption}
              onChange={(event) => updateForm({ inCityConsumption: event.currentTarget.value })}
            />
                <TextInput
              disabled={isLoading || isSaving}
              label={t('Розхід по трасі на 100 км')}
              value={form.outsideCityConsumption}
              onChange={(event) => updateForm({ outsideCityConsumption: event.currentTarget.value })}
            />
                <TextInput
              disabled={isLoading || isSaving}
              label={t('Змішаний розхід')}
              value={form.mixedModeConsumption}
              onChange={(event) => updateForm({ mixedModeConsumption: event.currentTarget.value })}
            />
              </SimpleGrid>
            </DocumentDetailSection>
          </DocumentDetailLayout>
        </Stack>
      </form>
      <AppModalFooter>
        <Group gap="xs">
          <Button color="gray" variant="default" disabled={isSaving || isDeleting} onClick={handleCancel}>{t('Скасувати')}</Button>
          {isEditMode && canDelete && (
            <Button
              color="red"
              disabled={isLoading || !companyCar.NetUid}
              leftSection={<Trash2 size={16} />}
              loading={isDeleting}
              type="button"
              variant="light"
              onClick={() => setDeleteModalOpened(true)}
            >
              {t('Видалити')}
            </Button>
          )}
          <Button
            color={CREATE_ACTION_COLOR}
            disabled={isLoading || !canSave}
            form="company-car-form"
            leftSection={<Save size={16} />}
            loading={isSaving}
            type="submit"
          >
            {t('Зберегти')}
          </Button>
        </Group>
      </AppModalFooter>

      <AppModal
        centered
        opened={deleteModalOpened}
        title={t('Видалити автомобіль компанії')}
        onClose={() => setDeleteModalOpened(false)}
      >
        <Stack gap={8}>
          <Text>
            {t('Видалити автомобіль')} <Text span fw={600}>{form.carBrand || form.licensePlate || t('Без назви')}</Text>?
          </Text>
          <AppModalFooter>
            <Button color="gray" disabled={isDeleting} variant="default" onClick={() => setDeleteModalOpened(false)}>
              {t('Скасувати')}
            </Button>
            <Button color="red" leftSection={<Trash2 size={16} />} loading={isDeleting} onClick={handleDelete}>
              {t('Видалити')}
            </Button>
          </AppModalFooter>
        </Stack>
      </AppModal>
    </AppModal>
  )
}

function createCompanyCarFormPageState(): CompanyCarFormPageState {
  return {
    companyCar: createEmptyCompanyCar(),
    error: null,
    form: createEmptyForm(),
    isLoading: true,
    organizations: [],
  }
}

function companyCarFormPageReducer(
  state: CompanyCarFormPageState,
  action: CompanyCarFormPageAction,
): CompanyCarFormPageState {
  switch (action.type) {
    case 'failed':
      return {
        ...state,
        error: action.error,
        isLoading: false,
      }
    case 'loaded':
      return {
        companyCar: action.companyCar,
        error: null,
        form: action.form,
        isLoading: false,
        organizations: action.organizations,
      }
    case 'patch-form':
      return {
        ...state,
        form: {
          ...state.form,
          ...action.patch,
        },
      }
    case 'set-company-car':
      return {
        ...state,
        companyCar: action.companyCar,
      }
    case 'set-error':
      return {
        ...state,
        error: action.error,
      }
    case 'start-loading':
      return {
        ...state,
        error: null,
        isLoading: true,
      }
    default:
      return state
  }
}

function createEmptyCompanyCar(): CompanyCar {
  return {
    CompanyCarFuelings: [],
    CompanyCarRoadLists: [],
    FuelAmount: 0,
    InCityConsumption: 0,
    InitialMileage: 0,
    Mileage: 0,
    MixedModeConsumption: 0,
    OutsideCityConsumption: 0,
    TankCapacity: 0,
  }
}

function createEmptyForm(): CompanyCarFormState {
  return {
    carBrand: '',
    fuelAmount: '',
    inCityConsumption: '',
    licensePlate: '',
    mileage: '',
    mixedModeConsumption: '',
    organizationNetUid: '',
    outsideCityConsumption: '',
    tankCapacity: '',
  }
}

function toFormState(companyCar: CompanyCar, organization: Organization | null): CompanyCarFormState {
  return {
    carBrand: companyCar.CarBrand || '',
    fuelAmount: formatZeroableField(companyCar.FuelAmount),
    inCityConsumption: formatField(companyCar.InCityConsumption),
    licensePlate: companyCar.LicensePlate || '',
    mileage: formatZeroableField(companyCar.Mileage),
    mixedModeConsumption: formatField(companyCar.MixedModeConsumption),
    organizationNetUid: getEntityValue(organization) || '',
    outsideCityConsumption: formatField(companyCar.OutsideCityConsumption),
    tankCapacity: formatField(companyCar.TankCapacity),
  }
}

function formatZeroableField(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
}

function formatField(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) && value !== 0 ? String(value) : ''
}

function parseOptionalDecimal(value: string): number | null {
  const trimmed = value.trim()

  if (!trimmed) {
    return null
  }

  const parsed = Number(trimmed.replace(/,/g, '.'))

  return Number.isFinite(parsed) ? parsed : null
}

function parseDecimal(value: string): number {
  const parsed = parseFloat(value.replace(/,/g, '.'))

  return Number.isFinite(parsed) ? parsed : 0
}

function toSelectOptions<T extends { NetUid?: string; Id?: number }>(items: T[], getLabel: (item: T) => string | undefined) {
  return items.reduce<Array<{ label: string; value: string }>>((options, item) => {
    const value = getEntityValue(item)

    if (!value) {
      return options
    }

    options.push({
      label: getLabel(item) || value,
      value,
    })

    return options
  }, [])
}

function includeEntity<T extends { Id?: number; NetUid?: string }>(items: T[], entity?: T | null): T[] {
  const entityValue = getEntityValue(entity)

  if (!entity || !entityValue || items.some((item) => getEntityValue(item) === entityValue)) {
    return items
  }

  return [entity, ...items]
}

function getEntityValue(entity?: { Id?: number; NetUid?: string } | null): string {
  return entity?.NetUid || (typeof entity?.Id === 'number' ? String(entity.Id) : '')
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}
