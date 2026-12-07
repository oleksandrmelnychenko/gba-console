import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getDirectSupplyOrderLogisticPaymentTaskKeys,
  getDirectSupplyOrderLogisticPaymentTasks,
  getDirectSupplyOrderLogisticPaymentTaskUsers,
  updateSupplyProForm,
} from '../api/supplyUkraineOrdersApi'
import type { SupplyProForm } from '../types'
import { DirectOrderPaymentTasksCard } from './DirectOrderPaymentTasksCard'

vi.mock('../../../shared/i18n/useI18n', () => {
  const t = (key: string) => key
  return { useI18n: () => ({ t }) }
})
vi.mock('../api/supplyUkraineOrdersApi')
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}))

const orderId = '8edab89b-299f-485d-8d69-49cfe7782655'
const proForm = { Id: 17, Number: '121211', NetPrice: 8544.86 }
const order = { NetUid: orderId, SupplyProForm: proForm }

describe('payment deadline on the direct order logistics card', () => {
  afterEach(() => {
    vi.resetAllMocks()
    vi.useRealTimers()
  })

  it.each([
    ['06.12.2026', '2026-12-06', '6 December 2026'],
    ['09.12.2026', '2026-12-09', '9 December 2026'],
    ['01.07.2026', '2026-07-01', '1 July 2026'],
    ['07.12.2026', '2026-12-07', ''],
  ])('keeps %s after saving and reopening the proforma', async (display, day, calendarButton) => {
    vi.setSystemTime(new Date(day.slice(0, 7) + '-07T00:15:00'))
    const key = { Id: 4, Key: '779977', NetUid: 'key-4' }
    const user = { Id: 9, FirstName: 'Алла', LastName: 'Самолюк', NetUid: 'user-9' }
    vi.mocked(getDirectSupplyOrderLogisticPaymentTaskKeys).mockResolvedValue([key])
    vi.mocked(getDirectSupplyOrderLogisticPaymentTaskUsers).mockResolvedValue([user])
    let saved: SupplyProForm
    vi.mocked(updateSupplyProForm).mockImplementation(async (_, request) => {
      const protocol = request.PaymentDeliveryProtocols![0]
      const task = protocol.SupplyPaymentTask!
      const utcDay = new Date(task.PayToDate!).toISOString().slice(0, 10)
      saved = {
        ...request,
        PaymentDeliveryProtocols: [{
          ...protocol,
          SupplyPaymentTask: { ...task, PayToDate: utcDay + 'T00:00:00' },
        }],
      }
      return saved
    })
    const view = render(<MantineProvider env="test"><DirectOrderPaymentTasksCard order={order} /></MantineProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Створити платіжну задачу' }))
    await waitFor(() => expect((screen.getByRole('combobox', { name: 'Форма платежу' }) as HTMLInputElement).value).toBe('779977'))
    const field = screen.getByLabelText('Сплатити до') as HTMLInputElement
    expect(field.value).toBe('07.' + display.slice(3))
    if (calendarButton) {
      fireEvent.focus(field)
      fireEvent.click(screen.getByRole('button', { name: calendarButton }))
    }
    expect(field.value).toBe(display)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Бух. витрата' }))
    fireEvent.change(screen.getByLabelText('Вартість Брутто'), { target: { value: '7000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))

    await waitFor(() => expect(updateSupplyProForm).toHaveBeenCalledTimes(1))
    expect(updateSupplyProForm).toHaveBeenCalledWith(orderId, expect.objectContaining({
      PaymentDeliveryProtocols: [expect.objectContaining({
        SupplyProFormId: proForm.Id,
        SupplyInvoiceId: null,
        Value: 7000,
        IsAccounting: true,
        SupplyPaymentTask: expect.objectContaining({ PayToDate: day + 'T00:00:00.000Z' }),
      })],
    }))
    const label = 'Сплатити до: ' + display.replace('2026', '26')
    expect(await screen.findByText(label)).toBeTruthy()
    view.unmount()
    render(<MantineProvider env="test"><DirectOrderPaymentTasksCard order={{ ...order, SupplyProForm: saved! }} /></MantineProvider>)
    expect(screen.getByText(label)).toBeTruthy()
  })

  it('displays the saved invoice task with an absent deadline from the logistics API', async () => {
    const invoice = { Id: 882731, NetUid: '4bfc71d3-b9e9-4bc8-ac55-c26de48de6ad' }
    vi.mocked(getDirectSupplyOrderLogisticPaymentTasks).mockResolvedValue({
      ...invoice,
      PaymentDeliveryProtocols: [{
        Id: 52899,
        IsAccounting: true,
        Value: 12142.8,
        SupplyPaymentTask: { Id: 56604, PayToDate: null },
      }],
    })
    render(<MantineProvider env="test"><DirectOrderPaymentTasksCard disabled order={{ SupplyInvoices: [invoice] }} /></MantineProvider>)
    expect(await screen.findByText('Сплатити до: -')).toBeTruthy()
    expect(getDirectSupplyOrderLogisticPaymentTasks).toHaveBeenCalledWith(invoice.NetUid)
  })
})
