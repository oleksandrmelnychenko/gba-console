import { describe, expect, it } from 'vitest'
import { getOrganizationClientAgreementRowId, createAgreement } from '../../organization-clients/utils'
import {
  buildOrganizationPayload,
  buildPricingPayload,
  buildStoragePayload,
  organizationToFormValues,
  pricingToFormValues,
  shouldShowCalculatedPriceOptions,
  storageToFormValues,
} from './clientResourcesHelpers'
import type {
  ClientResourceOrganization,
  ClientResourcePricing,
  ClientResourceStorage,
} from '../types'

describe('clientResourcesHelpers & organization-clients regressions', () => {
  it('preserves organization FKs when reference lookups have not loaded yet, while still allowing explicit clear', () => {
    const organization: ClientResourceOrganization = {
      Currency: { Code: 'UAH', Id: 1, Name: 'Гривня' },
      CurrencyId: 1,
      Id: 7,
      Name: 'ТОВ Контех',
      Storage: { Id: 12, Name: 'Київ ПДВ' },
      StorageId: 12,
      TaxInspection: { Id: 3, InspectionName: 'ДПІ' },
      TaxInspectionId: 3,
      VatRate: { Id: 9, Value: 20 },
      VatRateId: 9,
    }

    const values = organizationToFormValues(organization)
    const preserved = buildOrganizationPayload(organization, values, {
      currencies: [],
      storages: [],
      taxInspections: [],
      vatRates: [],
    })

    expect(preserved.CurrencyId).toBe(1)
    expect(preserved.StorageId).toBe(12)
    expect(preserved.TaxInspectionId).toBe(3)
    expect(preserved.VatRateId).toBe(9)
    expect(preserved.VatRate).toEqual({ Id: 9, Value: 20 })

    const cleared = buildOrganizationPayload(
      organization,
      { ...values, StorageId: '', VatRateId: '' },
      { currencies: [], storages: [], taxInspections: [], vatRates: [] },
    )
    expect(cleared.StorageId).toBeUndefined()
    expect(cleared.VatRateId).toBeUndefined()
  })

  it('preserves storage OrganizationId when organizations lookup has not loaded yet', () => {
    const storage: ClientResourceStorage = {
      Id: 5,
      Name: 'Основний склад',
      Organization: { Id: 2, Name: 'ТОВ АМГ' },
      OrganizationId: 2,
    }

    const payload = buildStoragePayload(storage, storageToFormValues(storage), [])
    expect(payload.OrganizationId).toBe(2)
    expect(payload.Organization).toEqual({ Id: 2, Name: 'ТОВ АМГ' })
  })

  it('keeps calculated pricing BasePricingId and ExtraCharge when PriceTypeId is only on nested PriceType or lookups are loading', () => {
    const pricing: ClientResourcePricing = {
      BasePricing: { Id: 10, Name: 'Базова' },
      BasePricingId: 10,
      Currency: { Code: 'EUR', Id: 2, Name: 'Євро' },
      ExtraCharge: 18,
      Id: 44,
      Name: 'Націнка 18%',
      PriceType: { Id: 6, Name: 'Спеціальна' },
    }

    expect(shouldShowCalculatedPriceOptions({ Id: 6, Name: 'Спеціальна' }, pricing)).toBe(true)
    expect(shouldShowCalculatedPriceOptions(undefined, pricing)).toBe(true)

    const payload = buildPricingPayload(pricing, pricingToFormValues(pricing), {
      basePricings: [],
      currencies: [],
      priceTypes: [],
    })
    expect(payload.ExtraCharge).toBe(18)
    expect(payload.BasePricingId).toBe(10)
    expect(payload.PriceTypeId).toBe(6)
    expect(payload.CurrencyId).toBe(2)
  })

  it('produces distinct row IDs for multiple unsaved organization-client agreements with EMPTY_NET_UID', () => {
    const first = createAgreement({ Code: 'EUR', Id: 2, Name: 'Euro' }, '2026-12-01')
    const second = createAgreement({ Code: 'PLN', Id: 3, Name: 'Zloty' }, '2026-12-01')

    expect(getOrganizationClientAgreementRowId(first, 0)).toBe('unsaved-0')
    expect(getOrganizationClientAgreementRowId(second, 1)).toBe('unsaved-1')
  })
})
