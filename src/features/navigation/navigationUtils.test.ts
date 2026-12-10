import { describe, expect, it } from 'vitest'
import {
  findNavigationMatch,
  getNavigationNodePath,
  isNavigationPathAllowed,
  isNavigationNodeActive,
  isNavigationNodeRouteTarget,
  normalizeNavigation,
} from './navigationUtils'
import type { NavigationModule, NavigationNode } from './types'

describe('normalizeNavigation', () => {
  it('adds the vehicle registry only to the administration module when permitted', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Адміністрування',
        Children: [
          {
            Id: 11,
            Module: 'Користувачі',
            Route: '/users',
          },
        ],
      },
      {
        Id: 2,
        Module: 'Продажі',
        Children: [
          {
            Id: 21,
            Module: 'Продажі',
            Route: '/sales/ukraine/all',
          },
        ],
      },
    ]

    const normalized = normalizeNavigation(modules, { includeVehicleRegistry: true })
    const administration = normalized.find((module) => module.Module === 'Адміністрування')
    const sales = normalized.find((module) => module.Module === 'Продажі')

    expect(administration?.Children.map((node) => node.Route)).toContain('/administration/vehicle-registry')
    expect(sales?.Children.map((node) => node.Route)).not.toContain('/administration/vehicle-registry')
  })

  it('removes vehicle registry navigation when the canonical page permission is absent', () => {
    const [administration] = normalizeNavigation([
      {
        Id: 1,
        Module: 'Адміністрування',
        Children: [
          {
            Id: 11,
            Module: 'Користувачі',
            Route: '/users',
          },
          {
            Id: 12,
            Module: 'Реєстр автомобілів',
            Route: '/administration/vehicle-registry',
          },
        ],
      },
    ])

    expect(administration.Children.map((node) => node.Route)).toEqual(['/users'])
  })

  it('removes disabled API navigation entries', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Меню',
        Children: [
          {
            Id: 11,
            Module: 'Активний розділ',
            Route: '/active',
          },
          {
            Id: 12,
            NetUid: 'd27584ab-ac29-4994-b1d1-016af5f073b1',
            Module: 'Вилучений розділ',
            Route: '/removed',
            Children: [
              {
                Id: 121,
                Module: 'Вкладений розділ',
                Route: '/removed/new',
              },
            ],
          },
        ],
      },
    ]

    const [ordersModule] = normalizeNavigation(modules)

    expect(ordersModule.Children.map((node) => node.Module)).toEqual(['Активний розділ'])
  })

  it('removes unsupported marketplace and Poland navigation entries from API menu', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Продажі',
        Children: [
          {
            Id: 11,
            Module: 'Продажі Україна',
            Route: '/sales/ukraine/all',
          },
          {
            Id: 12,
            Module: 'Allegro',
            Route: '/sales/allegro',
          },
          {
            Id: 13,
            Module: 'Продажі Польща',
            Route: '/sales/poland/all',
          },
        ],
      },
      {
        Id: 2,
        Module: 'Постачання',
        Children: [
          {
            Id: 21,
            Module: 'Замовлення',
            Route: '/orders/poland/all',
          },
        ],
      },
    ]

    const normalizedModules = normalizeNavigation(modules)

    expect(normalizedModules.map((module) => module.Module)).toEqual(['Продажі'])
    expect(normalizedModules[0].Children.map((node) => node.Module)).toEqual(['Продажі Україна'])
  })

  it('removes inactive tax-free and SAD export workflow entries from orders menu', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Замовлення',
        Children: [
          {
            Id: 11,
            Module: 'Акти звірки',
            Route: '/ukraine/act/reconcoliation',
          },
          {
            Id: 12,
            Module: 'Пак лісти',
            Route: '/tax-free/pack-list/all',
          },
          {
            Id: 13,
            Module: 'Перевізники',
            Route: '/tax-free/carriers/all',
          },
          {
            Id: 14,
            Module: 'Tax-Free',
            Route: '/tax-free/all',
          },
          {
            Id: 15,
            Module: 'Експорт',
            Route: '/sad/all',
          },
        ],
      },
    ]

    const [ordersModule] = normalizeNavigation(modules)

    expect(ordersModule.Children.map((node) => node.Module)).toEqual(['Акти звірки'])
  })
})

describe('getNavigationNodePath', () => {
  it('preserves query and hash when normalizing navigation targets', () => {
    const node: NavigationNode = {
      Id: 1,
      Module: 'Доступні платежі',
      Route: 'accounting/available-payments/?type=2&operationType=4#pending',
    }

    expect(getNavigationNodePath(node)).toBe('/accounting/available-payments?type=2&operationType=4#pending')
  })

  it('preserves hash-only navigation targets', () => {
    const node: NavigationNode = {
      Id: 1,
      Module: 'Панель',
      Route: '/dashboard/#rates',
    }

    expect(getNavigationNodePath(node)).toBe('/dashboard#rates')
  })
})

