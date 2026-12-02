import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { getOverlayReturnTarget, useCloseOverlay } from '../../../shared/routing/overlayNavigation'
import { IncomeCashflowShopDrawer } from '../components/IncomeCashflowShopDrawer'

const INCOME_CASHFLOWS_PATH = '/accounting/income-cashflows'

export function IncomeCashflowShopFormPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const closeOverlay = useCloseOverlay(INCOME_CASHFLOWS_PATH)
  const [searchParams] = useSearchParams()

  return (
    <IncomeCashflowShopDrawer
      searchParams={searchParams}
      onClose={closeOverlay}
      onSaved={() =>
        navigate(getOverlayReturnTarget(location, INCOME_CASHFLOWS_PATH).to, {
          replace: true,
          state: { mutated: true },
        })
      }
    />
  )
}

export { IncomeCashflowShopDrawer }
