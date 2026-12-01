import { MantineProvider } from '@mantine/core'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import {
  calculateCompanyCarRoadListForCreate,
  calculateCompanyCarRoadListForEdit,
  createCompanyCarRoadList,
  getOutcomeOrdersByCompanyCar,
  searchCompanyCarUsers,
  updateCompanyCarRoadList,
} from '../api/companyCarsApi'
import type { CompanyCar, CompanyCarRoadList } from '../types'
import { CompanyCarRoadListFormModal } from './CompanyCarRoadListFormModal'

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    hasPermission: () => true,
    user: { FirstName: 'Іван', Id: 7, LastName: 'Петренко', NetUid: 'user-7' },
  }),
}))

vi.mock('../api/companyCarsApi', () => ({
  calculateCompanyCarRoadListForCreate: vi.fn(),
  calculateCompanyCarRoadListForEdit: vi.fn(),
  createCompanyCarRoadList: vi.fn(),
  getOutcomeOrdersByCompanyCar: vi.fn(),
  searchCompanyCarUsers: vi.fn(),
  updateCompanyCarRoadList: vi.fn(),
}))

const CAR: CompanyCar = {
  CarBrand: 'Renault',
  FuelAmount: 30,
  Id: 1,
  LicensePlate: 'AA 1234 BB',
  Mileage: 1000,
  NetUid: 'car-1',
}

describe('CompanyCarRoadListFormModal regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Element.prototype.scrollIntoView ??= vi.fn()
    vi.mocked(searchCompanyCarUsers).mockResolvedValue([])
    vi.mocked(calculateCompanyCarRoadListForCreate).mockResolvedValue({ FuelAmount: 0, TotalKilometers: 0 })
    vi.mocked(calculateCompanyCarRoadListForEdit).mockResolvedValue({ FuelAmount: 0, TotalKilometers: 0 })
    vi.mocked(getOutcomeOrdersByCompanyCar).mockResolvedValue([
      { Id: 11, NetUid: 'out-11', Number: 'ВКО-11' },
      { Id: 22, NetUid: 'out-22', Number: 'ВКО-22' },
    ])
    vi.mocked(updateCompanyCarRoadList).mockImplementation(async (payload) => payload)
    vi.mocked(createCompanyCarRoadList).mockImplementation(async (payload) => payload)
  })

  it('keeps Save enabled when editing comment on a 0 km road list and syncs OutcomePaymentOrderId', async () => {
    const onSaved = vi.fn()
    const zeroKmRoadList: CompanyCarRoadList = {
      Comment: 'Старий коментар',
      CompanyCar: CAR,
      FuelAmount: 0,
      Id: 5,
      InCityKilometers: 0,
      Mileage: 0,
      MixedModeKilometers: 0,
      NetUid: 'rl-5',
      OutcomePaymentOrder: { Id: 11, NetUid: 'out-11', Number: 'ВКО-11' },
      OutcomePaymentOrderId: 11,
      OutsideCityKilometers: 0,
      TotalKilometers: 0,
    }

    render(
      <MantineProvider env="test">
        <I18nProvider>
          <CompanyCarRoadListFormModal
            canSave
            companyCar={CAR}
            opened
            roadList={zeroKmRoadList}
            onClose={vi.fn()}
            onSaved={onSaved}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    const commentInput = await screen.findByRole('textbox', { name: 'Коментар' })
    fireEvent.change(commentInput, { target: { value: 'Оновлений коментар' } })

    const saveButton = screen.getByRole('button', { name: 'Зберегти' }) as HTMLButtonElement
    expect(saveButton.disabled).toBe(false)
    expect(calculateCompanyCarRoadListForEdit).not.toHaveBeenCalled()

    // Switch to the second outcome order and verify OutcomePaymentOrderId updates from 11 -> 22.
    await waitFor(() => expect(getOutcomeOrdersByCompanyCar).toHaveBeenCalledWith('car-1'))
    fireEvent.click(screen.getByLabelText(/Виберіть вихідну статтю бюджету/, { selector: 'input' }))
    fireEvent.click(await screen.findByText('ВКО-22'))

    fireEvent.click(saveButton)

    await waitFor(() => {
      expect(updateCompanyCarRoadList).toHaveBeenCalledWith(expect.objectContaining({
        Comment: 'Оновлений коментар',
        Id: 5,
        OutcomePaymentOrder: expect.objectContaining({ Id: 22, NetUid: 'out-22' }),
        OutcomePaymentOrderId: 22,
      }))
    })
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('disables Save in create mode when the car has no outcome orders and discards stale calculate results', async () => {
    vi.mocked(getOutcomeOrdersByCompanyCar).mockResolvedValue([])
    let resolveFirstCalc: ((value: CompanyCarRoadList) => void) | undefined
    vi.mocked(calculateCompanyCarRoadListForCreate).mockImplementationOnce(
      () => new Promise<CompanyCarRoadList>((resolve) => {
        resolveFirstCalc = resolve
      }),
    )

    render(
      <MantineProvider env="test">
        <I18nProvider>
          <CompanyCarRoadListFormModal
            canSave
            companyCar={CAR}
            opened
            roadList={null}
            onClose={vi.fn()}
            onSaved={vi.fn()}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    const cityInput = await screen.findByRole('textbox', { name: 'По місту' })
    fireEvent.change(cityInput, { target: { value: '50' } })

    await waitFor(() => expect(calculateCompanyCarRoadListForCreate).toHaveBeenCalledTimes(1), { timeout: 2000 })

    // User types '0' ('500') while first calculate ('50') is still in flight: stale '50' result must be ignored.
    fireEvent.change(cityInput, { target: { value: '500' } })
    await act(async () => {
      resolveFirstCalc?.({ FuelAmount: 5, InCityKilometers: 50, TotalKilometers: 50 })
    })

    const saveButton = screen.getByRole('button', { name: 'Зберегти' }) as HTMLButtonElement
    expect(saveButton.disabled).toBe(true)
  })
})
