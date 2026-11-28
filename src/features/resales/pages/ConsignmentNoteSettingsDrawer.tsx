import {
  Alert,
  Box,
  Button,
  Group,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Truck } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  addResaleConsignmentNoteSetting,
  getResaleConsignmentNoteSettings,
  printResaleConsignmentNoteDocument,
  removeResaleConsignmentNoteSetting,
  updateResaleConsignmentNoteSetting,
} from '../api/resalesApi'
import type {
  ReSale,
  ResaleConsignmentNoteSetting,
  ResaleExportDocument,
} from '../types'
import {
  applyConsignmentDocumentDefaults,
  buildConsignmentSettingOptions,
  buildConsignmentTemplatePayload,
  buildDefaultConsignmentNoteSetting,
  type ConsignmentNoteDrawerState,
  createConsignmentNoteDrawerState,
  displayValue,
  findConsignmentSettingByKey,
  findMatchingConsignmentSetting,
  formatDateTime,
  getConsignmentNoteDate,
  getConsignmentSettingKey,
  getConsignmentValidationError,
  toNumber,
} from './resalesHelpers'
import { DownloadDocumentModal } from './resalesShared'

function normalizeConsignmentLabel(value: string | undefined, legacyKey: string, fallback: string): string {
  return !value?.trim() || value.trim() === legacyKey ? fallback : value
}

