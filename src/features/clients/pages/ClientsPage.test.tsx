import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { theme } from '../../../shared/theme/theme'
import { getClientCommercialStructureForRegistry, getClientsForRegistry } from '../api/clientsApi'
import type { Client, ClientCommercialStructure } from '../types'
import { ClientActionsModal, ClientsPage } from './ClientsPage'

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}))

vi.mock('../api/clientsApi', async (importOriginal) => {
  const original = await importOriginal<typeof import('../api/clientsApi')>()
  return {
    ...original,
    getClientsForRegistry: vi.fn().mockResolvedValue([]),
    getClientCount: vi.fn().mockResolvedValue(0),
    getClientTypes: vi.fn().mockResolvedValue([]),
    getClientFilterItems: vi.fn().mockResolvedValue([]),
    getClientIdentityAttentionBatchForRegistry: vi.fn().mockResolvedValue([]),
    getClientCommercialStructureForRegistry: vi.fn(),
  }
})

const getClientCommercialStructureMock = vi.mocked(getClientCommercialStructureForRegistry)

function renderRegistry() {
  render(
    <MemoryRouter initialEntries={['/clients?roleIds=1']}>
      <MantineProvider env="test" theme={theme}>
        <I18nProvider>
          <Routes>
            <Route path="/clients" element={<ClientsPage />} />
            <Route path="/clients/new/role" element={<p>Створення клієнта</p>} />
          </Routes>
        </I18nProvider>
      </MantineProvider>
    </MemoryRouter>,
  )
}

