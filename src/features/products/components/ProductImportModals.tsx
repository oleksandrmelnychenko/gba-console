import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  FileInput,
  Group,
  Loader,
  NumberInput,
  ScrollArea,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Plus, Save, Trash2, Upload } from 'lucide-react'
import { type KeyboardEvent, useEffect, useState } from 'react'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  getNonDefectiveStorages,
  getProductUploadPricings,
  uploadProductPlacementStorageFile,
  uploadProductPlacementStorageReturn,
  uploadProductRelatedDocument,
  uploadProductsFromFile,
} from '../api/productsApi'
import {
  buildProductFileUploadConfiguration,
  createProductFileUploadForm,
  type ProductFileUploadColumnForm,
  type ProductFileUploadForm,
  type ProductFileUploadPriceRow,
  type ProductFileUploadPriceSource,
} from '../productFileUpload'
import { NATIVE_PRODUCT_CLASSIFICATION_REQUIRED } from '../productNativeClassification'
import {
  getDuplicateProductUploadPricingIds,
  hasDuplicateProductUploadPricings,
  isDuplicateProductUploadPricingId,
} from '../productPricing'
import type {
  Pricing,
  Product,
  ProductFileUploadMode,
  ProductRelatedUploadType,
  ProductUploadDocumentPayload,
  Storage,
} from '../types'
import { displayValue } from '../utils'
import {
  productFileUploadFieldLabels,
  productFileUploadModeOptions,
  productUploadDocumentLabels,
  type ProductPlacementStorageCorrectionState,
  type ProductPlacementStorageCorrectionStateUpdater,
  type ProductUploadDocumentForm,
} from './productImportModalLabels'
import '../pages/product-import-modals.css'

