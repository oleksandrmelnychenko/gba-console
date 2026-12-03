import { Alert, Group } from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import './supply-order-detail.css'
import './supply-order-invoices.css'
import '../../../shared/ui/selection-surface.css'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useCloseOverlay } from '../../../shared/routing/overlayNavigation'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { TableChip } from '../../../shared/ui/TableChip'
import { useAuth } from '../../auth/useAuth'
import { DirectOrderIncomeStorageChip } from '../components/DirectOrderProductIncomeStatus'
import { SupplyUkraineDirectOrderInvoicesView } from '../components/DirectOrderInvoicesView'
import { useSupplyUkraineDirectOrderInvoicesPageModel } from '../hooks/useDirectOrderInvoicesModel'
import { getOrderNumber, PERMISSION_OPEN_INVOICES } from '../utils/directOrderInvoicesHelpers'

export function SupplyUkraineDirectOrderInvoicesPage() {
  const { t } = useI18n()
  const { hasPermission } = useAuth()

  if (!hasPermission(PERMISSION_OPEN_INVOICES)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('У вашої ролі немає права переглядати інвойси і пак листи замовлення.')}
      </Alert>
    )
  }

  return <SupplyUkraineDirectOrderInvoicesPageContent />
}

function SupplyUkraineDirectOrderInvoicesPageContent() {
  const model = useSupplyUkraineDirectOrderInvoicesPageModel()
  const { t } = useI18n()
  const closeOverlay = useCloseOverlay('/orders/ukraine/all')
  const orderNumber = getOrderNumber(model.order)

  return (
    <AppDrawer
      className="supply-invoices-sheet"
      closeOnClickOutside={false}
      opened
      size="full"
      title={<Group gap={8} wrap="wrap"><span className="supply-direct-invoices-sheet-title">{t('Інвойси і пак листи')}</span>{orderNumber && <TableChip tone="document" value={orderNumber} />}<DirectOrderIncomeStorageChip orderNetId={model.order?.NetUid} /></Group>}
      onClose={closeOverlay}
    >
      <SupplyUkraineDirectOrderInvoicesView embedded model={model} />
    </AppDrawer>
  )
}
