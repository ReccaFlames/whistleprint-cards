import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import importedCard from '../fixtures/matchweek-15.json'
import {
  buildRankingPresentation,
  mascotAssetPath,
  validateCard,
  type CardSnapshot,
  type RankedEntry,
  type UnrankedEntry,
} from './card-model'
import './App.css'

const transitionFallbackMs = 600
const cardValidation = validateCard(importedCard)

if (!cardValidation.ok) {
  console.error('Card validation failed:', cardValidation.errors)
}

type MascotProps = {
  className: string
  mascotId: string
}

type ParticipantNameProps = Pick<
  RankedEntry | UnrankedEntry,
  'kind' | 'name' | 'variant'
>

type PodiumSlotProps = {
  entry: RankedEntry | null
  position: 'left' | 'center' | 'right'
}

function Mascot({ className, mascotId }: MascotProps) {
  return (
    <img
      className={className}
      src={mascotAssetPath(mascotId)}
      alt=""
      onError={(event) => {
        const image = event.currentTarget
        if (!image.src.endsWith('/default.svg')) {
          image.src = '/assets/mascots/default.svg'
        }
      }}
    />
  )
}

function ParticipantName({ kind, name, variant }: ParticipantNameProps) {
  return (
    <span className="participant-name">
      {name}
      {kind === 'human' && (
        <span className="participant-name__detail"> · człowiek</span>
      )}
      {variant && (
        <span className="participant-name__detail"> · {variant}</span>
      )}
    </span>
  )
}

function BrandLockup() {
  return (
    <div className="brand-lockup">
      <img
        className="brand-lockup__logo"
        src="/assets/branding/whistleprint-logo.svg"
        alt="Whistleprint"
      />
      <span className="brand-lockup__cards">Cards</span>
    </div>
  )
}

function PodiumSlot({ entry, position }: PodiumSlotProps) {
  if (!entry) {
    return (
      <div
        className={`podium__slot podium__slot--${position} podium__slot--empty`}
        aria-hidden="true"
      />
    )
  }

  return (
    <figure className={`podium__slot podium__slot--${position}`}>
      <Mascot className="podium__mascot" mascotId={entry.mascotId} />
      <figcaption className="podium__caption">
        <ParticipantName
          kind={entry.kind}
          name={entry.name}
          variant={entry.variant}
        />
        <span className="podium__score">{entry.scorePct}%</span>
      </figcaption>
      <div
        className={`podium__stand podium__stand--place-${entry.rank}`}
      >
        <span>{entry.rank}</span>
      </div>
    </figure>
  )
}

function RankingRow({ entry }: { entry: RankedEntry }) {
  return (
    <li className="ranking-row">
      <span
        className={`ranking-row__rank ranking-row__rank--place-${entry.rank}`}
      >
        {entry.rank}
      </span>
      <Mascot className="ranking-row__mascot" mascotId={entry.mascotId} />
      <ParticipantName
        kind={entry.kind}
        name={entry.name}
        variant={entry.variant}
      />
      <span className="ranking-row__score">{entry.scorePct}%</span>
    </li>
  )
}

function UnrankedList({ entries }: { entries: UnrankedEntry[] }) {
  if (entries.length === 0) return null

  return (
    <ul className="unranked-list" aria-label="Poza rankingiem">
      {entries.map((entry) => (
        <li className="unranked-row" key={entry.id}>
          <Mascot className="unranked-row__mascot" mascotId={entry.mascotId} />
          <ParticipantName
            kind={entry.kind}
            name={entry.name}
            variant={entry.variant}
          />
          <span className="unranked-row__reason">
            {entry.reason === 'no_picks'
              ? 'Bez typów'
              : 'Brak kwalifikujących typów'}
          </span>
        </li>
      ))}
    </ul>
  )
}

function RankingRemainder({ entries }: { entries: RankedEntry[] }) {
  if (entries.length === 0) return null

  return (
    <section className="ranking-remainder" aria-label="Pozostali uczestnicy">
      <h2 className="ranking-remainder__title">Pozostali</h2>
      <ol className="ranking-list">
        {entries.map((entry) => (
          <RankingRow entry={entry} key={entry.id} />
        ))}
      </ol>
    </section>
  )
}

