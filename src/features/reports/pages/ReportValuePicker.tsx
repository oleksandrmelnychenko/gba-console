import { previewCaptionText, previewSharedNames } from '../data/nativeReportPreview'
import { Button, Checkbox, CloseButton, Combobox, Group, InputBase, Loader, Paper, ScrollArea, Stack, Text, useCombobox } from '@mantine/core'
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { useI18n } from '../../../shared/i18n/useI18n'
import { REPORT_VALUE_VISIBLE_PILLS } from './reportValueSearch'

type ReportValueOption = { value: string; label: string }

const MORE_OPTION = '\u0000report-value-more'
const RETRY_OPTION = '\u0000report-value-retry'

export type ReportValuePickerProps = {
  mode: 'single' | 'multi'
  data: ReportValueOption[]
  selected: ReportValueOption[]
  ownSelectedLabels?: boolean
  search: string
  onSearchChange: (value: string) => void
  onChange: (keys: string[], chosen?: string) => void
  label?: string
  placeholder?: string
  loading?: boolean
  disabled?: boolean
  readOnly?: boolean
  remote?: boolean
  inlineOptions?: boolean
  emptyMessage?: string
  error?: string
  lookupError?: string
  onRetry?: () => void
  hasMore?: boolean
  loadingMore?: boolean
  onLoadMore?: () => void
  onAddText?: (text: string) => void
}

