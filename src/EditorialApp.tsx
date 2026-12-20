import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { validateCard, type CardSnapshot } from './card-model'
import { isValidCardId } from './card-routing'
import './editorial.css'

type EditorialState = {
  current: CardSnapshot | null
  draft: CardSnapshot | null
  revisions: number[]
}

type EditorialPreview = {
  previewId: string
  snapshot: CardSnapshot
}

type EditorialAppProps = {
  initData?: string
  renderCard: (
    card: CardSnapshot,
    onRankingShown: () => void,
  ) => ReactNode
}

class EditorialApiError extends Error {
  readonly status: number
  readonly code: string | null

  constructor(status: number, code: string | null) {
    super('Editorial request failed.')
    this.name = 'EditorialApiError'
    this.status = status
    this.code = code
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseCard(value: unknown): CardSnapshot | null {
  const validation = validateCard(value)
  return validation.ok ? validation.card : null
}

function parseEditorialState(value: unknown): EditorialState | null {
  if (!isRecord(value) || !Array.isArray(value.revisions)) return null
  const current = value.current === null ? null : parseCard(value.current)
  const draft = value.draft === null ? null : parseCard(value.draft)
  if (
    (value.current !== null && current === null) ||
    (value.draft !== null && draft === null) ||
    !value.revisions.every(
      (revision) =>
        typeof revision === 'number' &&
        Number.isSafeInteger(revision) &&
        revision >= 1,
    )
  ) {
    return null
  }
  return {
    current,
    draft,
    revisions: value.revisions,
  }
}

async function responseJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    return null
  }
}

function errorCode(value: unknown): string | null {
  return isRecord(value) && typeof value.error === 'string'
    ? value.error
    : null
}

function errorMessage(error: unknown): string {
  if (!(error instanceof EditorialApiError)) {
    return 'Nie udało się połączyć. Sprawdź połączenie i spróbuj ponownie.'
  }
  if (error.status === 401) {
    return 'Otwórz panel redakcyjny w Telegramie, aby się uwierzytelnić.'
  }
  if (error.status === 403) return 'Brak uprawnień właściciela.'
  if (error.status === 409) {
    return 'Wersja zmieniła się od podglądu. Załaduj kartę i przygotuj podgląd ponownie.'
  }
  if (error.status === 404) return 'Nie znaleziono szkicu lub zatwierdzonej wersji.'
  if (error.status === 413) return 'Plik przekracza dozwolony rozmiar.'
  if (error.status >= 500) return 'Panel redakcyjny jest chwilowo niedostępny.'
  if (error.code === 'invalid_card') return 'Plik nie zawiera poprawnej karty.'
  return 'Żądanie nie powiodło się. Sprawdź dane i spróbuj ponownie.'
}

