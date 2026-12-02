import type { CSSProperties } from 'react'
import { isRed, type Card } from '../game/cards'

interface Props {
  card: Card
  faceDown?: boolean
  /** Delay before the deal animation starts, in ms. */
  delay?: number
}

export function PlayingCard({ card, faceDown = false, delay = 0 }: Props) {
  const style = { '--delay': `${delay}ms` } as CSSProperties
  const label = faceDown ? 'Face-down card' : `${card.rank}${card.suit}`
  return (
    <div className={`card ${faceDown ? 'is-down' : ''}`} style={style} role="img" aria-label={label}>
      <div className="card-inner">
        <div className={`card-face ${isRed(card) ? 'red' : ''}`}>
          <span className="corner top">
            {card.rank}
            <br />
            {card.suit}
          </span>
          <span className="pip">{card.suit}</span>
          <span className="corner bottom">
            {card.rank}
            <br />
            {card.suit}
          </span>
        </div>
        <div className="card-back" />
      </div>
    </div>
  )
}
