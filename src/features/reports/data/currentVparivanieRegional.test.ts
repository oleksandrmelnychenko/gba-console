import { expect, it } from 'vitest'
import { currentVparivanieConfigurationError } from './currentVparivanie'
import { currentVparivanieDataset } from './currentVparivanie.test-fixtures'
import { CURRENT_REGIONAL_FILTERS_ERROR, currentVparivanieRegionalAvailable, currentVparivanieRegionalRequest, normalizeCurrentVparivanieRegional } from './currentVparivanieRegional'
import { analysisRequest } from './currentVparivanieAnalysis.test-fixtures'
import { regionalDataset, regionalRequest, regionalResult } from './currentVparivanieRegional.test-fixtures'

it('accepts the normal month and dynamic cohort while preserving exact quantities and parent/region distinction', () => {
  expect(currentVparivanieRegionalAvailable(currentVparivanieDataset)).toBe(false)
  expect(currentVparivanieRegionalAvailable(regionalDataset)).toBe(true)
  const result = normalizeCurrentVparivanieRegional(regionalResult(), regionalRequest())
  expect(result.Rows[0].Cells[0].Quantity).toBe('9007199254740993.00000001')
  expect(result.Rows[0].Cells.map(cell => cell.Column)).toEqual(['Stock', 'Sales', 'CounterpartyTotal', 'CounterpartyRegionCode'])
  expect(result.ProductCount).toBe(1)
})

it('keeps an empty code distinct from its parent and permits a known parent with an unknown regional child', () => {
  const empty = regionalResult(); empty.Rows[0].Cells[3].RegionCode = ''
  expect(normalizeCurrentVparivanieRegional(empty, regionalRequest()).Rows[0].Cells[3].RegionCode).toBe('')
  const unknown = regionalResult(); unknown.Rows[0].Cells[3] = {
    Column: 'CounterpartyUnknown', RegionCode: null, Quantity: null, UnitId: null, FactCount: 3,
  }
  const result = normalizeCurrentVparivanieRegional(unknown, regionalRequest())
  expect(result.Rows[0].Cells[2].Quantity).toBe('9.00000001'); expect(result.Rows[0].Cells[3].Quantity).toBeNull()
})

it.each(['period', 'parent-quantity', 'child-count', 'child-unit', 'missing-total', 'unknown-as-zero', 'duplicate', 'missing-core'])(
  'rejects a result that cannot represent the requested current form: %s', fault => {
  const result = regionalResult()
  if (fault === 'period') result.To = '2026-10-30'
  if (fault === 'parent-quantity') result.Rows[0].Cells[2].Quantity = '9.00000002'
  if (fault === 'child-count') result.Rows[0].Cells[3].FactCount = 2
  if (fault === 'child-unit') result.Rows[0].Cells[3].UnitId = '13'
  if (fault === 'missing-total') result.Rows[0].Cells.splice(2, 1)
  if (fault === 'unknown-as-zero') result.Rows[0].Cells[3] = {
    Column: 'CounterpartyUnknown', RegionCode: null, Quantity: '0', UnitId: '12', FactCount: 3,
  }
  if (fault === 'duplicate') result.Rows[0].Cells.push(result.Rows[0].Cells[3])
  if (fault === 'missing-core') result.Rows[0].Cells.shift()
  expect(() => normalizeCurrentVparivanieRegional(result, regionalRequest())).toThrow('неповну')
})

it('retains complete-empty core zeros without invented facts and allows a complete empty group', () => {
  const result = regionalResult(); result.StockFacts = result.SaleFacts = result.ReturnFacts = result.CounterpartyFacts = 0
  result.Rows[0].Cells = [{ Column: 'Stock', RegionCode: null, Quantity: '0', UnitId: '12', FactCount: 0 },
    { Column: 'Sales', RegionCode: null, Quantity: '0', UnitId: '12', FactCount: 0 }]
  expect(normalizeCurrentVparivanieRegional(result, regionalRequest()).Rows[0].Cells[0].Quantity).toBe('0')
  result.Rows = []; result.ProductCount = 0
  expect(normalizeCurrentVparivanieRegional(result, regionalRequest()).Rows).toEqual([])
})

it('accepts the previous current-stock anchor and refuses an unknown one', () => {
  expect(normalizeCurrentVparivanieRegional({ ...regionalResult(), StockAnchor: 'CurrentRecordedFree' }, regionalRequest()).StockAnchor).toBe('CurrentRecordedFree')
  expect(() => normalizeCurrentVparivanieRegional({ ...regionalResult(), StockAnchor: 'Historical' } as never, regionalRequest())).toThrow()
})