function CardReader({ card }: { card: CardSnapshot }) {
  const [showRanking, setShowRanking] = useState(false)
  const [isTransitioning, setIsTransitioning] = useState(false)
  const transitionLocked = useRef(false)
  const transitionTimer = useRef<number | null>(null)
  const previousSide = useRef(showRanking)
  const frontAction = useRef<HTMLButtonElement>(null)
  const backAction = useRef<HTMLButtonElement>(null)
  const winner = card.rankings.find((entry) => entry.rank === 1)
  const rankingPresentation = buildRankingPresentation(card.rankings)

  const finishTransition = () => {
    if (!transitionLocked.current) return

    transitionLocked.current = false
    if (transitionTimer.current !== null) {
      window.clearTimeout(transitionTimer.current)
      transitionTimer.current = null
    }
    setIsTransitioning(false)
  }

  useLayoutEffect(() => {
    if (previousSide.current === showRanking) return

    previousSide.current = showRanking
    const action = showRanking ? backAction.current : frontAction.current
    action?.focus({ preventScroll: true })
  }, [showRanking])

  useEffect(
    () => () => {
      if (transitionTimer.current !== null) {
        window.clearTimeout(transitionTimer.current)
      }
    },
    [],
  )

  const flipTo = (nextSide: boolean) => {
    if (transitionLocked.current || showRanking === nextSide) return

    transitionLocked.current = true
    setIsTransitioning(true)
    setShowRanking(nextSide)

    const reducedMotion =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const supports3d =
      window.CSS?.supports?.('transform-style', 'preserve-3d') ?? false

    if (reducedMotion || !supports3d) {
      finishTransition()
      return
    }

    transitionTimer.current = window.setTimeout(
      finishTransition,
      transitionFallbackMs,
    )
  }

  const showEmptyResults = rankingPresentation.mode === 'empty'

  return (
    <main className="reader-page">
      <div className="card-stage" aria-busy={isTransitioning}>
        <div
          className={`card${showRanking ? ' card--ranking' : ''}`}
          onTransitionEnd={(event) => {
            if (
              event.target === event.currentTarget &&
              event.propertyName === 'transform'
            ) {
              finishTransition()
            }
          }}
        >
          <section
            className="card__face card__face--story"
            aria-labelledby="story-title"
            aria-hidden={showRanking}
            inert={showRanking}
          >
            <div
              className="card__scroll"
              role="region"
              aria-label="Podsumowanie"
              tabIndex={0}
            >
              <div className="card__masthead">
                <BrandLockup />
                <span className="card__week">
                  Kolejka <strong>{card.matchweek}</strong>
                </span>
              </div>
              <header className="card__story-header">
                <div className="card__story-lead">
                  <div className="card__story-title">
                    <p className="card__eyebrow">
                      {card.competition} · {card.season}
                    </p>
                    <h1 id="story-title" className="card__title">
                      {card.title}
                    </h1>
                    <img
                      className="card__underline"
                      src="/assets/decorations/underline.svg"
                      alt=""
                    />
                  </div>
                  {winner && (
                    <figure className="winner-art">
                      <img
                        className="winner-art__crown"
                        src="/assets/decorations/crown.svg"
                        alt=""
                      />
                      <img
                        className="winner-art__rays"
                        src="/assets/decorations/rays.svg"
                        alt=""
                      />
                      <Mascot
                        className="winner-art__mascot"
                        mascotId={winner.mascotId}
                      />
                      <figcaption className="winner-art__caption">
                        <span>{winner.name}</span>
                        <strong>{winner.scorePct}%</strong>
                      </figcaption>
                    </figure>
                  )}
                </div>
              </header>
              <p className="card__summary">{card.summary}</p>
            </div>
            <footer className="card__footer">
              <button
                ref={frontAction}
                className="card__action"
                type="button"
                aria-disabled={isTransitioning}
                onClick={() => flipTo(true)}
              >
                <img src="/assets/decorations/flip.svg" alt="" />
                <span>Pokaż ranking</span>
              </button>
            </footer>
          </section>

          <section
            className="card__face card__face--ranking"
            aria-labelledby="ranking-title"
            aria-hidden={!showRanking}
            inert={!showRanking}
          >
            <div
              className="card__scroll card__scroll--ranking"
              role="region"
              aria-label="Ranking kolejki"
              tabIndex={0}
            >
              <div className="card__masthead">
                <BrandLockup />
                <span className="card__week">
                  Kolejka <strong>{card.matchweek}</strong>
                </span>
              </div>
              <header className="card__ranking-header">
                <p className="card__eyebrow">
                  {card.competition} · {card.season}
                </p>
                <div className="card__ranking-title">
                  <h1 id="ranking-title" className="card__title">
                    Ranking
                  </h1>
                  <img
                    className="card__trophy"
                    src="/assets/decorations/cup.svg"
                    alt=""
                  />
                </div>
              </header>
              {showEmptyResults ? (
                <p className="empty-ranking" role="status">
                  Brak wyników w tej kolejce
                </p>
              ) : (
                <>
                  {rankingPresentation.mode === 'podium' ? (
                    <div className="podium" role="group" aria-label="Podium">
                      <PodiumSlot
                        entry={rankingPresentation.slots[0]}
                        position="left"
                      />
                      <PodiumSlot
                        entry={rankingPresentation.slots[1]}
                        position="center"
                      />
                      <PodiumSlot
                        entry={rankingPresentation.slots[2]}
                        position="right"
                      />
                    </div>
                  ) : (
                    <>
                      <h2 className="medal-list__title">Medaliści</h2>
                      <ol className="ranking-list ranking-list--medals">
                        {rankingPresentation.medalists.map((entry) => (
                          <RankingRow entry={entry} key={entry.id} />
                        ))}
                      </ol>
                    </>
                  )}
                  <RankingRemainder entries={rankingPresentation.remaining} />
                </>
              )}
              <UnrankedList entries={card.unranked} />
            </div>
            <footer className="card__footer">
              <button
                ref={backAction}
                className="card__action"
                type="button"
                aria-disabled={isTransitioning}
                onClick={() => flipTo(false)}
              >
                <img src="/assets/decorations/flip.svg" alt="" />
                <span>Wróć do podsumowania</span>
              </button>
            </footer>
          </section>
        </div>
      </div>
    </main>
  )
}

function App() {
  if (!cardValidation.ok) {
    return (
      <main className="reader-page">
        <section className="card-error" role="alert">
          <h1>Karta niedostępna</h1>
          <p>Dane karty są nieprawidłowe.</p>
        </section>
      </main>
    )
  }

  return <CardReader card={cardValidation.card} />
}

export default App
