import { Button, Stack } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { useEffect } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import type { CockpitTask } from '../types'
import { kyivContactDateToUtc } from '../utils/contactDate'
import { AppDateInput } from '../../../shared/ui/AppDateInput'

export function SnoozeModal({
  task,
  saving = false,
  onClose,
  onSubmit,
}: {
  task: CockpitTask | null
  saving?: boolean
  onClose: () => void
  onSubmit: (task: CockpitTask, snoozeUntil: string) => void
}) {
  const { t } = useI18n()
  const [snoozeUntil, setSnoozeUntil] = useValueState(getDefaultSnoozeUntil)

  useEffect(() => {
    setSnoozeUntil(getDefaultSnoozeUntil())
  }, [setSnoozeUntil, task?.task_key])

  return (
    <AppModal
      opened={Boolean(task)}
      title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Відкласти завдання')}</span>}
      onClose={() => {
        if (!saving) {
          onClose()
        }
      }}
    >
      <Stack className="app-compact-form" gap="md">
        <AppDateInput
          disabled={saving}
          label={t('Нагадати')}
          type="datetime-local"
          value={snoozeUntil}
          onChange={(event) => setSnoozeUntil(event.currentTarget.value)}
        />
        <AppModalFooter>
          <Button color="gray" disabled={saving} variant="default" onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button
            color={CREATE_ACTION_COLOR}
            disabled={!snoozeUntil}
            loading={saving}
            onClick={() => {
              if (task && snoozeUntil) {
                try {
                  onSubmit(task, kyivContactDateToUtc(snoozeUntil))
                } catch (validationError) {
                  notifications.show({
                    color: 'red',
                    message:
                      validationError instanceof Error
                        ? t(validationError.message)
                        : t('Вкажіть коректну дату та час'),
                  })
                }
              }
            }}
          >
            {t('Відкласти')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

const kyivDefaultParts = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
  minute: '2-digit',
  month: '2-digit',
  timeZone: 'Europe/Kyiv',
  year: 'numeric',
})

function getDefaultSnoozeUntil(): string {
  const timestamp = Date.now() + 24 * 60 * 60 * 1000
  const parts = Object.fromEntries(
    kyivDefaultParts.formatToParts(timestamp).map(({ type, value }) => [type, value]),
  )

  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}
