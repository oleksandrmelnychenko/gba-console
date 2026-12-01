import { MantineProvider, type ComboboxParsedItem } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { SearchableSelect, type SearchableSelectProps } from './SearchableSelect'

const scrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'scrollIntoView',
)

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: vi.fn(),
  })
})

afterAll(() => {
  if (scrollIntoViewDescriptor) {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', scrollIntoViewDescriptor)
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  }
})

describe('SearchableSelect', () => {
  it('renders the standard searchable select and submits the selected option value', () => {
    const handleChange = vi.fn()
    const handleOptionSubmit = vi.fn()
    const data = [{ label: 'Склад Вітрина', value: 'storage-1' }]

    render(
      <MantineProvider>
        <SearchableSelect
          data={data}
          label="Склад"
          value=""
          onChange={handleChange}
          onOptionSubmit={handleOptionSubmit}
        />
      </MantineProvider>,
    )

    const select = screen.getByRole('combobox', { name: 'Склад' })

    expect(select.tagName).toBe('INPUT')
    expect(select.getAttribute('placeholder')).toBe('Оберіть значення')

    fireEvent.click(select)
    fireEvent.click(screen.getByText('Склад Вітрина'))

    expect(handleOptionSubmit).toHaveBeenCalledExactlyOnceWith('storage-1')
    expect(handleChange).toHaveBeenCalledExactlyOnceWith('Склад Вітрина')
    expect(handleChange.mock.invocationCallOrder[0]).toBeLessThan(
      handleOptionSubmit.mock.invocationCallOrder[0],
    )
  })

  it('preserves entity state committed in onOptionSubmit when onChange clears prior selection, while still clearing on manual edit or clear', async () => {
    const user = userEvent.setup()
    const options = [
      { label: 'ТОВ Постачальник А', value: 'sup-1' },
      { label: 'ТОВ Постачальник Б', value: 'sup-2' },
    ]

    function EntitySelectHarness() {
      const [search, setSearch] = useState('')
      const [selectedId, setSelectedId] = useState('')

      return (
        <MantineProvider env="test">
          <SearchableSelect
            clearButtonProps={{ 'aria-label': 'Очистити постачальника' }}
            data={options}
            label="Постачальник послуг"
            placeholder="Почніть вводити назву"
            value={search}
            onChange={(nextSearch) => {
              setSearch(nextSearch)
              setSelectedId('')
            }}
            onOptionSubmit={(nextId) => {
              const found = options.find((item) => item.value === nextId)
              setSelectedId(nextId)
              setSearch(found?.label ?? nextId)
            }}
          />
          <output data-testid="selected-id">{selectedId}</output>
        </MantineProvider>
      )
    }

    render(<EntitySelectHarness />)

    const select = screen.getByRole('combobox', { name: 'Постачальник послуг' })
    expect(select.getAttribute('placeholder')).toBe('Почніть вводити назву')

    await user.click(select)
    await user.type(select, 'Постач')
    expect(screen.getByTestId('selected-id').textContent).toBe('')

    await user.click(screen.getByRole('option', { name: 'ТОВ Постачальник А' }))
    expect(screen.getByTestId('selected-id').textContent).toBe('sup-1')
    expect((select as HTMLInputElement).value).toBe('ТОВ Постачальник А')

    await user.click(screen.getByLabelText('Очистити постачальника'))
    expect(screen.getByTestId('selected-id').textContent).toBe('')
    expect((select as HTMLInputElement).value).toBe('')

    await user.click(select)
    await user.click(screen.getByRole('option', { name: 'ТОВ Постачальник Б' }))
    expect(screen.getByTestId('selected-id').textContent).toBe('sup-2')

    await user.type(select, '{Backspace}')
    expect(screen.getByTestId('selected-id').textContent).toBe('')
    expect((select as HTMLInputElement).value).toBe('ТОВ Постачальник ')
  })

  it('keeps an entity selected with a caller-owned search text when the input blurs', async () => {
    const user = userEvent.setup()
    const handleBlur = vi.fn()
    const products = [{ label: 'Фарба біла (VC-1)', value: 'product-1' }]

    function ProductEditorHarness() {
      const [search, setSearch] = useState('')
      const [productId, setProductId] = useState('')

      return (
        <MantineProvider env="test">
          <SearchableSelect
            data={products}
            label="Товар"
            value={search}
            onBlur={handleBlur}
            onChange={(nextSearch) => {
              setSearch(nextSearch)
              setProductId('')
            }}
            onOptionSubmit={(nextId) => {
              setProductId(nextId)
              setSearch('Фарба біла')
            }}
          />
          <input aria-label="Кількість" />
          <output data-testid="product-id">{productId}</output>
        </MantineProvider>
      )
    }

    render(<ProductEditorHarness />)

    const select = screen.getByRole('combobox', { name: 'Товар' })
    await user.click(select)
    await user.type(select, 'Фарба')
    await user.click(screen.getByRole('option', { name: 'Фарба біла (VC-1)' }))
    expect(screen.getByTestId('product-id').textContent).toBe('product-1')
    expect((select as HTMLInputElement).value).toBe('Фарба біла')

    await user.click(screen.getByLabelText('Кількість'))
    expect(handleBlur).toHaveBeenCalled()
    expect(screen.getByTestId('product-id').textContent).toBe('product-1')
    expect((select as HTMLInputElement).value).toBe('Фарба біла')
  })

  it('keeps typed free text that matches no option when the input blurs', async () => {
    const user = userEvent.setup()
    const handleChange = vi.fn()
    const handleBlur = vi.fn()

    function FreeTextHarness() {
      const [search, setSearch] = useState('')

      return (
        <MantineProvider env="test">
          <SearchableSelect
            data={['Оренда']}
            label="Стаття руху коштів"
            value={search}
            onBlur={handleBlur}
            onChange={(nextSearch) => {
              handleChange(nextSearch)
              setSearch(nextSearch)
            }}
          />
          <button type="button">Створити статтю</button>
        </MantineProvider>
      )
    }

    render(<FreeTextHarness />)

    const select = screen.getByRole('combobox', { name: 'Стаття руху коштів' })
    await user.click(select)
    await user.type(select, 'Нова стаття')
    expect(handleChange).toHaveBeenLastCalledWith('Нова стаття')
    handleChange.mockClear()

    await user.click(screen.getByRole('button', { name: 'Створити статтю' }))
    expect(handleBlur).toHaveBeenCalledOnce()
    expect(handleChange).not.toHaveBeenCalled()
    expect((select as HTMLInputElement).value).toBe('Нова стаття')
  })

  it('forwards free text written into the unfocused input by autofill', () => {
    const handleChange = vi.fn()

    render(
      <MantineProvider env="test">
        <SearchableSelect data={['Оренда']} label="Платник" value="" onChange={handleChange} />
      </MantineProvider>,
    )

    const select = screen.getByRole('combobox', { name: 'Платник' })
    fireEvent.change(select, { target: { value: 'Невідомий платник' } })

    expect(handleChange).toHaveBeenCalledExactlyOnceWith('Невідомий платник')
  })

  it('forwards aria-label, placeholder, error, w, and maw props to Mantine Select', () => {
    const { container } = render(
      <MantineProvider>
        <SearchableSelect
          aria-label="Пошук за платниками"
          data={['ФОП Петренко']}
          error="Оберіть платника"
          maw="100%"
          placeholder="Почніть вводити платника"
          value=""
          w={360}
          onChange={vi.fn()}
        />
      </MantineProvider>,
    )

    const input = screen.getByRole('combobox', { name: 'Пошук за платниками' })
    expect(input.getAttribute('placeholder')).toBe('Почніть вводити платника')
    expect(screen.getByText('Оберіть платника')).toBeTruthy()
    const wrapper = container.querySelector('.app-searchable-select') as HTMLElement
    expect(wrapper.style.width).toBeTruthy()
    expect(wrapper.style.maxWidth).toBe('100%')
  })

  it('submits an option when the typed search already exactly matches its label', () => {
    const handleChange = vi.fn()
    const handleOptionSubmit = vi.fn()
    const data = ['Уляна тест 3']

    const { rerender } = render(
      <MantineProvider>
        <SearchableSelect
          data={data}
          label="Контрагент"
          value=""
          onChange={handleChange}
          onOptionSubmit={handleOptionSubmit}
        />
      </MantineProvider>,
    )

    const select = screen.getByRole('combobox', { name: 'Контрагент' })
    fireEvent.change(select, { target: { value: 'Уляна тест 3' } })

    rerender(
      <MantineProvider>
        <SearchableSelect
          data={data}
          label="Контрагент"
          value="Уляна тест 3"
          onChange={handleChange}
          onOptionSubmit={handleOptionSubmit}
        />
      </MantineProvider>,
    )

    fireEvent.click(select)
    fireEvent.click(screen.getByRole('option', { name: 'Уляна тест 3' }))

    expect(handleOptionSubmit).toHaveBeenCalledWith('Уляна тест 3')
  })

  it.each([
    ['keeps', ({ options }: { options: ComboboxParsedItem[] }) => options, 1],
    ['hides', undefined, 0],
  ] as const)('%s an option the server matched by a code absent from its label', async (_label, filter, expected) => {
    const user = userEvent.setup()

    render(
      <MantineProvider>
        <ControlledSearchableSelect data={['ТОВ "ЕР СІ ГРЕЙН"']} filter={filter} label="Клієнт" />
      </MantineProvider>,
    )

    const select = screen.getByRole('combobox', { name: 'Клієнт' })
    await user.click(select)
    await user.type(select, '36606909')

    expect(
      screen.queryAllByRole('option', { hidden: true, name: 'ТОВ "ЕР СІ ГРЕЙН"' }),
    ).toHaveLength(expected)
  })
})

function ControlledSearchableSelect(props: Omit<SearchableSelectProps, 'value' | 'onChange'>) {
  const [value, setValue] = useState('')

  return <SearchableSelect {...props} value={value} onChange={setValue} />
}
