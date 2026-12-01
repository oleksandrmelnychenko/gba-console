import { describe, expect, it } from 'vitest'
import { sanitizeConsumableOrderPayload } from './consumableOrderPayload'
import type { ConsumablesOrder } from './types'

describe('consumable order payload', () => {
  it('removes local NetUid values before multipart upload', () => {
    const validNetUid = '2d11197c-d74e-4d15-b87a-4074750d79c9'
    const order: ConsumablesOrder = {
      NetUid: validNetUid,
      ConsumableProductOrganization: {
        Name: 'Supplier',
        NetUid: validNetUid,
      },
      ConsumablesOrderDocuments: [
        {
          FileName: 'invoice.pdf',
          NetUid: 'local-document',
        },
      ],
      ConsumablesOrderItems: [
        {
          Id: 10,
          NetUid: validNetUid,
        },
        {
          Id: -1,
          NetUid: 'local-item',
          PaymentCostMovementOperation: {
            NetUid: '',
            PaymentCostMovement: {
              NetUid: 'local-movement',
              OperationName: 'Service',
            },
          },
        },
      ],
    }

    const payload = sanitizeConsumableOrderPayload(order)

    expect(payload.NetUid).toBe(validNetUid)
    expect(payload.ConsumableProductOrganization?.NetUid).toBe(validNetUid)
    expect(payload.ConsumablesOrderDocuments?.[0]).not.toHaveProperty('NetUid')
    expect(payload.ConsumablesOrderItems?.[0]?.NetUid).toBe(validNetUid)
    expect(payload.ConsumablesOrderItems?.[1]).not.toHaveProperty('NetUid')
    expect(payload.ConsumablesOrderItems?.[1]).not.toHaveProperty('Id')
    expect(payload.ConsumablesOrderItems?.[1]?.PaymentCostMovementOperation).not.toHaveProperty('NetUid')
    expect(payload.ConsumablesOrderItems?.[1]?.PaymentCostMovementOperation?.PaymentCostMovement).not.toHaveProperty('NetUid')
  })

  it('removes nonpositive nested IDs while preserving canonical IDs', () => {
    const payload = sanitizeConsumableOrderPayload({
      Id: 12,
      ConsumablesOrderDocuments: [
        { Id: 0, FileName: 'new.pdf' },
        { Id: 44, FileName: 'existing.pdf' },
      ],
      ConsumablesOrderItems: [
        {
          Id: -1,
          ConsumableProduct: { Id: 71 },
          PaymentCostMovementOperation: { Id: 0 },
        },
      ],
    })

    expect(payload.Id).toBe(12)
    expect(payload.ConsumablesOrderDocuments?.[0]).not.toHaveProperty('Id')
    expect(payload.ConsumablesOrderDocuments?.[1]?.Id).toBe(44)
    expect(payload.ConsumablesOrderItems?.[0]).not.toHaveProperty('Id')
    expect(payload.ConsumablesOrderItems?.[0]?.ConsumableProduct?.Id).toBe(71)
    expect(payload.ConsumablesOrderItems?.[0]?.PaymentCostMovementOperation).not.toHaveProperty('Id')
  })

  it('does not attach an existing payment-task scalar to a new consumables order', () => {
    const order: ConsumablesOrder = {
      SupplyPaymentTaskId: 91,
      SupplyPaymentTask: {
        Comment: 'Нова задача',
      },
    }

    const payload = sanitizeConsumableOrderPayload(order)

    expect(payload).not.toHaveProperty('SupplyPaymentTaskId')
    expect(payload.SupplyPaymentTask).toEqual({
      Comment: 'Нова задача',
    })
  })

  it('preserves the canonical payment-task scalar for a persisted consumables order', () => {
    const order: ConsumablesOrder = {
      Id: 12,
      NetUid: '2d11197c-d74e-4d15-b87a-4074750d79c9',
      SupplyPaymentTaskId: 91,
      SupplyPaymentTask: {
        Id: 91,
        NetUid: '716a634b-94e8-4f0e-a79e-91ddf403037d',
      },
    }

    const payload = sanitizeConsumableOrderPayload(order)

    expect(payload.SupplyPaymentTaskId).toBe(91)
    expect(payload.SupplyPaymentTask).toMatchObject({
      Id: 91,
      NetUid: '716a634b-94e8-4f0e-a79e-91ddf403037d',
    })
  })

  it('clears VatPercent on items with manual 1-kopiyka VAT overrides so backend preserves explicit VAT', () => {
    const payload = sanitizeConsumableOrderPayload({
      ConsumablesOrderItems: [
        {
          PricePerItem: 100,
          Qty: 2,
          TotalPrice: 166.66,
          TotalPriceWithVAT: 200,
          VAT: 33.34,
          VatPercent: 20,
        },
        {
          PricePerItem: 100,
          Qty: 2,
          TotalPrice: 166.67,
          TotalPriceWithVAT: 200,
          VAT: 33.33,
          VatPercent: 20,
        },
      ],
    })

    expect(payload.ConsumablesOrderItems?.[0]?.VAT).toBe(33.34)
    expect(payload.ConsumablesOrderItems?.[0]?.VatPercent).toBe(0)
    expect(payload.ConsumablesOrderItems?.[1]?.VatPercent).toBe(20)
  })
})
