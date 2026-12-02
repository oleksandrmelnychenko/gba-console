import { Alert, Box, Button, Group, Select, Stack, Text, TextInput } from '@mantine/core'
import { CircleAlert, Pencil, Plus, RefreshCw, RotateCcw, Search } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useUrlQuerySync } from '../../../shared/routing/useUrlQuerySync'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { isMoneyValue } from '../../../shared/ui/moneyTypography'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { usePageBreadcrumb } from '../../../shared/ui/page-header-actions/pageHeaderActionsContext'
import { TableChip } from '../../../shared/ui/TableChip'
import '../../../shared/ui/console-table-page.css'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { SeoRosterTable } from '../components/SeoRosterTable'
import { SeoShopCardList, SeoShopDataSection } from '../components/SeoShopDataSection'
import { useOnlineShopSeoPageModel } from '../hooks/useOnlineShopSeoPageModel'
import {
  getOrderedSeoGeneralEntries,
  getSeoCommandSearchConfig,
  getSeoGeneralMatrixValue,
  getSeoTabFromSlug,
  getSeoTabHref,
  getSeoTabLoadingState,
  isSeoGeneralMatrixFieldEditable,
  isSeoTabSlug,
  SEO_GENERAL_MATRIX_SECTIONS,
  SEO_TAB_ICONS,
  SEO_TABS,
  SEO_VISIBLE_TABS,
  type SeoTab,
  validateStoragePriority,
} from '../onlineShopSeoHelpers'
import { getLocaleLabel } from '../utils'
import './online-shop-seo-page.css'

const LazyOnlineShopSeoOverlays = lazy(() =>
  import('./OnlineShopSeoOverlays').then((module) => ({ default: module.OnlineShopSeoOverlays })),
)

const SEO_SHOP_DATA_CLIENTS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: { right: ['actions'] },
  density: 'compact',
} satisfies DataTableDefaultLayout

const SEO_SHOP_DATA_STORAGES_TABLE_DEFAULT_LAYOUT = {
  columnPinning: { right: ['actions'] },
  density: 'compact',
} satisfies DataTableDefaultLayout

export function OnlineShopSeoPage() {
  return (
    <PermissionGate permissionKey={PermissionKeys.OnlineShopSeo.Page.View} fallback={<OnlineShopSeoPermissionDenied />}>
      <OnlineShopSeoPageContent />
    </PermissionGate>
  )
}

function OnlineShopSeoPermissionDenied() {
  const { t } = useI18n()

  return (
    <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
      {t('У вашої ролі немає права переглядати адміністрування інтернет-магазину.')}
    </Alert>
  )
}

function OnlineShopSeoPageContent() {
  const { t } = useI18n()
  const location = useLocation()
  const navigate = useNavigate()
  const { tab } = useParams<{ tab?: string }>()
  const activeTab = getSeoTabFromSlug(tab)
  const activeTabLabel = SEO_TABS.find((item) => item.value === activeTab)?.label || 'Загальна інформація та оплата'
  const setActiveTab = useCallback(
    (nextTab: SeoTab) => {
      navigate(getSeoTabHref(nextTab))
    },
    [navigate],
  )

  useEffect(() => {
    if (!isSeoTabSlug(tab)) {
      navigate(`${getSeoTabHref(activeTab)}${location.search}`, { replace: true })
    }
  }, [activeTab, location.search, navigate, tab])

  usePageBreadcrumb(t(activeTabLabel))

  const model = useOnlineShopSeoPageModel(activeTab, setActiveTab)

  useUrlQuerySync({
    q: model.activeTabSearchValue.trim() || null,
    target: activeTab === 'shop-data' && model.shopDataSearchTarget !== 'clients' ? model.shopDataSearchTarget : null,
  })

  return renderOnlineShopSeoPage(model)
}

