import { allocationPayment } from '../incomePaymentAllocationTestData'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../shared/api/apiClient'
import { INCOME_PAYMENT_OPERATION_CODE } from '../../accounting/accountingOperationCatalog'
import { IncomeCounterpartySearchType } from '../types'
import {
  cancelIncomeCashflow,
  createIncomeCashflow,
  createIncomeCashflowPaymentMovementForAccounting,
  createOnlineShopIncomeCashflow,
  getCurrentEuroExchangeRate,
  getIncomeCashflowClientAgreements,
  getIncomeCashflowOrganizations,
  getIncomeCashflowPaymentMovements,
  getIncomeCashflowRetailClients,
  getIncomeCashflowRetailClientSales,
  getIncomeCashflowSpecificExchangeRate,
  getIncomeCashflowSupplyOrganizationAgreements,
  getIncomeCashflowByNetId,
  getIncomeCashflowForAccountingCashFlow,
  searchIncomeCashflowClientPayers,
  searchIncomeCashflowCounterpartiesForOperation,
  searchOtherIncomeCashflowCounterparties,
  searchOutgoingCashflowCounterparties,
  searchIncomeCashflowPaymentMovements,
  searchIncomeCashflowPaymentRegisters,
  searchIncomeCashflowRegistryPaymentRegisters,
  searchIncomeCashflowPaymentPurposes,
  searchIncomeCashflowRetailClients,
  updateIncomeCashflow,
  updateIncomeCashflowClient,
} from './incomeCashflowsApi'

vi.mock('../../../shared/api/apiClient', () => ({
  apiRequest: vi.fn(),
}))

const apiRequestMock = vi.mocked(apiRequest)

