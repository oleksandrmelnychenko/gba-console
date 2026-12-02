import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cwd } from 'node:process'
import postcss, { type AtRule, type Declaration, type Root, type Rule } from 'postcss'
import { describe, expect, it } from 'vitest'

const filterBarCss = readFileSync(join(cwd(), 'src/shared/ui/filter-bar.css'), 'utf8')
const consoleTablePageCss = readFileSync(join(cwd(), 'src/shared/ui/console-table-page.css'), 'utf8')
const clientsPageCss = readFileSync(join(cwd(), 'src/features/clients/pages/clients-page.css'), 'utf8')
const clientsPageSource = readFileSync(join(cwd(), 'src/features/clients/pages/ClientsPage.tsx'), 'utf8')
const featureStyles = readCssFiles(join(cwd(), 'src/features'))

const BAR_CLASS_PATTERN = /^(?:app-filter-bar|sales-filter-bar|console-table-command-bar|[\w-]+-filter-bar|[\w-]+-command-bar|assort-filter)$/
const FILTER_ROW_CLASS_PATTERN = /(?:filter-content|filter-form|filter-row)$/
const FIELD_GEOMETRY_SELECTOR_PATTERN = /mantine-(?:Input-wrapper|Input-input|InputWrapper-label|Select-input|TextInput-input)/
// Literal copies of the shared toolbar geometry (docs/ui-spacing-grid.md): label 16, gap 4, control 32.
const CANONICAL_GEOMETRY_LITERALS = new Set(['4px', '16px', '32px'])
const SHARED_BAR_SCOPE = ':is(.app-filter-bar, .sales-filter-bar, .console-table-command-bar)'
const CANONICAL_BAR_BLOCK_PADDING = '8px'
const VERTICAL_GEOMETRY_PROPERTIES = new Set([
  'height',
  'max-height',
  'min-height',
  'padding-block',
  'padding-block-end',
  'padding-block-start',
  'padding-bottom',
  'padding-top',
])

