import { ActionIcon, Center, Group, Loader, Text, Tooltip } from '@mantine/core'
import { Sparkles } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal } from '../../../shared/ui/AppModal'
import './ai-fleet-control.css'

const LazyAiFleetModalContent = lazy(() =>
  import('./AiFleetModalContent').then((module) => ({ default: module.AiFleetModalContent })),
)

// The AI marker: a filled sparkle cluster (one large + two small 4-point stars)
// in brand orange — the classic "AI" glyph.
function AiGlyph({ size }: { size: number }) {
  return <Sparkles className="ai-fleet-glyph" size={size} fill="currentColor" strokeWidth={0} />
}

export function AiFleetControl({ canRunWarmup = false }: { canRunWarmup?: boolean }) {
  const { t } = useI18n()
  const [opened, setOpened] = useState(false)
  const [hasOpened, setHasOpened] = useState(false)

  function handleOpen() {
    setHasOpened(true)
    setOpened(true)
  }

  return (
    <>
      <Tooltip label={t('AI флот')} openDelay={300}>
        <ActionIcon
          aria-label={t('AI флот')}
          className="console-header-action"
          size="lg"
          variant="subtle"
          onClick={handleOpen}
        >
          <AiGlyph size={22} />
        </ActionIcon>
      </Tooltip>

      {hasOpened ? (
        <AppModal
          centered
          keepMounted
          opened={opened}
          size="78rem"
          title={
            <Group gap="xs" wrap="nowrap">
              <AiGlyph size={20} />
              <Text fw={700} style={{ fontFamily: 'var(--font-mono)' }}>{t('AI флот')}</Text>
            </Group>
          }
          onClose={() => setOpened(false)}
        >
          <Suspense
            fallback={(
              <Center py="xl">
                <Loader size="sm" />
              </Center>
            )}
          >
            <LazyAiFleetModalContent
              canRunWarmup={canRunWarmup}
              opened={opened}
              onClose={() => setOpened(false)}
            />
          </Suspense>
        </AppModal>
      ) : null}
    </>
  )
}
