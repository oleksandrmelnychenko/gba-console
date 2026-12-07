import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Card,
  Group,
  Loader,
  Stack,
  Tabs,
  Text,
  Tooltip,
} from '@mantine/core'
import { ArrowLeft, Check, CircleAlert, ClipboardList, FileInput as FileInputIcon, Package, ReceiptText, RefreshCw, Trash2 } from 'lucide-react'
import { lazy, Suspense, type CSSProperties, type ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { Can } from '../../auth/components/Can'
import { getProductForOrderInvoices } from '../../products/api/productsApi'
import { ProductCardModal } from '../../products/components/ProductCardModal'
import type { DirectOrderInvoicesPageModel } from '../hooks/useDirectOrderInvoicesModel'
import {
  formatDate,
  formatMoney,
  formatNumber,
  getInvoiceCurrencyCode,
  getInvoiceOrderItemOrderKey,
  getInvoiceOrderItemRowId,
  getOrderCurrencyCode,
  getOrderItemTotal,
  getOrderNumber,
  getPackingListInvoiceItemKey,
  getPackListOrderItemRowId,
  getSelectedInvoice,
  getValidPackListNetId,
  PERMISSION_ADD_INVOICE,
  PERMISSION_ADD_PACK_LIST,
  PERMISSION_REMOVE_INVOICE,
  PERMISSION_REMOVE_PACK_LIST,
} from '../utils/directOrderInvoicesHelpers'
import {
  InvoiceTotals,
  PackListTotals,
  QuantityBalanceSummary,
  SummaryLine,
} from './DirectOrderInvoicesCells'

const LazyDirectOrderInvoicesModals = lazy(() =>
  import('../pages/SupplyUkraineDirectOrderInvoicesModals').then((module) => ({
    default: module.DirectOrderInvoicesLazyModals,
  })),
)

// The page lives inside the fixed-height console frame: tab panel and card stretch
// to the remaining height so the grid scrolls internally and totals stay pinned.
const PANEL_FILL_STYLE: CSSProperties = { display: 'flex', flex: 1, flexDirection: 'column', minHeight: 0 }
const CARD_FILL_STYLE = PANEL_FILL_STYLE

export function SupplyUkraineDirectOrderInvoicesView({
  embedded = false,
  model,
}: {
  embedded?: boolean
  model: DirectOrderInvoicesPageModel
}) {
  const { t } = useI18n()

  return (
    // Fixed-height flex frame: grids scroll internally, no page-level scroll.
    <Stack className="supply-invoices-workspace" gap={8} h="100%" style={{ minHeight: 0, overflow: 'hidden' }}>
      <DirectOrderInvoicesHeader embedded={embedded} model={model} />
      {model.error && (
        <Alert color="red" icon={<CircleAlert size={18} />} style={{ flexShrink: 0 }} variant="light">
          {model.error}
        </Alert>
      )}
      {model.order ? (
        <DirectOrderInvoicesBody model={model} />
      ) : model.isLoading ? (
        <Group justify="center" py="xl"><Loader /></Group>
      ) : (
        <Text c="dimmed">{t('Замовлення не знайдено')}</Text>
      )}
      <DirectOrderInvoicesModals model={model} />
    </Stack>
  )
}

function DirectOrderInvoicesHeader({
  embedded = false,
  model,
}: {
  embedded?: boolean
  model: DirectOrderInvoicesPageModel
}) {
  const { t } = useI18n()

  return (
    <header className={`supply-detail-header${embedded ? ' is-sheet' : ''}`}>
      {!embedded && (
        <div className="supply-detail-header-main">
          <Tooltip label={t('Назад')}>
            <ActionIcon
              aria-label={t('Назад')}
              className="supply-detail-back"
              variant="default"
              onClick={model.goBack}
            >
              <ArrowLeft size={18} />
            </ActionIcon>
          </Tooltip>
          <div className="supply-detail-copy">
            <h1 className="supply-detail-title">
              {t('Інвойси і пак листи')}
              {getOrderNumber(model.order) && (
                <span className="supply-detail-number">{getOrderNumber(model.order)}</span>
              )}
            </h1>
          </div>
        </div>
      )}
      <div className="supply-detail-header-actions">
        <Button
          color="gray"
          disabled={model.isSaving || model.isInvoiceLoading}
          leftSection={<RefreshCw size={16} />}
          loading={model.isLoading}
          styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
          variant="default"
          onClick={() => model.reloadOrder()}
        >
          {t('Оновити')}
        </Button>
        {model.canAddInvoice && (
          <Can permission={PERMISSION_ADD_INVOICE}>
            <Button
              color={CREATE_ACTION_COLOR}
              disabled={model.isBusy}
              leftSection={<FileInputIcon size={16} />}
              loading={model.isSaving}
              styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
              onClick={() => model.setPageState({ invoiceUploadOpen: true })}
            >
              {t('Додати інвойс')}
            </Button>
          </Can>
        )}
        {model.canShowPackListUpload && (
          <Button
            color={CREATE_ACTION_COLOR}
            disabled={model.isBusy}
            leftSection={<Package size={16} />}
            loading={model.isSaving}
            styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
            onClick={() => model.setPageState({ packListUploadOpen: true })}
          >
            {t('Додати пак лист')}
          </Button>
        )}
      </div>
    </header>
  )
}

function DirectOrderInvoicesBody({ model }: { model: DirectOrderInvoicesPageModel }) {
  const { t } = useI18n()

  if (!model.order) {
    return null
  }

  return (
    <Stack gap="lg" style={{ flex: 1, minHeight: 0 }}>
      {/* Controlled: the reload spinner unmounts this subtree, so an uncontrolled
          Tabs would snap back to «Товари замовлення» after add-invoice/pack-list. */}
      <Tabs
        className="supply-invoices-tabs"
        keepMounted={false}
        style={{ display: 'flex', flex: 1, flexDirection: 'column', minHeight: 0 }}
        value={model.activeTab}
        onChange={(value) => model.setPageState({ activeTab: value || 'products' })}
      >
        <Tabs.List style={{ flexShrink: 0 }}>
          <Tabs.Tab value="products" leftSection={<Package size={15} />}>{t('Товари замовлення')}</Tabs.Tab>
          <Tabs.Tab value="invoices" leftSection={<ReceiptText size={15} />}>{t('Інвойси')}</Tabs.Tab>
          <Tabs.Tab value="packlists" leftSection={<ClipboardList size={15} />} disabled={!model.selectedInvoice}>{t('Пак листи')}</Tabs.Tab>
        </Tabs.List>
        <ProductsPanel model={model} />
        <InvoicesPanel model={model} />
        <PackListsPanel model={model} />
      </Tabs>
    </Stack>
  )
}

function ProductsPanel({ model }: { model: DirectOrderInvoicesPageModel }) {
  const { t } = useI18n()
  const totalQuantity = model.orderItems.reduce((sum, item) => sum + (typeof item.Qty === 'number' ? item.Qty : 0), 0)
  const totalSum = model.orderItems.reduce((sum, item) => sum + (getOrderItemTotal(item) || 0), 0)

  return (
    <Tabs.Panel style={PANEL_FILL_STYLE} value="products" pt={8}>
      <Card className="app-section-card supply-invoices-table-card" withBorder radius="md" padding="sm" style={CARD_FILL_STYLE}>
        <Stack gap="md" style={{ flex: 1, minHeight: 0 }}>
          <Box className="supply-grid-fill" style={{ flex: 1, minHeight: 0 }}>
            <DataTable
              columns={model.orderItemColumns}
              data={model.orderRows}
              emptyText={t('Товарів немає')}
              getRowId={(item, index) => item.NetUid || String(item.Id || index)}
              isLoading={model.isLoading}
              layoutVersion="supply-direct-order-items-2"
              loadingText={t('Завантаження товарів')}
              minWidth={980}
              rowClassName={(item) => item.IsError ? 'data-table-row-warning' : undefined}
              showToolbar={false}
              tableId="supply-direct-order-items"
            />
          </Box>
          <SummaryLine
            items={[
              [t('Всього товарів'), formatNumber(model.orderItems.length)],
              [t('Вся кількість'), formatNumber(totalQuantity)],
              [t('Вся сума'), formatMoney(totalSum), getOrderCurrencyCode(model.order)],
            ]}
          />
        </Stack>
      </Card>
    </Tabs.Panel>
  )
}

function InvoicesPanel({ model }: { model: DirectOrderInvoicesPageModel }) {
  const { t } = useI18n()

  return (
    <Tabs.Panel style={PANEL_FILL_STYLE} value="invoices" pt={8}>
      <Card className="app-section-card supply-invoices-table-card" withBorder radius="md" padding="sm" style={CARD_FILL_STYLE}>
        <Stack gap={8} style={{ flex: 1, minHeight: 0 }}>
          <InvoiceSelector model={model} />
          <Stack gap={8} style={{ flex: 1, minHeight: 0 }}>
            {!model.isInvoiceLoading && (
              <QuantityBalanceSummary
                actualLabel={t('В інвойсах')}
                differenceLabel={t('Залишилось')}
                expectedLabel={t('У замовленні')}
                rows={model.invoiceBalanceRows}
              />
            )}
            <Box className="supply-grid-fill" style={{ flex: 1, minHeight: 0 }}>
              <DataTable
                columns={model.invoiceItemColumns}
                data={model.selectedInvoiceItems}
                emptyText={t('Рядків інвойсу немає')}
                getRowId={getInvoiceOrderItemRowId}
                isLoading={model.isInvoiceLoading || model.isLoading}
                layoutVersion="supply-direct-invoice-items-2"
                loadingText={t('Завантаження інвойсу')}
                minWidth={1080}
                rowClassName={(item) =>
                  model.invoiceBalanceByOrderItemKey.get(getInvoiceOrderItemOrderKey(item))?.isError
                    ? 'data-table-row-warning'
                    : undefined}
                showToolbar={false}
                tableId="supply-direct-invoice-items"
              />
            </Box>
          </Stack>
          {model.selectedInvoice && <InvoiceTotals invoice={model.selectedInvoice} order={model.order} />}
        </Stack>
      </Card>
    </Tabs.Panel>
  )
}

function InvoiceSelector({
  model,
  showDelete = true,
}: {
  model: DirectOrderInvoicesPageModel
  showDelete?: boolean
}) {
  const { t } = useI18n()

  return (
    <Group className="supply-invoice-selector-row" gap={8} wrap="wrap">
      {model.invoices.map((invoice) => {
        const currencyCode = getInvoiceCurrencyCode(invoice, model.order)

        return (
          <Group className="supply-invoice-selector-group" key={invoice.NetUid || invoice.Id} gap={4} wrap="nowrap">
            <Button
              className="supply-invoice-selector"
              data-selected={invoice.NetUid === model.selectedInvoiceNetId || undefined}
              aria-pressed={invoice.NetUid === model.selectedInvoiceNetId}
              disabled={model.isBusy}
              leftSection={invoice.NetUid === model.selectedInvoiceNetId ? <Check size={16} /> : <ReceiptText size={16} />}
              styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
              variant="default"
              onClick={() => {
                const invoiceNetId = invoice.NetUid || null
                const nextInvoice = getSelectedInvoice(invoiceNetId, model.invoiceDetailsByNetId, model.invoices)

                model.setPageState((current) => ({
                  invoiceRefreshSeq: current.invoiceRefreshSeq + 1,
                  selectedInvoiceNetId: invoiceNetId,
                  selectedPackListNetId: getValidPackListNetId(current.selectedPackListNetId, nextInvoice),
                }))
              }}
            >
              <span className="supply-invoice-selector-kind">{t('Інвойс')}</span>
              <TableChip tone="document" value={invoice.Number || t('Інвойс')} />
              <span className="supply-invoice-selector-date">{formatDate(invoice.DateFrom)}</span>
              {currencyCode && <TableChip tone="source" value={currencyCode} />}
            </Button>
            {showDelete && model.canRemoveInvoice && (
              <Can permission={PERMISSION_REMOVE_INVOICE}>
                <TableRowAction
                  action="delete"
                  disabled={model.isBusy}
                  label={t('Видалити')}
                  onClick={() => model.setPageState({ deleteInvoiceCandidate: invoice })}
                />
              </Can>
            )}
          </Group>
        )
      })}
    </Group>
  )
}

function PackListsPanel({ model }: { model: DirectOrderInvoicesPageModel }) {
  const { t } = useI18n()

  return (
    <Tabs.Panel style={PANEL_FILL_STYLE} value="packlists" pt={8}>
      <Card className="app-section-card supply-invoices-table-card" withBorder radius="md" padding="sm" style={CARD_FILL_STYLE}>
        <Stack gap={8} style={{ flex: 1, minHeight: 0 }}>
          {/* Legacy contract: pack lists are bound to an invoice, so the invoice
              selector is available here too (without the delete controls). */}
          <InvoiceSelector model={model} showDelete={false} />
          <Stack gap={8} style={{ flex: 1, minHeight: 0 }}>
            {!model.isInvoiceLoading && <PackListSelector model={model} />}
            {!model.isInvoiceLoading && (
              <QuantityBalanceSummary
                actualLabel={t('У пак листах')}
                differenceLabel={t('Залишилось')}
                expectedLabel={t('В інвойсі')}
                rows={model.packListBalanceRows}
              />
            )}
            <Box className="supply-grid-fill" style={{ flex: 1, minHeight: 0 }}>
              <DataTable
                columns={model.packListItemColumns}
                data={model.selectedPackListItems}
                emptyText={t('Рядків пак листа немає')}
                getRowId={getPackListOrderItemRowId}
                isLoading={model.isInvoiceLoading || model.isLoading}
                layoutVersion="supply-direct-pack-list-items-2"
                loadingText={t('Завантаження пак листа')}
                minWidth={1260}
                rowClassName={(item) =>
                  model.packListBalanceByInvoiceItemKey.get(getPackingListInvoiceItemKey(item))?.isError
                    ? 'data-table-row-warning'
                    : undefined}
                showToolbar={false}
                tableId="supply-direct-pack-list-items"
              />
            </Box>
          </Stack>
          <PackListTotals invoice={model.selectedInvoice} order={model.order} packList={model.selectedPackList} />
        </Stack>
      </Card>
    </Tabs.Panel>
  )
}

function PackListSelector({ model }: { model: DirectOrderInvoicesPageModel }) {
  const { t } = useI18n()

  const invoice = model.selectedInvoice
  if (!invoice) return null

  return (
    <Group className="supply-invoice-selector-row" gap={8} wrap="wrap">
      <Text fw={600} size="sm">
        {t('Пак листи інвойса № {number}', { number: invoice.Number || invoice.Id || invoice.NetUid })}
      </Text>
      <TableChip value={invoice.PackingLists?.length || 0} />
      {(invoice.PackingLists || []).map((packList) => (
        <Group className="supply-invoice-selector-group" key={packList.NetUid || packList.Id} gap={4} wrap="nowrap">
          <Button
            aria-pressed={packList.NetUid === model.selectedPackListNetId}
            className="supply-invoice-selector app-selection-surface"
            data-selected={packList.NetUid === model.selectedPackListNetId || undefined}
            disabled={model.isBusy}
            variant="default"
            onClick={() => model.setPageState({ selectedPackListNetId: packList.NetUid || null })}
          >
            {packList.NetUid === model.selectedPackListNetId && <span className="app-selection-surface__marker" aria-hidden="true" />}
            <span className="supply-invoice-selector-kind">{t('Пак лист')}</span>
            <TableChip tone="document" value={packList.No || packList.PlNo || packList.InvNo || t('Пак лист')} />
            <span className="supply-invoice-selector-date">{formatDate(packList.FromDate)}</span>
          </Button>
          {model.canAddPackList && (
            <Can permission={PERMISSION_ADD_PACK_LIST}>
              <TableRowAction
                action="edit"
                disabled={model.isBusy}
                label={t('Редагувати')}
                onClick={() => model.setPageState({ packListEditor: { packList } })}
              />
            </Can>
          )}
          {model.canRemovePackList && (
            <Can permission={PERMISSION_REMOVE_PACK_LIST}>
              <TableRowAction
                action="delete"
                disabled={model.isBusy}
                label={t('Видалити')}
                onClick={() => model.setPageState({ deletePackListCandidate: packList })}
              />
            </Can>
          )}
        </Group>
      ))}
    </Group>
  )
}

function DirectOrderInvoicesModals({ model }: { model: DirectOrderInvoicesPageModel }) {
  const { t } = useI18n()
  const hasOpenLazyModal = Boolean(
    (model.invoiceUploadOpen && model.canAddInvoice)
    || (model.packListUploadOpen && model.canAddPackList)
    || (model.canEditInvoice && model.invoiceEditor)
    || (model.canAddPackList && model.packListEditor),
  )

  return (
    <>
      {hasOpenLazyModal && (
        <Suspense fallback={null}>
          <LazyDirectOrderInvoicesModals
            canAddInvoice={model.canAddInvoice}
            canAddPackList={model.canAddPackList}
            canEditInvoice={model.canEditInvoice}
            invoiceEditor={model.invoiceEditor}
            invoiceUploadOpen={model.invoiceUploadOpen}
            invoices={model.invoices}
            initialPackListInvoiceNetId={model.activeTab === 'products' && model.invoices.length > 1 ? null : model.selectedInvoiceNetId}
            isSaving={model.isSaving}
            onCloseInvoiceEditor={() => model.setPageState({ invoiceEditor: null })}
            onCloseInvoiceUpload={() => model.setPageState({ invoiceUploadOpen: false })}
            onClosePackListEditor={() => model.setPageState({ packListEditor: null })}
            onClosePackListUpload={() => model.setPageState({ packListUploadOpen: false })}
            onSaveInvoiceMetadata={model.saveInvoiceMetadata}
            onSavePackListMetadata={model.savePackListMetadata}
            onSubmitInvoice={model.submitInvoice}
            onSubmitPackList={model.submitPackList}
            packListEditor={model.packListEditor}
            packListUploadOpen={model.packListUploadOpen}
          />
        </Suspense>
      )}
      {model.canRemoveInvoice && model.deleteInvoiceCandidate && (
        <DeleteModal
          isSaving={model.isSaving}
          opened
          title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Видалити інвойс')}</span>}
          value={model.deleteInvoiceCandidate.Number || ''}
          onClose={() => model.setPageState({ deleteInvoiceCandidate: null })}
          onConfirm={model.confirmDeleteInvoice}
        />
      )}
      {model.canRemovePackList && model.deletePackListCandidate && (
        <DeleteModal
          isSaving={model.isSaving}
          opened
          title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Видалити пак лист')}</span>}
          value={model.deletePackListCandidate.No || model.deletePackListCandidate.InvNo || ''}
          onClose={() => model.setPageState({ deletePackListCandidate: null })}
          onConfirm={model.confirmDeletePackList}
        />
      )}
      {model.productCardNetId && (
        <ProductCardModal
          loadProduct={getProductForOrderInvoices}
          productNetId={model.productCardNetId}
          onClose={() => model.setProductCardNetId(null)}
        />
      )}
    </>
  )
}

function DeleteModal({
  isSaving,
  opened,
  title,
  value,
  onClose,
  onConfirm,
}: {
  isSaving: boolean
  opened: boolean
  title: ReactNode
  value: string
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useI18n()

  return (
    <AppModal centered opened={opened} title={title} onClose={onClose}>
      <Stack className="app-compact-form" gap="md">
        <Text>{t('Видалити')} <Text span fw={600} style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>{value || ''}</Text>?</Text>
        <AppModalFooter>
          <Button disabled={isSaving} variant="default" onClick={onClose}>{t('Скасувати')}</Button>
          <Button color="red" leftSection={<Trash2 size={16} />} loading={isSaving} onClick={onConfirm}>{t('Видалити')}</Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}
