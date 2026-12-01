import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import type { ReconciliationStorageOption } from '../types'
import { ShiftForm } from './ShiftForm'

const storages: ReconciliationStorageOption[] = [
  {
    ForDefective: true,
    Id: 1,
    Name: 'Основний склад',
    NetUid: 'storage-1',
  },
  {
    ForDefective: true,
    Id: 2,
    Name: 'Резервний склад',
    NetUid: 'storage-2',
  },
]

describe('ShiftForm', () => {
  it('allows fractional discrepancy quantities (0 < qty <= maxAvailableQty) and blocks self-transfer to the same warehouse', () => {
    const onSubmit = vi.fn()

    render(
      <MantineProvider env="test">
        <I18nProvider>
          <ShiftForm
            isSubmitting={false}
            maxAvailableQty={0.5}
            storages={storages}
            storagesLoading={false}
            onSubmit={onSubmit}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    fireEvent.change(screen.getByLabelText('К-сть'), { target: { value: '0.5' } })

    fireEvent.click(screen.getByRole('combobox', { name: 'З складу' }))
    fireEvent.click(screen.getByRole('option', { name: 'Основний склад' }))

    fireEvent.click(screen.getByRole('combobox', { name: 'На склад' }))
    fireEvent.click(screen.getAllByRole('option', { name: 'Основний склад' }).at(-1)!)

    expect(
      screen.getByText('Склад відправлення та склад отримання мають відрізнятися'),
    ).toBeTruthy()
    const submitButton = screen.getByRole('button', { name: 'Перемістити' }) as HTMLButtonElement
    expect(submitButton.disabled).toBe(true)

    fireEvent.click(screen.getByRole('combobox', { name: 'На склад' }))
    fireEvent.click(screen.getAllByRole('option', { name: 'Резервний склад' }).at(-1)!)

    expect(submitButton.disabled).toBe(false)
    fireEvent.click(submitButton)

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        fromStorageNetId: 'storage-1',
        qty: '0.5',
        toStorageNetId: 'storage-2',
      }),
    )
  })
})
