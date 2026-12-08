import { Alert, Button, Group, Loader, Text } from '@mantine/core'
import { useSyncExternalStore } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import type { ReportJobProgress } from '../api/reportsApi'
import type { JobProgressStore } from '../utils/reportsStocksHelpers'

export function ConnectedReportJobProgressNotice({
  store,
  onCancel,
}: {
  store: JobProgressStore
  onCancel: () => void
}) {
  const progress = useSyncExternalStore(store.subscribe, store.get, store.get)
  if (!progress) return null
  return <ReportJobProgressNotice progress={progress} onCancel={onCancel} />
}

function ReportJobProgressNotice({
  progress,
  onCancel,
}: {
  progress: ReportJobProgress
  onCancel: () => void
}) {
  const { t } = useI18n()
  return (
    <Alert
      color="blue"
      role="status"
      className="workbook-desk__notice"
      icon={<Loader size={18} />}
      title={progress.state === 'queued' ? t('Звіт у черзі на формування') : t('Звіт формується у фоні')}
    >
      <Group justify="space-between" gap="sm" wrap="nowrap">
        <Text size="sm">
          {progress.state === 'queued' && progress.queuePosition > 0
            ? t('Позиція в черзі: {position}.', { position: progress.queuePosition })
            : t('Результат зʼявиться тут автоматично.')}
        </Text>
        <Button variant="default" size="xs" onClick={onCancel}>
          {t('Скасувати')}
        </Button>
      </Group>
    </Alert>
  )
}
