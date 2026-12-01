import { userErrorText } from '../../../shared/api/userErrorText'
import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { Anchor, Button, Card, Group, Stack, Text, Textarea } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { useState } from 'react'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { ProductCardModal } from '../../products/components/ProductCardModal'
import { usePermissions } from '../../auth/usePermissions'
import { createWizardOperationId } from '../../sales-ukraine/components/new-sale-wizard/wizardMutationOperation'
import { processOffer } from '../api/salesOffersApi'
import type { ClientShoppingCart, OfferOrderItem } from '../types'
import { getItemNotProcessed } from './offerHelpers'
import './offers-modal.css'

const OFFER_REASON_FORM_ID = 'offer-reason-form'

export function OfferReasonDrawer({
  offer,
  onClose,
  onSaved,
  opened,
  targetItem = null,
}: {
  offer: ClientShoppingCart | null
  onClose: () => void
  onSaved: () => void
  opened: boolean
  targetItem?: OfferOrderItem | null
}) {
  const { t } = useI18n()
  const { can } = usePermissions()
  const isOpen = can(PermissionKeys.SalesUkraineOffers.Offer.Edit) && opened
  const [isSaving, setSaving] = useState(false)

  function close() {
    setSaving(false)
    onClose()
  }

  return (
    <AppDrawer
      className="offer-reason-drawer app-compact-form"
      footer={
        isOpen && offer ? (
          <Group gap={8} justify="flex-end">
            <Button color="gray" disabled={isSaving} type="button" variant="default" onClick={close}>
              {t('Скасувати')}
            </Button>
            <Button
              color={CREATE_ACTION_COLOR}
              form={OFFER_REASON_FORM_ID}
              loading={isSaving}
              type="submit"
            >
              {t('Зберегти')}
            </Button>
          </Group>
        ) : undefined
      }
      opened={isOpen}
      size="lg"
      title={offer ? `${t('Пропозиція')} ${offer.Number ?? ''}` : t('Причини')}
      onClose={close}
    >
      {isOpen && offer && (
        <OfferReasonForm
          key={`${offer.NetUid ?? offer.Id ?? 'offer'}:${getOfferItemKey(targetItem) || 'all'}`}
          isSaving={isSaving}
          offer={offer}
          targetItem={targetItem}
          onSaved={onSaved}
          onSavingChange={setSaving}
        />
      )}
    </AppDrawer>
  )
}

function OfferReasonForm({
  isSaving,
  offer,
  onSaved,
  onSavingChange,
  targetItem,
}: {
  isSaving: boolean
  offer: ClientShoppingCart
  onSaved: () => void
  onSavingChange: (value: boolean) => void
  targetItem: OfferOrderItem | null
}) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const { can } = usePermissions()
  const isItemOnly = targetItem !== null
  const notProcessedItems = isItemOnly
    ? [targetItem]
    : (offer.OrderItems ?? []).filter((item) => getItemNotProcessed(item) > 0)
  const [offerComment, setOfferComment] = useState(offer.Comment ?? '')
  const [reasons, setReasons] = useState<Record<string, string>>(() => buildInitialReasons(notProcessedItems))
  const [productCardNetId, setProductCardNetId] = useState<string | null>(null)
  const [operationId] = useState(createWizardOperationId)

  async function save() {
    return runActionOnce('save', async () => {
      if (!can(PermissionKeys.SalesUkraineOffers.Offer.Edit)) {
        return
      }

      onSavingChange(true)

      const payload: ClientShoppingCart = {
        ...offer,
        Comment: isItemOnly ? offer.Comment : offerComment,
        OrderItems: (offer.OrderItems ?? []).map((item) => {
          const itemKey = getOfferItemKey(item)

          return {
            ...item,
            Comment: itemKey && itemKey in reasons ? reasons[itemKey] : item.Comment,
          }
        }),
      }

      try {
        await processOffer(payload, { operationId })
        notifications.show({ color: 'green', message: t('Пропозицію успішно оновлено') })
        onSaved()
      } catch (error) {
        notifications.show({
          color: 'red',
          message: userErrorText(error, t('Не вдалося зберегти причини')),
        })
      } finally {
        onSavingChange(false)
      }
    })
  }

  return (
    <>
      <Stack
        component="form"
        className="app-compact-form"
        gap={8}
        id={OFFER_REASON_FORM_ID}
        onSubmit={(event) => {
          event.preventDefault()

          if (!isSaving) {
            void save()
          }
        }}
      >
        {!isItemOnly && (
          <Textarea
            autosize
            label={t('Коментар')}
            minRows={2}
            value={offerComment}
            onChange={(event) => setOfferComment(event.currentTarget.value)}
          />
        )}

        <Text className="app-section-title">
          {t('Неопрацьовані позиції')}
        </Text>

        {notProcessedItems.length === 0 && (
          <Text c="dimmed" size="sm">
            {t('Немає неопрацьованих позицій')}
          </Text>
        )}

        {notProcessedItems.map((item) => {
          const itemKey = getOfferItemKey(item)

          return (
            <Card key={itemKey || item.Product?.NetUid} className="app-section-card" withBorder padding={12}>
              <Stack gap={8}>
                <Group gap="xs" justify="space-between">
                  {item.Product?.NetUid ? (
                    <Anchor
                      className="offer-reason-product-link"
                      component="button"
                      type="button"
                      underline="always"
                      onClick={(event) => {
                        event.stopPropagation()
                        setProductCardNetId(item.Product?.NetUid as string)
                      }}
                    >
                      {[item.Product?.VendorCode, item.Product?.Name].filter(Boolean).join(' ')}
                    </Anchor>
                  ) : (
                    <Text className="offer-reason-product-name">
                      {[item.Product?.VendorCode, item.Product?.Name].filter(Boolean).join(' ')}
                    </Text>
                  )}
                  <Group gap="xs">
                    <TableChip value={`${t('Замовлено')}: ${item.OrderedQty ?? 0}`} />
                    <TableChip tone="warning" value={`${t('Неопрацьовано')}: ${getItemNotProcessed(item)}`} />
                  </Group>
                </Group>
                <Textarea
                  autosize
                  label={t('Причина')}
                  minRows={1}
                  value={itemKey ? reasons[itemKey] ?? '' : ''}
                  onChange={(event) => {
                    const value = event.currentTarget.value

                    setReasons((current) => ({ ...current, [itemKey]: value }))
                  }}
                />
              </Stack>
            </Card>
          )
        })}
      </Stack>
      <ProductCardModal productNetId={productCardNetId} onClose={() => setProductCardNetId(null)} />
    </>
  )
}

function getOfferItemKey(item?: OfferOrderItem | null): string {
  if (!item) {
    return ''
  }

  return item.NetUid || (typeof item.Id === 'number' && item.Id > 0 ? String(item.Id) : '')
}

function buildInitialReasons(items: OfferOrderItem[]): Record<string, string> {
  const result: Record<string, string> = {}

  items.forEach((item) => {
    const itemKey = getOfferItemKey(item)

    if (itemKey) {
      result[itemKey] = item.Comment ?? ''
    }
  })

  return result
}
