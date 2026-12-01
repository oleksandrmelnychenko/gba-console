import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { DepreciatedOrderCreateModal } from './DepreciatedOrderCreateModal'

vi.mock('../../../shared/ui/AppModal', () => ({
  AppModal: ({ children, opened, title }: { children: ReactNode; opened: boolean; title?: ReactNode }) =>
    opened ? <section>{title}{children}</section> : null,
  AppModalFooter: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))

const storages = [{ Id: 1, Name: 'Основний склад', NetUid: 'storage-1' }]

describe('DepreciatedOrderCreateModal date validation and reset', () => {
  it('shows a validation error instead of throwing RangeError when fromDate is cleared and resets on reopen', () => {
    const onCreate = vi.fn()
    const renderModal = (opened: boolean) => (
      <MantineProvider env="test">
        <I18nProvider>
          <DepreciatedOrderCreateModal
            canCreateManagement={false}
            createError={null}
            isCreating={false}
            isLoadingStorages={false}
            opened={opened}
            storageError={null}
            storages={storages}
            onClose={vi.fn()}
            onCreate={onCreate}
          />
        </I18nProvider>
      </MantineProvider>
    )

    const view = render(renderModal(false))
    view.rerender(renderModal(true))

    const dateInput = screen.getByLabelText('Від якої дати') as HTMLInputElement
    expect(dateInput.value).toMatch(/^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/)

    fireEvent.change(dateInput, { target: { value: '' } })
    fireEvent.blur(dateInput)
    fireEvent.submit(document.getElementById('depreciated-order-create-form')!)

    expect(screen.getByText('Вкажіть коректну дату')).toBeTruthy()
    expect(onCreate).not.toHaveBeenCalled()

    view.rerender(renderModal(false))
    view.rerender(renderModal(true))

    expect((screen.getByLabelText('Від якої дати') as HTMLInputElement).value).toMatch(
      /^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}$/,
    )
  })
})
