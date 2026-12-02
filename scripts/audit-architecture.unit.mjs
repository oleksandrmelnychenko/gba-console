import assert from 'node:assert/strict'
import test from 'node:test'
import {
  auditSourceText,
  extractLazyImportTargets,
  findCrossFeaturePageImportViolation,
  isRegistryRouteUnsynced,
} from './audit-architecture.mjs'

test('cross-feature page imports are flagged only across different features', () => {
  assert.equal(
    findCrossFeaturePageImportViolation(
      'src/features/payment-online-shop/pages/PaymentOnlineShopPage.tsx',
      '../../income-cashflows/pages/IncomeCashflowShopFormPage',
    ),
    'src/features/payment-online-shop/pages/PaymentOnlineShopPage.tsx -> src/features/income-cashflows/pages/IncomeCashflowShopFormPage',
  )
  assert.equal(
    findCrossFeaturePageImportViolation(
      'src/features/payment-online-shop/pages/PaymentOnlineShopPage.tsx',
      '../../income-cashflows/components/IncomeCashflowShopDrawer',
    ),
    null,
  )
  assert.equal(
    findCrossFeaturePageImportViolation(
      'src/features/resales/pages/ResaleDetailPage.tsx',
      './ResalesPage',
    ),
    null,
  )
  assert.equal(
    findCrossFeaturePageImportViolation(
      'src/features/sales-online-shop/pages/SalesOnlineShopPage.tsx',
      '../../sales-ukraine/pages/sales-grid.css',
    ),
    null,
  )
})

test('auditSourceText detects unguarded Tabs roots and inline DataTable defaultLayout', () => {
  const bad = auditSourceText(
    'src/features/demo/pages/DemoPage.tsx',
    `
      import { FooPage } from '../../other/pages/FooPage'
      export function DemoPage() {
        return (
          <>
            <Tabs value="a">
              <Tabs.List><Tabs.Tab value="a">A</Tabs.Tab></Tabs.List>
              <Tabs.Panel value="a">Panel</Tabs.Panel>
            </Tabs>
            <DataTable columns={[]} data={[]} defaultLayout={{ density: 'compact' }} />
          </>
        )
      }
    `,
  )

  assert.equal(bad.crossFeaturePageImports.length, 1)
  assert.deepEqual(bad.unguardedTabs, ['src/features/demo/pages/DemoPage.tsx:6'])
  assert.deepEqual(bad.inlineDefaultLayout, ['src/features/demo/pages/DemoPage.tsx:10'])

  const good = auditSourceText(
    'src/features/demo/pages/DemoPage.tsx',
    `
      import type { FooProps } from '../../other/pages/FooPage'
      import '../../other/pages/foo.css'
      const LazyBar = lazy(() => import('../../other/pages/BarPage'))
      const LAYOUT = { density: 'compact' }
      export function DemoPage() {
        return (
          <Tabs keepMounted={false} value="a">
            <Tabs.List><Tabs.Tab value="a">A</Tabs.Tab></Tabs.List>
            <DataTable columns={[]} data={[]} defaultLayout={LAYOUT} />
          </Tabs>
        )
      }
    `,
  )

  assert.deepEqual(good.crossFeaturePageImports, [])
  assert.deepEqual(good.unguardedTabs, [])
  assert.deepEqual(good.inlineDefaultLayout, [])
})

test('registry URL sync and lazy import inspection validate route compliance', () => {
  const lazyImports = extractLazyImportTargets(`
    export const A = lazy(() => import('../../features/a/pages/APage'))
    export const B = lazy(() => import('../../features/b/pages/BPage'))
  `)
  assert.deepEqual(lazyImports, ['../../features/a/pages/APage', '../../features/b/pages/BPage'])

  assert.equal(
    isRegistryRouteUnsynced('src/features/a/pages/APage.tsx', '<div><Paginator /></div>'),
    true,
  )
  assert.equal(
    isRegistryRouteUnsynced('src/features/a/pages/APage.tsx', 'useUrlQuerySync({}); <Paginator />'),
    false,
  )
  assert.equal(
    isRegistryRouteUnsynced('src/features/reports/pages/ReportsStocksPage.tsx', '<SegmentedControl />'),
    false,
  )
})
