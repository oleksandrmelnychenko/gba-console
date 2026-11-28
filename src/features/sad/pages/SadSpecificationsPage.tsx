import {
  ActionIcon,
  Alert,
  Button,
  Card,
  FileInput,
  Group,
  NumberInput,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Download, FileUp, RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useReducer, useState } from 'react'
import { useParams } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import { DataTableDensityToggle } from '../../../shared/ui/data-table/DataTableDensityToggle'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { useDataTableDensity } from '../../../shared/ui/data-table/useDataTableDensity'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { usePermissions } from '../../auth/usePermissions'
import {
  getSadDocuments,
  getSadWithSpecifications,
  updateProductSpecification,
  uploadProductSpecificationForSad,
} from '../api/sadApi'
import type {
  Sad,
  SadItem,
  SadPrintDocument,
  SadProduct,
  SadProductSpecification,
  SadSpecificationParseConfiguration,
} from '../types'
import {
  formatNumber,
  formatQty,
  getEntityKey,
  getErrorMessage,
  getItemProduct,
  getLastSpecification,
  getSpecificationColumnLabel,
  normalizeSpecificationParseConfiguration,
  numberInputValue,
  SAD_SPEC_TABLE_DEFAULT_LAYOUT,
  toEditableNumber,
} from './sadHelpers'
import {
  DownloadDocumentsModal,
  StatusBadge,
} from './sadShared'
import '../../../shared/ui/console-table-page.css'
import './sad-pages.css'

