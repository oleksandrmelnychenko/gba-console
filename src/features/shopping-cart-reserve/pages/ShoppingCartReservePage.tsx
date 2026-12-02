import { useEffect } from 'react'
import { Alert, Stack } from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useLocation, useNavigate } from 'react-router-dom'
import { buildOverlayNavigationState } from '../../../shared/routing/overlayNavigation'
import { useI18n } from '../../../shared/i18n/useI18n'
import { usePermissions } from '../../auth/usePermissions'
import { getShoppingCartReserves } from '../api/shoppingCartReserveApi'
import { CartReserveTable } from '../components/CartReserveCard'
import type { ShoppingCartReserveItem } from '../types'
import { getCartClientNetUid } from '../utils'
import './shopping-cart-reserve-page.css'

export function ShoppingCartReservePage() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const location = useLocation()
  const navigate = useNavigate()
  const canOpenClientDetails = can(PermissionKeys.Clients.Details.Open)
  const canViewClientsPage = can(PermissionKeys.Clients.Page.View)
  const canOpenClient = canOpenClientDetails || canViewClientsPage
  const canOpenProductDetails = can(PermissionKeys.ProductsAssortment.Page.View)
  const [carts, setCarts] = useValueState<ShoppingCartReserveItem[]>([])
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)

  useEffect(() => {
    let cancelled = false

    async function loadCarts() {
      setLoading(true)
      setError(null)

      try {
        const nextCarts = await getShoppingCartReserves()

        if (!cancelled) {
          setCarts(nextCarts)
        }
      } catch (loadError) {
        if (!cancelled) {
          setCarts([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити кошики'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadCarts()

    return () => {
      cancelled = true
    }
  }, [setCarts, setError, setLoading, t])

  function handleOpenClient(cart: ShoppingCartReserveItem) {
    const netUid = getCartClientNetUid(cart)

    if (netUid && canOpenClientDetails) {
      navigate(`/clients/edit/${netUid}`, {
        state: buildOverlayNavigationState(location),
      })
      return
    }

    if (canViewClientsPage) {
      navigate('/clients')
    }
  }

  return (
    <Stack className="shopping-cart-reserve-page" gap={0}>
      <div className="sales-dashboard-tab-content shopping-cart-reserve-card">
        <div className="shopping-cart-reserve-content">
          {error && (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              {error}
            </Alert>
          )}

          {!error && (
            <CartReserveTable
              canOpenClient={canOpenClient}
              canOpenProductDetails={canOpenProductDetails}
              carts={carts}
              isLoading={isLoading}
              onOpenClient={handleOpenClient}
            />
          )}
        </div>
      </div>
    </Stack>
  )
}
