import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import {
  ActionIcon,
  Alert,
  Button,
  Card,
  Checkbox,
  Group,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { CircleAlert, Plus, Trash2 } from 'lucide-react'
import { useEffect } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { TableChip } from '../../../shared/ui/TableChip'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import type {
  NewPaymentProtocolFormValues,
  ProtocolUser,
  SupplyOrderUkrainePaymentDeliveryProtocol,
  SupplyOrderUkrainePaymentDeliveryProtocolKey,
} from '../types'
import { formatDate, formatMoney, responsibleName } from './helpers'
import { fromDateInput, toDateInput } from './helpers'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import './payment-delivery-protocols-section.css'

type SelectOption = {
  label: string
  value: string
}

const MONEY_PRECISION = 2
const PERCENT_MAX = 100

function ProtocolRow({
  canRemove,
  onRemove,
  protocol,
}: {
  canRemove: boolean
  onRemove: () => void
  protocol: SupplyOrderUkrainePaymentDeliveryProtocol
}) {
  const { t } = useI18n()
  const task = protocol.SupplyPaymentTask

  return (
    <Card className="supply-payment-protocol-card" withBorder radius="md" padding="md">
      <Stack gap="xs">
        <Group justify="space-between" align="center">
          <Text className="supply-payment-protocol-title">{protocol.SupplyOrderUkrainePaymentDeliveryProtocolKey?.Key || t('Платіжні задачі')}</Text>
          {canRemove && (
            <Tooltip label={t('Видалити')}>
              <ActionIcon aria-label={t('Видалити')} className="supply-payment-remove-action" color="red" variant="subtle" onClick={onRemove}>
                <Trash2 size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>

        <Group className="supply-payment-detail-row" justify="space-between">
          <Text>
            {t('Вартість Брутто')}
          </Text>
          <Text className="is-mono">
            {formatMoney(protocol.Value)}
          </Text>
        </Group>
        <Group className="supply-payment-detail-row" justify="space-between">
          <Text>
            {t('Відсоток')}
          </Text>
          <Text className="is-mono">
            {formatPercent(protocol.Discount)}
          </Text>
        </Group>
        <Group className="supply-payment-detail-row" justify="space-between">
          <Text>
            {t('Вид витрати')}
          </Text>
          <Text className="is-strong">
            {protocol.IsAccounting ? t('Бух. витрата') : t('Упр. витрата')}
          </Text>
        </Group>

        {task && (
          <Stack className="supply-payment-task-snippet" gap={2}>
            <Text>{responsibleName(task.User) || ''}</Text>
            <Text>
              {t('Сплатити до')}: {formatDate(task.PayToDate)}
            </Text>
            {task.Comment && (
              <Text>
                {task.Comment}
              </Text>
            )}
          </Stack>
        )}
      </Stack>
    </Card>
  )
}

export function PaymentDeliveryProtocolsSection({
  canCreateProtocol,
  canRemoveProtocol,
  isSaving,
  onCreateProtocol,
  onRemoveProtocol,
  protocolKeys,
  protocols,
  totalGrossPriceLocal,
  users,
}: {
  canCreateProtocol: boolean
  canRemoveProtocol: boolean
  isSaving: boolean
  onCreateProtocol: (values: NewPaymentProtocolFormValues) => Promise<void>
  onRemoveProtocol: (protocol: SupplyOrderUkrainePaymentDeliveryProtocol) => Promise<void>
  protocolKeys: SupplyOrderUkrainePaymentDeliveryProtocolKey[]
  protocols: SupplyOrderUkrainePaymentDeliveryProtocol[]
  totalGrossPriceLocal: number
  users: ProtocolUser[]
}) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const [isFormOpen, setFormOpen] = useValueState(false)
  const [removeTarget, setRemoveTarget] = useValueState<SupplyOrderUkrainePaymentDeliveryProtocol | null>(null)
  const [value, setValue] = useValueState('')
  const [discount, setDiscount] = useValueState('')
  const [protocolKey, setProtocolKey] = useValueState<SupplyOrderUkrainePaymentDeliveryProtocolKey | null>(null)
  const [responsible, setResponsible] = useValueState<ProtocolUser | null>(null)
  const [payToDate, setPayToDate] = useValueState(() => toDateInput(new Date()))
  const [comment, setComment] = useValueState('')
  const [isAccounting, setAccounting] = useValueState(false)
  const [validationError, setValidationError] = useValueState<string | null>(null)
  const [prevOpened, setPrevOpened] = useValueState(isFormOpen)

  useEffect(() => {
    if (!canCreateProtocol) {
      setFormOpen(false)
    }
  }, [canCreateProtocol, setFormOpen])

  useEffect(() => {
    if (!canRemoveProtocol) {
      setRemoveTarget(null)
    }
  }, [canRemoveProtocol, setRemoveTarget])

  // The drawer can be opened before its independently loaded dictionaries arrive.
  // Populate defaults when they arrive instead of leaving a visually selectable but
  // invalid empty field and a permanently disabled save action.
  useEffect(() => {
    if (!isFormOpen) {
      return
    }

    if (!protocolKey && protocolKeys[0]) {
      setProtocolKey(protocolKeys[0])
    }
    if (!responsible && users[0]) {
      setResponsible(users[0])
    }
  }, [isFormOpen, protocolKey, protocolKeys, responsible, setProtocolKey, setResponsible, users])

  if (isFormOpen !== prevOpened) {
      setPrevOpened(isFormOpen)

    if (isFormOpen) {
      const initialValues = getInitialProtocolValues(protocols, totalGrossPriceLocal, false)

      setValue(initialValues.value)
      setDiscount(initialValues.discount)
      setProtocolKey(protocolKeys[0] || null)
      setResponsible(users[0] || null)
      setPayToDate(toDateInput(new Date()))
      setComment('')
      setAccounting(false)
      setValidationError(null)
    }
  }

  const visibleProtocols = protocols.filter((protocol) => !protocol.Deleted)
  const keyOptions = toProtocolKeyOptions(protocolKeys)
  const userOptions = toProtocolUserOptions(users)
  const currentValue = readPositiveNumber(value)
  const currentDiscount = readPositiveNumber(discount)
  const applicableProtocols = visibleProtocols.filter(
    (protocol) => Boolean(protocol.IsAccounting) === isAccounting,
  )
  const existingValue = sumProtocolValues(applicableProtocols, 'Value')
  const existingDiscount = sumProtocolValues(applicableProtocols, 'Discount')
  const hasKnownTotal = totalGrossPriceLocal > 0

  function updateAccounting(nextIsAccounting: boolean) {
    setAccounting(nextIsAccounting)
    setValidationError(null)
  }

  function updateDiscount(nextValue: string) {
    const numericDiscount = clampNumber(readNumberInput(nextValue) || 0, 0, PERCENT_MAX)
    const nextDiscount = formatInputNumber(numericDiscount)
    const nextAmount = hasKnownTotal ? roundNumber(totalGrossPriceLocal * (numericDiscount / 100)) : currentValue

    setDiscount(nextDiscount)
    setValue(nextAmount ? formatInputNumber(nextAmount) : '')
  }

  function updateValue(nextValue: string) {
    const rawValue = readNumberInput(nextValue) || 0
    const numericValue = hasKnownTotal ? clampNumber(rawValue, 0, totalGrossPriceLocal) : Math.max(rawValue, 0)
    const nextDiscount = hasKnownTotal ? roundNumber((numericValue / totalGrossPriceLocal) * 100) : currentDiscount

    setValue(formatInputNumber(numericValue))
    setDiscount(nextDiscount ? formatInputNumber(nextDiscount) : '')
  }

  async function handleSubmit() {
    return runActionOnce('handleSubmit', async () => {
      if (!canCreateProtocol) {
        return
      }

      if (!protocolKey?.Key) {
        setValidationError(t('Оберіть форму платежу'))

        return
      }

      if (!currentValue) {
        setValidationError(t('Введіть вартість брутто'))

        return
      }

      if (hasKnownTotal && !currentDiscount) {
        setValidationError(t('Введіть відсоток'))

        return
      }

      if (hasKnownTotal && roundNumber(existingValue + currentValue) > roundNumber(totalGrossPriceLocal)) {
        setValidationError(t('Сума платежів не може бути більшою за суму замовлення'))

        return
      }

      if (hasKnownTotal && roundNumber(existingDiscount + currentDiscount) > PERCENT_MAX) {
        setValidationError(t('Сума платежів не може бути більшою за суму замовлення'))

        return
      }

      setValidationError(null)
      try {
        await onCreateProtocol({
          comment,
          discount,
          isAccounting,
          payToDate: fromDateInput(payToDate),
          protocolKey,
          responsible,
          value,
        })
        setFormOpen(false)
      } catch {
        // Parent renders the action error; keep the form open on failure.
      }
    })
  }

  async function handleRemoveConfirm() {
    return runActionOnce('handleRemoveConfirm', async () => {
      if (!canRemoveProtocol || !removeTarget) {
        return
      }

      try {
        await onRemoveProtocol(removeTarget)
        setRemoveTarget(null)
      } catch {
        // Parent renders the action error; keep the confirmation open on failure.
      }
    })
  }

  return (
    <Stack className="supply-payment-section supply-delivery-protocols" gap={8}>
      <Group justify="space-between" align="center" gap={8}>
        <Group gap={8} className="supply-delivery-protocols-heading">
          <Text className="app-section-title" fw={600} size="sm">
            {t('Протоколи доставки')}
          </Text>
          <TableChip value={visibleProtocols.length} />
        </Group>
        {canCreateProtocol && (
          <Button className="supply-payment-action-button" color={CREATE_ACTION_COLOR} leftSection={<Plus size={16} />} onClick={() => setFormOpen(true)}>
            {t('Створити платіжну задачу')}
          </Button>
        )}
      </Group>

      {visibleProtocols.length === 0 ? (
        <div className="supply-delivery-protocols-empty">
          <Text size="sm" c="gray.8">{t('Протоколів доставки ще немає')}</Text>
        </div>
      ) : (
        <Stack gap="md">
          {visibleProtocols.map((protocol, index) => (
            <ProtocolRow
              canRemove={canRemoveProtocol}
              key={protocol.NetUid || index}
              protocol={protocol}
              onRemove={() => setRemoveTarget(protocol)}
            />
          ))}
        </Stack>
      )}

      <AppModal
        className="app-compact-form"
        opened={isFormOpen}
        size={700}
        title={t('Створити платіжну задачу')}
        onClose={() => setFormOpen(false)}
      >
        <Card className="app-section-card" withBorder padding={12} radius="md">
          <Stack gap={8}>
            {validationError && (
              <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
                {validationError}
              </Alert>
            )}

            <Select w={300} maw="100%"
              data={keyOptions}
              label={t('Форма платежу')}
              searchable
              value={protocolKey?.NetUid || null}
              onChange={(netUid) => setProtocolKey(findByNetUid(protocolKeys, netUid))}
            />
            <Group align="end" gap={8}>
              <TextInput w={160} maw="100%"
                label={t('Вартість Брутто')}
                type="number"
                value={value}
                onChange={(event) => updateValue(event.currentTarget.value)}
              />
              <TextInput w={120} maw="100%"
                label={t('Відсоток')}
                max={PERCENT_MAX}
                min={0}
                type="number"
                value={discount}
                onChange={(event) => updateDiscount(event.currentTarget.value)}
              />
            </Group>
            <Checkbox
              checked={isAccounting}
              label={t('Бух. витрата')}
              onChange={(event) => updateAccounting(event.currentTarget.checked)}
            />

            <Group align="end" gap={8}>
              <AppDateInput w={170} maw="100%"
                label={t('Сплатити до')}
                type="date"
                value={payToDate}
                onChange={(event) => setPayToDate(event.currentTarget.value)}
              />
              <Select w={300} maw="100%"
                clearable
                data={userOptions}
                label={t('Відповідальний за оплату')}
                searchable
                value={responsible?.NetUid || null}
                onChange={(netUid) => setResponsible(findByNetUid(users, netUid))}
              />
            </Group>
            <Textarea
              label={t('Коментар')}
              value={comment}
              onChange={(event) => setComment(event.currentTarget.value)}
            />

          </Stack>
        </Card>
        <AppModalFooter>
          <Button variant="default" disabled={isSaving} onClick={() => setFormOpen(false)}>
            {t('Скасувати')}
          </Button>
          <Button color={CREATE_ACTION_COLOR} loading={isSaving} onClick={handleSubmit}>
            {t('Зберегти')}
          </Button>
        </AppModalFooter>
      </AppModal>

      <AppModal
        centered
        className="app-form-sheet"
        opened={Boolean(removeTarget)}
        title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Видалити')}</span>}
        onClose={() => setRemoveTarget(null)}
      >
        <Stack className="app-compact-form" gap="md">
          <Text size="sm">{t('Ви впевнені, що хочете видалити?')}</Text>
          <AppModalFooter>
            <Button disabled={isSaving} variant="default" onClick={() => setRemoveTarget(null)}>
              {t('Скасувати')}
            </Button>
            <Button color="red" loading={isSaving} onClick={handleRemoveConfirm}>
              {t('Видалити')}
            </Button>
          </AppModalFooter>
        </Stack>
      </AppModal>
    </Stack>
  )
}

function findByNetUid<T extends { NetUid?: string }>(items: T[], netUid: string | null): T | null {
  if (!netUid) {
    return null
  }

  const normalized = netUid.toLowerCase()

  return items.find((item) => item.NetUid?.toLowerCase() === normalized) || null
}

function toProtocolKeyOptions(protocolKeys: SupplyOrderUkrainePaymentDeliveryProtocolKey[]): SelectOption[] {
  const options: SelectOption[] = []

  for (const key of protocolKeys) {
    if (!key.NetUid || !key.Key) {
      continue
    }

    options.push({ label: key.Key, value: key.NetUid })
  }

  return options
}

function toProtocolUserOptions(users: ProtocolUser[]): SelectOption[] {
  const options: SelectOption[] = []

  for (const user of users) {
    if (!user.NetUid) {
      continue
    }

    options.push({ label: responsibleName(user) || user.FullName || '', value: user.NetUid })
  }

  return options
}

function getInitialProtocolValues(
  protocols: SupplyOrderUkrainePaymentDeliveryProtocol[],
  totalGrossPriceLocal: number,
  isAccounting: boolean,
): { discount: string; value: string } {
  if (totalGrossPriceLocal <= 0) {
    return {
      discount: '',
      value: '',
    }
  }

  const visibleProtocols = protocols.filter(
    (protocol) => !protocol.Deleted && Boolean(protocol.IsAccounting) === isAccounting,
  )
  const existingDiscount = sumProtocolValues(visibleProtocols, 'Discount')
  const existingValue = sumProtocolValues(visibleProtocols, 'Value')
  const remainingDiscount = clampNumber(roundNumber(PERCENT_MAX - existingDiscount), 0, PERCENT_MAX)
  const remainingValue = clampNumber(roundNumber(totalGrossPriceLocal - existingValue), 0, totalGrossPriceLocal)

  return {
    discount: formatInputNumber(remainingDiscount),
    value: formatInputNumber(remainingValue),
  }
}

function sumProtocolValues(
  protocols: SupplyOrderUkrainePaymentDeliveryProtocol[],
  key: 'Discount' | 'Value',
): number {
  return roundNumber(protocols.reduce((total, protocol) => total + (readNumberInput(protocol[key]) || 0), 0))
}

function readPositiveNumber(value: string): number {
  return Math.max(0, readNumberInput(value) || 0)
}

function readNumberInput(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }

  if (typeof value !== 'string') {
    return null
  }

  const normalized = value.trim().replace(',', '.')

  if (!normalized) {
    return null
  }

  const parsed = Number(normalized)

  return Number.isFinite(parsed) ? parsed : null
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function roundNumber(value: number): number {
  const multiplier = 10 ** MONEY_PRECISION

  return Math.round(value * multiplier) / multiplier
}

function formatInputNumber(value: number): string {
  return value ? String(roundNumber(value)) : ''
}

function formatPercent(value: number | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return ''
  }

  return `${roundNumber(value)} %`
}
