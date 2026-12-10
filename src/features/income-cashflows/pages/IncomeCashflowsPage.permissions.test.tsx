import { MantineProvider } from '@mantine/core'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IMPORTED_DOCUMENT_LOCK_REASON } from '../../../shared/accounting/importedDocumentLock'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatLocalDateTime } from '../../../shared/date/dateTime'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import {
  cancelIncomeCashflow,
  getIncomeCashflowByNetId,
  getIncomeCashflowCurrencies,
  getIncomeCashflowOrganizations,
  getIncomeCashflows,
  searchIncomeCashflowRegistryPaymentRegisters,
} from '../api/incomeCashflowsApi'
import { allocationSummary } from '../incomePaymentAllocationTestData'
import { IncomeCashflowsPage } from './IncomeCashflowsPage'

const allowedPermissions = new Set<string>()

vi.mock('../../auth/components/PermissionGate', () => ({
  PermissionGate: ({ children, fallback = null, permissionKey }: {
    children: ReactNode
    fallback?: ReactNode
    permissionKey: string
  }) => allowedPermissions.has(permissionKey) ? children : fallback,
}))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    hasPermission: (permission: string) => allowedPermissions.has(permission),
  }),
}))

vi.mock('../../../shared/ui/data-table/DataTable', () => ({
  DataTable: ({ columns, data, onRowClick, tableId }: {
    columns: Array<{ cell?: (item: never) => ReactNode; id: string }>
    data: never[]
    onRowClick?: (item: never) => void
    tableId: string
  }) => (
    <div data-testid={tableId}>
      {data.map((item, index) => (
        <div key={index}>
          <button disabled={!onRowClick} type="button" onClick={() => onRowClick?.(item)}>
            Відкрити рядок
          </button>
          {columns.map((column) => (
            <span key={column.id}>{column.cell?.(item)}</span>
          ))}
        </div>
      ))}
    </div>
  ),
}))

vi.mock('../api/incomeCashflowsApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../api/incomeCashflowsApi')>(),
  cancelIncomeCashflow: vi.fn(),
  getIncomeCashflowByNetId: vi.fn(),
  getIncomeCashflowClientAgreements: vi.fn(),
  getIncomeCashflowCurrencies: vi.fn(),
  getIncomeCashflowOrganizations: vi.fn(),
  getIncomeCashflows: vi.fn(),
  searchIncomeCashflowClientPayers: vi.fn(),
  searchIncomeCashflowRegistryPaymentRegisters: vi.fn(),
  updateIncomeCashflowClient: vi.fn(),
}))

const pagePermission = PermissionKeys.SystemPages.IncomeCashflows.View
const incomePermissions =
  PermissionKeys.FinancialAdministration.IncomeCashflows

const incomeOrder = {
  Amount: 250,
  AssignedPaymentOrders: [],
  Created: new Date().toISOString(),
  FromDate: new Date().toISOString(),
  IsCanceled: false,
  NetUid: '11111111-1111-4111-8111-111111111111',
  Number: 'IN-1',
  OperationType: 0,
}

function renderPage(initialEntry = '/accounting/income-cashflows') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <MantineProvider>
        <I18nProvider>
          <IncomeCashflowsPage />
        </I18nProvider>
      </MantineProvider>
    </MemoryRouter>,
  )
}