export function ConsignmentNoteSettingsDrawer({
  opened,
  resale,
  onClose,
}: {
  opened: boolean
  resale: ReSale | null
  onClose: () => void
}) {
  const { t } = useI18n()
  const defaultSetting = useMemo(() => ({
    ...buildDefaultConsignmentNoteSetting(resale),
    CarLabel: t('Автомобіль'),
    TrailerLabel: t('Причіп'),
  }), [resale, t])
  const [settings, setSettings] = useValueState<ResaleConsignmentNoteSetting[]>([])
  const [noteState, setNoteState] = useValueState<ConsignmentNoteDrawerState>(() => createConsignmentNoteDrawerState(defaultSetting))
  const [isLoading, setLoading] = useValueState(false)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [isPrinting, setPrinting, tryStartPrinting] = useBusyState()
  const [downloadDocument, setDownloadDocument] = useValueState<ResaleExportDocument | null>(null)
  const [downloadModalOpened, setDownloadModalOpened] = useValueState(false)
  const settingOptions = useMemo(() => buildConsignmentSettingOptions(settings), [settings])
  const hasExistingSetting = Boolean(noteState.setting.NetUid || noteState.setting.Id)

  useEffect(() => {
    if (!opened) {
      return
    }

    let cancelled = false

    setNoteState(createConsignmentNoteDrawerState(defaultSetting))

    async function loadSettings() {
      setLoading(true)

      try {
        const nextSettings = await getResaleConsignmentNoteSettings()

        if (!cancelled) {
          setSettings(nextSettings)
        }
      } catch (loadError) {
        if (!cancelled) {
          setNoteState((currentState) => ({
            ...currentState,
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити налаштування ТТН'),
          }))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadSettings()

    return () => {
      cancelled = true
    }
  }, [
    defaultSetting,
    opened,
    setLoading,
    setNoteState,
    setSettings,
    t,
  ])

  function selectSetting(value: string | null) {
    if (!value) {
      setNoteState(createConsignmentNoteDrawerState(defaultSetting))
      return
    }

    const selectedSetting = settings.find((item) => getConsignmentSettingKey(item) === value)

    if (!selectedSetting) {
      return
    }

    const nextSetting = applyConsignmentDocumentDefaults({
      ...selectedSetting,
      CarLabel: normalizeConsignmentLabel(selectedSetting.CarLabel, 'ConsignmentLabels.InformationCarTitle', defaultSetting.CarLabel || ''),
      TrailerLabel: normalizeConsignmentLabel(selectedSetting.TrailerLabel, 'ConsignmentLabels.InformationTrailerSubTitle', defaultSetting.TrailerLabel || ''),
    }, defaultSetting)

    setNoteState({
      error: null,
      isEdited: false,
      savedSetting: nextSetting,
      selectedSettingKey: value,
      setting: nextSetting,
    })
  }

  function updateTextField(field: keyof ResaleConsignmentNoteSetting, value: string) {
    setNoteState((currentState) => ({
      ...currentState,
      isEdited: true,
      setting: {
        ...currentState.setting,
        [field]: value,
      },
    }))
  }

  function updateNumberField(field: keyof ResaleConsignmentNoteSetting, value: number | string) {
    setNoteState((currentState) => ({
      ...currentState,
      isEdited: true,
      setting: {
        ...currentState.setting,
        [field]: toNumber(value),
      },
    }))
  }

  function resetChanges() {
    setNoteState((currentState) => ({
      ...currentState,
      error: null,
      isEdited: false,
      setting: currentState.savedSetting,
    }))
  }

  async function saveSetting() {
    const validationError = getConsignmentValidationError(noteState.setting, t)

    if (validationError) {
      setNoteState((currentState) => ({ ...currentState, error: validationError }))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setNoteState((currentState) => ({ ...currentState, error: null }))

    try {
      const savedTemplate = findConsignmentSettingByKey(settings, noteState.selectedSettingKey)
      const payload = buildConsignmentTemplatePayload(noteState.setting, defaultSetting, savedTemplate)
      const nextSettings = hasExistingSetting
        ? await updateResaleConsignmentNoteSetting(payload)
        : await addResaleConsignmentNoteSetting(payload)
      const nextSetting = applyConsignmentDocumentDefaults(
        findMatchingConsignmentSetting(nextSettings, payload) || payload,
        defaultSetting,
      )

      setSettings(nextSettings)
      setNoteState({
        error: null,
        isEdited: false,
        savedSetting: nextSetting,
        selectedSettingKey: getConsignmentSettingKey(nextSetting),
        setting: nextSetting,
      })
      notifications.show({
        color: 'green',
        message: hasExistingSetting ? t('Налаштування ТТН збережено') : t('Налаштування ТТН створено'),
      })
    } catch (saveError) {
      setNoteState((currentState) => ({
        ...currentState,
        error: saveError instanceof Error ? saveError.message : t('Не вдалося зберегти налаштування ТТН'),
      }))
    } finally {
      setSaving(false)
    }
  }

  async function deleteSetting() {
    if (!noteState.setting.NetUid) {
      setNoteState((currentState) => ({ ...currentState, error: t('Налаштування без NetUid не можна видалити') }))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setNoteState((currentState) => ({ ...currentState, error: null }))

    try {
      const nextSettings = await removeResaleConsignmentNoteSetting(noteState.setting.NetUid)

      setSettings(nextSettings)
      setNoteState(createConsignmentNoteDrawerState(defaultSetting))
      notifications.show({
        color: 'green',
        message: t('Налаштування ТТН видалено'),
      })
    } catch (deleteError) {
      setNoteState((currentState) => ({
        ...currentState,
        error: deleteError instanceof Error ? deleteError.message : t('Не вдалося видалити налаштування ТТН'),
      }))
    } finally {
      setSaving(false)
    }
  }

  async function printDocument() {
    const validationError = getConsignmentValidationError(noteState.setting, t)

    if (validationError) {
      setNoteState((currentState) => ({ ...currentState, error: validationError }))
      return
    }

    if (!resale?.NetUid) {
      setNoteState((currentState) => ({ ...currentState, error: t('Не вказано перепродаж для друку ТТН') }))
      return
    }

    if (!tryStartPrinting()) {
      return
    }
    setNoteState((currentState) => ({ ...currentState, error: null }))

    try {
      const document = await printResaleConsignmentNoteDocument(resale.NetUid, noteState.setting)

      setDownloadDocument(document)
      setDownloadModalOpened(true)
    } catch (printError) {
      setNoteState((currentState) => ({
        ...currentState,
        error: printError instanceof Error ? printError.message : t('Не вдалося сформувати ТТН'),
      }))
    } finally {
      setPrinting(false)
    }
  }

  return (
    <AppDrawer
      className="resale-ttn-sheet app-compact-form"
      footer={
        <Group className="resale-ttn-footer" justify="flex-end">
          <Button disabled={!noteState.isEdited || isSaving} variant="default" onClick={resetChanges}>
            {t('Скасувати')}
          </Button>
          {hasExistingSetting && (
            <Button color="red" disabled={isSaving || isPrinting} variant="light" onClick={deleteSetting}>
              {t('Видалити')}
            </Button>
          )}
          <Button color={CREATE_ACTION_COLOR} disabled={!noteState.isEdited || isPrinting} loading={isSaving} onClick={saveSetting}>
            {hasExistingSetting ? t('Зберегти') : t('Створити')}
          </Button>
          <Button leftSection={<Truck size={16} />} loading={isPrinting} onClick={printDocument}>
            {t('Друк')}
          </Button>
        </Group>
      }
      opened={opened}
      position="right"
      size="min(760px, 96vw)"
      title={t('Друк ТТН')}
      onClose={onClose}
    >
      <Stack className="resale-ttn-form" gap={8}>
        {noteState.error && (
          <Alert className="resale-ttn-validation" color="red" icon={<CircleAlert size={14} />} variant="light">
            {noteState.error}
          </Alert>
        )}

        <Box className="resale-ttn-hero">
          <Box className="resale-ttn-document">
            <Text className="app-section-title resale-ttn-eyebrow">
              {t('По документу')}
            </Text>
            <Text className="resale-ttn-document-title">
              {t('Інвойс')} <TableChip tone="document" value={displayValue(resale?.SaleNumber?.Value)} />
              <span className="resale-ttn-document-date">{t('від')} {formatDateTime(getConsignmentNoteDate(resale))}</span>
            </Text>
          </Box>
          <Select
            className="resale-ttn-select"
            clearable
            searchable
            data={settingOptions}
            disabled={isLoading}
            label={t('Існуючі налаштування')}
            placeholder={t('Обрати')}
            value={noteState.selectedSettingKey}
            onChange={selectSetting}
          />
        </Box>

        <Box className="app-section-card resale-ttn-section">
          <Text className="app-section-title" fw={600}>{t('Дані ТТН')}</Text>
          <SimpleGrid className="resale-ttn-grid" cols={{ base: 1, sm: 2 }} spacing={8}>
            <TextInput
              label={t('Назва')}
              maxLength={200}
              value={noteState.setting.Name || ''}
              onChange={(event) => updateTextField('Name', event.currentTarget.value)}
            />
            <TextInput
              label={t('Номер')}
              value={noteState.setting.Number || ''}
              onChange={(event) => updateTextField('Number', event.currentTarget.value)}
            />
            <TextInput
              label={t('Марка та номер автомобіля')}
              maxLength={200}
              value={noteState.setting.BrandAndNumberCar || ''}
              onChange={(event) => updateTextField('BrandAndNumberCar', event.currentTarget.value)}
            />
            <TextInput
              label={t('Номер причепа')}
              maxLength={200}
              value={noteState.setting.TrailerNumber || ''}
              onChange={(event) => updateTextField('TrailerNumber', event.currentTarget.value)}
            />
            <TextInput
              label={t('Замовник')}
              maxLength={200}
              value={noteState.setting.Customer || ''}
              onChange={(event) => updateTextField('Customer', event.currentTarget.value)}
            />
            <TextInput
              label={t('Водій')}
              maxLength={200}
              value={noteState.setting.Driver || ''}
              onChange={(event) => updateTextField('Driver', event.currentTarget.value)}
            />
            <TextInput
              label={t('Перевізник')}
              maxLength={200}
              value={noteState.setting.Carrier || ''}
              onChange={(event) => updateTextField('Carrier', event.currentTarget.value)}
            />
            <TextInput
              label={t('Вид перевезення')}
              maxLength={200}
              value={noteState.setting.TypeTransportation || ''}
              onChange={(event) => updateTextField('TypeTransportation', event.currentTarget.value)}
            />
            <TextInput
              label={t('Пункт розвантаження')}
              maxLength={500}
              value={noteState.setting.UnloadingPoint || ''}
              onChange={(event) => updateTextField('UnloadingPoint', event.currentTarget.value)}
            />
            <TextInput
              label={t('Пункт завантаження')}
              maxLength={500}
              value={noteState.setting.LoadingPoint || ''}
              onChange={(event) => updateTextField('LoadingPoint', event.currentTarget.value)}
            />
          </SimpleGrid>
        </Box>

        <div className="resale-ttn-vehicles">
          <Box className="app-section-card resale-ttn-section">
            <Text className="app-section-title" fw={600}>{t('Автомобіль')}</Text>
            <SimpleGrid className="resale-ttn-dimensions" cols={{ base: 2, sm: 3 }} spacing={8}>
              <TextInput
                label={t('Заголовок')}
                maxLength={200}
                value={noteState.setting.CarLabel || ''}
                onChange={(event) => updateTextField('CarLabel', event.currentTarget.value)}
              />
              <NumberInput label={t('Довжина, мм')} value={noteState.setting.CarLength || 0} onChange={(value) => updateNumberField('CarLength', value)} />
              <NumberInput label={t('Ширина, мм')} value={noteState.setting.CarWidth || 0} onChange={(value) => updateNumberField('CarWidth', value)} />
              <NumberInput label={t('Висота, мм')} value={noteState.setting.CarHeight || 0} onChange={(value) => updateNumberField('CarHeight', value)} />
              <NumberInput label={t('Вага нетто, т')} value={noteState.setting.CarNetWeight || 0} onChange={(value) => updateNumberField('CarNetWeight', value)} />
              <NumberInput label={t('Вага брутто, т')} value={noteState.setting.CarGrossWeight || 0} onChange={(value) => updateNumberField('CarGrossWeight', value)} />
            </SimpleGrid>
          </Box>

          <Box className="app-section-card resale-ttn-section">
            <Text className="app-section-title" fw={600}>{t('Причіп')}</Text>
            <SimpleGrid className="resale-ttn-dimensions" cols={{ base: 2, sm: 3 }} spacing={8}>
              <TextInput
                label={t('Заголовок')}
                maxLength={200}
                value={noteState.setting.TrailerLabel || ''}
                onChange={(event) => updateTextField('TrailerLabel', event.currentTarget.value)}
              />
              <NumberInput label={t('Довжина, мм')} value={noteState.setting.TrailerLength || 0} onChange={(value) => updateNumberField('TrailerLength', value)} />
              <NumberInput label={t('Ширина, мм')} value={noteState.setting.TrailerWidth || 0} onChange={(value) => updateNumberField('TrailerWidth', value)} />
              <NumberInput label={t('Висота, мм')} value={noteState.setting.TrailerHeight || 0} onChange={(value) => updateNumberField('TrailerHeight', value)} />
              <NumberInput label={t('Вага нетто, т')} value={noteState.setting.TrailerNetWeight || 0} onChange={(value) => updateNumberField('TrailerNetWeight', value)} />
              <NumberInput label={t('Вага брутто, т')} value={noteState.setting.TrailerGrossWeight || 0} onChange={(value) => updateNumberField('TrailerGrossWeight', value)} />
            </SimpleGrid>
          </Box>
        </div>
      </Stack>

      <DownloadDocumentModal
        document={downloadDocument}
        opened={downloadModalOpened}
        title={t('ТТН')}
        onClose={() => setDownloadModalOpened(false)}
      />
    </AppDrawer>
  )
}
