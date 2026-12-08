import { MantineProvider } from '@mantine/core'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { PageHeaderActionsProvider, PageSubmenuActionsSlot } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { previewStockReport, searchDatasetReportValues } from '../api/reportsApi'
import { getReportDatasets, getServerReportTemplates, parseReportDatasets } from '../api/reportWorkspaceApi'
import { grossDataset, netDataset } from '../data/reportDatasets.test-fixtures'
import catalogue from '../data/constructorDatasets.dev-fixture.json'
import { customerReturnRequest } from '../data/customerReturnReport'
import { defaultDatasetRequest } from '../data/reportDatasets'
import { changeReportPeriod } from '../testing/reportPeriod'
import { ReportsStocksPage } from './ReportsStocksPage'

vi.mock('../../auth/useAuth', () => ({ useAuth: () => ({ user: null, hasPermission: () => true }) }))
vi.mock('../api/reportsApi', async original => ({ ...await original<typeof import('../api/reportsApi')>(), previewStockReport: vi.fn(), searchDatasetReportValues: vi.fn() }))
vi.mock('../api/reportWorkspaceApi', async original => ({ ...await original<typeof import('../api/reportWorkspaceApi')>(), getReportDatasets: vi.fn(), getServerReportTemplates: vi.fn() }))
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear()
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
  vi.mocked(getReportDatasets).mockResolvedValue([{ ...netDataset, reportProfiles: ['sales', 'grossProfit'], constructorPresentation: { version: 1, fields: ['negativeRed', 'grandTotals'] }, Groupings: grossDataset.Groupings }])
  vi.mocked(getServerReportTemplates).mockResolvedValue([])
  vi.mocked(searchDatasetReportValues).mockResolvedValue([])
  vi.mocked(previewStockReport).mockResolvedValue({ result: { document: {}, raw: {} }, preview: { Version: 1, ResultSha256: 'a'.repeat(64), PresentationOnly: true, Request: null, Page: { Offset: 0, Limit: 50, TotalVisibleRows: 0, ReturnedRows: 0, HasMore: false }, RowSchema: [], ColumnSchema: [], Rows: [], Columns: [], Cells: [] } })
})
afterEach(cleanup)
it('opens the sales constructor from the price comparison shown first in the DEV catalogue', async () => {
  vi.mocked(getReportDatasets).mockResolvedValue(parseReportDatasets(catalogue))
  render(<MantineProvider env="test"><I18nProvider><ReportsStocksPage /></I18nProvider></MantineProvider>)
  await screen.findByRole('region', { name: 'Продажі порівнянням за типами цін' })
  expect(screen.queryByRole('region', { name: 'Звіт по продажам' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Відкрити Звіт по продажам' }))
  const sales = within(await screen.findByRole('region', { name: 'Звіт по продажам' }))
  expect(sales.getByRole('region', { name: 'Групування рядків' })).toBeTruthy()
  expect(sales.getByRole('region', { name: 'Групування колонок' })).toBeTruthy()
  expect(sales.getByText('Кількість продажу')).toBeTruthy()
  expect(previewStockReport).not.toHaveBeenCalled()
})

it('counts down in the sales report result and handles queued and overdue jobs', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'performance', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(new Date('2026-12-08T10:00:00Z'))
  try {
    let finish!: () => void
    const pending = new Promise<void>(resolve => { finish = resolve })
    const completed = vi.mocked(previewStockReport).getMockImplementation()!
    vi.mocked(previewStockReport).mockImplementationOnce(async (...args) => {
      await pending
      return completed(...args)
    })
    render(<MantineProvider env="test"><I18nProvider><ReportsStocksPage /></I18nProvider></MantineProvider>)
    const sales = await screen.findByRole('region', { name: 'Звіт по продажам' })
    changeReportPeriod({ from: '2025-06-01', to: '2026-12-08' })
    fireEvent.click(within(sales).getAllByRole('button', { name: 'Сформувати' })[0])
    const result = within(screen.getByRole('region', { name: 'Результат' }))
    expect(result.getByText('Формуємо «Звіт по продажам» за 01.06.2025 – 08.12.2026')).toBeTruthy()
    const [request, , options] = vi.mocked(previewStockReport).mock.calls[0]
    expect(request).toMatchObject({ dataSource: 2, reportProfile: 'sales', from: '2025-06-01', to: '2026-12-08' })
    expect(result.getByText('Орієнтовно залишилося 30 с')).toBeTruthy()
    act(() => vi.advanceTimersByTime(5000))
    expect(result.getByText('Орієнтовно залишилося 25 с')).toBeTruthy()
    act(() => options!.onProgress!({ state: 'queued', queuePosition: 2, elapsedSeconds: 5 }))
    expect(screen.getByText('Позиція в черзі: 2.')).toBeTruthy()
    expect(result.getByText('Час очікування в черзі поки невідомий.')).toBeTruthy()
    act(() => options!.onProgress!({ state: 'running', queuePosition: 0, elapsedSeconds: 86 }))
    expect(result.getByText('Формування триває довше, ніж зазвичай. Час до завершення поки невідомий.')).toBeTruthy()
    expect(screen.queryByText(/Минуло|86 с/)).toBeNull()
    await act(async () => finish())
    expect(result.queryByRole('progressbar')).toBeNull()
    expect(screen.getByRole('region', { name: 'Результат' }).getAttribute('aria-busy')).toBe('false')
  } finally {
    vi.useRealTimers()
  }
})

it('opens sales and gross-profit profiles, submits one GBA request and preserves the chosen structure when dates change', async () => {
  const { container } = render(<MantineProvider env="test"><I18nProvider><PageHeaderActionsProvider>
    <PageSubmenuActionsSlot /><ReportsStocksPage />
  </PageHeaderActionsProvider></I18nProvider></MantineProvider>)
  const tabs = await screen.findByRole('navigation', { name: 'Звіти' })
  await waitFor(() => expect(within(tabs).getByRole('button', { name: 'Відкрити Звіт по продажам' })).toHaveProperty('ariaCurrent', 'true'))
  await screen.findByRole('region', { name: 'Групування рядків' })
  changeReportPeriod({ from: '2026-10-01', to: '2026-10-27' })
  await act(async () => fireEvent.submit(container.querySelector('form')!))
  await waitFor(() => expect(previewStockReport).toHaveBeenCalledOnce())
  expect(vi.mocked(previewStockReport).mock.calls[0][0]).toMatchObject({ dataSource: 2, reportProfile: 'sales' })
  expect(vi.mocked(previewStockReport).mock.calls[0][0].sorted.Row.map(item => item.type)).toEqual([4, 20])
  expect(vi.mocked(previewStockReport).mock.calls[0][0].sorted.Col.map(item => item.type)).toEqual([19])
  expect(within(screen.getByRole('region', { name: 'Групування рядків' })).getAllByRole('listitem').map(item => item.textContent))
    .toEqual(['ОрганізаціяЕлементи', 'Відповідальний менеджер що перевів в статус накладноїЕлементи'])
  expect(within(screen.getByRole('region', { name: 'Групування колонок' })).getAllByRole('listitem').map(item => item.textContent))
    .toEqual(['Відповідальний менеджер що забив товарЕлементи'])
  const navigation = screen.getByRole('navigation', { name: 'Розділи звітів' })
  fireEvent.click(within(navigation).getByRole('button', { name: 'Продажі' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Валовий прибуток' }))
  const rows = within(screen.getByRole('region', { name: 'Групування рядків' }))
  expect(rows.getByRole('button', { name: 'Організація' })).toBeTruthy()
  expect(rows.getByRole('button', { name: 'По місяцях' })).toBeTruthy()
  expect(within(screen.getByRole('region', { name: 'Групування колонок' })).queryByRole('button', { name: 'По місяцях' })).toBeNull()
  const measurements = screen.getByRole('region', { name: 'Показники' })
  const ratioNames = ['Рентабельність без ПДВ, %', 'Рентабельність з ПДВ, %']
  expect(within(measurements).getAllByRole('checkbox', { name: /^Рентабельність (?:без|з) ПДВ, %$/ })).toHaveLength(2)
  for (const name of ratioNames) {
    const ratio = within(measurements).getByRole('checkbox', { name })
    if (name === ratioNames[0]) { expect(ratio).toHaveProperty('checked', true); continue }
    expect(ratio).toHaveProperty('checked', false)
    fireEvent.click(ratio)
    expect(ratio).toHaveProperty('checked', true)
  }
  expect(within(screen.getByRole('region', { name: 'Групування рядків' })).getByRole('button', { name: 'Товарна група' })).toBeTruthy()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Від’ємне червоним' }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Виводити загальні підсумки' }))
  const rowsBefore = screen.getByRole('region', { name: 'Групування рядків' }).textContent
  changeReportPeriod({ from: '2026-09-01', to: '2026-09-30' })
  expect(screen.getByRole('region', { name: 'Групування рядків' }).textContent).toBe(rowsBefore)
  await act(async () => fireEvent.submit(container.querySelector('form')!))
  await waitFor(() => expect(previewStockReport).toHaveBeenCalledTimes(2))
  expect(vi.mocked(previewStockReport).mock.calls[1][0]).toMatchObject({ dataSource: 2, reportProfile: 'grossProfit', constructorPresentation: { version: 1, negativeRed: false, grandTotals: false }, from: '2026-09-01', to: '2026-09-30' })
  expect(vi.mocked(previewStockReport).mock.calls[1][0].sorted.Row.map(item => item.type)).toEqual([4, 2, 10, 7])
  expect(vi.mocked(previewStockReport).mock.calls[1][0].sorted.Col).toEqual([])
  expect(vi.mocked(previewStockReport).mock.calls[1][0].sorted.Measurements.map(item => item.Type))
    .toEqual(expect.arrayContaining([14, 15]))
})

it('opens a saved gross-profit layout with organization in rows and month in columns', async () => {
  const data = defaultDatasetRequest(netDataset, '2026-11-01', '2026-11-19')
  data.reportProfile = 'grossProfit'
  data.sorted.Row = [{ type: 4, key: 'Organization', label: 'Організація' }]
  data.sorted.Col = [{ type: 2, key: 'Month', label: 'По місяцях' }]
  vi.mocked(getServerReportTemplates).mockResolvedValue([{ Id: crypto.randomUUID(), Revision: 1, Name: 'По місяцях у колонках', Data: data }])
  render(<MantineProvider env="test"><I18nProvider><ReportsStocksPage /></I18nProvider></MantineProvider>)
  await screen.findByRole('button', { name: 'Відкрити Валовий прибуток' })
  fireEvent.click(screen.getByRole('button', { name: 'Шаблони' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Відкрити для редагування: По місяцях у колонках' }))
  const rows = within(screen.getByRole('region', { name: 'Групування рядків' }))
  expect(rows.getByRole('button', { name: 'Організація' })).toBeTruthy()
  expect(rows.queryByRole('button', { name: 'По місяцях' })).toBeNull()
  const columns = within(screen.getByRole('region', { name: 'Групування колонок' }))
  expect(columns.getByRole('button', { name: 'По місяцях' })).toBeTruthy()
})

it('keeps a saved customer-return template filters-only after the workbook marker is cleared', async () => {
  const dataset = { ...netDataset, returnsOnly: true, customerReturnFilters: true,
    FilterExpression: {"Version": 1, "MaximumDepth": 8, "MaximumLeaves": 64, "MaximumNodes": 128, "Operators": [1, 2]},
    Filters: [...netDataset.Filters, { Type: 1, Name: 'Товар' }, { Type: 21, Name: 'Склад' }, { Type: 64, Name: 'Причина' }] }
  const data = customerReturnRequest(defaultDatasetRequest(dataset, '2026-10-01', '2026-10-27'), dataset)
  vi.mocked(getReportDatasets).mockResolvedValue([dataset])
  vi.mocked(getServerReportTemplates).mockResolvedValue([{ Id: crypto.randomUUID(), Revision: 1, Name: 'Мої повернення', Data: data }])
  const { container } = render(<MantineProvider env="test"><I18nProvider><ReportsStocksPage /></I18nProvider></MantineProvider>)
  await screen.findByRole('button', { name: /Відкрити Звіт повернення/ })
  fireEvent.click(screen.getByRole('button', { name: 'Шаблони' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Відкрити для редагування: Мої повернення' }))
  expect(screen.getByText('Період: 01.10.2026 — 27.10.2026')).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Групування рядків' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Налаштувати групи І/АБО' })).toBeNull()
  expect(screen.getByRole('group', { name: 'Фільтри' })).toBeTruthy()
  expect(screen.queryByRole('group', { name: 'Організації' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Додати відбір' })).toBeTruthy()
  changeReportPeriod({ from: '2026-09-01', to: '2026-09-30' })
  expect(screen.getByText('Період: 01.09.2026 — 30.09.2026')).toBeTruthy()
  expect(previewStockReport).not.toHaveBeenCalled()
  await act(async () => fireEvent.submit(container.querySelector('form')!))
  await waitFor(() => expect(previewStockReport).toHaveBeenCalledOnce())
  expect(vi.mocked(previewStockReport).mock.calls[0][0]).toMatchObject({ dataSource: 2, returnsOnly: true, from: '2026-09-01' })
})
