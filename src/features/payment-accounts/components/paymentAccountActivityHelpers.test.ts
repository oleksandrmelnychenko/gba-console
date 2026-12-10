import { describe, expect, it } from 'vitest'

import type { PaymentAccount, PaymentCurrencyRegister, PaymentMovement } from '../types'
import { PaymentRegisterType } from '../types'
import { createExchangeDraft, createTransferDraft, getTransferDestinationRegisters } from './paymentAccountActivityHelpers'

const uah = { Code: 'UAH', NetUid: 'uah' }

function account(netUid: string, overrides: Partial<PaymentAccount> = {}): PaymentAccount {
  const paymentAccount: PaymentAccount = {
    Name: netUid,
    NetUid: netUid,
    OrganizationId: 1,
    Type: PaymentRegisterType.Cash,
    ...overrides,
  }
  paymentAccount.PaymentCurrencyRegisters = [{ Amount: 100, Currency: uah, NetUid: `${netUid}-uah` }]
  return paymentAccount
}

function destinationNames(registers: PaymentCurrencyRegister[]): string[] {
  return registers.map((register) => register.PaymentRegister?.Name || '')
}

describe('getTransferDestinationRegisters', () => {
  const source = account('Каса внутрішня')
  const from = source.PaymentCurrencyRegisters![0]

  it('offers only registers the server accepts: same organization and writable', () => {
    const accounts = [
      source,
      account('Каса А'),
      account('Каса іншої організації', { OrganizationId: 2 }),
      account('Банк основний', { IsActive: true, Type: PaymentRegisterType.Bank }),
      account('Банк неосновний', { IsActive: false, Type: PaymentRegisterType.Bank }),
      account('Картка обрана', { IsSelected: true, Type: PaymentRegisterType.Card }),
      account('Картка не обрана', { IsSelected: false, Type: PaymentRegisterType.Card }),
    ]

    expect(destinationNames(getTransferDestinationRegisters(accounts, source, from))).toEqual([
      'Каса А',
      'Банк основний',
      'Картка обрана',
    ])
  })

  it('matches organization through the nested organization when the id is absent', () => {
    const nestedSource = account('Каса внутрішня', { Organization: { Id: 1 }, OrganizationId: undefined })
    const accounts = [nestedSource, account('Каса А', { Organization: { Id: 1 }, OrganizationId: undefined })]

    expect(destinationNames(getTransferDestinationRegisters(accounts, nestedSource, nestedSource.PaymentCurrencyRegisters![0]))).toEqual(['Каса А'])
  })
})

describe('default movement article', () => {
  const movements: PaymentMovement[] = [
    { NetUid: 'interest', OperationName: '% на залишки' },
    { NetUid: 'internal', OperationName: 'Внутрішня перекидка' },
  ]

  it('preselects the internal transfer article for a transfer', () => {
    expect(createTransferDraft(account('Каса внутрішня'), movements).movementNetId).toBe('internal')
  })

  it('leaves the article empty instead of picking an unrelated one', () => {
    expect(createTransferDraft(account('Каса внутрішня'), [movements[0]]).movementNetId).toBe('')
    expect(createExchangeDraft(account('Каса внутрішня'), movements).movementNetId).toBe('')
  })
})
