import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  FileButton,
  Group,
  NumberInput,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Pencil, Save, Trash2, Upload } from 'lucide-react'
import { useEffect, useReducer } from 'react'
import { formatLocalDateTime } from '../../../shared/date/dateTime'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { TableChip } from '../../../shared/ui/TableChip'
import { useI18n } from '../../../shared/i18n/useI18n'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { upgradeHttpToHttps } from '../../../shared/url/upgradeHttpToHttps'
import {
  deleteDirectSupplyOrderLogisticProformDocument,
  updateDirectSupplyOrderProForm,
  uploadDirectSupplyOrderLogisticProformDocuments,
} from '../api/supplyUkraineOrdersApi'
import { useAuth } from '../../auth/useAuth'
import { hasSupplyProForm } from '../proFormHelpers'
import type { DirectSupplyOrder, SupplyProForm, SupplyProFormDocument } from '../types'
import { AppDateInput } from '../../../shared/ui/AppDateInput'

import './supply-order-document-summary.css'

const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})
const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'short', timeStyle: 'short' })

type ProFormCardState = {
  date: string
  time: string
  draft: SupplyProForm
  files: File[]
  isEditing: boolean
  isSaving: boolean
  orderNetUid?: string
}

type ProFormCardAction =
  | { type: 'addFiles', files: File[] }
  | { type: 'cancel', order: DirectSupplyOrder }
  | { type: 'removeLocalDocument', document: SupplyProFormDocument }
  | { type: 'saved', order: DirectSupplyOrder }
  | { type: 'setDraft', patch: Partial<SupplyProForm> }
  | { type: 'setDate' | 'setTime', value: string }
  | { type: 'setSaving', value: boolean }
  | { type: 'startEditing', localDateTime: string }
  | { type: 'sync', order: DirectSupplyOrder }

