import { useBusyState } from '../../../shared/hooks/useBusyState'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Alert,
  Button,
  Card,
  Group,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Plus, RefreshCw, RotateCcw, Save, Search, Trash2 } from 'lucide-react'
import { type FormEvent, useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { readInitialUrlSearchParams, useUrlQuerySync } from '../../../shared/routing/useUrlQuerySync'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { usePermissions } from '../../auth/usePermissions'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { translate } from '../../../shared/i18n/translate'
import { useI18n } from '../../../shared/i18n/useI18n'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { getAccountingBanks, saveAccountingBank } from '../api/accountingBanksApi'
import type { AccountingBank, AccountingBankFormValues } from '../types'
import './accounting-banks-page.css'

const ACCOUNTING_BANK_CREATE_PERMISSION = PermissionKeys.FinancialAdministration.Banks.Bank.Create
const ACCOUNTING_BANK_SAVE_PERMISSION = PermissionKeys.FinancialAdministration.Banks.Bank.Save
const ACCOUNTING_BANK_DELETE_PERMISSION = PermissionKeys.FinancialAdministration.Banks.Bank.Delete

const ACCOUNTING_BANKS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['name'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const EMPTY_FORM_VALUES: AccountingBankFormValues = {
  address: '',
  city: '',
  edrpouCode: '',
  mfoCode: '',
  name: '',
  phones: '',
}

export function AccountingBanksPage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.FinancialAdministration.Banks.Page.View)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду банків')}
      </Alert>
    )
  }

  return <AccountingBanksPageContent />
}