describe('income cashflow API lookup contracts', () => {
  beforeEach(() => {
    apiRequestMock.mockReset()
  })

  it('searches client counterparties by region code through the targeted clients endpoint', async () => {
    apiRequestMock.mockResolvedValueOnce([{
      NetUid: 'client-1',
      RegionCode: { Value: 'CE02501' },
    }])

    await expect(searchOtherIncomeCashflowCounterparties(' CE02501 ', IncomeCounterpartySearchType.Client)).resolves.toEqual([{
      NetUid: 'client-1',
      RegionCode: { Value: 'CE02501' },
    }])

    expect(apiRequestMock).toHaveBeenCalledWith('/clients/income-cashflows/other-income/search', {
      query: {
        filterSql: 'RegionCode.Value/Client.FullName',
        limit: 20,
        offset: 0,
        typeRoleFilter: '',
        value: 'CE02501',
      },
    })
  })

  it('preserves client counterparty search by name', async () => {
    apiRequestMock.mockResolvedValueOnce([{
      FullName: 'ТОВ «АФ-ТРАНС»',
      NetUid: 'client-1',
    }])

    await expect(searchOtherIncomeCashflowCounterparties(
      ' аф-транс ',
      IncomeCounterpartySearchType.Client,
    )).resolves.toEqual([{
      FullName: 'ТОВ «АФ-ТРАНС»',
      NetUid: 'client-1',
    }])

    expect(apiRequestMock).toHaveBeenCalledWith('/clients/income-cashflows/other-income/search', {
      query: {
        filterSql: 'RegionCode.Value/Client.FullName',
        limit: 20,
        offset: 0,
        typeRoleFilter: '',
        value: 'аф-транс',
      },
    })
  })

  it('exposes the exact child card returned inside a matching client group', async () => {
    const child = {
      Id: 563784,
      NetUid: '68f29831-908e-4a35-b01f-850c1e609203',
      FullName: 'ФІЗИЧНА ОСОБА-ПІДПРИЄМЕЦЬ МАМИЧ ДІАНА ОЛЕКСАНДРІВНА',
    }
    const root = {
      Id: 561502,
      NetUid: '3a0ccabd-a781-45c3-a01c-6b50355c77ff',
      FullName: 'ТОВАРИСТВО З ОБМЕЖЕНОЮ ВІДПОВІДАЛЬНІСТЮ "МАГРОМ"',
      SubClients: [
        { Id: 1, SubClient: child },
        { Id: 2, SubClient: child },
      ],
    }

    apiRequestMock.mockResolvedValueOnce([root])

    await expect(
      searchOtherIncomeCashflowCounterparties(
        ' МАМИЧ ДІАНА ',
        IncomeCounterpartySearchType.Client,
      ),
    ).resolves.toEqual([root, child])
  })

  it('searches manufacturer counterparties through the targeted suppliers endpoint', async () => {
    apiRequestMock.mockResolvedValueOnce([{ NetUid: 'manufacturer-1' }])

    await expect(searchOtherIncomeCashflowCounterparties(' sem ', IncomeCounterpartySearchType.Manufacturer)).resolves.toEqual([{ NetUid: 'manufacturer-1' }])

    expect(apiRequestMock).toHaveBeenCalledWith('/clients/income-cashflows/other-income/suppliers/search', {
      query: {
        filterSql: 'RegionCode.Value/Client.FullName',
        limit: 20,
        offset: 0,
        typeRoleFilter: '4',
        value: 'sem',
      },
    })
  })

  it('searches supply organization counterparties through the supply organizations endpoint', async () => {
    apiRequestMock.mockResolvedValueOnce({ Items: [{ NetUid: 'supplier-1' }] })

    await expect(searchOtherIncomeCashflowCounterparties(' dhl ', IncomeCounterpartySearchType.Supplier)).resolves.toEqual([{ NetUid: 'supplier-1' }])

    expect(apiRequestMock).toHaveBeenCalledWith('/supplies/organizations/income-cashflows/other-income/search', {
      query: {
        limit: 20,
        offset: 0,
        value: 'dhl',
      },
    })
  })

  it('loads the organization, register, currency, and movement sources shared by income and outcome forms', async () => {
    apiRequestMock
      .mockResolvedValueOnce({ Items: [{ Id: 1, Name: 'Організація' }] })
      .mockResolvedValueOnce({
        Items: [
          {
            Id: 2,
            Name: 'Рахунок',
            PaymentCurrencyRegisters: null,
          },
        ],
      })
      .mockResolvedValueOnce([{ Id: 3, OperationName: 'Інші витрати' }])
      .mockResolvedValueOnce({
        Items: [{ Id: 4, OperationName: 'Оплата постачальнику' }],
      })

    await expect(getIncomeCashflowOrganizations()).resolves.toEqual([
      { Id: 1, Name: 'Організація' },
    ])
    await expect(searchIncomeCashflowPaymentRegisters('рах')).resolves.toEqual([
      {
        Id: 2,
        Name: 'Рахунок',
        PaymentCurrencyRegisters: [],
      },
    ])
    await expect(getIncomeCashflowPaymentMovements()).resolves.toEqual([
      { Id: 3, OperationName: 'Інші витрати' },
    ])
    await expect(
      searchIncomeCashflowPaymentMovements('постачальнику'),
    ).resolves.toEqual([{ Id: 4, OperationName: 'Оплата постачальнику' }])

    expect(apiRequestMock).toHaveBeenNthCalledWith(1, '/organizations/all')
    expect(apiRequestMock).toHaveBeenNthCalledWith(
      2,
      '/payments/registers/search',
      {
        query: {
          value: 'рах',
        },
      },
    )
    expect(apiRequestMock).toHaveBeenNthCalledWith(
      3,
      '/payments/movements/accounting/all',
    )
    expect(apiRequestMock).toHaveBeenNthCalledWith(
      4,
      '/payments/movements/accounting/all/search',
      {
        query: {
          value: 'постачальнику',
        },
      },
    )
  })

  it('uses the income registry permission facade for payment-register filters', async () => {
    apiRequestMock.mockResolvedValueOnce({ Items: [{ NetUid: 'register-1' }] })

    await expect(searchIncomeCashflowRegistryPaymentRegisters('банк')).resolves.toEqual([
      { NetUid: 'register-1', PaymentCurrencyRegisters: [] },
    ])

    expect(apiRequestMock).toHaveBeenCalledWith(
      '/payments/registers/income-cashflows/registry/search',
      {
        query: {
          value: 'банк',
        },
      },
    )
  })

  it('loads client and supplier agreements from their distinct autocomplete contracts', async () => {
    apiRequestMock
      .mockResolvedValueOnce({
        ClientAgreements: [{ Id: 11, Agreement: { Id: 12 } }],
      })
      .mockResolvedValueOnce({
        SupplyOrganizationAgreements: [{ Id: 21 }],
      })

    await expect(
      getIncomeCashflowClientAgreements('client-1'),
    ).resolves.toEqual([{ Id: 11, Agreement: { Id: 12 } }])
    await expect(
      getIncomeCashflowSupplyOrganizationAgreements(42),
    ).resolves.toEqual([{ Id: 21 }])

    expect(apiRequestMock).toHaveBeenNthCalledWith(
      1,
      '/agreements/client/all',
      {
        query: {
          netId: 'client-1',
        },
      },
    )
    expect(apiRequestMock).toHaveBeenNthCalledWith(
      2,
      '/supplies/organizations/agreements/by',
      {
        query: {
          id: 42,
        },
      },
    )
  })

  it('loads every initial retail-client page for the shop selector', async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      Name: `Retail ${index + 1}`,
      NetUid: `retail-client-${index + 1}`,
    }))
    const target = {
      Name: 'ShopClient VAT',
      NetUid: 'retail-client-101',
    }
    apiRequestMock
      .mockResolvedValueOnce({ Collection: firstPage, TotalQty: 101 })
      .mockResolvedValueOnce({ Collection: [target], TotalQty: 101 })

    const clients = await getIncomeCashflowRetailClients()

    expect(clients).toHaveLength(101)
    expect(clients.at(-1)).toEqual(target)
    expect(apiRequestMock).toHaveBeenNthCalledWith(1, '/retail/clients/income-cashflows/client-payment/all', {
      query: {
        limit: 100,
        offset: 0,
      },
    })
    expect(apiRequestMock).toHaveBeenNthCalledWith(2, '/retail/clients/income-cashflows/client-payment/all', {
      query: {
        limit: 100,
        offset: 100,
      },
    })
  })

  it('searches retail clients through the income-payment permission facade', async () => {
    const clients = [{ Name: 'ShopClient VAT', NetUid: 'retail-client-101' }]
    apiRequestMock.mockResolvedValueOnce({ Collection: clients })

    await expect(searchIncomeCashflowRetailClients('  ShopClient  '))
      .resolves.toEqual(clients)
    expect(apiRequestMock).toHaveBeenCalledWith(
      '/retail/clients/income-cashflows/client-payment/search',
      { query: { value: 'ShopClient' } },
    )
  })

  it('loads sales available for an online-shop income payment', async () => {
    const sales = [{ Id: 1535642, SaleNumber: { Value: 'КСн00002864' } }]
    apiRequestMock.mockResolvedValueOnce({ Collection: sales })

    await expect(getIncomeCashflowRetailClientSales('retail-client-60'))
      .resolves.toEqual(sales)
    expect(apiRequestMock).toHaveBeenCalledWith(
      '/payments/orders/income/online-shop/sales',
      { query: { retailClientNetId: 'retail-client-60' } },
    )
  })

  it('loads a specific exchange rate for the selected register and agreement currencies', async () => {
    apiRequestMock.mockResolvedValueOnce(44.35)

    await expect(
      getIncomeCashflowSpecificExchangeRate({
        fromCurrencyNetId: 'currency-uah',
        fromDate: '2026-07-20T12:30:00',
        toCurrencyNetId: 'currency-eur',
      }),
    ).resolves.toBe(44.35)

    expect(apiRequestMock).toHaveBeenCalledWith(
      '/exchangerates/get/specific',
      {
        query: {
          fromCurrencyNetId: 'currency-uah',
          fromDate: '2026-07-20T12:30:00',
          toCurrencyNetId: 'currency-eur',
        },
      },
    )
  })

  it('loads a focused income payment order by NetUid for cash-flow drilldown', async () => {
    apiRequestMock.mockResolvedValueOnce({
      AssignedPaymentOrders: null,
      NetUid: 'income-order-1',
      Number: 'ПКО-1',
    })

    await expect(getIncomeCashflowByNetId('income-order-1')).resolves.toEqual({
      AssignedPaymentOrders: [],
      NetUid: 'income-order-1',
      Number: 'ПКО-1',
    })

    apiRequestMock.mockResolvedValueOnce({ NetUid: 'income-order-1' })
    await getIncomeCashflowForAccountingCashFlow('income-order-1')
    expect(apiRequestMock).toHaveBeenLastCalledWith('/payments/orders/income/accounting-cash-flow/get', {
      query: { netId: 'income-order-1' },
    })

    expect(apiRequestMock).toHaveBeenCalledWith('/payments/orders/income/accounting/details', {
      query: {
        netId: 'income-order-1',
      },
    })
  })

  it('loads payment-purpose suggestions for the selected client agreement', async () => {
    const controller = new AbortController()
    apiRequestMock.mockResolvedValueOnce([' Оплата за товар ', null, 'За рахунком', 'Оплата за товар'])

    await expect(
      searchIncomeCashflowPaymentPurposes({
        clientAgreementNetId: 'agreement-1',
        clientNetId: 'client-1',
        limit: 8,
        signal: controller.signal,
        value: ' рах ',
      }),
    ).resolves.toEqual(['Оплата за товар', 'За рахунком'])

    expect(apiRequestMock).toHaveBeenCalledWith('/payments/orders/income/payment-purpose/suggestions', {
      query: {
        clientAgreementNetId: 'agreement-1',
        clientNetId: 'client-1',
        limit: 8,
        value: 'рах',
      },
      signal: controller.signal,
    })
  })

  it.each([
    [INCOME_PAYMENT_OPERATION_CODE.ClientPayment, 'client-payment'],
    [INCOME_PAYMENT_OPERATION_CODE.SupplierReturn, 'supplier-return'],
    [INCOME_PAYMENT_OPERATION_CODE.OtherAccountingWithCounterparts, 'counterparty-income'],
    [INCOME_PAYMENT_OPERATION_CODE.OtherIncome, 'other-income'],
    [INCOME_PAYMENT_OPERATION_CODE.ReturnFromColleague, 'colleague-return'],
  ])('uses the exact scoped create route for operation %s', async (operationType, route) => {
    const operationId = '11111111-1111-4111-8111-111111111111'
    const order = {
      Amount: 250,
      AssignedPaymentOrders: [],
      Comment: 'Оплата',
      OperationType: operationType,
    }
    apiRequestMock.mockResolvedValueOnce({
      ...order,
      NetUid: 'income-1',
    })

    await createIncomeCashflow(order, true, { operationId })

    expect(apiRequestMock).toHaveBeenCalledWith(`/payments/orders/income/accounting/create/${route}`, {
      body: order,
      dedupe: false,
      headers: { 'Idempotency-Key': operationId },
      method: 'POST',
      query: {
        auto: true,
      },
    })
  })

  it('uses outgoing-create permission facades for every counterparty kind', async () => {
    apiRequestMock.mockResolvedValue([])

    await searchOutgoingCashflowCounterparties(' client ', IncomeCounterpartySearchType.Client)
    await searchOutgoingCashflowCounterparties(' manufacturer ', IncomeCounterpartySearchType.Manufacturer)
    await searchOutgoingCashflowCounterparties(' supplier ', IncomeCounterpartySearchType.Supplier)

    expect(apiRequestMock.mock.calls.map(([path]) => path)).toEqual([
      '/clients/outgoing-cashflows/create/search',
      '/clients/outgoing-cashflows/create/suppliers/search',
      '/supplies/organizations/outgoing-cashflows/create/search',
    ])
  })

  it.each([
    ['client-payment', '/clients/income-cashflows/client-payment/payers/search'],
    ['reassign-client', '/clients/income-cashflows/reassign-client/payers/search'],
  ] as const)('searches %s payers as clients and expands their sub-clients', async (scope, route) => {
    apiRequestMock.mockResolvedValueOnce([
      {
        FullName: 'ТОВ "АГРО"',
        NetUid: 'client-1',
        SubClients: [{ SubClient: { FullName: 'Філія АГРО', NetUid: 'sub-1' } }],
      },
      { FullName: 'ТОВ "АГРО"', NetUid: 'client-1' },
    ])
    const controller = new AbortController()

    const result = await searchIncomeCashflowClientPayers(' тов ', scope, controller.signal)

    expect(result.map((client) => client.NetUid)).toEqual(['client-1', 'sub-1'])
    expect(apiRequestMock).toHaveBeenCalledWith(route, {
      query: { limit: 20, value: 'тов' },
      signal: controller.signal,
    })
  })

  it.each([
    [
      IncomeCounterpartySearchType.Client,
      INCOME_PAYMENT_OPERATION_CODE.ClientPayment,
      '/clients/income-cashflows/client-payment/search',
    ],
    [
      IncomeCounterpartySearchType.Manufacturer,
      INCOME_PAYMENT_OPERATION_CODE.SupplierReturn,
      '/clients/income-cashflows/supplier-return/suppliers/search',
    ],
    [
      IncomeCounterpartySearchType.Supplier,
      INCOME_PAYMENT_OPERATION_CODE.OtherAccountingWithCounterparts,
      '/supplies/organizations/income-cashflows/counterparty-income/search',
    ],
  ])('uses the operation-scoped counterparty facade for type %s and operation %s', async (type, operationType, route) => {
    apiRequestMock.mockResolvedValueOnce([])

    await expect(
      searchIncomeCashflowCounterpartiesForOperation('  query  ', type, operationType),
    ).resolves.toEqual([])

    expect(apiRequestMock).toHaveBeenCalledWith(route, {
      query: type === IncomeCounterpartySearchType.Supplier
        ? { limit: 20, offset: 0, value: 'query' }
        : {
            filterSql: 'RegionCode.Value/Client.FullName',
            limit: 20,
            offset: 0,
            typeRoleFilter: type === IncomeCounterpartySearchType.Manufacturer ? '4' : '',
            value: 'query',
          },
    })
  })

  it('uses permission-scoped routes for the online-shop order and article create', async () => {
    const operationId = '55555555-5555-4555-8555-555555555555'
    const order = { Amount: 125, AssignedPaymentOrders: [] }
    apiRequestMock.mockResolvedValue({ NetUid: 'income-shop-1' })

    await createOnlineShopIncomeCashflow(order, false, { operationId })
    await createIncomeCashflowPaymentMovementForAccounting('Оплата магазину')

    expect(apiRequestMock).toHaveBeenNthCalledWith(1, '/payments/orders/income/online-shop/create', {
      body: order,
      dedupe: false,
      headers: { 'Idempotency-Key': operationId },
      method: 'POST',
      query: { auto: false },
    })
    expect(apiRequestMock).toHaveBeenNthCalledWith(2, '/payments/movements/accounting/new', {
      body: { OperationName: 'Оплата магазину' },
      method: 'POST',
    })
  })

  it('fails closed before transport for an unsupported create operation', async () => {
    await expect(createIncomeCashflow({
      AssignedPaymentOrders: [],
      OperationType: 404,
    })).rejects.toThrow('Unsupported income payment operation type.')

    expect(apiRequestMock).not.toHaveBeenCalled()
  })

  it('covers cancel, update-client, and update with backward-compatible operation options', async () => {
    const cancelOperationId = '22222222-2222-4222-8222-222222222222'
    const clientOperationId = '33333333-3333-4333-8333-333333333333'
    const updateOperationId = '44444444-4444-4444-8444-444444444444'
    apiRequestMock.mockResolvedValue({ NetUid: 'income-1' })

    await cancelIncomeCashflow('income-1', {
      operationId: cancelOperationId,
    })
    await updateIncomeCashflowClient({
      clientAgreementNetId: 'agreement-2',
      clientNetId: 'client-2',
      incomeNetId: 'income-1',
    }, {
      operationId: clientOperationId,
    })
    await updateIncomeCashflow({
      Amount: 300,
      AssignedPaymentOrders: [],
      NetUid: 'income-1',
    }, {
      operationId: updateOperationId,
    })

    expect(apiRequestMock).toHaveBeenNthCalledWith(
      1,
      '/payments/orders/income/accounting/cancel',
      {
        dedupe: false,
        headers: { 'Idempotency-Key': cancelOperationId },
        method: 'PUT',
        query: {
          netId: 'income-1',
        },
      },
    )
    expect(apiRequestMock).toHaveBeenNthCalledWith(
      2,
      '/payments/orders/income/accounting/reassign-client',
      {
        dedupe: false,
        headers: { 'Idempotency-Key': clientOperationId },
        method: 'PUT',
        query: {
          clientAgreementNetId: 'agreement-2',
          clientNetId: 'client-2',
          incomeNetId: 'income-1',
        },
      },
    )
    expect(apiRequestMock).toHaveBeenNthCalledWith(
      3,
      '/payments/orders/income/update',
      {
        body: {
          Amount: 300,
          AssignedPaymentOrders: [],
          NetUid: 'income-1',
        },
        dedupe: false,
        headers: { 'Idempotency-Key': updateOperationId },
        method: 'POST',
      },
    )
  })
})


