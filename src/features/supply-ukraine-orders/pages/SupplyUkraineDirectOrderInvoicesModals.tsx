import {
  Anchor,
  Button,
  Card,
  Checkbox,
  Divider,
  FileInput,
  Group,
  NativeSelect,
  NumberInput,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { Calculator, FileUp, Save, Tag, X } from 'lucide-react'
import { useState, type Dispatch, type SetStateAction } from 'react'
import { formatLocalDateTime } from '../../../shared/date/dateTime'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { ExcelIcon } from '../../../shared/ui/ExcelIcon'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { upgradeHttpToHttps } from '../../../shared/url/upgradeHttpToHttps'
import { EXCEL_FILE_ACCEPT } from '../excelFiles'
import type { InvoiceMetadataForm } from '../invoiceMetadataPayload'
import type {
  PackingList,
  SupplyInvoice,
  SupplyInvoiceDeliveryDocument,
} from '../types'

export type NumberFieldValue = number | ''

export type InvoiceUploadForm = {
  comment: string
  dateFrom: string
  file: File | null
  number: string
  productIsImported: boolean
  withTotalAmount: boolean
  endRow: NumberFieldValue
  qtyColumnNumber: NumberFieldValue
  startRow: NumberFieldValue
  totalAmountColumnNumber: NumberFieldValue
  unitPriceColumnNumber: NumberFieldValue
  vendorCodeColumnNumber: NumberFieldValue
}

export type PackListUploadForm = {
  invoiceNetId: string
  comment: string
  dateFrom: string
  file: File | null
  number: string
  isWeightPerUnit: boolean
  endRow: NumberFieldValue
  grossWeightColumnNumber: NumberFieldValue
  netWeightColumnNumber: NumberFieldValue
  qtyColumnNumber: NumberFieldValue
  startRow: NumberFieldValue
  unitPriceColumnNumber: NumberFieldValue
  vendorCodeColumnNumber: NumberFieldValue
}

export type PackListEditorState = {
  packList: PackingList | null
}

export type InvoiceEditorState = {
  invoice: SupplyInvoice
}

export type PackListMetadataForm = {
  comment: string
  dateFrom: string
  documents: SupplyInvoiceDeliveryDocument[]
  files: File[]
  invNo: string
  markNumber: string
  no: string
  plNo: string
  refNo: string
}

const EMPTY_INVOICE_FORM: InvoiceUploadForm = {
  comment: '',
  dateFrom: '',
  endRow: '',
  file: null,
  number: '',
  productIsImported: true,
  qtyColumnNumber: '',
  startRow: '',
  totalAmountColumnNumber: '',
  unitPriceColumnNumber: '',
  vendorCodeColumnNumber: '',
  withTotalAmount: false,
}

const EMPTY_PACK_LIST_FORM: PackListUploadForm = {
  invoiceNetId: '',
  comment: '',
  dateFrom: '',
  endRow: '',
  file: null,
  grossWeightColumnNumber: '',
  isWeightPerUnit: true,
  netWeightColumnNumber: '',
  number: '',
  qtyColumnNumber: '',
  startRow: '',
  unitPriceColumnNumber: '',
  vendorCodeColumnNumber: '',
}

export function DirectOrderInvoicesLazyModals({
  canAddInvoice,
  canAddPackList,
  canEditInvoice,
  invoiceEditor,
  invoiceUploadOpen,
  isSaving,
  onCloseInvoiceEditor,
  onCloseInvoiceUpload,
  onClosePackListEditor,
  onClosePackListUpload,
  onSaveInvoiceMetadata,
  onSavePackListMetadata,
  onSubmitInvoice,
  onSubmitPackList,
  packListEditor,
  packListUploadOpen,
  invoices,
  initialPackListInvoiceNetId,
}: {
  canAddInvoice: boolean
  canAddPackList: boolean
  canEditInvoice: boolean
  invoiceEditor: InvoiceEditorState | null
  invoiceUploadOpen: boolean
  isSaving: boolean
  onCloseInvoiceEditor: () => void
  onCloseInvoiceUpload: () => void
  onClosePackListEditor: () => void
  onClosePackListUpload: () => void
  onSaveInvoiceMetadata: (form: InvoiceMetadataForm) => void
  onSavePackListMetadata: (form: PackListMetadataForm) => void
  onSubmitInvoice: (form: InvoiceUploadForm) => void
  onSubmitPackList: (form: PackListUploadForm) => void
  packListEditor: PackListEditorState | null
  packListUploadOpen: boolean
  invoices: SupplyInvoice[]
  initialPackListInvoiceNetId: string | null
}) {
  return (
    <>
      {invoiceUploadOpen && canAddInvoice && (
        <InvoiceUploadModal
          isSaving={isSaving}
          opened
          onClose={onCloseInvoiceUpload}
          onSubmit={onSubmitInvoice}
        />
      )}
      {packListUploadOpen && canAddPackList && (
        <PackListUploadModal
          invoices={invoices}
          initialInvoiceNetId={initialPackListInvoiceNetId}
          isSaving={isSaving}
          opened
          onClose={onClosePackListUpload}
          onSubmit={onSubmitPackList}
        />
      )}
      {canEditInvoice && invoiceEditor && (
        <InvoiceMetadataModal
          editor={invoiceEditor}
          isSaving={isSaving}
          onClose={onCloseInvoiceEditor}
          onSubmit={onSaveInvoiceMetadata}
        />
      )}
      {canAddPackList && packListEditor && (
        <PackListMetadataModal
          editor={packListEditor}
          isSaving={isSaving}
          onClose={onClosePackListEditor}
          onSubmit={onSavePackListMetadata}
        />
      )}
    </>
  )
}

function InvoiceUploadModal({
  isSaving,
  opened,
  onClose,
  onSubmit,
}: {
  isSaving: boolean
  opened: boolean
  onClose: () => void
  onSubmit: (form: InvoiceUploadForm) => void
}) {
  const { t } = useI18n()
  const [form, setForm] = useState<InvoiceUploadForm>(() => ({
    ...EMPTY_INVOICE_FORM,
    dateFrom: formatDateTimeInput(new Date()),
  }))

  return (
    <AppModal className="supply-invoice-upload-modal" centered opened={opened} size={760} title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Додати інвойс')}</span>} onClose={onClose}>
      <Stack className="app-compact-form" gap={12}>
        <div className="supply-invoice-upload-scroll">
          <Card className="app-section-card" withBorder radius="md" padding="sm">
            <Stack gap={8}>
              <Text className="app-section-title" fw={600} size="sm">{t('Документ')}</Text>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <TextInput
                  disabled={isSaving}
                  label={t('Номер')}
                  value={form.number}
                  onChange={(event) => { const nextValue = event.currentTarget.value; setForm((current) => ({ ...current, number: nextValue })) }}
                />
                <AppDateInput
                  disabled={isSaving}
                  label={t('Дата')}
                  type="datetime-local"
                  value={form.dateFrom}
                  onChange={(event) => { const nextValue = event.currentTarget.value; setForm((current) => ({ ...current, dateFrom: nextValue })) }}
                />
              </SimpleGrid>
              <Textarea
                autosize
                disabled={isSaving}
                label={t('Коментар')}
                minRows={2}
                value={form.comment}
                onChange={(event) => { const nextValue = event.currentTarget.value; setForm((current) => ({ ...current, comment: nextValue })) }}
              />
            </Stack>
          </Card>
          <Card className="app-section-card" withBorder radius="md" padding="sm">
            <Stack gap={8}>
              <Text className="app-section-title" fw={600} size="sm">{t('Імпорт')}</Text>
              <FileInput
                leftSection={<ExcelIcon size={18} />}
                clearable
                accept={EXCEL_FILE_ACCEPT}
                disabled={isSaving}
                label={t('Файл')}
                placeholder={t('Оберіть файл')}
                value={form.file}
                onChange={(file) => setForm((current) => ({ ...current, file }))}
              />
              <SegmentedControl
                className="supply-invoice-upload-tabs"
                data={[
                  { label: <Group gap={8} wrap="nowrap"><Tag size={15} aria-hidden="true" /><span>{t('Ціна')}</span></Group>, value: 'unit' },
                  { label: <Group gap={8} wrap="nowrap"><Calculator size={15} aria-hidden="true" /><span>{t('Сума')}</span></Group>, value: 'total' },
                ]}
                disabled={isSaving}
                value={form.withTotalAmount ? 'total' : 'unit'}
                onChange={(value) => setForm((current) => ({ ...current, withTotalAmount: value === 'total' }))}
              />
              <ParseGrid form={form} isSaving={isSaving} onChange={setForm} />
              <Checkbox
                checked={form.productIsImported}
                disabled={isSaving}
                label={t('Імпортний товар')}
                onChange={(event) => { const nextValue = event.currentTarget.checked; setForm((current) => ({ ...current, productIsImported: nextValue })) }}
              />
            </Stack>
          </Card>
        </div>
        <AppModalFooter>
          <Button disabled={isSaving} variant="default" onClick={onClose}>{t('Скасувати')}</Button>
          <Button color={CREATE_ACTION_COLOR} loading={isSaving} onClick={() => onSubmit(form)}>{t('Створити')}</Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function PackListUploadModal({
  invoices,
  initialInvoiceNetId,
  isSaving,
  opened,
  onClose,
  onSubmit,
}: {
  invoices: SupplyInvoice[]
  initialInvoiceNetId: string | null
  isSaving: boolean
  opened: boolean
  onClose: () => void
  onSubmit: (form: PackListUploadForm) => void
}) {
  const { t } = useI18n()
  const [form, setForm] = useState<PackListUploadForm>(() => ({
    ...EMPTY_PACK_LIST_FORM,
    invoiceNetId: initialInvoiceNetId || '',
    dateFrom: formatDateTimeInput(new Date()),
  }))

  return (
    <AppModal className="supply-invoice-upload-modal" centered opened={opened} size={760} title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Додати пак лист')}</span>} onClose={onClose}>
      <Stack className="app-compact-form" gap={12}>
        <div className="supply-invoice-upload-scroll">
          <Card className="app-section-card" withBorder radius="md" padding="sm">
            <Stack gap={8}>
              <Text className="app-section-title" fw={600} size="sm">{t('Документ')}</Text>
              <NativeSelect
                label={t('Інвойс')}
                required
                disabled={isSaving}
                value={form.invoiceNetId}
                onChange={(event) => {
                  const invoiceNetId = event.currentTarget.value
                  setForm((current) => ({ ...current, invoiceNetId }))
                }}
              >
                <option value="" disabled>{t('Оберіть інвойс')}</option>
                {invoices.map((invoice) => invoice.NetUid && (
                  <option key={invoice.NetUid} value={invoice.NetUid}>
                    {invoice.Number || invoice.Id || invoice.NetUid}
                  </option>
                ))}
              </NativeSelect>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <TextInput
                  disabled={isSaving}
                  label={t('Номер')}
                  value={form.number}
                  onChange={(event) => { const nextValue = event.currentTarget.value; setForm((current) => ({ ...current, number: nextValue })) }}
                />
                <AppDateInput
                  disabled={isSaving}
                  label={t('Дата')}
                  type="datetime-local"
                  value={form.dateFrom}
                  onChange={(event) => { const nextValue = event.currentTarget.value; setForm((current) => ({ ...current, dateFrom: nextValue })) }}
                />
              </SimpleGrid>
              <Textarea
                autosize
                disabled={isSaving}
                label={t('Коментар')}
                minRows={2}
                value={form.comment}
                onChange={(event) => { const nextValue = event.currentTarget.value; setForm((current) => ({ ...current, comment: nextValue })) }}
              />
            </Stack>
          </Card>
          <Card className="app-section-card" withBorder radius="md" padding="sm">
            <Stack gap={8}>
              <Text className="app-section-title" fw={600} size="sm">{t('Імпорт')}</Text>
              <FileInput
                leftSection={<ExcelIcon size={18} />}
                clearable
                accept={EXCEL_FILE_ACCEPT}
                disabled={isSaving}
                label={t('Файл')}
                placeholder={t('Оберіть файл')}
                value={form.file}
                onChange={(file) => setForm((current) => ({ ...current, file }))}
              />
              <SimpleGrid cols={{ base: 1, xs: 2, sm: 3 }} spacing="sm">
                <NumberInput allowDecimal={false} disabled={isSaving} label={t('Код товару')} min={1} value={form.vendorCodeColumnNumber} onChange={(value) => setForm((current) => ({ ...current, vendorCodeColumnNumber: toPositiveNumber(value) }))} />
                <NumberInput allowDecimal={false} disabled={isSaving} label={t('Кількість')} min={1} value={form.qtyColumnNumber} onChange={(value) => setForm((current) => ({ ...current, qtyColumnNumber: toPositiveNumber(value) }))} />
                <NumberInput allowDecimal={false} disabled={isSaving} label={t('З рядка')} min={1} value={form.startRow} onChange={(value) => setForm((current) => ({ ...current, startRow: toPositiveNumber(value) }))} />
                <NumberInput allowDecimal={false} disabled={isSaving} label={t('До рядка')} min={1} value={form.endRow} onChange={(value) => setForm((current) => ({ ...current, endRow: toPositiveNumber(value) }))} />
                <NumberInput allowDecimal={false} disabled={isSaving} label={t('Ціна')} min={1} value={form.unitPriceColumnNumber} onChange={(value) => setForm((current) => ({ ...current, unitPriceColumnNumber: toPositiveNumber(value) }))} />
                <NumberInput allowDecimal={false} disabled={isSaving} label={t('Нетто')} min={1} value={form.netWeightColumnNumber} onChange={(value) => setForm((current) => ({ ...current, netWeightColumnNumber: toPositiveNumber(value) }))} />
                <NumberInput allowDecimal={false} disabled={isSaving} label={t('Брутто')} min={1} value={form.grossWeightColumnNumber} onChange={(value) => setForm((current) => ({ ...current, grossWeightColumnNumber: toPositiveNumber(value) }))} />
              </SimpleGrid>
              <Checkbox
                checked={form.isWeightPerUnit}
                disabled={isSaving}
                label={t('Вага на одиницю')}
                onChange={(event) => { const nextValue = event.currentTarget.checked; setForm((current) => ({ ...current, isWeightPerUnit: nextValue })) }}
              />
            </Stack>
          </Card>
        </div>
        <AppModalFooter>
          <Button disabled={isSaving} variant="default" onClick={onClose}>{t('Скасувати')}</Button>
          <Button color={CREATE_ACTION_COLOR} disabled={!form.invoiceNetId} loading={isSaving} onClick={() => onSubmit(form)}>{t('Створити')}</Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function InvoiceMetadataModal({
  editor,
  isSaving,
  onClose,
  onSubmit,
}: {
  editor: InvoiceEditorState | null
  isSaving: boolean
  onClose: () => void
  onSubmit: (form: InvoiceMetadataForm) => void
}) {
  const { t } = useI18n()
  const opened = Boolean(editor)

  return (
    <AppModal centered opened={opened} size="lg" title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Редагувати інвойс')}</span>} onClose={onClose}>
      {editor && (
        <InvoiceMetadataModalBody
          key={editor.invoice.NetUid || editor.invoice.Id || 'invoice'}
          editor={editor}
          isSaving={isSaving}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      )}
    </AppModal>
  )
}

function InvoiceMetadataModalBody({
  editor,
  isSaving,
  onClose,
  onSubmit,
}: {
  editor: InvoiceEditorState
  isSaving: boolean
  onClose: () => void
  onSubmit: (form: InvoiceMetadataForm) => void
}) {
  const { t } = useI18n()
  const [form, setForm] = useState<InvoiceMetadataForm>(() => createInvoiceMetadataForm(editor.invoice))

  function addFiles(files: File[] | null) {
    if (!files?.length) {
      return
    }

    setForm((current) => ({
      ...current,
      documents: [
        ...current.documents,
        ...createNewInvoiceDocuments(files),
      ],
      files: [...current.files, ...files],
    }))
  }

  function removeDocument(document: SupplyInvoiceDeliveryDocument, index: number) {
    setForm((current) => {
      const documents = [...current.documents]
      const isSavedDocument = Boolean(document.Id || document.DocumentUrl || document.Url)
      const pendingIndex = isSavedDocument
        ? -1
        : current.documents.slice(0, index).filter((item) => !item.Id && !item.DocumentUrl && !item.Url).length

      if (isSavedDocument) {
        documents[index] = { ...document, Deleted: true }
      } else {
        documents.splice(index, 1)
      }

      return {
        ...current,
        documents,
        files: isSavedDocument
          ? current.files
          : removePendingFileAt(current.files, pendingIndex),
      }
    })
  }

  function restoreDocument(document: SupplyInvoiceDeliveryDocument, index: number) {
    setForm((current) => {
      const documents = [...current.documents]

      documents[index] = { ...document, Deleted: false }

      return { ...current, documents }
    })
  }

  return (
    <Stack gap="md">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
        <TextInput
          disabled={isSaving}
          label={t('Номер')}
          value={form.number}
          onChange={(event) => { const nextValue = event.currentTarget.value; setForm((current) => ({ ...current, number: nextValue })) }}
        />
        <AppDateInput
          disabled={isSaving}
          label={t('Дата')}
          type="datetime-local"
          value={form.dateFrom}
          onChange={(event) => { const nextValue = event.currentTarget.value; setForm((current) => ({ ...current, dateFrom: nextValue })) }}
        />
        <NumberInput
          allowNegative={false}
          decimalScale={2}
          disabled={isSaving}
          label={t('Доставка')}
          min={0}
          value={form.deliveryAmount}
          onChange={(value) => setForm((current) => ({ ...current, deliveryAmount: toNonNegativeAmount(value) }))}
        />
        <NumberInput
          allowNegative={false}
          decimalScale={2}
          disabled={isSaving}
          label={t('Знижка')}
          min={0}
          value={form.discountAmount}
          onChange={(value) => setForm((current) => ({ ...current, discountAmount: toNonNegativeAmount(value) }))}
        />
      </SimpleGrid>
      <FileInput
        clearable
        multiple
        disabled={isSaving}
        label={t('Документи інвойсу')}
        leftSection={<FileUp size={16} />}
        value={[]}
        onChange={addFiles}
      />
      <PackListDocumentsList
        documents={form.documents}
        onRemove={removeDocument}
        onRestore={restoreDocument}
      />
      <Divider />
      <AppModalFooter>
        <Button disabled={isSaving} leftSection={<X size={16} />} variant="default" onClick={onClose}>{t('Скасувати')}</Button>
        <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSaving} onClick={() => onSubmit(form)}>{t('Зберегти')}</Button>
      </AppModalFooter>
    </Stack>
  )
}

function PackListMetadataModal({
  editor,
  isSaving,
  onClose,
  onSubmit,
}: {
  editor: PackListEditorState | null
  isSaving: boolean
  onClose: () => void
  onSubmit: (form: PackListMetadataForm) => void
}) {
  const { t } = useI18n()
  const opened = Boolean(editor)

  return (
    <AppModal className="supply-invoice-upload-modal" centered opened={opened} size={760} title={editor?.packList ? t('Редагувати пак лист') : t('Новий пак лист')} onClose={onClose}>
      {editor && (
        <PackListMetadataModalBody
          key={editor.packList?.NetUid || editor.packList?.Id || 'new'}
          editor={editor}
          isSaving={isSaving}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      )}
    </AppModal>
  )
}

export function PackListMetadataModalBody({
  editor,
  isSaving,
  onClose,
  onSubmit,
}: {
  editor: PackListEditorState
  isSaving: boolean
  onClose: () => void
  onSubmit: (form: PackListMetadataForm) => void
}) {
  const { t } = useI18n()
  const [form, setForm] = useState<PackListMetadataForm>(() => createPackListMetadataForm(editor.packList))

  function updateTextField(
    field: 'comment' | 'dateFrom' | 'invNo' | 'markNumber' | 'no' | 'plNo' | 'refNo',
    value: string,
  ) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function addFiles(files: File[] | null) {
    if (!files?.length) {
      return
    }

    setForm((current) => ({
      ...current,
      documents: [
        ...current.documents,
        ...createNewInvoiceDocuments(files),
      ],
      files: [...current.files, ...files],
    }))
  }

  function removeDocument(document: SupplyInvoiceDeliveryDocument, index: number) {
    setForm((current) => {
      const documents = [...current.documents]
      const isSavedDocument = Boolean(document.Id || document.DocumentUrl || document.Url)
      const pendingIndex = isSavedDocument
        ? -1
        : current.documents.slice(0, index).filter((item) => !item.Id && !item.DocumentUrl && !item.Url).length

      if (isSavedDocument) {
        documents[index] = { ...document, Deleted: true }
      } else {
        documents.splice(index, 1)
      }

      return {
        ...current,
        documents,
        files: isSavedDocument
          ? current.files
          : removePendingFileAt(current.files, pendingIndex),
      }
    })
  }

  function restoreDocument(document: SupplyInvoiceDeliveryDocument, index: number) {
    setForm((current) => {
      const documents = [...current.documents]

      documents[index] = { ...document, Deleted: false }

      return { ...current, documents }
    })
  }

  return (
    <Stack gap={12}>
      <div className="supply-invoice-upload-scroll">
        <Card className="app-section-card" withBorder radius="md" padding="sm">
          <Stack gap={8}>
            <Text className="app-section-title" fw={600} size="sm">{t('Реквізити')}</Text>
            <SimpleGrid cols={{ base: 1, xs: 2, sm: 3 }} spacing="sm">
              <TextInput disabled={isSaving} label="INV.NO" value={form.invNo} onChange={(event) => updateTextField('invNo', event.currentTarget.value)} />
              <TextInput disabled={isSaving} label="REF.NO" value={form.refNo} onChange={(event) => updateTextField('refNo', event.currentTarget.value)} />
              <TextInput disabled={isSaving} label="PL.NO" value={form.plNo} onChange={(event) => updateTextField('plNo', event.currentTarget.value)} />
              <TextInput disabled={isSaving} label="Mark" value={form.markNumber} onChange={(event) => updateTextField('markNumber', event.currentTarget.value)} />
              <TextInput disabled={isSaving} label="No" value={form.no} onChange={(event) => updateTextField('no', event.currentTarget.value)} />
              <AppDateInput disabled={isSaving} label={t('Дата')} type="datetime-local" value={form.dateFrom} onChange={(event) => updateTextField('dateFrom', event.currentTarget.value)} />
            </SimpleGrid>
            <Textarea
              autosize
              disabled={isSaving}
              label={t('Коментар')}
              minRows={2}
              value={form.comment}
              onChange={(event) => updateTextField('comment', event.currentTarget.value)}
            />
          </Stack>
        </Card>
        <Card className="app-section-card" withBorder radius="md" padding="sm">
          <Stack gap={8}>
            <Text className="app-section-title" fw={600} size="sm">{t('Документи')}</Text>
            <FileInput
              clearable
              multiple
              disabled={isSaving}
              label={t('Документи')}
              leftSection={<FileUp size={16} />}
              value={[]}
              onChange={addFiles}
            />
            <PackListDocumentsList
              documents={form.documents}
              onRemove={removeDocument}
              onRestore={restoreDocument}
            />
          </Stack>
        </Card>
      </div>
      <AppModalFooter>
        <Button disabled={isSaving} leftSection={<X size={16} />} variant="default" onClick={onClose}>{t('Скасувати')}</Button>
        <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSaving} onClick={() => onSubmit(form)}>{t('Зберегти')}</Button>
      </AppModalFooter>
    </Stack>
  )
}

function PackListDocumentsList({
  documents,
  onRemove,
  onRestore,
}: {
  documents: SupplyInvoiceDeliveryDocument[]
  onRemove: (document: SupplyInvoiceDeliveryDocument, index: number) => void
  onRestore: (document: SupplyInvoiceDeliveryDocument, index: number) => void
}) {
  const { t } = useI18n()

  if (documents.length === 0) {
    return <Text c="dimmed" size="sm">{t('Документів немає')}</Text>
  }

  return (
    <Stack gap="xs">
      {documents.map((document, index) => (
        <Group key={document.NetUid || document.Id} justify="space-between" wrap="nowrap">
          <Stack gap={0}>
            {getDocumentUrl(document) && !document.Deleted ? (
              <Anchor c="dark.6" href={upgradeHttpToHttps(getDocumentUrl(document))} rel="noreferrer" size="sm" target="_blank" underline="always">
                {document.FileName || document.GeneratedName || t('Документ')}
              </Anchor>
            ) : (
              <Text c={document.Deleted ? 'dimmed' : undefined} size="sm" td={document.Deleted ? 'line-through' : undefined}>
                {document.FileName || document.GeneratedName || t('Документ')}
              </Text>
            )}
            {document.Deleted && <Text c="red" size="xs">{t('Буде видалено')}</Text>}
          </Stack>
          {document.Deleted ? (
            <TableRowAction
              action="restore"
              label={t('Відновити')}
              onClick={() => onRestore(document, index)}
            />
          ) : (
            <TableRowAction
              action="delete"
              label={t('Видалити')}
              onClick={() => onRemove(document, index)}
            />
          )}
        </Group>
      ))}
    </Stack>
  )
}

function ParseGrid({
  form,
  isSaving,
  onChange,
}: {
  form: InvoiceUploadForm
  isSaving: boolean
  onChange: Dispatch<SetStateAction<InvoiceUploadForm>>
}) {
  const { t } = useI18n()

  return (
    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
      <NumberInput allowDecimal={false} disabled={isSaving} label={t('Код товару')} min={1} value={form.vendorCodeColumnNumber} onChange={(value) => onChange((current) => ({ ...current, vendorCodeColumnNumber: toPositiveNumber(value) }))} />
      <NumberInput allowDecimal={false} disabled={isSaving} label={t('Кількість')} min={1} value={form.qtyColumnNumber} onChange={(value) => onChange((current) => ({ ...current, qtyColumnNumber: toPositiveNumber(value) }))} />
      <NumberInput allowDecimal={false} disabled={isSaving} label={t('З рядка')} min={1} value={form.startRow} onChange={(value) => onChange((current) => ({ ...current, startRow: toPositiveNumber(value) }))} />
      <NumberInput allowDecimal={false} disabled={isSaving} label={t('До рядка')} min={1} value={form.endRow} onChange={(value) => onChange((current) => ({ ...current, endRow: toPositiveNumber(value) }))} />
      <NumberInput allowDecimal={false} disabled={isSaving || form.withTotalAmount} label={t('Ціна')} min={1} value={form.unitPriceColumnNumber} onChange={(value) => onChange((current) => ({ ...current, unitPriceColumnNumber: toPositiveNumber(value) }))} />
      <NumberInput allowDecimal={false} disabled={isSaving || !form.withTotalAmount} label={t('Сума')} min={1} value={form.totalAmountColumnNumber} onChange={(value) => onChange((current) => ({ ...current, totalAmountColumnNumber: toPositiveNumber(value) }))} />
    </SimpleGrid>
  )
}

function createInvoiceMetadataForm(invoice: SupplyInvoice): InvoiceMetadataForm {
  return {
    dateFrom: formatDateTimeInput(invoice.DateFrom ? new Date(invoice.DateFrom) : new Date()),
    deliveryAmount: toNumberInputValue(invoice.DeliveryAmount),
    discountAmount: toNumberInputValue(invoice.DiscountAmount),
    documents: (invoice.InvoiceDocuments || []).map((document) => ({ ...document })),
    files: [],
    number: invoice.Number || '',
  }
}

function createPackListMetadataForm(packList: PackingList | null): PackListMetadataForm {
  return {
    comment: packList?.Comment || '',
    dateFrom: formatDateTimeInput(packList?.FromDate ? new Date(packList.FromDate) : new Date()),
    documents: (packList?.InvoiceDocuments || []).map((document) => ({ ...document })),
    files: [],
    invNo: packList?.InvNo || '',
    markNumber: packList?.MarkNumber || '',
    no: packList?.No || '',
    plNo: packList?.PlNo || '',
    refNo: packList?.RefNo || '',
  }
}

function createNewInvoiceDocuments(files: File[]): SupplyInvoiceDeliveryDocument[] {
  return files.map((file) => ({
    ContentType: file.type,
    Deleted: false,
    FileName: file.name,
    NetUid: createNetUid(),
  }))
}

function createNetUid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = (Math.random() * 16) | 0
    const value = character === 'x' ? random : (random & 0x3) | 0x8

    return value.toString(16)
  })
}

function getDocumentUrl(document: SupplyInvoiceDeliveryDocument): string {
  return document.DocumentUrl || document.Url || ''
}

function removePendingFileAt(files: File[], pendingIndex: number): File[] {
  if (pendingIndex < 0 || pendingIndex >= files.length) {
    return files
  }

  return files.filter((_, index) => index !== pendingIndex)
}

function toNonNegativeAmount(value: number | string): NumberFieldValue {
  const numberValue = typeof value === 'number' ? value : Number(value)

  return Number.isFinite(numberValue) && numberValue >= 0 ? numberValue : ''
}

function toNumberInputValue(value?: number): number | '' {
  return typeof value === 'number' && Number.isFinite(value) ? value : ''
}

function toPositiveNumber(value: number | string): NumberFieldValue {
  const numberValue = typeof value === 'number' ? value : Number(value)

  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : ''
}

function formatDateTimeInput(date: Date): string {
  return formatLocalDateTime(date).slice(0, 16)
}
