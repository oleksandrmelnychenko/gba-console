import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../shared/api/apiClient'
import {
  calculateAdvancedReportOrder,
  getAdvancedReportPaymentMovements,
  getAdvancedReports,
} from './advancedReportsApi'
import {
  buildAdvancedReportRows,
  getDocumentStructureOutcomeToCalculate,
} from '../advancedReportHelpers'
import type { OutcomePaymentOrder } from '../types'

vi.mock('../../../shared/api/apiClient', () => ({
  apiRequest: vi.fn(),
}))

const apiRequestMock = vi.mocked(apiRequest)

describe('advancedReportsApi', () => {
  beforeEach(() => {
    apiRequestMock.mockReset()
  })

  it('calculates an advanced report through the outcome calculate endpoint', async () => {
    const order: OutcomePaymentOrder = {
      Amount: 100,
      NetUid: 'order-1',
    }
    const calculatedOrder: OutcomePaymentOrder = {
      Amount: 125,
      NetUid: 'order-1',
      OutcomePaymentOrderConsumablesOrders: [
        {
          NetUid: 'link-1',
          ConsumablesOrder: {
            NetUid: 'consumable-1',
            ConsumablesOrderItems: [
              {
                NetUid: 'item-1',
                Qty: 2,
              },
              null as never,
            ],
          },
        },
      ],
    }

    apiRequestMock.mockResolvedValueOnce(calculatedOrder)

    const result = await calculateAdvancedReportOrder(order)

    expect(apiRequestMock).toHaveBeenCalledWith('/payments/orders/outcome/advanced-reports/structure/calculate', {
      body: order,
      method: 'POST',
    })
    expect(result?.Amount).toBe(125)
    expect(result?.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.ConsumablesOrderItems).toHaveLength(1)
  })

  it('returns null when calculate response is empty', async () => {
    apiRequestMock.mockResolvedValueOnce(null)

    await expect(calculateAdvancedReportOrder({ NetUid: 'order-1' })).resolves.toBeNull()
  })

  it('keeps top-level total rows metadata from the under-report list response', async () => {
    apiRequestMock.mockResolvedValueOnce({
      Collection: [
        {
          Amount: 10,
          NetUid: 'order-without-advance-number',
        },
      ],
      TotalRowsQty: 42,
    })

    const result = await getAdvancedReports({
      from: '2026-06-01',
      limit: 20,
      offset: 20,
      to: '2026-06-03',
    })

    expect(apiRequestMock).toHaveBeenCalledWith('/payments/orders/outcome/advanced-reports/registry', {
      query: {
        currencyNetId: undefined,
        from: '2026-06-01',
        limit: 20,
        offset: 20,
        paymentMovementNetId: undefined,
        registerNetId: undefined,
        to: '2026-06-03',
        value: undefined,
      },
    })
    expect(result.Collection).toHaveLength(1)
    expect(result.TotalRowsQty).toBe(42)
  })

  it('selects one exact advanced-report lookup scope without OR authorization', async () => {
    apiRequestMock.mockResolvedValue({ Items: [] })

    await getAdvancedReportPaymentMovements('open')
    await getAdvancedReportPaymentMovements('edit')

    expect(apiRequestMock.mock.calls.map(([path]) => path)).toEqual([
      '/payments/movements/advanced-reports/report/open/all',
      '/payments/movements/advanced-reports/report/edit/all',
    ])
  })

  it('recursively strips Deleted: true fuelings, links, and nested orders and zeroes ConsumablesOrder totals on structure calculate', async () => {
    apiRequestMock.mockResolvedValueOnce({
      Collection: [
        {
          AdvanceNumber: 'AR-1',
          Amount: 500,
          AssignedPaymentOrders: [
            {
              Amount: 100,
              AssignedIncomePaymentOrder: { Amount: 100, Deleted: true, NetUid: 'del-inc' },
              NetUid: 'link-deleted-target',
            },
            {
              Amount: 200,
              AssignedIncomePaymentOrder: { Amount: 200, NetUid: 'active-inc' },
              NetUid: 'link-active-target',
            },
          ],
          CompanyCarFuelings: [
            { Id: 1, NetUid: 'fuel-active', TotalPriceWithVat: 150 },
            { Deleted: true, Id: 2, NetUid: 'fuel-deleted', TotalPriceWithVat: 99 },
          ],
          NetUid: 'order-1',
          RootAssignedPaymentOrder: {
            Amount: 500,
            Deleted: true,
            NetUid: 'deleted-root-link',
            RootOutcomePaymentOrder: { Amount: 500, NetUid: 'root-outcome-1' },
          },
        },
      ],
      TotalRowsQty: 1,
    })

    const registry = await getAdvancedReports({
      from: '2026-06-01',
      limit: 20,
      offset: 0,
      to: '2026-06-03',
    })

    const normalizedOrder = registry.Collection[0]
    expect(normalizedOrder.CompanyCarFuelings).toEqual([
      { Id: 1, NetUid: 'fuel-active', TotalPriceWithVat: 150 },
    ])
    expect(normalizedOrder.RootAssignedPaymentOrder).toBeNull()
    expect(normalizedOrder.AssignedPaymentOrders).toHaveLength(1)
    expect(normalizedOrder.AssignedPaymentOrders?.[0]?.NetUid).toBe('link-active-target')

    const rows = buildAdvancedReportRows([
      {
        AdvanceNumber: 'AR-2',
        NetUid: 'order-with-deleted-root',
        RootAssignedPaymentOrder: {
          Deleted: true,
          RootOutcomePaymentOrder: { Amount: 300, NetUid: 'root-out' },
        },
      },
    ])
    expect(rows[0].rootAssigned).toBe(false)
    expect(
      getDocumentStructureOutcomeToCalculate({
        NetUid: 'order-with-deleted-root',
        RootAssignedPaymentOrder: {
          Deleted: true,
          RootOutcomePaymentOrder: { Amount: 300, NetUid: 'root-out' },
        },
      }),
    ).toBeNull()

    apiRequestMock.mockResolvedValueOnce({ Amount: 250, NetUid: 'order-1' })
    await calculateAdvancedReportOrder({
      Amount: 500,
      CompanyCarFuelings: [
        { Id: 1, NetUid: 'fuel-active', TotalPriceWithVat: 150 },
        { Deleted: true, Id: 2, NetUid: 'fuel-deleted', TotalPriceWithVat: 99 },
      ],
      NetUid: 'order-1',
      OutcomePaymentOrderConsumablesOrders: [
        {
          ConsumablesOrder: {
            ConsumablesOrderItems: [{ NetUid: 'item-1', TotalPriceWithVAT: 100 }],
            NetUid: 'cons-1',
            TotalAmount: 100,
            TotalAmountWithoutVAT: 80,
          },
          NetUid: 'junc-1',
        },
        {
          ConsumablesOrder: { NetUid: 'cons-del', TotalAmount: 999 },
          Deleted: true,
          NetUid: 'junc-del',
        },
      ],
    })

    const calcBody = apiRequestMock.mock.calls[1][1]?.body as OutcomePaymentOrder
    expect(calcBody.CompanyCarFuelings).toHaveLength(1)
    expect(calcBody.OutcomePaymentOrderConsumablesOrders).toHaveLength(1)
    expect(calcBody.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.TotalAmount).toBe(0)
    expect(
      calcBody.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.TotalAmountWithoutVAT,
    ).toBe(0)
  })
})
