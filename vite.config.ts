import { defineConfig, loadEnv, type Plugin, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import { uiActionGuardPlugin } from './scripts/ui-action-guard-plugin.mjs'

type ProxyConfigure = NonNullable<ProxyOptions['configure']>

const configureForwardedHeaders: ProxyConfigure = (proxy) => {
  proxy.on('proxyReq', (proxyReq) => {
    proxyReq.setHeader('X-Forwarded-Proto', 'http')
  })
}

function emitBuildInfo(buildNumber: string): Plugin {
  return {
    name: 'emit-build-info',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'build.json',
        source: JSON.stringify({ build: buildNumber }),
      })
    },
  }
}

function resolveBuildNumber() {
  if (process.env.VITE_BUILD_NUMBER) return process.env.VITE_BUILD_NUMBER
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())}.${pad(now.getHours())}${pad(now.getMinutes())}`
}

// https://vite.dev/config/
const buildNumber = resolveBuildNumber()

export default defineConfig(({ mode }) => {
  // Vite loads dotenv files after evaluating its config. Load the proxy settings
  // here too, so .env.local can direct both API and Analytics to local services.
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const apiProxyTarget = env.VITE_DEV_API_PROXY_TARGET || 'https://gba-api-dev.85.17.167.167.nip.io'

  return {
  define: {
    __BUILD_NUMBER__: JSON.stringify(buildNumber),
  },
  plugins: [uiActionGuardPlugin(), emitBuildInfo(buildNumber), react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|react-router-dom)[\\/]/,
              priority: 60,
            },
            {
              name: 'vendor-charts',
              test: /node_modules[\\/](@mantine[\\/]charts|recharts|d3-[^\\/]+|victory-vendor)[\\/]/,
              priority: 55,
            },
            {
              name: 'vendor-dates',
              test: /node_modules[\\/](@mantine[\\/]dates|dayjs)[\\/]/,
              priority: 52,
            },
            {
              name: 'vendor-mantine',
              test: /node_modules[\\/]@mantine[\\/]/,
              priority: 45,
            },
            {
              name: 'vendor-pdfmake',
              test: /node_modules[\\/]pdfmake[\\/]/,
              priority: 40,
              maxSize: 450 * 1024,
            },
            {
              name: 'vendor-xlsx',
              test: /node_modules[\\/](xlsx|read-excel-file)[\\/]/,
              priority: 35,
            },
            {
              name: 'vendor-signalr',
              test: /node_modules[\\/]@microsoft[\\/]signalr[\\/]/,
              priority: 32,
            },
            {
              name: 'vendor-table',
              test: /node_modules[\\/](@tanstack|@dnd-kit)[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-icons',
              test: /node_modules[\\/](@tabler[\\/]icons-react|lucide-react)[\\/]/,
              priority: 20,
              maxSize: 180 * 1024,
            },
            {
              name: 'vendor',
              test: /node_modules[\\/]/,
              priority: 10,
              maxSize: 240 * 1024,
            },
            {
              name: 'reports-domain',
              test: /src[\\/]features[\\/]reports[\\/](data|api|hooks)[\\/]/,
              priority: 8,
              maxSize: 200 * 1024,
            },
            {
              name: 'reports-preview',
              test: /src[\\/]features[\\/]reports[\\/]pages[\\/](ReportInlinePreview|ReportPreviewPages|ReportTableScrollArea|CurrentProductGroupsValue)/,
              priority: 7,
            },
            {
              name: 'reports-pickers',
              test: /src[\\/]features[\\/]reports[\\/]pages[\\/](ReportSelectionsWorkspace|ReportValuePicker|NativeSalesProductPicker|CurrentVparivanieAnalysisValuePicker|ReportCounterpartyDirectory|ReportFieldPicker|CustomerGroup)/,
              priority: 6,
            },
            {
              name: 'reports-builder',
              test: /src[\\/]features[\\/]reports[\\/]pages[\\/](LegacyReportBuilderWorkspace|constructor-desk[\\/]|ConstructorPresentationPanel|ReportOrderingPanel|ReportFilterExpressionPanel|ReportAbcClassificationPanel|ReportThresholdPanel|ReportTopGroupsPanel|ReportMeasureTree|ReportGroupingTree)/,
              priority: 6,
            },
            {
              name: 'reports-workbook-panels',
              test: /src[\\/]features[\\/]reports[\\/]pages[\\/](workbook-desk[\\/]|CashSettlementSettingsPanels|ProfitWorkbookControls|CurrentVparivanie|CustomerGroupsPanel|NativePriceComparisonPanel|ReportTemplatesPanel|ReportDraftControl|StockQuantityFilterPanel|ReportNumberPresentationPanel|ReportPresentationCurrencyPanel|ReportModal)/,
              priority: 6,
            },
            {
              name: 'wizard-products',
              test: /src[\\/]features[\\/]sales-ukraine[\\/]components[\\/]new-sale-wizard[\\/](NewSaleProductsStep|WizardCart|useWizardProduct|useWizardCart|ProductFullDetailPanel|WizardProduct|EditShoppingCartOverlay)/,
              priority: 5,
              maxSize: 220 * 1024,
            },
            {
              name: 'wizard-client-review',
              test: /src[\\/]features[\\/]sales-ukraine[\\/]components[\\/]new-sale-wizard[\\/](NewSaleClientStep|NewSaleReviewStep|WizardClient|useWizardClient|useWizardReview|useWizardDelivery|SaleDocumentWarehouseSelect)/,
              priority: 4,
              maxSize: 220 * 1024,
            },
            {
              name: 'procurement-workspace',
              test: /src[\\/]features[\\/]basket-supply-ukraine-order[\\/]components[\\/](Procurement|Procure|BudgetCart)/,
              priority: 3,
              maxSize: 220 * 1024,
            },
          ],
        },
      },
    },
  },
  server: {
    watch: {
      ignored: ['**/.vs/**'],
    },
    proxy: {
      // Permission-scoped warehouse verification endpoints belong to the main API.
      '^/api/v1/[^/]+/history/order/item/(warehouse-ukraine/verification|product-history)/': {
        target: apiProxyTarget,
        changeOrigin: true,
        xfwd: true,
        secure: false,
        configure: configureForwardedHeaders,
      },
      '^/api/v1/[^/]+/(history|report)': {
        target: env.VITE_DEV_HISTORY_PROXY_TARGET || 'https://gba-analytics-dev.85.17.167.167.nip.io',
        changeOrigin: true,
        xfwd: true,
        secure: false,
      },
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
        xfwd: true,
        secure: false,
        configure: configureForwardedHeaders,
      },
      '/hubs': {
        target: apiProxyTarget,
        changeOrigin: true,
        xfwd: true,
        secure: false,
        ws: true,
        configure: configureForwardedHeaders,
      },
      '/Data': {
        target: apiProxyTarget,
        changeOrigin: true,
        secure: false,
      },
      '/Images': {
        target: apiProxyTarget,
        changeOrigin: true,
        secure: false,
      },
    },
  },
  }
})