describe('filter-bar CSS contract', () => {
  const root = postcss.parse(filterBarCss)

  it('owns the canonical token-derived bar geometry and wraps instead of clipping', () => {
    const tokenRule = findRule(root, '--app-filter-bar-height', ':root')
    const barRule = findRule(root, 'min-height', '.app-filter-bar', '.sales-filter-bar', '.console-table-command-bar')
    const stackedBarRule = findRule(root, 'flex-direction', '.app-filter-bar.app-filter-bar--stacked')
    const labelFreeBarRule = findRule(
      root,
      'min-height',
      `${SHARED_BAR_SCOPE}:not(:has(.mantine-InputWrapper-label, .app-filter-label, .sales-filter-label))`,
    )
    const unlabelledAppBarRule = findRule(
      root,
      'min-height',
      '.app-filter-bar:not(.is-labelled):not(:has(.app-filter-label, .sales-filter-label))',
    )
    const compactBarRule = findRule(root, 'min-height', '.app-filter-bar.app-filter-bar--compact')

    // 8px padding × 2 + label + gap + control + 1px bottom border = 69px.
    expect(declarations(tokenRule)['--app-filter-bar-height'].replace(/\s+/g, ' ')).toBe(
      'calc( 2 * var(--app-space-2, 8px) + var(--app-filter-label-height) + var(--app-filter-label-gap) + var(--app-filter-control-height) + 1px )',
    )
    expect(declarations(tokenRule)).toMatchObject({
      '--app-filter-control-height': 'var(--app-control-height, 32px)',
      '--app-filter-label-gap': 'var(--app-space-1, 4px)',
      '--app-filter-label-height': '16px',
    })
    expect(declarations(barRule)).toMatchObject({
      'align-items': 'end',
      'box-sizing': 'border-box',
      display: 'flex',
      flex: '0 0 auto',
      'flex-wrap': 'wrap',
      gap: '8px',
      'min-height': 'var(--app-filter-bar-height)',
      'min-width': '0',
      padding: '8px',
    })
    expect(declarations(stackedBarRule)).toMatchObject({
      display: 'flex',
      'flex-direction': 'column',
      'flex-wrap': 'nowrap',
    })
    expect(declarations(labelFreeBarRule)).toMatchObject({
      'min-height': 'calc(2 * var(--app-space-2) + var(--app-control-height) + 1px)',
    })
    expect(declarations(unlabelledAppBarRule)).toMatchObject({
      'min-height': 'calc(2 * var(--app-space-2) + var(--app-control-height) + 1px)',
    })
    expect(declarations(compactBarRule)).toMatchObject({
      'min-height': 'calc(2 * var(--app-space-2) + var(--app-control-height))',
    })
  })

  it('uses the same label and control slots for Mantine and compound fields', () => {
    const labelRule = findRule(
      root,
      'margin-bottom',
      '.app-filter-bar .mantine-InputWrapper-label',
      '.sales-filter-bar .mantine-InputWrapper-label',
      '.console-table-command-bar .mantine-InputWrapper-label',
    )
    const fieldRule = findRule(
      root,
      'grid-template-rows',
      '.app-filter-bar .app-filter-field',
      '.sales-filter-bar .app-filter-field',
      '.console-table-command-bar .app-filter-field',
    )
    const inputRule = findRule(
      root,
      'height',
      '.app-filter-bar .mantine-Input-input',
      '.sales-filter-bar .mantine-Input-input',
      '.console-table-command-bar .mantine-Input-input',
    )
    const scrollableRowRule = findRule(
      root,
      'padding-bottom',
      '.app-filter-bar .clients-filter-row',
      '.sales-filter-bar .clients-filter-row',
      '.console-table-command-bar .clients-filter-row',
    )

    expect(declarations(labelRule)).toMatchObject({
      display: 'block',
      height: 'var(--app-filter-label-height)',
      'margin-bottom': 'var(--app-filter-label-gap)',
      overflow: 'hidden',
      'text-overflow': 'ellipsis',
      'white-space': 'nowrap',
    })
    expect(declarations(fieldRule)).toMatchObject({
      'grid-template-rows': 'var(--app-filter-label-height) var(--app-filter-control-height)',
      'row-gap': 'var(--app-filter-label-gap)',
    })
    expect(declarations(inputRule)).toMatchObject({
      height: 'var(--app-filter-control-height)',
      'min-height': 'var(--app-filter-control-height)',
    })
    expect(declarations(scrollableRowRule)).toMatchObject({
      'padding-bottom': '0',
    })
  })

  it('keeps DataTable layout controls on the shared filter baseline', () => {
    const actionsRule = findRule(root, 'gap', '.app-filter-actions')
    const slotRule = findRule(root, 'min-height', '.app-filter-table-toolbar-slot')
    const toolbarRule = findRule(root, 'margin', '.app-filter-table-toolbar-slot .data-table-toolbar')

    expect(declarations(actionsRule)).toMatchObject({
      'flex-wrap': 'nowrap',
      gap: '8px',
      'margin-left': 'auto',
    })
    expect(declarations(slotRule)).toMatchObject({
      'align-items': 'center',
      'align-self': 'end',
      display: 'flex',
      'min-height': 'var(--app-filter-control-height)',
    })
    expect(declarations(toolbarRule)).toMatchObject({
      gap: '8px',
      margin: '0',
      'min-height': '0',
    })
  })

  it('owns the exact paired-date geometry and lets it fill stacked or narrow bars', () => {
    const dateRangeRule = findRule(root, 'grid-template-columns', '.app-filter-date-range')
    const stackedDateRangeRule = findRule(root, 'width', '.app-filter-bar--stacked > .app-filter-date-range')
    const narrowDateRangeRule = findRule(root, 'flex', `${SHARED_BAR_SCOPE} .app-filter-date-range`)

    expect(declarations(dateRangeRule)).toMatchObject({
      'align-items': 'end',
      display: 'grid',
      flex: '0 0 312px',
      gap: '8px',
      'grid-template-columns': 'repeat(2, minmax(0, 1fr))',
      'max-width': '100%',
      width: '312px',
    })
    expect(declarations(stackedDateRangeRule)).toMatchObject({
      flex: '0 0 auto',
      width: '100%',
    })
    expect(containerQuery(narrowDateRangeRule)).toBe('registry (max-width: 600px)')
    expect(declarations(narrowDateRangeRule)).toMatchObject({
      flex: '1 1 100%',
      'min-width': '0',
      width: '100%',
    })
  })

  it('keeps vertical bar geometry out of feature styles', () => {
    const conflicts: string[] = []

    Object.entries(featureStyles).forEach(([file, css]) => {
      postcss.parse(css, { from: file }).walkRules((rule) => {
        if (!targetsFilterBar(rule) && !targetsFilterRow(rule)) {
          return
        }

        rule.walkDecls((declaration) => {
          if (changesVerticalGeometry(declaration)) {
            conflicts.push(`${file}:${rule.source?.start?.line ?? 0} ${rule.selector} -> ${declaration.prop}`)
          }
        })
      })
    })

    expect(conflicts).toEqual([])
  })

  it('keeps field geometry tied to the shared tokens', () => {
    const conflicts: string[] = []

    Object.entries(featureStyles).forEach(([file, css]) => {
      postcss.parse(css, { from: file }).walkRules((rule) => {
        const isFilterFieldRule = containsFilterBarClass(rule) && FIELD_GEOMETRY_SELECTOR_PATTERN.test(rule.selector)
        const ownsFilterTokens = targetsFilterBar(rule) || targetsFilterRow(rule)

        rule.walkDecls((declaration) => {
          const redefinesToken = ownsFilterTokens
            && declaration.prop.startsWith('--')
            && CANONICAL_GEOMETRY_LITERALS.has(declaration.value)
          const hardCodesFieldGeometry = isFilterFieldRule
            && ['height', 'margin-bottom', 'max-height', 'min-height', 'row-gap'].includes(declaration.prop)
            && CANONICAL_GEOMETRY_LITERALS.has(declaration.value)

          if (redefinesToken || hardCodesFieldGeometry) {
            conflicts.push(`${file}:${rule.source?.start?.line ?? 0} ${rule.selector} -> ${declaration.prop}:${declaration.value}`)
          }
        })
      })
    })

    expect(conflicts).toEqual([])
  })

  it('keeps horizontally scrollable bars shrinkable inside their cards', () => {
    const conflicts: string[] = []

    Object.entries(featureStyles).forEach(([file, css]) => {
      postcss.parse(css, { from: file }).walkRules((rule) => {
        if (!targetsFilterBar(rule)) {
          return
        }

        const ruleDeclarations = declarations(rule)

        if (ruleDeclarations['overflow-x'] === 'auto' && ruleDeclarations['min-width'] === 'max-content') {
          conflicts.push(`${file}:${rule.source?.start?.line ?? 0} ${rule.selector}`)
        }
      })
    })

    expect(conflicts).toEqual([])
  })

  it('keeps the clients create action visible by wrapping the shared field row', () => {
    const clientsRoot = postcss.parse(clientsPageCss)
    const fieldsRule = findRule(root, 'flex-wrap', `${SHARED_BAR_SCOPE} .app-filter-fields`)
    const clientsBarOverrides: string[] = []

    clientsRoot.walkRules((rule) => {
      if (!rule.selectors.some((selector) => /\.clients-filter-(?:bar|row)$/.test(selector.trim()))) {
        return
      }

      rule.walkDecls((declaration) => {
        const safeOverrides: Record<string, string> = { 'flex-wrap': 'wrap', 'min-width': '0', overflow: 'visible', 'overflow-x': 'visible' }
        if (declaration.prop in safeOverrides && declaration.value !== safeOverrides[declaration.prop]) {
          clientsBarOverrides.push(`${rule.selector} -> ${declaration.prop}:${declaration.value}`)
        }
      })
    })

    expect(clientsPageSource).toContain('className="app-filter-fields clients-filter-row"')
    expect(declarations(fieldsRule)).toMatchObject({
      display: 'flex',
      flex: '1 1 auto',
      'flex-wrap': 'wrap',
      'max-width': '100%',
      'min-width': '0',
      overflow: 'visible',
    })
    expect(clientsBarOverrides).toEqual([])
  })
})

