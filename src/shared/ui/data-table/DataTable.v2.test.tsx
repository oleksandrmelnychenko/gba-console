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
})