export function ProductPlacementStorageUploadModal({
  correctionState,
  onCorrectionStateChange,
  onClose,
  onUploadSuccess,
  opened,
}: {
  correctionState: ProductPlacementStorageCorrectionState
  onCorrectionStateChange: ProductPlacementStorageCorrectionStateUpdater
  onClose: () => void
  onUploadSuccess: () => void
  opened: boolean
}) {
  const { t } = useI18n()
  const [storages, setStorages] = useState<Storage[]>([])
  const [storagesError, setStoragesError] = useState<string | null>(null)
  const [isLoadingStorages, setLoadingStorages] = useState(true)
  const [file, setFile] = useState<File | null>(null)
  const [startRow, setStartRow] = useState(1)
  const [endRow, setEndRow] = useState(0)
  const [columnVendorCode, setColumnVendorCode] = useState(1)
  const [columnQty, setColumnQty] = useState(2)
  const [columnPlacement, setColumnPlacement] = useState(3)
  const [error, setError] = useState<string | null>(null)
  const [isUploading, setUploading, tryStartUploading] = useBusyState()
  const [isSavingReturn, setSavingReturn, tryStartSavingReturn] = useBusyState()
  const { rows: notPassedRows, storageId } = correctionState
  const canUpload = Boolean(file && storageId && startRow > 0 && endRow > 0 && !isUploading && !isSavingReturn)

  useEffect(() => {
    let cancelled = false

    async function loadStorages() {
      setLoadingStorages(true)
      setStoragesError(null)

      try {
        const nextStorages = await getNonDefectiveStorages()

        if (!cancelled) {
          setStorages(nextStorages)
          if (nextStorages[0]?.Id) {
            onCorrectionStateChange((currentState) => (
              currentState.storageId ? currentState : { ...currentState, storageId: String(nextStorages[0].Id) }
            ))
          }
        }
      } catch (loadError) {
        if (!cancelled) {
          setStoragesError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити склади'))
        }
      } finally {
        if (!cancelled) {
          setLoadingStorages(false)
        }
      }
    }

    void loadStorages()

    return () => {
      cancelled = true
    }
  }, [onCorrectionStateChange, t])

  const storageOptions = storages.reduce<Array<{ label: string; value: string }>>((options, storage) => {
    const value = storage.Id ? String(storage.Id) : ''

    if (value) {
      options.push({ label: displayValue(storage.Name), value })
    }

    return options
  }, [])

  function closeModal() {
    if (isUploading || isSavingReturn) {
      return
    }

    onClose()
  }

  function updateCorrectionState(patch: Partial<ProductPlacementStorageCorrectionState>) {
    onCorrectionStateChange((currentState) => ({
      ...currentState,
      ...patch,
    }))
  }

  async function uploadFile() {
    if (!file || !storageId) {
      return
    }

    if (!tryStartUploading()) {
      return
    }
    setError(null)

    try {
      const returnedRows = await uploadProductPlacementStorageFile(Number(storageId), {
        ColumnPlacement: columnPlacement,
        ColumnQty: columnQty,
        ColumnVendorCode: columnVendorCode,
        EndRow: endRow,
        StartRow: startRow,
      }, file)

      updateCorrectionState({ rows: returnedRows })
      onUploadSuccess()

      if (returnedRows.length === 0) {
        notifications.show({ color: 'green', message: t('Розміщення завантажено') })
        onClose()
      } else {
        notifications.show({ color: 'yellow', message: t('Деякі позиції потребують виправлення') })
      }
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t('Не вдалося завантажити файл розміщення'))
    } finally {
      setUploading(false)
    }
  }

  function updateNotPassedRow(index: number, field: 'Placement' | 'Qty', value: string) {
    onCorrectionStateChange((currentState) => ({
      ...currentState,
      rows: currentState.rows.map((row, rowIndex) => (
        rowIndex === index
          ? { ...row, [field]: field === 'Qty' ? Number(value) || 0 : value }
          : row
      )),
    }))
  }

  async function saveNotPassedRows() {
    if (notPassedRows.length === 0 || !storageId) {
      return
    }

    if (!tryStartSavingReturn()) {
      return
    }
    setError(null)

    try {
      const stillFailing = await uploadProductPlacementStorageReturn(Number(storageId), notPassedRows)

      onUploadSuccess()

      if (stillFailing.length === 0) {
        updateCorrectionState({ rows: [] })
        notifications.show({ color: 'green', message: t('Виправлені розміщення збережено') })
        onClose()
      } else {
        updateCorrectionState({ rows: stillFailing })
        notifications.show({ color: 'yellow', message: t('Деякі позиції потребують виправлення') })
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти виправлені розміщення'))
    } finally {
      setSavingReturn(false)
    }
  }

  return (
    <AppModal centered opened={opened} size={notPassedRows.length ? 'min(1120px, 96vw)' : 760} title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Завантаження місць зберігання')}</span>} onClose={closeModal}>
      <Stack className="app-compact-form product-import-form" gap={8}>
        {(error || storagesError) ? (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">{error || storagesError}</Alert>
        ) : null}

        {notPassedRows.length === 0 ? (
          <>
            <Card className="app-section-card" withBorder radius="md" padding="md">
              <Stack gap={8}>
                <Text className="app-section-title" fw={600} size="sm">{t('Файл і склад')}</Text>
                <Select
                  data={storageOptions}
                  disabled={isLoadingStorages || storageOptions.length === 0}
                  label={t('Склад')}
                  placeholder={isLoadingStorages ? t('Завантаження') : t('Оберіть склад')}
                  value={storageId}
                  onChange={(value) => updateCorrectionState({ storageId: value })}
                />
                <FileInput
                  clearable
                  accept=".xls,.xlsx,.csv"
                  label={t('Файл')}
                  placeholder={t('Оберіть файл')}
                  value={file}
                  onChange={setFile}
                />
              </Stack>
            </Card>
            <Card className="app-section-card" withBorder radius="md" padding="md">
              <Stack gap={8}>
                <Text className="app-section-title" fw={600} size="sm">{t('Колонки та рядки')}</Text>
                <SimpleGrid cols={{ base: 2, sm: 3 }} spacing={8} style={{ alignItems: 'end' }}>
                  <NumberInput label={t('Початковий рядок')} min={1} value={startRow} onChange={(value) => setStartRow(Number(value) || 0)} />
                  <NumberInput label={t('Кінцевий рядок')} min={0} value={endRow} onChange={(value) => setEndRow(Number(value) || 0)} />
                  <NumberInput label={t('Колонка коду')} min={1} value={columnVendorCode} onChange={(value) => setColumnVendorCode(Number(value) || 0)} />
                  <NumberInput label={t('Колонка кількості')} min={1} value={columnQty} onChange={(value) => setColumnQty(Number(value) || 0)} />
                  <NumberInput label={t('Колонка місця')} min={1} value={columnPlacement} onChange={(value) => setColumnPlacement(Number(value) || 0)} />
                </SimpleGrid>
              </Stack>
            </Card>
            <AppModalFooter>
              <Button color={CREATE_ACTION_COLOR} disabled={!canUpload} leftSection={<Upload size={16} />} loading={isUploading} styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }} onClick={() => void uploadFile()}>
                {t('Завантажити')}
              </Button>
            </AppModalFooter>
          </>
        ) : (
          <>
            <Card className="app-section-card" withBorder radius="md" padding="md">
              <Stack gap={8}>
                <Group gap={8}>
                  <Text className="app-section-title" fw={600} size="sm">{t('Не пройшли позиції')}</Text>
                  <TableChip tone="danger" value={notPassedRows.length} />
                </Group>
                <ScrollArea mah={420}>
                  <Table className="app-static-table" withTableBorder miw={760}>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>{t('Назва')}</Table.Th>
                        <Table.Th>{t('Код')}</Table.Th>
                        <Table.Th>{t('Місце')}</Table.Th>
                        <Table.Th ta="right">{t('Кількість')}</Table.Th>
                        <Table.Th>{t('Помилка')}</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {notPassedRows.map((row, index) => (
                        <Table.Tr key={`${row.NetUid || row.VendorCode || index}`}>
                          <Table.Td>{displayValue(row.Product?.NameUA || row.Product?.Name)}</Table.Td>
                          <Table.Td><TableChip tone="product" value={displayValue(row.VendorCode)} /></Table.Td>
                          <Table.Td>
                            <TextInput size="xs" value={row.Placement || ''} onChange={(event) => updateNotPassedRow(index, 'Placement', event.currentTarget.value)} />
                          </Table.Td>
                          <Table.Td className="app-table-number">
                            <NumberInput hideControls size="xs" min={0} value={row.Qty || 0} onChange={(value) => updateNotPassedRow(index, 'Qty', String(value ?? 0))} />
                          </Table.Td>
                          <Table.Td><Text c="red.7" size="xs">{displayValue(row.ErrorMessage)}</Text></Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </ScrollArea>
              </Stack>
            </Card>
            <AppModalFooter>
              <Button color="gray" variant="default" disabled={isSavingReturn} styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }} onClick={closeModal}>
                {t('Закрити')}
              </Button>
              <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSavingReturn} styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }} onClick={() => void saveNotPassedRows()}>
                {t('Зберегти')}
              </Button>
            </AppModalFooter>
          </>
        )}
      </Stack>
    </AppModal>
  )
}

