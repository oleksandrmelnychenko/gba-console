import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { DocumentTargetControls } from '../components/DocumentTargetControls'
import { PreviewCartItemsModal } from '../components/PreviewCartItemsModal'
import { SAD_TYPES, type BasketSupplyDocumentState, type PreviewCartItem } from '../types'

const identityT = (key: string) => key

describe('BasketSupplyUkraineOrder critical regressions', () => {
  it('resets isSelectExistingDocument and shows SAD/TIR selector when switching to a target with 0 drafts', () => {
    const onChange = vi.fn()
    const initialState: BasketSupplyDocumentState = {
      documentType: 'taxFree',
      existingSadNetUid: '',
      existingTaxFreeNetUid: 'tf-1',
      isSelectExistingDocument: true,
      sadType: SAD_TYPES.Sad,
    }

    const { rerender } = render(
      <MantineProvider>
        <I18nProvider>
          <DocumentTargetControls
            documentState={initialState}
            notSentSads={[]}
            notSentTaxFreePackLists={[{ Id: 1, NetUid: 'tf-1', Number: 'TF-001' }]}
            t={identityT}
            onChange={onChange}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    fireEvent.click(screen.getByRole('radio', { name: 'Експорт' }))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
      documentType: 'sad',
      isSelectExistingDocument: false,
    }))

    rerender(
      <MantineProvider>
        <I18nProvider>
          <DocumentTargetControls
            documentState={{ ...initialState, documentType: 'sad', isSelectExistingDocument: true }}
            notSentSads={[]}
            notSentTaxFreePackLists={[{ Id: 1, NetUid: 'tf-1', Number: 'TF-001' }]}
            t={identityT}
            onChange={onChange}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.getByLabelText('Тип', { selector: 'input' })).toBeTruthy()
    expect(screen.queryByLabelText('Експорти (не проведені)', { selector: 'input' })).toBeNull()
  })

  it('caps LessAvailable preview rows to AvailableQty and drops generic HasError rows', () => {
    const onLoadValidItems = vi.fn()
    const previewItems: PreviewCartItem[] = [
      {
        AvailableQty: 4,
        HasError: true,
        LessAvailable: true,
        Product: { Name: 'Partial Item', VendorCode: 'PART-1' },
        Qty: 10,
        SupplyOrderUkraineCartItem: {
          AvailableQty: 4,
          Id: 101,
          NetUid: 'cart-101',
          Product: { Name: 'Partial Item', VendorCode: 'PART-1' },
        },
      },
      {
        AvailableQty: 5,
        HasError: true,
        LessAvailable: false,
        Product: { Name: 'Broken Item', VendorCode: 'ERR-2' },
        Qty: 2,
        SupplyOrderUkraineCartItem: {
          AvailableQty: 5,
          Id: 102,
          NetUid: 'cart-102',
          Product: { Name: 'Broken Item', VendorCode: 'ERR-2' },
        },
      },
    ]

    render(
      <MantineProvider>
        <I18nProvider>
          <PreviewCartItemsModal
            opened
            previewItems={previewItems}
            t={identityT}
            onClose={vi.fn()}
            onLoadValidItems={onLoadValidItems}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.getByText('Готово до завантаження: 1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Завантажити' }))

    expect(onLoadValidItems).toHaveBeenCalledTimes(1)
    expect(onLoadValidItems).toHaveBeenCalledWith([
      expect.objectContaining({
        ChangedQty: 4,
        Id: 101,
        IsFromFile: true,
        NetUid: 'cart-101',
      }),
    ])
  })
})