export function DirectSupplyOrderProFormCard({
  canEdit,
  order,
  onError,
  onOrderUpdated,
  onReload,
}: {
  canEdit: boolean
  onError: (message: string) => void
  onOrderUpdated: (order: DirectSupplyOrder) => void
  onReload: () => Promise<void>
  order: DirectSupplyOrder
}) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const [state, dispatch] = useReducer(proFormCardReducer, order, createInitialProFormCardState)
  const { draft, files, isEditing, isSaving } = state
  const documents = (draft.ProFormDocuments || []).filter((document) => !document.Deleted)
  const hasProForm = hasSupplyProForm(order)
  const canOpenEditor = canEdit && (hasProForm || Boolean(order.IsApproved))

  useEffect(() => {
    dispatch({ type: 'sync', order })
  }, [order])

  useEffect(() => {
    if (!canEdit && isEditing) {
      dispatch({ type: 'cancel', order })
    }
  }, [canEdit, isEditing, order])

  async function removeDocument(document: SupplyProFormDocument) {
    return runActionOnce('removeDocument', async () => {
      if (!hasPermission(PermissionKeys.OrdersUkraine.LogisticWay.CreateProforma)) {
        onError(t('Право на цю дію було відкликано'))
        return
      }

      if (document.NetUid) {
        dispatch({ type: 'setSaving', value: true })

        try {
          await deleteDirectSupplyOrderLogisticProformDocument(document.NetUid)
          await onReload()
          notifications.show({ color: 'green', message: t('Документ видалено') })
        } catch (deleteError) {
          onError(deleteError instanceof Error ? deleteError.message : t('Не вдалося видалити документ'))
        } finally {
          dispatch({ type: 'setSaving', value: false })
        }
        return
      }

      dispatch({ type: 'removeLocalDocument', document })
    })
  }

  async function saveProForm() {
    return runActionOnce('saveProForm', async () => {
      if (!order.NetUid) {
        return
      }

      if (!hasPermission(PermissionKeys.OrdersUkraine.LogisticWay.CreateProforma)) {
        onError(t('Право на цю дію було відкликано'))
        return
      }

      const localDateTime = `${state.date}T${state.time}`
      const validationError = validateProFormDraft(draft, localDateTime, t)

      if (validationError) {
        onError(validationError)
        return
      }

      const payloadProForm = toProFormPayload(draft, localDateTime)

      dispatch({ type: 'setSaving', value: true })

      try {
        const updatedWithProForm = await updateDirectSupplyOrderProForm({
          ...order,
          SupplyProForm: payloadProForm,
        })
        const uploadSource = updatedWithProForm?.SupplyProForm || payloadProForm
        const uploadOrderNetId = updatedWithProForm?.NetUid || order.NetUid
        const uploadedOrder = files.length > 0
          ? await uploadDirectSupplyOrderLogisticProformDocuments({
            files,
            orderNetId: uploadOrderNetId,
            proForm: uploadSource,
          })
          : null
        const nextOrder = uploadedOrder || updatedWithProForm

        if (nextOrder) {
          onOrderUpdated(nextOrder)
          dispatch({ type: 'saved', order: nextOrder })
        } else {
          await onReload()
        }

        notifications.show({ color: 'green', message: t('Проформу збережено') })
      } catch (saveError) {
        onError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти проформу'))
      } finally {
        dispatch({ type: 'setSaving', value: false })
      }
    })
  }

  return (
    <Card className="supply-detail-card" withBorder radius="md" padding={12}>
      <Stack gap={8}>
        <Group justify="space-between" gap="sm" wrap="wrap">
          <Group gap="xs">
            <Text className="app-section-title" fw={600} size="sm">
              {t('Проформа')}
            </Text>
            <Badge className={`app-role-pill ${hasProForm ? 'is-green' : 'is-orange'}`} variant="light">
              {hasProForm ? t('Створено') : t('Потрібно створити')}
            </Badge>
          </Group>
          {isEditing ? (
            <Group gap="xs">
              <Button
                color={CREATE_ACTION_COLOR}
                leftSection={<Save size={16} />}
                loading={isSaving}
                size="xs"
                onClick={() => void saveProForm()}
              >
                {t('Зберегти')}
              </Button>
            </Group>
          ) : canOpenEditor ? (
            <Button
              color={CREATE_ACTION_COLOR}
              leftSection={<Pencil size={16} />}
              size="xs"
              onClick={() => dispatch({
                type: 'startEditing',
                localDateTime: toLocalMinute(hasProForm ? draft.DateFrom : new Date()),
              })}
            >
              {hasProForm ? t('Редагувати') : t('Створити')}
            </Button>
          ) : null}
        </Group>

        <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing={12} verticalSpacing={8}>
          {isEditing ? (
            <>
              <TextInput
                label={t('Номер')}
                required
                value={draft.Number || ''}
                onChange={(event) => dispatch({ type: 'setDraft', patch: { Number: event.currentTarget.value } })}
              />
              <NumberInput
                hideControls
                allowNegative={false}
                decimalScale={2}
                label={t('Сума нетто')}
                min={0}
                required
                value={typeof draft.NetPrice === 'number' ? draft.NetPrice : ''}
                onChange={(value) => dispatch({ type: 'setDraft', patch: { NetPrice: typeof value === 'number' ? value : Number(value) || undefined } })}
              />
              <SimpleGrid cols={2} spacing="xs">
                <AppDateInput
                  label={t('Дата')}
                  required
                  value={state.date}
                  onChange={(event) => dispatch({ type: 'setDate', value: event.currentTarget.value })}
                />
                <TextInput
                  label={t('Час')}
                  required
                  type="time"
                  value={state.time}
                  onChange={(event) => dispatch({ type: 'setTime', value: event.currentTarget.value })}
                />
              </SimpleGrid>
            </>
          ) : (
            <>
              <InfoBlock label={t('Номер')} document value={draft.Number || ''} />
              <InfoBlock label={t('Сума нетто')} mono value={formatMoney(draft.NetPrice)} />
              <InfoBlock label={t('Дата')} mono value={formatDateTime(draft.DateFrom)} />
            </>
          )}
        </SimpleGrid>

        <Stack className={`supply-order-documents${documents.length === 0 ? ' is-empty' : ''}`} gap={8}>
          <Group justify="space-between" gap="xs" wrap="wrap">
            <Group gap={8} wrap="nowrap">
              <Text className="app-section-title" fw={600} size="sm">
                {t('Документи')}
              </Text>
              <TableChip tone="neutral" value={documents.length} />
            </Group>
            {isEditing && (
              <FileButton multiple onChange={(nextFiles) => dispatch({ type: 'addFiles', files: nextFiles || [] })}>
                {(fileProps) => (
                  <Button {...fileProps} disabled={isSaving} leftSection={<Upload size={16} />} size="xs" variant="default">
                    {t('Додати файли')}
                  </Button>
                )}
              </FileButton>
            )}
          </Group>

          {documents.length === 0 ? (
            <Text className="supply-order-documents__empty" size="xs">
              {t('Документів немає')}
            </Text>
          ) : (
            <Stack gap={8}>
              {documents.map((document, index) => (
                <Group
                  key={getProFormDocumentKey(document, index)}
                  justify="space-between"
                  gap="xs"
                  wrap="nowrap"
                  style={{
                    border: '1px solid var(--mantine-color-gray-2)',
                    borderRadius: 8,
                    padding: '8px 12px',
                  }}
                >
                  <Stack gap={0} style={{ minWidth: 0 }}>
                    {document.DocumentUrl ? (
                      <a className="document-link" href={upgradeHttpToHttps(document.DocumentUrl)} rel="noreferrer" target="_blank">
                        {document.FileName || document.Name || t('Документ')}
                      </a>
                    ) : (
                      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                        {document.FileName || document.Name || t('Документ')}
                      </Text>
                    )}
                    {getLocalProFormFile(files, document)?.size ? (
                      <Text c="dimmed" size="xs">
                        {formatFileSize(getLocalProFormFile(files, document)?.size || 0)}
                      </Text>
                    ) : null}
                  </Stack>
                  {isEditing && (
                    <Tooltip label={t('Видалити')}>
                      <ActionIcon
                        aria-label={t('Видалити')}
                        color="red"
                        disabled={isSaving}
                        size="sm"
                        variant="subtle"
                        onClick={() => void removeDocument(document)}
                      >
                        <Trash2 size={16} />
                      </ActionIcon>
                    </Tooltip>
                  )}
                </Group>
              ))}
            </Stack>
          )}
        </Stack>
      </Stack>
    </Card>
  )
}