describe('Income cashflows canonical permission guards', () => {
  beforeEach(() => {
    allowedPermissions.clear()
    vi.clearAllMocks()
    vi.mocked(getIncomeCashflowCurrencies).mockResolvedValue([])
    vi.mocked(getIncomeCashflowOrganizations).mockResolvedValue([])
    vi.mocked(searchIncomeCashflowRegistryPaymentRegisters).mockResolvedValue([])
    vi.mocked(getIncomeCashflows).mockResolvedValue([incomeOrder])
    vi.mocked(getIncomeCashflowByNetId).mockResolvedValue(incomeOrder)
    vi.mocked(cancelIncomeCashflow).mockResolvedValue(incomeOrder)
  })

  it('opens the selected registry payment with the allocation totals from its details', async () => {
    allowedPermissions.add(pagePermission)
    allowedPermissions.add(incomePermissions.Order.OpenDetails)
    const listed = {
      ...incomeOrder, Number: 'К0000014603', NetUid: '207b7164-9b09-46d8-bcb0-c8faf281fae3',
      Amount: 15000, Currency: { Code: 'UAH' }, IncomePaymentOrderSales: [], AllocationSummary: null,
      ClientAgreement: { Id: 512781, AgreementId: 512803, Agreement: { Id: 512803, Name: 'Основной договор' } },
    }
    vi.mocked(getIncomeCashflows).mockResolvedValue([listed])
    vi.mocked(getIncomeCashflowByNetId).mockResolvedValue({
      ...listed, ClientAgreement: { ...listed.ClientAgreement, Agreement: null },
      AllocationSummary: { ...allocationSummary(), PaymentAmount: 15000, AllocatedPaymentAmount: 0,
        AllocatedAccountingBaseAmount: 0, UnallocatedPaymentAmount: 15000, Rows: [] },
    })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Відкрити рядок' }))

    const drawer = within(await screen.findByRole('dialog'))
    const residual = await drawer.findByText('Нерозподілено')
    expect(residual.parentElement?.textContent?.replace(/\s/g, '')).toContain('15000,00UAH')
    expect(drawer.getByText('Основной договор')).toBeTruthy()
    expect(drawer.queryByText(/Суми розподілу не підтверджені/)).toBeNull()
    expect(getIncomeCashflowByNetId).toHaveBeenCalledTimes(1)
    expect(getIncomeCashflowByNetId).toHaveBeenCalledWith(listed.NetUid, expect.any(AbortSignal))
  })

  it('keeps the residual unknown when the cash order details have no links or allocation proof', async () => {
    allowedPermissions.add(pagePermission)
    allowedPermissions.add(incomePermissions.Order.OpenDetails)
    const listed = { ...incomeOrder, Number: 'К0000001013', Amount: 5000, Currency: { Code: 'EUR' } }
    vi.mocked(getIncomeCashflows).mockResolvedValue([listed])
    vi.mocked(getIncomeCashflowByNetId).mockResolvedValue({ ...listed, IncomePaymentOrderSales: [], AllocationSummary: null })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Відкрити рядок' }))

    const drawer = within(await screen.findByRole('dialog'))
    expect(await drawer.findByText('Прив’язаних рахунків і продажів немає.')).toBeTruthy()
    expect(drawer.getByText(/Нерозподілений залишок не визначено/)).toBeTruthy()
    expect(drawer.queryByText('Нерозподілено')).toBeNull()
  })

  it('discards a late detail response after closing a focused order and selecting another row', async () => {
    allowedPermissions.add(pagePermission)
    allowedPermissions.add(incomePermissions.Order.OpenDetails)
    const second = { ...incomeOrder, NetUid: '207b7164-9b09-46d8-bcb0-c8faf281fae3', Number: 'К0000014603' }
    let finishFirstRequest!: (order: typeof incomeOrder) => void
    const pending = new Promise<typeof incomeOrder>((resolve) => { finishFirstRequest = resolve })
    vi.mocked(getIncomeCashflows).mockResolvedValue([second])
    vi.mocked(getIncomeCashflowByNetId).mockReturnValueOnce(pending).mockResolvedValueOnce(second)
    renderPage(`/accounting/income-cashflows?orderNetId=${incomeOrder.NetUid}`)

    expect(await screen.findByText('Завантаження деталей прибуткового ордера')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Закрити' }))
    expect(vi.mocked(getIncomeCashflowByNetId).mock.calls[0][1]?.aborted).toBe(true)
    fireEvent.click(await screen.findByRole('button', { name: 'Відкрити рядок' }))
    await act(async () => { finishFirstRequest(incomeOrder) })

    const drawer = within(await screen.findByRole('dialog'))
    expect(await drawer.findByText(second.Number)).toBeTruthy()
    expect(drawer.queryByText(incomeOrder.Number)).toBeNull()
    expect(getIncomeCashflowByNetId).toHaveBeenCalledTimes(2)
  })

  it('shows a detail request failure without displaying amounts from the registry', async () => {
    allowedPermissions.add(pagePermission)
    allowedPermissions.add(incomePermissions.Order.OpenDetails)
    vi.mocked(getIncomeCashflowByNetId).mockRejectedValueOnce(new Error('Помилка завантаження'))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Відкрити рядок' }))

    const drawer = within(await screen.findByRole('dialog'))
    expect(await drawer.findByText('Помилка завантаження')).toBeTruthy()
    expect(drawer.queryByText('Рахунки та продажі')).toBeNull()
  })

  it('does not mount registry resources without page.view', () => {
    renderPage()

    expect(screen.getByText('Немає права переглядати прибуткові ордери')).toBeTruthy()
    expect(getIncomeCashflows).not.toHaveBeenCalled()
    expect(getIncomeCashflowOrganizations).not.toHaveBeenCalled()
  })

  it('keeps create, details, reassign, and cancel controls independent', async () => {
    allowedPermissions.add(pagePermission)
    const pageOnly = renderPage()
    await waitFor(() => expect(getIncomeCashflows).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Новий' })).toBeNull()
    expect((await screen.findByRole('button', { name: 'Відкрити рядок' })).hasAttribute('disabled')).toBe(true)
    expect(screen.queryByLabelText('Деталі')).toBeNull()
    expect(screen.queryByLabelText('Переназначити клієнта')).toBeNull()
    expect(screen.queryByLabelText('Скасувати')).toBeNull()
    pageOnly.unmount()

    allowedPermissions.add(incomePermissions.IncomeOrder.CreateSupplierReturn)
    const createOnly = renderPage()
    expect(await screen.findByRole('button', { name: 'Новий' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Новий' }))
    expect(await screen.findAllByText('Повернення постачальника')).toHaveLength(2)
    expect(screen.queryByRole('menuitem', { name: 'Оплата покупця' })).toBeNull()
    createOnly.unmount()

    allowedPermissions.delete(incomePermissions.IncomeOrder.CreateSupplierReturn)
    allowedPermissions.add(incomePermissions.Order.OpenDetails)
    const detailsOnly = renderPage()
    expect(screen.queryByLabelText('Деталі')).toBeNull()
    const openRow = await screen.findByRole('button', { name: 'Відкрити рядок' })
    expect(openRow.hasAttribute('disabled')).toBe(false)
    fireEvent.click(openRow)
    const details = within(await screen.findByRole('dialog'))
    expect(await details.findByText(incomeOrder.Number)).toBeTruthy()
    expect(details.queryByRole('button', { name: 'Скасувати' })).toBeNull()
    expect(screen.queryByLabelText('Переназначити клієнта')).toBeNull()
    expect(screen.queryByLabelText('Скасувати')).toBeNull()
    detailsOnly.unmount()

    allowedPermissions.delete(incomePermissions.Order.OpenDetails)
    allowedPermissions.add(incomePermissions.Order.ReassignClient)
    const reassignOnly = renderPage()
    expect(await screen.findByLabelText('Переназначити клієнта')).toBeTruthy()
    expect(screen.queryByLabelText('Деталі')).toBeNull()
    expect(screen.queryByLabelText('Скасувати')).toBeNull()
    reassignOnly.unmount()

    allowedPermissions.delete(incomePermissions.Order.ReassignClient)
    allowedPermissions.add(incomePermissions.Order.Cancel)
    renderPage()
    expect(await screen.findByLabelText('Скасувати')).toBeTruthy()
    expect(screen.queryByLabelText('Деталі')).toBeNull()
    expect(screen.queryByLabelText('Переназначити клієнта')).toBeNull()
  })

  it('explains the 1C import lock instead of offering cancel or reassignment', async () => {
    allowedPermissions.add(pagePermission)
    allowedPermissions.add(incomePermissions.Order.OpenDetails)
    allowedPermissions.add(incomePermissions.Order.Cancel)
    allowedPermissions.add(incomePermissions.Order.ReassignClient)
    const locked = { ...incomeOrder, IsImportLocked: true }
    vi.mocked(getIncomeCashflows).mockResolvedValue([locked])
    vi.mocked(getIncomeCashflowByNetId).mockResolvedValue(locked)
    renderPage()

    const cancel = await screen.findByLabelText('Скасувати')
    const reassign = screen.getByLabelText('Переназначити клієнта')
    expect((cancel as HTMLButtonElement).disabled).toBe(true)
    expect((reassign as HTMLButtonElement).disabled).toBe(true)
    expect(cancel.getAttribute('title')).toBe(IMPORTED_DOCUMENT_LOCK_REASON)
    expect(reassign.getAttribute('title')).toBe(IMPORTED_DOCUMENT_LOCK_REASON)
    fireEvent.click(cancel)
    expect(cancelIncomeCashflow).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Відкрити рядок' }))
    const drawer = within(await screen.findByRole('dialog'))
    const detailCancel = await drawer.findByRole('button', { name: 'Скасувати' }) as HTMLButtonElement
    expect(detailCancel.disabled).toBe(true)
    expect(detailCancel.title).toBe(IMPORTED_DOCUMENT_LOCK_REASON)
  })

  it('loads the exact registry with page permission without a foreign payments denial', async () => {
    allowedPermissions.add(pagePermission)
    renderPage()

    await waitFor(() => expect(getIncomeCashflows).toHaveBeenCalled())
    await waitFor(() => {
      expect(searchIncomeCashflowRegistryPaymentRegisters).toHaveBeenCalledWith('')
    })
    expect(screen.queryByText('Недостатньо прав для цієї дії.')).toBeNull()
  })

  it('still surfaces a genuine forbidden response from the income registry', async () => {
    allowedPermissions.add(pagePermission)
    vi.mocked(getIncomeCashflows).mockRejectedValue(
      new Error('Недостатньо прав для цієї дії.'),
    )
    renderPage()

    expect(await screen.findByText('Недостатньо прав для цієї дії.')).toBeTruthy()
  })

  describe('скасування з реєстру та картки прибуткового ордера', () => {
    const active = {
      ...incomeOrder, Number: '00000002196', NetUid: 'd4fe9e63-9eea-4ce2-83e0-5ba17d8e60b4',
      Created: formatLocalDateTime(new Date('2026-12-10T09:41:03.003Z')),
      FromDate: formatLocalDateTime(new Date('2026-12-10T09:40:00Z')),
      Amount: 7000, Currency: { Code: 'UAH' }, IsImportLocked: false,
    }

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
      allowedPermissions.add(pagePermission)
      allowedPermissions.add(incomePermissions.Order.OpenDetails)
      allowedPermissions.add(incomePermissions.Order.Cancel)
      vi.mocked(getIncomeCashflows).mockResolvedValue([active])
      vi.mocked(getIncomeCashflowByNetId).mockResolvedValue(active)
    })

    afterEach(() => vi.useRealTimers())

    it('confirms the opened order by number, sends its NetUid once and reloads the canceled state', async () => {
      const canceled = { ...active, IsCanceled: true }
      vi.mocked(cancelIncomeCashflow).mockImplementationOnce(async () => {
        vi.mocked(getIncomeCashflows).mockResolvedValue([canceled])
        vi.mocked(getIncomeCashflowByNetId).mockResolvedValue(canceled)
        return canceled
      })
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'Відкрити рядок' }))
      const drawer = within(await screen.findByRole('dialog'))
      fireEvent.click(await drawer.findByRole('button', { name: 'Скасувати' }))
      const confirm = within(await screen.findByRole('dialog', { name: 'Скасувати прибутковий ордер' }))
      expect(confirm.getByText(active.Number)).toBeTruthy()
      expect(cancelIncomeCashflow).not.toHaveBeenCalled()
      const submit = confirm.getByRole('button', { name: 'Скасувати' })
      fireEvent.click(submit)
      fireEvent.click(submit)

      const registry = within(screen.getByTestId('income-cashflows'))
      expect(await registry.findByText('Скасовано')).toBeTruthy()
      expect(cancelIncomeCashflow).toHaveBeenCalledTimes(1)
      expect(cancelIncomeCashflow).toHaveBeenCalledWith(active.NetUid)
      expect((registry.getByRole('button', { name: 'Скасувати' }) as HTMLButtonElement).disabled).toBe(true)
      fireEvent.click(registry.getByRole('button', { name: 'Відкрити рядок' }))
      const reopened = within(await screen.findByRole('dialog'))
      expect(await reopened.findByText('Скасовано')).toBeTruthy()
      expect((reopened.getByRole('button', { name: 'Скасувати' }) as HTMLButtonElement).disabled).toBe(true)
    })

    it('uses the Kyiv creation day in the registry and rechecks it when confirming across midnight', async () => {
      vi.setSystemTime(new Date('2026-12-10T21:59:59Z'))
      renderPage()
      const cancel = await screen.findByRole('button', { name: 'Скасувати' }) as HTMLButtonElement
      expect(cancel.disabled).toBe(false)
      fireEvent.click(cancel)
      const confirm = within(await screen.findByRole('dialog'))
      vi.setSystemTime(new Date('2026-12-10T22:00:00Z'))
      fireEvent.click(confirm.getByRole('button', { name: 'Скасувати' }))
      expect(await confirm.findByText('Скасування доступне тільки в день створення')).toBeTruthy()
      expect(cancelIncomeCashflow).not.toHaveBeenCalled()
    })

    it('can confirm a receipt whose UTC midnight is serialized without a timezone', async () => {
      vi.mocked(getIncomeCashflows).mockResolvedValue([{ ...active, Created: '2026-12-10T00:00:00' }])
      vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
      renderPage()
      fireEvent.click(await screen.findByRole('button', { name: 'Скасувати' }))
      const confirm = within(await screen.findByRole('dialog'))
      fireEvent.click(confirm.getByRole('button', { name: 'Скасувати' }))
      expect(cancelIncomeCashflow).toHaveBeenCalledWith(active.NetUid)
    })

    it('shows a server refusal inside the confirmation and clears it when the operator starts again', async () => {
      const message = 'Відміна операції неможлива, вона призведе до мінусового балансу рахунку'
      vi.mocked(cancelIncomeCashflow).mockRejectedValueOnce(new Error(message))
      renderPage()
      const registry = within(screen.getByTestId('income-cashflows'))
      fireEvent.click(await registry.findByRole('button', { name: 'Скасувати' }))
      const confirm = within(await screen.findByRole('dialog'))
      fireEvent.click(confirm.getByRole('button', { name: 'Скасувати' }))
      expect(await confirm.findByText(message)).toBeTruthy()
      expect(registry.queryByText('Скасовано')).toBeNull()
      fireEvent.click(confirm.getByRole('button', { name: 'Ні' }))
      fireEvent.click(registry.getByRole('button', { name: 'Скасувати' }))
      const reopened = within(await screen.findByRole('dialog'))
      expect(reopened.getByText(active.Number)).toBeTruthy()
      expect(reopened.queryByText(message)).toBeNull()
    })
  })

  it('rechecks cancel permission in the final handler', async () => {
    allowedPermissions.add(pagePermission)
    allowedPermissions.add(incomePermissions.Order.Cancel)
    renderPage()

    const cancelButton = await screen.findByLabelText('Скасувати')
    fireEvent.click(cancelButton)
    const confirmButton = within(await screen.findByRole('dialog')).getByRole('button', {
      name: 'Скасувати',
    })
    allowedPermissions.delete(incomePermissions.Order.Cancel)
    fireEvent.click(confirmButton)

    expect(cancelIncomeCashflow).not.toHaveBeenCalled()
  })
})
