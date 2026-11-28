import { Alert, Box, Text } from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import { lazy, Suspense, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { translate } from '../../../shared/i18n/translate'
import { useI18n } from '../../../shared/i18n/useI18n'
import { usePageBreadcrumb } from '../../../shared/ui/page-header-actions/pageHeaderActionsContext'
import { usePermissions } from '../../auth/usePermissions'
import type { ClientResourceStep } from '../types'
import {
  type ClientResourceSection,
  DEFAULT_STEP,
  getSection,
  isClientResourceStep,
  RESOURCE_SECTIONS,
} from './clientResourcesHelpers'
import '../../../shared/ui/console-table-page.css'
import './clientResources.css'

const LazyRegionsPanel = lazy(() =>
  import('./ClientResourcesRegionsPanel').then((module) => ({ default: module.RegionsPanel })),
)
const LazyPerfectClientsPanel = lazy(() =>
  import('./ClientResourcesRegionsPanel').then((module) => ({ default: module.PerfectClientsPanel })),
)
const LazyOrganizationsPanel = lazy(() =>
  import('./ClientResourcesOrgTaxPanel').then((module) => ({ default: module.OrganizationsPanel })),
)
const LazyTaxInspectionsPanel = lazy(() =>
  import('./ClientResourcesOrgTaxPanel').then((module) => ({ default: module.TaxInspectionsPanel })),
)
const LazyPricingPanel = lazy(() =>
  import('./ClientResourcesPricingPanel').then((module) => ({ default: module.PricingPanel })),
)
const LazyCurrenciesPanel = lazy(() =>
  import('./ClientResourcesPricingPanel').then((module) => ({ default: module.CurrenciesPanel })),
)
const LazyStoragesPanel = lazy(() =>
  import('./ClientResourcesLogisticsPanel').then((module) => ({ default: module.StoragesPanel })),
)
const LazyMeasureUnitsPanel = lazy(() =>
  import('./ClientResourcesLogisticsPanel').then((module) => ({ default: module.MeasureUnitsPanel })),
)
const LazyProductReservePanel = lazy(() =>
  import('./ClientResourcesLogisticsPanel').then((module) => ({ default: module.ProductReservePanel })),
)
const LazyCarrierPanel = lazy(() =>
  import('./ClientResourcesLogisticsPanel').then((module) => ({ default: module.CarrierPanel })),
)

export function ClientResourcesPage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.ClientResources.Page.View)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду ресурсів компанії')}
      </Alert>
    )
  }

  return <ClientResourcesPageContent />
}

function ClientResourcesPageContent() {
  const navigate = useNavigate()
  const { step } = useParams<{ step?: string }>()
  const activeStep = isClientResourceStep(step) ? step : DEFAULT_STEP
  const activeSection = getSection(activeStep)

  usePageBreadcrumb(translate(activeSection.label))

  useEffect(() => {
    if (!isClientResourceStep(step)) {
      navigate(`/clients/resources/${DEFAULT_STEP}`, { replace: true })
    }
  }, [navigate, step])

  return (
    <Box className="client-resources-page console-table-page is-filtered">
      <Box className="client-resources-shell is-filtered">
        <ClientResourcesNav activeStep={activeStep} onNavigate={(nextStep) => navigate(`/clients/resources/${nextStep}`)} />

        <Box className="client-resources-content">
          <Suspense fallback={null}>
            <ClientResourceSectionContent section={activeSection} step={activeStep} />
          </Suspense>
        </Box>
      </Box>
    </Box>
  )
}

function ClientResourcesNav({
  activeStep,
  onNavigate,
}: {
  activeStep: ClientResourceStep
  onNavigate: (nextStep: ClientResourceStep) => void
}) {
  const { t } = useI18n()

  return (
    <Box className="client-resources-nav app-screen-tabs" component="nav" aria-label={t('Ресурси клієнтів')}>
      {RESOURCE_SECTIONS.map((section) => {
        const isActive = section.step === activeStep
        const Icon = section.icon

        return (
          <button
            key={section.step}
            aria-current={isActive ? 'page' : undefined}
            className={`client-resources-nav-item app-screen-tab${isActive ? ' is-active' : ''}`}
            type="button"
            onClick={() => onNavigate(section.step)}
          >
            <Icon size={16} strokeWidth={1.8} />
            <span>{t(section.label)}</span>
          </button>
        )
      })}
    </Box>
  )
}

function ClientResourceSectionContent({ section, step }: { section: ClientResourceSection; step: ClientResourceStep }) {
  switch (step) {
    case 'regions':
      return <LazyRegionsPanel section={section} />
    case 'perfect-clients':
      return <LazyPerfectClientsPanel section={section} />
    case 'organizations':
      return <LazyOrganizationsPanel section={section} />
    case 'tax-inspectation':
      return <LazyTaxInspectionsPanel section={section} />
    case 'pricing':
      return <LazyPricingPanel section={section} />
    case 'currencies':
      return <LazyCurrenciesPanel section={section} />
    case 'storages':
      return <LazyStoragesPanel section={section} />
    case 'measure-unit':
      return <LazyMeasureUnitsPanel section={section} />
    case 'product-reserve':
      return <LazyProductReservePanel section={section} />
    case 'carrier':
      return <LazyCarrierPanel section={section} />
    default:
      return null
  }
}
