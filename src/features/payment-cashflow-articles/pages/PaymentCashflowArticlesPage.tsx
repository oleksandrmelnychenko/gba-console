import {
  Alert,
  Button,
  Group,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { CircleAlert, Plus, RefreshCw, RotateCcw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { readInitialUrlSearchParams, useUrlQuerySync } from '../../../shared/routing/useUrlQuerySync'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import '../../../shared/ui/console-table-page.css'
import { useAuth } from '../../auth/useAuth'
import { usePermissions } from '../../auth/usePermissions'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { getPaymentCashflowArticles, searchPaymentCashflowArticles } from '../api/paymentCashflowArticlesApi'
import type { PaymentCashflowArticle } from '../types'
import './payment-cashflow-articles-page.css'

const PERMISSION_CREATE_CASHFLOW_ARTICLE =
  PermissionKeys.FinancialAdministration.CashflowArticles.Article.Create

const PAYMENT_CASHFLOW_ARTICLES_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['operationName'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const SEARCH_DEBOUNCE_MS = 350

type PaymentCashflowArticlesPageProps = {
  inSharedShell?: boolean
}

export function PaymentCashflowArticlesPage({ inSharedShell = false }: PaymentCashflowArticlesPageProps) {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.FinancialAdministration.CashflowArticles.Page.View)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду статей руху коштів')}
      </Alert>
    )
  }

  return <PaymentCashflowArticlesPageContent inSharedShell={inSharedShell} />
}

function PaymentCashflowArticlesPageContent({ inSharedShell = false }: PaymentCashflowArticlesPageProps) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const initialUrlParams = useMemo(() => readInitialUrlSearchParams(location), []) // eslint-disable-line react-hooks/exhaustive-deps
  const searchQueryParam = inSharedShell ? 'cashflowQ' : 'q'
  const [articles, setArticles] = useValueState<PaymentCashflowArticle[]>([])
  const [searchValue, setSearchValue] = useValueState(() => initialUrlParams.get(searchQueryParam) ?? '')
  const [debouncedSearchValue] = useDebouncedValue(searchValue, SEARCH_DEBOUNCE_MS)
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const normalizedSearchValue = debouncedSearchValue.trim()
  const isSearchSettling = searchValue.trim() !== normalizedSearchValue
  const isTableBusy = isLoading || isSearchSettling
  const canCreate = hasPermission(PERMISSION_CREATE_CASHFLOW_ARTICLE)

  useUrlQuerySync({
    [searchQueryParam]: normalizedSearchValue || null,
  })

  const openArticle = useCallback(
    (article: PaymentCashflowArticle) => {
      if (!article.NetUid) {
        return
      }

      navigate(`/accounting/payment-cashflow-articles/edit/${article.NetUid}`, {
        state: {
          nodeTitle: article.OperationName,
          backgroundLocation: location,
          returnPath: `${location.pathname}${location.search}`,
        },
      })
    },
    [location, navigate],
  )

  const columns = useMemo<DataTableColumn<PaymentCashflowArticle>[]>(
    () => [
      {
        id: 'operationName',
        header: t('Назва'),
        fill: true,
        minWidth: 260,
        accessor: (article) => article.OperationName,
        cell: (article) => displayValue(article.OperationName),
      },
      {
        id: 'actions',
        header: '',
        width: 72,
        minWidth: 72,
        align: 'center',
        enableSorting: false,
        enableHiding: false,
        cell: (article) => (
          <TableRowAction action="edit" label={t('Редагувати')} onClick={() => openArticle(article)} />
        ),
      },
    ],
    [openArticle, t],
  )

  useEffect(() => {
    const state = location.state as { mutated?: boolean } | null

    if (state?.mutated) {
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
      reload()
    }
  }, [location.pathname, location.search, location.state, navigate])

  useEffect(() => {
    const controller = new AbortController()

    async function loadArticles() {
      setLoading(true)
      setError(null)

      try {
        const nextArticles = normalizedSearchValue
          ? await searchPaymentCashflowArticles(normalizedSearchValue)
          : await getPaymentCashflowArticles()

        if (!controller.signal.aborted) {
          setArticles(nextArticles)
        }
      } catch (loadError) {
        if (!isAbortError(loadError)) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити статті руху коштів'))
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadArticles()

    return () => controller.abort()
  }, [normalizedSearchValue, reloadKey, setArticles, setError, setLoading, t])

  const content = (
    <>
      <div className="app-filter-bar payment-cashflow-articles-filter-bar">
        <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields payment-cashflow-articles-filter-row">
          <TextInput
            className="console-table-search-input"
            size="sm"
            leftSection={<Search size={16} />}
            aria-label={t('Пошук')}
            placeholder={t('Введіть назву статті')}
            value={searchValue}
            onChange={(event) => setSearchValue(event.currentTarget.value)}
          />
          <div className="app-filter-actions">
            <Tooltip label={t('Скинути')}>
              <Button
                aria-label={t('Скинути')}
                onClick={() => setSearchValue('')}
               className="finance-toolbar-action" variant="default" leftSection={<RotateCcw size={17} />} title={t('Скинути')}>{t('Скинути')}</Button>
            </Tooltip>
            <Tooltip label={t('Оновити')}>
              <Button
                aria-label={t('Оновити')}
                loading={isLoading}
                onClick={reload}
               className="finance-toolbar-action" variant="default" leftSection={<RefreshCw size={17} />} title={t('Оновити')}>{t('Оновити')}</Button>
            </Tooltip>
          </div>
          <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
          {canCreate && (
            <Button
              color={CREATE_ACTION_COLOR}
              leftSection={<Plus size={16} />}
              size="sm"
              styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
              onClick={() =>
                navigate('/accounting/payment-cashflow-articles/new', {
                  state: {
                    backgroundLocation: location,
                    returnPath: `${location.pathname}${location.search}`,
                  },
                })
              }
            >
              {t('Нова стаття')}
            </Button>
          )}
        </Group>
      </div>

      {error && (
        <Alert className="console-table-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      )}

      <div className="payment-cashflow-articles-page__table console-table-body">
        <DataTable
          columns={columns}
          data={articles}
          defaultLayout={PAYMENT_CASHFLOW_ARTICLES_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Статей руху коштів не знайдено')}
          getRowId={(article, index) => String(article.NetUid || article.Id || index)}
          height="100%"
          isLoading={isTableBusy}
          layoutVersion="payment-cashflow-articles-table-2"
          loadingText={t('Завантаження статей руху коштів')}
          minWidth={420}
          showLayoutControls
          tableId="payment-cashflow-articles"
          toolbarPortalTarget={tableToolbarSlot}
          onRowClick={openArticle}
        />
      </div>
    </>
  )

  if (inSharedShell) {
    return (
      <Stack className="payment-cashflow-articles-page console-table-page payment-articles-tab-content" gap={0}>
        {content}
      </Stack>
    )
  }

  return (
    <Stack className="payment-cashflow-articles-page console-table-page" gap={8}>
      <div className="console-table-shell payment-cashflow-articles-card">{content}</div>
    </Stack>
  )
}

function displayValue(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value : ''
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}