function AccountingBanksPageContent() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const initialQuery = initialSearchParams.get('q') || ''
  const [banks, setBanks] = useState<AccountingBank[]>([])
  const [searchDraft, setSearchDraft] = useState(initialQuery)
  const [searchValue, setSearchValue] = useState(initialQuery.trim())

  useUrlQuerySync({
    q: searchValue || null,
  })
  const [editingBank, setEditingBank] = useState<AccountingBank | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<AccountingBank | null>(null)
  const [formValues, setFormValues] = useState<AccountingBankFormValues>(EMPTY_FORM_VALUES)
  const [error, setError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [isEditorOpen, setEditorOpen] = useState(false)
  const [isLoading, setLoading] = useState(true)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const visibleBanks = useMemo(() => filterBanks(banks, searchValue), [banks, searchValue])
  const canCreate = can(ACCOUNTING_BANK_CREATE_PERMISSION)
  const canSave = can(ACCOUNTING_BANK_SAVE_PERMISSION)
  const canDelete = can(ACCOUNTING_BANK_DELETE_PERMISSION)
  const canSubmitEditor = editingBank?.Id ? canSave : canCreate
  const openEditor = useCallback((bank?: AccountingBank) => {
    if (bank?.Id ? !canSave : !canCreate) {
      return
    }

    setEditingBank(bank || null)
    setFormValues(bankToFormValues(bank))
    setFormError(null)
    setEditorOpen(true)
  }, [canCreate, canSave])
  const requestDelete = useCallback((bank: AccountingBank) => {
    if (!canDelete) {
      return
    }

    setDeleteTarget(bank)
    setEditorOpen(false)
    setFormError(null)
  }, [canDelete])
  const columns = useAccountingBankColumns(openEditor, requestDelete)

  useEffect(() => {
    let cancelled = false

    async function loadBanks() {
      setLoading(true)
      setError(null)

      try {
        const nextBanks = await getAccountingBanks()

        if (!cancelled) {
          setBanks(nextBanks)
        }
      } catch (loadError) {
        if (!cancelled) {
          setBanks([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити банки'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadBanks()

    return () => {
      cancelled = true
    }
  }, [reloadKey, t])

  function updateSearch(nextSearchValue: string) {
    setSearchDraft(nextSearchValue)
    setSearchValue(nextSearchValue.trim())
  }

  function resetSearch() {
    setSearchDraft('')
    setSearchValue('')
  }

  function closeEditor() {
    if (isSaving) {
      return
    }

    setEditorOpen(false)
    setEditingBank(null)
    setFormValues(EMPTY_FORM_VALUES)
    setFormError(null)
  }

  function setFormField<K extends keyof AccountingBankFormValues>(key: K, value: AccountingBankFormValues[K]) {
    setFormValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }))
  }

  async function handleSaveBank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!canSubmitEditor) {
      setFormError(t('Недостатньо прав для збереження банку'))
      return
    }

    const payload = buildBankPayload(editingBank, formValues)
    const validationError = validateBank(payload)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)
    setFormError(null)

    try {
      const nextBanks = await saveAccountingBank(payload)

      setBanks(nextBanks)
      notifications.show({
        color: 'green',
        message: editingBank?.Id ? t('Банк оновлено') : t('Банк створено'),
      })
      closeEditor()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти банк'))
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteBank() {
    if (!deleteTarget || !canDelete) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextBanks = await saveAccountingBank({
        ...deleteTarget,
        Deleted: true,
      })

      setBanks(nextBanks)
      notifications.show({ color: 'green', message: t('Банк видалено') })
      setDeleteTarget(null)
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : t('Не вдалося видалити банк'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Stack className="accounting-banks-page" gap={8}>
      <Card className="app-data-card accounting-banks-card" withBorder radius="md" padding={0}>
        <div className="app-filter-bar accounting-banks-filter-bar">
          <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields accounting-banks-filter-row">
            <TextInput
              size="sm"
              leftSection={<Search size={16} />}
              aria-label={t('Пошук')}
              placeholder={t('Назва, МФО, ЄДРПОУ, місто, телефон або адреса')}
              value={searchDraft}
              onChange={(event) => updateSearch(event.currentTarget.value)}
            />
            <div className="app-filter-actions">
              <Tooltip label={t('Скинути')}>
                <Button aria-label={t('Скинути')} onClick={resetSearch} className="finance-toolbar-action" variant="default" leftSection={<RotateCcw size={17} />} title={t('Скинути')}>{t('Скинути')}</Button>
              </Tooltip>
              <Tooltip label={t('Оновити')}>
                <Button
                  aria-label={t('Оновити')}
                  loading={isLoading}
                  onClick={reload}
                 className="finance-toolbar-action" variant="default" leftSection={<RefreshCw size={17} />} title={t('Оновити')}>{t('Оновити')}</Button>
              </Tooltip>
            </div>
            <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
            <PermissionGate permissionKey={ACCOUNTING_BANK_CREATE_PERMISSION}>
              <Button
                color={CREATE_ACTION_COLOR}
                leftSection={<Plus size={16} />}
                size="sm"
                styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
                type="button"
                onClick={() => openEditor()}
              >
                {t('Новий банк')}
              </Button>
            </PermissionGate>
          </Group>
        </div>

        <Stack className="accounting-banks-card__body" gap={0}>
          {error && (
            <Alert className="accounting-banks-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
              {error}
            </Alert>
          )}

          <div className="accounting-banks-page__table">
            <DataTable
              columns={columns}
              data={visibleBanks}
              defaultLayout={ACCOUNTING_BANKS_TABLE_DEFAULT_LAYOUT}
              emptyText={t('Банків не знайдено')}
              getRowId={(bank, index) => String(bank.NetUid || bank.Id || index)}
              height="100%"
              isLoading={isLoading}
              layoutVersion="accounting-banks-table-1"
              loadingText={t('Завантаження банків')}
              minWidth={1180}
              showLayoutControls
              tableId="accounting-banks"
              toolbarPortalTarget={tableToolbarSlot}
              onRowClick={canSave ? openEditor : undefined}
            />
          </div>
        </Stack>
      </Card>

      <BankEditorModal
        bank={editingBank}
        canSubmit={canSubmitEditor}
        error={formError}
        isOpen={isEditorOpen}
        isSaving={isSaving}
        values={formValues}
        onClose={closeEditor}
        onDelete={requestDelete}
        onFieldChange={setFormField}
        onSubmit={handleSaveBank}
      />

      <BankDeleteModal
        bank={deleteTarget}
        isSaving={isSaving}
        onClose={() => setDeleteTarget(null)}
        onDelete={handleDeleteBank}
      />
    </Stack>
  )
}

type BankEditorModalProps = {
  bank: AccountingBank | null
  canSubmit: boolean
  error: string | null
  isOpen: boolean
  isSaving: boolean
  values: AccountingBankFormValues
  onClose: () => void
  onDelete: (bank: AccountingBank) => void
  onFieldChange: <K extends keyof AccountingBankFormValues>(key: K, value: AccountingBankFormValues[K]) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

function BankEditorModal({
  bank,
  canSubmit,
  error,
  isOpen,
  isSaving,
  values,
  onClose,
  onDelete,
  onFieldChange,
  onSubmit,
}: BankEditorModalProps) {
  const { t } = useI18n()

  return (
    <AppModal centered className="accounting-bank-editor app-compact-form" opened={isOpen} size={600} title={bank?.Id ? t('Редагування банку') : t('Новий банк')} onClose={onClose}>
      <form className="accounting-bank-editor-form" onSubmit={onSubmit}>
        <Stack gap={12}>
          {error && (
            <Alert className="accounting-bank-editor-error" color="red" icon={<CircleAlert size={16} />} variant="light">
              {error}
            </Alert>
          )}
          <Card className="app-section-card accounting-bank-editor-card" withBorder radius="md" padding="md">
            <Text className="app-section-title" size="sm">{t('Реквізити банку')}</Text>
          <TextInput
            disabled={isSaving || !canSubmit}
            label={t('Назва')}
            maxLength={180}
            required
            value={values.name}
            onChange={(event) => onFieldChange('name', event.currentTarget.value)}
          />
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing={8}>
            <TextInput
              disabled={isSaving || !canSubmit}
              label={t('МФО')}
              maxLength={6}
              required
              value={values.mfoCode}
              onChange={(event) => onFieldChange('mfoCode', event.currentTarget.value)}
            />
            <TextInput
              disabled={isSaving || !canSubmit}
              label={t('ЄДРПОУ')}
              maxLength={20}
              required
              value={values.edrpouCode}
              onChange={(event) => onFieldChange('edrpouCode', event.currentTarget.value)}
            />
          </SimpleGrid>
          </Card>
          <Card className="app-section-card accounting-bank-editor-card" withBorder radius="md" padding="md">
            <Text className="app-section-title" size="sm">{t('Контактні дані')}</Text>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing={8}>
            <TextInput
              disabled={isSaving || !canSubmit}
              label={t('Місто')}
              maxLength={120}
              value={values.city}
              onChange={(event) => onFieldChange('city', event.currentTarget.value)}
            />
            <TextInput
              disabled={isSaving || !canSubmit}
              label={t('Телефон')}
              maxLength={120}
              value={values.phones}
              onChange={(event) => onFieldChange('phones', event.currentTarget.value)}
            />
          </SimpleGrid>
          <TextInput
            disabled={isSaving || !canSubmit}
            label={t('Адреса')}
            maxLength={240}
            value={values.address}
            onChange={(event) => onFieldChange('address', event.currentTarget.value)}
          />
          </Card>
          <AppModalFooter className="accounting-bank-editor-footer">
            <Group gap={8}>
              {bank?.Id && (
                <PermissionGate permissionKey={ACCOUNTING_BANK_DELETE_PERMISSION}>
                  <Button
                    color="red"
                    disabled={isSaving}
                    leftSection={<Trash2 size={16} />}
                    type="button"
                    variant="subtle"
                    onClick={() => onDelete(bank)}
                  >
                    {t('Видалити')}
                  </Button>
                </PermissionGate>
              )}
            </Group>
            <Group gap="xs">
              <Button disabled={isSaving} type="button" variant="default" onClick={onClose}>
                {t('Скасувати')}
              </Button>
              <PermissionGate permissionKey={bank?.Id ? ACCOUNTING_BANK_SAVE_PERMISSION : ACCOUNTING_BANK_CREATE_PERMISSION}>
                <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSaving} styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }} type="submit">
                  {t('Зберегти')}
                </Button>
              </PermissionGate>
            </Group>
          </AppModalFooter>
        </Stack>
      </form>
    </AppModal>
  )
}

