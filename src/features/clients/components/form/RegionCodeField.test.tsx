import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../../shared/i18n/I18nProvider'
import { theme } from '../../../../shared/theme/theme'
import type { Client, Region } from '../../types'
import { GeneralInfoFields, type ClientFormRole } from './GeneralInfoFields'

const role: ClientFormRole = {
  isBuyer: true,
  isProvider: false,
  isSubClient: false,
}

describe('new client region code', () => {
  it('shows the reserved next code of the region and keeps it editable', () => {
    const region = { Id: 16536, NetUid: '9a1d2c4e-0000-4000-8000-000000000001', Name: 'RI' } as Region
    const client = {
      Region: region,
      RegionCode: { Id: 907051, RegionId: 16536, Value: 'BRI09101' },
    } as Client
    const onRegionCodeFieldChange = vi.fn()

    render(
      <MantineProvider env="test" theme={theme}>
        <I18nProvider>
          <GeneralInfoFields
            client={client}
            countries={[]}
            incoterms={[]}
            packingMarkings={[]}
            packingMarkingPayments={[]}
            regions={[region]}
            role={role}
            onAddDocuments={vi.fn()}
            onChange={vi.fn()}
            onCreateCountry={vi.fn()}
            onCreateIncoterm={vi.fn()}
            onCreateRegion={vi.fn()}
            onRegionChange={vi.fn()}
            onRegionCodeFieldChange={onRegionCodeFieldChange}
            onRemoveDocument={vi.fn()}
            onSaveDocuments={vi.fn()}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    const input = screen.getByLabelText('Код по регіону') as HTMLInputElement
    expect(input.value).toBe('BRI09101')
    expect(input.disabled).toBe(false)

    fireEvent.change(input, { target: { value: 'BRI09002' } })
    expect(onRegionCodeFieldChange).toHaveBeenCalledWith('Value', 'BRI09002')
  })
})