export function ProductFileUploadModal({
  onClose,
  onUploadSuccess,
  opened,
}: {
  onClose: () => void
  onUploadSuccess: () => void
  opened: boolean
}) {
  const { t } = useI18n()
  const [form, setForm] = useState<ProductFileUploadForm>(() => createProductFileUploadForm())
  const [pricingState, setPricingState] = useState<{ data: Pricing[]; error: string | null; isLoading: boolean }>({
    data: [],
    error: null,
    isLoading: true,
  })
  const [error, setError] = useState<string | null>(null)
  const [isUploading, setUploading, tryStartUploading] = useBusyState()
  const hasPriceRows = form.prices.length > 0
  const requiresClassification = form.mode === 0
  const duplicatePricingIds = getDuplicateProductUploadPricingIds(form.prices)
  const hasDuplicatePricingRows = duplicatePricingIds.length > 0
  const canSubmit = Boolean(
    Boolean(form.file)
    && form.startRow > 0
    && form.endRow > 0
    && form.vendorCode > 0
    && !hasDuplicatePricingRows
    && (!hasPriceRows || form.priceSource !== null)
    && (!requiresClassification || form.nativeIsService !== null)
    && !isUploading,
  )
  const pricingOptions = pricingState.data.reduce<Array<{ label: string; value: string }>>((options, pricing) => {
    const value = String(pricing.Id || '')

    if (value) {
      options.push({
        label: displayValue(pricing.Name),
        value,
      })
    }

    return options
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadPricings() {
      try {
        const nextPricings = await getProductUploadPricings()

        if (!cancelled) {
          setPricingState({ data: nextPricings, error: null, isLoading: false })
        }
      } catch (loadError) {
        if (!cancelled) {
          setPricingState({
            data: [],
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити типи цін'),
            isLoading: false,
          })
        }
      }
    }

    void loadPricings()

    return () => {
      cancelled = true
    }
  }, [t])

  function closeModal() {
    if (isUploading) {
      return
    }

    onClose()
  }

  function setField<K extends keyof ProductFileUploadForm>(field: K, value: ProductFileUploadForm[K]) {
    setError(null)
    setForm((currentForm) => ({
      ...currentForm,
      [field]: value,
    }))
  }

  function setColumnField(field: keyof ProductFileUploadColumnForm, value: number | string) {
    setError(null)
    setForm((currentForm) => ({
      ...currentForm,
      [field]: readProductUploadNumber(value),
    }))
  }

  function addPriceRow() {
    setError(null)
    setForm((currentForm) => ({
      ...currentForm,
      prices: [
        ...currentForm.prices,
        {
          columnNumber: 0,
          key: `price-${Date.now()}-${currentForm.prices.length}`,
          pricingId: pricingOptions[0]?.value || '',
        },
      ],
    }))
  }

  function updatePriceRow(key: string, patch: Partial<ProductFileUploadPriceRow>) {
    setError(null)
    setForm((currentForm) => ({
      ...currentForm,
      prices: currentForm.prices.map((priceRow) => (
        priceRow.key === key ? { ...priceRow, ...patch } : priceRow
      )),
    }))
  }

  function removePriceRow(key: string) {
    setError(null)
    setForm((currentForm) => {
      const prices = currentForm.prices.filter((priceRow) => priceRow.key !== key)

      return {
        ...currentForm,
        priceSource: prices.length > 0 ? currentForm.priceSource : null,
        prices,
      }
    })
  }

  async function submitUpload() {
    if (hasDuplicateProductUploadPricings(form.prices)) {
      setError(t('Один тип ціни вибрано кілька разів'))
      return
    }

    if (hasPriceRows && form.priceSource === null) {
      setError(t('Оберіть джерело цін: Контех (Fenix), AMG або обидва світи'))
      return
    }

    if (requiresClassification && form.nativeIsService === null) {
      setError(t(NATIVE_PRODUCT_CLASSIFICATION_REQUIRED))
      return
    }

    if (!canSubmit) {
      setError(t('Виберіть файл і заповніть обовʼязкові колонки'))
      return
    }

    if (!form.file) {
      setError(t('Виберіть файл'))
      return
    }

    if (form.prices.some((priceRow) => !priceRow.pricingId || priceRow.columnNumber <= 0)) {
      setError(t('Заповніть тип ціни і колонку для кожної ціни'))
      return
    }

    if (!tryStartUploading()) {
      return
    }
    setError(null)

    try {
      await uploadProductsFromFile(buildProductFileUploadConfiguration(form), form.file)
      notifications.show({ color: 'green', message: t('Файл товарів завантажено') })
      onClose()
      onUploadSuccess()
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t('Не вдалося завантажити файл товарів'))
    } finally {
      setUploading(false)
    }
  }

  return (
    <AppModal centered opened={opened} size="min(960px, 96vw)" title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Завантаження товарів')}</span>} onClose={closeModal}>
      <Stack className="app-compact-form product-import-form" gap={8}>
        {(error || pricingState.error) ? (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error || pricingState.error}
          </Alert>
        ) : null}
        {!error && !pricingState.error && hasDuplicatePricingRows ? (
          <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {t('Один тип ціни вибрано кілька разів. Приберіть дубль перед завантаженням.')}
          </Alert>
        ) : null}

        <Card className="app-section-card" withBorder radius="md" padding="md">
          <Stack gap={8}>
            <Text className="app-section-title" fw={600} size="sm">{t('Файл і операція')}</Text>
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={8} style={{ alignItems: 'end' }}>
              <Select
                allowDeselect={false}
                data={productFileUploadModeOptions.map((option) => ({ ...option, label: t(option.label) }))}
                label={t('Операція')}
                value={String(form.mode)}
                onChange={(value) => setField('mode', readProductUploadNumber(value || 0) as ProductFileUploadMode)}
              />
              <FileInput
                clearable
                label={t('Файл')}
                placeholder={t('Оберіть файл')}
                value={form.file}
                onChange={(nextFile) => setField('file', nextFile)}
              />
            </SimpleGrid>
            {requiresClassification ? (
              <Box component="fieldset" m={0} p={0} style={{ border: 0, minWidth: 0 }}>
                <Text component="legend" c="gray.9" fw={500} mb={4} size="xs">
                  {t('Тип позиції')} <Text component="span" c="red">*</Text>
                </Text>
                <SegmentedControl
                  data={[
                    { label: t('Товар'), value: 'goods' },
                    { label: t('Послуга'), value: 'service' },
                  ]}
                  value={form.nativeIsService === null ? '' : form.nativeIsService ? 'service' : 'goods'}
                  onChange={(value) => setField('nativeIsService', value === 'service')}
                />
                {form.nativeIsService === null ? (
                  <Text c="red" mt={4} size="xs">{t('Оберіть, нові позиції з файлу — товари чи послуги')}</Text>
                ) : null}
              </Box>
            ) : null}
          </Stack>
        </Card>

        <Card className="app-section-card" withBorder radius="md" padding="md">
          <Stack gap={8}>
            <Text className="app-section-title" fw={600} size="sm">{t('Колонки')}</Text>
            <Box className="product-import-columns" style={{ alignItems: 'end' }}>
              {productFileUploadFieldLabels.map((item) => (
                <NumberInput
                  key={item.field}
                  label={t(item.label)}
                  min={0}
                  required={item.required}
                  value={form[item.field]}
                  onChange={(value) => setColumnField(item.field, value)}
                />
              ))}
            </Box>
          </Stack>
        </Card>

        <Card className="app-section-card" withBorder radius="md" padding="md">
          <Stack gap={8}>
            <Group justify="space-between">
              <Group gap={8}>
                <Text className="app-section-title" fw={600} size="sm">{t('Ціни')}</Text>
                <TableChip value={form.prices.length} />
              </Group>
              <Button
                disabled={pricingState.isLoading || pricingOptions.length === 0}
                leftSection={<Plus size={16} />}
                size="xs"
                styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
                onClick={addPriceRow}
              >
                {t('Додати ціну')}
              </Button>
            </Group>

            {pricingState.isLoading ? (
              <Group justify="center" py="sm">
                <Loader size="sm" />
              </Group>
            ) : form.prices.length > 0 ? (
              <Stack gap="xs">
                {form.prices.map((priceRow) => {
                  const isDuplicatePricing = isDuplicateProductUploadPricingId(form.prices, priceRow.pricingId)

                  return (
                    <Box key={priceRow.key} className="product-import-price-row">
                      <Select
                        allowDeselect={false}
                        data={pricingOptions}
                        error={isDuplicatePricing ? t('Дубль типу ціни') : undefined}
                        label={t('Тип ціни')}
                        value={priceRow.pricingId}
                        onChange={(value) => updatePriceRow(priceRow.key, { pricingId: value || '' })}
                      />
                      <NumberInput
                        label={t('Колонка')}
                        min={0}
                        value={priceRow.columnNumber}
                        onChange={(value) => updatePriceRow(priceRow.key, { columnNumber: readProductUploadNumber(value) })}
                      />
                      <Tooltip label={t('Видалити')}>
                        <ActionIcon aria-label={t('Видалити')} color="red" size={32} variant="light" onClick={() => removePriceRow(priceRow.key)}>
                          <Trash2 size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Box>
                  )
                })}
              </Stack>
            ) : (
              <Text c="dimmed" size="sm">{t('Ціни не додані')}</Text>
            )}

            {hasPriceRows ? (
              <Box component="fieldset" m={0} p={0} style={{ border: 0, minWidth: 0 }}>
                <Text component="legend" c="gray.9" fw={500} mb={4} size="xs">
                  {t('Джерело цін')} <Text component="span" c="red">*</Text>
                </Text>
                <SegmentedControl
                  className="product-import-price-source"
                  data={[
                    { label: t('Контех (Fenix)'), value: 'fenix' },
                    { label: 'AMG', value: 'amg' },
                    { label: t('Обидва світи'), value: 'both' },
                  ]}
                  value={form.priceSource ?? ''}
                  onChange={(value) => setField('priceSource', value as ProductFileUploadPriceSource)}
                />
                {form.priceSource === null ? (
                  <Text c="red" mt={4} size="xs">{t('Оберіть джерело цін перед завантаженням')}</Text>
                ) : form.priceSource === 'both' ? (
                  <Text c="dimmed" mt={4} size="xs">{t('Нові товари без коду 1С отримають ціну в Контех і AMG; товари з кодом 1С — у своєму світі.')}</Text>
                ) : null}
              </Box>
            ) : null}
          </Stack>
        </Card>

        <AppModalFooter>
          <Button color="gray" disabled={isUploading} styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }} variant="default" onClick={closeModal}>
            {t('Скасувати')}
          </Button>
          <Button color={CREATE_ACTION_COLOR} leftSection={<Upload size={16} />} loading={isUploading} disabled={!canSubmit} styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }} onClick={() => void submitUpload()}>
            {t('Завантажити')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

export function ProductUploadDocumentModal({
  onClose,
  onUploadSuccess,
  opened,
  product,
  type,
}: {
  onClose: () => void
  onUploadSuccess: () => void
  opened: boolean
  product?: Product | null
  type: ProductRelatedUploadType
}) {
  const { t } = useI18n()
  const [form, setForm] = useState<ProductUploadDocumentForm>(() => createProductUploadDocumentForm(product))
  const [error, setError] = useState<string | null>(null)
  const [isUploading, setUploading, tryStartUploading] = useBusyState()
  const labels = productUploadDocumentLabels[type]
  const canSubmit = Boolean(form.file && form.vendorCode.trim() && !isUploading)

  function closeModal() {
    if (isUploading) {
      return
    }

    onClose()
    setError(null)
  }

  function setField<K extends keyof ProductUploadDocumentForm>(field: K, value: ProductUploadDocumentForm[K]) {
    setForm((currentForm) => ({
      ...currentForm,
      [field]: value,
    }))
  }

  async function submitUpload() {
    if (!form.file || !form.vendorCode.trim()) {
      setError(t('Заповніть артикул товару і виберіть файл'))
      return
    }

    if (!tryStartUploading()) {
      return
    }
    setError(null)

    try {
      await uploadProductRelatedDocument(type, buildProductUploadDocumentPayload(type, form), form.file)
      notifications.show({ color: 'green', message: t('Файл завантажено') })
      onClose()
      onUploadSuccess()
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t('Не вдалося завантажити файл'))
    } finally {
      setUploading(false)
    }
  }

  function handleUploadKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeModal()
      return
    }

    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && canSubmit) {
      event.preventDefault()
      void submitUpload()
    }
  }

  return (
    <AppModal centered opened={opened} title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t(labels.title)}</span>} onClose={closeModal}>
      <Stack className="app-compact-form product-import-form" gap={8} onKeyDown={handleUploadKeyDown}>
        {error ? (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        ) : null}

        <Card className="app-section-card" withBorder radius="md" padding="md">
          <Stack gap={8}>
            <Text className="app-section-title" fw={600} size="sm">{t('Дані завантаження')}</Text>

            <FileInput
              clearable
              label={t('Файл')}
              placeholder={t('Оберіть файл')}
              value={form.file}
              onChange={(nextFile) => setField('file', nextFile)}
            />

            <SimpleGrid cols={2} spacing={8} style={{ alignItems: 'end' }}>
              <TextInput
                label={t('Артикул товару')}
                className="product-import-code"
                value={form.vendorCode}
                onChange={(event) => setField('vendorCode', event.currentTarget.value)}
              />
              <TextInput
                label={t(labels.articleLabel)}
                className="product-import-code"
                value={form.article}
                onChange={(event) => setField('article', event.currentTarget.value)}
              />
              <NumberInput
                label={t('З')}
                value={form.from}
                onChange={(value) => setField('from', readProductUploadNumber(value))}
              />
              <NumberInput
                label={t('По')}
                value={form.to}
                onChange={(value) => setField('to', readProductUploadNumber(value))}
              />
              {type === 'components' ? (
                <NumberInput
                  label={t('Кількість')}
                  min={0}
                  value={form.quantity}
                  onChange={(value) => setField('quantity', readProductUploadNumber(value))}
                />
              ) : null}
            </SimpleGrid>

            {type === 'originalNumbers' ? (
              <Checkbox
                checked={form.isCleanBeforeLoading}
                label={t('Очистити перед завантаженням')}
                onChange={(event) => setField('isCleanBeforeLoading', event.currentTarget.checked)}
              />
            ) : null}
          </Stack>
        </Card>

        <AppModalFooter>
          <Button color="gray" disabled={isUploading} styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }} variant="default" onClick={closeModal}>
            {t('Скасувати')}
          </Button>
          <Button color={CREATE_ACTION_COLOR} leftSection={<Upload size={16} />} loading={isUploading} disabled={!canSubmit} styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }} onClick={() => void submitUpload()}>
            {t('Завантажити')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function createProductUploadDocumentForm(product?: Product | null): ProductUploadDocumentForm {
  return {
    article: '',
    file: null,
    from: 0,
    isCleanBeforeLoading: false,
    quantity: 0,
    to: 0,
    vendorCode: product?.VendorCode || '',
  }
}

function buildProductUploadDocumentPayload(
  type: ProductRelatedUploadType,
  form: ProductUploadDocumentForm,
): ProductUploadDocumentPayload {
  const basePayload: ProductUploadDocumentPayload = {
    from: form.from,
    to: form.to,
    vendorCode: form.vendorCode.trim(),
  }
  const article = form.article.trim()

  switch (type) {
    case 'analogues':
      return {
        ...basePayload,
        analogueVendorCode: article,
      }
    case 'components':
      return {
        ...basePayload,
        componentVendorCode: article,
        qty: form.quantity,
      }
    case 'originalNumbers':
      return {
        ...basePayload,
        isCleanBeforeLoading: form.isCleanBeforeLoading,
        originalNumber: article,
      }
  }
}

function readProductUploadNumber(value: number | string): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  const parsedValue = Number(value)

  return Number.isFinite(parsedValue) ? parsedValue : 0
}