export function ReportValuePicker({
  mode, data, selected, ownSelectedLabels, search, onSearchChange, onChange, label, placeholder, loading, disabled, readOnly,
  remote = true, inlineOptions, emptyMessage, error, lookupError, onRetry, hasMore, loadingMore, onLoadMore, onAddText,
}: ReportValuePickerProps) {
  const { t } = useI18n()
  const input = useRef<HTMLInputElement>(null)
  const [selectedOnly, setSelectedOnly] = useState(false)
  const combobox = useCombobox({ onDropdownClose: () => { setSelectedOnly(false); combobox.resetSelectedOption() } })
  const freeText = !!onAddText
  const locked = !!disabled || !!readOnly
  const keys = useMemo(() => new Set(selected.map(item => item.value)), [selected])
  const query = search.trim().toLocaleLowerCase('uk')
  const available = useMemo(() => new Map(data.map(item => [item.value, item])), [data])
  const merged = useMemo(
    () => (mode === 'multi' && !query ? [...available.values(), ...selected.filter(item => !available.has(item.value))] : data),
    [available, data, mode, query, selected],
  )
  const options = selectedOnly ? selected : merged
  const visible = useMemo(
    () => (selectedOnly || !remote ? options.filter(item => item.label.toLocaleLowerCase('uk').includes(query)) : options),
    [options, query, remote, selectedOnly],
  )
  const busy = !!loading && !selectedOnly
  const paging = !selectedOnly && !busy && !!hasMore && !!onLoadMore
  const failed = !selectedOnly && !busy && !!lookupError
  const retrying = failed && !!onRetry
  const [prevData, setPrevData] = useState(data)
  const [serverLabels, setServerLabels] = useState<ReadonlyMap<string, string>>(
    () => new Map(data.map(item => [item.value, item.label])),
  )
  if (prevData !== data) {
    setPrevData(data)
    let changed = false
    const next = new Map(serverLabels)
    for (const item of data) {
      if (next.get(item.value) !== item.label) {
        next.set(item.value, item.label)
        changed = true
      }
    }
    if (changed) setServerLabels(next)
  }
  const restored = useMemo(() => selected.filter(item => !serverLabels.has(item.value)), [selected, serverLabels])
  const storedShared = useMemo(
    () => previewSharedNames((ownSelectedLabels ? selected : restored).map(item => item.label)),
    [ownSelectedLabels, restored, selected],
  )
  const selectedItems = useMemo(() => new Set<ReportValueOption>(selected), [selected])
  const shown = (item: ReportValueOption) => ownSelectedLabels && selectedItems.has(item) ? previewCaptionText(item.label, storedShared)
    : available.get(item.value)?.label ?? serverLabels.get(item.value) ?? previewCaptionText(item.label, storedShared)

  function remove(key: string) {
    onChange(selected.filter(item => item.value !== key).map(item => item.value))
  }
  function submit(key: string) {
    if (locked) return
    if (key === MORE_OPTION) { onLoadMore?.(); return }
    if (key === RETRY_OPTION) { onRetry?.(); return }
    if (selectedOnly) { remove(key); combobox.updateSelectedOptionIndex(); return }
    if (mode === 'multi') {
      onChange(keys.has(key) ? selected.filter(item => item.value !== key).map(item => item.value) : [...keys, key])
      combobox.updateSelectedOptionIndex()
      return
    }
    onChange([key], key)
    onSearchChange('')
    combobox.closeDropdown()
  }
  function addText() {
    const text = search.trim()
    if (locked || !text) return
    onAddText?.(text)
    onSearchChange('')
  }
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (locked) return
    if (freeText && event.key === 'Enter') { event.preventDefault(); addText(); return }
    if (event.key === 'Backspace' && !event.repeat && search === '' && selected.length)
      remove(selected[selected.length - 1].value)
  }
  function blur() {
    combobox.closeDropdown()
    if (search !== '') onSearchChange('')
  }
  function open() {
    if (!locked && !freeText) combobox.openDropdown()
  }

  const field = <InputBase ref={input} aria-autocomplete={freeText ? undefined : 'list'} label={label} value={search} disabled={disabled} readOnly={readOnly} error={error}
    placeholder={placeholder ?? (freeText ? t('Введіть значення і натисніть Enter') : t('Пошук значення'))}
    rightSection={freeText ? undefined : busy ? <Loader size="xs" /> : <Combobox.Chevron />} rightSectionPointerEvents="none"
    onFocus={open} onClick={open} onBlur={blur} onKeyDown={keyDown}
    onChange={event => {
      onSearchChange(event.currentTarget.value)
      if (!freeText) { combobox.openDropdown(); combobox.updateSelectedOptionIndex() }
    }} />

  const optionList = <Combobox.Options>
    <ScrollArea.Autosize mah={260} type="auto" viewportProps={{ tabIndex: -1 }}>
      {visible.map(item => <Combobox.Option key={item.value} value={item.value} active={keys.has(item.value)} disabled={locked}>
        <Group gap="xs" wrap="nowrap">
          {mode === 'multi' || selectedOnly ? <Checkbox checked={keys.has(item.value)} readOnly size="xs" tabIndex={-1} aria-hidden /> : null}
          <span>{shown(item)}</span>
        </Group>
      </Combobox.Option>)}
      {failed ? combobox.dropdownOpened ? <Combobox.Empty role="alert" c="red">{lookupError}</Combobox.Empty> : null
        : !visible.length ? <Combobox.Empty>{busy ? t('Завантаження…') : emptyMessage ?? t('Нічого не знайдено')}</Combobox.Empty> : null}
      {paging ? <Combobox.Option value={MORE_OPTION} disabled={loadingMore} className="report-value-picker__action">
        <Group gap="xs" wrap="nowrap">{loadingMore ? <Loader size="xs" /> : null}<span>{t('Ще значення')}</span></Group>
      </Combobox.Option> : null}
      {retrying ? <Combobox.Option value={RETRY_OPTION} className="report-value-picker__action">{t('Спробувати ще раз')}</Combobox.Option> : null}
    </ScrollArea.Autosize>
  </Combobox.Options>

  return <Stack gap={4} className="report-value-picker" data-mode={freeText ? 'text' : mode}>
    {freeText
      ? <Group align="end" gap={8} wrap="nowrap">
          <div style={{ flex: 1, minWidth: 0 }}>{field}</div>
          <Button type="button" size="sm" color={CREATE_ACTION_COLOR} disabled={locked}
            onMouseDown={event => event.preventDefault()} onClick={addText}>{t('Додати')}</Button>
        </Group>
      : <Combobox store={combobox} withinPortal readOnly={locked} onOptionSubmit={submit}>
          <Combobox.Target withExpandedAttribute>{field}</Combobox.Target>
          {inlineOptions
            ? combobox.dropdownOpened && <Paper withBorder p={4}>{optionList}</Paper>
            : <Combobox.Dropdown>{optionList}</Combobox.Dropdown>}
        </Combobox>}
    {lookupError && !(failed && combobox.dropdownOpened)
      ? <Text size="xs" c="red" role="alert" className="report-value-picker__lookup-error">{lookupError}</Text> : null}
    {selected.length ? <Group gap={4} className="report-value-picker__selected">
      <Button type="button" variant="subtle" size="compact-sm" disabled={disabled || freeText} aria-pressed={selectedOnly}
        onMouseDown={event => event.preventDefault()}
        onClick={() => {
          if (freeText) return
          setSelectedOnly(value => !value)
          onSearchChange('')
          input.current?.focus()
          combobox.openDropdown()
        }}>{t('Вибрано')}: {selected.length}</Button>
      {selected.slice(0, REPORT_VALUE_VISIBLE_PILLS).map(item => <span key={item.value} className="report-value-picker__pill"
        title={shown(item)} data-disabled={disabled || undefined}>
        <span className="report-value-picker__pill-label">{shown(item)}</span>
        {locked ? null : <CloseButton size="xs" type="button" aria-label={`${t('Видалити')} ${shown(item)}`}
          onMouseDown={event => event.preventDefault()} onClick={() => remove(item.value)} />}
      </span>)}
      {selected.length > REPORT_VALUE_VISIBLE_PILLS
        ? <Text size="xs" c="dimmed">{t('ще')} {selected.length - REPORT_VALUE_VISIBLE_PILLS}</Text> : null}
    </Group> : null}
  </Stack>
}
