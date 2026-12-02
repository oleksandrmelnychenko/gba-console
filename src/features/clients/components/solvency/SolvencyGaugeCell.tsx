import { Tooltip } from '@mantine/core'
import type { SolvencyScoreSlim } from '../../solvencyTypes'
import './solvency-gauge-cell.css'

const SOLVENCY_RATING_COLOR: Record<string, string> = {
  A: 'green',
  B: 'teal',
  C: 'yellow',
  D: 'red',
}

const DIAL_RADIUS = 6.5
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS

function solvencyScoreColor(score: GaugeScore): string {
  const rating = score.rating
  const ratingColor = rating ? SOLVENCY_RATING_COLOR[rating] : undefined
  if (ratingColor) {
    return ratingColor
  }

  const value = score.score ?? 0

  if (value >= 70) {
    return 'green'
  }

  if (value >= 40) {
    return 'yellow'
  }

  return 'red'
}

type GaugeScore = Pick<SolvencyScoreSlim, 'applicable' | 'score' | 'rating'> & {
  data_sufficiency?: 'insufficient' | 'ok' | null
  policy_reason?: string | null
}

type SolvencyGaugeCellProps = {
  notApplicableLabel: string
  unavailableLabel?: string
  score?: GaugeScore
}

export function SolvencyGaugeCell({ notApplicableLabel, score, unavailableLabel }: SolvencyGaugeCellProps) {
  const notApplicable = score?.applicable === false
  const insufficientData = score?.data_sufficiency === 'insufficient'
  const hasScore = Boolean(score) && !notApplicable && !insufficientData && score?.score != null
  const value = hasScore ? Math.min(100, Math.max(0, score?.score ?? 0)) : 0
  const dialOffset = DIAL_CIRCUMFERENCE * (1 - value / 100)
  const toneClass = hasScore && score ? `is-${solvencyScoreColor(score)}` : 'is-empty'
  const tooltipLabel = hasScore
    ? [`${score?.score} / 100`, score?.rating, score?.policy_reason].filter(Boolean).join(' · ')
    : insufficientData
      ? 'Недостатньо даних для оцінки'
      : notApplicable
        ? notApplicableLabel
        : unavailableLabel ?? 'Оцінку не обчислено'
  // Keep the Tooltip target a single stable <div> so the cell never swaps its
  // root element type as scores load in (which crashed React's reconciler with
  // a removeChild error in the pinned column).
  return (
    <Tooltip label={tooltipLabel} openDelay={300} withArrow>
      <div
        role="img"
        aria-label={tooltipLabel}
        className={`solvency-score-pill ${toneClass}`}
      >
        <svg
          aria-hidden="true"
          className="solvency-score-pill__dial"
          viewBox="0 0 18 18"
        >
          <circle
            className="solvency-score-pill__track"
            cx="9"
            cy="9"
            fill="none"
            r={DIAL_RADIUS}
            strokeWidth="2.5"
          />
          {hasScore && value > 0 ? (
            <circle
              className="solvency-score-pill__arc"
              cx="9"
              cy="9"
              fill="none"
              r={DIAL_RADIUS}
              strokeDasharray={DIAL_CIRCUMFERENCE}
              strokeDashoffset={dialOffset}
              strokeLinecap="round"
              strokeWidth="2.5"
              transform="rotate(-90 9 9)"
            />
          ) : null}
        </svg>
        <span className="solvency-score-pill__value">
          {hasScore && score ? score.score : '–'}
        </span>
        {hasScore && score?.rating ? (
          <span className="solvency-score-pill__rating">{score.rating}</span>
        ) : null}
      </div>
    </Tooltip>
  )
}