function proFormCardReducer(state: ProFormCardState, action: ProFormCardAction): ProFormCardState {
  switch (action.type) {
    case 'addFiles':
      return {
        ...state,
        draft: {
          ...state.draft,
          ProFormDocuments: mergeProFormDraftDocuments(state.draft.ProFormDocuments || [], action.files),
        },
        files: mergeProFormFiles(state.files, action.files),
      }
    case 'cancel':
    case 'saved':
      return createInitialProFormCardState(action.order)
    case 'sync': {
      if (state.isEditing && state.orderNetUid === action.order.NetUid) {
        const incomingProForm = action.order.SupplyProForm
        return {
          ...state,
          draft: {
            ...state.draft,
            Id: incomingProForm?.Id ?? state.draft.Id,
            NetUid: incomingProForm?.NetUid ?? state.draft.NetUid,
            PaymentDeliveryProtocols: incomingProForm?.PaymentDeliveryProtocols ?? state.draft.PaymentDeliveryProtocols,
            Updated: incomingProForm?.Updated ?? state.draft.Updated,
          },
        }
      }

      return createInitialProFormCardState(action.order)
    }
    case 'removeLocalDocument':
      return {
        ...state,
        draft: {
          ...state.draft,
          ProFormDocuments: (state.draft.ProFormDocuments || []).filter((document) => document !== action.document),
        },
        files: state.files.filter((file) => file.name !== action.document.FileName),
      }
    case 'setDraft':
      return {
        ...state,
        draft: { ...state.draft, ...action.patch },
      }
    case 'setSaving':
      return {
        ...state,
        isSaving: action.value,
      }
    case 'setDate':
      return { ...state, date: action.value }
    case 'setTime':
      return { ...state, time: action.value }
    case 'startEditing':
      return {
        ...state,
        date: action.localDateTime.slice(0, 10),
        time: action.localDateTime.slice(11),
        isEditing: true,
      }
    default:
      return state
  }
}

