import { describe, expect, it } from 'vitest'
import {
  createDeprecatedConsumableOrderItemDraft,
  getDeprecatedItemTotal,
  hasDeprecatedConsumableOrderItem,
  normalizeDeprecatedConsumableOrderPayload,
  validateDeprecatedConsumableOrderDraft,
} from './deprecatedConsumableOrderHelpers'
import type { ConsumablesOrderItem, DeprecatedConsumableOrder } from './types'

describe('deprecatedConsumableOrderHelpers', () => {
  it('derives unit PricePerItem as WorthPrice / availableQty when product PricePerItem is zero or missing', () => {
    const draftItem = createDeprecatedConsumableOrderItemDraft({
      Id: 10,
      Name: 'Папір офісний A4',
      NetUid: 'prod-10',
      PricePerItem: 0,
      TotalQty: 10,
      WorthPrice: 500,
    })

    expect(draftItem.ConsumablesOrderItem?.PricePerItem).toBe(50)
    expect(draftItem.TotalPrice).toBe(50)
    expect(getDeprecatedItemTotal({ ...draftItem, Qty: 4 })).toBe(200)
  })

  it('preserves PaymentCostMovementOperation Id and NetUid when normalizing edited write-off payloads', () => {
    const draft: DeprecatedConsumableOrder = {
      Comment: '  Планове списання  ',
      DepreciatedConsumableOrderItems: [
        {
          ConsumablesOrderItem: {
            ConsumableProduct: { Id: 10, Name: 'Папір', NetUid: 'prod-10' },
            PricePerItem: 50,
            Qty: 10,
          },
          Id: 77,
          NetUid: 'dep-item-77',
          PaymentCostMovementOperation: {
            Id: 301,
            NetUid: 'op-301',
            PaymentCostMovement: {
              Id: 42,
              NetUid: 'mov-42',
              OperationName: 'Госпвитрати',
            },
          },
          Qty: 4,
        },
      ],
      Id: 55,
      NetUid: 'dep-order-55',
    }

    const payload = normalizeDeprecatedConsumableOrderPayload(draft, {
      Id: 1,
      Name: 'Головний склад',
      NetUid: 'storage-1',
    })

    expect(payload.Comment).toBe('Планове списання')
    expect(payload.DepreciatedConsumableOrderItems?.[0]?.TotalPrice).toBe(200)
    expect(payload.DepreciatedConsumableOrderItems?.[0]?.PaymentCostMovementOperation).toEqual({
      Id: 301,
      NetUid: 'op-301',
      PaymentCostMovement: {
        Id: 42,
        NetUid: 'mov-42',
        OperationName: 'Госпвитрати',
      },
    })
  })

  it('rejects write-off quantities exceeding available stock while permitting initial edit quantity', () => {
    const t = (value: string) => value
    const baseDraft: DeprecatedConsumableOrder = {
      DepreciatedConsumableOrderItems: [
        {
          ConsumablesOrderItem: {
            ConsumableProduct: { Id: 10, Name: 'Папір', NetUid: 'prod-10' },
            Qty: 5,
          },
          NetUid: 'dep-item-1',
          PaymentCostMovementOperation: {
            PaymentCostMovement: { Id: 1, OperationName: 'Госпвитрати' },
          },
          Qty: 6,
        },
      ],
      DepreciatedTo: { Id: 7, LastName: 'Коваленко', NetUid: 'user-7' },
    }

    expect(validateDeprecatedConsumableOrderDraft(baseDraft, t)).toBe(
      'Кількість списання перевищує доступний залишок',
    )
    expect(
      validateDeprecatedConsumableOrderDraft(baseDraft, t, new Map([['dep-item-1', 6]])),
    ).toBeNull()
  })

  it('allows selecting distinct invoice batches of the same consumable product', () => {
    const product = { Id: 10, Name: 'Маркер', NetUid: 'prod-10' }
    const firstBatch: ConsumablesOrderItem = {
      ConsumableProduct: product,
      Id: 101,
      NetUid: 'batch-101',
      Qty: 3,
    }
    const secondBatch: ConsumablesOrderItem = {
      ConsumableProduct: product,
      Id: 102,
      NetUid: 'batch-102',
      Qty: 5,
    }

    const order: Pick<DeprecatedConsumableOrder, 'DepreciatedConsumableOrderItems'> = {
      DepreciatedConsumableOrderItems: [
        {
          ConsumablesOrderItem: firstBatch,
          Qty: 3,
        },
      ],
    }

    expect(hasDeprecatedConsumableOrderItem(order, firstBatch)).toBe(true)
    expect(hasDeprecatedConsumableOrderItem(order, secondBatch)).toBe(false)
  })
})
