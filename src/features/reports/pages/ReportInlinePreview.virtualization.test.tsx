import { MantineProvider } from '@mantine/core'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import type { NativeReportPreview } from '../data/nativeReportPreview'
import { ReportInlinePreview } from './ReportInlinePreview'

function buildLargePreview(rowCount: number): NativeReportPreview {
  return {
    Version: 1,
    ResultSha256: 'b'.repeat(64),
    PresentationOnly: true,
    Request: null,
    Page: {
      Offset: 0,
      Limit: rowCount,
      TotalVisibleRows: rowCount,
      ReturnedRows: rowCount,
      HasMore: false,
    },
    RowSchema: [{ Caption: 'Організація' }, { Caption: 'Товар' }],
    ColumnSchema: [{ Caption: 'Сума' }],
    Rows: Array.from({ length: rowCount }, (_, index) => ({
      Ordinal: index,
      SourceIndex: index + 1,
      Values: [
        { Caption: index < rowCount / 2 ? 'Фенікс' : 'АМГ' },
        { Caption: `Товар #${index + 1}` },
      ],
    })),
    Columns: [
      {
        Ordinal: 0,
        SourceIndex: 1,
        Values: [
          {
            Caption: 'Продажі',
            Identity: { Kind: 'reportField', Value: 'SalesValueWithoutVAT', Provenance: 'columnAxisKey' },
          },
        ],
      },
    ],
    Cells: Array.from({ length: rowCount }, (_, index) => ({
      RowSourceIndex: index + 1,
      ColumnSourceIndex: 1,
      Value: { Kind: 'decimal', Value: String((index + 1) * 10), Provenance: 'producerCell' },
    })),
    Totals: {
      State: 'materialized',
      Values: [{ RowSourceIndex: -1, ColumnSourceIndex: 1, Value: { Kind: 'decimal', Value: '1000', Provenance: 'producerCell' } }],
      Groups: [
        {
          Level: 0,
          RowSourceIndex: 1,
          RowCount: Math.floor(rowCount / 2),
          Values: [{ RowSourceIndex: 1, ColumnSourceIndex: 1, Value: { Kind: 'decimal', Value: '500', Provenance: 'producerCell' } }],
        },
      ],
    },
  }
}

afterEach(() => {
  cleanup()
})

describe('ReportInlinePreview virtualization and fallback', () => {
  it('renders all rows in zero-height JSDOM viewports while keeping repeated-level markers and grand totals accurate', () => {
    const preview = buildLargePreview(120)
    const view = render(
      <MantineProvider env="test">
        <I18nProvider>
          <ReportInlinePreview preview={preview} />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.getByText('Товар #1')).toBeTruthy()
    expect(screen.getByText('Товар #120')).toBeTruthy()
    expect(screen.getByRole('rowheader', { name: 'Загальний підсумок' })).toBeTruthy()
    expect(view.container.querySelectorAll('tr.report-inline-preview__spacer')).toHaveLength(0)
  })

  it('virtualizes large row sets when the scroll viewport has positive height', () => {
    const originalClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get() {
        return (this as HTMLElement).classList?.contains('mantine-ScrollArea-viewport') ? 340 : 0
      },
    })

    try {
      const preview = buildLargePreview(300)
      const view = render(
        <MantineProvider env="test">
          <I18nProvider>
            <ReportInlinePreview preview={preview} />
          </I18nProvider>
        </MantineProvider>,
      )

      const renderedRows = view.container.querySelectorAll('tbody tr:not(.report-inline-preview__spacer)')
      expect(renderedRows.length).toBeGreaterThan(0)
      expect(renderedRows.length).toBeLessThan(80)
      expect(screen.getByText('Товар #1')).toBeTruthy()
      expect(screen.queryByText('Товар #300')).toBeNull()
      expect(screen.getByRole('rowheader', { name: 'Загальний підсумок' })).toBeTruthy()

      const viewport = screen.getByRole('region', { name: 'Таблиця попереднього перегляду' })
      Object.defineProperty(viewport, 'scrollTop', { configurable: true, value: 3400, writable: true })
      fireEvent.scroll(viewport)
      expect(view.container.querySelectorAll('tr.report-inline-preview__spacer').length).toBeGreaterThan(0)
    } finally {
      if (originalClientHeight) {
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', originalClientHeight)
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight')
      }
    }
  })
})
