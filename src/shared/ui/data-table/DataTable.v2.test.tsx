import { MantineProvider } from '@mantine/core'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n/I18nProvider'
import { DataTable } from './DataTable'
import { createTableDraftStore, useTableCellDraft } from './useTableDraftStore'

type Item = {
  id: string
  code: string
}

describe('DataTable v2 performance & accessibility contracts', () => {
  it('keeps body rows memoized when inline onRowClick and defaultLayout change identity', () => {
    const data: Item[] = Array.from({ length: 20 }, (_, i) => ({
      id: `id-${i}`,
      code: `SKU-${i}`,
    }))
    const cell = vi.fn((row: Item) => row.code)
    const columns = [{ id: 'code', header: 'Код', cell }]
    const clicks: string[] = []

    function renderView(prefix: string) {
      return (
        <MantineProvider>
          <I18nProvider>
            <DataTable
              columns={columns}
              data={data}
              defaultLayout={{ columnPinning: { left: ['code'] } }}
              getRowId={(row) => row.id}
              showToolbar={false}
              tableId="prop-firewall-test"
              onRowClick={(row) => clicks.push(`${prefix}:${row.code}`)}
            />
          </I18nProvider>
        </MantineProvider>
      )
    }

    const { rerender } = render(renderView('first'))
    cell.mockClear()

    // Re-rendering with brand-new inline defaultLayout + onRowClick closures must re-render 0 rows.
    rerender(renderView('second'))
    expect(cell).not.toHaveBeenCalled()

    // Latest callback closure is still invoked on click.
    fireEvent.click(screen.getByText('SKU-3'))
    expect(clicks).toEqual(['second:SKU-3'])
  })

  it('re-renders only the toggled row when built-in selection changes', () => {
    const data: Item[] = Array.from({ length: 15 }, (_, i) => ({
      id: `id-${i}`,
      code: `ROW-${i}`,
    }))
    const cell = vi.fn((row: Item) => row.code)
    const columns = [{ id: 'code', header: 'Код', cell }]
    const onToggleRow = vi.fn()

    function renderView(selectedIds: ReadonlySet<string>) {
      return (
        <MantineProvider>
          <I18nProvider>
            <DataTable
              columns={columns}
              data={data}
              getRowId={(row) => row.id}
              selection={{
                onToggleRow,
                selectedRowIds: selectedIds,
              }}
              showToolbar={false}
              tableId="builtin-selection-test"
            />
          </I18nProvider>
        </MantineProvider>
      )
    }

    const { rerender } = render(renderView(new Set(['id-0'])))
    cell.mockClear()

    rerender(renderView(new Set(['id-0', 'id-4'])))
    expect(cell.mock.calls.map(([row]) => row.id)).toEqual(['id-4'])
  })

  it('sets aria-sort only on the active sorted <th> header', () => {
    const data: Item[] = [
      { id: '1', code: 'B' },
      { id: '2', code: 'A' },
    ]
    const columns = [
      { id: 'code', header: 'Код', accessor: (row: Item) => row.code },
      { id: 'id', header: 'ID', accessor: (row: Item) => row.id },
    ]

    const { container } = render(
      <MantineProvider>
        <I18nProvider>
          <DataTable
            columns={columns}
            data={data}
            showToolbar={false}
            sorting={[{ id: 'code', desc: false }]}
            tableId="aria-sort-test"
          />
        </I18nProvider>
      </MantineProvider>,
    )

    const headers = container.querySelectorAll('thead th')
    expect(headers[0]?.getAttribute('aria-sort')).toBe('ascending')
    expect(headers[1]?.getAttribute('aria-sort')).toBeNull()
  })

  it('virtualizes large row lists when scroll container has a bounded clientHeight', () => {
    const clientHeightSpy = vi
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('data-table-scroll') ? 320 : 0
      })

    try {
      const data: Item[] = Array.from({ length: 500 }, (_, i) => ({
        id: `id-${i}`,
        code: `ITEM-${i}`,
      }))
      const columns = [{ id: 'code', header: 'Код', accessor: (row: Item) => row.code }]

      const { container } = render(
        <MantineProvider>
          <I18nProvider>
            <DataTable
              columns={columns}
              data={data}
              getRowId={(row) => row.id}
              height={320}
              showToolbar={false}
              tableId="virtualization-500-test"
            />
          </I18nProvider>
        </MantineProvider>,
      )

      const renderedDataRows = container.querySelectorAll('tbody tr.data-table-row')
      expect(renderedDataRows.length).toBeGreaterThan(0)
      expect(renderedDataRows.length).toBeLessThan(60)
    } finally {
      clientHeightSpy.mockRestore()
    }
  })

  it('notifies only the edited cell key in useTableCellDraft', () => {
    const store = createTableDraftStore<string>()
    const renders: string[] = []

    function CellEditor({ cellKey, fallback }: { cellKey: string; fallback: string }) {
      renders.push(cellKey)
      const [value, setValue] = useTableCellDraft(store, cellKey, fallback)
      return (
        <input
          aria-label={cellKey}
          value={value}
          onChange={(event) => setValue(event.currentTarget.value)}
        />
      )
    }

    render(
      <div>
        <CellEditor cellKey="row-1:qty" fallback="1" />
        <CellEditor cellKey="row-2:qty" fallback="2" />
      </div>,
    )

    renders.length = 0
    act(() => {
      store.set('row-1:qty', '15')
    })

    expect(renders).toEqual(['row-1:qty'])
    expect((screen.getByLabelText('row-1:qty') as HTMLInputElement).value).toBe('15')
    expect((screen.getByLabelText('row-2:qty') as HTMLInputElement).value).toBe('2')
  })

  it('includes expanded detail row height in virtualizer measurements so open panels stay mounted while scrolling', () => {
    const clientWidthSpy = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('data-table-scroll') ? 960 : 0
      })
    const clientHeightSpy = vi
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('data-table-scroll') ? 320 : 0
      })
    const offsetHeightSpy = vi
      .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('data-table-expanded-row')) return 420
        if (this.classList.contains('data-table-row')) return 32
        return 0
      })

    try {
      const data: Item[] = Array.from({ length: 120 }, (_, i) => ({
        id: `id-${i}`,
        code: `ITEM-${i}`,
      }))
      const columns = [{ id: 'code', header: 'Код', accessor: (row: Item) => row.code }]

      const { container } = render(
        <MantineProvider env="test">
          <I18nProvider>
            <DataTable
              columns={columns}
              data={data}
              getRowId={(row) => row.id}
              height={320}
              renderExpandedRow={(row) => <div data-testid={`expanded-${row.id}`}>Деталі {row.code}</div>}
              showToolbar={false}
              tableId="virtual-expanded-row-test"
            />
          </I18nProvider>
        </MantineProvider>,
      )

      const expandButtons = screen.getAllByRole('button', { name: 'Розгорнути рядок' })
      fireEvent.click(expandButtons[0]!)
      expect(screen.getByTestId('expanded-id-0')).toBeTruthy()

      const scrollEl = container.querySelector('.data-table-scroll') as HTMLDivElement
      Object.defineProperty(scrollEl, 'scrollTop', { configurable: true, value: 416, writable: true })
      fireEvent.scroll(scrollEl)

      // At scrollTop=416px, row 0 (32 + 420 = 452px) is still in viewport and must remain mounted.
      expect(screen.getByTestId('expanded-id-0')).toBeTruthy()
    } finally {
      offsetHeightSpy.mockRestore()
      clientHeightSpy.mockRestore()
      clientWidthSpy.mockRestore()
    }
  })

  it('accounts for fill-stretched pinned column width in subsequent sticky left offsets', () => {
    const clientWidthSpy = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('data-table-scroll') ? 1366 : 0
      })

    try {
      const data: Item[] = [{ id: '1', code: 'C-01' }]
      const columns = [
        { id: 'status', header: 'Статус', width: 48, cell: () => 'OK' },
        { id: 'client', header: 'Клієнт', width: 280, fill: true, accessor: (row: Item) => row.code },
        { id: 'solvency', header: 'Оцінка', width: 96, cell: () => 'A' },
        { id: 'rest', header: 'Інше', width: 1058, cell: () => '—' },
      ]

      const { container } = render(
        <MantineProvider>
          <I18nProvider>
            <DataTable
              columns={columns}
              data={data}
              defaultLayout={{ columnPinning: { left: ['status', 'client', 'solvency'] } }}
              getRowId={(row) => row.id}
              minWidth={1570}
              renderExpandedRow={() => <div />}
              showToolbar={false}
              summaryCells={{ client: 'Всього', solvency: '100%' }}
              tableId="pinned-fill-offset-test"
            />
          </I18nProvider>
        </MantineProvider>,
      )

      // Leading expand column = 40px, status = 48px, base total = 40+48+280+96+1058 = 1522px,
      // minWidth + 40 = 1610px => client stretches by +88px to 368px => solvency left = 40+48+368 = 456px.
      const headers = container.querySelectorAll('thead th')
      const solvencyHeader = headers[3] as HTMLElement
      expect(solvencyHeader.style.left).toBe('456px')

      const solvencyCell = container.querySelector('tbody td[data-column-id="solvency"]') as HTMLElement
      expect(solvencyCell.style.left).toBe('456px')

      const footerCells = container.querySelectorAll('tfoot td')
      expect((footerCells[3] as HTMLElement).style.left).toBe('456px')
    } finally {
      clientWidthSpy.mockRestore()
    }
  })

  it('hides column-hiding menu item when toolbar layout recovery controls are not rendered', () => {
    const clientWidthSpy = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('data-table-scroll') ? 960 : 0
      })

    try {
      const data: Item[] = [{ id: '1', code: 'ROW-1' }]
      const columns = [
        { id: 'code', header: 'Код', accessor: (row: Item) => row.code },
      ]

      const { container, rerender } = render(
        <MantineProvider env="test">
          <I18nProvider>
            <DataTable
              columns={columns}
              data={data}
              showLayoutControls
              showToolbar={false}
              tableId="no-toolbar-hide-guard-test"
            />
          </I18nProvider>
        </MantineProvider>,
      )

      fireEvent.click(container.querySelector('.data-table-column-menu')!)
      expect(screen.queryByText('Приховати колонку')).toBeNull()
      expect(screen.getByText('Закріпити зліва')).toBeTruthy()
      fireEvent.click(container.querySelector('.data-table-column-menu')!)

      rerender(
        <MantineProvider env="test">
          <I18nProvider>
            <DataTable
              columns={columns}
              data={data}
              showLayoutControls
              showToolbar
              tableId="no-toolbar-hide-guard-test"
            />
          </I18nProvider>
        </MantineProvider>,
      )

      fireEvent.click(container.querySelector('.data-table-column-menu')!)
      expect(screen.getByText('Приховати колонку')).toBeTruthy()
    } finally {
      clientWidthSpy.mockRestore()
    }
  })
})