describe('ClientsPage toolbar', () => {
  it('removes the client tree entry while keeping the registry and new-client action', async () => {
    renderRegistry()
    expect(await screen.findByText('Клієнтів не знайдено')).toBeTruthy()
    expect(getClientsForRegistry).toHaveBeenCalledWith(
      expect.objectContaining({ typeRoleFilter: '1' }),
      expect.any(AbortSignal),
    )
    expect(screen.queryByRole('button', { name: 'Дерево клієнтів' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Новий клієнт' }))
    expect(await screen.findByText('Створення клієнта')).toBeTruthy()
  })
})

describe('ClientsPage folder lists', () => {
  beforeEach(() => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1903)
    return () => width.mockRestore()
  })

  function client(code: string, netUid: string, name: string, children: Client[] = []): Client {
    return {
      NetUid: netUid,
      RegionCode: { Value: code },
      FullName: name,
      SubClients: children.map((child) => ({ SubClient: child })),
    }
  }

  const martyniuk = client('BCE01600', 'bccbafb2-7796-e7df-11ec-53626ca59d2c', 'Чернівці - ФОП Мартинюк Сергій Анатолійович', [
    client('CE01601', '1337e7f4-5aa1-442b-a5d1-e70132d2be24', 'Чернівці - ФОП Мартинюк Сергій Анатолійович'),
    client('CE01603', '6aa7c730-d52a-40f9-a390-6dba33c3d135', 'Чернівці - ФОП Мартинюк Анатолій Петрович'),
  ])
  const strilchuk = client('BCE03700', 'cbb8ea88-dc29-697a-11ee-b54c0c13f188', 'Чернівці - ТОВ Стрільчук Транс', [
    client('BCE03701', '7df434ad-2a32-4e63-9951-b48d41cc3141', 'ТОВАРИСТВО З ОБМЕЖЕНОЮ ВІДПОВІДАЛЬНІСТЮ "СТРІЛЬЧУК ТРАНС"'),
    client('BCE03703', 'd3e07653-9547-4a06-9e12-8c4cab634869', 'ТОВАРИСТВО З ОБМЕЖЕНОЮ ВІДПОВІДАЛЬНІСТЮ "Стрільчук Транс Сервіс"'),
  ])
  const fedorchuk = client('BCE04201', 'e1481383-8e08-4072-9ca1-03bb33733516', 'ФІЗИЧНА ОСОБА-ПІДПРИЄМЕЦЬ ФЕДОРЧУК ДМИТРО ІВАНОВИЧ')

  it('opens each populated folder on the first role-filtered result', async () => {
    vi.mocked(getClientsForRegistry).mockResolvedValueOnce([martyniuk, strilchuk, fedorchuk])
    renderRegistry()

    await screen.findByText('BCE01600')
    for (const [code, children] of [
      ['BCE01600', ['CE01601', 'CE01603']],
      ['BCE03700', ['BCE03701', 'BCE03703']],
    ] as const) {
      const list = within(screen.getByRole('list', { name: `Клієнти папки ${code}` }))
      expect(list.getAllByRole('listitem')).toHaveLength(children.length)
      children.forEach(child => expect(list.getByText(child)).toBeTruthy())
    }
    const leaf = screen.getByRole('row', { name: /BCE04201/ })
    expect(within(leaf).queryByRole('button', { name: /папку клієнтів/ })).toBeNull()
  })

  it('remembers a collapsed folder on refresh while opening newly loaded folders', async () => {
    vi.mocked(getClientsForRegistry)
      .mockResolvedValueOnce([martyniuk])
      .mockResolvedValueOnce([strilchuk, martyniuk])
    renderRegistry()

    fireEvent.click(await screen.findByRole('button', { name: 'Згорнути папку клієнтів' }))
    expect(screen.queryByText('CE01601')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Оновити' }))
    expect(await screen.findByText('BCE03703')).toBeTruthy()
    expect(screen.queryByText('CE01601')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Розгорнути папку клієнтів' }))
    expect(screen.getByText('CE01601')).toBeTruthy()
    expect(screen.getByText('BCE03703')).toBeTruthy()
  })
})

describe('ClientActionsModal', () => {
  it('uses the commercial API card count instead of the direct subclient count', async () => {
    const client = {
      NetUid: '3a0ccabd-a781-45c3-a01c-6b50355c77ff',
      FullName: 'ТОВ МАГРОМ',
      IsActive: true,
      SubClients: [{}, {}, {}],
    } as Client
    getClientCommercialStructureMock.mockResolvedValueOnce({
      CardCount: 6,
    } as ClientCommercialStructure)

    render(
      <MantineProvider env="test" theme={theme}>
        <I18nProvider>
          <ClientActionsModal
            canEditReservationDays={false}
            canOpenCashFlow={false}
            canOpenStructure={true}
            canToggleActive={true}
            canViewClient={true}
            client={client}
            isActiveLoading={false}
            onCashFlow={vi.fn()}
            onClose={vi.fn()}
            onEdit={vi.fn()}
            onReserveDays={vi.fn()}
            onStructure={vi.fn()}
            onSwitchActive={vi.fn()}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(await screen.findByRole('button', { name: 'Структура клієнта (6)' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Структура клієнта (3)' })).toBeNull()
    expect(getClientCommercialStructureMock).toHaveBeenCalledWith(
      client.NetUid,
      expect.any(AbortSignal),
    )
  })

  it('does not offer a manual lifecycle transition for a source-managed card', async () => {
    const client = {
      NetUid: '3a0ccabd-a781-45c3-a01c-6b50355c77ff',
      FullName: 'ТОВ МАГРОМ',
      IsActive: true,
      SourceAmgCode: 0,
    } as Client
    getClientCommercialStructureMock.mockResolvedValueOnce({
      CardCount: 6,
    } as ClientCommercialStructure)

    render(
      <MantineProvider env="test" theme={theme}>
        <I18nProvider>
          <ClientActionsModal
            canEditReservationDays={false}
            canOpenCashFlow={false}
            canOpenStructure={false}
            canToggleActive={true}
            canViewClient={true}
            client={client}
            isActiveLoading={false}
            onCashFlow={vi.fn()}
            onClose={vi.fn()}
            onEdit={vi.fn()}
            onReserveDays={vi.fn()}
            onStructure={vi.fn()}
            onSwitchActive={vi.fn()}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.queryByRole('button', { name: 'Позначити неактивним' })).toBeNull()
    expect(screen.queryByText('Статус керується синхронізацією з 1С')).toBeNull()
  })

  it('does not load or expose independent actions when their permissions are absent', () => {
    const client = {
      NetUid: '3a0ccabd-a781-45c3-a01c-6b50355c77ff',
      FullName: 'ТОВ МАГРОМ',
      IsActive: true,
    } as Client
    getClientCommercialStructureMock.mockClear()

    render(
      <MantineProvider env="test" theme={theme}>
        <I18nProvider>
          <ClientActionsModal
            canEditReservationDays={false}
            canOpenCashFlow={false}
            canOpenStructure={false}
            canToggleActive={false}
            canViewClient={true}
            client={client}
            isActiveLoading={false}
            onCashFlow={vi.fn()}
            onClose={vi.fn()}
            onEdit={vi.fn()}
            onReserveDays={vi.fn()}
            onStructure={vi.fn()}
            onSwitchActive={vi.fn()}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.getByRole('button', { name: 'Відкрити картку' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Структура клієнта/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Дні резерву' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Позначити неактивним' })).toBeNull()
    expect(getClientCommercialStructureMock).not.toHaveBeenCalled()
  })
})