function EditorialApp({ initData, renderCard }: EditorialAppProps) {
  const [cardId, setCardId] = useState('')
  const [candidate, setCandidate] = useState<CardSnapshot | null>(null)
  const [savedCard, setSavedCard] = useState<CardSnapshot | null>(null)
  const [editorialState, setEditorialState] = useState<EditorialState | null>(
    null,
  )
  const [preview, setPreview] = useState<EditorialPreview | null>(null)
  const [previewReviewed, setPreviewReviewed] = useState(false)
  const [selectedRevision, setSelectedRevision] = useState('')
  const [shareLink, setShareLink] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const previewDialog = useRef<HTMLElement>(null)
  const previewCloseButton = useRef<HTMLButtonElement>(null)
  const previewTrigger = useRef<HTMLButtonElement>(null)
  const previewWasOpen = useRef(false)

  useEffect(() => {
    if (!preview) {
      if (previewWasOpen.current) previewTrigger.current?.focus()
      previewWasOpen.current = false
      return
    }

    previewWasOpen.current = true
    previewCloseButton.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPreview(null)
        setPreviewReviewed(false)
        return
      }
      if (event.key !== 'Tab') return

      const dialog = previewDialog.current
      if (!dialog) return
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], [tabindex="0"]',
        ),
      ).filter(
        (element) =>
          element.closest('[inert]') === null &&
          element.getClientRects().length > 0,
      )
      const first = focusable[0]
      const last = focusable.at(-1)
      if (!first || !last) {
        event.preventDefault()
        dialog.focus()
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          !dialog.contains(document.activeElement))
      ) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [preview])

  const request = async (
    path: string,
    method = 'GET',
    body?: unknown,
  ): Promise<unknown> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Telegram-Init-Data': initData ?? '',
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    })
    const payload = await responseJson(response)
    if (!response.ok) {
      throw new EditorialApiError(response.status, errorCode(payload))
    }
    return payload
  }

  const loadCard = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isValidCardId(cardId)) {
      setMessage('Wpisz poprawny identyfikator karty.')
      return
    }

    setBusy(true)
    setMessage('')
    setPreview(null)
    setPreviewReviewed(false)
    setShareLink(null)
    try {
      const payload = await request(
        `/api/editorial/cards/${encodeURIComponent(cardId)}`,
      )
      const nextState = parseEditorialState(payload)
      if (!nextState) throw new Error('Editorial card state is malformed.')
      const nextCard = nextState.draft ?? nextState.current
      setEditorialState(nextState)
      setCandidate(nextCard)
      setSavedCard(nextCard)
      setSelectedRevision('')
      setDirty(false)
      setMessage(
        nextCard
          ? 'Załadowano kartę. Sprawdź tekst i zapisz zmiany jako szkic.'
          : 'Nie ma jeszcze zatwierdzonej karty. Wczytaj przygotowany plik JSON.',
      )
    } catch (error) {
      setPreview(null)
      setPreviewReviewed(false)
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const loadCandidateFile = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 1_000_000) {
      setMessage('Plik przekracza dozwolony rozmiar.')
      return
    }
    setMessage('')
    let value: unknown
    try {
      value = JSON.parse(await file.text())
    } catch {
      setMessage('Nie można odczytać pliku JSON.')
      return
    }
    const nextCard = parseCard(value)
    if (!nextCard) {
      setMessage('Plik nie zawiera poprawnej karty.')
      return
    }
    try {
      const statePayload = await request(
        `/api/editorial/cards/${encodeURIComponent(nextCard.cardId)}`,
      )
      const nextState = parseEditorialState(statePayload)
      if (!nextState) throw new Error('Editorial card state is malformed.')
      setEditorialState(nextState)
      setCardId(nextCard.cardId)
      setCandidate(nextCard)
      setSavedCard(nextState.draft ?? nextState.current)
      setPreview(null)
      setPreviewReviewed(false)
      setShareLink(null)
      setDirty(true)
      setMessage('Karta wczytana. Zapisz ją jako szkic przed podglądem.')
    } catch (error) {
      setMessage(errorMessage(error))
    }
  }

  const saveDraft = async () => {
    if (!candidate || candidate.cardId !== cardId) {
      setMessage('Wczytaj poprawną kartę przed zapisaniem szkicu.')
      return
    }

    setBusy(true)
    setMessage('')
    setPreview(null)
    setPreviewReviewed(false)
    setShareLink(null)
    try {
      const payload = await request(
        `/api/editorial/drafts/${encodeURIComponent(cardId)}`,
        'PUT',
        candidate,
      )
      if (!isRecord(payload)) throw new Error('Editorial draft is malformed.')
      const draft = parseCard(payload.draft)
      if (!draft) throw new Error('Editorial draft is malformed.')
      setCandidate(draft)
      setSavedCard(draft)
      setEditorialState((state) => ({
        current: state?.current ?? null,
        draft,
        revisions: state?.revisions ?? [],
      }))
      setDirty(false)
      setMessage(`Zapisano szkic wersji ${draft.revision}.`)
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const createPreview = async () => {
    if (dirty || !savedCard) {
      setMessage('Najpierw zapisz zmiany w szkicu.')
      return
    }

    setBusy(true)
    setMessage('')
    setShareLink(null)
    setPreviewReviewed(false)
    try {
      const payload = await request(
        `/api/editorial/drafts/${encodeURIComponent(cardId)}/preview`,
        'POST',
      )
      if (!isRecord(payload) || typeof payload.previewId !== 'string') {
        throw new Error('Editorial preview is malformed.')
      }
      const snapshot = parseCard(payload.snapshot)
      if (!snapshot) throw new Error('Editorial preview is malformed.')
      setPreview({ previewId: payload.previewId, snapshot })
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const approvePreview = async () => {
    if (!preview || !previewReviewed) return
    setBusy(true)
    setMessage('')
    try {
      const payload = await request(
        `/api/editorial/drafts/${encodeURIComponent(cardId)}/approve`,
        'POST',
        { previewId: preview.previewId },
      )
      if (!isRecord(payload) || typeof payload.shareLink !== 'string') {
        throw new Error('Editorial approval response is malformed.')
      }
      const approved = parseCard(payload.snapshot)
      if (!approved) throw new Error('Editorial approval response is malformed.')
      setCandidate(approved)
      setSavedCard(approved)
      setEditorialState((state) => ({
        current: approved,
        draft: null,
        revisions: [...new Set([...(state?.revisions ?? []), approved.revision])]
          .sort((left, right) => left - right),
      }))
      setPreview(null)
      setPreviewReviewed(false)
      setShareLink(payload.shareLink)
      setMessage(`Opublikowano zatwierdzoną wersję ${approved.revision}.`)
    } catch (error) {
      setPreview(null)
      setPreviewReviewed(false)
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const restoreRevision = async () => {
    const revision = Number(selectedRevision)
    if (!Number.isSafeInteger(revision) || revision < 1) return
    setBusy(true)
    setMessage('')
    setPreview(null)
    setPreviewReviewed(false)
    setShareLink(null)
    try {
      const payload = await request(
        `/api/editorial/drafts/${encodeURIComponent(cardId)}/restore`,
        'POST',
        { revision },
      )
      if (!isRecord(payload)) throw new Error('Editorial draft is malformed.')
      const draft = parseCard(payload.draft)
      if (!draft) throw new Error('Editorial draft is malformed.')
      setCandidate(draft)
      setSavedCard(draft)
      setDirty(false)
      setMessage(
        `Wersja ${revision} została przywrócona jako szkic. Obejrzyj podgląd przed publikacją.`,
      )
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const updateCandidate = (updates: Partial<Pick<CardSnapshot, 'title' | 'summary'>>) => {
    setCandidate((current) =>
      current ? { ...current, ...updates } : current,
    )
    setDirty(true)
    setPreview(null)
    setPreviewReviewed(false)
    setShareLink(null)
  }

  return (
    <main className="editorial-page">
      <header className="editorial-header">
        <h1>Panel redakcyjny</h1>
        <p>Podgląd i zatwierdzenie wymagają właściciela w Telegramie.</p>
      </header>

      <form className="editorial-form" onSubmit={(event) => void loadCard(event)}>
        <label htmlFor="editorial-card-id">Identyfikator karty</label>
        <div className="editorial-form__row">
          <input
            id="editorial-card-id"
            autoComplete="off"
            value={cardId}
            onChange={(event) => setCardId(event.currentTarget.value)}
            placeholder="pl_2026_27_mw15"
          />
          <button type="submit" disabled={busy}>
            Załaduj kartę
          </button>
        </div>
        <label className="editorial-file">
          Wczytaj przygotowany plik JSON
          <input
            type="file"
            accept="application/json,.json"
            onChange={(event) => {
              void loadCandidateFile(event.currentTarget.files?.[0])
              event.currentTarget.value = ''
            }}
          />
        </label>
      </form>

      {candidate && (
        <section className="editorial-form" aria-labelledby="editorial-story-title">
          <h2 id="editorial-story-title">Treść karty</h2>
          <label htmlFor="editorial-title">Tytuł</label>
          <input
            id="editorial-title"
            value={candidate.title}
            onChange={(event) =>
              updateCandidate({ title: event.currentTarget.value })
            }
          />
          <label htmlFor="editorial-summary">Podsumowanie</label>
          <textarea
            id="editorial-summary"
            rows={10}
            value={candidate.summary}
            onChange={(event) =>
              updateCandidate({ summary: event.currentTarget.value })
            }
          />
          <div className="editorial-form__actions">
            <button type="button" disabled={busy} onClick={() => void saveDraft()}>
              Zapisz szkic
            </button>
            <button
              ref={previewTrigger}
              type="button"
              disabled={busy || dirty || !savedCard}
              onClick={() => void createPreview()}
            >
              Podgląd obu stron
            </button>
          </div>
          {editorialState && editorialState.revisions.length > 0 && (
            <div className="editorial-history">
              <label htmlFor="editorial-revision">Przywróć wersję</label>
              <div className="editorial-form__row">
                <select
                  id="editorial-revision"
                  value={selectedRevision}
                  onChange={(event) =>
                    setSelectedRevision(event.currentTarget.value)
                  }
                >
                  <option value="">Wybierz wersję</option>
                  {editorialState.revisions.map((revision) => (
                    <option key={revision} value={revision}>
                      Wersja {revision}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy || !selectedRevision}
                  onClick={() => void restoreRevision()}
                >
                  Przywróć jako szkic
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {message && (
        <p className="editorial-message" role="status" aria-live="polite">
          {message}
        </p>
      )}
      {shareLink && (
        <p className="editorial-share">
          Link do karty:{' '}
          <a href={shareLink} target="_blank" rel="noreferrer">
            {shareLink}
          </a>
        </p>
      )}

      {preview && (
        <section
          className="editorial-preview"
          role="dialog"
          aria-modal="true"
          aria-labelledby="editorial-preview-title"
          ref={previewDialog}
          tabIndex={-1}
        >
          <header className="editorial-preview__header">
            <h2 id="editorial-preview-title">
              Podgląd · wersja {preview.snapshot.revision}
            </h2>
            <button
              ref={previewCloseButton}
              type="button"
              disabled={busy}
              onClick={() => {
                setPreview(null)
                setPreviewReviewed(false)
              }}
            >
              Zamknij podgląd
            </button>
          </header>
          <div className="editorial-preview__reader">
            {renderCard(preview.snapshot, () => setPreviewReviewed(true))}
          </div>
          <footer className="editorial-preview__footer">
            <p role="status">
              {previewReviewed
                ? 'Obie strony podglądu zostały pokazane.'
                : 'Otwórz ranking, aby potwierdzić sprawdzenie obu stron.'}
            </p>
            <button
              type="button"
              disabled={busy || !previewReviewed}
              onClick={() => void approvePreview()}
            >
              Zatwierdź i opublikuj tę wersję
            </button>
          </footer>
        </section>
      )}
    </main>
  )
}

export default EditorialApp
