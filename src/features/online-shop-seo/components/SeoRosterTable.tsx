import { Avatar, ScrollArea, Text } from '@mantine/core'
import type { CSSProperties, ReactNode } from 'react'
import type { TranslationKey } from '../../../shared/i18n/types'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  getCompactOrganizationName,
  getContactInitials,
  getSeoContactGivenName,
  isSeoActionCellEventTarget,
  type SeoRosterColumn,
} from '../onlineShopSeoHelpers'
import type { OnlineShopStorage, SeoContact } from '../types'
import { displayValue, formatDateTime, getSeoContactDisplayName } from '../utils'

export function SeoRosterTable<TData>({
  columns,
  columnsTemplate,
  data,
  emptyText,
  fillHeight = false,
  getRowClassName,
  getRowId,
  isLoading,
  loadingText,
  maxHeight,
  minWidth,
  onRowClick,
}: {
  columns: SeoRosterColumn<TData>[]
  columnsTemplate: string
  data: TData[]
  emptyText: ReactNode
  fillHeight?: boolean
  getRowClassName?: (row: TData, index: number) => string | undefined
  getRowId: (row: TData, index: number) => string
  isLoading?: boolean
  loadingText: ReactNode
  maxHeight?: string
  minWidth: number
  onRowClick?: (row: TData) => void
}) {
  const tableStyle = {
    '--seo-roster-columns': columnsTemplate,
    '--seo-roster-min-width': `${minWidth}px`,
  } as CSSProperties

  return (
    <div className={`seo-roster-table${fillHeight ? ' is-fill-height' : ''}`} style={tableStyle}>
      <div className="seo-roster-head">
        {columns.map((column) => (
          <span className={`seo-roster-head-cell is-${column.id}`} key={column.id}>
            {column.header}
          </span>
        ))}
      </div>

      <ScrollArea.Autosize
        className={fillHeight ? 'seo-roster-scroll is-fill-height' : undefined}
        h={fillHeight ? '100%' : undefined}
        mah={fillHeight ? undefined : maxHeight}
        type="auto"
      >
        <div className="seo-roster-body">
          {isLoading ? (
            <div aria-busy="true" aria-label={typeof loadingText === 'string' ? loadingText : undefined}>
              {Array.from({ length: 8 }, (_, rowIndex) => (
                <div className="seo-roster-row-frame" key={rowIndex}>
                  <div className="seo-roster-row seo-roster-skeleton-row">
                    {columns.map((column, columnIndex) => (
                      <div className={`seo-roster-cell is-${column.id}`} key={column.id}>
                        <span
                          className="seo-roster-skeleton-line"
                          style={{ width: `${48 + ((rowIndex + columnIndex) % 4) * 11}%` }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : data.length ? (
            data.map((row, index) => {
              const rowClassName = getRowClassName?.(row, index)
              const rowId = getRowId(row, index)
              const rowClassNames = [
                'seo-roster-row',
                rowClassName,
                onRowClick ? 'is-clickable' : undefined,
              ].filter(Boolean).join(' ')
              const rowCells = columns.map((column) => (
                <div className={`seo-roster-cell is-${column.id}`} key={column.id}>
                  {column.cell ? column.cell(row) : displayValue(column.accessor?.(row))}
                </div>
              ))

              if (onRowClick) {
                return (
                  <div className="seo-roster-row-frame" key={rowId}>
                    <div
                      className={rowClassNames}
                      role="button"
                      tabIndex={0}
                      onClick={(event) => {
                        if (isSeoActionCellEventTarget(event.target)) {
                          return
                        }

                        onRowClick(row)
                      }}
                      onKeyDown={(event) => {
                        if (isSeoActionCellEventTarget(event.target)) {
                          return
                        }

                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          onRowClick(row)
                        }
                      }}
                    >
                      {rowCells}
                    </div>
                  </div>
                )
              }

              return (
                <div className="seo-roster-row-frame" key={rowId}>
                  <div className={rowClassNames}>{rowCells}</div>
                </div>
              )
            })
          ) : (
            <div className="seo-roster-empty">{emptyText}</div>
          )}
        </div>
      </ScrollArea.Autosize>
    </div>
  )
}

export function SeoTablePrimaryCell({
  avatar,
  subtitle,
  title,
}: {
  avatar?: ReactNode
  subtitle?: ReactNode
  title: ReactNode
}) {
  return (
    <div className="seo-table-primary-cell">
      {avatar}
      <span className="seo-table-primary-copy">
        <Text className="seo-table-primary-title">{title}</Text>
        {subtitle ? (
          <Text className="seo-table-primary-subtitle">{subtitle}</Text>
        ) : null}
      </span>
    </div>
  )
}

export function SeoTableContactProfileCell({ contact }: { contact: SeoContact }) {
  const contactName = getSeoContactDisplayName(contact)

  return (
    <div className="seo-table-contact-profile-cell">
      <Avatar className="seo-table-avatar" name={contactName || undefined} radius="xl" src={contact.ImgUrl || undefined}>
        {getContactInitials(contact)}
      </Avatar>
      <span className="seo-table-contact-profile-copy">
        <Text className="seo-table-contact-last-name">{displayValue(contact.LastName || contactName)}</Text>
        <Text className="seo-table-contact-first-name">{getSeoContactGivenName(contact)}</Text>
      </span>
    </div>
  )
}

export function SeoTableTextCell({ primary }: { primary: ReactNode }) {
  return (
    <span className="seo-table-text-cell">
      <Text className="seo-table-text-primary">{primary}</Text>
    </span>
  )
}

export function SeoTableDateCell({ value }: { value?: Date | string }) {
  const formattedValue = formatDateTime(value)
  const [datePart, timePart] = formattedValue.split(',').map((part) => part.trim())

  return (
    <span className="seo-table-date-cell">
      <Text className="seo-table-date-primary">{displayValue(datePart)}</Text>
      {timePart ? (
        <Text className="seo-table-date-secondary">{timePart}</Text>
      ) : null}
    </span>
  )
}

export function SeoTableStorageCell({ storage }: { storage: OnlineShopStorage }) {
  return (
    <SeoTablePrimaryCell
      subtitle={<TableChip tone="product" value={displayValue(getCompactOrganizationName(storage.Organization))} />}
      title={<TableChip tone="storage" value={displayValue(storage.Name)} />}
    />
  )
}

export function SeoTableMutedCell({
  children,
  tone = 'default',
}: {
  children: ReactNode
  tone?: 'date' | 'default' | 'strong' | 'url'
}) {
  return <span className={`seo-table-muted-cell is-${tone}`}>{children}</span>
}

export function SeoTableRoleLikeCell({
  children,
  icon,
  tone = 'default',
}: {
  children: ReactNode
  icon: ReactNode
  tone?: 'date' | 'default' | 'url'
}) {
  return (
    <span className="seo-table-role-like-cell">
      <span className="seo-table-role-like-icon" aria-hidden>
        {icon}
      </span>
      <SeoTableMutedCell tone={tone}>{children}</SeoTableMutedCell>
    </span>
  )
}

export function SeoTableTag({ children, tone = 'neutral' }: { children: string; tone?: 'accent' | 'locale' | 'neutral' }) {
  return <TableChip tone={tone === 'locale' ? 'source' : 'neutral'} value={children} />
}

export function SeoTableLocaleTag({ children }: { children: string }) {
  return <SeoTableTag tone="locale">{children}</SeoTableTag>
}

export function SeoTableStatusPill({
  active,
  activeLabel,
  inactiveLabel,
}: {
  active: boolean
  activeLabel: TranslationKey
  inactiveLabel: TranslationKey
}) {
  const { t } = useI18n()

  return (
    <TableChip tone={active ? 'success' : 'neutral'} value={active ? t(activeLabel) : t(inactiveLabel)} />
  )
}

export function SeoTableActionCell({ children }: { children: ReactNode }) {
  return (
    <div className="seo-table-action-cell">
      {children}
    </div>
  )
}
