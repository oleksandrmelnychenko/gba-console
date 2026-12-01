import { TableChip } from '../../../shared/ui/TableChip'
import { Alert, Anchor, Button, Center, Stack, Text } from '@mantine/core'
import { CircleAlert, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { realtimeEvents, useRealtimeEvent } from '../../../shared/realtime/events'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { ProductCardModal } from '../../products/components/ProductCardModal'
import { getPreorders } from '../api/salesPreordersApi'
import type { PreOrder } from '../types'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { PagePermissionBoundary } from '../../auth/components/PagePermissionBoundary'
import { usePermissions } from '../../auth/usePermissions'
import './preorders-interest-page.css'

const PREORDERS_PAGE_SIZE = 30

const PREORDERS_TABLE_DEFAULT_LAYOUT = {
  density: 'compact',
} satisfies DataTableDefaultLayout

function composeContact(preOrder: PreOrder): string {
  const client = preOrder.Client

  if (client?.FullName?.trim()) {
    return client.FullName.trim()
  }

  if (client) {
    const composed = [client.LastName, client.FirstName, client.MiddleName]
      .map((part) => part?.trim())
      .filter((part) => part)
      .join(' ')

    if (composed) {
      return composed
    }

    if (client.MobileNumber?.trim()) {
      return client.MobileNumber.trim()
    }
  }

  return preOrder.MobileNumber?.trim() || ''
}

function formatCreated(value: string | null | undefined): { date: string; time: string } {
  if (!value) {
    return { date: '', time: '' }
  }

  const parsed = new Date(value)

  if (Number.isNaN(parsed.getTime())) {
    return { date: '', time: '' }
  }

  const day = String(parsed.getDate()).padStart(2, '0')
  const month = String(parsed.getMonth() + 1).padStart(2, '0')
  const year = parsed.getFullYear()
  const hours = String(parsed.getHours()).padStart(2, '0')
  const minutes = String(parsed.getMinutes()).padStart(2, '0')

  return { date: `${day}.${month}.${year}`, time: `${hours}:${minutes}` }
}

export function PreordersInterestPage() {
  return (
    <PagePermissionBoundary permissionKey={PermissionKeys.SystemPages.SalesUkraineInterest.View}>
      <PreordersInterestPageContent />
    </PagePermissionBoundary>
  )
}

function PreordersInterestPageContent() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const canOpenProductDetails = can(PermissionKeys.ProductsAssortment.Page.View)
  const [preOrders, setPreOrders] = useValueState<PreOrder[]>([])
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [isLoadingMore, setLoadingMore] = useValueState(false)
  const [hasMore, setHasMore] = useValueState(false)
  const [reloadToken, setReloadToken] = useValueState(0)
  const [productCardNetId, setProductCardNetId] = useState<string | null>(null)
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const requestGenerationRef = useRef(0)

  useEffect(() => {
    let cancelled = false
    const generation = ++requestGenerationRef.current

    const load = async () => {
      setLoading(true)
      setLoadingMore(false)
      setError(null)

      try {
        const result = await getPreorders({ limit: PREORDERS_PAGE_SIZE, offset: 0 })

        if (!cancelled && requestGenerationRef.current === generation) {
          setPreOrders(result)
          setHasMore(result.length === PREORDERS_PAGE_SIZE)
        }
      } catch (loadError) {
        if (!cancelled && requestGenerationRef.current === generation) {
          setPreOrders([])
          setHasMore(false)
          setError(
            loadError instanceof Error && loadError.message.trim()
              ? loadError.message
              : t('Не вдалося завантажити передзамовлення'),
          )
        }
      } finally {
        if (!cancelled && requestGenerationRef.current === generation) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [reloadToken, setError, setHasMore, setLoading, setLoadingMore, setPreOrders, t])

  const refresh = useCallback(() => {
    setReloadToken((token) => token + 1)
  }, [setReloadToken])

  useRealtimeEvent(realtimeEvents.preOrderAdded, refresh)

  const loadMore = async () => {
    if (isLoading || isLoadingMore) {
      return
    }

    const generation = requestGenerationRef.current
    const nextOffset = preOrders.length
    setLoadingMore(true)
    setError(null)

    try {
      const result = await getPreorders({ limit: PREORDERS_PAGE_SIZE, offset: nextOffset })

      if (requestGenerationRef.current === generation) {
        setPreOrders((previous) => [...previous, ...result])
        setHasMore(result.length === PREORDERS_PAGE_SIZE)
      }
    } catch (loadError) {
      if (requestGenerationRef.current === generation) {
        setError(
          loadError instanceof Error && loadError.message.trim()
            ? loadError.message
            : t('Не вдалося завантажити передзамовлення'),
        )
      }
    } finally {
      if (requestGenerationRef.current === generation) {
        setLoadingMore(false)
      }
    }
  }

  const columns = useMemo<DataTableColumn<PreOrder>[]>(
    () => [
      {
        id: 'contact',
        header: t('Контакт'),
        accessor: (preOrder) => composeContact(preOrder),
        cell: (preOrder) => {
          const contact = composeContact(preOrder)

          return (
            <Text className="preorders-interest-contact" title={contact}>
              {contact}
            </Text>
          )
        },
        minWidth: 200,
      },
      {
        id: 'created',
        header: t('Дата'),
        accessor: (preOrder) => preOrder.Created || '',
        cell: (preOrder) => {
          const { date, time } = formatCreated(preOrder.Created)

          return (
            <Stack gap={0}>
              <Text className="preorders-interest-date-value">{date}</Text>
              <Text className="preorders-interest-date-time">
                {time}
              </Text>
            </Stack>
          )
        },
        width: 120,
      },
      {
        id: 'vendorCode',
        header: t('Код Виробника'),
        accessor: (preOrder) => preOrder.Product?.VendorCode || '',
        cell: (preOrder) => {
          const netId = preOrder.Product?.NetUid
          const code = preOrder.Product?.VendorCode || ''

          return netId && code && canOpenProductDetails ? (
            <Anchor
              className="preorders-interest-product-code-link"
              component="button"
              title={code}
              type="button"
              underline="always"
              onClick={(event) => {
                event.stopPropagation()
                setProductCardNetId(netId)
              }}
            >
              <TableChip tone="product" value={code} />
            </Anchor>
          ) : (
            <Text className="preorders-interest-product-code" title={code}>
              <TableChip tone="product" value={code} />
            </Text>
          )
        },
        width: 140,
      },
      {
        id: 'productName',
        header: t('Назва товару'),
        accessor: (preOrder) => preOrder.Product?.NameUA || preOrder.Product?.Name || '',
        cell: (preOrder) => {
          const netId = preOrder.Product?.NetUid
          const name = preOrder.Product?.NameUA || preOrder.Product?.Name || ''

          return netId && name && canOpenProductDetails ? (
            <Anchor
              className="preorders-interest-product-name-link"
              component="button"
              title={name}
              type="button"
              underline="always"
              onClick={(event) => {
                event.stopPropagation()
                setProductCardNetId(netId)
              }}
            >
              {name}
            </Anchor>
          ) : (
            <Text className="preorders-interest-product-name" title={name}>
              {name}
            </Text>
          )
        },
        minWidth: 240,
      },
      {
        id: 'comment',
        header: t('Коментар'),
        accessor: (preOrder) => preOrder.Comment || '',
        cell: (preOrder) => (
          <Text className="preorders-interest-comment" title={preOrder.Comment || ''}>
            {preOrder.Comment || ''}
          </Text>
        ),
        minWidth: 200,
      },
      {
        id: 'qty',
        header: t('К-сть'),
        accessor: (preOrder) => preOrder.Qty ?? 0,
        cell: (preOrder) => (
          <Text className="preorders-interest-qty">
            {preOrder.Qty ?? 0}
          </Text>
        ),
        align: 'right',
        width: 90,
      },
    ],
    [canOpenProductDetails, t],
  )

  return (
    <Stack className="preorders-interest-page" gap={0}>
      <div className="sales-dashboard-tab-content preorders-interest-card">
        <div className="app-filter-bar preorders-interest-command-bar">
          <div className="app-filter-actions preorders-interest-command-actions">
            <Button
              leftSection={<RefreshCw size={18} />}
              loading={isLoading}
              variant="default"
              onClick={refresh}
            >
              {t('Оновити')}
            </Button>
          </div>
          <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot preorders-interest-table-toolbar-slot" />
        </div>

        {error && (
          <Alert className="console-table-alert" color="red" icon={<CircleAlert size={16} />} title={t('Помилка')}>
            {error}
          </Alert>
        )}

        <div className="preorders-interest-page__table">
          <DataTable
            columns={columns}
            data={preOrders}
            defaultLayout={PREORDERS_TABLE_DEFAULT_LAYOUT}
            distributeAvailableWidth
            emptyText={t('Передзамовлень не знайдено')}
            getRowId={(preOrder, index) => String(preOrder.NetUid || preOrder.Id || index)}
            height="100%"
            isLoading={isLoading}
            layoutVersion="sales-preorders-table-2"
            minWidth={980}
            showLayoutControls
            tableId="sales-preorders"
            toolbarPortalTarget={tableToolbarSlot}
          />
        </div>

        {hasMore && (
          <Center p="md">
            <Button
              className="preorders-interest-load-more-button"
              color="gray"
              loading={isLoadingMore}
              variant="light"
              onClick={loadMore}
            >
              {t('Завантажити ще')}
            </Button>
          </Center>
        )}
      </div>

      <ProductCardModal
        productNetId={canOpenProductDetails ? productCardNetId : null}
        onClose={() => setProductCardNetId(null)}
      />
    </Stack>
  )
}