function renderOnlineShopSeoPage(model: ReturnType<typeof useOnlineShopSeoPageModel>) {
  const {
    t, activeStorages, activeTab, allStorageColumns, allStorageSearchDraft,
    availableStorages, cardSearchDraft, cards, clientColumns, clientSearchDraft, clients,
    canAddStorage, canCreateContact, canDeleteContact, canEditContact, canEditGeneralInfo,
    canEditPaymentInfo, canEditSeoPage, canRemoveStorage, canSelectPaymentRegister,
    canSetStoragePriority, canToggleClient,
    contactColumns, contactFormValues, contactSearchDraft, contacts,
    ecommerceStorageColumns, ecommerceStorages, editingContact, editingGeneralLocale, error, formError, isCardsLoading,
    isClientsLoading, isContactEditorOpen, isImageUploading, isLoading, isPageEditorOpen, isSaving,
    isStorageDrawerOpen, isStoragesLoading, pageColumns, pageFormValues, pageRows, pageSearchDraft,
    paymentRegisterColumns, priorityStorageTarget, priorityValue, removeContactTarget,
    retailConfigurationValid, shopDataCards, shopDataClientColumns, shopDataClients, shopDataSearchDraft, shopDataSearchTarget, shopDataStorages,
    removeStorageTarget, settings, storageSearchDraft, closeContactEditor, closeGeneralLocaleEditor, closePageEditor,
    closePriorityEditor, handleAddStorage, handleContactImageChange, handleRemoveContact, handleRemoveStorage,
    handleSaveContact, handleSaveContactInfo, handleSavePage, handleSavePayment, handleSaveStoragePriority,
    handleSelectPaymentRegister, handleToggleOnlineShopClient, changeAllStorageSearch, changeCardSearch,
    changeClientSearch, changeContactSearch, changePageSearch, changeShopDataSearch, changeStorageSearch,
    openContactEditor, openGeneralLocaleEditor, openPageEditor, reload,
    resetAllStorageSearch, resetCardSearch, resetClientSearch, resetContactSearch, resetPageSearch,
    resetShopDataSearch,
    resetStorageSearch, setActiveTab, setContactField, setFormError, setPageField, setPriorityValue,
    setRemoveContactTarget, setRemoveStorageTarget, setStorageDrawerOpen,
    setShopDataSearchTarget,
  } = model
  const commandSearch = getSeoCommandSearchConfig(activeTab, {
    cardSearchDraft,
    changeCardSearch,
    changeClientSearch,
    changeContactSearch,
    changePageSearch,
    changeShopDataSearch,
    changeStorageSearch,
    clientSearchDraft,
    contactSearchDraft,
    pageSearchDraft,
    resetCardSearch,
    resetClientSearch,
    resetContactSearch,
    resetPageSearch,
    resetShopDataSearch,
    resetStorageSearch,
    setShopDataSearchTarget,
    shopDataSearchDraft,
    shopDataSearchTarget,
    storageSearchDraft,
  })
  const isActiveTabRefreshing = getSeoTabLoadingState(activeTab, {
    isCardsLoading,
    isClientsLoading,
    isLoading,
    isStoragesLoading,
  })
  const commandSummary = activeTab === 'shop-data'
    ? {
        description: 'Інтернет клієнти, банківські картки та склади в одному робочому екрані.',
        title: 'Дані магазину',
      }
    : {
        description: 'Контактна інформація та дані оплати для інтернет-магазину.',
        title: 'Основні налаштування',
      }
  const showCommandBar = !SEO_VISIBLE_TABS.some(({ value }) => value === activeTab)
  const isPatternFilterTab = activeTab === 'pages' || activeTab === 'contacts' || activeTab === 'shop-data'
  const createContactAction = canCreateContact ? (
    <Button
      color={CREATE_ACTION_COLOR}
      leftSection={<Plus size={14} />}
      size="sm"
      type="button"
      onClick={() => openContactEditor()}
    >
      {t('Новий контакт')}
    </Button>
  ) : null
  const addStorageAction = canAddStorage ? (
    <Button
      color={CREATE_ACTION_COLOR}
      leftSection={<Plus size={14} />}
      size="sm"
      type="button"
      onClick={() => canAddStorage && setStorageDrawerOpen(true)}
    >
      {t('Додати склад')}
    </Button>
  ) : null
  const headerAction = activeTab === 'warehouses' ? addStorageAction : null
  const generalEntries = getOrderedSeoGeneralEntries(settings)
  const generalEditorEntry = editingGeneralLocale
    ? settings.find((entry) => entry.locale === editingGeneralLocale) || null
    : null
  return (
    <Stack
      className={`seo-page console-table-page${isPatternFilterTab ? ` is-filtered is-${activeTab}` : ''}`}
      gap={8}
    >
      <Box className="seo-page-shell">
        {showCommandBar && (
          <div className="app-filter-bar seo-page-command-bar">
            {commandSearch ? (
              <div className={`seo-page-command-search${commandSearch.filterOptions ? ' has-filter' : ''}`}>
                {commandSearch.filterOptions && commandSearch.filterValue && commandSearch.onFilterChange ? (
                  <div className="app-filter-field seo-page-command-combo">
                    <Text className="app-filter-label seo-page-command-combo-label">{t(commandSearch.label)}</Text>
                    <div className="seo-page-command-combo-control">
                      <Select
                        classNames={{ dropdown: 'seo-toolbar-filter-dropdown' }}
                        allowDeselect={false}
                        aria-label={t(commandSearch.filterLabel || 'Шукати по')}
                        className="seo-page-command-combo-filter"
                        data={commandSearch.filterOptions.map((option) => ({
                          label: t(option.label),
                          value: option.value,
                        }))}
                        rightSectionWidth={24}
                        value={commandSearch.filterValue}
                        variant="unstyled"
                        onChange={(value) => commandSearch.onFilterChange?.(value || commandSearch.filterValue || '')}
                      />
                      <span className="seo-page-command-combo-divider" aria-hidden />
                      <TextInput
                        aria-label={t(commandSearch.label)}
                        className="seo-page-command-combo-input"
                        leftSection={<Search size={15} />}
                        placeholder={t(commandSearch.placeholder)}
                        value={commandSearch.value}
                        variant="unstyled"
                        onChange={(event) => commandSearch.onChange(event.currentTarget.value)}
                      />
                    </div>
                  </div>
                ) : (
                  <TextInput
                    className="seo-page-search-input"
                    leftSection={<Search size={15} />}
                    label={t(commandSearch.label)}
                    placeholder={t(commandSearch.placeholder)}
                    value={commandSearch.value}
                    onChange={(event) => commandSearch.onChange(event.currentTarget.value)}
                  />
                )}
              </div>
            ) : (
              <div className="seo-page-command-summary">
                <Text className="seo-page-command-summary-description">
                  {t(commandSummary.description)}
                </Text>
                <Text className="seo-page-command-summary-title">{t(commandSummary.title)}</Text>
              </div>
            )}
            <div className="app-filter-actions seo-page-toolbar-actions">
              {commandSearch && (
                <Button variant="default" color="gray" size="sm" leftSection={<RotateCcw size={16} />}
                  disabled={!commandSearch.value} onClick={commandSearch.onReset}>{t('Скинути')}</Button>
              )}
              <Button variant="default" color="gray" size="sm" leftSection={<RefreshCw size={16} />}
                loading={isActiveTabRefreshing} onClick={() => reload()}>{t('Оновити')}</Button>
              {headerAction}
            </div>
          </div>
        )}

        {error && (
          <Alert className={isPatternFilterTab ? 'console-table-alert' : undefined} color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        <div className="seo-page-workspace">
          <aside className="seo-page-rail" aria-label={t('Розділи')}>
            <div className="seo-page-nav">
              {SEO_VISIBLE_TABS.map((tab) => {
                const Icon = SEO_TAB_ICONS[tab.value]
                return (
                  <button
                    key={tab.value}
                    type="button"
                    className={`seo-page-nav-item online-shop-seo-nav-item${activeTab === tab.value ? ' is-active' : ''}`}
                    aria-pressed={activeTab === tab.value}
                    onClick={() => setActiveTab(tab.value)}
                  >
                    <Icon size={18} strokeWidth={1.8} aria-hidden />
                    <span className="online-shop-seo-nav-item-label">{t(tab.label)}</span>
                  </button>
                )
              })}
            </div>
          </aside>

          <section className="seo-page-panel">
            <Box className="seo-page-panel-body">
              {activeTab === 'pages' && (
                <Box className="seo-page-table-view">
                  <Stack className="seo-page-table-stack" gap="md">
                    <SeoRosterTable
                      columns={pageColumns}
                      columnsTemplate="minmax(280px, 1.25fr) minmax(180px, 0.74fr) minmax(140px, 0.64fr) 88px 138px 42px"
                      data={pageRows}
                      emptyText={t('Сторінок не знайдено')}
                      getRowClassName={(row) => (row.locale === 'ru' ? 'is-ru' : undefined)}
                      getRowId={(row, index) => `${row.locale}-${row.page.NetUid || row.page.Id || index}`}
                      isLoading={isLoading}
                      loadingText={t('Завантаження сторінок')}
                      fillHeight
                      minWidth={900}
                      onRowClick={canEditSeoPage ? openPageEditor : undefined}
                    />
                  </Stack>
                </Box>
              )}

              {activeTab === 'info-payment' && (
                <Box className="seo-general-content">
                  <div className="seo-matrix">
                    {generalEntries.length ? (
                      <div className="seo-settings-tree">
                        {generalEntries.map((entry, localeIndex) => (
                          <section
                            className={`seo-settings-tree-module${localeIndex > 0 ? ' is-separated' : ''}`}
                            key={entry.locale}
                          >
                            <div className="seo-settings-tree-module-header">
                              <div className="seo-settings-tree-module-title">
                                <TableChip value={getLocaleLabel(entry.locale)} tone="document" />
                              </div>
                              {(canEditGeneralInfo || canEditPaymentInfo) && (
                                <Button size="xs" variant="default" color="gray" leftSection={<Pencil size={14} />}
                                  aria-label={`${t('Редагувати')} ${entry.locale}`} disabled={isSaving}
                                  onClick={() => openGeneralLocaleEditor(entry)}>{t('Редагувати')}</Button>
                              )}
                            </div>

                            <div className="seo-settings-tree-node-list">
                              {SEO_GENERAL_MATRIX_SECTIONS.map((section) => {
                                return (
                                  <article className="seo-settings-tree-node" key={`${entry.locale}-${section.group}`}>
                                    <div className="seo-settings-tree-node-row">
                                      <div className="seo-settings-tree-node-title">
                                        <Text className="seo-settings-tree-node-name">{t(section.label)}</Text>
                                      </div>
                                    </div>

                                    <div className="seo-settings-tree-field-list">
                                      {section.fields.map((field) => {
                                        const value = getSeoGeneralMatrixValue(entry, field)
                                        const isMissingRecord = !isSeoGeneralMatrixFieldEditable(entry, field)
                                        const isMoney = !isMissingRecord && field.group === 'payment' &&
                                          (field.id === 'LowPrice' || field.id === 'FullPrice') && isMoneyValue(value)

                                        return (
                                          <div
                                            className={`seo-settings-tree-field${value ? '' : ' is-empty'}${isMissingRecord ? ' is-disabled' : ''}`}
                                            key={`${entry.locale}-${field.group}-${field.id}`}
                                          >
                                            <span className="seo-settings-tree-connector" aria-hidden />
                                            <div className="seo-settings-tree-field-content">
                                              <div className="seo-settings-tree-field-body">
                                                <Text className="seo-settings-tree-field-name">{t(field.label)}</Text>
                                              </div>
                                              <span className={`seo-settings-tree-field-value${isMoney ? ' app-money' : ''}`}>
                                                {value ? value : <TableChip value={t(isMissingRecord ? 'Запис відсутній' : 'Не заповнено')} />}
                                              </span>
                                            </div>
                                          </div>
                                        )
                                      })}
                                    </div>
                                  </article>
                                )
                              })}
                            </div>
                          </section>
                        ))}
                      </div>
                    ) : (
                      <div className="seo-matrix-empty">
                        <Text c="dimmed" size="sm">{t('Даних для редагування не знайдено')}</Text>
                      </div>
                    )}
                  </div>
                </Box>
              )}

              {activeTab === 'contacts' && (
                <Box className="seo-page-table-view">
                  <Stack className="seo-page-table-stack" gap="md">
                    <Group className="seo-page-inline-actions" justify="flex-end">
                      {createContactAction}
                    </Group>
                    <SeoRosterTable
                      columns={contactColumns}
                      columnsTemplate="minmax(240px, 1fr) 170px 220px 138px 94px"
                      data={contacts}
                      emptyText={t('Контактів не знайдено')}
                      getRowId={(contact, index) => String(contact.NetUid || contact.Id || index)}
                      isLoading={isLoading}
                      loadingText={t('Завантаження контактів')}
                      fillHeight
                      minWidth={862}
                      onRowClick={canEditContact ? openContactEditor : undefined}
                    />
                  </Stack>
                </Box>
              )}

              {activeTab === 'shop-data' && (
                <Box>
                  {!isClientsLoading && !isStoragesLoading && !retailConfigurationValid && (
                    <Alert color="red" icon={<CircleAlert size={18} />} mb="md" variant="light">
                      {t('Конфігурація магазину невалідна: виберіть інтернет-клієнта, активний договір якого збігається зі складом за організацією та режимом ПДВ. Інакше магазин не має складу для показу залишків та оформлення замовлення.')}
                    </Alert>
                  )}
                  <div className="seo-shop-data-grid">
                    <div className="seo-shop-data-column">
                      <SeoShopDataSection
                        className="is-clients"
                        count={shopDataClients.length}
                        hideCount
                        title={t('Інтернет клієнти')}
                      >
                        {(toolbarPortalTarget) => (
                          <DataTable
                            columns={shopDataClientColumns}
                            data={shopDataClients}
                            defaultLayout={SEO_SHOP_DATA_CLIENTS_TABLE_DEFAULT_LAYOUT}
                            distributeAvailableWidth
                            emptyText={t('Клієнтів не знайдено')}
                            getRowId={(client, index) => String(client.NetUid || client.Id || index)}
                            isLoading={isClientsLoading}
                            labels={{ loadingData: t('Завантаження клієнтів') }}
                            layoutVersion="online-shop-seo-shop-data-clients-2"
                            maxHeight={320}
                            minWidth={780}
                            rowClassName={() => (canToggleClient ? 'is-hoverable' : '')}
                            showLayoutControls
                            tableId="online-shop-seo-shop-data-clients"
                            toolbarPortalTarget={toolbarPortalTarget}
                            onRowClick={canToggleClient ? (client) => void handleToggleOnlineShopClient(client) : undefined}
                          />
                        )}
                      </SeoShopDataSection>

                      <SeoShopDataSection
                        action={addStorageAction}
                        className="is-storages"
                        count={shopDataStorages.length}
                        hideCount
                        title={t('Склади')}
                      >
                        {(toolbarPortalTarget) => (
                          <DataTable
                            columns={ecommerceStorageColumns}
                            data={shopDataStorages}
                            defaultLayout={SEO_SHOP_DATA_STORAGES_TABLE_DEFAULT_LAYOUT}
                            distributeAvailableWidth
                            emptyText={t('Активних складів не знайдено')}
                            getRowId={(storage, index) => String(storage.NetUid || storage.Id || index)}
                            isLoading={isStoragesLoading}
                            labels={{ loadingData: t('Завантаження складів') }}
                            layoutVersion="online-shop-seo-shop-data-storages-2"
                            maxHeight={320}
                            minWidth={680}
                            rowClassName={() => 'is-hoverable'}
                            showLayoutControls
                            tableId="online-shop-seo-shop-data-storages"
                            toolbarPortalTarget={toolbarPortalTarget}
                          />
                        )}
                      </SeoShopDataSection>
                    </div>

                    <SeoShopDataSection
                      count={shopDataCards.length}
                      hideCount
                      title={t('Банківські картки')}
                    >
                      <SeoShopCardList
                        cards={shopDataCards}
                        emptyText={t('Банківських карток не знайдено')}
                        isLoading={isCardsLoading}
                        isSaving={isSaving}
                        loadingText={t('Завантаження карток')}
                        onSelectCard={canSelectPaymentRegister ? handleSelectPaymentRegister : undefined}
                      />
                    </SeoShopDataSection>
                  </div>
                </Box>
              )}

              {activeTab === 'shop-clients' && (
                <Box>
                  <Stack gap="md">
                    <SeoRosterTable
                      columns={clientColumns}
                      columnsTemplate="118px minmax(250px, 1fr) 118px 170px 220px 118px 54px"
                      data={clients}
                      emptyText={t('Клієнтів не знайдено')}
                      getRowId={(client, index) => String(client.NetUid || client.Id || index)}
                      isLoading={isClientsLoading}
                      loadingText={t('Завантаження клієнтів')}
                      maxHeight="calc(100vh - 340px)"
                      minWidth={1048}
                      onRowClick={canToggleClient ? (client) => void handleToggleOnlineShopClient(client) : undefined}
                    />
                  </Stack>
                </Box>
              )}

              {activeTab === 'bank-cards' && (
                <Box>
                  <Stack gap="md">
                    <SeoRosterTable
                      columns={paymentRegisterColumns}
                      columnsTemplate="118px minmax(220px, 0.9fr) 88px minmax(210px, 1fr) minmax(190px, 0.85fr) minmax(240px, 1fr) 118px 54px"
                      data={cards}
                      emptyText={t('Банківських карток не знайдено')}
                      getRowId={(register, index) => String(register.NetUid || register.Id || index)}
                      isLoading={isCardsLoading}
                      loadingText={t('Завантаження карток')}
                      maxHeight="calc(100vh - 340px)"
                      minWidth={1236}
                      onRowClick={canSelectPaymentRegister ? (register) => void handleSelectPaymentRegister(register) : undefined}
                    />
                  </Stack>
                </Box>
              )}

              {activeTab === 'warehouses' && (
                <Box>
                  <Stack gap="md">
                    <SeoRosterTable
                      columns={ecommerceStorageColumns}
                      columnsTemplate="minmax(360px, 1fr) 118px 100px 82px"
                      data={activeStorages}
                      emptyText={t('Активних складів не знайдено')}
                      getRowClassName={() => 'is-hoverable'}
                      getRowId={(storage, index) => String(storage.NetUid || storage.Id || index)}
                      isLoading={isStoragesLoading}
                      loadingText={t('Завантаження складів')}
                      maxHeight="calc(100vh - 340px)"
                      minWidth={660}
                    />
                  </Stack>
                </Box>
              )}
            </Box>
          </section>
        </div>
      </Box>

      {(Boolean(generalEditorEntry && (canEditGeneralInfo || canEditPaymentInfo))
        || (isPageEditorOpen && canEditSeoPage)
        || (isContactEditorOpen && (editingContact ? canEditContact : canCreateContact))
        || Boolean(removeContactTarget && canDeleteContact)
        || Boolean(priorityStorageTarget && canSetStoragePriority)
        || Boolean(removeStorageTarget && canRemoveStorage)
        || (isStorageDrawerOpen && canAddStorage)) && (
        <Suspense fallback={null}>
          <LazyOnlineShopSeoOverlays
            allStorageSearchDraft={allStorageSearchDraft}
            allStoragesTable={
              isStorageDrawerOpen && canAddStorage ? (
                <SeoRosterTable
                  columns={allStorageColumns}
                  columnsTemplate="minmax(360px, 1fr) 118px 100px 64px"
                  data={availableStorages}
                  emptyText={t('Складів не знайдено')}
                  getRowId={(storage, index) => String(storage.NetUid || storage.Id || index)}
                  isLoading={isStoragesLoading}
                  loadingText={t('Завантаження складів')}
                  minWidth={642}
                  onRowClick={canAddStorage ? (storage) => void handleAddStorage(storage) : undefined}
                />
              ) : null
            }
            canAddStorage={canAddStorage}
            canCreateContact={canCreateContact}
            canDeleteContact={canDeleteContact}
            canEditContact={canEditContact}
            canEditGeneralInfo={canEditGeneralInfo}
            canEditPaymentInfo={canEditPaymentInfo}
            canEditSeoPage={canEditSeoPage}
            canRemoveStorage={canRemoveStorage}
            canSetStoragePriority={canSetStoragePriority}
            changeAllStorageSearch={changeAllStorageSearch}
            closeContactEditor={closeContactEditor}
            closeGeneralLocaleEditor={closeGeneralLocaleEditor}
            closePageEditor={closePageEditor}
            closePriorityEditor={closePriorityEditor}
            contactFormValues={contactFormValues}
            editingContact={editingContact}
            formError={formError}
            generalEditorEntry={generalEditorEntry}
            handleContactImageChange={handleContactImageChange}
            handleRemoveContact={handleRemoveContact}
            handleRemoveStorage={handleRemoveStorage}
            handleSaveContact={handleSaveContact}
            handleSaveContactInfo={handleSaveContactInfo}
            handleSavePage={handleSavePage}
            handleSavePayment={handleSavePayment}
            handleSaveStoragePriority={handleSaveStoragePriority}
            isContactEditorOpen={isContactEditorOpen}
            isImageUploading={isImageUploading}
            isPageEditorOpen={isPageEditorOpen}
            isSaving={isSaving}
            isStorageDrawerOpen={isStorageDrawerOpen}
            onPriorityInputChange={(nextValue) => {
              setPriorityValue(nextValue)
              setFormError(priorityStorageTarget ? validateStoragePriority(nextValue, priorityStorageTarget, ecommerceStorages) : null)
            }}
            pageFormValues={pageFormValues}
            priorityStorageTarget={priorityStorageTarget}
            priorityValue={priorityValue}
            removeContactTarget={removeContactTarget}
            removeStorageTarget={removeStorageTarget}
            resetAllStorageSearch={resetAllStorageSearch}
            setContactField={setContactField}
            setPageField={setPageField}
            setRemoveContactTarget={setRemoveContactTarget}
            setRemoveStorageTarget={setRemoveStorageTarget}
            setStorageDrawerOpen={setStorageDrawerOpen}
          />
        </Suspense>
      )}
    </Stack>
  )
}
