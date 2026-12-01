import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Chip,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { CircleAlert, Save, X } from 'lucide-react'
import { useEffect, useMemo, useReducer, useRef } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { DocumentDetailChip, DocumentDetailLayout, DocumentDetailSummary, DocumentDetailMetric, DocumentDetailSection, DocumentDetailRow } from '../../../shared/ui/document-detail/DocumentDetail'
import './company-car-road-list-form.css'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { TableChip } from '../../../shared/ui/TableChip'
import { useAuth } from '../../auth/useAuth'
import {
  calculateCompanyCarRoadListForCreate,
  calculateCompanyCarRoadListForEdit,
  createCompanyCarRoadList,
  getOutcomeOrdersByCompanyCar,
  searchCompanyCarUsers,
  updateCompanyCarRoadList,
} from '../api/companyCarsApi'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import type {
  CompanyCar,
  CompanyCarRoadList,
  CompanyCarRoadListDriver,
  CompanyCarRoadListPayload,
  OutcomePaymentOrder,
  UserProfile,
} from '../types'

const USER_SEARCH_DEBOUNCE_MS = 300
const CALCULATE_DEBOUNCE_MS = 600

type RoadListFormState = {
  comment: string
  inCityKilometers: string
  mileage: string
  mixedModeKilometers: string
  outsideCityKilometers: string
}

type RoadListModalState = {
  baseRoadList: CompanyCarRoadList | null
  calculated: CompanyCarRoadList | null
  drivers: CompanyCarRoadListDriver[]
  error: string | null
  form: RoadListFormState
  isSaving: boolean
  outcomeOrders: OutcomePaymentOrder[]
  outcomeOrdersLoaded: boolean
  selectedOutcomeNetUid: string
  userSearchValue: string
  users: UserProfile[]
}

type RoadListModalAction =
  | { type: 'add-driver'; driver: CompanyCarRoadListDriver }
  | { type: 'calculated'; calculated: CompanyCarRoadList | null; kmSignature: string }
  | { type: 'failed'; error: string }
  | { type: 'finished-saving' }
  | { type: 'loaded-outcome-orders'; outcomeOrders: OutcomePaymentOrder[] }
  | { type: 'loaded-users'; users: UserProfile[] }
  | { type: 'patch-form'; patch: Partial<RoadListFormState> }
  | { type: 'remove-driver'; driver: CompanyCarRoadListDriver }
  | { type: 'reset'; roadList: CompanyCarRoadList | null }
  | { type: 'restore-driver'; driver: CompanyCarRoadListDriver }
  | { type: 'selected-outcome-changed'; selectedOutcomeNetUid: string }
  | { type: 'started-saving' }
  | { type: 'user-search-changed'; userSearchValue: string }

