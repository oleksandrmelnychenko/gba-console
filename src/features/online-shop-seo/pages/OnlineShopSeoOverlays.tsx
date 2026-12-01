import {
  ActionIcon,
  Alert,
  Avatar,
  Badge,
  Button,
  FileInput,
  Group,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { CircleAlert, Image, Save, Trash2 } from 'lucide-react'
import type { FormEvent, ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import {
  ContactInfoForm,
  PaymentInfoForm,
  SearchToolbar,
} from '../components/OnlineShopSeoControls'
import type {
  OnlineShopStorage,
  SeoContact,
  SeoContactFormValues,
  SeoContactInfo,
  SeoContactInfoFormValues,
  SeoLocaleEntry,
  SeoPageFormValues,
  SeoPaymentFormValues,
  SeoRetailPaymentInfo,
} from '../types'
import {
  displayValue,
  getLocaleLabel,
  getSeoContactDisplayName,
} from '../utils'

function getContactInitials(contact: Pick<SeoContactFormValues, 'FirstName' | 'LastName'>) {
  const first = contact.FirstName?.trim().charAt(0) || ''
  const last = contact.LastName?.trim().charAt(0) || ''

  return `${last}${first}`.toUpperCase() || '?'
}

export function OnlineShopSeoOverlays({
  allStorageSearchDraft,
  allStoragesTable,
  canAddStorage,
  canCreateContact,
  canDeleteContact,
  canEditContact,
  canEditGeneralInfo,
  canEditPaymentInfo,
  canEditSeoPage,
  canRemoveStorage,
  canSetStoragePriority,
  changeAllStorageSearch,
  closeContactEditor,
  closeGeneralLocaleEditor,
  closePageEditor,
  closePriorityEditor,
  contactFormValues,
  editingContact,
  formError,
  generalEditorEntry,
  handleContactImageChange,
  handleRemoveContact,
  handleRemoveStorage,
  handleSaveContact,
  handleSaveContactInfo,
  handleSavePage,
  handleSavePayment,
  handleSaveStoragePriority,
  isContactEditorOpen,
  isImageUploading,
  isPageEditorOpen,
  isSaving,
  isStorageDrawerOpen,
  onPriorityInputChange,
  pageFormValues,
  priorityStorageTarget,
  priorityValue,
  removeContactTarget,
  removeStorageTarget,
  resetAllStorageSearch,
  setContactField,
  setPageField,
  setRemoveContactTarget,
  setRemoveStorageTarget,
  setStorageDrawerOpen,
}: {
  allStorageSearchDraft: string
  allStoragesTable: ReactNode
  canAddStorage: boolean
  canCreateContact: boolean
  canDeleteContact: boolean
  canEditContact: boolean
  canEditGeneralInfo: boolean
  canEditPaymentInfo: boolean
  canEditSeoPage: boolean
  canRemoveStorage: boolean
  canSetStoragePriority: boolean
  changeAllStorageSearch: (value: string) => void
  closeContactEditor: () => void
  closeGeneralLocaleEditor: () => void
  closePageEditor: () => void
  closePriorityEditor: () => void
  contactFormValues: SeoContactFormValues
  editingContact: SeoContact | null
  formError: string | null
  generalEditorEntry: SeoLocaleEntry | null
  handleContactImageChange: (file: File | null) => void
  handleRemoveContact: () => void
  handleRemoveStorage: () => void
  handleSaveContact: (event: FormEvent<HTMLFormElement>) => void
  handleSaveContactInfo: (locale: string, contactInfo: SeoContactInfo | null, values: SeoContactInfoFormValues) => Promise<void>
  handleSavePage: (event: FormEvent<HTMLFormElement>) => void
  handleSavePayment: (locale: string, payment: SeoRetailPaymentInfo | null, values: SeoPaymentFormValues) => Promise<void>
  handleSaveStoragePriority: (event: FormEvent<HTMLFormElement>) => void
  isContactEditorOpen: boolean
  isImageUploading: boolean
  isPageEditorOpen: boolean
  isSaving: boolean
  isStorageDrawerOpen: boolean
  onPriorityInputChange: (nextValue: string) => void
  pageFormValues: SeoPageFormValues
  priorityStorageTarget: OnlineShopStorage | null
  priorityValue: string
  removeContactTarget: SeoContact | null
  removeStorageTarget: OnlineShopStorage | null
  resetAllStorageSearch: () => void
  setContactField: <K extends keyof SeoContactFormValues>(key: K, value: SeoContactFormValues[K]) => void
  setPageField: <K extends keyof SeoPageFormValues>(key: K, value: SeoPageFormValues[K]) => void
  setRemoveContactTarget: (target: SeoContact | null) => void
  setRemoveStorageTarget: (target: OnlineShopStorage | null) => void
  setStorageDrawerOpen: (open: boolean) => void
}) {
  const { t } = useI18n()

  return (
    <>
      {generalEditorEntry && (canEditGeneralInfo || canEditPaymentInfo) && (
        <AppDrawer
          opened
          size="standard"
          title={
            <span style={{ fontFamily: 'var(--font-mono)' }}>
              {`${t('Редагування')} ${getLocaleLabel(generalEditorEntry.locale)}`}
            </span>
          }
          onClose={closeGeneralLocaleEditor}
        >
          <Stack className="seo-general-sheet" gap="md">
            {formError && (
              <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
                {formError}
              </Alert>
            )}
            <div className="seo-general-sheet-context">
              <div className="seo-matrix-editor-context">
                <Badge className="app-role-pill is-gray seo-matrix-locale-pill" variant="light">
                  {getLocaleLabel(generalEditorEntry.locale)}
                </Badge>
                <span>
                  <Text className="seo-matrix-editor-eyebrow">{t('Мовна версія')}</Text>
                  <Text className="seo-matrix-editor-title">{generalEditorEntry.locale}</Text>
                </span>
              </div>
            </div>

            {canEditGeneralInfo && (
              <section className="seo-general-sheet-section">
                <div className="seo-general-sheet-section-header">
                  <span>
                    <Text className="app-section-title" fw={600} size="sm">{t('Загальна інформація')}</Text>
                    <Text className="seo-matrix-section-description">
                      {t('Адреса, телефон, пошта, сайт і Pixel ID для вибраної мови.')}
                    </Text>
                  </span>
                </div>
                <ContactInfoForm
                  key={`${generalEditorEntry.locale}-${generalEditorEntry.settings.EcommerceContactInfo?.NetUid || 'new'}`}
                  contactInfo={generalEditorEntry.settings.EcommerceContactInfo || null}
                  isSaving={isSaving}
                  locale={generalEditorEntry.locale}
                  onSave={handleSaveContactInfo}
                />
              </section>
            )}

            {canEditPaymentInfo && (
              <section className="seo-general-sheet-section">
                <div className="seo-general-sheet-section-header">
                  <span>
                    <Text className="app-section-title" fw={600} size="sm">{t('Оплата')}</Text>
                    <Text className="seo-matrix-section-description">
                      {t('Суми, коментарі та повідомлення, які бачить клієнт під час оформлення.')}
                    </Text>
                  </span>
                </div>
                <PaymentInfoForm
                  key={`${generalEditorEntry.locale}-${generalEditorEntry.settings.RetailPaymentTypeTranslate?.NetUid || 'new'}`}
                  isSaving={isSaving}
                  locale={generalEditorEntry.locale}
                  payment={generalEditorEntry.settings.RetailPaymentTypeTranslate || null}
                  onSave={handleSavePayment}
                />
              </section>
            )}
          </Stack>
        </AppDrawer>
      )}

      {isPageEditorOpen && canEditSeoPage && (
        <AppModal centered opened size="xl" title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Редагування SEO сторінки')}</span>} onClose={closePageEditor}>
          <form onSubmit={handleSavePage}>
            <Stack gap={8}>
              {formError && (
                <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
                  {formError}
                </Alert>
              )}
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <TextInput
                  label="Page name"
                  value={pageFormValues.PageName}
                  onChange={(event) => setPageField('PageName', event.currentTarget.value)}
                />
                <TextInput
                  label="URL"
                  value={pageFormValues.Url}
                  onChange={(event) => setPageField('Url', event.currentTarget.value)}
                />
              </SimpleGrid>
              <TextInput
                label="Title"
                value={pageFormValues.Title}
                onChange={(event) => setPageField('Title', event.currentTarget.value)}
              />
              <Textarea
                autosize
                label="Description"
                minRows={3}
                value={pageFormValues.Description}
                onChange={(event) => setPageField('Description', event.currentTarget.value)}
              />
              <Textarea
                autosize
                label="Keywords"
                minRows={3}
                value={pageFormValues.KeyWords}
                onChange={(event) => setPageField('KeyWords', event.currentTarget.value)}
              />
              <Textarea
                autosize
                label="LD JSON"
                minRows={6}
                value={pageFormValues.LdJson}
                onChange={(event) => setPageField('LdJson', event.currentTarget.value)}
              />
              <AppModalFooter>
                <Button color="gray" disabled={isSaving} type="button" variant="default" onClick={closePageEditor}>
                  {t('Скасувати')}
                </Button>
                <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSaving} type="submit">
                  {t('Зберегти')}
                </Button>
              </AppModalFooter>
            </Stack>
          </form>
        </AppModal>
      )}

      {isContactEditorOpen && (editingContact ? canEditContact : canCreateContact) && (
        <AppModal
          centered
          opened
          title={editingContact ? t('Редагування контакту') : t('Новий контакт')}
          onClose={closeContactEditor}
        >
          <form onSubmit={handleSaveContact}>
            <Stack gap={8}>
              {formError && (
                <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
                  {formError}
                </Alert>
              )}
              <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
                <TextInput
                  label={t('Прізвище')}
                  maxLength={80}
                  value={contactFormValues.LastName}
                  onChange={(event) => setContactField('LastName', event.currentTarget.value)}
                />
                <TextInput
                  label={t('Імʼя')}
                  maxLength={80}
                  value={contactFormValues.FirstName}
                  onChange={(event) => setContactField('FirstName', event.currentTarget.value)}
                />
                <TextInput
                  label={t('По батькові')}
                  maxLength={80}
                  value={contactFormValues.MiddleName}
                  onChange={(event) => setContactField('MiddleName', event.currentTarget.value)}
                />
              </SimpleGrid>
              <Group align="end" gap="sm" wrap="nowrap" className="app-filter-fields clients-filter-row">
                <Avatar color="gray" name={getSeoContactDisplayName(contactFormValues) || undefined} radius="md" size={72} src={contactFormValues.ImgUrl || undefined}>
                  {getContactInitials(contactFormValues)}
                </Avatar>
                <FileInput
                  accept="image/*"
                  clearable
                  disabled={isSaving || isImageUploading}
                  label={t('Фото')}
                  leftSection={<Image size={16} />}
                  placeholder={t('Оберіть файл')}
                  style={{ flex: '1 1 auto' }}
                  onChange={handleContactImageChange}
                />
                {contactFormValues.ImgUrl ? (
                  <ActionIcon
                    aria-label={t('Видалити фото')}
                    color="red"
                    disabled={isSaving || isImageUploading}
                    size={36}
                    variant="subtle"
                    onClick={() => void handleContactImageChange(null)}
                  >
                    <Trash2 size={16} />
                  </ActionIcon>
                ) : null}
              </Group>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <TextInput
                  label={t('Телефон')}
                  maxLength={30}
                  value={contactFormValues.Phone}
                  onChange={(event) => setContactField('Phone', event.currentTarget.value)}
                />
                <TextInput
                  label="E-mail"
                  maxLength={150}
                  value={contactFormValues.Email}
                  onChange={(event) => setContactField('Email', event.currentTarget.value)}
                />
              </SimpleGrid>
              <AppModalFooter>
                <Button color="gray" disabled={isSaving || isImageUploading} type="button" variant="default" onClick={closeContactEditor}>
                  {t('Скасувати')}
                </Button>
                <Button
                  color={CREATE_ACTION_COLOR}
                  disabled={isImageUploading}
                  leftSection={<Save size={16} />}
                  loading={isSaving}
                  type="submit"
                >
                  {t('Зберегти')}
                </Button>
              </AppModalFooter>
            </Stack>
          </form>
        </AppModal>
      )}

      {removeContactTarget && canDeleteContact && (
        <AppModal
          centered
          opened
          title={t('Видалити контакт')}
          onClose={() => setRemoveContactTarget(null)}
        >
          <Stack gap={8}>
            <Text>
              {t('Видалити контакт')} <Text span fw={600}>{displayValue(getSeoContactDisplayName(removeContactTarget))}</Text>?
            </Text>
            <AppModalFooter>
              <Button color="gray" disabled={isSaving} variant="default" onClick={() => setRemoveContactTarget(null)}>
                {t('Скасувати')}
              </Button>
              <Button color="red" leftSection={<Trash2 size={16} />} loading={isSaving} onClick={handleRemoveContact}>
                {t('Видалити')}
              </Button>
            </AppModalFooter>
          </Stack>
        </AppModal>
      )}

      {priorityStorageTarget && canSetStoragePriority && (
        <AppModal centered opened title={t('Пріоритет складу')} onClose={closePriorityEditor}>
          <form onSubmit={handleSaveStoragePriority}>
            <Stack gap={8}>
              {formError && (
                <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
                  {formError}
                </Alert>
              )}
              <TextInput
                label={displayValue(priorityStorageTarget?.Name, t('Склад'))}
                min={1}
                type="number"
                value={priorityValue}
                onChange={(event) => onPriorityInputChange(event.currentTarget.value)}
              />
              <AppModalFooter>
                <Button color="gray" disabled={isSaving} type="button" variant="default" onClick={closePriorityEditor}>
                  {t('Скасувати')}
                </Button>
                <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSaving} type="submit">
                  {t('Зберегти')}
                </Button>
              </AppModalFooter>
            </Stack>
          </form>
        </AppModal>
      )}

      {removeStorageTarget && canRemoveStorage && (
        <AppModal
          centered
          opened
          title={t('Видалити склад зі списку')}
          onClose={() => setRemoveStorageTarget(null)}
        >
          <Stack gap={8}>
            <Text>
              {t('Видалити склад')} <Text span fw={600}>{displayValue(removeStorageTarget?.Name)}</Text> {t('зі списку інтернет-магазину?')}
            </Text>
            <AppModalFooter>
              <Button color="gray" disabled={isSaving} variant="default" onClick={() => setRemoveStorageTarget(null)}>
                {t('Скасувати')}
              </Button>
              <Button color="red" leftSection={<Trash2 size={16} />} loading={isSaving} onClick={handleRemoveStorage}>
                {t('Видалити')}
              </Button>
            </AppModalFooter>
          </Stack>
        </AppModal>
      )}

      {isStorageDrawerOpen && canAddStorage && (
        <AppDrawer
          opened
          padding="md"
          position="right"
          size="xl"
          title={t('Усі склади')}
          onClose={() => setStorageDrawerOpen(false)}
        >
          <Stack gap="md">
            <SearchToolbar
              placeholder={t('Назва або організація')}
              value={allStorageSearchDraft}
              onChange={changeAllStorageSearch}
              onReset={resetAllStorageSearch}
            />
            {allStoragesTable}
          </Stack>
        </AppDrawer>
      )}
    </>
  )
}
