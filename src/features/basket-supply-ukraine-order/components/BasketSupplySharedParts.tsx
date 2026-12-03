import { Badge, Box, Card, Group, SimpleGrid, Stack, Text } from '@mantine/core'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import type { BasketOrderItem, CartItemsTotals, SupplyOrderUkraineCartItemPriority } from '../types'
import { SUPPLY_ORDER_UKRAINE_CART_ITEM_PRIORITY } from '../types'
import { formatAmount, formatDateTime, formatQty, getPriorityLabel, MONO_STYLE } from '../utils/basketSupplyUkraineHelpers'

export function TotalsBar({ isLoading, totals }: { isLoading: boolean; totals: CartItemsTotals }) {
  const { t } = useI18n()

  return (
    <SimpleGrid className="basket-supply-totals" cols={{ base: 2, md: 4 }} spacing="sm">
      <TotalItem isLoading={isLoading} label={t('Заг. к-сть')} value={formatQty(totals.TotalQty)} />
      <TotalItem isLoading={isLoading} label={t('Заг. вага')} value={formatQty(totals.TotalWeight)} />
      <TotalItem isLoading={isLoading} currency="EUR" label={t('Вартість брутто')} value={formatAmount(totals.TotalEuroAmount)} />
      <TotalItem isLoading={isLoading} currency="PLN" label={t('Вартість брутто')} value={formatAmount(totals.TotalPlnAmount)} />
    </SimpleGrid>
  )
}

function TotalItem({ currency, isLoading, label, value }: { currency?: string; isLoading: boolean; label: string; value: string }) {
  return (
    <Box className="basket-supply-total-item">
      <Text c="dimmed" size="xs">
        {label}
      </Text>
      <Group gap={8}><Text className="app-money" fw={500}>{isLoading ? '...' : value}</Text>{currency && <TableChip tone="source" value={currency} />}</Group>
    </Box>
  )
}

export function SaleItemsList({ items }: { items: BasketOrderItem[] }) {
  const { t } = useI18n()

  if (!items.length) {
    return (
      <Text c="dimmed" size="sm">
        {t('Даних не знайдено')}
      </Text>
    )
  }

  return (
    <Stack gap="xs">
      {items.map((item, index) => (
        <Card key={`${item.NetUid || item.Id || index}`} withBorder padding="sm" radius="sm">
          <Group align="flex-start" justify="space-between" wrap="nowrap">
            <Box>
              <Text fw={600} size="sm">
                {item.Product?.VendorCode} {item.Product?.Name}
              </Text>
              <Text c="dimmed" size="xs">
                {t('Від')} <span style={MONO_STYLE}>{formatDateTime(item.Created)}</span> {item.User?.LastName || ''}
              </Text>
            </Box>
            <Stack align="flex-end" gap={2}>
              <Text className="app-money" fw={600} size="sm">
                {formatAmount(item.TotalAmount)} EUR
              </Text>
              <Text c="dimmed" size="xs">
                {formatQty(item.Qty)} {t('штук')} · {formatQty(item.TotalWeight)} {t('Вага')}
              </Text>
            </Stack>
          </Group>
        </Card>
      ))}
    </Stack>
  )
}

export function PriorityBadge({ priority }: { priority?: SupplyOrderUkraineCartItemPriority }) {
  const { t } = useI18n()
  const color =
    priority === SUPPLY_ORDER_UKRAINE_CART_ITEM_PRIORITY.High
      ? 'is-red'
      : priority === SUPPLY_ORDER_UKRAINE_CART_ITEM_PRIORITY.TIR
        ? 'is-orange'
        : priority === SUPPLY_ORDER_UKRAINE_CART_ITEM_PRIORITY.Low
          ? 'is-green'
          : 'is-gray'

  return (
    <Badge className={`app-role-pill ${color}`} size="sm" variant="light">
      {getPriorityLabel(priority, t)}
    </Badge>
  )
}