describe('isNavigationNodeActive', () => {
  it('matches backend routes by pathname without treating query or hash as route segments', () => {
    const node: NavigationNode = {
      Id: 1,
      Module: 'Доступні платежі',
      Route: '/accounting/available-payments?type=2&operationType=4#pending',
    }

    expect(isNavigationNodeActive(node, '/accounting/available-payments')).toBe(true)
    expect(isNavigationNodeActive(node, '/accounting/available-payments?type=3#other')).toBe(true)
  })
})

describe('isNavigationNodeRouteTarget', () => {
  it('matches exact navigation targets while ignoring query and hash', () => {
    const node: NavigationNode = {
      Id: 1,
      Module: 'Доступні платежі',
      Route: '/accounting/available-payments?type=2&operationType=4#pending',
    }

    expect(isNavigationNodeRouteTarget(node, '/accounting/available-payments')).toBe(true)
    expect(isNavigationNodeRouteTarget(node, '/accounting/available-payments?type=3#other')).toBe(true)
  })

  it('does not treat parent navigation nodes as exact fallback targets', () => {
    const node: NavigationNode = {
      Id: 1,
      Module: 'Клієнти',
      Route: '/clients',
    }

    expect(isNavigationNodeRouteTarget(node, '/clients/missing')).toBe(false)
  })

  it('does not treat empty routes as exact fallback targets', () => {
    const node: NavigationNode = {
      Id: 1,
      Module: 'Без маршруту',
      Route: '',
    }

    expect(isNavigationNodeRouteTarget(node, '/dashboard')).toBe(false)
    expect(isNavigationNodeActive(node, '/dashboard')).toBe(false)
  })
})

describe('findNavigationMatch', () => {
  it('keeps the clicked module when two modules hold a node with the same route', () => {
    const modules: NavigationModule[] = [
      {
        Id: 16,
        NetUid: 'payments',
        Module: 'Платежі',
        Children: [{ Id: 45, NetUid: 'payments-accounts', Module: 'Рахунки', Route: '/accounting/payment-accounts' }],
      },
      {
        Id: 26,
        NetUid: 'accounting',
        Module: 'Облік',
        Children: [
          { Id: 43, NetUid: 'income', Module: 'Прибуткові статті', Route: '/accounting/income-cashflows' },
          { Id: 70134, NetUid: 'accounting-accounts', Module: 'Рахунки', Route: '/accounting/payment-accounts' },
        ],
      },
    ]

    expect(findNavigationMatch(modules, '/accounting/payment-accounts')?.module.Module).toBe('Платежі')
    expect(findNavigationMatch(modules, '/accounting/payment-accounts', 'payments')?.node.Id).toBe(45)

    const accountingMatch = findNavigationMatch(modules, '/accounting/payment-accounts', 'accounting')
    expect(accountingMatch?.module.Module).toBe('Облік')
    expect(accountingMatch?.node.Id).toBe(70134)

    expect(findNavigationMatch(modules, '/accounting/income-cashflows', 'payments')?.module.Module).toBe('Облік')
  })

  it('finds backend navigation nodes whose routes include query parameters', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Меню',
        Children: [
          {
            Id: 11,
            Module: 'Доступні платежі',
            Route: '/accounting/available-payments?type=2&operationType=4',
          },
        ],
      },
    ]

    expect(findNavigationMatch(modules, '/accounting/available-payments')?.node.Module).toBe('Доступні платежі')
  })

  it('finds nested backend navigation nodes recursively', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Меню',
        Children: [
          {
            Id: 11,
            Module: 'Батьківський розділ',
            Route: '/accounting',
            Children: [
              {
                Id: 111,
                Module: 'Каси',
                Route: '/accounting/payment-accounts',
              },
            ],
          },
        ],
      },
    ]

    expect(findNavigationMatch(modules, '/accounting/payment-accounts/edit/1')?.node.Module).toBe('Каси')
  })

  it('prefers an exact route in another module over an earlier wildcard route', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Товари',
        Children: [
          {
            Id: 11,
            Module: 'Весь асортимент',
            Route: '/products/all',
          },
        ],
      },
      {
        Id: 2,
        Module: 'Складський облік',
        Children: [
          {
            Id: 21,
            Module: 'Документи приходу',
            Route: '/products/income/documents',
          },
          {
            Id: 22,
            Module: 'Складські позиції',
            Route: '/products/storages',
          },
        ],
      },
    ]

    expect(findNavigationMatch(modules, '/products/storages')).toMatchObject({
      module: { Module: 'Складський облік' },
      node: { Module: 'Складські позиції' },
    })
    expect(findNavigationMatch(modules, '/products/income/documents')).toMatchObject({
      module: { Module: 'Складський облік' },
      node: { Module: 'Документи приходу' },
    })
  })
})

