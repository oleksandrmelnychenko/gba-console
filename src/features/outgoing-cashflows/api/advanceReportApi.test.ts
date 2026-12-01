import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../shared/api/apiClient'
import {
  calculateAdvanceReportCompanyCarFueling,
  calculateAdvanceReportConsumableOrder,
  calculateAdvanceReportDocumentStructure,
  calculateAdvanceReportOrder,
  calculateIncomeCashflowAdvanceReportOrder,
  getAdvanceReportOrder,
  searchAdvanceReportSupplyOrganizations,
  updateAdvanceReportOrder,
} from './advanceReportApi'
import type { AdvanceReportConsumablesOrder, AdvanceReportOrder } from '../advanceReportTypes'

vi.mock('../../../shared/api/apiClient', () => ({
  apiRequest: vi.fn(),
}))

const apiRequestMock = vi.mocked(apiRequest)

describe('advanceReportApi', () => {
  beforeEach(() => {
    apiRequestMock.mockReset()
  })

  it('uses report-scoped details and fueling calculation routes', async () => {
    const fueling = { NetUid: 'fuel-1' }
    apiRequestMock
      .mockResolvedValueOnce({ NetUid: 'order-1' })
      .mockResolvedValueOnce({ Collection: [fueling] })

    await getAdvanceReportOrder('order-1')
    await calculateAdvanceReportCompanyCarFueling(fueling)

    expect(apiRequestMock.mock.calls).toEqual([
      [
        '/payments/orders/outcome/advanced-reports/details',
        { query: { netId: 'order-1' } },
      ],
      [
        '/consumables/company/cars/advanced-reports/edit/fuelings/calculate',
        { body: [fueling], method: 'POST' },
      ],
    ])
  })

  it('strips UI-only local NetUid values before calculating an advance report', async () => {
    const order = createOrderWithLocalNetUids()

    apiRequestMock.mockResolvedValueOnce({ Amount: 120, NetUid: 'order-1' })

    await calculateAdvanceReportOrder(order)

    expect(apiRequestMock).toHaveBeenCalledWith('/payments/orders/outcome/advanced-reports/edit/calculate', {
      body: expect.objectContaining({
        CompanyCarFuelings: [
          expect.not.objectContaining({ NetUid: 'local-fueling' }),
        ],
        NetUid: 'order-1',
        OutcomePaymentOrderConsumablesOrders: [
          expect.objectContaining({
            ConsumablesOrder: expect.objectContaining({
              ConsumablesOrderItems: [
                expect.not.objectContaining({ NetUid: 'local-item' }),
              ],
              NetUid: 'consumable-order-1',
            }),
          }),
        ],
      }),
      method: 'POST',
    })
    expect(order.OutcomePaymentOrderConsumablesOrders?.[0]?.NetUid).toBe('local-entry')
    expect(order.CompanyCarFuelings?.[0]?.NetUid).toBe('local-fueling')
  })

  it('keeps document-structure calculation on its independent read boundary', async () => {
    const order: AdvanceReportOrder = { NetUid: 'order-1' }
    apiRequestMock.mockResolvedValueOnce({ NetUid: 'order-1' })

    await calculateAdvanceReportDocumentStructure(order)

    expect(apiRequestMock).toHaveBeenCalledWith('/payments/orders/outcome/advanced-reports/structure/calculate', {
      body: order,
      method: 'POST',
    })
  })

  it('uses the income-details scoped calculation boundary from income cashflows', async () => {
    const order: AdvanceReportOrder = { NetUid: 'order-1' }
    apiRequestMock.mockResolvedValueOnce({ NetUid: 'order-1' })

    await calculateIncomeCashflowAdvanceReportOrder(order)

    expect(apiRequestMock).toHaveBeenCalledWith(
      '/payments/orders/outcome/income-cashflows/details/advance-report/calculate',
      {
        body: expect.objectContaining(order),
        method: 'POST',
      },
    )
  })

  it('does not send deleted fuel rows to calculation but keeps them in the returned order state', async () => {
    const order: AdvanceReportOrder = {
      Amount: 100,
      CompanyCarFuelings: [
        { Id: 1, NetUid: 'active-fuel', TotalPriceWithVat: 100 },
        { Deleted: true, Id: 2, NetUid: 'deleted-fuel', TotalPriceWithVat: 50 },
      ],
      NetUid: 'order-1',
    }

    apiRequestMock.mockResolvedValueOnce({
      Amount: 100,
      CompanyCarFuelings: [{ Id: 1, NetUid: 'active-fuel', TotalPriceWithVat: 100 }],
      NetUid: 'order-1',
    })

    const result = await calculateAdvanceReportOrder(order)

    expect(apiRequestMock).toHaveBeenCalledWith('/payments/orders/outcome/advanced-reports/edit/calculate', {
      body: expect.objectContaining({
        CompanyCarFuelings: [
          expect.objectContaining({ NetUid: 'active-fuel' }),
        ],
      }),
      method: 'POST',
    })
    expect((apiRequestMock.mock.calls[0][1]?.body as AdvanceReportOrder).CompanyCarFuelings)
      .not.toEqual(expect.arrayContaining([expect.objectContaining({ NetUid: 'deleted-fuel' })]))
    expect(result?.CompanyCarFuelings).toEqual([
      expect.objectContaining({ NetUid: 'active-fuel' }),
      expect.objectContaining({ Deleted: true, NetUid: 'deleted-fuel' }),
    ])
  })

  it('strips UI-only local NetUid values from multipart update payloads', async () => {
    const order = createOrderWithLocalNetUids()
    const document = new File(['invoice'], 'invoice.pdf', { type: 'application/pdf' })

    apiRequestMock.mockResolvedValueOnce({ NetUid: 'order-1' })

    const operationId = '66666666-6666-4666-8666-666666666666'
    await updateAdvanceReportOrder(
      true,
      order,
      [document],
      { operationId },
    )

    const [, options] = apiRequestMock.mock.calls[0]
    const body = options?.body as FormData
    const payload = JSON.parse(String(body.get('order'))) as AdvanceReportOrder

    expect(apiRequestMock).toHaveBeenCalledWith(
      '/payments/orders/outcome/advanced-reports/edit/upload/update',
      expect.objectContaining({
        dedupe: false,
        headers: { 'Idempotency-Key': operationId },
        method: 'POST',
        query: {
          auto: true,
          operationNetUid: operationId,
        },
      }),
    )
    expect(body.getAll('documents')).toEqual([document])
    expect(payload.OutcomePaymentOrderConsumablesOrders?.[0]?.NetUid).toBeUndefined()
    expect(payload.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.NetUid).toBe('consumable-order-1')
    expect(payload.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.ConsumablesOrderItems?.[0]?.NetUid)
      .toBeUndefined()
    expect(payload.CompanyCarFuelings?.[0]?.NetUid).toBeUndefined()
  })

  it('idempotently updates JSON advance reports but leaves multipart outside the ledger scope', async () => {
    const operationId = '77777777-7777-4777-8777-777777777777'
    const order: AdvanceReportOrder = {
      Amount: 120,
      NetUid: 'outcome-1',
    }
    apiRequestMock.mockResolvedValueOnce(order)

    await updateAdvanceReportOrder(false, order, [], { operationId })

    expect(apiRequestMock).toHaveBeenCalledWith('/payments/orders/outcome/advanced-reports/edit/update', {
      body: order,
      dedupe: false,
      headers: { 'Idempotency-Key': operationId },
      method: 'POST',
      query: {
        auto: false,
        operationNetUid: operationId,
      },
    })
  })

  it('strips invalid local NetUid values before calculating a consumable order', async () => {
    const order: AdvanceReportConsumablesOrder = {
      ConsumablesOrderItems: [
        {
          NetUid: 'local-consumable-item',
          Qty: 2,
        },
      ],
      NetUid: 'local-consumable-order',
    }

    apiRequestMock.mockResolvedValueOnce({
      Collection: [
        {
          ConsumablesOrderItems: [{ NetUid: '2d11197c-d74e-4d15-b87a-4074750d79c9', Qty: 2 }],
          NetUid: 'd19db17c-9829-439d-afd7-b30c1a7525c0',
        },
      ],
    })

    await calculateAdvanceReportConsumableOrder(order)

    expect(apiRequestMock).toHaveBeenCalledWith('/consumables/orders/advanced-reports/edit/calculate', {
      body: [
        {
          ConsumablesOrderItems: [{ Qty: 2 }],
        },
      ],
      method: 'POST',
    })
    expect(order.NetUid).toBe('local-consumable-order')
    expect(order.ConsumablesOrderItems?.[0]?.NetUid).toBe('local-consumable-item')
  })

  it('searches supply organizations with bounded trimmed lookup params', async () => {
    apiRequestMock.mockResolvedValueOnce([{ NetUid: 'supplier-1' }])

    await expect(searchAdvanceReportSupplyOrganizations('  service  ', 'organization-1')).resolves.toEqual([
      { NetUid: 'supplier-1', SupplyOrganizationAgreements: [] },
    ])

    expect(apiRequestMock).toHaveBeenCalledWith('/supplies/organizations/advanced-reports/edit/search', {
      query: {
        limit: 20,
        offset: 0,
        organizationNetId: 'organization-1',
        value: 'service',
      },
    })
  })

  it('does not search supply organizations for blank lookup values', async () => {
    await expect(searchAdvanceReportSupplyOrganizations('   ', 'organization-1')).resolves.toEqual([])

    expect(apiRequestMock).not.toHaveBeenCalled()
  })

  it('restores local-entry NetUid and pending ConsumablesOrderDocuments on calculated advance report state', async () => {
    const order: AdvanceReportOrder = {
      Amount: 500,
      NetUid: 'order-1',
      OutcomePaymentOrderConsumablesOrders: [
        {
          ConsumablesOrder: {
            ConsumablesOrderDocuments: [{ FileName: 'scan-1.pdf', NetUid: 'local-doc-1' }],
            ConsumablesOrderItems: [{ NetUid: 'local-item-1', Qty: 1, TotalPriceWithVAT: 200 }],
            NetUid: 'local-order-1',
          },
          NetUid: 'local-entry-1',
        },
      ],
    }

    apiRequestMock.mockResolvedValueOnce({
      Amount: 500,
      NetUid: 'order-1',
      OutcomePaymentOrderConsumablesOrders: [
        {
          ConsumablesOrder: {
            ConsumablesOrderDocuments: [],
            ConsumablesOrderItems: [{ Qty: 1, TotalPriceWithVAT: 200 }],
          },
        },
      ],
    })

    const calculated = await calculateAdvanceReportOrder(order)

    expect(calculated?.OutcomePaymentOrderConsumablesOrders?.[0]?.NetUid).toBe('local-entry-1')
    expect(calculated?.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.NetUid).toBe('local-order-1')
    expect(
      calculated?.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.ConsumablesOrderDocuments,
    ).toEqual([{ FileName: 'scan-1.pdf', NetUid: 'local-doc-1' }])
  })

  it('preserves original advance Amount on calculateAdvanceReportOrder while keeping server calculated Amount on income-cashflows boundary and zeroing ConsumablesOrder totals before posting', async () => {
    const order: AdvanceReportOrder = {
      Amount: 1000,
      NetUid: 'order-advance-1',
      OutcomePaymentOrderConsumablesOrders: [
        {
          ConsumablesOrder: {
            ConsumablesOrderItems: [
              { NetUid: 'local-item-1', Qty: 1, TotalPrice: 1000, TotalPriceWithVAT: 1200, VAT: 200 },
              { Deleted: true, Id: 9, NetUid: 'deleted-item-9', Qty: 1, TotalPriceWithVAT: 300 },
            ],
            NetUid: 'local-order-1',
            TotalAmount: 1200,
            TotalAmountWithoutVAT: 1000,
          },
          NetUid: 'local-entry-1',
        },
        {
          ConsumablesOrder: { Id: 88, NetUid: 'deleted-order-88', TotalAmount: 500 },
          Deleted: true,
          Id: 77,
          NetUid: 'deleted-entry-77',
        },
      ],
    }

    apiRequestMock
      .mockResolvedValueOnce({
        Amount: 1200,
        NetUid: 'order-advance-1',
        OutcomePaymentOrderConsumablesOrders: [
          {
            ConsumablesOrder: {
              ConsumablesOrderItems: [
                { Id: 0, NetUid: '00000000-0000-0000-0000-000000000000', Qty: 1, TotalPriceWithVAT: 1200 },
              ],
              Id: 0,
              NetUid: '00000000-0000-0000-0000-000000000000',
              TotalAmount: 1200,
              TotalAmountWithoutVAT: 1000,
            },
            Id: 0,
            NetUid: '00000000-0000-0000-0000-000000000000',
          },
        ],
      })
      .mockResolvedValueOnce({
        Amount: 1200,
        NetUid: 'order-advance-1',
      })

    const editCalculated = await calculateAdvanceReportOrder(order)
    const sentBody = apiRequestMock.mock.calls[0][1]?.body as AdvanceReportOrder

    expect(sentBody.OutcomePaymentOrderConsumablesOrders).toHaveLength(1)
    expect(sentBody.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.TotalAmount).toBe(0)
    expect(sentBody.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.TotalAmountWithoutVAT).toBe(0)
    expect(sentBody.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.ConsumablesOrderItems).toHaveLength(1)

    expect(editCalculated?.Amount).toBe(1000)
    expect(editCalculated?.OutcomePaymentOrderConsumablesOrders).toHaveLength(2)
    expect(editCalculated?.OutcomePaymentOrderConsumablesOrders?.[0]?.NetUid).toBe('local-entry-1')
    expect(
      editCalculated?.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.ConsumablesOrderItems?.[0]?.NetUid,
    ).toBe('local-item-1')

    const structureCalculated = await calculateIncomeCashflowAdvanceReportOrder(order)
    expect(structureCalculated?.Amount).toBe(1200)
  })

  it('restores local-item NetUids when calculateAdvanceReportConsumableOrder returns empty GUIDs', async () => {
    apiRequestMock.mockResolvedValueOnce({
      Collection: [
        {
          ConsumablesOrderItems: [
            { Id: 0, NetUid: '00000000-0000-0000-0000-000000000000', Qty: 2, TotalPriceWithVAT: 240 },
          ],
          Id: 0,
          NetUid: '00000000-0000-0000-0000-000000000000',
        },
      ],
    })

    const calculated = await calculateAdvanceReportConsumableOrder({
      ConsumablesOrderDocuments: [{ FileName: 'act.pdf', NetUid: 'local-doc' }],
      ConsumablesOrderItems: [{ NetUid: 'local-item-42', Qty: 2 }],
      NetUid: 'local-order-42',
    })

    expect(calculated?.NetUid).toBe('local-order-42')
    expect(calculated?.ConsumablesOrderItems?.[0]?.NetUid).toBe('local-item-42')
    expect(calculated?.ConsumablesOrderDocuments).toEqual([{ FileName: 'act.pdf', NetUid: 'local-doc' }])
  })
})

function createOrderWithLocalNetUids(): AdvanceReportOrder {
  return {
    Amount: 100,
    CompanyCarFuelings: [
      {
        FuelAmount: 10,
        NetUid: 'local-fueling',
      },
    ],
    NetUid: 'order-1',
    OutcomePaymentOrderConsumablesOrders: [
      {
        ConsumablesOrder: {
          ConsumablesOrderItems: [
            {
              NetUid: 'local-item',
              Qty: 2,
            },
          ],
          NetUid: 'consumable-order-1',
        },
        NetUid: 'local-entry',
      },
    ],
  }
}
