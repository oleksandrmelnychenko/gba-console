import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import type { DynamicProductPlacementRow, PlacementOrderItem, PlacementStorage } from '../placementsTypes'
import { PlacementEditDrawer } from './PlacementEditDrawer'

vi.mock('../../../shared/ui/AppDrawer', () => ({
  AppDrawer: ({ children, footer, opened, title }: {
    children: ReactNode
    footer?: ReactNode
    opened: boolean
    title?: ReactNode
  }) => (opened ? <section>{title}{children}{footer}</section> : null),
}))

const storage: PlacementStorage = {
  Id: 1,
  Name: 'Основний склад',
  NetUid: 'storage-1',
}

const orderItem: PlacementOrderItem = {
  Id: 11,
  NetUid: 'item-1',
  Qty: 10,
  Product: {
    VendorCode: 'SKU-1',
    NameUA: 'Фільтр',
    ProductPlacements: [
      { Id: 1, StorageNumber: 'A1', RowNumber: 'R1', CellNumber: 'C1', Storage: storage },
      { Id: 2, StorageNumber: 'B2', RowNumber: 'R2', CellNumber: 'C2', Storage: storage },
    ],
  },
}

function renderDrawer(row: DynamicProductPlacementRow, onApply = vi.fn()) {
  render(
    <MantineProvider env="test">
      <I18nProvider>
        <PlacementEditDrawer
          opened
          item={orderItem}
          row={row}
          selectedStorage={storage}
          onClose={vi.fn()}
          onApply={onApply}
        />
      </I18nProvider>
    </MantineProvider>,
  )
  return onApply
}

describe('PlacementEditDrawer existing address preservation', () => {
  it('keeps a non-first known shelf address when editing its quantity', () => {
    const onApply = renderDrawer({
      Id: 31,
      NetUid: 'row-1',
      Qty: 10,
      DynamicProductPlacements: [
        { Id: 41, StorageNumber: 'B2', RowNumber: 'R2', CellNumber: 'C2', Qty: 4, IsApplied: false },
      ],
    })

    fireEvent.click(screen.getByText('4'))
    const qtyInput = screen.getByLabelText('Кількість') as HTMLInputElement
    fireEvent.change(qtyInput, { target: { value: '6' } })
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))

    expect(onApply).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({
        Id: 41,
        StorageNumber: 'B2',
        RowNumber: 'R2',
        CellNumber: 'C2',
        Qty: 6,
      }),
    ]))
  })

  it('switches to custom coordinates when editing a placement absent from availableAddresses', () => {
    const onApply = renderDrawer({
      Id: 32,
      NetUid: 'row-2',
      Qty: 10,
      DynamicProductPlacements: [
        { Id: 42, StorageNumber: 'Z9', RowNumber: 'R9', CellNumber: 'C9', Qty: 3, IsApplied: false },
      ],
    })

    fireEvent.click(screen.getByText('3'))
    expect((screen.getByLabelText('Нова адреса') as HTMLInputElement).checked).toBe(true)
    expect((screen.getByLabelText('Склад') as HTMLInputElement).value).toBe('Z9')
    expect((screen.getByLabelText('Ряд') as HTMLInputElement).value).toBe('R9')
    expect((screen.getByLabelText('Полиця') as HTMLInputElement).value).toBe('C9')

    fireEvent.change(screen.getByLabelText('Кількість'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))

    expect(onApply).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({
        Id: 42,
        StorageNumber: 'Z9',
        RowNumber: 'R9',
        CellNumber: 'C9',
        Qty: 5,
      }),
    ]))
  })
})
