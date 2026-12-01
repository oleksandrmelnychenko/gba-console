import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PackListMetadataModalBody } from './SupplyUkraineDirectOrderInvoicesModals'

vi.mock('../../../shared/i18n/useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

describe('PackListMetadataModalBody pending duplicate-name file removal', () => {
  it('removes only the targeted pending file when two attached files share the same name', () => {
    const onSubmit = vi.fn()
    const file1 = new File(['first-copy'], 'scan.pdf', { type: 'application/pdf' })
    const file2 = new File(['second-copy-longer'], 'scan.pdf', { type: 'application/pdf' })

    const { container } = render(
      <MantineProvider>
        <PackListMetadataModalBody
          editor={{ packList: null }}
          isSaving={false}
          onClose={vi.fn()}
          onSubmit={onSubmit}
        />
      </MantineProvider>,
    )

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    expect(fileInput).toBeTruthy()
    fireEvent.change(fileInput, { target: { files: [file1, file2] } })

    const removeButtons = screen.getAllByRole('button', { name: 'Видалити' })
    expect(removeButtons).toHaveLength(2)

    // Remove only the first pending 'scan.pdf' — the second 'scan.pdf' must remain in both documents and files.
    fireEvent.click(removeButtons[0])
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))

    expect(onSubmit).toHaveBeenCalledTimes(1)
    const submitted = onSubmit.mock.calls[0][0]
    expect(submitted.documents).toHaveLength(1)
    expect(submitted.files).toHaveLength(1)
    expect(submitted.files[0]).toBe(file2)
  })
})