describe('isNavigationPathAllowed', () => {
  it('allows dashboard and descendants of allowed menu nodes', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Меню',
        Children: [
          {
            Id: 11,
            Module: 'Клієнти',
            Route: '/clients',
          },
        ],
      },
    ]

    expect(isNavigationPathAllowed(modules, '/')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/dashboard')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/clients/edit/client-1')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/users')).toBe(false)
  })

  it('does not reuse loose active-menu wildcards for access control', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Меню',
        Children: [
          {
            Id: 11,
            Module: 'Новий користувач',
            Route: '/users/new',
          },
          {
            Id: 12,
            Module: 'Продажі Україна',
            Route: '/sales/ukraine/all',
          },
        ],
      },
    ]

    expect(findNavigationMatch(modules, '/users/edit/user-1')?.node.Module).toBe('Новий користувач')
    expect(isNavigationPathAllowed(modules, '/users/edit/user-1')).toBe(false)
    expect(isNavigationPathAllowed(modules, '/users/new')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/users/new/details')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/sales/ukraine/debtors')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/sales/ukraine/all/returns/new')).toBe(true)
  })

  it('allows explicit migrated sibling routes for known menu roots', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Меню',
        Children: [
          {
            Id: 11,
            Module: 'Замовлення на Україну',
            Route: '/orders/ukraine/all',
          },
          {
            Id: 12,
            Module: 'Продажі Україна',
            Route: '/sales/ukraine/all',
          },
        ],
      },
    ]

    expect(isNavigationPathAllowed(modules, '/orders/ukraine/view/order-1')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/orders/ukraine/protocols/order-1')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/orders/develop/all/edit/order-1/specifications')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/sales/ukraine/offers')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/resales/new')).toBe(true)
    // The report screens have their own menu nodes now, so the sales node no longer
    // has to stand in for them.
    expect(isNavigationPathAllowed(modules, '/reports/sale')).toBe(false)
    expect(isNavigationPathAllowed(modules, '/accounting/payment-accounts')).toBe(false)
  })

  it('resolves the plural sale-report URL from the report menu node', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Продажі',
        Children: [
          {
            Id: 11,
            Module: 'Перегляд звіту з файлу',
            Route: '/reports/sale',
          },
        ],
      },
    ]

    expect(isNavigationPathAllowed(modules, '/reports/sale')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/reports/sales')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/reports/stocks')).toBe(false)
  })

  it('allows accounting compatibility and create routes for known menu roots', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Бухгалтерія',
        Children: [
          {
            Id: 11,
            Module: 'Наявні платежі',
            Route: '/accounting/available-payments',
          },
          {
            Id: 12,
            Module: 'Прихід коштів',
            Route: '/accounting/income-cashflows',
          },
          {
            Id: 13,
            Module: 'Рух коштів',
            Route: '/accounting/outgoing-cashflow',
          },
        ],
      },
    ]

    expect(isNavigationPathAllowed(modules, '/payments/available')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/accounting/income-cashflows/new/shop')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/accounting/outgoing-cashflow/new/group')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/accounting/outgoing-cashflow/new/client-return')).toBe(false)
    expect(isNavigationPathAllowed(modules, '/accounting/outgoing-cashflow/new/payment-tasks')).toBe(false)
    expect(isNavigationPathAllowed(modules, '/accounting/outgoing-cashflow/new/supplier')).toBe(false)
    expect(isNavigationPathAllowed(modules, '/accounting/outgoing-cashflow/order-1/advanced-report/view')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/accounting/payment-accounts/new')).toBe(false)
  })

  it('grants both article directories from the merged articles menu node', () => {
    // Both directories share one screen under a single menu node, so the node must
    // cover the sibling list and its forms too.
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Бухгалтерія',
        Children: [
          {
            Id: 11,
            Module: 'Статті витрат і руху коштів',
            Route: '/accounting/payment-cashflow-articles',
          },
        ],
      },
    ]

    for (const path of [
      '/accounting/payment-cashflow-articles',
      '/accounting/payment-cashflow-articles/new',
      '/accounting/payment-cashflow-articles/edit/cashflow-1',
      '/accounting/payment-expense-articles',
      '/accounting/payment-expense-articles/new',
      '/accounting/payment-expense-articles/edit/expense-1',
    ]) {
      expect(isNavigationPathAllowed(modules, path)).toBe(true)
    }

    expect(isNavigationPathAllowed(modules, '/accounting/payment-accounts')).toBe(false)
  })

  it('allows opening advance-report details from the advanced reports menu root', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Бухгалтерія',
        Children: [
          {
            Id: 11,
            Module: 'Авансові звіти',
            Route: '/accounting/advanced-reports',
          },
        ],
      },
    ]

    expect(isNavigationPathAllowed(modules, '/accounting/outgoing-cashflow/order-1/advanced-report/view')).toBe(true)
    expect(isNavigationPathAllowed(modules, '/accounting/outgoing-cashflow/new/simple')).toBe(false)
  })

  it('allows available-payments menu nodes to open the accounting canonical route', () => {
    const modules: NavigationModule[] = [
      {
        Id: 1,
        Module: 'Платежі',
        Children: [
          {
            Id: 11,
            Module: 'Наявні платежі',
            Route: '/payments/available',
          },
        ],
      },
    ]

    expect(isNavigationPathAllowed(modules, '/accounting/available-payments')).toBe(true)
  })
})
