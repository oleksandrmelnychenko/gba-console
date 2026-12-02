import { Avatar } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Hash, Link, Phone } from 'lucide-react'
import { type FormEvent, useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import {
  readInitialUrlSearchParams,
  readUrlEnumParam,
} from '../../../shared/routing/useUrlQuerySync'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { usePermissions } from '../../auth/usePermissions'
import {
  addEcommerceStorage,
  createSeoContact,
  getAllOnlineShopStorages,
  getEcommerceStorages,
  getOnlineShopClients,
  getOnlineShopPaymentRegisters,
  getOnlineShopSeoSettings,
  removeEcommerceStorage,
  removeSeoContact,
  selectOnlineShopPaymentRegister,
  toggleOnlineShopClient,
  updateEcommerceStoragePriority,
  updateSeoContact,
  updateSeoContactInfo,
  updateSeoPage,
  updateSeoPaymentInfo,
  uploadSeoContactImage,
} from '../api/onlineShopSeoApi'
import {
  SeoTableActionCell,
  SeoTableContactProfileCell,
  SeoTableDateCell,
  SeoTableLocaleTag,
  SeoTableMutedCell,
  SeoTablePrimaryCell,
  SeoTableRoleLikeCell,
  SeoTableStatusPill,
  SeoTableStorageCell,
  SeoTableTag,
  SeoTableTextCell,
} from '../components/SeoRosterTable'
import {
  EMPTY_CONTACT_FORM_VALUES,
  EMPTY_PAGE_FORM_VALUES,
  filterContacts,
  filterOnlineShopClients,
  filterPageRows,
  filterPaymentRegisters,
  filterStorages,
  getClientDisplayName,
  getClientInitials,
  getClientPhone,
  getOnlineShopClientAgreementCurrencyCode,
  getOnlineShopClientAgreementName,
  getOnlineShopClientAgreementOrganizationName,
  getOnlineShopClientAgreementPricingName,
  getOnlineShopClientAgreementVatMode,
  getOrganizationName,
  getPaymentRegisterCurrency,
  isStorageActive,
  markEcommerceStorages,
  SEO_SHOP_DATA_SEARCH_TARGETS,
  type SeoRosterColumn,
  type SeoShopDataSearchTarget,
  type SeoTab,
  shortText,
  sortStoragesByPriority,
  validateStoragePriority,
} from '../onlineShopSeoHelpers'
import { hasCompatibleEcommerceStorage, hasValidRetailConfiguration } from '../retailConfiguration'
import type {
  OnlineShopClient,
  OnlineShopPaymentRegister,
  OnlineShopStorage,
  SeoContact,
  SeoContactFormValues,
  SeoContactInfo,
  SeoLocaleEntry,
  SeoPageRow,
  SeoPaymentFormValues,
  SeoRetailPaymentInfo,
  SeoContactInfoFormValues,
} from '../types'
import {
  contactToFormValues,
  displayValue,
  formatDateTime,
  getAllPageRows,
  getLocaleLabel,
  getPageTitle,
  getSeoContactDisplayName,
  getUniqueContacts,
  hasPaymentRecord,
  pageToFormValues,
  validateContact,
  validatePage,
} from '../utils'

export function useOnlineShopSeoPageModel(activeTab: SeoTab, setActiveTab: (tab: SeoTab) => void) {
  const { t } = useI18n()
  const location = useLocation()
  const { can } = usePermissions()
  const initialUrlParams = useMemo(() => readInitialUrlSearchParams(location), []) // eslint-disable-line react-hooks/exhaustive-deps
  const initialSearch = initialUrlParams.get('q') ?? ''
  const canEditSeoPage = can(PermissionKeys.OnlineShopSeo.SeoPage.Edit)
  const canEditGeneralInfo = can(PermissionKeys.OnlineShopSeo.GeneralInfo.Edit)
  const canEditPaymentInfo = can(PermissionKeys.OnlineShopSeo.PaymentInfo.Edit)
  const canCreateContact = can(PermissionKeys.OnlineShopSeo.Contact.Create)
  const canEditContact = can(PermissionKeys.OnlineShopSeo.Contact.Edit)
  const canDeleteContact = can(PermissionKeys.OnlineShopSeo.Contact.Delete)
  const canToggleClient = can(PermissionKeys.OnlineShopSeo.Client.Toggle)
  const canSelectPaymentRegister = can(PermissionKeys.OnlineShopSeo.PaymentRegister.Select)
  const canAddStorage = can(PermissionKeys.OnlineShopSeo.Storage.Add)
  const canRemoveStorage = can(PermissionKeys.OnlineShopSeo.Storage.Remove)
  const canSetStoragePriority = can(PermissionKeys.OnlineShopSeo.Storage.SetPriority)
  const [settings, setSettings] = useValueState<SeoLocaleEntry[]>([])
  const [pageSearchDraft, setPageSearchDraft] = useValueState(activeTab === 'pages' ? initialSearch : '')
  const [pageSearchValue, setPageSearchValue] = useValueState(activeTab === 'pages' ? initialSearch : '')
  const [contactSearchDraft, setContactSearchDraft] = useValueState(activeTab === 'contacts' ? initialSearch : '')
  const [contactSearchValue, setContactSearchValue] = useValueState(activeTab === 'contacts' ? initialSearch : '')
  const [clientSearchDraft, setClientSearchDraft] = useValueState(activeTab === 'shop-clients' ? initialSearch : '')
  const [clientSearchValue, setClientSearchValue] = useValueState(activeTab === 'shop-clients' ? initialSearch : '')
  const [cardSearchDraft, setCardSearchDraft] = useValueState(activeTab === 'bank-cards' ? initialSearch : '')
  const [cardSearchValue, setCardSearchValue] = useValueState(activeTab === 'bank-cards' ? initialSearch : '')
  const [storageSearchDraft, setStorageSearchDraft] = useValueState(activeTab === 'warehouses' ? initialSearch : '')
  const [storageSearchValue, setStorageSearchValue] = useValueState(activeTab === 'warehouses' ? initialSearch : '')
  const [allStorageSearchDraft, setAllStorageSearchDraft] = useValueState('')
  const [allStorageSearchValue, setAllStorageSearchValue] = useValueState('')
  const [shopDataSearchDraft, setShopDataSearchDraft] = useValueState(activeTab === 'shop-data' ? initialSearch : '')
  const [shopDataSearchValue, setShopDataSearchValue] = useValueState(activeTab === 'shop-data' ? initialSearch : '')
  const [shopDataSearchTarget, setShopDataSearchTarget] = useValueState<SeoShopDataSearchTarget>(() =>
    readUrlEnumParam(initialUrlParams, 'target', SEO_SHOP_DATA_SEARCH_TARGETS, 'clients'),
  )
  const activeTabSearchValue = useMemo(() => {
    switch (activeTab) {
      case 'pages':
        return pageSearchValue
      case 'contacts':
        return contactSearchValue
      case 'shop-data':
        return shopDataSearchValue
      case 'shop-clients':
        return clientSearchValue
      case 'bank-cards':
        return cardSearchValue
      case 'warehouses':
        return storageSearchValue
      default:
        return ''
    }
  }, [activeTab, cardSearchValue, clientSearchValue, contactSearchValue, pageSearchValue, shopDataSearchValue, storageSearchValue])
  const [editingGeneralLocale, setEditingGeneralLocale] = useValueState<string | null>(null)
  const [onlineShopClients, setOnlineShopClients] = useValueState<OnlineShopClient[]>([])
  const [paymentRegisters, setPaymentRegisters] = useValueState<OnlineShopPaymentRegister[]>([])
  const [ecommerceStorages, setEcommerceStorages] = useValueState<OnlineShopStorage[]>([])
  const [allStorages, setAllStorages] = useValueState<OnlineShopStorage[]>([])
  const [selectedPageRow, setSelectedPageRow] = useReducer(
    (_row: SeoPageRow | null, nextRow: SeoPageRow | null) => nextRow,
    null,
  )
  const [pageFormValues, setPageFormValues] = useValueState(EMPTY_PAGE_FORM_VALUES)
  const [editingContact, setEditingContact] = useValueState<SeoContact | null>(null)
  const [contactFormValues, setContactFormValues] = useValueState<SeoContactFormValues>(EMPTY_CONTACT_FORM_VALUES)
  const [removeContactTarget, setRemoveContactTarget] = useValueState<SeoContact | null>(null)
  const [removeStorageTarget, setRemoveStorageTarget] = useValueState<OnlineShopStorage | null>(null)
  const [priorityStorageTarget, setPriorityStorageTarget] = useValueState<OnlineShopStorage | null>(null)
  const [priorityValue, setPriorityValue] = useValueState('')
  const [error, setError] = useValueState<string | null>(null)
  const [formError, setFormError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [isClientsLoading, setClientsLoading] = useValueState(true)
  const [isCardsLoading, setCardsLoading] = useValueState(true)
  const [isStoragesLoading, setStoragesLoading] = useValueState(true)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [isImageUploading, setImageUploading, tryStartImageUploading] = useBusyState()
  const [isPageEditorOpen, setPageEditorOpen] = useValueState(false)
  const [isContactEditorOpen, setContactEditorOpen] = useValueState(false)
  const [isStorageDrawerOpen, setStorageDrawerOpen] = useValueState(false)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const shouldFetchShopData = activeTab === 'shop-data'
    || activeTab === 'shop-clients'
    || activeTab === 'bank-cards'
    || activeTab === 'warehouses'
    || isStorageDrawerOpen
  const clientsLoadedKeyRef = useRef<number | null>(null)
  const cardsLoadedKeyRef = useRef<number | null>(null)
  const storagesLoadedKeyRef = useRef<number | null>(null)
  const actionHandlersRef = useRef<{
    handleAddStorage: (storage: OnlineShopStorage) => Promise<void>
    handleSelectPaymentRegister: (register: OnlineShopPaymentRegister) => Promise<void>
    handleToggleOnlineShopClient: (client: OnlineShopClient) => Promise<void>
  }>({
    handleAddStorage: async () => {},
    handleSelectPaymentRegister: async () => {},
    handleToggleOnlineShopClient: async () => {},
  })

  const pageRows = useMemo(
    () => filterPageRows(getAllPageRows(settings), pageSearchValue),
    [pageSearchValue, settings],
  )
  const contacts = useMemo(
    () => filterContacts(getUniqueContacts(settings), contactSearchValue),
    [contactSearchValue, settings],
  )
  const clients = useMemo(
    () => filterOnlineShopClients(onlineShopClients, clientSearchValue),
    [clientSearchValue, onlineShopClients],
  )
  const cards = useMemo(
    () => filterPaymentRegisters(paymentRegisters, cardSearchValue),
    [cardSearchValue, paymentRegisters],
  )
  const activeStorages = useMemo(
    () => filterStorages(ecommerceStorages, storageSearchValue),
    [ecommerceStorages, storageSearchValue],
  )
  const availableStorages = useMemo(
    () => filterStorages(markEcommerceStorages(allStorages, ecommerceStorages), allStorageSearchValue),
    [allStorageSearchValue, allStorages, ecommerceStorages],
  )
  const shopDataClients = useMemo(
    () => (shopDataSearchTarget === 'clients' ? filterOnlineShopClients(onlineShopClients, shopDataSearchValue) : onlineShopClients),
    [onlineShopClients, shopDataSearchTarget, shopDataSearchValue],
  )
  const shopDataCards = useMemo(
    () => (shopDataSearchTarget === 'bank-cards' ? filterPaymentRegisters(paymentRegisters, shopDataSearchValue) : paymentRegisters),
    [paymentRegisters, shopDataSearchTarget, shopDataSearchValue],
  )
  const shopDataStorages = useMemo(
    () => (shopDataSearchTarget === 'storages' ? filterStorages(ecommerceStorages, shopDataSearchValue) : ecommerceStorages),
    [ecommerceStorages, shopDataSearchTarget, shopDataSearchValue],
  )
  const retailConfigurationValid = useMemo(
    () => hasValidRetailConfiguration(onlineShopClients, ecommerceStorages),
    [ecommerceStorages, onlineShopClients],
  )
  const openPageEditor = useCallback((row: SeoPageRow) => {
    if (!canEditSeoPage) {
      return
    }

    setSelectedPageRow(row)
    setPageFormValues(pageToFormValues(row.page))
    setFormError(null)
    setPageEditorOpen(true)
  }, [canEditSeoPage, setFormError, setPageEditorOpen, setPageFormValues])

  const openContactEditor = useCallback((contact?: SeoContact) => {
    if (contact ? !canEditContact : !canCreateContact) {
      return
    }

    setEditingContact(contact || null)
    setContactFormValues(contactToFormValues(contact))
    setFormError(null)
    setContactEditorOpen(true)
  }, [canCreateContact, canEditContact, setContactEditorOpen, setContactFormValues, setEditingContact, setFormError])

  const requestRemoveContact = useCallback((contact: SeoContact) => {
    if (!canDeleteContact) {
      return
    }

    setRemoveContactTarget(contact)
    setContactEditorOpen(false)
    setFormError(null)
  }, [canDeleteContact, setContactEditorOpen, setFormError, setRemoveContactTarget])

  const openPriorityEditor = useCallback((storage: OnlineShopStorage) => {
    if (!canSetStoragePriority) {
      return
    }

    setPriorityStorageTarget(storage)
    setPriorityValue(String(storage.RetailPriority ?? ''))
    setFormError(null)
  }, [canSetStoragePriority, setFormError, setPriorityStorageTarget, setPriorityValue])

  const requestRemoveStorage = useCallback((storage: OnlineShopStorage) => {
    if (!canRemoveStorage) {
      return
    }

    setRemoveStorageTarget(storage)
    setFormError(null)
  }, [canRemoveStorage, setFormError, setRemoveStorageTarget])

  const pageColumns = useMemo<SeoRosterColumn<SeoPageRow>[]>(
    () => [
      {
        id: 'page',
        header: 'Сторінка',
        width: 250,
        minWidth: 180,
        accessor: (row) => getPageTitle(row.page),
        cell: (row) => (
          <SeoTablePrimaryCell
            subtitle={shortText(row.page.Description, 120)}
            title={displayValue(getPageTitle(row.page))}
          />
        ),
      },
      {
        id: 'url',
        header: 'URL',
        width: 220,
        minWidth: 180,
        accessor: (row) => row.page.Url,
        cell: (row) => (
          <SeoTableRoleLikeCell icon={<Link size={14} />} tone="url">
            {displayValue(row.page.Url)}
          </SeoTableRoleLikeCell>
        ),
      },
      {
        id: 'title',
        header: 'Title',
        width: 260,
        minWidth: 220,
        accessor: (row) => row.page.Title,
        cell: (row) => (
          <SeoTableTextCell primary={shortText(row.page.Title, 120)} />
        ),
      },
      {
        id: 'locale',
        header: 'Мова',
        width: 96,
        minWidth: 84,
        accessor: (row) => row.locale,
        cell: (row) => <SeoTableLocaleTag>{getLocaleLabel(row.locale)}</SeoTableLocaleTag>,
      },
      {
        id: 'updated',
        header: 'Оновлено',
        width: 152,
        minWidth: 132,
        accessor: (row) => formatDateTime(row.page.Updated),
        cell: (row) => <SeoTableDateCell value={row.page.Updated} />,
      },
      {
        id: 'actions',
        header: '',
        width: 58,
        minWidth: 58,
        maxWidth: 58,
        align: 'center',
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (row) => (
          <SeoTableActionCell>
            {canEditSeoPage && <TableRowAction action="edit" label={t('Редагувати')} onClick={() => openPageEditor(row)} />}
          </SeoTableActionCell>
        ),
      },
    ],
    [canEditSeoPage, openPageEditor, t],
  )

  const contactColumns = useMemo<SeoRosterColumn<SeoContact>[]>(
    () => [
      {
        id: 'contact',
        header: 'Контакт',
        width: 260,
        minWidth: 220,
        accessor: getSeoContactDisplayName,
        cell: (contact) => <SeoTableContactProfileCell contact={contact} />,
      },
      {
        id: 'phone',
        header: 'Телефон',
        width: 180,
        minWidth: 150,
        accessor: (contact) => contact.Phone,
        cell: (contact) => (
          <SeoTableRoleLikeCell icon={<Phone size={14} />}>
            {displayValue(contact.Phone)}
          </SeoTableRoleLikeCell>
        ),
      },
      {
        id: 'email',
        header: 'E-mail',
        width: 240,
        minWidth: 190,
        accessor: (contact) => contact.Email,
        cell: (contact) => <SeoTableMutedCell tone="strong">{displayValue(contact.Email)}</SeoTableMutedCell>,
      },
      {
        id: 'updated',
        header: 'Оновлено',
        width: 152,
        minWidth: 132,
        accessor: (contact) => formatDateTime(contact.Updated),
        cell: (contact) => <SeoTableDateCell value={contact.Updated} />,
      },
      {
        id: 'actions',
        header: '',
        width: 94,
        minWidth: 94,
        maxWidth: 94,
        align: 'center',
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (contact) => (
          <SeoTableActionCell>
            {canEditContact && (
              <TableRowAction
                action="edit"
                label={t('Редагувати')}
                onClick={() => openContactEditor(contact)}
              />
            )}
            {canDeleteContact && (
              <TableRowAction
                action="delete"
                disabled={!contact.NetUid}
                label={t('Видалити')}
                onClick={() => requestRemoveContact(contact)}
              />
            )}
          </SeoTableActionCell>
        ),
      },
    ],
    [canDeleteContact, canEditContact, openContactEditor, requestRemoveContact, t],
  )

  const clientColumns = useMemo<SeoRosterColumn<OnlineShopClient>[]>(
    () => [
      {
        id: 'status',
        header: 'Статус',
        width: 132,
        minWidth: 118,
        accessor: (client) => Boolean(client.IsForRetail),
        cell: (client) => {
          const compatible = hasCompatibleEcommerceStorage(client, ecommerceStorages)
          return (
            <SeoTableStatusPill
              active={Boolean(client.IsForRetail && compatible)}
              activeLabel="Активний"
              inactiveLabel={client.IsForRetail ? 'Немає сумісного складу' : 'Не активний'}
            />
          )
        },
      },
      {
        id: 'client',
        header: 'Клієнт',
        width: 280,
        minWidth: 220,
        accessor: (client) => getClientDisplayName(client),
        cell: (client) => (
          <SeoTablePrimaryCell
            avatar={(
              <Avatar className="seo-table-avatar" radius="xl">
                {getClientInitials(client)}
              </Avatar>
            )}
            title={displayValue(getClientDisplayName(client))}
          />
        ),
      },
      {
        id: 'clientNumber',
        header: 'Номер',
        width: 140,
        minWidth: 110,
        accessor: (client) => client.ClientNumber,
        cell: (client) => <SeoTableTag>{displayValue(client.ClientNumber)}</SeoTableTag>,
      },
      {
        id: 'phone',
        header: 'Телефон',
        width: 180,
        minWidth: 150,
        accessor: (client) => getClientPhone(client),
        cell: (client) => <SeoTableTextCell primary={displayValue(getClientPhone(client))} />,
      },
      {
        id: 'email',
        header: 'E-mail',
        width: 240,
        minWidth: 190,
        accessor: (client) => client.EmailAddress,
        cell: (client) => <SeoTableMutedCell>{displayValue(client.EmailAddress)}</SeoTableMutedCell>,
      },
      {
        id: 'clientActive',
        header: 'Активність',
        width: 128,
        minWidth: 118,
        accessor: (client) => Boolean(client.IsActive),
        cell: (client) => <SeoTableStatusPill active={Boolean(client.IsActive)} activeLabel="Активний" inactiveLabel="Не активний" />,
      },
      {
        id: 'actions',
        header: '',
        width: 70,
        minWidth: 70,
        maxWidth: 70,
        align: 'center',
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (client) => (
          <SeoTableActionCell>
            {canToggleClient && (
              <TableRowAction
                action={client.IsForRetail ? 'cancel' : 'confirm'}
                disabled={!client.NetUid || isSaving}
                label={client.IsForRetail ? t('Вимкнути') : t('Увімкнути')}
                onClick={() => void actionHandlersRef.current.handleToggleOnlineShopClient(client)}
              />
            )}
          </SeoTableActionCell>
        ),
      },
    ],
    [canToggleClient, ecommerceStorages, isSaving, t],
  )

  const shopDataClientColumns = useMemo<DataTableColumn<OnlineShopClient>[]>(
    () => [
      {
        id: 'client',
        header: 'Клієнт',
        width: 168,
        minWidth: 148,
        accessor: (client) => getClientDisplayName(client),
        cell: (client) => (
          <SeoTablePrimaryCell
            avatar={(
              <Avatar className="seo-table-avatar" radius="xl">
                {getClientInitials(client)}
              </Avatar>
            )}
            title={displayValue(client.FullName || getClientDisplayName(client))}
          />
        ),
      },
      {
        id: 'agreement',
        header: 'Договір / організація',
        width: 218,
        minWidth: 190,
        accessor: (client) => getOnlineShopClientAgreementName(client),
        cell: (client) => (
          <SeoTablePrimaryCell
            subtitle={<TableChip tone="product" value={displayValue(getOnlineShopClientAgreementOrganizationName(client))} />}
            title={<TableChip value={displayValue(getOnlineShopClientAgreementName(client))} />}
          />
        ),
      },
      {
        id: 'currency',
        header: 'Валюта',
        width: 76,
        minWidth: 68,
        accessor: (client) => getOnlineShopClientAgreementCurrencyCode(client),
        cell: (client) => (
          <TableChip tone="source" value={displayValue(getOnlineShopClientAgreementCurrencyCode(client))} />
        ),
      },
      {
        id: 'pricing',
        header: 'Тип ціни',
        width: 110,
        minWidth: 94,
        accessor: (client) => getOnlineShopClientAgreementPricingName(client),
        cell: (client) => (
          <SeoTableTextCell primary={displayValue(getOnlineShopClientAgreementPricingName(client))} />
        ),
      },
      {
        id: 'vat',
        header: 'Оподаткування',
        width: 116,
        minWidth: 102,
        accessor: (client) => getOnlineShopClientAgreementVatMode(client),
        cell: (client) => <SeoTableTag>{displayValue(getOnlineShopClientAgreementVatMode(client))}</SeoTableTag>,
      },
      {
        id: 'status',
        header: 'Статус',
        width: 104,
        minWidth: 92,
        accessor: (client) => Boolean(client.IsForRetail),
        cell: (client) => (
          <SeoTableStatusPill
            active={Boolean(client.IsForRetail && hasCompatibleEcommerceStorage(client, ecommerceStorages))}
            activeLabel="Активний"
            inactiveLabel={client.IsForRetail ? 'Немає сумісного складу' : 'Не активний'}
          />
        ),
      },
      {
        id: 'actions',
        header: '',
        width: 58,
        minWidth: 58,
        maxWidth: 58,
        align: 'center',
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        rowActions: true,
        cell: (client) => (
          <SeoTableActionCell>
            {canToggleClient && (
              <TableRowAction
                action={client.IsForRetail ? 'cancel' : 'confirm'}
                disabled={!client.NetUid || isSaving}
                label={client.IsForRetail ? t('Вимкнути') : t('Увімкнути')}
                onClick={() => void actionHandlersRef.current.handleToggleOnlineShopClient(client)}
              />
            )}
          </SeoTableActionCell>
        ),
      },
    ],
    [canToggleClient, ecommerceStorages, isSaving, t],
  )

  const paymentRegisterColumns = useMemo<SeoRosterColumn<OnlineShopPaymentRegister>[]>(
    () => [
      {
        id: 'status',
        header: 'Статус',
        width: 128,
        minWidth: 116,
        accessor: (register) => Boolean(register.IsSelected),
        cell: (register) => <SeoTableStatusPill active={Boolean(register.IsSelected)} activeLabel="Активна" inactiveLabel="Не активна" />,
      },
      {
        id: 'accountNumber',
        header: 'Рахунок',
        width: 180,
        minWidth: 150,
        accessor: (register) => register.AccountNumber || register.IBAN,
        cell: (register) => (
          <SeoTablePrimaryCell
            title={displayValue(register.AccountNumber || register.IBAN)}
          />
        ),
      },
      {
        id: 'currency',
        header: 'Валюта',
        width: 112,
        minWidth: 92,
        accessor: (register) => getPaymentRegisterCurrency(register),
        cell: (register) => <TableChip tone="source" value={displayValue(getPaymentRegisterCurrency(register))} />,
      },
      {
        id: 'name',
        header: 'Назва',
        width: 240,
        minWidth: 190,
        accessor: (register) => register.Name,
        cell: (register) => <SeoTableTextCell primary={displayValue(register.Name)} />,
      },
      {
        id: 'bankName',
        header: 'Банк',
        width: 220,
        minWidth: 180,
        accessor: (register) => register.BankName,
        cell: (register) => <SeoTableMutedCell>{displayValue(register.BankName)}</SeoTableMutedCell>,
      },
      {
        id: 'organization',
        header: 'Організація',
        width: 280,
        minWidth: 220,
        accessor: (register) => getOrganizationName(register.Organization),
        cell: (register) => <TableChip tone="product" value={displayValue(getOrganizationName(register.Organization))} />,
      },
      {
        id: 'registerActive',
        header: 'Активність',
        width: 128,
        minWidth: 118,
        accessor: (register) => Boolean(register.IsActive),
        cell: (register) => <SeoTableStatusPill active={Boolean(register.IsActive)} activeLabel="Активна" inactiveLabel="Не активна" />,
      },
      {
        id: 'actions',
        header: '',
        width: 70,
        minWidth: 70,
        maxWidth: 70,
        align: 'center',
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (register) => (
          <SeoTableActionCell>
            {canSelectPaymentRegister && (
              <TableRowAction
                action="select"
                disabled={!register.NetUid || isSaving}
                label={t('Обрати')}
                tone={register.IsSelected ? 'success' : 'neutral'}
                onClick={() => void actionHandlersRef.current.handleSelectPaymentRegister(register)}
              />
            )}
          </SeoTableActionCell>
        ),
      },
    ],
    [canSelectPaymentRegister, isSaving, t],
  )

  const ecommerceStorageColumns = useMemo<DataTableColumn<OnlineShopStorage>[]>(
    () => [
      {
        id: 'storage',
        header: 'Склад',
        width: 420,
        minWidth: 320,
        accessor: (storage) => storage.Name,
        cell: (storage) => <SeoTableStorageCell storage={storage} />,
      },
      {
        id: 'priority',
        header: 'Пріоритет',
        width: 112,
        minWidth: 100,
        accessor: (storage) => Number(storage.RetailPriority || 0),
        cell: (storage) => (
          <SeoTableRoleLikeCell icon={<Hash size={14} />} tone="url">
            {displayValue(storage.RetailPriority)}
          </SeoTableRoleLikeCell>
        ),
      },
      {
        id: 'status',
        header: 'Статус',
        width: 126,
        minWidth: 112,
        accessor: (storage) => Boolean(storage.ForEcommerce),
        cell: (storage) => <SeoTableStatusPill active={Boolean(storage.ForEcommerce)} activeLabel="Активний" inactiveLabel="Не активний" />,
      },
      {
        id: 'actions',
        header: '',
        width: 104,
        minWidth: 104,
        maxWidth: 104,
        align: 'center',
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        rowActions: true,
        cell: (storage) => (
          <SeoTableActionCell>
            {canSetStoragePriority && (
              <TableRowAction
                action="edit"
                disabled={!storage.Id || isSaving}
                label={t('Змінити пріоритет')}
                onClick={() => openPriorityEditor(storage)}
              />
            )}
            {canRemoveStorage && (
              <TableRowAction
                action="delete"
                disabled={!storage.NetUid || isSaving}
                label={t('Видалити зі списку')}
                onClick={() => requestRemoveStorage(storage)}
              />
            )}
          </SeoTableActionCell>
        ),
      },
    ],
    [canRemoveStorage, canSetStoragePriority, isSaving, openPriorityEditor, requestRemoveStorage, t],
  )

  const allStorageColumns = useMemo<SeoRosterColumn<OnlineShopStorage>[]>(
    () => [
      {
        id: 'storage',
        header: 'Склад',
        width: 420,
        minWidth: 320,
        accessor: (storage) => storage.Name,
        cell: (storage) => <SeoTableStorageCell storage={storage} />,
      },
      {
        id: 'priority',
        header: 'Пріоритет',
        width: 112,
        minWidth: 100,
        accessor: (storage) => Number(storage.RetailPriority || 0),
        cell: (storage) => (
          <SeoTableRoleLikeCell icon={<Hash size={14} />} tone="url">
            {displayValue(storage.RetailPriority)}
          </SeoTableRoleLikeCell>
        ),
      },
      {
        id: 'status',
        header: 'Статус',
        width: 126,
        minWidth: 112,
        accessor: (storage) => isStorageActive(storage, ecommerceStorages),
        cell: (storage) => (
          <SeoTableStatusPill
            active={isStorageActive(storage, ecommerceStorages)}
            activeLabel="Активний"
            inactiveLabel="Не активний"
          />
        ),
      },
      {
        id: 'actions',
        header: '',
        width: 88,
        minWidth: 88,
        maxWidth: 88,
        align: 'center',
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (storage) => {
          const active = isStorageActive(storage, ecommerceStorages)

          return (
            <SeoTableActionCell>
              {canAddStorage && (
                <TableRowAction
                  action="add"
                  disabled={active || !storage.NetUid || isSaving}
                  hint={active ? t('Вже додано') : undefined}
                  label={t('Додати')}
                  tone={active ? 'success' : 'brand'}
                  onClick={() => void actionHandlersRef.current.handleAddStorage(storage)}
                />
              )}
            </SeoTableActionCell>
          )
        },
      },
    ],
    [canAddStorage, ecommerceStorages, isSaving, t],
  )

  useEffect(() => {
    let cancelled = false

    async function loadSettings() {
      setLoading(true)
      setError(null)

      try {
        const nextSettings = await getOnlineShopSeoSettings()

        if (!cancelled) {
          setSettings(nextSettings)
        }
      } catch (loadError) {
        if (!cancelled) {
          setSettings([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити SEO онлайн-магазину'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadSettings()

    return () => {
      cancelled = true
    }
  }, [reloadKey, setError, setLoading, setSettings, t])

  useEffect(() => {
    if (!shouldFetchShopData || clientsLoadedKeyRef.current === reloadKey) {
      return
    }

    let cancelled = false

    async function loadClients() {
      setClientsLoading(true)

      try {
        const nextClients = await getOnlineShopClients()

        if (!cancelled) {
          clientsLoadedKeyRef.current = reloadKey
          setOnlineShopClients(nextClients)
        }
      } catch (loadError) {
        if (!cancelled) {
          clientsLoadedKeyRef.current = reloadKey
          setOnlineShopClients([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити інтернет клієнтів'))
        }
      } finally {
        if (!cancelled) {
          setClientsLoading(false)
        }
      }
    }

    void loadClients()

    return () => {
      cancelled = true
    }
  }, [reloadKey, setClientsLoading, setError, setOnlineShopClients, shouldFetchShopData, t])

  useEffect(() => {
    if (!shouldFetchShopData || cardsLoadedKeyRef.current === reloadKey) {
      return
    }

    let cancelled = false

    async function loadCards() {
      setCardsLoading(true)

      try {
        const nextCards = await getOnlineShopPaymentRegisters()

        if (!cancelled) {
          cardsLoadedKeyRef.current = reloadKey
          setPaymentRegisters(nextCards)
        }
      } catch (loadError) {
        if (!cancelled) {
          cardsLoadedKeyRef.current = reloadKey
          setPaymentRegisters([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити банківські картки'))
        }
      } finally {
        if (!cancelled) {
          setCardsLoading(false)
        }
      }
    }

    void loadCards()

    return () => {
      cancelled = true
    }
  }, [reloadKey, setCardsLoading, setError, setPaymentRegisters, shouldFetchShopData, t])

  useEffect(() => {
    if (!shouldFetchShopData || storagesLoadedKeyRef.current === reloadKey) {
      return
    }

    let cancelled = false

    async function loadStorages() {
      setStoragesLoading(true)

      try {
        const [nextActiveStorages, nextAllStorages] = await Promise.all([getEcommerceStorages(), getAllOnlineShopStorages()])

        if (!cancelled) {
          storagesLoadedKeyRef.current = reloadKey
          setEcommerceStorages(sortStoragesByPriority(nextActiveStorages))
          setAllStorages(markEcommerceStorages(nextAllStorages, nextActiveStorages))
        }
      } catch (loadError) {
        if (!cancelled) {
          storagesLoadedKeyRef.current = reloadKey
          setEcommerceStorages([])
          setAllStorages([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити склади'))
        }
      } finally {
        if (!cancelled) {
          setStoragesLoading(false)
        }
      }
    }

    void loadStorages()

    return () => {
      cancelled = true
    }
  }, [reloadKey, setAllStorages, setEcommerceStorages, setError, setStoragesLoading, shouldFetchShopData, t])

  function changePageSearch(value: string) {
    setPageSearchDraft(value)
    setPageSearchValue(value.trim())
  }

  function changeContactSearch(value: string) {
    setContactSearchDraft(value)
    setContactSearchValue(value.trim())
  }

  function changeClientSearch(value: string) {
    setClientSearchDraft(value)
    setClientSearchValue(value.trim())
  }

  function changeCardSearch(value: string) {
    setCardSearchDraft(value)
    setCardSearchValue(value.trim())
  }

  function changeStorageSearch(value: string) {
    setStorageSearchDraft(value)
    setStorageSearchValue(value.trim())
  }

  function changeAllStorageSearch(value: string) {
    setAllStorageSearchDraft(value)
    setAllStorageSearchValue(value.trim())
  }

  function changeShopDataSearch(value: string) {
    setShopDataSearchDraft(value)
    setShopDataSearchValue(value.trim())
  }

  function resetPageSearch() {
    setPageSearchDraft('')
    setPageSearchValue('')
  }

  function resetContactSearch() {
    setContactSearchDraft('')
    setContactSearchValue('')
  }

  function resetClientSearch() {
    setClientSearchDraft('')
    setClientSearchValue('')
  }

  function resetCardSearch() {
    setCardSearchDraft('')
    setCardSearchValue('')
  }

  function resetStorageSearch() {
    setStorageSearchDraft('')
    setStorageSearchValue('')
  }

  function resetAllStorageSearch() {
    setAllStorageSearchDraft('')
    setAllStorageSearchValue('')
  }

  function resetShopDataSearch() {
    setShopDataSearchDraft('')
    setShopDataSearchValue('')
  }

  function closePageEditor() {
    if (isSaving) {
      return
    }

    setPageEditorOpen(false)
    setSelectedPageRow(null)
    setPageFormValues(EMPTY_PAGE_FORM_VALUES)
    setFormError(null)
  }

  function closeContactEditor() {
    if (isSaving || isImageUploading) {
      return
    }

    setContactEditorOpen(false)
    setEditingContact(null)
    setContactFormValues(EMPTY_CONTACT_FORM_VALUES)
    setFormError(null)
  }

  function closePriorityEditor() {
    if (isSaving) {
      return
    }

    setPriorityStorageTarget(null)
    setPriorityValue('')
    setFormError(null)
  }

  function setPageField<K extends keyof typeof pageFormValues>(key: K, value: (typeof pageFormValues)[K]) {
    setPageFormValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }))
  }

  function setContactField<K extends keyof SeoContactFormValues>(key: K, value: SeoContactFormValues[K]) {
    setContactFormValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }))
  }

  async function handleSavePage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!canEditSeoPage || !selectedPageRow) {
      return
    }

    const validationError = validatePage(pageFormValues)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)
    setFormError(null)

    try {
      const nextSettings = await updateSeoPage({
        ...selectedPageRow.page,
        ...pageFormValues,
        Locale: selectedPageRow.page.Locale || selectedPageRow.locale,
      })

      setSettings(nextSettings)
      notifications.show({ color: 'green', message: t('SEO сторінки оновлено') })
      closePageEditor()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти SEO сторінки'))
    } finally {
      setSaving(false)
    }
  }

  const openGeneralLocaleEditor = useCallback((entry: SeoLocaleEntry) => {
    if (!canEditGeneralInfo && !canEditPaymentInfo) {
      return
    }

    setEditingGeneralLocale(entry.locale)
    setFormError(null)
  }, [canEditGeneralInfo, canEditPaymentInfo, setEditingGeneralLocale, setFormError])

  function closeGeneralLocaleEditor() {
    setEditingGeneralLocale(null)
    setFormError(null)
  }

  async function handleSaveContactInfo(locale: string, contactInfo: SeoContactInfo | null, values: SeoContactInfoFormValues) {
    if (!canEditGeneralInfo) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)
    setFormError(null)

    try {
      const nextSettings = await updateSeoContactInfo({
        ...(contactInfo || {}),
        ...values,
        Locale: contactInfo?.Locale || locale,
      })

      setSettings(nextSettings)
      notifications.show({ color: 'green', message: t('Контактну інформацію оновлено') })
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти контактну інформацію'))
    } finally {
      setSaving(false)
    }
  }

  async function handleSavePayment(locale: string, payment: SeoRetailPaymentInfo | null, values: SeoPaymentFormValues) {
    if (!canEditPaymentInfo || !hasPaymentRecord(payment)) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)
    setFormError(null)

    try {
      const nextSettings = await updateSeoPaymentInfo({
        ...(payment || {}),
        ...values,
        CultureCode: payment?.CultureCode || locale,
      })

      setSettings(nextSettings)
      notifications.show({ color: 'green', message: t('Інформацію про оплату оновлено') })
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти інформацію про оплату'))
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (editingContact ? !canEditContact : !canCreateContact) {
      return
    }

    const validationError = validateContact(contactFormValues)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)
    setFormError(null)

    try {
      const payload = {
        ...(editingContact || {}),
        ...contactFormValues,
      }
      const nextSettings = editingContact ? await updateSeoContact(payload) : await createSeoContact(payload)

      setSettings(nextSettings)
      notifications.show({ color: 'green', message: editingContact ? t('Контакт оновлено') : t('Контакт створено') })
      closeContactEditor()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти контакт'))
    } finally {
      setSaving(false)
    }
  }

  async function handleContactImageChange(file: File | null) {
    const mode = editingContact ? 'edit' : 'create'

    if (mode === 'edit' ? !canEditContact : !canCreateContact) {
      return
    }

    if (!file) {
      setContactField('ImgUrl', '')
      return
    }

    if (!tryStartImageUploading()) {
      return
    }
    setFormError(null)

    try {
      const imageUrl = await uploadSeoContactImage(file, mode)

      if (!imageUrl) {
        throw new Error(t('Сервер не повернув посилання на фото'))
      }

      setContactField('ImgUrl', imageUrl)
      notifications.show({ color: 'green', message: t('Фото контакту завантажено') })
    } catch (uploadError) {
      setFormError(uploadError instanceof Error ? uploadError.message : t('Не вдалося завантажити фото контакту'))
    } finally {
      setImageUploading(false)
    }
  }

  async function handleRemoveContact() {
    if (!canDeleteContact || !removeContactTarget?.NetUid) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextSettings = await removeSeoContact(removeContactTarget.NetUid)

      setSettings(nextSettings)
      notifications.show({ color: 'green', message: t('Контакт видалено') })
      setRemoveContactTarget(null)
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : t('Не вдалося видалити контакт'))
    } finally {
      setSaving(false)
    }
  }

  async function handleToggleOnlineShopClient(client: OnlineShopClient) {
    if (!canToggleClient || !client.NetUid || isSaving) {
      return
    }

    if (!client.IsForRetail && !hasCompatibleEcommerceStorage(client, ecommerceStorages)) {
      setError(t('Клієнта не можна увімкнути: жоден активний договір не збігається з e-commerce складом за організацією та режимом ПДВ.'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextClients = await toggleOnlineShopClient(client.NetUid)

      setOnlineShopClients(nextClients)
      notifications.show({ color: 'green', message: client.IsForRetail ? t('Клієнта вимкнено') : t('Клієнта увімкнено') })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося змінити статус клієнта'))
    } finally {
      setSaving(false)
    }
  }

  async function handleSelectPaymentRegister(register: OnlineShopPaymentRegister) {
    if (!canSelectPaymentRegister || !register.NetUid || isSaving) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextRegisters = await selectOnlineShopPaymentRegister(register.NetUid)

      setPaymentRegisters(nextRegisters)
      notifications.show({ color: 'green', message: t('Банківську картку обрано') })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося обрати банківську картку'))
    } finally {
      setSaving(false)
    }
  }

  async function handleAddStorage(storage: OnlineShopStorage) {
    if (!canAddStorage || !storage.NetUid || isSaving || isStorageActive(storage, ecommerceStorages)) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextStorages = sortStoragesByPriority(await addEcommerceStorage(storage.NetUid))

      setEcommerceStorages(nextStorages)
      setAllStorages((currentStorages) => markEcommerceStorages(currentStorages, nextStorages))
      notifications.show({ color: 'green', message: t('Склад додано') })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося додати склад'))
    } finally {
      setSaving(false)
    }
  }

  async function handleRemoveStorage() {
    if (!canRemoveStorage || !removeStorageTarget?.NetUid || isSaving) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextStorages = sortStoragesByPriority(await removeEcommerceStorage(removeStorageTarget.NetUid))

      setEcommerceStorages(nextStorages)
      setAllStorages((currentStorages) => markEcommerceStorages(currentStorages, nextStorages))
      setRemoveStorageTarget(null)
      notifications.show({ color: 'green', message: t('Склад видалено зі списку') })
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : t('Не вдалося видалити склад зі списку'))
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveStoragePriority(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!canSetStoragePriority || !priorityStorageTarget?.Id || isSaving) {
      return
    }

    const validationError = validateStoragePriority(priorityValue, priorityStorageTarget, ecommerceStorages)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)
    setFormError(null)

    try {
      const nextStorages = sortStoragesByPriority(
        await updateEcommerceStoragePriority(priorityStorageTarget.Id, Number(priorityValue)),
      )

      setEcommerceStorages(nextStorages)
      setAllStorages((currentStorages) => markEcommerceStorages(currentStorages, nextStorages))
      setPriorityStorageTarget(null)
      setPriorityValue('')
      notifications.show({ color: 'green', message: t('Пріоритет складу оновлено') })
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : t('Не вдалося оновити пріоритет складу'))
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    actionHandlersRef.current = {
      handleAddStorage,
      handleSelectPaymentRegister,
      handleToggleOnlineShopClient,
    }
  })

  return {
    t, activeStorages, activeTab, activeTabSearchValue, allStorageColumns, allStorageSearchDraft,
    canAddStorage, canCreateContact, canDeleteContact, canEditContact, canEditGeneralInfo,
    canEditPaymentInfo, canEditSeoPage, canRemoveStorage, canSelectPaymentRegister,
    canSetStoragePriority, canToggleClient,
    availableStorages, cardSearchDraft, cards, clientColumns, clientSearchDraft, clients,
    contactColumns, contactFormValues, contactSearchDraft, contacts,
    ecommerceStorageColumns, ecommerceStorages, editingContact, editingGeneralLocale, error, formError, isCardsLoading,
    isClientsLoading, isContactEditorOpen, isImageUploading, isLoading, isPageEditorOpen, isSaving,
    isStorageDrawerOpen, isStoragesLoading, pageColumns, pageFormValues, pageRows, pageSearchDraft,
    paymentRegisterColumns, priorityStorageTarget, priorityValue, removeContactTarget,
    retailConfigurationValid, shopDataCards, shopDataClientColumns, shopDataClients, shopDataSearchDraft, shopDataSearchTarget, shopDataStorages,
    removeStorageTarget, settings, storageSearchDraft, allStorageSearchValue,
    cardSearchValue, clientSearchValue, contactSearchValue, pageSearchValue, storageSearchValue,
    changeAllStorageSearch, changeCardSearch, changeClientSearch, changeContactSearch, changePageSearch,
    changeShopDataSearch,
    changeStorageSearch, closeContactEditor, closeGeneralLocaleEditor, closePageEditor, closePriorityEditor, handleAddStorage, handleContactImageChange,
    handleRemoveContact, handleRemoveStorage, handleSaveContact, handleSaveContactInfo, handleSavePage,
    handleSavePayment, handleSaveStoragePriority, handleSelectPaymentRegister, handleToggleOnlineShopClient,
    openContactEditor, openGeneralLocaleEditor, openPageEditor, reload, resetAllStorageSearch, resetCardSearch, resetClientSearch,
    resetShopDataSearch,
    resetContactSearch, resetPageSearch, resetStorageSearch, setActiveTab, setContactField, setFormError,
    setShopDataSearchTarget,
    setPageField, setPriorityValue, setRemoveContactTarget, setRemoveStorageTarget,
    setStorageDrawerOpen,
  }
}
