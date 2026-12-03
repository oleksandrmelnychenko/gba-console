import { Alert, Box, Button, Card, Divider, Group, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core'
import { CircleAlert, Printer } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { getTaxFreeCarrier } from '../api/taxFreeDocumentsApi'
import type { TaxFreeDocument, TaxFreeItem } from '../types'
import { TaxFreeStatus } from '../types'
import { getTaxFreeClient, getTaxFreeResponsible, getTaxFreeStatusLabel } from '../utils'
import {
  buildPassportOptions,
  canAdvanceTaxFreeStatus,
  formatAmount,
  formatDateTime,
  formatMoney,
  getDrawerTitle,
  getNextStatus,
  getStatusDateField,
  getStatusTimeline,
  getTaxFreeDocumentAmountPayedStatham,
  getTaxFreeDocumentDetailsKey,
  getTaxFreeDocumentPassportId,
  ITEMS_TABLE_DEFAULT_LAYOUT,
  mergeCarrierSelectOption,
  TAX_FREE_DOCUMENT_DETAILS_FORM_ID,
  TAX_FREE_DOCUMENT_STATUS_FORM_ID,
  type TaxFreeDocumentDetailsCarrierState,
  type TaxFreeDocumentDrawerTab,
  toDateTimeInputValue,
} from '../utils/taxFreeDocumentsHelpers'
import { TaxFreeDetailField } from './TaxFreeDocumentModals'

export function TaxFreeDocumentDrawer({
  activeTab,
  canChangeStatus,
  canEdit,
  canPrint,
  carrierOptions,
  document,
  isSaving,
  itemColumns,
  onCarrierSearch,
  onClose,
  onPreview,
  onSave,
  onSaveStatus,
  onTabChange,
}: {
  activeTab: TaxFreeDocumentDrawerTab
  canChangeStatus: boolean
  canEdit: boolean
  canPrint: boolean
  carrierOptions: { label: string; value: string }[]
  document: TaxFreeDocument | null
  isSaving: boolean
  itemColumns: DataTableColumn<TaxFreeItem>[]
  onCarrierSearch: (value: string) => void
  onClose: () => void
  onPreview: (document: TaxFreeDocument) => void
  onSave: (document: TaxFreeDocument) => void
  onSaveStatus: (document: TaxFreeDocument) => void
  onTabChange: (tab: TaxFreeDocumentDrawerTab) => void
}) {
  const { t } = useI18n()
  const canAdvanceStatus = document ? canAdvanceTaxFreeStatus(document) : false

  return (
    <AppDrawer
      footer={
        document && activeTab === 'details' ? (
          <>
            <Button variant="default" onClick={onClose}>
              {t('Скасувати')}
            </Button>
            {(canPrint || canEdit) && (
              <Group gap="xs" wrap="nowrap">
                {canPrint && (
                  <Button
                    disabled={document.TaxFreeStatus !== TaxFreeStatus.Formed}
                    leftSection={<Printer size={17} />}
                    variant="default"
                    onClick={() => onPreview(document)}
                  >
                    {t('Друк')}
                  </Button>
                )}
                {canEdit && (
                  <Button
                    form={TAX_FREE_DOCUMENT_DETAILS_FORM_ID}
                    loading={isSaving}
                    type="submit"
                  >
                    {t('Зберегти')}
                  </Button>
                )}
              </Group>
            )}
          </>
        ) : document && activeTab === 'status' && canChangeStatus && canAdvanceStatus ? (
          <Button
            form={TAX_FREE_DOCUMENT_STATUS_FORM_ID}
            loading={isSaving}
            type="submit"
          >
            {t('Зберегти статус')}
          </Button>
        ) : undefined
      }
      opened={Boolean(document)}
      position="right"
      size="min(1100px, 100vw)"
      title={getDrawerTitle(document, t)}
      onClose={onClose}
    >
      {document && (
        <div>
          <div aria-label={t('Розділи документа Tax Free')} className="pill-tabs" role="tablist">
            {([
              { value: 'details', label: t('Деталі') },
              ...(canChangeStatus ? [{ value: 'status' as const, label: t('Статуси') }] : []),
              { value: 'items', label: t('Товари') },
            ] as const).map((tab) => (
              <button
                key={tab.value}
                type="button"
                className={`pill-tab${activeTab === tab.value ? ' is-active' : ''}`}
                aria-selected={activeTab === tab.value}
                role="tab"
                onClick={() => onTabChange(tab.value)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'details' && (
            <TaxFreeDocumentDetailsTab
              key={getTaxFreeDocumentDetailsKey(document)}
              canEdit={canEdit}
              carrierOptions={carrierOptions}
              document={document}
              onCarrierSearch={onCarrierSearch}
              onSave={onSave}
            />
          )}

          {activeTab === 'status' && canChangeStatus && (
            <Box pt="md">
              <TaxFreeStatusPanel document={document} onSave={onSaveStatus} />
            </Box>
          )}

          {activeTab === 'items' && (
            <Box pt="md">
              <DataTable
                columns={itemColumns}
                data={document.TaxFreeItems || []}
                defaultLayout={ITEMS_TABLE_DEFAULT_LAYOUT}
                emptyText={t('Товарів не знайдено')}
                getRowId={(row, index) => String(row.NetUid || row.Id || index)}
                layoutVersion="tax-free-items-table-1"
                maxHeight="calc(100vh - 260px)"
                minWidth={1120}
                tableId="tax-free-document-items"
              />
            </Box>
          )}
        </div>
      )}
    </AppDrawer>
  )
}

function TaxFreeDocumentDetailsTab({
  canEdit,
  carrierOptions,
  document,
  onCarrierSearch,
  onSave,
}: {
  canEdit: boolean
  carrierOptions: { label: string; value: string }[]
  document: TaxFreeDocument
  onCarrierSearch: (value: string) => void
  onSave: (document: TaxFreeDocument) => void
}) {
  const { t } = useI18n()
  const documentCarrierNetId = document.Statham?.NetUid || ''
  const documentPassportId = getTaxFreeDocumentPassportId(document)
  const [customCode, setCustomCode] = useValueState(document.CustomCode || '')
  const [amountPayedStatham, setAmountPayedStatham] = useValueState(getTaxFreeDocumentAmountPayedStatham(document))
  const [carrierState, setCarrierState] = useValueState<TaxFreeDocumentDetailsCarrierState>({
    carrierError: null,
    isLoadingCarrier: Boolean(documentCarrierNetId),
    selectedCarrier: document.Statham || null,
    selectedPassportId: documentPassportId,
  })
  const { carrierError, isLoadingCarrier, selectedCarrier, selectedPassportId } = carrierState
  const carrierNetId = selectedCarrier?.NetUid || ''
  const drawerCarrierOptions = useMemo(() => mergeCarrierSelectOption(carrierOptions, selectedCarrier), [
    carrierOptions,
    selectedCarrier,
  ])
  const passportOptions = useMemo(() => buildPassportOptions(selectedCarrier?.StathamPassports), [selectedCarrier])

  useEffect(() => {
    if (!documentCarrierNetId) {
      return
    }

    let cancelled = false
    const carrierNetId = documentCarrierNetId
    const carrierPassportId = documentPassportId

    async function loadCarrier() {
      try {
        const carrier = await getTaxFreeCarrier(carrierNetId)

        if (!cancelled) {
          setCarrierState((currentState) => {
            if (!carrier) {
              return {
                ...currentState,
                isLoadingCarrier: false,
              }
            }

            return {
              ...currentState,
              isLoadingCarrier: false,
              selectedCarrier: carrier,
              selectedPassportId: String(carrierPassportId || carrier.StathamPassports?.[0]?.Id || ''),
            }
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setCarrierState((currentState) => ({
            ...currentState,
            carrierError: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити паспортні дані перевізника'),
            isLoadingCarrier: false,
          }))
        }
      }
    }

    void loadCarrier()

    return () => {
      cancelled = true
    }
  }, [documentCarrierNetId, documentPassportId, setCarrierState, t])

  async function handleCarrierChange(netId: string | null) {
    if (!netId) {
      setCarrierState((currentState) => ({
        ...currentState,
        selectedCarrier: null,
        selectedPassportId: '',
      }))
      return
    }

    setCarrierState((currentState) => ({
      ...currentState,
      carrierError: null,
      isLoadingCarrier: true,
    }))

    try {
      const carrier = await getTaxFreeCarrier(netId)

      setCarrierState((currentState) => ({
        ...currentState,
        isLoadingCarrier: false,
        selectedCarrier: carrier,
        selectedPassportId: String(carrier?.StathamPassports?.[0]?.Id || ''),
      }))
    } catch (loadError) {
      setCarrierState((currentState) => ({
        ...currentState,
        carrierError: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити перевізника'),
        isLoadingCarrier: false,
      }))
    }
  }

  function handleSave() {
    if (!canEdit) {
      return
    }

    const selectedPassport = selectedCarrier?.StathamPassports?.find((passport) => String(passport.Id) === selectedPassportId) || null
    const parsedAmount = Number(amountPayedStatham)

    onSave({
      ...document,
      AmountPayedStatham: Number.isFinite(parsedAmount) ? parsedAmount : document.AmountPayedStatham,
      CustomCode: customCode.trim(),
      Statham: selectedCarrier,
      StathamPassport: selectedPassport,
      StathamPassportId: selectedPassport?.Id || undefined,
    })
  }

  return (
    <Box
      component="form"
      id={TAX_FREE_DOCUMENT_DETAILS_FORM_ID}
      pt="md"
      onSubmit={(event) => {
        event.preventDefault()
        handleSave()
      }}
    >
      <Stack gap="md">
        <div className="app-detail-grid">
          <TaxFreeDetailField label={t('Статус')} value={getTaxFreeStatusLabel(document.TaxFreeStatus)} />
          <TaxFreeDetailField mono label={t('Дата підбиття')} value={formatDateTime(document.DateOfTabulation)} />
          <TaxFreeDetailField mono label={t('Пакувальний лист')} value={document.TaxFreePackList?.Number} />
          <TaxFreeDetailField label={t('Відповідальний')} value={getTaxFreeResponsible(document)} />
        </div>

        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <TextInput disabled={!canEdit} label={t('Код')} value={customCode} onChange={(event) => setCustomCode(event.currentTarget.value)} />
          <TextInput
            classNames={{ input: 'app-money' }}
            disabled={!canEdit}
            label={t('Сума відправлення')}
            type="number"
            value={amountPayedStatham}
            onChange={(event) => setAmountPayedStatham(event.currentTarget.value)}
          />
          <Select
            clearable
            data={drawerCarrierOptions}
            disabled={!canEdit}
            label={t('Перевізник')}
            loading={isLoadingCarrier}
            searchable
            value={carrierNetId}
            onChange={handleCarrierChange}
            onSearchChange={onCarrierSearch}
          />
          <Select
            clearable
            data={passportOptions}
            disabled={!canEdit || !passportOptions.length}
            label={t('Паспорт перевізника')}
            value={selectedPassportId}
            onChange={(value) =>
              setCarrierState((currentState) => ({
                ...currentState,
                selectedPassportId: value || '',
              }))
            }
          />
        </SimpleGrid>

        {carrierError && (
          <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {carrierError}
          </Alert>
        )}

        <Divider />

        <div className="app-detail-grid">
          <TaxFreeDetailField label={t('Клієнт')} value={getTaxFreeClient(document)} />
          <TaxFreeDetailField mono label={t('Сума EUR')} value={formatMoney(document.TotalWithVat)} />
          <TaxFreeDetailField mono label={t('Сума, місцева валюта')} value={formatMoney(document.TotalWithVatPl)} />
          <TaxFreeDetailField mono label={t('ПДВ, місцева валюта')} value={formatMoney(document.VatAmountPl)} />
          <TaxFreeDetailField mono label={t('Вага')} value={formatAmount(document.TotalNetWeight)} />
          <TaxFreeDetailField
            mono
            label={t('Ставка ПДВ')}
            value={document.VatPercent ? `${document.VatPercent}%` : ''}
          />
        </div>
      </Stack>
    </Box>
  )
}

function TaxFreeStatusPanel({
  document,
  onSave,
}: {
  document: TaxFreeDocument
  onSave: (document: TaxFreeDocument) => void
}) {
  const { t } = useI18n()
  const [dateValue, setDateValue] = useValueState(toDateTimeInputValue(new Date()))
  const nextStatus = getNextStatus(document.TaxFreeStatus)
  const nextStatusField = getStatusDateField(nextStatus)
  const canAdvanceStatus = canAdvanceTaxFreeStatus(document)

  function handleSave() {
    onSave({
      ...document,
      TaxFreeStatus: nextStatus,
      [nextStatusField]: new Date(dateValue).toISOString(),
    })
  }

  return (
    <Stack
      component="form"
      gap="md"
      id={TAX_FREE_DOCUMENT_STATUS_FORM_ID}
      onSubmit={(event) => {
        event.preventDefault()
        handleSave()
      }}
    >
      {canAdvanceStatus ? (
        <Card withBorder radius="sm" padding="md">
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              <TaxFreeDetailField label={t('Наступний статус')} value={getTaxFreeStatusLabel(nextStatus)} />
              <AppDateInput
                label={t('Дата')}
                type="datetime-local"
                value={dateValue}
                onChange={(event) => setDateValue(event.currentTarget.value)}
              />
            </SimpleGrid>
          </Stack>
        </Card>
      ) : (
        <Alert color="gray" variant="light">
          {t('Зміна статусу доступна після друку документа')}
        </Alert>
      )}

      <Stack gap="xs">
        {getStatusTimeline(document).map((item) => (
          <Group key={item.status} justify="space-between" p="sm" bg={item.active ? 'orange-0' : 'gray.0'} style={{ borderRadius: 8 }}>
            <Text fw={item.active ? 700 : 500}>{getTaxFreeStatusLabel(item.status)}</Text>
            <Text size="sm" c="dimmed">
              {formatDateTime(item.date) || '---'}
            </Text>
          </Group>
        ))}
      </Stack>
    </Stack>
  )
}