type BankDeleteModalProps = {
  bank: AccountingBank | null
  isSaving: boolean
  onClose: () => void
  onDelete: () => void
}

function BankDeleteModal({ bank, isSaving, onClose, onDelete }: BankDeleteModalProps) {
  const { t } = useI18n()

  return (
    <AppModal className="app-compact-form" centered opened={Boolean(bank)} title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Видалити банк')}</span>} onClose={onClose}>
      <Stack gap="md">
        <Text>{bank ? t('Банк "{name}" буде позначено як видалений.', { name: getBankName(bank) }) : ''}</Text>
        <AppModalFooter>
          <Button color="gray" disabled={isSaving} variant="default" onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button color="red" loading={isSaving} onClick={onDelete}>
            {t('Видалити')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function useAccountingBankColumns(
  openEditor: (bank: AccountingBank) => void,
  requestDelete: (bank: AccountingBank) => void,
): DataTableColumn<AccountingBank>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<AccountingBank>[]>(
    () => [
      {
        id: 'name',
        header: 'Назва',
        width: 260,
        minWidth: 220,
        accessor: (bank) => bank.Name,
        cell: (bank) => <Text fw={600}>{displayValue(bank.Name)}</Text>,
      },
      {
        id: 'mfoCode',
        header: 'МФО',
        width: 140,
        minWidth: 120,
        accessor: (bank) => bank.MfoCode,
        cell: (bank) => <TableChip value={displayValue(bank.MfoCode)} />,
      },
      {
        id: 'edrpouCode',
        header: 'ЄДРПОУ',
        width: 150,
        minWidth: 132,
        accessor: (bank) => bank.EdrpouCode,
        cell: (bank) => <TableChip value={displayValue(bank.EdrpouCode)} />,
      },
      {
        id: 'city',
        header: 'Місто',
        width: 180,
        minWidth: 140,
        accessor: (bank) => bank.City,
        cell: (bank) => displayValue(bank.City),
      },
      {
        id: 'phones',
        header: 'Телефон',
        width: 180,
        minWidth: 140,
        accessor: (bank) => bank.Phones,
        cell: (bank) => <Text fw={600} size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>{displayValue(bank.Phones)}</Text>,
      },
      {
        id: 'address',
        header: 'Адреса',
        width: 280,
        minWidth: 200,
        accessor: (bank) => bank.Address,
        cell: (bank) => displayValue(bank.Address),
      },
      {
        id: 'actions',
        header: '',
        width: 94,
        minWidth: 94,
        maxWidth: 94,
        align: 'center',
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (bank) => (
          <Group gap={4} justify="center" wrap="nowrap" onClick={(event) => event.stopPropagation()}>
            <PermissionGate permissionKey={ACCOUNTING_BANK_SAVE_PERMISSION}>
              <TableRowAction action="edit" label={t('Редагувати')} onClick={() => openEditor(bank)} />
            </PermissionGate>
            <PermissionGate permissionKey={ACCOUNTING_BANK_DELETE_PERMISSION}>
              <TableRowAction
                action="delete"
                disabled={!bank.Id}
                label={t('Видалити')}
                onClick={() => requestDelete(bank)}
              />
            </PermissionGate>
          </Group>
        ),
      },
    ],
    [openEditor, requestDelete, t],
  )
}

function bankToFormValues(bank?: AccountingBank): AccountingBankFormValues {
  if (!bank) {
    return EMPTY_FORM_VALUES
  }

  return {
    address: bank.Address || '',
    city: bank.City || '',
    edrpouCode: bank.EdrpouCode || '',
    mfoCode: bank.MfoCode || '',
    name: bank.Name || '',
    phones: bank.Phones || '',
  }
}

function buildBankPayload(bank: AccountingBank | null, values: AccountingBankFormValues): AccountingBank {
  return {
    ...(bank || {}),
    Address: values.address.trim(),
    City: values.city.trim(),
    EdrpouCode: values.edrpouCode.trim(),
    MfoCode: values.mfoCode.trim(),
    Name: values.name.trim(),
    Phones: values.phones.trim(),
  }
}

function validateBank(bank: AccountingBank): string | null {
  if (!bank.Name?.trim()) {
    return translate('Вкажіть назву')
  }

  if (!bank.MfoCode?.trim()) {
    return translate('Вкажіть МФО')
  }

  if (bank.MfoCode.trim().length !== 6) {
    return translate('МФО має містити 6 символів')
  }

  if (!bank.EdrpouCode?.trim()) {
    return translate('Вкажіть ЄДРПОУ')
  }

  return null
}

function filterBanks(banks: AccountingBank[], searchValue: string): AccountingBank[] {
  const normalizedSearch = searchValue.trim().toLocaleLowerCase('uk')

  if (!normalizedSearch) {
    return banks
  }

  return banks.filter((bank) =>
    [bank.Name, bank.MfoCode, bank.EdrpouCode, bank.City, bank.Phones, bank.Address, bank.NetUid, bank.Id].some(
      (value) => String(value ?? '').toLocaleLowerCase('uk').includes(normalizedSearch),
    ),
  )
}

function getBankName(bank: AccountingBank): string {
  return bank.Name?.trim() || translate('Без назви')
}

function displayValue(value?: number | string | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '-'
  }

  const normalized = value?.trim()
  return normalized || '-'
}
