import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { updateDirectSupplyOrderProForm, uploadDirectSupplyOrderLogisticProformDocuments } from '../api/supplyUkraineOrdersApi'
import type { DirectSupplyOrder } from '../types'
import { DirectSupplyOrderProFormCard } from './DirectSupplyOrderProFormCard'

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}))

vi.mock('../api/supplyUkraineOrdersApi', () => ({
  updateDirectSupplyOrderProForm: vi.fn(),
  uploadDirectSupplyOrderLogisticProformDocuments: vi.fn(),
}))

function renderCard(order: DirectSupplyOrder) {
  render(
    <MantineProvider>
      <I18nProvider>
        <DirectSupplyOrderProFormCard
          canEdit
          order={order}
          onError={() => undefined}
          onOrderUpdated={() => undefined}
          onReload={async () => undefined}
        />
      </I18nProvider>
    </MantineProvider>,
  )
}

describe('BUG-1187 proforma approval workflow', () => {
  it('does not offer proforma creation before the order is approved', () => {
    renderCard({
      IsApproved: false,
      NetPrice: 19_084.9,
      NetUid: '5c4de72c-471a-465d-a05b-77ce00726b96',
      SupplyProForm: null,
      SupplyProFormId: null,
    })

    expect(screen.getByText('Потрібно створити')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Створити' })).toBeNull()
  })

  it('offers proforma creation after the order is approved', () => {
    renderCard({
      IsApproved: true,
      NetPrice: 19_084.9,
      NetUid: '5c4de72c-471a-465d-a05b-77ce00726b96',
      SupplyProForm: null,
      SupplyProFormId: null,
    })

    expect(screen.getByRole('button', { name: 'Створити' })).toBeTruthy()
  })

  it('keeps an already saved proforma editable for legacy inconsistent data', () => {
    renderCard({
      IsApproved: false,
      NetUid: '5c4de72c-471a-465d-a05b-77ce00726b96',
      SupplyProForm: { Id: 17, Number: 'PF-17' },
      SupplyProFormId: 17,
    })

    expect(screen.getByRole('button', { name: 'Редагувати' })).toBeTruthy()
  })
})

describe('logistics proforma date and time', () => {
  const savedOrder: DirectSupplyOrder = {
    NetUid: '8edab89b-299f-485d-8d69-49cfe7782655',
    SupplyOrderNumber: { Number: '00000002413' },
    SupplyProForm: {
      Id: 1,
      Number: '121211',
      DateFrom: '2026-12-06T17:42:48.1234567',
      NetPrice: 8544.86,
      ProFormDocuments: [{ FileName: 'CCD_23UA400040039313U0 (2).xlsx' }],
    },
  }
  const input = (label: RegExp) => screen.getByLabelText<HTMLInputElement>(label)
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

  it('displays the dated DEV proforma in the operator timezone and pre-fills the same minute', () => {
    const instant = new Date('2024-12-31T21:59:59Z')
    renderCard({
      NetUid: '14cfe963-8083-4d8a-8abe-6047c5955ee6',
      SupplyProFormId: 882695,
      SupplyProForm: { Id: 882695, Number: 'Ввід боргів з 1С', NetPrice: 12142.8, DateFrom: instant.toISOString(), ProFormDocuments: [] },
    })
    expect(screen.getByText(instant.toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' }))).toBeTruthy()
    click('Редагувати')
    expect(input(/^Час/).value).toBe(instant.toLocaleTimeString('en-GB', { timeStyle: 'short' }))
  })

  it('saves a time-only edit and restores the chosen date and time when reopened', async () => {
    vi.mocked(updateDirectSupplyOrderProForm).mockImplementation(async (order) => order)
    renderCard(savedOrder)
    expect(screen.getByText('06.12.26, 17:42')).toBeTruthy()
    click('Редагувати')
    expect(input(/^Дата/).value).toBe('06.12.2026')
    expect(input(/^Час/).value).toBe('17:42')
    fireEvent.change(input(/^Час/), { target: { value: '00:15' } })
    click('Зберегти')
    await screen.findByText('06.12.26, 00:15')
    expect(updateDirectSupplyOrderProForm).toHaveBeenLastCalledWith({
      ...savedOrder,
      SupplyProForm: { ...savedOrder.SupplyProForm, DateFrom: new Date(2026, 11, 6, 0, 15).toISOString() },
    })
    click('Редагувати')
    expect(input(/^Дата/).value).toBe('06.12.2026')
    expect(input(/^Час/).value).toBe('00:15')
  })

  it('preserves timestamp precision when editing the number alone', async () => {
    vi.mocked(updateDirectSupplyOrderProForm).mockImplementation(async (order) => order)
    renderCard(savedOrder)
    click('Редагувати')
    fireEvent.change(input(/^Номер/), { target: { value: '121212' } })
    click('Зберегти')
    await waitFor(() => expect(updateDirectSupplyOrderProForm).toHaveBeenLastCalledWith({
      ...savedOrder,
      SupplyProForm: { ...savedOrder.SupplyProForm, Number: '121212' },
    }))
  })

  it('defaults a new proforma to the clock when its editor opens and saves that time with its file', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.mocked(updateDirectSupplyOrderProForm).mockImplementation(async (order) => ({
        ...order, SupplyProForm: { ...order.SupplyProForm, Id: 2 },
      }))
      vi.mocked(uploadDirectSupplyOrderLogisticProformDocuments).mockResolvedValue(null)
      vi.setSystemTime(new Date(2026, 6, 6, 23, 45))
      renderCard({ NetUid: savedOrder.NetUid, NetPrice: 8544.86, IsApproved: true })
      vi.setSystemTime(new Date(2026, 6, 7, 0, 17))
      click('Створити')
      expect(input(/^Дата/).value).toBe('07.07.2026')
      expect(input(/^Час/).value).toBe('00:17')
      fireEvent.change(input(/^Номер/), { target: { value: '121211' } })
      const file = new File(['test'], 'proforma.xlsx')
      fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } })
      click('Зберегти')
      await screen.findByText('07.07.26, 00:17')
      expect(uploadDirectSupplyOrderLogisticProformDocuments).toHaveBeenLastCalledWith({
        orderNetId: savedOrder.NetUid,
        files: [file],
        proForm: expect.objectContaining({ DateFrom: new Date(2026, 6, 7, 0, 17).toISOString() }),
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves the timestamp empty on the existing undated DEV proforma', () => {
    renderCard({
      NetUid: 'ca33d240-d435-4add-abb0-68cc22e70f08',
      SupplyProFormId: 886180,
      SupplyProForm: { Id: 886180, Number: '0', DateFrom: null, NetPrice: 0, ProFormDocuments: [] },
    })
    click('Редагувати')
    expect(input(/^Дата/).value).toBe('')
    expect(input(/^Час/).value).toBe('')
  })
})