export function SadSpecificationsPage() {
  const { id } = useParams<{ id?: string }>()
  const { t } = useI18n()
  const { can } = usePermissions()
  const canOpenDetails = can(PermissionKeys.Sad.Sad.OpenDetails)
  const canEditSpecification = can(PermissionKeys.Sad.Specification.Edit)
  const canImportSpecification = can(PermissionKeys.Sad.Specification.Import)
  const canExportDocuments = can(PermissionKeys.Sad.Document.Export)
  const [sad, setSad] = useState<Sad | null>(null)
  const [isLoading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [downloadDocument, setDownloadDocument] = useState<SadPrintDocument | null>(null)
  const [editingSpec, setEditingSpec] = useState<{ product: SadProduct; specification: SadProductSpecification | null } | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const { density, toggleDensity } = useDataTableDensity('sad-specifications', SAD_SPEC_TABLE_DEFAULT_LAYOUT.density)

  useEffect(() => {
    if (!canOpenDetails) {
      return
    }

    let ignore = false

    async function load() {
      if (!id) {
        setError(t('Не передано ідентифікатор SAD'))
        setLoading(false)
        return
      }

      setLoading(true)
      setError(null)

      try {
        const loadedSad = await getSadWithSpecifications(id)
        if (!ignore) {
          setSad(loadedSad)
        }
      } catch (loadError) {
        if (!ignore) {
          setError(getErrorMessage(loadError, t('Не вдалося завантажити специфікації')))
        }
      } finally {
        if (!ignore) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => {
      ignore = true
    }
  }, [canOpenDetails, id, reloadKey, t])

  const columns = useMemo<DataTableColumn<SadItem>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Артикул'),
        accessor: (item) => getItemProduct(item)?.VendorCode,
        width: 160,
      },
      {
        id: 'product',
        header: t('Товар'),
        accessor: (item) => getItemProduct(item)?.Name,
        minWidth: 260,
      },
      {
        id: 'specCode',
        header: t('Код специфікації'),
        accessor: (item) => getLastSpecification(getItemProduct(item))?.SpecificationCode,
        cell: (item) => <TableChip tone="neutral" value={getLastSpecification(getItemProduct(item))?.SpecificationCode || ''} />,
        width: 180,
      },
      {
        id: 'qty',
        header: t('Кількість'),
        accessor: (item) => item.Qty,
        cell: (item) => formatQty(item.Qty),
        align: 'right',
        width: 120,
      },
      {
        id: 'unitPrice',
        header: t('Ціна'),
        accessor: (item) => item.OrderItem?.PricePerItem ?? item.SupplyOrderUkraineCartItem?.UnitPrice,
        cell: (item) => formatNumber(item.OrderItem?.PricePerItem ?? item.SupplyOrderUkraineCartItem?.UnitPrice),
        align: 'right',
        width: 120,
      },
      {
        id: 'customsValue',
        header: t('Митна вартість'),
        accessor: (item) => getLastSpecification(getItemProduct(item))?.CustomsValue,
        cell: (item) => formatNumber(getLastSpecification(getItemProduct(item))?.CustomsValue),
        align: 'right',
        width: 150,
      },
      {
        id: 'duty',
        header: t('Мито'),
        accessor: (item) => getLastSpecification(getItemProduct(item))?.Duty,
        cell: (item) => formatNumber(getLastSpecification(getItemProduct(item))?.Duty),
        align: 'right',
        numeric: true,
        width: 120,
      },
      {
        id: 'vat',
        header: t('ПДВ'),
        accessor: (item) => getLastSpecification(getItemProduct(item))?.VATValue,
        cell: (item) => formatNumber(getLastSpecification(getItemProduct(item))?.VATValue),
        align: 'right',
        numeric: true,
        width: 120,
      },
      {
        id: 'percent',
        header: t('%'),
        accessor: (item) => `${getLastSpecification(getItemProduct(item))?.DutyPercent || ''}/${getLastSpecification(getItemProduct(item))?.VATPercent || ''}`,
        width: 100,
      },
      {
        id: 'comment',
        header: t('Коментар'),
        accessor: (item) => item.Comment,
        minWidth: 160,
      },
      {
        id: 'actions',
        header: '',
        cell: (item) => {
          const product = getItemProduct(item)

          return product && canEditSpecification ? (
            <Group justify="flex-end">
              <TableRowAction
                action="edit"
                label={t('Редагувати специфікацію')}
                onClick={() => setEditingSpec({ product, specification: getLastSpecification(product) || null })}
              />
            </Group>
          ) : null
        },
        enableSorting: false,
        width: 80,
      },
    ],
    [canEditSpecification, t],
  )

  if (isLoading) {
    return (
      <Card withBorder p={0} radius="sm">
        <DataTable
          columns={columns}
          data={[]}
          defaultLayout={SAD_SPEC_TABLE_DEFAULT_LAYOUT}
          density={density}
          emptyText={t('Специфікацій немає')}
          getRowId={(_item, index) => String(index)}
          isLoading
          loadingText={t('Завантаження специфікацій')}
          minWidth={1420}
          tableId="sad-specifications"
        />
      </Card>
    )
  }

  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />}>
        {error}
      </Alert>
    )
  }

  if (!sad) {
    return (
      <Alert color="yellow" icon={<CircleAlert size={18} />}>
        {t('SAD не знайдено')}
      </Alert>
    )
  }

  return (
    <Stack gap="md">
      <Group align="center" justify="space-between">
        <StatusBadge sad={sad} />
        <Group>
          {canImportSpecification && (
            <Button leftSection={<FileUp size={16} />} variant="outline" onClick={() => setUploadOpen(true)}>
              {t('Імпорт')}
            </Button>
          )}
          {canExportDocuments && (
            <Button
              leftSection={<Download size={16} />}
              variant="outline"
              onClick={async () => {
                if (!sad.NetUid) {
                  return
                }

                try {
                  setDownloadDocument(await getSadDocuments(sad.NetUid))
                } catch (downloadError) {
                  notifications.show({ color: 'red', message: getErrorMessage(downloadError, t('Не вдалося отримати документи')) })
                }
              }}
            >
              {t('Документи')}
            </Button>
          )}
          <Tooltip label={t('Оновити')}>
            <ActionIcon aria-label={t('Оновити')} variant="subtle" onClick={() => reload()}>
              <RefreshCw size={18} />
            </ActionIcon>
          </Tooltip>
          <DataTableDensityToggle density={density} onToggle={toggleDensity} size={36} />
        </Group>
      </Group>

      <Card withBorder p={0} radius="sm">
        <DataTable
          columns={columns}
          data={sad.SadItems || []}
          defaultLayout={SAD_SPEC_TABLE_DEFAULT_LAYOUT}
          density={density}
          emptyText={t('Специфікацій немає')}
          getRowId={(item, index) => getEntityKey(item) || String(index)}
          minWidth={1420}
          tableId="sad-specifications"
        />
      </Card>

      {canEditSpecification && editingSpec && (
        <SpecificationEditorModal
          editor={editingSpec}
          sadNetId={sad.NetUid}
          onClose={() => setEditingSpec(null)}
          onSaved={() => {
            setEditingSpec(null)
            reload()
          }}
        />
      )}

      {canImportSpecification && uploadOpen && (
        <SpecificationUploadModal
          opened
          sadNetId={sad.NetUid}
          onClose={() => setUploadOpen(false)}
          onUploaded={() => {
            setUploadOpen(false)
            reload()
          }}
        />
      )}

      {canExportDocuments && downloadDocument && (
        <DownloadDocumentsModal
          document={downloadDocument}
          opened
          onClose={() => setDownloadDocument(null)}
        />
      )}
    </Stack>
  )
}

