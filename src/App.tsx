import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  buildRankingPresentation,
  mascotAssetPath,
  type CardSnapshot,
  type RankedEntry,
  type UnrankedEntry,
} from './card-model'
import {
  CardLoadError,
  loadCardSnapshot,
  resolveCardDataMode,
  type CardDataMode,
  type CardLoadFailure,
} from './card-repository'
import { resolveCardRoute } from './card-routing'
import {
  readTelegramInitData,
  readTelegramStartParam,
  useTelegramShell,
} from './telegram-adapter'
import EditorialApp from './EditorialApp'
import './App.css'

const transitionFallbackMs = 600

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

type CardReaderProps = {
  card: CardSnapshot
  onRankingShown?: () => void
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

function CardReader({ card, onRankingShown }: CardReaderProps) {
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

    if (nextSide) onRankingShown?.()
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

type CardRequestState =
  | { status: 'idle' }
  | { status: 'loading'; cardId: string }
  | { status: 'ready'; cardId: string; card: CardSnapshot }
  | { status: 'error'; cardId: string; kind: CardLoadFailure }

type StoredCardRequest = {
  key: string
  authorization: object
  result: Extract<CardRequestState, { status: 'ready' | 'error' }>
}

function useCardRequest(
  route: ReturnType<typeof resolveCardRoute>,
  mode: CardDataMode,
  initData: string | undefined,
  retryCount: number,
): CardRequestState {
  const [request, setRequest] = useState<StoredCardRequest | null>(null)
  const authorizationVersion = useMemo(
    () => ({ hasInitData: initData !== undefined }),
    [initData],
  )
  const requestKey =
    route.status === 'ready'
      ? JSON.stringify([
          route.cardId,
          route.source,
          mode,
          retryCount,
        ])
      : ''

  useEffect(() => {
    if (route.status !== 'ready') return

    const controller = new AbortController()
    let active = true
    const { cardId } = route

    void loadCardSnapshot(cardId, mode, controller.signal, initData)
      .then((card) => {
        if (active) {
          setRequest({
            key: requestKey,
            authorization: authorizationVersion,
            result: { status: 'ready', cardId, card },
          })
        }
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return

        if (error instanceof CardLoadError) {
          if (error.details) {
            console.error('Card data failed validation:', error.details)
          }
          setRequest({
            key: requestKey,
            authorization: authorizationVersion,
            result: { status: 'error', cardId, kind: error.kind },
          })
          return
        }

        console.error('Card request failed unexpectedly:', error)
        setRequest({
          key: requestKey,
          authorization: authorizationVersion,
          result: { status: 'error', cardId, kind: 'temporary' },
        })
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [route, mode, initData, retryCount, requestKey, authorizationVersion])

  if (route.status !== 'ready') return { status: 'idle' }
  if (
    !request ||
    request.key !== requestKey ||
    request.authorization !== authorizationVersion
  ) {
    return { status: 'loading', cardId: route.cardId }
  }
  return request.result
}

function RequestStatus({
  loading,
  message,
  onRetry,
}: {
  loading: boolean
  message: string
  onRetry?: () => void
}) {
  return (
    <main className="reader-page reader-page--state">
      <section
        className="card-error"
        role={loading ? 'status' : 'alert'}
        aria-live="polite"
        aria-busy={loading}
      >
        <BrandLockup />
        <h1>{loading ? 'Ładowanie karty' : 'Karta niedostępna'}</h1>
        <p>{message}</p>
        {onRetry && (
          <button className="card__action" type="button" onClick={onRetry}>
            Spróbuj ponownie
          </button>
        )}
      </section>
    </main>
  )
}

function App() {
  useTelegramShell()
  const [search, setSearch] = useState(() => window.location.search)
  const [retryCount, setRetryCount] = useState(0)
  const [telegramStartParam] = useState(readTelegramStartParam)
  const route = useMemo(
    () => resolveCardRoute(search, telegramStartParam),
    [search, telegramStartParam],
  )
  const mode = resolveCardDataMode(
    import.meta.env.DEV,
    import.meta.env.VITE_CARD_ACCESS_MODE,
  )
  const initData = readTelegramInitData()
  const request = useCardRequest(route, mode, initData, retryCount)
  const isEditorialRoute =
    window.location.pathname === '/editorial' ||
    telegramStartParam === 'editorial'

  useEffect(() => {
    const updateSearch = () => setSearch(window.location.search)
    window.addEventListener('popstate', updateSearch)
    return () => window.removeEventListener('popstate', updateSearch)
  }, [])

  if (isEditorialRoute) {
    return (
      <EditorialApp
        initData={initData}
        renderCard={(card, onRankingShown) => (
          <CardReader card={card} onRankingShown={onRankingShown} />
        )}
      />
    )
  }

  if (route.status === 'error') {
    const messages = {
      missing: 'Link nie zawiera identyfikatora karty.',
      invalid: 'Identyfikator karty jest nieprawidłowy.',
      conflict: 'Link wskazuje różne karty.',
    }
    return <RequestStatus loading={false} message={messages[route.reason]} />
  }

  const currentRequest = request.status === 'idle'
    ? { status: 'loading' as const, cardId: route.cardId }
    : request

  if (currentRequest.status === 'ready') {
    return <CardReader card={currentRequest.card} />
  }

  if (currentRequest.status === 'loading') {
    return (
      <RequestStatus loading message="Chwila, ładujemy podsumowanie kolejki." />
    )
  }

  const message =
    mode === 'unconfigured'
      ? 'Widok kart nie jest skonfigurowany.'
      : mode === 'restricted' && !initData
        ? 'Ta karta wymaga autoryzacji w Telegramie.'
        : currentRequest.kind === 'temporary'
          ? 'Nie udało się połączyć. Sprawdź połączenie i spróbuj ponownie.'
          : 'Nie można wyświetlić tej karty. Sprawdź link lub dostęp.'

  return (
    <RequestStatus
      loading={false}
      message={message}
      onRetry={
        currentRequest.kind === 'temporary'
          ? () => setRetryCount((count) => count + 1)
          : undefined
      }
    />
  )
}

export default App
