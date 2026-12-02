import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

export const NON_REGISTRY_ROUTE_ALLOWLIST = new Set([
  'src/features/consumable-orders/pages/ConsumableOrderFormPage.tsx',
  'src/features/consumable-orders/pages/ConsumableOrderPayPage.tsx',
  'src/features/consumable-storages/pages/ConsumableStorageFormPage.tsx',
  'src/features/payment-accounts/pages/PaymentAccountFormPage.tsx',
  'src/features/product-delivery-protocols/pages/ProductDeliveryProtocolIncomePage.tsx',
  'src/features/product-delivery-protocols/pages/ProductDeliveryProtocolSpecificationPage.tsx',
  'src/features/reports/pages/ReportsStocksPage.tsx',
  'src/features/resales/pages/ResaleDetailPage.tsx',
  'src/features/sales-preorders/pages/PreordersInterestPage.tsx',
  'src/features/sales-returns/pages/SalesReturnClientPage.tsx',
  'src/features/supplier-organizations/pages/SupplierOrganizationCashFlowPage.tsx',
  'src/features/supply-ukraine-orders/pages/SupplyUkraineDirectOrderCreatePage.tsx',
  'src/features/supply-ukraine-orders/pages/SupplyUkraineDirectOrderDetailPage.tsx',
  'src/features/supply-ukraine-orders/pages/SupplyUkraineDirectOrderInvoicesPage.tsx',
  'src/features/supply-ukraine-orders/pages/SupplyUkraineDirectOrderSpecificationsPage.tsx',
  'src/features/warehouse-ukraine/pages/WarehouseUkraineOrderPlacementsPage.tsx',
])

const REGISTRY_SIGNAL_PATTERN = /ToolbarDateRangeFilter|<Paginator\b|app-filter-bar|<Tabs\b|<SegmentedControl\b|\bsearchValue\b|\bsearchDraft\b|\bfromDate\b|\bdateFrom\b/

function normalizePosix(value) {
  return value.split(path.sep).join('/')
}

