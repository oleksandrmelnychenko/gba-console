import { Text } from '@mantine/core'
import type {
  ShipmentDeliveryRecipient,
  ShipmentDeliveryRecipientAddress,
} from '../shipmentTypes'
import type { WarehouseUkraineExportDocument } from '../types'
import { ChangeCommentModal } from './ChangeCommentModal'
import { DownloadDocumentModal } from './DownloadDocumentModal'
import { EditDeliveryAddressModal } from './EditDeliveryAddressModal'
import { EditDeliveryRecipientModal } from './EditDeliveryRecipientModal'
import type { ActiveModal } from './shipmentsHelpers'

export type EditableTextValueProps = {
  isCrossed?: boolean
  text: string
}

export function EditableTextValue({ isCrossed = false, text }: EditableTextValueProps) {
  return (
    <Text size="sm" td={isCrossed ? 'line-through' : undefined} truncate>
      {text}
    </Text>
  )
}

export type ShipmentSharedModalsProps = {
  activeModal: ActiveModal
  docError: string | null
  docLoading: boolean
  docOpened: boolean
  isSaving: boolean
  onCloseDoc: () => void
  onCloseModal: () => void
  onSaveAddress: (address: ShipmentDeliveryRecipientAddress) => Promise<void> | void
  onSaveComment: (comment: string) => Promise<void> | void
  onSaveRecipient: (recipient: ShipmentDeliveryRecipient) => Promise<void> | void
  printDoc: WarehouseUkraineExportDocument | null
}

export function ShipmentSharedModals({
  activeModal,
  docError,
  docLoading,
  docOpened,
  isSaving,
  onCloseDoc,
  onCloseModal,
  onSaveAddress,
  onSaveComment,
  onSaveRecipient,
  printDoc,
}: ShipmentSharedModalsProps) {
  return (
    <>
      {activeModal?.kind === 'recipient' ? (
        <EditDeliveryRecipientModal
          key={`recipient-${activeModal.item.Sale.NetUid || 'selected'}`}
          isSaving={isSaving}
          opened
          recipient={activeModal.item.Sale.DeliveryRecipient || null}
          onClose={onCloseModal}
          onSave={onSaveRecipient}
        />
      ) : null}

      {activeModal?.kind === 'address' ? (
        <EditDeliveryAddressModal
          key={`address-${activeModal.item.Sale.NetUid || 'selected'}`}
          address={activeModal.item.Sale.DeliveryRecipientAddress || null}
          isSaving={isSaving}
          opened
          onClose={onCloseModal}
          onSave={onSaveAddress}
        />
      ) : null}

      {activeModal?.kind === 'comment' ? (
        <ChangeCommentModal
          key={`comment-${activeModal.item.Sale.NetUid || 'selected'}`}
          comment={activeModal.item.Sale.Comment || ''}
          isSaving={isSaving}
          opened
          onClose={onCloseModal}
          onSave={onSaveComment}
        />
      ) : null}

      {docOpened ? (
        <DownloadDocumentModal
          document={printDoc}
          error={docError}
          isLoading={docLoading}
          opened={docOpened}
          onClose={onCloseDoc}
        />
      ) : null}
    </>
  )
}
