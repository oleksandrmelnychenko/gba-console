import { ActionIcon, Button, Group, Popover, TextInput, Tooltip, VisuallyHidden } from '@mantine/core'
import { DatePicker, type DatePickerPreset } from '@mantine/dates'
import { CalendarDays, Ellipsis } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useI18n } from '../i18n/useI18n'
import { formatKyivBusinessDate } from '../date/dateTime'
import './toolbar-date-range-filter.css'

type Props = {
  from: string
  to: string
  min?: string
  max?: string
  disabled?: boolean
  required?: boolean
  fromLabel?: string
  toLabel?: string
  label?: string
  trigger?: 'calendar' | 'more' | 'range'
  presets?: DatePickerPreset<'range'>[]
  onChange: (range: { from: string; to: string }) => void
}

function displayDate(value: string) {
  return value ? value.split('-').reverse().join('.') : '…'
}

function validDate(date: string, min?: string, max?: string) {
  const timestamp = Date.parse(`${date}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === date &&
    (!min || date >= min) && (!max || date <= max)
}

function validateRange(range: { from: string; to: string }, required: boolean, min?: string, max?: string) {
  if (required && (!range.from || !range.to)) return 'Вкажіть дату початку та дату завершення'
  if ((range.from && !validDate(range.from, min, max)) || (range.to && !validDate(range.to, min, max))) {
    return 'Вкажіть коректні дати в межах дозволеного періоду'
  }
  if (range.from && range.to && range.from > range.to) return 'Дата «Від» має бути не пізніше дати «До»'
  return null
}

function buildPresets(t: (key: string) => string, today: string): DatePickerPreset<'range'>[] {
  const [year, month, day] = today.split('-').map(Number)
  const calendarDate = (monthIndex: number, dayOfMonth: number) =>
    new Date(Date.UTC(year, monthIndex, dayOfMonth)).toISOString().slice(0, 10)
  const shifted = (days: number) => calendarDate(month - 1, day - days)

  return [
    { label: t('Сьогодні'), value: [today, today] },
    { label: t('Вчора'), value: [shifted(1), shifted(1)] },
    { label: t('7 днів'), value: [shifted(6), today] },
    { label: t('30 днів'), value: [shifted(29), today] },
    { label: t('Цей місяць'), value: [calendarDate(month - 1, 1), today] },
    { label: t('Минулий місяць'), value: [calendarDate(month - 2, 1), calendarDate(month - 1, 0)] },
  ]
}

export function ToolbarDateRangeFilter({ from, to, min, max, disabled, required = false, fromLabel, toLabel, label = 'Період',
  trigger = 'calendar', presets: customPresets, onChange }: Props) {
  const { t } = useI18n()
  const dialogLabelId = useId()
  const [opened, setOpened] = useState(false)
  const [draft, setDraft] = useState({ from, to })
  const [isAwaitingRangeEnd, setIsAwaitingRangeEnd] = useState(false)
  const [presetDay, setPresetDay] = useState(() => formatKyivBusinessDate())
  const presets = useMemo(() => customPresets ?? buildPresets(t, presetDay), [customPresets, t, presetDay])
  const effectiveDraft = isAwaitingRangeEnd && draft.from && !draft.to
    ? { from: draft.from, to: draft.from }
    : draft
  const error = validateRange(effectiveDraft, required, min, max)
  const rangeError = error ? t(error) : null
  const invalidRange = Boolean(rangeError)
  const summary = from || to ? `${displayDate(from)} — ${displayDate(to)}` : t('Увесь період')
  const rangeLabel = t(label)
  const triggerLabel = `${rangeLabel}: ${summary}`
  const fromMax = [draft.to, max].filter(Boolean).sort()[0]
  const toMin = [draft.from, min].filter(Boolean).sort().at(-1)

  function changeOpened(next: boolean) {
    if (next) {
      setDraft({ from, to })
      setIsAwaitingRangeEnd(false)
      setPresetDay(formatKyivBusinessDate())
    }
    setOpened(next)
  }

  return (
    <div className={trigger === 'range' ? 'app-date-range-text-wrap' : 'app-date-range-icon-wrap'}>
      <Popover opened={opened} onChange={changeOpened} position="bottom-start" withinPortal trapFocus returnFocus shadow="md">
        <Popover.Target>
          {trigger === 'range' ? <Button type="button" className="app-date-range-trigger" variant="default" disabled={disabled}
            leftSection={<CalendarDays size={16} aria-hidden="true" />} aria-label={triggerLabel}
            aria-haspopup="dialog" aria-expanded={opened} onClick={() => changeOpened(!opened)}>
            {summary}
          </Button> : <Tooltip label={triggerLabel} disabled={opened}>
            <ActionIcon
              variant="default"
              disabled={disabled}
              aria-label={triggerLabel}
              aria-haspopup="dialog"
              aria-expanded={opened}
              onClick={() => changeOpened(!opened)}
            >
              {trigger === 'more' ? <Ellipsis size={18} /> : <CalendarDays size={18} />}
            </ActionIcon>
          </Tooltip>}
        </Popover.Target>
        {/* Mantine Drawer checks this marker on the key target during window capture. */}
        <Popover.Dropdown className="app-date-range-menu" aria-labelledby={dialogLabelId} data-mantine-stop-propagation
          onFocusCapture={(event) => event.target.setAttribute('data-mantine-stop-propagation', 'true')}>
          <VisuallyHidden id={dialogLabelId}>{rangeLabel}</VisuallyHidden>
          <form
            className="app-date-range-panel"
            onSubmit={(event) => {
              event.preventDefault()
              event.stopPropagation()
              if (invalidRange || disabled) return
              onChange(effectiveDraft)
              setIsAwaitingRangeEnd(false)
              setOpened(false)
            }}
          >
            <DatePicker
              allowSingleDateInRange
              className="app-date-range-calendar"
              data-mantine-stop-propagation
              defaultDate={draft.to || draft.from || undefined}
              maxDate={max}
              minDate={min}
              presets={presets}
              size="sm"
              type="range"
              value={[draft.from || null, draft.to || null]}
              onChange={([nextFrom, nextTo]) => {
                setIsAwaitingRangeEnd(Boolean(nextFrom && !nextTo))
                setDraft({ from: nextFrom ?? '', to: nextTo ?? '' })
              }}
            />
            <div className="app-date-range-range">
              <TextInput
                className="app-date-range-field"
                label={fromLabel ?? t('Від')}
                type="date"
                data-mantine-stop-propagation
                required={required}
                withAsterisk={false}
                disabled={disabled}
                min={min}
                max={fromMax}
                value={draft.from}
                onChange={(event) => {
                  setIsAwaitingRangeEnd(false)
                  setDraft({ ...draft, from: event.currentTarget.value })
                }}
                data-autofocus
              />
              <TextInput
                className="app-date-range-field"
                label={toLabel ?? t('До')}
                type="date"
                data-mantine-stop-propagation
                required={required && !isAwaitingRangeEnd}
                withAsterisk={false}
                disabled={disabled}
                min={toMin}
                max={max}
                value={draft.to}
                onChange={(event) => {
                  setIsAwaitingRangeEnd(false)
                  setDraft({ ...draft, to: event.currentTarget.value })
                }}
              />
            </div>
            {invalidRange ? <span className="app-date-range-error" role="alert">{rangeError}</span> : null}
            <Group justify="flex-end" gap={8}>
              <Button variant="default" data-mantine-stop-propagation onClick={() => setOpened(false)}>{t('Скасувати')}</Button>
              <Button type="submit" data-mantine-stop-propagation disabled={invalidRange || disabled}>{t('Застосувати')}</Button>
            </Group>
          </form>
        </Popover.Dropdown>
      </Popover>
    </div>
  )
}