export function findCrossFeaturePageImportViolation(file, specifier) {
  const normalizedFile = normalizePosix(file)
  const sourceFeatureMatch = normalizedFile.match(/^src\/features\/([^/]+)\//)
  if (!sourceFeatureMatch || !specifier.startsWith('.') || specifier.endsWith('.css')) {
    return null
  }

  const resolved = normalizePosix(path.normalize(path.join(path.dirname(normalizedFile), specifier)))
  const targetPageMatch = resolved.match(/^src\/features\/([^/]+)\/pages\//)
  if (!targetPageMatch || targetPageMatch[1] === sourceFeatureMatch[1]) {
    return null
  }

  return `${normalizedFile} -> ${resolved}`
}

export function auditSourceText(file, source) {
  const normalizedFile = normalizePosix(file)
  const isTsx = normalizedFile.endsWith('.tsx')
  const tree = ts.createSourceFile(
    normalizedFile,
    source,
    ts.ScriptTarget.Latest,
    true,
    isTsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const crossFeaturePageImports = []
  const unguardedTabs = []
  const inlineDefaultLayout = []

  const getLine = (node) => tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1

  const visit = (node) => {
    if (
      ts.isImportDeclaration(node)
      && !node.importClause?.isTypeOnly
      && node.moduleSpecifier
      && ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const violation = findCrossFeaturePageImportViolation(normalizedFile, node.moduleSpecifier.text)
      if (violation) {
        crossFeaturePageImports.push(`${violation} (line ${getLine(node)})`)
      }
    } else if (
      ts.isExportDeclaration(node)
      && !node.isTypeOnly
      && node.moduleSpecifier
      && ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const violation = findCrossFeaturePageImportViolation(normalizedFile, node.moduleSpecifier.text)
      if (violation) {
        crossFeaturePageImports.push(`${violation} (line ${getLine(node)})`)
      }
    }

    if (isTsx && (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))) {
      const tagName = node.tagName.getText(tree)
      if (tagName === 'Tabs') {
        const hasKeepMounted = node.attributes.properties.some(
          (prop) => ts.isJsxAttribute(prop) && prop.name.getText(tree) === 'keepMounted',
        )
        if (!hasKeepMounted) {
          unguardedTabs.push(`${normalizedFile}:${getLine(node)}`)
        }
      }

      for (const prop of node.attributes.properties) {
        if (
          ts.isJsxAttribute(prop)
          && prop.name.getText(tree) === 'defaultLayout'
          && prop.initializer
          && ts.isJsxExpression(prop.initializer)
          && prop.initializer.expression
          && ts.isObjectLiteralExpression(prop.initializer.expression)
        ) {
          inlineDefaultLayout.push(`${normalizedFile}:${getLine(prop)}`)
        }
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(tree)

  return {
    crossFeaturePageImports,
    unguardedTabs,
    inlineDefaultLayout,
  }
}

export function extractLazyImportTargets(source) {
  const tree = ts.createSourceFile('lazyConsolePages.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const specifiers = []

  const visit = (node) => {
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const firstArg = node.arguments[0]
      if (firstArg && ts.isStringLiteral(firstArg)) {
        specifiers.push(firstArg.text)
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(tree)
  return specifiers
}

export function isRegistryRouteUnsynced(file, source, allowlist = NON_REGISTRY_ROUTE_ALLOWLIST) {
  const normalizedFile = normalizePosix(file)
  if (allowlist.has(normalizedFile)) {
    return false
  }
  const hasUrlSync = source.includes('useUrlQuerySync') || source.includes('useSearchParams')
  if (hasUrlSync) {
    return false
  }
  return REGISTRY_SIGNAL_PATTERN.test(source)
}

export function runArchitectureAudit(rootDir = process.cwd()) {
  const srcRoot = path.join(rootDir, 'src')
  const crossFeaturePageImports = []
  const unguardedTabs = []
  const inlineDefaultLayout = []
  let sourceFilesCount = 0

  for (const relative of fs.readdirSync(srcRoot, { recursive: true }).sort()) {
    if (!/\.(ts|tsx)$/.test(relative) || /\.(test|spec)\./.test(relative) || /fixture/i.test(relative)) {
      continue
    }
    const relFromRoot = normalizePosix(path.join('src', relative))
    const absPath = path.join(rootDir, relFromRoot)
    if (!fs.statSync(absPath).isFile()) {
      continue
    }

    sourceFilesCount += 1
    const result = auditSourceText(relFromRoot, fs.readFileSync(absPath, 'utf8'))
    crossFeaturePageImports.push(...result.crossFeaturePageImports)
    unguardedTabs.push(...result.unguardedTabs)
    inlineDefaultLayout.push(...result.inlineDefaultLayout)
  }

  const lazyBarrelPath = path.join(rootDir, 'src/app/routes/lazyConsolePages.tsx')
  const lazySpecifiers = extractLazyImportTargets(fs.readFileSync(lazyBarrelPath, 'utf8'))
  const routedModules = [...new Set(['../../features/payment-articles/PaymentArticlesPage', ...lazySpecifiers])]
    .map((specifier) => `${normalizePosix(path.normalize(path.join('src/app/routes', specifier)))}.tsx`)
    .sort()

  const unsyncedRegistryRoutes = []
  const missingRoutedModules = []
  let syncedRouteModules = 0

  for (const relModule of routedModules) {
    const absModule = path.join(rootDir, relModule)
    if (!fs.existsSync(absModule)) {
      missingRoutedModules.push(relModule)
      continue
    }
    const source = fs.readFileSync(absModule, 'utf8')
    if (source.includes('useUrlQuerySync') || source.includes('useSearchParams')) {
      syncedRouteModules += 1
    } else if (isRegistryRouteUnsynced(relModule, source)) {
      unsyncedRegistryRoutes.push(relModule)
    }
  }

  return {
    sourceFilesCount,
    routedModulesCount: routedModules.length,
    syncedRouteModules,
    crossFeaturePageImports,
    unguardedTabs,
    inlineDefaultLayout,
    unsyncedRegistryRoutes,
    missingRoutedModules,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const report = runArchitectureAudit()
  const failures = [
    ...report.crossFeaturePageImports,
    ...report.unguardedTabs,
    ...report.inlineDefaultLayout,
    ...report.unsyncedRegistryRoutes,
    ...report.missingRoutedModules,
  ]

  console.log(JSON.stringify(report, null, 2))
  if (failures.length > 0) {
    process.exitCode = 1
  }
}