it('passes one chosen manufacturer to the regional form and refuses several', () => {
  const pick = (condition: number, ...ids: number[]) => ({ ...analysisRequest(), selections: [{ IsChecked: true, SelectedField: { Type: 75, Name: 'Виробник' },
    FilterCondition: { Type: condition, Name: String(condition) }, Values: ids.map(Id => ({ Data: { Id: String(Id) }, Name: 'BOSCH', Value: 0 })) }] })
  const one = currentVparivanieRegionalRequest(pick(0, 5501))
  expect(one.error).toBeNull()
  expect(one.request.selections).toMatchObject([{ SelectedField: { Type: 75 }, FilterCondition: { Type: 0 }, Values: [{ Data: { Id: '5501' } }] }])
  expect(currentVparivanieRegionalRequest(pick(2, 5501, 5502)).error).toBe(CURRENT_REGIONAL_FILTERS_ERROR)
})

it('merges same-field OR filters, retains anchored OR filterExpression, and rejects unanchored OR in regional mode', () => {
  const fullDataset = {
    ...regionalDataset,
    currentVparivanie: {
      ...(regionalDataset.currentVparivanie as object),
      FullScopeVersion: 1,
      FullScopeContract: 'OneOurSnapshotCompleteSelectedScope',
      FullScopeMaximumRows: 500000,
      FullScopeMaximumSelectedProducts: 4096,
      FullScopeMaximumColumns: 256,
      FullScopeMaximumAddressedCells: 1000000,
    },
  }

  const sameFieldOr = currentVparivanieRegionalRequest({
    ...analysisRequest(),
    selections: [
      { IsChecked: true, SelectedField: { Type: 1, Name: 'Товар' }, FilterCondition: { Type: 0, Name: 'Рівне' }, Values: [{ Data: { Id: '101' }, Name: 'A', Value: 0 }] },
      { IsChecked: true, SelectedField: { Type: 1, Name: 'Товар' }, FilterCondition: { Type: 0, Name: 'Рівне' }, Values: [{ Data: { Id: '102' }, Name: 'B', Value: 0 }] },
    ],
    filterExpression: { Version: 1, Root: { Kind: 2, Children: [{ Kind: 3, SelectionIndex: 0 }, { Kind: 3, SelectionIndex: 1 }] } },
  })
  expect(sameFieldOr.error).toBeNull()
  expect(sameFieldOr.request.filterExpression).toBeUndefined()
  expect(sameFieldOr.request.selections).toMatchObject([
    { SelectedField: { Type: 1 }, FilterCondition: { Type: 2 }, Values: [{ Data: { Id: '101' } }, { Data: { Id: '102' } }] },
  ])
  expect(currentVparivanieConfigurationError(sameFieldOr.request, fullDataset)).toBeNull()

  const anchoredOr = currentVparivanieRegionalRequest({
    ...analysisRequest(),
    selections: [
      { IsChecked: true, SelectedField: { Type: 1, Name: 'Товар' }, FilterCondition: { Type: 0, Name: 'Рівне' }, Values: [{ Data: { Id: '101' }, Name: 'A', Value: 0 }] },
      { IsChecked: false, SelectedField: { Type: 21, Name: 'Склад' }, FilterCondition: { Type: 0, Name: 'Рівне' }, Values: [] },
      { IsChecked: true, SelectedField: { Type: 4, Name: 'Товарна група' }, FilterCondition: { Type: 6, Name: 'В групі' }, Values: [{ Data: { Id: '20' }, Name: 'Група', Value: 0 }] },
    ],
    filterExpression: { Version: 1, Root: { Kind: 2, Children: [{ Kind: 3, SelectionIndex: 0 }, { Kind: 3, SelectionIndex: 2 }] } },
  })
  expect(anchoredOr.error).toBeNull()
  expect(anchoredOr.request.filterExpression).toEqual({
    Version: 1,
    Root: { Kind: 2, Children: [{ Kind: 3, SelectionIndex: 0 }, { Kind: 3, SelectionIndex: 1 }] },
  })
  expect(currentVparivanieConfigurationError(anchoredOr.request, fullDataset)).toBeNull()

  const unanchoredOr = currentVparivanieRegionalRequest({
    ...analysisRequest(),
    selections: [
      { IsChecked: true, SelectedField: { Type: 1, Name: 'Товар' }, FilterCondition: { Type: 0, Name: 'Рівне' }, Values: [{ Data: { Id: '101' }, Name: 'A', Value: 0 }] },
      { IsChecked: true, SelectedField: { Type: 5, Name: 'Покупець' }, FilterCondition: { Type: 0, Name: 'Рівне' }, Values: [{ Data: { Id: '50' }, Name: 'Клієнт', Value: 0 }] },
    ],
    filterExpression: { Version: 1, Root: { Kind: 2, Children: [{ Kind: 3, SelectionIndex: 0 }, { Kind: 3, SelectionIndex: 1 }] } },
  })
  expect(unanchoredOr.error).toBeNull()
  expect(currentVparivanieConfigurationError(unanchoredOr.request, fullDataset)).toBe(
    'Кожна гілка «АБО» має містити відбір товару або товарної групи.',
  )
})