export function CompanyCarRoadListFormModal({
  canSave = true,
  companyCar,
  onClose,
  opened,
  roadList,
  onSaved,
}: {
  canSave?: boolean
  companyCar: CompanyCar
  onClose: () => void
  opened: boolean
  roadList?: CompanyCarRoadList | null
  onSaved: (roadList: CompanyCarRoadList) => void
}) {
  const { t } = useI18n()
  const {
    activeDrivers,
    calculated,
    error,
    effectiveCompanyCar,
    effectiveResponsible,
    form,
    handleSave,
    isEditMode,
    isMileageOnly,
    isMixedDisabled,
    isSaving,
    outcomeError,
    outcomeOptions,
    outcomeOrders,
    outcomeOrdersLoaded,
    selectedOutcomeNetUid,
    selectedOutcomeOrder,
    userOptions,
    userSearchValue,
    addDriver,
    patchForm,
    removeDriver,
    selectOutcome,
    setUserSearchValue,
  } = useRoadListFormModel({ canSave, companyCar, onSaved, opened, roadList: roadList || null })

  return (
    <AppModal
      centered
      opened={opened}
      size={900}
      className="company-car-road-list-form"
      title={`${isEditMode ? t('Редагування шляхового листа') : t('Створення шляхового листа')} ${t('для автомобіля')} ${effectiveCompanyCar.LicensePlate || ''}`.trim()}
      onClose={onClose}
    >
      <Stack gap={8}>
        {error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        {outcomeOrdersLoaded && outcomeOrders.length === 0 && (
          <Alert color="blue" icon={<CircleAlert size={18} />} variant="light">
            {t('Для цього авто немає видаткових ордерів. Шляховий лист не збережеться без видаткової статті — спершу створіть видатковий ордер на авто у «Видаткових статтях».')}
          </Alert>
        )}

        {!canSave && (
          <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {t('Немає прав для зміни шляхового листа')}
          </Alert>
        )}

        <DocumentDetailLayout
          variant="inventory"
          summary={<DocumentDetailSummary
            variant="inventory"
            eyebrow={t('Автомобіль')}
            title={effectiveCompanyCar.LicensePlate || '—'}
            meta={effectiveCompanyCar.CarBrand ? <DocumentDetailChip>{effectiveCompanyCar.CarBrand}</DocumentDetailChip> : null}
            metrics={<>
              <DocumentDetailMetric label={t('Загальний кілометраж')} value={calculated ? formatNumber(calculated.TotalKilometers) : '—'} suffix="км" />
              <DocumentDetailMetric label={t('Кількість пального')} value={calculated ? formatNumber(calculated.FuelAmount) : '—'} suffix="л" />
            </>}
          />}
        >
        <DocumentDetailSection title={t('Дані автомобіля')}>
          <RoadListSummary companyCar={effectiveCompanyCar} responsible={effectiveResponsible} />
        </DocumentDetailSection>
        <DocumentDetailSection title={t('Видаткова стаття')} stacked>

        <Select
          data={outcomeOptions}
          error={outcomeError}
          label={t('Виберіть вихідну статтю бюджету')}
          placeholder={t('Видаткова стаття бюджету')}
          value={selectedOutcomeNetUid || null}
          withAsterisk
          onChange={selectOutcome}
        />

        </DocumentDetailSection>
        <DocumentDetailSection title={t('Маршрут і пробіг')} stacked>
        <RoadListKilometerFields
          form={form}
          isMileageOnly={isMileageOnly}
          isMixedDisabled={isMixedDisabled}
          onPatch={patchForm}
        />

        </DocumentDetailSection>
        <DocumentDetailSection title={t('Учасники та коментар')} stacked>
        <TextInput
          label={t('Коментар')}
          value={form.comment}
          onChange={(event) => patchForm({ comment: event.currentTarget.value })}
        />

        <RoadListDriversEditor
          activeDrivers={activeDrivers}
          userOptions={userOptions}
          userSearchValue={userSearchValue}
          onAddDriver={addDriver}
          onRemoveDriver={removeDriver}
          onSearchChange={setUserSearchValue}
        />

        </DocumentDetailSection>
        </DocumentDetailLayout>

        <RoadListFormFooter
          calculated={calculated}
          isSaveDisabled={!canSave || !selectedOutcomeOrder || Boolean(outcomeError) || !calculated}
          isSaving={isSaving}
          onClose={onClose}
          onSave={handleSave}
        />
      </Stack>
    </AppModal>
  )
}

function useRoadListFormModel({
  canSave,
  companyCar,
  onSaved,
  opened,
  roadList,
}: {
  canSave: boolean
  companyCar: CompanyCar
  onSaved: (roadList: CompanyCarRoadList) => void
  opened: boolean
  roadList: CompanyCarRoadList | null
}) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const { user } = useAuth()
  const [state, dispatchState] = useReducer(roadListModalReducer, undefined, createRoadListModalState)
  const {
    calculated,
    drivers,
    error,
    form,
    isSaving,
    outcomeOrders,
    outcomeOrdersLoaded,
    selectedOutcomeNetUid,
    userSearchValue,
    users,
  } = state
  const [debouncedUserSearchValue] = useDebouncedValue(userSearchValue, USER_SEARCH_DEBOUNCE_MS)
  const kmSignature = getKilometersSignature(form)
  const [debouncedKmSignature] = useDebouncedValue(kmSignature, CALCULATE_DEBOUNCE_MS)

  const editedRoadList = roadList
  const isEditMode = Boolean(editedRoadList?.Id || editedRoadList?.NetUid)
  const fallbackResponsible = useMemo(() => toUserProfile(user), [user])
  const effectiveCompanyCar = useMemo(
    () => ({ ...companyCar, ...(editedRoadList?.CompanyCar || {}) }),
    [companyCar, editedRoadList],
  )
  const effectiveResponsible = editedRoadList?.Responsible || fallbackResponsible
  const activeDrivers = useMemo(() => drivers.filter((driver) => !driver.Deleted), [drivers])
  const companyCarNetUid = effectiveCompanyCar.NetUid || ''
  const isMileageOnly = parseDecimal(form.mixedModeKilometers) !== 0
  const isMixedDisabled = parseDecimal(form.inCityKilometers) !== 0 || parseDecimal(form.outsideCityKilometers) !== 0
  const selectedOutcomeOrder = useMemo(
    () => resolveSelectedOutcomeOrder(outcomeOrders, selectedOutcomeNetUid, editedRoadList?.OutcomePaymentOrder),
    [editedRoadList, outcomeOrders, selectedOutcomeNetUid],
  )
  const outcomeError = (isEditMode || outcomeOrdersLoaded) && !selectedOutcomeOrder
    ? t('Виберіть вихідну статтю бюджету')
    : null

  useEffect(() => {
    if (!opened) {
      return
    }

    dispatchState({ roadList: editedRoadList, type: 'reset' })
  }, [editedRoadList, opened])

  useEffect(() => {
    if (!opened || !canSave || !companyCarNetUid) {
      return
    }

    let cancelled = false

    void getOutcomeOrdersByCompanyCar(companyCarNetUid)
      .then((nextOrders) => {
        if (!cancelled) {
          dispatchState({ outcomeOrders: mergeOutcomeOrders(editedRoadList?.OutcomePaymentOrder, nextOrders), type: 'loaded-outcome-orders' })
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          dispatchState({
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити видаткові статті'),
            type: 'failed',
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [canSave, companyCarNetUid, editedRoadList, opened, t])

  useEffect(() => {
    if (!opened || !canSave) {
      return
    }

    let cancelled = false

    void searchCompanyCarUsers(debouncedUserSearchValue.trim())
      .then((nextUsers) => {
        if (!cancelled) {
          dispatchState({ type: 'loaded-users', users: nextUsers })
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          dispatchState({
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити користувачів'),
            type: 'failed',
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [canSave, debouncedUserSearchValue, opened, t])

  const calculateContextRef = useRef({
    drivers,
    form,
    outcomeOrder: selectedOutcomeOrder,
  })
  useEffect(() => {
    calculateContextRef.current = {
      drivers,
      form,
      outcomeOrder: selectedOutcomeOrder,
    }
  }, [drivers, form, selectedOutcomeOrder])

  useEffect(() => {
    if (!opened || !canSave || !companyCarNetUid) {
      return
    }

    const { inCity, mileage, mixed, outsideCity } = parseKilometersSignature(debouncedKmSignature)

    if (!mileage && !inCity && !outsideCity && !mixed) {
      return
    }

    let cancelled = false
    const requestKmSignature = debouncedKmSignature
    const context = calculateContextRef.current

    const calculateRoadList = isEditMode
      ? calculateCompanyCarRoadListForEdit
      : calculateCompanyCarRoadListForCreate

    void calculateRoadList(
      buildRoadListPayload({
        baseRoadList: editedRoadList,
        companyCar: effectiveCompanyCar,
        drivers: context.drivers,
        form: {
          ...context.form,
          inCityKilometers: String(inCity),
          mileage: String(mileage),
          mixedModeKilometers: String(mixed),
          outsideCityKilometers: String(outsideCity),
        },
        outcomeOrder: context.outcomeOrder,
        responsible: effectiveResponsible,
      }),
    )
      .then((result) => {
        if (!cancelled) {
          dispatchState({
            calculated: result,
            kmSignature: requestKmSignature,
            type: 'calculated',
          })
        }
      })
      .catch((calculateError: unknown) => {
        if (!cancelled) {
          dispatchState({
            error: calculateError instanceof Error ? calculateError.message : t('Не вдалося розрахувати шляховий лист'),
            type: 'failed',
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [canSave, companyCarNetUid, debouncedKmSignature, editedRoadList, effectiveCompanyCar, effectiveResponsible, isEditMode, opened, t])

  const outcomeOptions = useMemo(
    () => toSelectOptions(outcomeOrders, (order) => order.Number),
    [outcomeOrders],
  )
  const userOptions = useMemo(
    () => toSelectOptions(users, (profile) => getEntityName(profile)),
    [users],
  )

  function patchForm(patch: Partial<RoadListFormState>) {
    dispatchState({ patch, type: 'patch-form' })
  }

  function selectOutcome(value: string | null) {
    dispatchState({ selectedOutcomeNetUid: value || '', type: 'selected-outcome-changed' })
  }

  function setUserSearchValue(value: string) {
    dispatchState({ type: 'user-search-changed', userSearchValue: value })
  }

  function addDriver(netUid: string | null) {
    if (!netUid) {
      return
    }

    const profile = users.find((candidate) => getEntityValue(candidate) === netUid)

    if (!profile || drivers.some((driver) => !driver.Deleted && getEntityValue(driver.User) === netUid)) {
      return
    }

    const removedDriver = drivers.find((driver) => driver.Deleted && getEntityValue(driver.User) === netUid)

    if (removedDriver) {
      dispatchState({ driver: removedDriver, type: 'restore-driver' })
      return
    }

    dispatchState({ driver: { User: profile }, type: 'add-driver' })
  }

  function removeDriver(driver: CompanyCarRoadListDriver) {
    dispatchState({ driver, type: 'remove-driver' })
  }

  async function handleSave() {
    return runActionOnce('handleSave', async () => {
      if (!canSave) {
        dispatchState({ error: t('Немає прав для зміни шляхового листа'), type: 'failed' })
        return
      }

      if (!companyCarNetUid) {
        return
      }

      if (!selectedOutcomeOrder) {
        dispatchState({ error: t('Виберіть вихідну статтю бюджету'), type: 'failed' })
        return
      }

      dispatchState({ type: 'started-saving' })

      try {
        const payload = buildRoadListPayload({
          baseRoadList: editedRoadList,
          calculated,
          companyCar: effectiveCompanyCar,
          drivers,
          form,
          outcomeOrder: selectedOutcomeOrder,
          responsible: effectiveResponsible,
        })
        const saved = isEditMode ? await updateCompanyCarRoadList(payload) : await createCompanyCarRoadList(payload)

        if (saved) {
          onSaved(saved)
        }
      } catch (saveError) {
        dispatchState({
          error: saveError instanceof Error ? saveError.message : t('Не вдалося зберегти шляховий лист'),
          type: 'failed',
        })
      } finally {
        dispatchState({ type: 'finished-saving' })
      }
    })
  }

  return {
    activeDrivers,
    calculated,
    effectiveCompanyCar,
    effectiveResponsible,
    error,
    form,
    handleSave,
    isEditMode,
    isMileageOnly,
    isMixedDisabled,
    isSaving,
    outcomeError,
    outcomeOptions,
    outcomeOrders,
    outcomeOrdersLoaded,
    selectedOutcomeNetUid,
    selectedOutcomeOrder,
    userOptions,
    userSearchValue,
    addDriver,
    patchForm,
    removeDriver,
    selectOutcome,
    setUserSearchValue,
  }
}

function RoadListSummary({ companyCar, responsible }: { companyCar: CompanyCar; responsible: UserProfile | null }) {
  const { t } = useI18n()
  return (
    <>
      <DocumentDetailRow label={t('Показники одометра')} mono value={formatNumber(companyCar.Mileage)} />
      <DocumentDetailRow label={t('Кількість пального')} mono value={formatNumber(companyCar.FuelAmount)} />
      <DocumentDetailRow label={t('Відповідальний')} wide value={<TableChip tone="warning" value={displayValue(responsible?.LastName)} />} />
    </>
  )
}

function RoadListKilometerFields({
  form,
  isMileageOnly,
  isMixedDisabled,
  onPatch,
}: {
  form: RoadListFormState
  isMileageOnly: boolean
  isMixedDisabled: boolean
  onPatch: (patch: Partial<RoadListFormState>) => void
}) {
  const { t } = useI18n()

  return (
    <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing={8}>
      <TextInput
        inputMode="decimal"
        label={t('Показники одометра')}
        value={form.mileage}
        onChange={(event) => onPatch({ mileage: event.currentTarget.value })}
      />
      <TextInput
        inputMode="decimal"
        disabled={isMileageOnly}
        label={t('По місту')}
        value={form.inCityKilometers}
        onChange={(event) => onPatch({ inCityKilometers: event.currentTarget.value })}
      />
      <TextInput
        inputMode="decimal"
        disabled={isMileageOnly}
        label={t('За містом')}
        value={form.outsideCityKilometers}
        onChange={(event) => onPatch({ outsideCityKilometers: event.currentTarget.value })}
      />
      <TextInput
        inputMode="decimal"
        disabled={isMixedDisabled}
        label={t('Змішаний режим')}
        value={form.mixedModeKilometers}
        onChange={(event) => onPatch({ mixedModeKilometers: event.currentTarget.value })}
      />
    </SimpleGrid>
  )
}

function RoadListDriversEditor({
  activeDrivers,
  userOptions,
  userSearchValue,
  onAddDriver,
  onRemoveDriver,
  onSearchChange,
}: {
  activeDrivers: CompanyCarRoadListDriver[]
  userOptions: Array<{ label: string; value: string }>
  userSearchValue: string
  onAddDriver: (netUid: string | null) => void
  onRemoveDriver: (driver: CompanyCarRoadListDriver) => void
  onSearchChange: (value: string) => void
}) {
  const { t } = useI18n()

  return (
    <>
      <Select
        clearable
        searchable
        data={userOptions}
        label={t('Кому видано')}
        placeholder={t('Місце вводу для пошуку')}
        searchValue={userSearchValue}
        value={null}
        onChange={onAddDriver}
        onSearchChange={onSearchChange}
      />

      {activeDrivers.length > 0 && (
        <Group gap="xs">
          {activeDrivers.map((driver, index) => (
            <Chip key={getEntityValue(driver.User) || index} checked={false} variant="light">
              <Group gap={4} wrap="nowrap">
                <Text size="sm">{displayValue(getEntityName(driver.User))}</Text>
                <ActionIcon
                  aria-label={t('Видалити')}
                  color="red"
                  size="xs"
                  variant="subtle"
                  onClick={() => onRemoveDriver(driver)}
                >
                  <X size={12} />
                </ActionIcon>
              </Group>
            </Chip>
          ))}
        </Group>
      )}
    </>
  )
}

function RoadListFormFooter({
  calculated,
  isSaveDisabled,
  isSaving,
  onClose,
  onSave,
}: {
  calculated: CompanyCarRoadList | null
  isSaveDisabled: boolean
  isSaving: boolean
  onClose: () => void
  onSave: () => void
}) {
  const { t } = useI18n()

  return (
    <AppModalFooter className="app-modal-footer--split">
      <Badge color="gray" variant="light">
        {t('Загальний кілометраж')}: {formatNumber(calculated?.TotalKilometers ?? 0)}
      </Badge>
      <Group gap="xs">
        <Button color="gray" disabled={isSaving} variant="default" onClick={onClose}>
          {t('Скасувати')}
        </Button>
        <Button color={CREATE_ACTION_COLOR} disabled={isSaveDisabled} leftSection={<Save size={16} />} loading={isSaving} onClick={onSave}>
          {t('Зберегти')}
        </Button>
      </Group>
    </AppModalFooter>
  )
}

function createRoadListModalState(): RoadListModalState {
  return createRoadListModalStateFrom(null)
}

function createRoadListModalStateFrom(roadList: CompanyCarRoadList | null): RoadListModalState {
  return {
    baseRoadList: roadList,
    calculated: roadList,
    drivers: Array.isArray(roadList?.CompanyCarRoadListDrivers) ? roadList.CompanyCarRoadListDrivers : [],
    error: null,
    form: createFormFromRoadList(roadList),
    isSaving: false,
    outcomeOrders: roadList?.OutcomePaymentOrder ? [roadList.OutcomePaymentOrder] : [],
    outcomeOrdersLoaded: false,
    selectedOutcomeNetUid: getRoadListOutcomeValue(roadList),
    userSearchValue: '',
    users: [],
  }
}

function roadListModalReducer(state: RoadListModalState, action: RoadListModalAction): RoadListModalState {
  switch (action.type) {
    case 'add-driver':
      return {
        ...state,
        drivers: [...state.drivers, action.driver],
        userSearchValue: '',
      }
    case 'calculated':
      if (getKilometersSignature(state.form) !== action.kmSignature) {
        return state
      }
      return {
        ...state,
        calculated: action.calculated,
      }
    case 'failed':
      return {
        ...state,
        error: action.error,
      }
    case 'finished-saving':
      return {
        ...state,
        isSaving: false,
      }
    case 'loaded-outcome-orders':
      return {
        ...state,
        outcomeOrders: action.outcomeOrders,
        outcomeOrdersLoaded: true,
        selectedOutcomeNetUid:
          resolveOutcomeSelection(state.selectedOutcomeNetUid, action.outcomeOrders) || getEntityValue(action.outcomeOrders[0]) || '',
      }
    case 'loaded-users':
      return {
        ...state,
        users: action.users,
      }
    case 'patch-form': {
      const nextForm = {
        ...state.form,
        ...action.patch,
      }
      const kmChanged = getKilometersSignature(nextForm) !== getKilometersSignature(state.form)
      const isZeroKm = isZeroKilometersForm(nextForm)
      const nextCalculated = !kmChanged
        ? state.calculated
        : isZeroKm && (state.baseRoadList?.Id || state.baseRoadList?.NetUid)
          ? {
            ...state.baseRoadList,
            FuelAmount: 0,
            InCityKilometers: 0,
            Mileage: 0,
            MixedModeKilometers: 0,
            OutsideCityKilometers: 0,
            TotalKilometers: 0,
          }
          : null

      return {
        ...state,
        calculated: nextCalculated,
        form: nextForm,
      }
    }
    case 'remove-driver':
      if (!action.driver.Id && !action.driver.NetUid) {
        return {
          ...state,
          drivers: state.drivers.filter((candidate) => candidate !== action.driver),
        }
      }

      return {
        ...state,
        drivers: state.drivers.map((candidate) => (candidate === action.driver ? { ...candidate, Deleted: true } : candidate)),
      }
    case 'reset':
      return createRoadListModalStateFrom(action.roadList)
    case 'restore-driver':
      return {
        ...state,
        drivers: state.drivers.map((candidate) => (candidate === action.driver ? { ...candidate, Deleted: false } : candidate)),
      }
    case 'selected-outcome-changed':
      return {
        ...state,
        selectedOutcomeNetUid: action.selectedOutcomeNetUid,
      }
    case 'started-saving':
      return {
        ...state,
        error: null,
        isSaving: true,
      }
    case 'user-search-changed':
      return {
        ...state,
        userSearchValue: action.userSearchValue,
      }
    default:
      return state
  }
}

function buildRoadListPayload({
  baseRoadList,
  calculated,
  companyCar,
  drivers,
  form,
  outcomeOrder,
  responsible,
}: {
  baseRoadList?: CompanyCarRoadList | null
  calculated?: CompanyCarRoadList | null
  companyCar: CompanyCar
  drivers: CompanyCarRoadListDriver[]
  form: RoadListFormState
  outcomeOrder: OutcomePaymentOrder | null
  responsible: UserProfile | null
}): CompanyCarRoadListPayload {
  return {
    ...(baseRoadList || {}),
    ...(calculated || {}),
    Comment: form.comment,
    CompanyCar: companyCar,
    CompanyCarRoadListDrivers: drivers,
    InCityKilometers: parseDecimal(form.inCityKilometers),
    Mileage: parseDecimal(form.mileage),
    MixedModeKilometers: parseDecimal(form.mixedModeKilometers),
    OutcomePaymentOrder: outcomeOrder,
    OutcomePaymentOrderId: outcomeOrder?.Id,
    OutsideCityKilometers: parseDecimal(form.outsideCityKilometers),
    Responsible: responsible,
  }
}

function getKilometersSignature(form: RoadListFormState): string {
  return [
    parseDecimal(form.mileage),
    parseDecimal(form.inCityKilometers),
    parseDecimal(form.outsideCityKilometers),
    parseDecimal(form.mixedModeKilometers),
  ].join('|')
}

function parseKilometersSignature(signature: string): {
  inCity: number
  mileage: number
  mixed: number
  outsideCity: number
} {
  const [mileage = 0, inCity = 0, outsideCity = 0, mixed = 0] = signature.split('|').map(Number)
  return { inCity, mileage, mixed, outsideCity }
}

function isZeroKilometersForm(form: RoadListFormState): boolean {
  return (
    parseDecimal(form.mileage) === 0
    && parseDecimal(form.inCityKilometers) === 0
    && parseDecimal(form.outsideCityKilometers) === 0
    && parseDecimal(form.mixedModeKilometers) === 0
  )
}

function toUserProfile(user: { Id?: number; NetUid?: string; FirstName?: string; LastName?: string; FullName?: string } | null): UserProfile | null {
  if (!user) {
    return null
  }

  return {
    FirstName: user.FirstName,
    FullName: user.FullName,
    Id: user.Id,
    LastName: user.LastName,
    NetUid: user.NetUid,
  }
}

function createEmptyForm(): RoadListFormState {
  return {
    comment: '',
    inCityKilometers: '',
    mileage: '',
    mixedModeKilometers: '',
    outsideCityKilometers: '',
  }
}

function createFormFromRoadList(roadList: CompanyCarRoadList | null): RoadListFormState {
  if (!roadList) {
    return createEmptyForm()
  }

  return {
    comment: roadList.Comment || '',
    inCityKilometers: formatDecimalInput(roadList.InCityKilometers),
    mileage: formatDecimalInput(roadList.Mileage),
    mixedModeKilometers: formatDecimalInput(roadList.MixedModeKilometers),
    outsideCityKilometers: formatDecimalInput(roadList.OutsideCityKilometers),
  }
}

function formatDecimalInput(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) && value !== 0 ? String(value) : ''
}

function parseDecimal(value: string): number {
  if (!value) {
    return 0
  }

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

function mergeOutcomeOrders(current: OutcomePaymentOrder | null | undefined, outcomeOrders: OutcomePaymentOrder[]): OutcomePaymentOrder[] {
  const merged: OutcomePaymentOrder[] = []

  if (current) {
    merged.push(current)
  }

  for (const outcomeOrder of outcomeOrders) {
    if (!merged.some((candidate) => getEntityValue(candidate) === getEntityValue(outcomeOrder))) {
      merged.push(outcomeOrder)
    }
  }

  return merged
}

function resolveSelectedOutcomeOrder(
  outcomeOrders: OutcomePaymentOrder[],
  selectedOutcomeNetUid: string,
  current: OutcomePaymentOrder | null | undefined,
): OutcomePaymentOrder | null {
  return (
    outcomeOrders.find((order) => isMatchingEntityValue(order, selectedOutcomeNetUid)) ||
    (current && (!selectedOutcomeNetUid || isMatchingEntityValue(current, selectedOutcomeNetUid)) ? current : null)
  )
}

function resolveOutcomeSelection(selectedOutcomeNetUid: string, outcomeOrders: OutcomePaymentOrder[]): string {
  if (!selectedOutcomeNetUid) {
    return ''
  }

  const selectedOutcomeOrder = outcomeOrders.find((order) => isMatchingEntityValue(order, selectedOutcomeNetUid))

  return selectedOutcomeOrder ? getEntityValue(selectedOutcomeOrder) : selectedOutcomeNetUid
}

function getRoadListOutcomeValue(roadList: CompanyCarRoadList | null): string {
  return getEntityValue(roadList?.OutcomePaymentOrder) || (typeof roadList?.OutcomePaymentOrderId === 'number' ? String(roadList.OutcomePaymentOrderId) : '')
}

function isMatchingEntityValue(entity: { Id?: number; NetUid?: string } | null | undefined, value: string): boolean {
  if (!entity || !value) {
    return false
  }

  return getEntityValue(entity) === value || (typeof entity.Id === 'number' && String(entity.Id) === value)
}

function getEntityValue(entity?: { Id?: number; NetUid?: string } | null): string {
  return entity?.NetUid || (typeof entity?.Id === 'number' ? String(entity.Id) : '')
}

function getEntityName(entity?: UserProfile | null): string | undefined {
  return entity?.LastName || entity?.FullName || entity?.Name
}

function formatNumber(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '0'
}

function displayValue(value?: string | number | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '—'
  }

  return value || '—'
}
