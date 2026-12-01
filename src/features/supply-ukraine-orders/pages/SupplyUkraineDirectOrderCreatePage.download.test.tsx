import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import {
  getSupplyOrderCreateSuppliers,
  getSupplyOrderOrganizations,
  uploadDirectSupplyOrderFromFile,
} from '../api/supplyUkraineOrdersApi'
import { SupplyUkraineDirectOrderCreatePage } from './SupplyUkraineDirectOrderCreatePage'

const config = vi.hoisted(() => ({ apiBase: '/' }))
vi.mock('../../../shared/config/env', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../shared/config/env')>(),
  get API_BASE_URL() { return config.apiBase },
}))
vi.mock('../../auth/useAuth', () => ({ useAuth: () => ({ hasPermission: () => true }) }))
vi.mock('../api/supplyUkraineOrdersApi', () => ({
  getSupplyOrderCreateSuppliers: vi.fn(),
  getSupplyOrderOrganizations: vi.fn(),
  uploadDirectSupplyOrderFromFile: vi.fn(),
}))

const reportPath = '/Data/Temp/missing_products_d420962f-f1d8-4878-b9c3-b9cfb8205219.xlsx'
const missingCodes = ['CPC10/8-M12X1.5', 'CPC10/8-M16X1.5', 'CPC12/9-M12X1.5', 'CPC12/9-M14X1.5', 'CPC12/9-M14X1.5']
const organization = { Id: 10569, Culture: 'uk', Name: 'ТОВ «АМГ «КОНКОРД»' }
const supplier = {
  Id: 637273,
  Name: 'Autocesta  A4 Sv/Helena/автобам  Хорватія',
  ClientAgreements: [{
    Id: 513665,
    AgreementId: 513687,
    Agreement: { Id: 513687, Name: 'Основной договор (EUR)', Currency: { Code: 'EUR' }, Organization: organization },
  }],
}

async function choose(label: string, option: string | RegExp) {
  fireEvent.click(screen.getByRole('combobox', { name: label }))
  fireEvent.click(await screen.findByRole('option', { name: option }))
}

describe('direct Ukraine order import error download', () => {
  it.each([
    ['absolute upstream URL', 'http://data-concord:8080' + reportPath, '/'],
    ['console-relative URL', reportPath, '/'],
    ['explicit API origin', 'http://data-concord:8080' + reportPath, 'https://orders-api.example'],
  ])('downloads the rejected-items workbook from the configured API (%s)', async (_, reportUrl, apiBase) => {
    config.apiBase = apiBase
    vi.clearAllMocks()
    HTMLElement.prototype.scrollIntoView = vi.fn()
    vi.mocked(getSupplyOrderCreateSuppliers).mockResolvedValue([supplier])
    vi.mocked(getSupplyOrderOrganizations).mockResolvedValue([organization])
    vi.mocked(uploadDirectSupplyOrderFromFile).mockResolvedValue({
      HasError: true, MissingVendorCodes: missingCodes, MissingVendorCodesFileUrl: reportUrl,
    })

    render(
      <MantineProvider env="test">
        <I18nProvider>
          <MemoryRouter initialEntries={['/orders/ukraine/all/new']}>
            <SupplyUkraineDirectOrderCreatePage />
          </MemoryRouter>
        </I18nProvider>
      </MantineProvider>,
    )
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Постачальник' }).hasAttribute('disabled')).toBe(false))
    await choose('Постачальник', /Autocesta.*A4/)
    await choose('Організація', organization.Name)
    await choose('Договір', 'Основной договор (EUR) · EUR')
    const form = screen.getByRole<HTMLButtonElement>('button', { name: 'Створити' }).form!
    fireEvent.change(form.querySelector('input[type="file"]')!, {
      target: { files: [new File(['test'], 'order.xlsx')] },
    })
    fireEvent.click(screen.getByText('Сума'))
    for (const [label, value] of Object.entries({
      'Код товару': '2', 'Кількість': '8', 'З рядка': '5', 'До рядка': '10', 'Колонка суми': '9',
    })) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } })
    }
    fireEvent.click(screen.getByRole('button', { name: 'Створити' }))

    const alert = within(await screen.findByRole('alert'))
    expect(alert.getByText('Файл містить помилки')).toBeTruthy()
    expect(alert.getAllByText('CPC12/9-M14X1.5')).toHaveLength(2)
    const link = alert.getByRole<HTMLAnchorElement>('link', { name: 'Завантажити файл' })
    const expectedOrigin = apiBase === '/' ? window.location.origin : apiBase
    expect(link.href).toBe(expectedOrigin + reportPath)
    expect(link.hasAttribute('download')).toBe(true)
    link.addEventListener('click', event => event.preventDefault(), { once: true })
    fireEvent.click(link)
    expect(screen.getByText('Нове замовлення Україна')).toBeTruthy()
    expect(uploadDirectSupplyOrderFromFile).toHaveBeenCalledTimes(1)
    expect(uploadDirectSupplyOrderFromFile).toHaveBeenCalledWith(expect.objectContaining({
      parseConfiguration: expect.objectContaining({
        VendorCodeColumnNumber: 2, QtyColumnNumber: 8, TotalAmountColumnNumber: 9, StartRow: 5, EndRow: 10,
      }),
    }))
  })
})