describe('income allocation detail normalization', () => {
  it('keeps exact typed server money separate from legacy allocation amounts', async () => {
    const order = allocationPayment(); apiRequestMock.mockResolvedValueOnce(order)
    const result = await getIncomeCashflowByNetId(order.NetUid!)
    expect(result?.AllocationSummary?.UnallocatedPaymentAmount).toBe(33.57)
    expect(result?.AllocationSummary?.Rows[0]).toMatchObject({ PaymentAmount: 639.84, AccountingBaseAmount: 12.281 })
  })
  it('keeps document detail readable when additive allocation proof is malformed', async () => {
    const order = allocationPayment(); apiRequestMock.mockResolvedValueOnce({ ...order, AllocationSummary: { ...order.AllocationSummary, PaymentCurrencyCode: null } })
    const result = await getIncomeCashflowByNetId(order.NetUid!)
    expect(result?.Number).toBe('00000001507')
    expect(result?.IncomePaymentOrderSales).toHaveLength(5)
    expect(result?.AllocationSummary).toBeNull()
  })

  it('reads current EUR exchange rate from enveloped responses', async () => {
    apiRequestMock.mockResolvedValueOnce({
      Collection: [
        { Amount: 41.2, Code: 'USD' },
        { Amount: 45.45, Code: 'EUR' },
      ],
    })

    await expect(getCurrentEuroExchangeRate()).resolves.toBe(45.45)
  })
})
