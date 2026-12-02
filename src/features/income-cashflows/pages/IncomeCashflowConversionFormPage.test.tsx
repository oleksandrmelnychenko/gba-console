import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import {
  createIncomeCashflow,
  getCurrentEuroExchangeRate,
  getIncomeCashflowOrganizations,
  getIncomeCashflowPaymentMovements,
  getIncomeCashflowSpecificExchangeRate,
  searchIncomeCashflowPaymentRegisters,
  searchOtherIncomeCashflowCounterparties,
} from '../api/incomeCashflowsApi'
import { IncomeCashflowConversionFormPage } from './IncomeCashflowConversionFormPage'

Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
  configurable: true,
  value: vi.fn(),
})

const allowedPermissions = new Set<string>()

vi.mock('../../auth/components/PermissionGate', () => ({
  PermissionGate: ({ children, fallback = null, permissionKey }: {
    children: ReactNode
    fallback?: ReactNode
    permissionKey: string
  }) => (allowedPermissions.has(permissionKey) ? children : fallback),
}))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    hasPermission: (permission: string) => allowedPermissions.has(permission),
  }),
}))

vi.mock('../api/incomeCashflowsApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../api/incomeCashflowsApi')>(),
  createIncomeCashflow: vi.fn(),
  getCurrentEuroExchangeRate: vi.fn(),
  getIncomeCashflowOrganizations: vi.fn(),
  getIncomeCashflowPaymentMovements: vi.fn(),
  getIncomeCashflowSpecificExchangeRate: vi.fn(),
  searchIncomeCashflowPaymentRegisters: vi.fn(),
  searchOtherIncomeCashflowCounterparties: vi.fn(),
}))

const organization = {
  Id: 1,
  Name: 'GBA Ukraine',
  NetUid: 'org-1',
}

const usdRegister = {
  Id: 10,
  Name: 'Валютний рахунок',
  NetUid: 'reg-10',
  Organization: organization,
  OrganizationId: 1,
  PaymentCurrencyRegisters: [
    {
      Amount: 5000,
      Currency: { Code: 'USD', Id: 3, NetUid: 'cur-usd' },
      Id: 101,
      NetUid: 'pcr-usd',
    },
    {
      Amount: 2000,
      Currency: { Code: 'EUR', Id: 2, NetUid: 'cur-eur' },
      Id: 102,
      NetUid: 'pcr-eur',
    },
  ],
  Type: 2,
}

const movement = {
  Id: 20,
  NetUid: 'mov-20',
  OperationName: 'Інші надходження на рахунок',
}

function renderConversionForm(path = '/accounting/income-cashflows/new/conversion?type=2') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MantineProvider>
        <I18nProvider>
          <IncomeCashflowConversionFormPage />
        </I18nProvider>
      </MantineProvider>
    </MemoryRouter>,
  )
}

describe('IncomeCashflowConversionFormPage', () => {
  beforeEach(() => {
    allowedPermissions.clear()
    allowedPermissions.add(
      PermissionKeys.FinancialAdministration.IncomeCashflows.IncomeOrder.CreateOtherIncome,
    )
    vi.clearAllMocks()
    vi.mocked(getIncomeCashflowOrganizations).mockResolvedValue([organization])
    vi.mocked(searchIncomeCashflowPaymentRegisters).mockResolvedValue([usdRegister])
    vi.mocked(getIncomeCashflowPaymentMovements).mockResolvedValue([movement])
    vi.mocked(getCurrentEuroExchangeRate).mockResolvedValue(45.5)
    vi.mocked(getIncomeCashflowSpecificExchangeRate).mockResolvedValue(1.08)
    vi.mocked(searchOtherIncomeCashflowCounterparties).mockResolvedValue([])
    vi.mocked(createIncomeCashflow).mockResolvedValue({ Id: 99 })
  })

  it('rejects unsubmitted typed bank payer text instead of silently dropping the payer', async () => {
    renderConversionForm()

    await waitFor(() => expect(getIncomeCashflowOrganizations).toHaveBeenCalled())

    const payerInput = screen.getByPlaceholderText('Почніть вводити назву')
    fireEvent.change(payerInput, { target: { value: 'Невідомий платник' } })

    const amountInput = screen.getByLabelText(/^Сума(?:\s*\*)?$/)
    fireEvent.change(amountInput, { target: { value: '1000' } })

    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))

    expect(await screen.findByText('Оберіть платника зі списку')).toBeTruthy()
    expect(createIncomeCashflow).not.toHaveBeenCalled()
  })

  it('attaches PaymentCurrencyRegister and specific currency rate instead of stamping hardcoded UAH/EUR rate onto USD', async () => {
    renderConversionForm()

    await waitFor(() => expect(getIncomeCashflowSpecificExchangeRate).toHaveBeenCalledWith(
      expect.objectContaining({
        fromCurrencyNetId: 'cur-usd',
        toCurrencyNetId: 'cur-eur',
      }),
    ))

    const amountInput = screen.getByLabelText(/^Сума(?:\s*\*)?$/)
    fireEvent.change(amountInput, { target: { value: '1000' } })

    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))

    await waitFor(() => expect(createIncomeCashflow).toHaveBeenCalledTimes(1))

    const [createdPayload] = vi.mocked(createIncomeCashflow).mock.calls[0]
    expect(createdPayload.PaymentCurrencyRegister).toEqual(usdRegister.PaymentCurrencyRegisters[0])
    expect(createdPayload.ExchangeRate).toBe(1.08)
    expect(createdPayload.ExchangeRate).not.toBe(45.5)
  })

  it('preserves backgroundLocation across mode switches and returns to it on cancel', async () => {
    const backgroundLocation = {
      pathname: '/accounting/income-cashflows',
      search: '?type=bank',
      hash: '',
      state: null,
      key: 'bg',
    }

    function LocationMirror() {
      const location = useLocation()
      const hasBg = Boolean((location.state as { backgroundLocation?: unknown } | null)?.backgroundLocation)
      return (
        <>
          <span data-testid="location-full">{`${location.pathname}${location.search}`}</span>
          <span data-testid="location-has-bg">{String(hasBg)}</span>
        </>
      )
    }

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/accounting/income-cashflows/new/conversion',
            search: '?type=2',
            state: { backgroundLocation },
          },
        ]}
      >
        <MantineProvider>
          <I18nProvider>
            <IncomeCashflowConversionFormPage />
            <LocationMirror />
          </I18nProvider>
        </MantineProvider>
      </MemoryRouter>,
    )

    await waitFor(() =>
      expect((screen.getByRole('radio', { name: 'Каса' }) as HTMLInputElement).disabled).toBe(false),
    )

    fireEvent.click(screen.getByText('Каса'))
    expect(screen.getByTestId('location-full').textContent).toBe('/accounting/income-cashflows/new/conversion?type=0')
    expect(screen.getByTestId('location-has-bg').textContent).toBe('true')

    await waitFor(() =>
      expect((screen.getByRole('radio', { name: 'Банк' }) as HTMLInputElement).disabled).toBe(false),
    )

    fireEvent.click(screen.getByText('Банк'))
    expect(screen.getByTestId('location-full').textContent).toBe('/accounting/income-cashflows/new/conversion?type=2')
    expect(screen.getByTestId('location-has-bg').textContent).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }))
    expect(screen.getByTestId('location-full').textContent).toBe('/accounting/income-cashflows?type=bank')
  })
})
