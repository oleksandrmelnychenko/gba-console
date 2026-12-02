import { Badge, Stack, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'

export function CanceledBadge({ canceled }: { canceled: boolean }) {
  const { t } = useI18n()

  return (
    <Badge color={canceled ? 'gray' : 'green'} variant="light">
      {canceled ? t('Скасовано') : t('Активний')}
    </Badge>
  )
}

export function InfoCell({ label, mono = false, value }: { label: string; mono?: boolean; value: ReactNode }) {
  return (
    <Stack gap={2}>
      <Text c="dimmed" size="xs">
        {label}
      </Text>
      <Text className={mono ? 'app-money' : undefined} fw={600}>{value || '—'}</Text>
    </Stack>
  )
}
