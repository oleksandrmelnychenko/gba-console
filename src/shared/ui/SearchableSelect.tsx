import {
  Select,
  type AutocompleteProps,
  type ComboboxItem,
  type SelectProps,
} from '@mantine/core'
import { useMemo, useRef, type ReactNode } from 'react'

export interface SearchableSelectProps extends AutocompleteProps {
  nothingFoundMessage?: ReactNode
  selectionPlaceholder?: string
}

interface SearchableOption extends ComboboxItem {
  disabled?: boolean
}

/**
 * Standard Mantine Select with the legacy autocomplete callback contract.
 *
 * Consumers keep their existing async lookup state, while the rendered
 * control behaves and looks exactly like every other searchable Select.
 */
export function SearchableSelect({
  className,
  classNames,
  clearable = true,
  data,
  defaultValue: _defaultValue,
  maxDropdownHeight = 280,
  nothingFoundMessage = 'Нічого не знайдено',
  onChange,
  onChangeCapture,
  onClear,
  onOptionSubmit,
  placeholder,
  selectionPlaceholder,
  styles,
  vars: _vars,
  value,
  ...rest
}: SearchableSelectProps) {
  void _defaultValue
  void _vars
  const isControlled = value !== undefined
  const resolvedInputValue = value ?? ''
  const suppressSelectChangeRef = useRef(false)
  /* Text the user just typed into the input. Mantine also rewrites the search
     internally (on blur, on clear and whenever `value` becomes null); only
     search changes that echo a real input edit are forwarded to `onChange`, so
     caller-owned free text and entity selections survive focus changes. */
  const pendingUserSearchRef = useRef<string | null>(null)
  const options = useMemo(() => normalizeOptions(data), [data])
  const optionByLabel = useMemo(() => {
    const map = new Map<string, SearchableOption>()
    for (const option of options) {
      if (!map.has(option.label)) {
        map.set(option.label, option)
      }
    }
    return map
  }, [options])
  const optionByValue = useMemo(() => {
    const map = new Map<string, SearchableOption>()
    for (const option of options) {
      if (!map.has(option.value)) {
        map.set(option.value, option)
      }
    }
    return map
  }, [options])
  const selectedOption = resolvedInputValue
    ? (optionByLabel.get(resolvedInputValue) ?? null)
    : null
  const selectValue = selectedOption?.value ?? null
  const resolvedClassName = className
    ? `app-searchable-select ${className}`
    : 'app-searchable-select'
  const resolvedPlaceholder = placeholder ?? selectionPlaceholder ?? 'Оберіть значення'

  return (
    <Select
      {...rest}
      allowDeselect={false}
      className={resolvedClassName}
      classNames={classNames as SelectProps['classNames']}
      clearable={clearable}
      data={options}
      maxDropdownHeight={maxDropdownHeight}
      nothingFoundMessage={nothingFoundMessage}
      placeholder={resolvedPlaceholder}
      searchable
      searchValue={isControlled ? resolvedInputValue : undefined}
      styles={styles as SelectProps['styles']}
      value={selectValue}
      onChangeCapture={(event) => {
        const input = event.currentTarget
        const typed = input.value
        const root = input.getRootNode() as Document | ShadowRoot
        const isExternalWrite = root.activeElement !== input

        if (isExternalWrite) {
          /* Autofill / extensions write without focusing the input. Mantine
             only reconciles writes that match an option label (reported via
             Select.onChange), so forward free text to the caller here. */
          if (!optionByLabel.has(typed) && typed !== resolvedInputValue) {
            onChange?.(typed)
          }
        } else {
          pendingUserSearchRef.current = typed
          queueMicrotask(() => {
            if (pendingUserSearchRef.current === typed) {
              pendingUserSearchRef.current = null
            }
          })
        }
        onChangeCapture?.(event)
      }}
      onChange={(nextValue, option) => {
        if (suppressSelectChangeRef.current) {
          suppressSelectChangeRef.current = false
          return
        }

        if (nextValue === null) {
          onChange?.('')
          return
        }

        onChange?.(option?.label ?? nextValue)
      }}
      onClear={() => {
        suppressSelectChangeRef.current = false
        pendingUserSearchRef.current = null
        onClear?.()
      }}
      onOptionSubmit={(submittedValue) => {
        const submittedOption = optionByValue.get(submittedValue)
        const nextLabel = submittedOption?.label ?? submittedValue

        pendingUserSearchRef.current = null
        suppressSelectChangeRef.current = true
        queueMicrotask(() => {
          suppressSelectChangeRef.current = false
        })

        if (nextLabel !== resolvedInputValue) {
          onChange?.(nextLabel)
        }

        onOptionSubmit?.(submittedValue)
      }}
      onSearchChange={(search) => {
        const typed = pendingUserSearchRef.current
        if (typed === null || typed !== search) {
          return
        }

        pendingUserSearchRef.current = null
        if (!isControlled || search !== resolvedInputValue) {
          onChange?.(search)
        }
      }}
    />
  )
}

function normalizeOptions(data: AutocompleteProps['data']): SearchableOption[] {
  if (!data) {
    return []
  }

  return data.flatMap((item) => {
    if (typeof item === 'string') {
      return [{ label: item, value: item }]
    }

    if ('items' in item) {
      return normalizeOptions(item.items)
    }

    return [{
      disabled: item.disabled,
      label: 'label' in item ? String(item.label) : String(item.value),
      value: String(item.value),
    }]
  })
}