describe('console page shell spacing contract', () => {
  const root = postcss.parse(consoleTablePageCss)

  it('keeps the registry card 4px inside the console frame on every side', () => {
    const pageRule = findRule(root, 'height', '.console-table-page')

    expect(declarations(pageRule)).toMatchObject({
      'box-sizing': 'border-box',
      height: 'calc(100vh - var(--app-shell-header-offset, 88px) - var(--app-shell-footer-offset, 36px) - 12px)',
      'min-height': '0',
      overflow: 'hidden',
      padding: '4px 4px 0',
    })
  })
})

function findRule(root: Root, requiredProperty: string, ...selectors: string[]): Rule {
  let match: Rule | undefined

  root.walkRules((rule) => {
    const hasRequiredProperty = rule.nodes.some(
      (node) => node.type === 'decl' && node.prop === requiredProperty,
    )

    if (hasRequiredProperty && selectors.every((selector) => rule.selectors.includes(selector))) {
      match = rule
    }
  })

  expect(match, `Missing CSS rule for ${selectors.join(', ')} with ${requiredProperty}`).toBeDefined()
  return match as Rule
}

function containerQuery(rule: Rule): string | undefined {
  const parent = rule.parent as AtRule | undefined

  return parent?.type === 'atrule' && parent.name === 'container' ? parent.params : undefined
}