function SpecificationEditorModal({
  editor,
  onClose,
  onSaved,
  sadNetId,
}: {
  editor: { product: SadProduct; specification: SadProductSpecification | null }
  onClose: () => void
  onSaved: () => void
  sadNetId?: string
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<SadProductSpecification>(() =>
    editor.specification ? { ...editor.specification } : { ProductId: editor.product.Id, Product: editor.product },
  )
  const [isSaving, setSaving, tryStartSaving] = useBusyState()

  async function save() {
    if (!sadNetId || !editor.product) {
      return
    }

    if (!tryStartSaving()) {
      return
    }

    try {
      await updateProductSpecification(sadNetId, {
        ...draft,
        Product: editor.product,
        ProductId: editor.product.Id,
      })
      notifications.show({ color: 'green', message: t('Специфікацію оновлено') })
      onSaved()
    } catch (saveError) {
      notifications.show({ color: 'red', message: getErrorMessage(saveError, t('Не вдалося оновити специфікацію')) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppModal
      className="app-compact-form"
      centered
      opened
      size="lg"
      title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Специфікація товару')}</span>}
      onClose={onClose}
    >
      <Stack>
        <Text fw={600}>{editor.product.VendorCode} · {editor.product.Name}</Text>
        <TextInput
          label={t('Код специфікації')}
          value={draft.SpecificationCode || ''}
          onChange={(event) => {
            const nextValue = event.currentTarget.value
            setDraft((currentDraft) => ({ ...currentDraft, SpecificationCode: nextValue }))
          }}
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <NumberInput
            maw={160}
            decimalScale={2}
            label={t('Митна вартість')}
            value={toEditableNumber(draft.CustomsValue)}
            onChange={(value) => setDraft((currentDraft) => ({ ...currentDraft, CustomsValue: numberInputValue(value) }))}
          />
          <NumberInput
            maw={160}
            decimalScale={2}
            label={t('Мито')}
            value={toEditableNumber(draft.Duty)}
            onChange={(value) => setDraft((currentDraft) => ({ ...currentDraft, Duty: numberInputValue(value) }))}
          />
          <NumberInput
            maw={160}
            decimalScale={2}
            label={t('ПДВ')}
            value={toEditableNumber(draft.VATValue)}
            onChange={(value) => setDraft((currentDraft) => ({ ...currentDraft, VATValue: numberInputValue(value) }))}
          />
          <NumberInput
            maw={160}
            decimalScale={2}
            label={t('Мито %')}
            value={toEditableNumber(draft.DutyPercent)}
            onChange={(value) => setDraft((currentDraft) => ({ ...currentDraft, DutyPercent: numberInputValue(value) }))}
          />
          <NumberInput
            maw={160}
            decimalScale={2}
            label={t('ПДВ %')}
            value={toEditableNumber(draft.VATPercent)}
            onChange={(value) => setDraft((currentDraft) => ({ ...currentDraft, VATPercent: numberInputValue(value) }))}
          />
        </SimpleGrid>
        <AppModalFooter>
          <Button color="gray" disabled={isSaving} variant="default" onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button loading={isSaving} onClick={save}>
            {t('Зберегти')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function SpecificationUploadModal({
  onClose,
  onUploaded,
  opened,
  sadNetId,
}: {
  onClose: () => void
  onUploaded: () => void
  opened: boolean
  sadNetId?: string
}) {
  const { t } = useI18n()
  const [file, setFile] = useState<File | null>(null)
  const [parseConfiguration, setParseConfiguration] = useState<SadSpecificationParseConfiguration>({
    CustomsValue: '',
    Duty: '',
    EndRow: '',
    SpecificationCode: '',
    StartRow: '',
    VATValue: '',
    VendorCode: '',
  })
  const [isUploading, setUploading, tryStartUploading] = useBusyState()

  async function upload() {
    if (!sadNetId || !file) {
      return
    }

    const normalizedConfiguration = normalizeSpecificationParseConfiguration(parseConfiguration)

    if (!normalizedConfiguration) {
      notifications.show({ color: 'red', message: t('Заповніть усі колонки імпорту') })
      return
    }

    if (!tryStartUploading()) {
      return
    }

    try {
      await uploadProductSpecificationForSad(sadNetId, file, normalizedConfiguration)
      notifications.show({ color: 'green', message: t('Специфікації імпортовано') })
      onUploaded()
    } catch (uploadError) {
      notifications.show({ color: 'red', message: getErrorMessage(uploadError, t('Не вдалося імпортувати специфікації')) })
    } finally {
      setUploading(false)
    }
  }

  return (
    <AppModal
      className="app-compact-form"
      centered
      opened={opened}
      size="lg"
      title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Імпорт специфікацій')}</span>}
      onClose={onClose}
    >
      <Stack>
        <FileInput clearable label={t('Файл')} value={file} onChange={setFile} />
        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
          {Object.keys(parseConfiguration).map((key) => (
            <NumberInput
              maw={160}
              key={key}
              label={getSpecificationColumnLabel(key as keyof SadSpecificationParseConfiguration, t)}
              min={1}
              value={parseConfiguration[key as keyof SadSpecificationParseConfiguration]}
              onChange={(value) =>
                setParseConfiguration((currentConfiguration) => ({
                  ...currentConfiguration,
                  [key]: value === '' ? '' : numberInputValue(value),
                }))
              }
            />
          ))}
        </SimpleGrid>
        <AppModalFooter>
          <Button color="gray" disabled={isUploading} variant="default" onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button disabled={!file} loading={isUploading} onClick={upload}>
            {t('Імпортувати')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}
