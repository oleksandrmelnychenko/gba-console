import { Alert, Stack } from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import { useMemo } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useCloseOverlay } from '../../../shared/routing/overlayNavigation'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { useAuth } from '../../auth/useAuth'
import {
  PlacedProductIncomeCard,
  ProductIncomeControlsCard,
  ProductIncomeDialogs,
  ProductIncomeGridCard,
  ProductIncomePageFooter,
  ProductIncomePageHeader,
  ProductIncomeSheetTitle,
  ProtocolIncomeSummaryCard,
} from '../components/ProtocolIncomeSections'
import { useProductIncomeColumns } from '../hooks/useProductIncomeColumns'
import { useProtocolIncomeModel } from '../hooks/useProtocolIncomeModel'
import {
  getProductIncomePermissions,
  isPlacementLocked,
  type ProductIncomeSource,
} from '../utils/protocolIncomeHelpers'
import './product-income-page.css'

export function ProductDeliveryProtocolIncomePage() {
  return <PackingListProductIncomePage source="delivery-protocol" />
}

export function ProductDeliveryProtocolIncomeSheet({
  onClose,
  sourceId,
}: {
  onClose?: () => void
  sourceId: string
}) {
  return (
    <PackingListProductIncomePage
      embedded
      source="delivery-protocol"
      sourceId={sourceId}
      onClose={onClose}
    />
  )
}

export function SupplyUkraineDirectOrderProductIncomePage() {
  const closeOverlay = useCloseOverlay('/orders/ukraine/all')

  return <PackingListProductIncomePage embedded source="direct-supply-order" onClose={closeOverlay} />
}

type PackingListProductIncomePageProps = {
  embedded?: boolean
  onClose?: () => void
  showHeader?: boolean
  source: ProductIncomeSource
  sourceId?: string
}

function PackingListProductIncomePage(props: PackingListProductIncomePageProps) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const permissions = getProductIncomePermissions(props.source)

  if (!hasPermission(permissions.open)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
        {t('Недостатньо прав для перегляду приходу товару')}
      </Alert>
    )
  }

  return <PackingListProductIncomePageContent {...props} />
}

function PackingListProductIncomePageContent({
  embedded = false,
  onClose,
  showHeader = !embedded,
  source,
  sourceId,
}: PackingListProductIncomePageProps) {
  const model = useProtocolIncomeModel(source, sourceId)
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const [vendorCodeFilter, setVendorCodeFilter] = useValueState('')
  const permissions = getProductIncomePermissions(source)

  const isPlaced = isPlacementLocked(model.invoice, model.packingList)
  const canUseIncome = model.canUseIncome
  const hasColumns = (model.packingList?.DynamicProductPlacementColumns.length || 0) > 0
  const hasItemsNotReadyToPlace = (model.packingList?.PackingListPackageOrderItems || []).some((item) => !item.IsReadyToPlaced)
  // The invoice and its packing-list grid are loaded by a second request after the
  // source header. Do not expose an actionable button during that gap: the handler
  // cannot create a column without the hydrated packing list.
  const canCapitalizeDynamicIncome = canUseIncome && hasPermission(permissions.capitalize)
  const canCarryOutDynamicIncome = canUseIncome && hasPermission(permissions.post)
  const canEditPlacements = canUseIncome
    && Boolean(model.packingList)
    && hasPermission(permissions.editPlacement)
  const canUpdateReadiness = canUseIncome && hasPermission(permissions.updateReadiness)
  const filteredGridRows = useMemo(() => {
    const value = vendorCodeFilter.trim().toLowerCase()

    if (!value) {
      return model.gridRows
    }

    return model.gridRows.filter((gridRow) =>
      (gridRow.item.SupplyInvoiceOrderItem?.Product?.VendorCode || '').toLowerCase().includes(value),
    )
  }, [model.gridRows, vendorCodeFilter])

  const columns = useProductIncomeColumns({
    canEditPlacements,
    canUseIncome,
    isPlaced,
    model,
  })

  const content = (
    <Stack className={`product-income-page${embedded ? ' is-sheet' : ''}`} gap={6}>
      <Stack className="product-income-page-body" gap={6}>
        {showHeader && <ProductIncomePageHeader model={model} source={source} />}
        <ProtocolIncomeSummaryCard model={model} source={source} />

        {!model.isLoading && model.protocol && !canUseIncome && (
          <Alert className="product-income-alert" color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {t('Оприходування доступне після того, як протокол доставки має статус «Прибув»')}
          </Alert>
        )}

        <PlacedProductIncomeCard isPlaced={isPlaced} model={model} />
        <ProductIncomeControlsCard
          model={model}
          permissions={{
            canCapitalizeDynamicIncome,
            canCarryOutDynamicIncome,
            canEditPlacements,
            canUpdateReadiness,
          }}
          state={{
            canUseIncome,
            hasColumns,
            hasItemsNotReadyToPlace,
            isPlaced,
          }}
        />

        {model.error && (
          <Alert className="product-income-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
            {model.error}
          </Alert>
        )}

        <ProductIncomeGridCard
          columns={columns}
          filteredGridRows={filteredGridRows}
          model={model}
          setVendorCodeFilter={setVendorCodeFilter}
          vendorCodeFilter={vendorCodeFilter}
        />
      </Stack>
      <ProductIncomePageFooter
        canEditPlacements={canEditPlacements}
        canUseIncome={canUseIncome}
        model={model}
        useDrawerFooter={embedded}
      />
      <ProductIncomeDialogs
        canCarryOutDynamicIncome={canCarryOutDynamicIncome}
        canEditPlacements={canEditPlacements}
        canUseIncome={canUseIncome}
        model={model}
      />
    </Stack>
  )

  if (!embedded) {
    return content
  }

  return (
    <AppDrawer
      className="product-income-sheet"
      closeOnClickOutside={false}
      opened
      size="full"
      title={<ProductIncomeSheetTitle model={model} source={source} />}
      onClose={() => onClose?.()}
    >
      {content}
    </AppDrawer>
  )
}