function declarations(rule: Rule): Record<string, string> {
  const result: Record<string, string> = {}

  rule.walkDecls((declaration) => {
    result[declaration.prop] = declaration.value
  })

  return result
}

function changesVerticalGeometry(declaration: Declaration): boolean {
  if (VERTICAL_GEOMETRY_PROPERTIES.has(declaration.prop)) {
    return true
  }

  if (declaration.prop !== 'padding') {
    return false
  }

  const [top, , bottom = top] = declaration.value.trim().split(/\s+/)

  return top !== CANONICAL_BAR_BLOCK_PADDING || bottom !== CANONICAL_BAR_BLOCK_PADDING
}

function targetsFilterBar(rule: Rule): boolean {
  return targetClassNames(rule).some((className) => BAR_CLASS_PATTERN.test(className))
}

function targetsFilterRow(rule: Rule): boolean {
  return targetClassNames(rule).some((className) => FILTER_ROW_CLASS_PATTERN.test(className))
}

function containsFilterBarClass(rule: Rule): boolean {
  return rule.selectors.some((selector) => (
    [...selector.matchAll(/\.([\w-]+)/g)]
      .some((match) => BAR_CLASS_PATTERN.test(match[1]))
  ))
}

function targetClassNames(rule: Rule): string[] {
  return rule.selectors.flatMap((selector) => {
    const targetCompound = selector.trim().split(/[\s>+~]+/).filter(Boolean).at(-1) ?? ''

    return [...targetCompound.matchAll(/\.([\w-]+)/g)].map((match) => match[1])
  })
}

function readCssFiles(directory: string): Record<string, string> {
  const result: Record<string, string> = {}

  readdirSync(directory, { withFileTypes: true }).forEach((entry) => {
    const entryPath = join(directory, entry.name)

    if (entry.isDirectory()) {
      Object.assign(result, readCssFiles(entryPath))
    } else if (entry.name.endsWith('.css')) {
      result[entryPath] = readFileSync(entryPath, 'utf8')
    }
  })

  return result
}