function createInitialProFormCardState(order: DirectSupplyOrder): ProFormCardState {
  return {
    draft: createProFormDraft(order),
    date: '',
    time: '',
    files: [],
    isEditing: false,
    isSaving: false,
    orderNetUid: order.NetUid,
  }
}

function createProFormDraft(order: DirectSupplyOrder): SupplyProForm {
  const proForm = order.SupplyProForm

  return {
    ...(proForm || {}),
    NetPrice: typeof proForm?.NetPrice === 'number'
      ? proForm.NetPrice
      : typeof order.NetPrice === 'number'
        ? order.NetPrice
        : undefined,
    ProFormDocuments: Array.isArray(proForm?.ProFormDocuments) ? proForm.ProFormDocuments : [],
  }
}

function mergeProFormFiles(currentFiles: File[], nextFiles: File[]): File[] {
  const fileNames = new Set(currentFiles.map((file) => file.name))
  const merged = [...currentFiles]

  nextFiles.forEach((file) => {
    if (!fileNames.has(file.name)) {
      fileNames.add(file.name)
      merged.push(file)
    }
  })

  return merged
}

function mergeProFormDraftDocuments(currentDocuments: SupplyProFormDocument[], files: File[]): SupplyProFormDocument[] {
  const documentNames = new Set<string>()
  const merged = [...currentDocuments]

  currentDocuments.forEach((document) => {
    if (!document.Deleted) {
      const name = document.FileName || document.Name

      if (name) {
        documentNames.add(name)
      }
    }
  })

  files.forEach((file) => {
    if (!documentNames.has(file.name)) {
      documentNames.add(file.name)
      merged.push({
        ContentType: file.type,
        FileName: file.name,
        Name: file.name,
      })
    }
  })

  return merged
}

function validateProFormDraft(proForm: SupplyProForm, localDateTime: string, t: (value: string) => string): string | null {
  if (!proForm.Number?.trim()) {
    return t('Вкажіть номер проформи')
  }

  if (!proForm.NetPrice || proForm.NetPrice <= 0) {
    return t('Вкажіть суму проформи')
  }

  if (toLocalMinute(localDateTime) !== localDateTime) {
    return t('Вкажіть коректну дату та час')
  }

  if (!(proForm.ProFormDocuments || []).some((document) => !document.Deleted)) {
    return t('Додайте документ проформи')
  }

  return null
}

function toProFormPayload(proForm: SupplyProForm, localDateTime: string): SupplyProForm {
  return {
    ...proForm,
    DateFrom: localDateTime === toLocalMinute(proForm.DateFrom) ? proForm.DateFrom : new Date(localDateTime).toISOString(),
    NetPrice: Number(proForm.NetPrice) || 0,
    Number: proForm.Number?.trim(),
    ProFormDocuments: proForm.ProFormDocuments || [],
  }
}

function toLocalMinute(value?: Date | string | null): string {
  if (!value) {
    return ''
  }

  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? '' : formatLocalDateTime(date).slice(0, 16)
}

function getProFormDocumentKey(document: SupplyProFormDocument, index: number): string {
  return String(document.NetUid || document.Id || document.DocumentUrl || document.GeneratedName || document.FileName || index)
}

function getLocalProFormFile(files: File[], document: SupplyProFormDocument): File | null {
  return files.find((file) => file.name === document.FileName) || null
}

function formatFileSize(size: number): string {
  if (size < 1024) {
    return `${size} B`
  }

  if (size < 1024 * 1024) {
    return `${Math.round(size / 102.4) / 10} KB`
  }

  return `${Math.round(size / 1024 / 102.4) / 10} MB`
}

function InfoBlock({ document, label, mono, value }: { document?: boolean, label: string, mono?: boolean, value: string }) {
  return (
    <Stack gap={2}>
      <Text c="gray.8" size="xs">{label}</Text>
      {document ? <TableChip tone="document" value={value} /> : (
        <Text ff={mono ? 'var(--font-mono)' : undefined} fw={600} size="sm">
          {value}
        </Text>
      )}
    </Stack>
  )
}

/* Empty values render blank (§5/§7.2) — never a dash. */
function formatDateTime(value?: Date | string | null): string {
  if (!value) {
    return ''
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return dateTimeFormatter.format(date)
}

function formatMoney(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : ''
}
