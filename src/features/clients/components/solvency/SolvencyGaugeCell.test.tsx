import { describe, expect, it } from 'vitest'
import { renderWithMantine } from '../../../../test/renderWithMantine'
import type { SolvencyScore } from '../../solvencyTypes'
import { SolvencyGaugeCell } from './SolvencyGaugeCell'

function makeScore(overrides: Partial<SolvencyScore>): SolvencyScore {
  return {
    client_id: 1,
    client_net_uid: null,
    applicable: true,
    score: 82,
    rating: 'A',
    forward_risk_status: 'not_applicable',
    forward_risk_reason: 'outside forward model population',
    sub_factors: {
      discipline: { value: 1, points: 10, weight: 0.3 },
      debt_load: { value: 1, points: 10, weight: 0.2 },
      activity: { value: 1, points: 10, weight: 0.2 },
      tenure: { value: 1, points: 10, weight: 0.15 },
      return_quality: { value: 1, points: 10, weight: 0.15 },
    },
    caps_applied: [],
    debt_load_source: 'debt_table',
    raw_score: 82,
    currency_breakdown: null,
    source_history_start: '2025-01-01',
    effective_start: '2025-07-25',
    history_complete: true,
    as_of_date: '2026-07-25',
    state_basis: 'current_observation',
    business_timezone: 'Europe/Kyiv',
    fx_date: '2026-07-25',
    window_months: 12,
    model_version: 'v1',
    ...overrides,
  }
}

const NA_LABEL = 'Оцінка незастосовна — не покупець'

describe('SolvencyGaugeCell', () => {
  it('renders a neutral gray ring when the score is not applicable', () => {
    const score = makeScore({
      applicable: false,
      score: null,
      rating: null,
      sub_factors: null,
      raw_score: null,
    })

    const { getByText, container } = renderWithMantine(
      <SolvencyGaugeCell notApplicableLabel={NA_LABEL} score={score} />,
    )

    expect(getByText('–')).toBeTruthy()
    expect(container.querySelector('svg')).toBeTruthy()
  })

  it('renders a neutral gray ring when the score is missing (not computed)', () => {
    const { getByText, container } = renderWithMantine(
      <SolvencyGaugeCell notApplicableLabel={NA_LABEL} score={undefined} />,
    )

    expect(getByText('–')).toBeTruthy()
    expect(container.querySelector('svg')).toBeTruthy()
  })

  it('renders a gauge (svg) and the score value when applicable', () => {
    const { getByText, container } = renderWithMantine(
      <SolvencyGaugeCell notApplicableLabel={NA_LABEL} score={makeScore({ score: 82 })} />,
    )

    expect(getByText('82')).toBeTruthy()
    expect(container.querySelector('svg')).toBeTruthy()
  })

  it('renders a slim list row and names the policy behind a rating', () => {
    const { getByText, getByLabelText } = renderWithMantine(
      <SolvencyGaugeCell
        notApplicableLabel={NA_LABEL}
        score={{
          applicable: true,
          data_sufficiency: 'ok',
          score: 0,
          rating: 'D',
          policy_reason: 'Клієнт у групі безнадійної заборгованості',
        }}
      />,
    )

    expect(getByText('0')).toBeTruthy()
    expect(getByLabelText('0 / 100 · D · Клієнт у групі безнадійної заборгованості')).toBeTruthy()
  })

  it('keeps the plain score tooltip when no policy applies', () => {
    const { getByLabelText } = renderWithMantine(
      <SolvencyGaugeCell notApplicableLabel={NA_LABEL} score={makeScore({ score: 82 })} />,
    )

    expect(getByLabelText('82 / 100 · A')).toBeTruthy()
  })

  it('renders 3-digit score 100 completely without truncation or Mantine RingProgress', () => {
    const { getByLabelText, getByText, container } = renderWithMantine(
      <SolvencyGaugeCell notApplicableLabel={NA_LABEL} score={makeScore({ score: 100, rating: 'A' })} />,
    )

    expect(getByText('100')).toBeTruthy()
    expect(getByText('A')).toBeTruthy()
    expect(getByLabelText('100 / 100 · A')).toBeTruthy()
    expect(container.querySelector('.solvency-score-pill__arc')).toBeTruthy()
    expect(container.querySelector('.mantine-RingProgress-root')).toBeNull()
  })
})
